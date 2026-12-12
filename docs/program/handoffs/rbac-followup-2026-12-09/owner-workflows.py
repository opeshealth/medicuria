"""Run the selected owner-service workflows on private, disposable PostgreSQL."""
import datetime
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import tarfile
import tempfile
import time
import uuid
import xml.etree.ElementTree as ET

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
HEAD = "c30e2303787093fae333226dcc6da02bb526785b"
HR = [
    "lifecycleIsDatedMakerCheckerAndEndsContractsOnTermination",
    "makerCheckerRunApprovalLocksPeriodAndSeparatesDuties",
    "paymentAccountChangeNeedsAnIndependentApprovalKeepsHistoryAndNeverRedirectsARunMidChange",
    "attendanceImportIsIdempotentCorrectionsKeepHistoryAndApprovalIsFinal",
    "leaveAccrualHolidaysBalancesAndIndependentDecisions",
    "rosterEnforcesConflictsRestCoverageOvertimeAndIndependentPublication",
    "shiftAuthorityWithholdsAShiftWhoseRosterWasReviewedByTheStaffMemberThemself",
    "minimumRestIsATwoPersonSettingWithNoClinicalDefault",
    "selfProfileReachesOnlyTheSignedInPersonAndCredentialsNeedASecondPerson",
]
OPS = {
    "ProcurementGovernancePgTest": ["policyIsMakerCheckerEmptyMeansNotEnforcedAndImmutableWithAuditTrail"],
    "ProcurementPgTest": ["threeWayMatchIsExactSegregatedAndRecordedThenExportCarriesMatchedAmount"],
    "ProcurementSodDbPgTest": ["requesterCannotApproveRejectOrMatchOwnRequisition",
        "supplierQualifySuspendRequalifyNeedAnIndependentActor", "approverWithDeclaredConflictOfInterestCannotApprove",
        "matcherCannotBeInvoiceRecorderReceiverOrRequester", "onlyTheRequesterMayRecordLines", "runtimeRoleIsRestricted"],
}
def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()
def run(args, **kwargs):
    return subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, **kwargs)
def main():
    lane = sys.argv[1]
    theatre = {"M14SurgeryPgTest": ["configurationIsMakerCheckerAndFrozen", "emergencyExceptionNeedsIndependentApprovalAndAnEmergencyCase", "receivingSessionMustAuthenticateAndKeepItsCurrentGrant", "theResponsibleSurgeonSignsTheExactOperativeSummaryAndACorrectionNeedsANewSignature"]}
    cases = {"hr": {"HrPgIntegrationTest": HR}, "procurement": OPS, "theatre": theatre}[lane]
    project = "hr-payroll-core" if lane == "hr" else "operations-core"
    prefix = "MEDICURIA_HR" if lane == "hr" else "MEDICURIA_OPS"
    selected = ",".join(c + "#" + "+".join(ms) for c, ms in cases.items())
    image = "maven:3.9-eclipse-temurin-25"
    record = {"sourceCommit": HEAD, "lane": lane, "startedUTC": now(), "expectedCases": cases,
              "invocation": ["mvn","-o","-B","-ntp","-Dmaven.repo.local=/cache","-DargLine=-Xmx220m","-Dtest="+selected,"test"],
              "runnerImage": image, "databaseImage": "postgres:18.6", "databaseNetwork": "private container namespace with no published ports", "cases": []}
    name = "medicuria-audit-rbac-" + lane + "-" + uuid.uuid4().hex[:10]
    db = None
    admin_password, runtime_password = secrets.token_hex(24), secrets.token_hex(24)
    try:
        with tempfile.TemporaryDirectory(prefix="medicuria-check-"+lane+"-") as temp:
            archive = Path(temp)/"source.tar"
            subprocess.run(["git","archive","-o",str(archive),HEAD,"services/"+project],cwd=ROOT,check=True)
            with tarfile.open(archive) as src:
                src.extractall(temp,filter="data")
            project_dir = Path(temp)/"services"/project
            launch = run(["docker","run","--rm","--network","none","--cpus","1","--memory","500m","--name",name,"-d",
                    "--tmpfs","/var/lib/postgresql:rw,size=330m","-e","POSTGRES_PASSWORD","-e","POSTGRES_DB=audit","postgres:18.6"],
                    env=dict(os.environ,POSTGRES_PASSWORD=admin_password),timeout=80)
            dbid = launch.stdout.decode().strip().splitlines()[-1]
            if launch.returncode or not re.fullmatch("[a-f0-9]{64}",dbid):
                raise RuntimeError("private database did not start")
            db = dbid
            def sql(stmt):
                proc = run(["docker","exec","-i",db,"psql","-XAtq","-v","ON_ERROR_STOP=1","-U","postgres","-d","audit"],input=stmt,timeout=120)
                if proc.returncode:
                    raise RuntimeError("private database setup failed")
                return proc.stdout.decode().strip()
            for _ in range(55):
                if run(["docker","exec",db,"pg_isready","-h","127.0.0.1","-U","postgres"]).returncode==0:
                    break
                time.sleep(1)
            record["databaseVersion"] = sql(b"SHOW server_version")
            if lane!="hr":
                sql(("CREATE ROLE medicuria_operations_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+runtime_password+"';").encode())
                migrations=sorted((project_dir/"db/migration").glob("V*.sql"),key=lambda p:int(re.match(r"V(\d+)",p.name)[1]))
                sql(b"\n".join(p.read_bytes() for p in migrations))
                record["migrationsApplied"] = len(migrations)
            settings = {"_PG_TEST":"1","_TEST_ADMIN_USER":"postgres","_TEST_ADMIN_PASSWORD":admin_password,
                        "_TEST_JDBC_URL":"jdbc:postgresql://127.0.0.1:5432/audit","_TEST_ADMIN_JDBC_URL":"jdbc:postgresql://127.0.0.1:5432/audit"}
            if lane!="hr":
                settings.update(_TEST_DB_USER="medicuria_operations_runtime",_TEST_DB_PASSWORD=runtime_password)
            env = {prefix+k:v for k,v in settings.items()}
            flags = [v for k in env for v in ["-e",k]]
            mv = run(["docker","run","--rm","--cpus","1","--memory","950m","--network","container:"+db,
                      "-v",str(project_dir)+":/work","-v",str(Path.home()/".m2/repository")+":/cache:ro","-w","/work",
                      *flags,"-e","MAVEN_OPTS=-Xmx450m",image,*record["invocation"]],env={**os.environ,**env},timeout=620)
            record["mavenExit"]=mv.returncode
            for xml in sorted((project_dir/"target/surefire-reports").glob("TEST-*.xml")):
                for case in ET.parse(xml).iter("testcase"):
                    cls=case.get("classname").rsplit(".",1)[-1]
                    test=case.get("name"); issue=next((t for t in ("error","failure","skipped") if case.find(t) is not None),None)
                    record["cases"].append({"class":cls,"test":test,"outcome":issue or "pass","seconds":case.get("time")})
            expected={(c,t) for c,ts in cases.items() for t in ts}
            observed={(r["class"],r["test"]) for r in record["cases"]}
            record["allSelectedExecuted"]=expected==observed and len(expected)==len(record["cases"]) and not any(r["outcome"]=="skipped" for r in record["cases"])
            if not record["cases"]:
                log=mv.stdout.decode(errors="replace")
                record["mavenDiagnostic"]=[x for x in ("Could not resolve","offline mode","Compilation failure","No tests matching","OutOfMemoryError") if x in log]
    except Exception as e:
        record["runnerError"]=str(e)[:150]
    finally:
        if db:
            record["privateDatabaseRemoved"]=run(["docker","rm","-fv",db],timeout=60).returncode==0
        record["finishedUTC"]=now()
        (HERE/(lane+"-owner-results.json")).write_text(json.dumps(record,indent=2)+"\n",encoding="utf8")
    print(lane,len(record["cases"]),record.get("mavenExit"),record.get("allSelectedExecuted"),record.get("runnerError",""))
    return int(not(record.get("allSelectedExecuted") and record.get("mavenExit")==0 and record.get("privateDatabaseRemoved")))
if __name__=="__main__":
    sys.exit(main())
