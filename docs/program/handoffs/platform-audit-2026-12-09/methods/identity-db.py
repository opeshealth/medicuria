"""Run the repository's real role-profile and database-role checks in a private PG cluster."""
import subprocess as sp
import json
import os
import re
import sys
import time
from pathlib import Path
from datetime import datetime, timezone

def run(*args, **kw):
    return sp.run(args, capture_output=True, timeout=100, **kw)

def container(proc):
    value=proc.stdout.decode().strip()
    if proc.returncode or not re.fullmatch('[a-f0-9]{64}',value):
        raise RuntimeError('temporary container unavailable')
    return value

def now():
    return datetime.now(timezone.utc).isoformat()

head='e9b8f77d232422c19a4dc654d64fb8c0aacca9f2'
workflows='--workflow-retest' in sys.argv
commissioning='--commissioning' in sys.argv
artifact='scenarios/workflow-round-identity.json' if workflows else 'evidence/identity-db.json'
if commissioning:artifact='evidence/rbac-commissioning.json'
out={'started':now(),'head':head,'database':'PostgreSQL 18.6, isolated network, no published ports','files':[]}
db=node=None
try:
    # The repository's identity role fixture uses this disposable local credential.
    cfg=dict(os.environ,POSTGRES_PASSWORD='test-only-never-use-production',POSTGRES_DB='medicuria_oidc_test')
    db=container(run('docker','run','-d','--rm','--network','none','--cpus','1','--memory','550m','--tmpfs','/var/lib/postgresql:rw,size=250m','-v',str(Path.cwd()/'node_modules')+':/tmp/test/node_modules:ro','-e','POSTGRES_PASSWORD','-e','POSTGRES_DB','postgres:18.6',env=cfg))
    binary=run('docker','run','--rm','--network','none','--entrypoint','tar','node:26-bookworm-slim',
               '-chf','-','-C','/','usr/local/bin/node','usr/lib/x86_64-linux-gnu/libatomic.so.1')
    if binary.returncode or run('docker','exec','-i',db,'tar','-xf','-','-C','/',input=binary.stdout).returncode:
        raise RuntimeError('could not copy the test runtime')
    files=['tests/identity_db_role_postgres.test.mjs','tests/m33_role_profiles_postgres.test.mjs']
    included=['services/identity/db','apps/web/lib']
    if workflows:
        files=['tests/m33_screens_postgres.test.mjs','tests/m33_grant_admin_api_postgres.test.mjs']
        included+=['services/identity/sync','services/operations-core/db/migration/V001__seven_operations_cells.sql','services/operations-core/db/migration/V002__workforce_and_operational_evidence.sql','tests/fixtures/m33_p03_test_owner.sql']
    if commissioning:
        files=['tests/m33_authority_commissioning_postgres.test.mjs','tests/m33_role_profiles_postgres.test.mjs']
        included+=['services/identity/sync','services/hr-payroll-core/db/migration','deploy/production/commissioning/m24_gate_authority.sql']
    archive=sp.check_output(['git','archive','--prefix=test/',head,*included,*files])
    if run('docker','cp','-',db+':/tmp',input=archive).returncode:
        raise RuntimeError('source copy failed')
    for _ in range(40):
        if not run('docker','exec',db,'pg_isready','-h','127.0.0.1').returncode:
            break
        time.sleep(0.5)
    for i,name in enumerate(files):
        env=dict(os.environ,PGPASSWORD=cfg['POSTGRES_PASSWORD'])
        database='medicuria_oidc_test'
        options=[]
        if workflows or commissioning:
            database='identity_workflow_'+str(i)
            run('docker','exec',db,'createdb','-U','postgres',database).check_returncode()
        if workflows:
            pattern=r'^(setup:|S02 accounts:|S04 privileges:|S06 sessions:|S01 list )' if i==0 else r'^(setup:|maker-checker over HTTP core|revoke needs reason|sync feed: writer)'
            options.append('--test-name-pattern='+pattern)
        proc=run('docker','exec','-w','/tmp/test','-e','PGPASSWORD','-e','PGDATABASE='+database,'-e','MEDICURIA_POSTGRES_INTEGRATION=1',db,'node','--test','--test-reporter=tap',*options,name,env=env)
        tap=proc.stdout.decode(errors='replace')
        cases=[{'outcome':'skip' if '# SKIP' in title else 'fail' if fail else 'pass','case':title.split(' #')[0]} for fail,title in re.findall(r'^(not )?ok \d+ - (.*)$',tap,re.M)]
        out['files'].append({'file':name,'exit':proc.returncode,'options':options,'cases':cases,'failureClass':re.findall(r"code: '([A-Z\d_]+)'",tap)[:3],'runnerError':proc.stderr.decode(errors='replace')[:100] if not workflows else ('stderr present' if proc.stderr else '')})
        if workflows and i==1 and proc.returncode==0:
            # Only a count leaves the disposable database. Correlate the actual issued grant
            # and both audit actors with the same approved request and its later revocation.
            query="""
            SELECT count(*) FROM medicuria_identity.grant_requests r
            JOIN medicuria_identity.workforce_grants g USING (cell_id,facility_id,actor_id)
            JOIN medicuria_identity.admin_audit m USING (cell_id,facility_id,actor_id,request_id)
            JOIN medicuria_identity.admin_audit a USING (cell_id,facility_id,actor_id,request_id)
            WHERE r.status='APPROVED' AND g.permissions=r.permissions
              AND g.source_ref='maker-checker:'||r.request_id::text
              AND g.valid_until=r.valid_until AND g.shift_from=r.shift_from AND g.shift_until=r.shift_until
              AND g.valid_until>a.occurred_at AND g.approved_by=r.decided_by AND r.requested_by<>r.decided_by
              AND m.kind='GRANT_REQUESTED' AND m.admin_id=r.requested_by
              AND a.kind='GRANT_APPROVED' AND a.admin_id=r.decided_by AND a.seq>m.seq
              AND NOT g.active AND g.grant_revision=2 AND g.revoked_by<>r.decided_by;
            """
            checked=run('docker','exec','-i',db,'psql','-XAtq','-v','ON_ERROR_STOP=1','-U','postgres','-d',database,input=query.encode())
            value=checked.stdout.decode().strip()
            out['persistedApproval']={'time':now(),'queryExit':checked.returncode,
                'correlatedRecords':int(value) if checked.returncode==0 and value.isdigit() else None,
                'matched':['scope','beneficiary','request identity','permissions','shift','expiry','requester and independent approver','approval audit','separate revoker','revision two after revocation']}
except Exception as e:
    out['error']=type(e).__name__+': '+str(e)[:100]
finally:
    for key,value in [('database',db),('node',node)]:
        if value:
            out[key+'Removed']=run('docker','rm','-fv',value).returncode==0
    out['finished']=now()
    destination=Path(__file__).resolve().parents[1]/artifact
    if (workflows or commissioning) and destination.exists():
        prior=json.loads(destination.read_text())
        out['earlierRuns']=[*prior.pop('earlierRuns',[]),prior]
    destination.write_text(json.dumps(out,indent=2)+'\n')
