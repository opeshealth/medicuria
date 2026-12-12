"""Check all report links, inventory cardinalities and receipt completeness, then record file digests."""
import datetime as dt
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import unquote,urlsplit

base=Path(__file__).resolve().parents[1]
ev=base/'evidence'
def get(file):return json.loads(file.read_text(encoding='utf-8-sig'))
def rec(name):return get(ev/(name+'.json'))
files=list(base.glob('*.md'));bad=[]
for f in files:
    for name,link in re.findall(r'\[([^\]]+)\]\(([^)]+)\)',f.read_text(encoding='utf8')):
        t=urlsplit(link)
        if t.scheme or not t.path:continue
        if not (f.parent/unquote(t.path)).exists():bad.append({'file':f.name,'link':link})
def check(ok,why):
    if not ok:bad.append({'check':why})
inventory=get(base.parent/'platform-audit-plan-2026-12-09/coverage.json')
modules=(base/'MODULES.md').read_text(encoding='utf8')
check(all('## '+r['id']+' '+r['name'] in modules for r in inventory['modules']) and len(inventory['modules'])==40,'40 module sections')
check(len(set(row['id'] for row in rec('demo-screens')['rows']))==len(inventory['screens'])==272,'272 distinct registered screen receipts')
check(len(set(r['card'] for r in rec('demo-role-homes')['rows'] if r['expectedPath']))==186,'186 confirmed role homes')
check(all(x['id'] in modules for x in inventory['designWorkflows']) and len(inventory['designWorkflows'])==64,'64 design workflows')
check(len(rec('account-permissions')['demoAccountRows'])==186 and len(inventory['roleProfiles'])==69,'account and role inventory')
check(len(rec('programme-ui')['pages'])==58,'58 programme visits')
check(len(rec('code-dispositions'))==155 and len(rec('settings-source-map'))==182,'code and setting coverage')
for prefix,expected in [('print-previews',376),('document-previews',307)]:
    r=rec(prefix);check(bool(r.get('finished')) and len({x['id'] for x in r['rows']})==expected,prefix+' coverage')
check(all(row['restoreExit']==0 for row in rec('restore-diagnostic')['rows']) and len(rec('restore-diagnostic')['rows'])==21,'diagnostic restore set')
check(rec('encrypted-pitr')['receipt']['status']=='PASS','encrypted recovery')
for name in ['service-db','supporting-db','clinical-followup','additional-services','client-retests','canonical-services','m17-install-named-canonical','m17-typed-named-canonical','pharmacy-peer','reliability-fixture','reliability-mounted']:
    r=rec(name);check(bool(r.get('finished')) and all(v.get('finished') for v in r['lanes']),name+' completed')
check(not rec('identity-db').get('error') and all(f['exit']==0 for f in rec('identity-db')['files']),'identity assertions executed')
digests=[]
for f in sorted(list(base.rglob('*.md'))+list((base/'methods').glob('*'))+list(ev.glob('*'))):
    if f.is_file() and f.name!='report-verification.json':
        digests.append({'file':f.relative_to(base).as_posix(),'sha256':hashlib.sha256(f.read_bytes()).hexdigest()})
out={'dateUTC':dt.datetime.now(dt.timezone.utc).isoformat(),'documentLinksAndCoverage':'pass' if not bad else 'fail','issues':bad,'files':digests,'note':'The hashes identify this local evidence snapshot. Independent signing and hospital acceptance are separate.'}
(ev/'report-verification.json').write_text(json.dumps(out,indent=2)+'\n')
print(out['documentLinksAndCoverage'],len(digests),'files',len(bad),'issues')
if bad:raise SystemExit(1)
