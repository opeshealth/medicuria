"""Verify and restore only the pre-restart running Medicuria demo containers by immutable ID."""
from pathlib import Path
import subprocess as sp,sys,time,datetime,json
p=Path(__file__).resolve().parent;f=p/'workflow-round-restart.json'
def read():return json.loads(f.read_text())
def save(r):f.write_text(json.dumps(r,indent=2)+'\n',encoding='utf8')
def now():return datetime.datetime.now(datetime.UTC).isoformat()
def run(args,limit):return sp.run(args,capture_output=True,text=True,timeout=limit)
for _ in range(105):
 r=read()
 if 'restartExit' in r or 'restartTimeoutSeconds' in r:break
 time.sleep(2)
else:raise SystemExit('Restart command has not returned')
r['postChecksStarted']=now();save(r)
for i in range(30):
 try:
  v=run(['docker','version','--format','{{.Server.Version}}'],15)
  if v.returncode==0 and v.stdout.strip():r['engineVersion']=v.stdout.strip();r['engineAvailable']=now();save(r);break
 except sp.TimeoutExpired:pass
 time.sleep(2)
else:raise SystemExit('Docker server has not returned')
members=r['demoBefore'];assert len(members)==len({v['id'] for v in members}) and all(x['project']=='medicuria-synthetic' for x in members)
ids=[x['id'] for x in members]
def state():
 z=run(['docker','inspect','--format','{{.Id}} {{.State.Status}} {{with (index .State "Health")}}{{.Status}}{{else}}none{{end}}',*ids],45);assert z.returncode==0
 return {a[0]:a[1:] for a in map(str.split,z.stdout.splitlines())}
before=state();r['autoRunning']=sum(s[0]=='running' for s in before.values());save(r)
# These IDs were running immediately before restart. The existing database volumes, quorum configuration and service definitions are retained.
if any(x[0]!='running' for x in before.values()):
 def phase(x):
  n=x['service'];return 0 if n.startswith('pg-') else 1 if n in ('postgres','oidc-issuer') else 3 if n in ('web','tls-edge') or 'relay' in n else 2
 r['startedPreviouslyRunning']=[]
 for group in (0,1,2,3):
  batch=[v for v in members if phase(v)==group and before[v['id']][0] in ['created','exited'] and not any(w in v['service'] for w in ['seed','migration','restore','backup-job'])]
  if batch:
   start=run(['docker','start',*[x['id'] for x in batch]],100);r['startedPreviouslyRunning'].append({'services':[x['service'] for x in batch],'exit':start.returncode,'time':now()});save(r)
  if group<2:time.sleep(3)
for _ in range(24):
 st=state()
 if all(v[0]=='running' and v[1] in ('healthy','none') for v in st.values()):break
 time.sleep(4)
r['servicesAfter']=[{'service':x['service'],'state':st[x['id']][0],'health':st[x['id']][1]} for x in members];r['servicesChecked']=now();save(r)
for i in range(8):
 try:
  v=run(['curl.exe','--ssl-revoke-best-effort','--max-time','12','-sS','-o','NUL','-w','%{http_code}','https://medicuria.hospital:13443/login'],14)
  r['demoLogin']={'status':int(v.stdout.strip() or 0),'exit':v.returncode,'time':now()};save(r)
  if v.returncode==0 and v.stdout.strip()=='200':break
 except sp.TimeoutExpired:pass
 time.sleep(3)
print('Engine',r['engineVersion'],'running',sum(v[0]=='running' for v in st.values()),'of',len(st),'login',r.get('demoLogin'))
