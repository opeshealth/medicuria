"""Isolated Java/PG refund-control audit using the fetched main source and local Maven cache."""
import datetime
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import tarfile
import tempfile
import time
import uuid
import xml.etree.ElementTree as ET

root = Path.cwd()
evidence = Path(__file__).resolve().parents[1] / 'evidence' / 'refund-db.json'
commit = 'e9b8f77d232422c19a4dc654d64fb8c0aacca9f2'
selected = 'BillingPgTest#refundNeedsIndependentApprovalCannotExceedPaymentAndReopensTheInvoice'
result = {'head': commit, 'method': selected, 'started': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'network': 'private container namespace, no published ports'}
def run(*args, **opts):
    return subprocess.run(list(args), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, **opts)
def save():
    evidence.write_text(json.dumps(result, indent=2)+'\n', encoding='utf-8')
work = Path(tempfile.mkdtemp(prefix='medicuria-audit-refund-'))
db_id = None
admin_pwd = secrets.token_hex(24)
runtime_pwd = secrets.token_hex(24)
try:
    archive = work / 'source.tar'
    subprocess.run(['git','archive','-o',str(archive),commit,'services/operations-core'],check=True)
    with tarfile.open(archive) as af:
        af.extractall(work, filter='data')
    ops = work/'services'/'operations-core'
    db = run('docker','run','--rm','--network','none','--cpus','1','--memory','500m','--name','medicuria-audit-refund-'+uuid.uuid4().hex[:10],'-d','--tmpfs','/var/lib/postgresql:rw,size=330m','-e','POSTGRES_PASSWORD','-e','POSTGRES_DB=audit','postgres:18.6',env=dict(os.environ,POSTGRES_PASSWORD=admin_pwd))
    if db.returncode: raise RuntimeError('isolated DB creation failed')
    db_id=db.stdout.decode().strip().splitlines()[-1]
    if not re.fullmatch('[a-f0-9]{64}',db_id): raise RuntimeError('unexpected container ID')
    for i in range(55):
        if run('docker','exec',db_id,'pg_isready','-h','127.0.0.1','-U','postgres').returncode==0: break
        time.sleep(1)
    def sql(source):
        return run('docker','exec','-i',db_id,'psql','-X','-q','-v','ON_ERROR_STOP=1','-U','postgres','-d','audit',input=source)
    init=sql(f"CREATE ROLE medicuria_operations_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '{runtime_pwd}';".encode())
    if init.returncode: raise RuntimeError('restricted role creation failed')
    migrations=sorted((ops/'db/migration').glob('V*.sql'),key=lambda f:int(re.match(r'V(\d+)',f.name)[1]))
    combined=b'\n'.join(b'\\echo '+f.name.encode()+b'\n'+f.read_bytes() for f in migrations)
    migrated=sql(combined)
    lines=migrated.stdout.decode(errors='replace').splitlines()
    result['migrationsInSource']=len(migrations)
    if migrated.returncode:
        result['migrationAtFailure']=next((s for s in reversed(lines) if re.match(r'^V\d+__',s)),None)
        result['migrationError']=next((s[:240] for s in reversed(lines) if 'ERROR:' in s),'unknown')
        raise RuntimeError('migration failed')
    result['server']=sql(b'SELECT version();').stdout.decode(errors='replace').strip().splitlines()[2].strip()
    result['databaseGuardInstalled']=b'm19_refund_independent' in sql(b"SELECT conname FROM pg_constraint WHERE conname='m19_refund_independent' AND convalidated").stdout
    mv_env=dict(os.environ,MEDICURIA_OPS_TEST_DB_PASSWORD=runtime_pwd,MEDICURIA_OPS_TEST_ADMIN_PASSWORD=admin_pwd)
    compiled=run('docker','run','--rm','--cpus','1','--memory','950m','--network','container:'+db_id,'-v',f'{ops}:/work','-v',f'{Path.home() / ".m2/repository"}:/cache:ro','-w','/work','-e','MEDICURIA_OPS_PG_TEST=1','-e','MEDICURIA_OPS_TEST_DB_PASSWORD','-e','MEDICURIA_OPS_TEST_ADMIN_PASSWORD','-e','MEDICURIA_OPS_TEST_DB_USER=medicuria_operations_runtime','-e','MEDICURIA_OPS_TEST_ADMIN_USER=postgres','-e','MEDICURIA_OPS_TEST_JDBC_URL=jdbc:postgresql://127.0.0.1:5432/audit','-e','MEDICURIA_OPS_TEST_ADMIN_JDBC_URL=jdbc:postgresql://127.0.0.1:5432/audit','-e','MAVEN_OPTS=-Xmx450m','maven:3.9-eclipse-temurin-25','mvn','-o','-B','-ntp','-Dmaven.repo.local=/cache','-DargLine=-Xmx220m','-Dtest='+selected,'test',env=mv_env, timeout=600)
    log=compiled.stdout.decode(errors='replace').replace(admin_pwd,'[redacted]').replace(runtime_pwd,'[redacted]')
    (work/'maven.log').write_text(log,encoding='utf-8')
    result['mavenExit']=compiled.returncode
    result['cases']=[]
    for xml in (ops/'target/surefire-reports').glob('TEST-*.xml'):
        for case in ET.parse(xml).iter('testcase'):
            status=next((k for k in ['failure','error','skipped'] if case.find(k) is not None),'pass')
            result['cases'].append({'name':case.get('name'),'result':status})
    if not result['cases']: result['buildDiagnostic']=next((s[:250] for s in log.splitlines() if '[ERROR]' in s),'no test report')
except Exception as e:
    result['error']=str(e)[:220]
finally:
    if db_id and re.fullmatch('[a-f0-9]{64}',db_id):
        result['removedIsolatedDatabase']=run('docker','rm','-f','-v',db_id).returncode==0
    result['finished']=datetime.datetime.now(datetime.timezone.utc).isoformat()
    save()
    print(json.dumps(result))
