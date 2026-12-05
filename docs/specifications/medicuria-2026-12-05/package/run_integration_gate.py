#!/usr/bin/env python3
"""M17 isolated integration gate. No hospital database, no automatic pulls or grants outside a new scratch container.
Default action is prerequisite inspection only. --run explicitly starts a disposable local Docker PostgreSQL.
"""
from __future__ import annotations
import argparse, hashlib, json, os, re, secrets, shutil, subprocess, sys, tempfile, time
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).resolve().parent
PATCH = HERE / 'MEDICURIA_M17_E1abc2_Integration_Corrected.patch'
PIN = HERE / 'pinned-source.json'
PG_IMAGE = 'postgres:18.6'
LANES = [
 ('baseline', 'baseline', ['SpecialtyAdmissionTest','Issue71ModuleGateFilterTest','SpecialtyPgIntegrationTest','SpecialtyJwtHttpIntegrationTest'], 'MEDICURIA_M17_PG_TEST', False),
 ('populated_upgrade', 'e1b', ['SpecialtyDefinitionMigrationPgTest'], 'MEDICURIA_M17_E1B_UPGRADE_TEST', False),
 ('installation', 'install', ['PackageInstallerPgIntegrationTest'], 'MEDICURIA_M17_INSTALL_PG_TEST', False),
 ('typed_superuser_owner', 'typed', ['TypedRecordPgIntegrationTest'], 'MEDICURIA_M17_TYPED_PG_TEST', False),
 ('typed_restricted_owner', 'typed', ['TypedRecordPgIntegrationTest'], 'MEDICURIA_M17_TYPED_PG_TEST', True),
]

class GateFailure(RuntimeError): pass

def digest(path): return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def clean_env():
    # Refuse to inherit configured MEDICURIA or database credentials into any test lane.
    return {k:v for k,v in os.environ.items() if not k.startswith(('MEDICURIA_','PG','POSTGRES_')) and k not in ('JAVA_TOOL_OPTIONS','JDK_JAVA_OPTIONS','_JAVA_OPTIONS','MAVEN_OPTS','MAVEN_ARGS')}

def command(args, *, cwd=None, env=None, input_text=None, timeout=60, check=True):
    result = subprocess.run(args,cwd=cwd,env=env if env is not None else clean_env(),input=input_text,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=timeout)
    if check and result.returncode: raise GateFailure(f'{args[0]} exited {result.returncode}')
    return result

def inspect_environment(image):
    facts={}; issues=[]
    for exe in ('git','java','javac','mvn','node','docker'):
        if not shutil.which(exe): issues.append(f'missing executable: {exe}')
    for exe,args,pat in [('java',['java','-version'],r'version "25(?:[.\s+\-\"])'),('javac',['javac','-version'],r'\bjavac\s+25(?:[.\s+\-]|$)'),('mvn',['mvn','-v'],r'Java version:\s*25(?:[.,\s+\-]|$)'),('node',['node','--version'],r'^v24\.')]:
        if not shutil.which(exe): continue
        try:
            r=command(args,check=False,timeout=20); facts[exe]=r.stdout.strip().splitlines()[:6]
            if r.returncode or not re.search(pat,r.stdout): issues.append(f'{exe}: target version not available')
        except (OSError,subprocess.TimeoutExpired): issues.append(f'{exe}: version inspection failed')
    if shutil.which('docker'):
        try:
            override=os.environ.get('DOCKER_HOST','')
            if override and not (override.startswith('unix://') or override.startswith('npipe://./pipe/')): raise GateFailure('remote Docker endpoint refused')
            ctx=command(['docker','context','show']).stdout.strip()
            context=json.loads(command(['docker','context','inspect',ctx]).stdout)
            endpoint=override or context[0]['Endpoints']['docker']['Host']
            if not (endpoint.startswith('unix://') or endpoint.startswith('npipe://./pipe/')): raise GateFailure('remote Docker endpoint refused')
            facts['docker_context']=ctx
            facts['docker_server']=command(['docker','version','--format','{{.Server.Version}}']).stdout.strip()
            image_id=command(['docker','image','inspect','--format','{{.Id}}',image]).stdout.strip()
            if not re.fullmatch(r'sha256:[0-9a-f]{64}',image_id): raise GateFailure('local image identity unavailable')
            facts['image_id']=image_id
        except (GateFailure,KeyError,IndexError,ValueError,OSError,subprocess.TimeoutExpired) as exc:
            issues.append('local Docker or preloaded PostgreSQL image unavailable: '+str(exc))
    facts['ready']=not issues;facts['blockers']=issues
    return facts

def reports_for(directory, required):
    """Read only fresh Surefire XML generated in this lane. Missing/skip/zero/duplicate are failures."""
    found={}
    for f in sorted(Path(directory).glob('TEST-*.xml')):
        root=ET.parse(f).getroot()
        if root.tag!='testsuite': raise GateFailure('unexpected Surefire XML root')
        name=root.attrib.get('name','').split('.')[-1]
        if name not in required: raise GateFailure('unexpected test class in lane: '+name)
        if name in found: raise GateFailure('duplicate class report: '+name)
        try: counts={k:int(root.attrib[k]) for k in ('tests','failures','errors','skipped')}
        except (ValueError,KeyError): raise GateFailure('incomplete Surefire counters: '+name)
        cases=root.findall('testcase')
        if counts['tests']<=0 or len(cases)!=counts['tests'] or any(v<0 for v in counts.values()) or any(counts[k] for k in ('failures','errors','skipped')) or any(any(c.find(k) is not None for k in ('failure','error','skipped')) for c in cases):
            raise GateFailure('non-passing or skipped test class: '+name)
        found[name]={**counts,'xml_sha256':digest(f)}
    missing=set(required)-found.keys()
    if missing: raise GateFailure('missing required test classes: '+', '.join(sorted(missing)))
    return found

def require_local_report(text, kind):
    if kind == 'python':
        count = re.search(r'^Ran (\d+) tests? in ', text, re.M)
        if not count or int(count[1]) < 1 or not re.search(r'^OK\s*$', text, re.M):
            raise GateFailure('Python test evidence missing or skipped')
        return int(count[1])
    if kind == 'node':
        values = dict(re.findall(r'^# (tests|pass|fail|cancelled|skipped|todo) (\d+)\s*$', text, re.M))
        if set(values) != {'tests','pass','fail','cancelled','skipped','todo'}:
            raise GateFailure('Node TAP counters missing')
        numbers = {k:int(v) for k,v in values.items()}
        if numbers['tests'] < 1 or numbers['pass'] != numbers['tests'] or any(numbers[k] for k in ('fail','cancelled','skipped','todo')):
            raise GateFailure('Node tests failed, skipped or incomplete')
        return numbers['pass']
    raise GateFailure('unknown local report type')

def safe_output(path, repo):
    out=Path(path).resolve(); root=Path(repo).resolve()
    if out==root or root in out.parents: raise GateFailure('evidence directory must be outside source checkout')
    out.mkdir(mode=0o700,parents=False,exist_ok=False)
    return out

def redact(s, values):
    for secret in sorted(set(values),key=len,reverse=True):
        if secret: s=s.replace(secret,'[SCRATCH_CREDENTIAL_REDACTED]')
    return s

def write_json(path,data): Path(path).write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')

def execute(repo, output, facts, timeout, image):
    report={'status':'BLOCKED','source_head':json.loads(PIN.read_text())['commit'],'patch_sha256':digest(PATCH),'environment':facts,'lanes':{},'clinical_acceptance':'NOT_EVALUATED','production_activation':'NOT_AUTHORIZED','authority_adapters':'UNCOMMISSIONED','repo_writes':False,'cleanup':[]}
    worktree=None; temp=None; container=None
    env=clean_env()
    password=secrets.token_hex(24); install=secrets.token_hex(24); writer=secrets.token_hex(24); commissioner=secrets.token_hex(24); migrator=secrets.token_hex(24)
    credentials=[password,install,writer,commissioner,migrator,'m17-ci-only']
    def run(args, label, *, cwd=None, e=None, input_text=None, maxwait=None):
        r=command(args,cwd=cwd,env=e or env,input_text=input_text,timeout=maxwait or timeout,check=False)
        (output/(label+'.log')).write_text(redact(r.stdout,credentials),encoding='utf-8')
        if r.returncode: raise GateFailure(f'{label} failed (exit {r.returncode}); inspect evidence log')
        return r.stdout.strip()
    def psql(sql,label):
        return run(['docker','exec','-i','-e','PGPASSWORD',container,'psql','-X','-U','postgres','-d','postgres','-At','-v','ON_ERROR_STOP=1'],label,e={**env,'PGPASSWORD':password},input_text=sql+'\n',maxwait=30)
    try:
        if not facts['ready']: raise GateFailure('target environment prerequisites unavailable')
        run([sys.executable,str(HERE/'preflight.py'),str(repo)],'source_preflight',maxwait=90)
        temp=Path(tempfile.mkdtemp(prefix='medicuria-m17-gate-'));worktree=temp/'checkout'
        run(['git','-C',str(repo),'worktree','add','--detach',str(worktree),report['source_head']],'worktree',maxwait=180)
        run(['git','apply','--check','--whitespace=error-all',str(PATCH)],'patch_check',cwd=worktree)
        run(['git','apply','--whitespace=error-all',str(PATCH)],'patch_apply',cwd=worktree)
        run(['git','diff','--check'],'patch_whitespace',cwd=worktree)
        if digest(HERE/'MEDICURIA_M17_Specialty_Framework_v1.0.json') != json.loads(PIN.read_text())['designSpecSHA256']:
            raise GateFailure('pinned specialty design inventory changed')
        python_report=run([sys.executable,'-m','unittest','discover','-v','-s','tests','-p','test_m17_*.py'],'static_contracts',cwd=worktree,e={**env,'PYTHONDONTWRITEBYTECODE':'1','MEDICURIA_M17_DESIGN_SPEC':str(HERE/'MEDICURIA_M17_Specialty_Framework_v1.0.json')})
        node_report=run(['node','--test','--test-reporter=tap','tests/m17_specialty_web.test.mjs','tests/m17_registry_native_import.test.mjs'],'web_contracts',cwd=worktree)
        report['local_contract_checks']={'python':require_local_report(python_report,'python'),'node':require_local_report(node_report,'node')}
        name='medicuria-m17-gate-'+secrets.token_hex(8)
        image_id=facts['image_id']
        container=run(['docker','run','--pull=never','-d','--rm','--name',name,'--network','bridge','-e','POSTGRES_PASSWORD','-p','127.0.0.1::5432',image_id],'container_start',e={**env,'POSTGRES_PASSWORD':password},maxwait=90)
        if not re.fullmatch(r'[0-9a-f]{64}',container): container=None; raise GateFailure('unexpected scratch container identity')
        for _ in range(90):
            r=command(['docker','exec',container,'pg_isready','-U','postgres','-d','postgres'],check=False,timeout=5)
            if r.returncode==0:
                # PostgreSQL entrypoint can briefly start an initial server. Require the real TCP endpoint below as well.
                r=command(['docker','exec',container,'pg_isready','-h','127.0.0.1','-U','postgres','-d','postgres'],check=False,timeout=5)
                if r.returncode==0: break
            time.sleep(1)
        else: raise GateFailure('scratch PostgreSQL did not become ready')
        if psql('SHOW server_version_num;','pg_version')!='180006': raise GateFailure('exact PostgreSQL 18.6 required')
        port=run(['docker','port',container,'5432/tcp'],'pg_port',maxwait=20)
        match=re.fullmatch(r'127\.0\.0\.1:([0-9]{1,5})',port)
        if not match or not 1<=int(match[1])<=65535: raise GateFailure('unexpected non-loopback database endpoint')
        report['postgresql_version_num']='180006'
        role_passwords={'medicuria_specialty_runtime':'m17-ci-only','medicuria_specialty_installer':install,'medicuria_specialty_typed_writer':writer,'medicuria_specialty_typed_commissioner':commissioner,'medicuria_m17_test_migrator':migrator}
        role_sql='\n'.join(f"CREATE ROLE {role} LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD '{pw}';" for role,pw in role_passwords.items())
        psql(role_sql,'scratch_roles')
        service=worktree/'services/specialty-core';reports=service/'target/surefire-reports'
        for lane,prefix,classes,opt,restricted in LANES:
            db=f'medicuria_m17_{prefix}_{secrets.token_hex(6)}'
            owner='medicuria_m17_test_migrator' if restricted else 'postgres'
            psql(f'CREATE DATABASE {db} OWNER {owner};','create_'+lane)
            e={**env,opt:'1','MEDICURIA_M17_TEST_JDBC_URL':f'jdbc:postgresql://127.0.0.1:{match[1]}/{db}', 'MEDICURIA_M17_TEST_ADMIN_USER':'postgres','MEDICURIA_M17_TEST_ADMIN_PASSWORD':password,'MEDICURIA_M17_TEST_RUNTIME_PASSWORD':'m17-ci-only','MEDICURIA_M17_TEST_INSTALLER_PASSWORD':install,'MEDICURIA_M17_TEST_TYPED_WRITER_PASSWORD':writer,'MEDICURIA_M17_TEST_TYPED_COMMISSIONER_PASSWORD':commissioner,'MEDICURIA_M17_TEST_MIGRATOR_PASSWORD':migrator}
            if restricted: e['MEDICURIA_M17_RESTRICTED_OWNER_TEST']='1'
            if reports.exists(): raise GateFailure('stale Surefire reports before lane '+lane)
            run(['mvn','-B','-ntp','-Dtest='+','.join(classes),'-DfailIfNoTests=true','test'],lane,cwd=service,e=e)
            counts=reports_for(reports,classes)
            lane_out=output/(lane+'-reports');lane_out.mkdir(mode=0o700)
            for f in reports.glob('TEST-*.xml'):
                (lane_out/f.name).write_text(redact(f.read_text(encoding='utf-8'),credentials),encoding='utf-8')
            shutil.rmtree(reports)  # only generated reports in our disposable checkout
            report['lanes'][lane]={'status':'PASSED','test_classes':counts,'migration_owner':owner}
        report['status']='SYNTHETIC_INTEGRATION_PASSED_NOT_CLINICALLY_AUTHORIZED'
    except (GateFailure,OSError,subprocess.TimeoutExpired,ValueError,ET.ParseError) as exc:
        report['failure']=redact(str(exc),credentials)
    finally:
        if container:
            try:
                r=command(['docker','rm','-f','-v',container],timeout=60,check=False);report['cleanup'].append({'container_removed':r.returncode==0})
            except Exception: report['cleanup'].append({'container_removed':False})
        if worktree and worktree.exists():
            try:
                r=command(['git','-C',str(repo),'worktree','remove','--force',str(worktree)],check=False,timeout=120);report['cleanup'].append({'scratch_worktree_removed':r.returncode==0})
            except Exception: report['cleanup'].append({'scratch_worktree_removed':False})
        if temp and temp.exists() and not any(not all(x.values()) for x in report['cleanup']):
            try: temp.rmdir()
            except OSError: pass
        if any(not all(x.values()) for x in report['cleanup']):
            report['status']='BLOCKED_CLEANUP';report['cleanup_review_required']=True
        write_json(output/'integration-evidence.json',report)
    return report

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--repo',type=Path);p.add_argument('--output',type=Path);p.add_argument('--run',action='store_true');p.add_argument('--postgres-image',default=PG_IMAGE);p.add_argument('--timeout-seconds',type=int,default=1800)
    a=p.parse_args();facts=inspect_environment(a.postgres_image)
    if not a.run:
        print(json.dumps({'status':'PREREQUISITES_ONLY' if facts['ready'] else 'BLOCKED',**facts},indent=2));return 0 if facts['ready'] else 2
    if not a.repo or not a.output or not 60<=a.timeout_seconds<=7200: p.error('--run requires --repo, --output, and timeout between 60 and 7200 seconds')
    try: output=safe_output(a.output,a.repo)
    except (GateFailure,OSError) as exc: print('REFUSED:',exc,file=sys.stderr);return 2
    report=execute(a.repo.resolve(),output,facts,a.timeout_seconds,a.postgres_image);print(json.dumps({'status':report['status'],'completed_lanes':list(report['lanes']),'evidence':str(output/'integration-evidence.json'),'failure':report.get('failure')},indent=2));return 0 if report['status']=='SYNTHETIC_INTEGRATION_PASSED_NOT_CLINICALLY_AUTHORIZED' else 2

if __name__=='__main__': raise SystemExit(main())
