"""Use independent compose networks, DBs and new demo identities for workflow mutations."""
import datetime
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile

here=Path(__file__).resolve().parent
receipt=here/'private-stack.json'
prefix='medicuria-scenario-audit-1209'
if '--round-two' in sys.argv:
    prefix='medicuria-workflow-round-two'
    receipt=here/'workflow-round-stack.json'
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def run(args,**kwargs):
    return subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE,**kwargs)
def save():receipt.write_text(json.dumps(meta,indent=2)+'\n',encoding='utf8')
meta=json.loads(receipt.read_text()) if receipt.exists() else {'project':prefix,'started':now(),'steps':[]}
env=os.environ.copy()
env.update(MEDICURIA_SYNTHETIC_WEB_PORT='20443',MEDICURIA_SYNTHETIC_OIDC_PORT='20444',
           MEDICURIA_SYNTHETIC_HTTP_PORT='20080',MEDICURIA_SYNTHETIC_WEB_HOST='web-synthetic.test',
           MEDICURIA_SYNTHETIC_BIND_ADDRESS='127.0.0.1',MEDICURIA_SYNTHETIC_ISSUER='https://oidc-synthetic.test')
tmp=Path(tempfile.gettempdir())/'medicuria-scenario-audit-src-1209'
tmp.mkdir(exist_ok=True)
source=tmp/'source'
backup_scratch=tmp/'backup-scratch'
backup_scratch.mkdir(exist_ok=True)
env['MEDICURIA_BACKUP_HOST_DIR']=str(backup_scratch)
meta.setdefault('configurationHead',run(['git','rev-parse','origin/main']).stdout.decode().strip())
if not source.exists():
    tar=tmp/'source.tar'
    meta['configurationHead']=run(['git','rev-parse','origin/main']).stdout.decode().strip()
    run(['git','-c','core.autocrlf=false','archive','--format=tar','-o',str(tar),meta['configurationHead'],'deploy/synthetic','deploy/production/commissioning','services'],check=True)
    with tarfile.open(tar) as handle:handle.extractall(source,filter='data')
compose=['docker','compose','--project-name',prefix,'-f',str(source/'deploy/synthetic/compose.yaml'),'-f',str(source/'deploy/synthetic/compose.e2e.yaml'),'--profile','tools']
cfg=json.loads(run(compose+['config','--format','json'],env=env,check=True).stdout)
assert all(x['name'].startswith(prefix+'_') and not x.get('external') for x in [*cfg['volumes'].values(),*cfg['networks'].values()])
assert all(p.get('host_ip')=='127.0.0.1' and str(p.get('published')) in {'20443','20444','20080'} for s in cfg['services'].values() for p in s.get('ports',[]))
assert all(x.get('read_only') or Path(x['source']).resolve()==backup_scratch.resolve() for s in cfg['services'].values() for x in s.get('volumes',[]) if x['type']=='bind')
def step(name,args):
    entry={'step':name,'start':now()};meta['steps'].append(entry);save()
    r=run(compose+args,env=env);entry.update(exit=r.returncode,end=now());save()
    if r.returncode:
        # Allowlist infrastructure diagnostics only. No service log values leave this process.
        combined=(r.stdout+r.stderr).decode(errors='replace').lower()
        entry['diagnostic']=[x for x in ['unhealthy','failed to complete successfully','port is already allocated','no such image','error','exited','unable to find','permission denied','not found','timeout'] if x in combined]
        save()
    return r.returncode
if '--cleanup' in sys.argv:
    # Compose-generated resource names and ownership prefix have already been validated above.
    step('remove this disposable project and its volumes',['down','--volumes','--remove-orphans'])
    meta['cleanup']=now();save()
elif '--seed-only' in sys.argv:
    step('seed scoped synthetic roles and records',['run','--rm','--no-deps','seed'])
elif '--start' in sys.argv:
    if '--fresh-reserved-issuer' in sys.argv:
        meta['previousFixtureLimit']='The installed clinical image refused the path-form synthetic issuer. Recreated the audit-only project using its documented reserved issuer hostname.'
        if step('remove first disposable fixture before issuer correction',['down','--volumes','--remove-orphans'])!=0:raise SystemExit(1)
    meta['issuer']=env['MEDICURIA_SYNTHETIC_ISSUER']
    selected=['oidc-issuer','clinical-core','scheduling-core','operations-core','privacy-core','web','tls-edge']
    meta['services']=selected;meta['origin']='https://web-synthetic.test:20443';save()
    if step('start isolated services',['up','-d','--no-build',*selected])==0:
        step('seed scoped synthetic roles and records',['run','--rm','--no-deps','seed'])
elif '--state' in sys.argv:
    r=run(compose+['ps','-a','--format','json'],env=env,check=True)
    meta['observedServices']=[{k:v.get(k) for k in ['Service','State','Health','ExitCode','Image','ID']} for v in map(json.loads,r.stdout.splitlines())]
    meta['observedAt']=now();save()
