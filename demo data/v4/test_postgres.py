#!/usr/bin/env python3
"""Run real PostgreSQL import/readback/rollback/negative tests in a temporary local cluster.

Requires PostgreSQL binaries and psycopg 3 (test dependency only).
Usage: python3 test_postgres.py --pg-bin /path/to/postgresql/bin
Creates and destroys only its own TemporaryDirectory cluster; no existing database is contacted.
"""
import argparse
import json
from pathlib import Path
import socket
import subprocess
import tempfile
import time
import uuid
import psycopg
from psycopg import sql

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parents[1]


def exercise(bin_dir, output):
    results = []

    def check(name, ok):
        if not ok: raise AssertionError(name)
        results.append({"test":name, "result":"PASS"})

    with tempfile.TemporaryDirectory(prefix="medicuria-demo-pg-") as tmp:
        tmp = Path(tmp)
        subprocess.run([str(bin_dir/"initdb"), "-D", str(tmp/"data"), "-U", "fixture_owner", "-A", "trust", "--no-locale", "--encoding=UTF8"], check=True, stdout=subprocess.DEVNULL)
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]
        log = (tmp/"server.log").open("w")
        proc = subprocess.Popen([str(bin_dir/"postgres"), "-D", str(tmp/"data"), "-h", "127.0.0.1", "-p", str(port), "-c", "unix_socket_directories="], stdout=log, stderr=log)
        def connect(db="postgres"):
            return psycopg.connect(host="127.0.0.1", port=port, user="fixture_owner", dbname=db, autocommit=True)
        try:
            for attempt in range(100):
                try:
                    admin = connect(); break
                except psycopg.OperationalError:
                    if proc.poll() is not None: raise RuntimeError((tmp/"server.log").read_text())
                    time.sleep(.1)
            else: raise RuntimeError("Temporary PostgreSQL did not start")
            version = admin.execute("SHOW server_version").fetchone()[0]
            for db in ("medicuria_demo_500", "medicuria_demo_rollback", "medicuria_production_guard"):
                admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(db)))
            statement = (ROOT/"generated/MEDICURIA_500_PATIENTS.sql").read_text()
            c = connect("medicuria_demo_500")
            c.execute(statement)
            check("atomic full SQL import", c.execute("SELECT COUNT(*) FROM medicuria_demo_v4.patients").fetchone()[0] == 500)
            package = json.loads((ROOT/"generated/medicuria-demo-v4.json").read_text())
            for table, expected in package["manifest"]["counts"].items():
                n = c.execute(sql.SQL("SELECT COUNT(*) FROM medicuria_demo_v4.{}").format(sql.Identifier(table))).fetchone()[0]
                check(f"readback {table}: {expected}", n == expected)
            dashboard = dict(c.execute("SELECT * FROM medicuria_demo_v4.dashboard_counts").fetchall())
            check("50 occupied beds in ward view", dashboard["occupied_beds"] == 50)
            check("10 unacknowledged critical results in laboratory view", dashboard["critical_results_awaiting_action"] == 10)
            check("waiting patients in queue view", dashboard["waiting_or_in_service"] == 130)
            check("pending pharmacy worklist includes returned quantity", dashboard["prescriptions_awaiting_dispensing"] == 51)
            check("79 patient-facing departments have care", c.execute("SELECT count(*) FROM medicuria_demo_v4.department_activity WHERE coverage_kind='care' AND encounters>0").fetchone()[0] == 79)
            check("21 operational departments have support work", c.execute("SELECT count(*) FROM medicuria_demo_v4.department_activity WHERE coverage_kind='operational' AND support_tasks>0").fetchone()[0] == 21)
            check("called patients remain visible in queue", c.execute("SELECT count(*) FROM medicuria_demo_v4.queue_board WHERE status='called'").fetchone()[0] == 5)
            check("laboratory worklist shows latest correction once", c.execute("SELECT count(*) FROM medicuria_demo_v4.laboratory_worklist WHERE order_id=(SELECT lab_order_id FROM medicuria_demo_v4.lab_results WHERE status='corrected')").fetchone()[0] == 1)
            check("original corrected result retained", c.execute("SELECT count(*) FROM medicuria_demo_v4.lab_results WHERE lab_order_id=(SELECT lab_order_id FROM medicuria_demo_v4.lab_results WHERE status='corrected')").fetchone()[0] == 2)
            check("unreleased preliminary and verified results visible", c.execute("SELECT count(*) FROM medicuria_demo_v4.laboratory_worklist WHERE result_status IN ('preliminary','verified') AND released_at IS NULL").fetchone()[0] == 2)
            check("amended imaging report supersedes retained original", c.execute("SELECT count(*) FROM medicuria_demo_v4.imaging_worklist WHERE order_id=(SELECT imaging_order_id FROM medicuria_demo_v4.imaging_reports WHERE status='amended') AND report_status='amended'").fetchone()[0] == 1)
            check("ten emergency financial bypasses", c.execute("SELECT count(*) FROM medicuria_demo_v4.registration_worklist WHERE status='emergency_bypass'").fetchone()[0] == 10)
            check("routine payment pending preserved", c.execute("SELECT count(*) FROM medicuria_demo_v4.registration_worklist WHERE status='awaiting_payment'").fetchone()[0] == 45)
            check("dispensing inventory links complete", c.execute("SELECT (SELECT count(*) FROM medicuria_demo_v4.dispensations)=(SELECT count(*) FROM medicuria_demo_v4.dispensation_stock_moves)").fetchone()[0])
            first_count = c.execute("SELECT COUNT(*) FROM medicuria_demo_v4.audit_events").fetchone()[0]
            c.execute(statement)
            check("idempotent repeat import", c.execute("SELECT COUNT(*) FROM medicuria_demo_v4.audit_events").fetchone()[0] == first_count)

            def refused(connection, name, command, params=None):
                try:
                    connection.execute(command, params)
                except psycopg.Error:
                    connection.execute("ROLLBACK")
                    check(name, True)
                else:
                    raise AssertionError(f"{name}: unexpectedly accepted")

            bad = connect("medicuria_production_guard")
            refused(bad, "database-name guard", statement)
            check("guard created no schema", bad.execute("SELECT to_regnamespace('medicuria_demo_v4')").fetchone()[0] is None)
            rollback = connect("medicuria_demo_rollback")
            corrupt = statement.replace("COMMIT;", "INSERT INTO medicuria_demo_v4.check_ins SELECT '00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000022',now(),'desk';\nCOMMIT;")
            refused(rollback, "broken reference rolls back entire import", corrupt)
            check("failed transaction leaves no partial schema", rollback.execute("SELECT to_regnamespace('medicuria_demo_v4')").fetchone()[0] is None)
            digest = c.execute("SELECT sha256 FROM medicuria_demo_v4.dataset_manifest").fetchone()[0]
            refused(c, "different dataset fingerprint refused", statement.replace(digest, "f"*64))
            check("existing fingerprint retained", c.execute("SELECT sha256 FROM medicuria_demo_v4.dataset_manifest").fetchone()[0] == digest)
            refused(c, "invalid lifecycle state rejected", "UPDATE medicuria_demo_v4.lab_orders SET status='invented'")
            refused(c, "negative charge rejected", "UPDATE medicuria_demo_v4.invoice_lines SET unit_price_fcfa=-1")
            refused(c, "invoice arithmetic constraint", "UPDATE medicuria_demo_v4.invoices SET total_fcfa=1")
            refused(c, "missing patient reference rejected", "UPDATE medicuria_demo_v4.encounters SET patient_id='00000000-0000-0000-0000-000000000022'")
            refused(c, "duplicate open bed rejected", "UPDATE medicuria_demo_v4.bed_assignments SET bed_id=(SELECT bed_id FROM medicuria_demo_v4.bed_assignments WHERE ended_at IS NULL LIMIT 1) WHERE ended_at IS NULL")
            for name, corrupt in [
                ("unpaid registration cannot become cleared", "UPDATE registration_clearances SET status='cleared' WHERE status='awaiting_payment';"),
                ("correction cannot lose original result", "UPDATE lab_results SET previous_result_id=NULL WHERE status='corrected';"),
                ("transfer cannot fake destination", "UPDATE transfers SET to_department_id=from_department_id WHERE status='completed';"),
                ("dispensing cannot use unrelated stock", "UPDATE medication_inventory SET medication_id='00000000-0000-0000-0000-000000000023' WHERE id=(SELECT id FROM medication_inventory LIMIT 1);"),
            ]:
                refused(c, name, "BEGIN; SET LOCAL search_path=medicuria_demo_v4,pg_catalog;"+corrupt+(ROOT/"assertions.sql").read_text()+"COMMIT;")
            admin.execute("CREATE ROLE fixture_reader NOLOGIN")
            c.execute("SET ROLE fixture_reader")
            refused(c, "fixture not exposed to PUBLIC", "SELECT * FROM medicuria_demo_v4.patients")
            c.execute("RESET ROLE")
            c.execute("UPDATE medicuria_demo_v4.patients SET address='Operator edited demo address' WHERE mrn='MC-DEMO-000001'")
            refused(c, "modified fixture row refuses replay", statement)
            check("modified fixture preserved", c.execute("SELECT address FROM medicuria_demo_v4.patients WHERE mrn='MC-DEMO-000001'").fetchone()[0] == 'Operator edited demo address')
            original_address = package["records"]["patients"][0]["address"]
            c.execute("UPDATE medicuria_demo_v4.patients SET address=%s WHERE mrn='MC-DEMO-000001'", (original_address,))

            # Exercise the optional native registry adapter using actual repository migrations, not an invented native schema.
            migration_dir = REPO/"services/clinical-core/db/migration"
            versions = ["001", "003", "005", "023", "046", "177", "211"]
            migration_files = []
            for v in versions:
                file = next(migration_dir.glob(f"V{v}__*.sql"))
                migration_files.append(str(file.relative_to(REPO)))
                c.execute(file.read_text())
            tenant, cell, facility, actor = [uuid.uuid4() for _ in range(4)]
            c.execute("INSERT INTO hospital_cells(cell_id,cell_status) VALUES (%s,'ACTIVE')", (cell,))
            c.execute("INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES (%s,%s,'ACTIVE')", (tenant,cell))
            c.execute("INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES (%s,%s,%s,'SYNTHETIC-500','ACTIVE')", (tenant,cell,facility))
            native = (ROOT/"native-registration.sql").read_text()
            refused(c, "native import requires explicit acknowledgement", native)
            for setting, value in [("medicuria.synthetic_only", "yes"), ("medicuria.demo_tenant", str(tenant)), ("medicuria.demo_facility", str(facility)), ("medicuria.demo_actor", str(actor))]:
                c.execute("SELECT set_config(%s,%s,false)", (setting,value))
            c.execute(native)
            check("native patient registry 500", c.execute("SELECT COUNT(*) FROM patient_master_index").fetchone()[0] == 500)
            check("native demographics 500", c.execute("SELECT COUNT(*) FROM patient_registration_demographics").fetchone()[0] == 500)
            check("native practitioner registry 100", c.execute("SELECT COUNT(*) FROM practitioner_registry").fetchone()[0] == 100)
            check("no professional signing grants fabricated", c.execute("SELECT COUNT(*) FROM professional_authority_grants").fetchone()[0] == 0)
            c.execute(native)
            check("native repeat import idempotent", c.execute("SELECT COUNT(*) FROM patient_master_index").fetchone()[0] == 500)
            c.execute("UPDATE patient_registration_demographics SET legal_name='Existing edited fixture person' WHERE patient_id=(SELECT id FROM medicuria_demo_v4.patients LIMIT 1)")
            refused(c, "changed native identity preserved on replay", native)
            check("no patient overwritten", c.execute("SELECT COUNT(*) FROM patient_registration_demographics WHERE legal_name='Existing edited fixture person'").fetchone()[0] == 1)
            c.execute("SELECT set_config('medicuria.demo_facility',%s,false)", (str(uuid.uuid4()),))
            refused(c, "unknown native facility refused", native)
            report = {"result":"PASS", "postgres_version":version, "tests":len(results), "results":results,
                "dashboard":dashboard, "dataset_sha256":digest, "native_migrations_exercised":migration_files,
                "native_scope":"500 demographics and 100 unverified practitioner directory entries only",
                "installed_application_tested":False, "full_service_import_tested":False}
            output.write_text(json.dumps(report, indent=2)+"\n")
            print(json.dumps({k:v for k,v in report.items() if k not in ("results","native_migrations_exercised")}, indent=2))
            c.close(); bad.close(); rollback.close(); admin.close()
        finally:
            proc.terminate()
            try: proc.wait(timeout=10)
            except subprocess.TimeoutExpired: proc.kill(); proc.wait()
            log.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--pg-bin", type=Path, required=True)
    p.add_argument("--report", type=Path, default=ROOT/"POSTGRES-VERIFICATION.json")
    args = p.parse_args()
    exercise(args.pg_bin, args.report)
