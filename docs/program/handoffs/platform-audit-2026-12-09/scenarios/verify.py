"""Check scenario coverage, evidence pointers, verdict rules and standalone report contents."""
from collections import Counter
import datetime
from functools import lru_cache
import hashlib
import json
from pathlib import Path
import re

folder=Path(__file__).resolve().parent
root=folder.parents[4]
@lru_cache
def read(file):return json.loads(file.read_text(encoding='utf-8-sig'))
def get_pointer(file,pointer):
    assert file.is_file() and (file.is_relative_to(root) or file==root)
    obj=read(file)
    for s in pointer.split('/')[1:]:
        k=s.replace('~1','/').replace('~0','~')
        obj=obj[int(k)] if isinstance(obj,list) else obj[k]
    return obj
coverage=read((folder/'../../platform-audit-plan-2026-12-09/coverage.json').resolve())
ledger=read(folder/'ledger.json')
scenarios=ledger['scenarios']
design=(root/ledger['designFile']).resolve()
assert hashlib.sha256(design.read_bytes()).hexdigest()==ledger['designSHA256']
criteria={x['id']:x for x in coverage['designScenarioRegister']}
assert len(criteria)==1518==len(scenarios)==len({r['id'] for r in scenarios})
assert {r['id'] for r in scenarios}==set(criteria)
modules={x['id'] for x in coverage['modules']}
assert len(modules)==40 and {m for r in scenarios for m in r['modules']}>=modules
assert Counter(r['area'] for r in scenarios)=={'screen':1044,'role':244,'workflow':230}
cases=set()
def check(e):
    file=(folder/e['file']).resolve()
    assert e['observation'] and e['pointer'].startswith('/')
    get_pointer(file,e['pointer'])
    if 'receiptFile' in e:get_pointer((folder/e['receiptFile']).resolve(),e['receiptPointer'])
    cases.add((e['file'],e['pointer']))
for row in scenarios:
    k=row['id']
    assert row['scenario']==criteria[k]['scenario'] and row['expected']==criteria[k]['expected']
    assert row['status'] in ('PASSED','FAILED','BLOCKED') and row['evidence'] and row['observation'],k
    assert bool(row['remaining'])==(row['status']!='PASSED'),k
    if row['status'] in ('PASSED','FAILED'):assert row['layer'] and row['actorsObserved'],k
    assert get_pointer(design,row['designPointer'])['id']==k
    for e in row['evidence']:check(e)
    for m in row.get('confirmedControlMeasurements',[]):
        e=m['receipt'];check(e);v=get_pointer((folder/e['file']).resolve(),e['pointer'])
        assert v['confirmed'] and v['second']['small']['hitSpan']==m['hitSpan'] and m['hitSpan']<m['required'] and row['status']=='FAILED'
accounts=read(folder/'accounts.json')
assert len(accounts)==186 and {a['card'] for a in accounts}=={a['id'] for a in coverage['demoCards']}
follow=read(folder/'account-followthrough.json')
old_cards={x['card'] for x in read(folder/'workflow-round-accounts.json')['rows'] if x.get('atTask') and x.get('clicked')}
old_cards.update(x['card'] for x in read(folder/'account-workflows.json')['rows'] if any(t.get('atTask') and (t.get('interaction') or {}).get('control') for t in x['tasks']))
old_cards.update(x['card'] for x in read(folder/'read-controls.json')['rows'] if x.get('atTask') and x.get('readAction'))
assert set(follow['earlierActionCards'])==old_cards
assert len(follow['rows'])==len({x['card'] for x in follow['rows']})
assert {x['card'] for x in follow['rows']}=={a['card'] for a in accounts}-old_cards
identity=read(folder/'workflow-round-identity.json')
assert identity['head']==ledger['sourceHead'] and identity['databaseRemoved']
approved=next(r for r in scenarios if r['id']=='W24-T01')
if approved['status']=='PASSED':
    assert identity['persistedApproval']['correlatedRecords']==1 and identity['persistedApproval']['queryExit']==0
    assert len(identity['files'])==2 and all(s['exit']==0 for s in identity['files'])
    assert len([c for s in identity['files'] for c in s['cases'] if c['outcome']=='pass' and not c['case'].startswith('setup:')])==7
for a in accounts:
    if 'menuRetest' not in a:continue
    f=a['menuRetest'];e=f['evidence'];check(e);raw=get_pointer((folder/e['file']).resolve(),e['pointer'])
    assert raw['card']==a['card'] and len(raw['tasks'])==len(f['tasks'])
    for t in f['tasks']:
        e=t['evidence'];check(e);observed=get_pointer((folder/e['file']).resolve(),e['pointer'])
        assert t['id']==observed['id'] and t['clicked']==bool(observed.get('clicked'))
        assert all(k.startswith('GET ') for key in ('onOpen','afterAction') for k in observed.get(key,{}))
entfile=folder/'workflow-round-entitlements.json'
if entfile.exists():
    ent=read(entfile);assert len(ent['rows'])==186
    assert all(set(r)=={'card','persona','configured','audiences','clinicalRoster','sameSyntheticIdentity'} for r in ent['rows'])
    assert not re.search(r'\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b',entfile.read_text(encoding='utf8'),re.I)
    assert all(set(g)=={'capabilities','facilityActive','shiftActive','revoked'} for r in ent['rows'] for g in r['clinicalRoster'])
assert all(a['session']=='expected-home' and a['capabilities'] and any(t.get('atTask') for t in a['tasks']) for a in accounts)
assert read(folder/'account-coverage-completion.json')['qualifiedCards']==186
screen_ids={r['parent'] for r in scenarios if r['area']=='screen'}
for evidence_file in ('primary-controls.json','read-controls.json'):
    scan=read(folder/evidence_file)
    assert scan.get('finished') and {r['screen'] for r in scan['rows'] if r.get('sampled')}==screen_ids
layout=read(folder/'screen-layout.json')
assert layout.get('finished') and {(x['screen'],x['language']) for x in layout['rows']}=={(s,l) for s in screen_ids for l in ('en','fr')}
assert all([m['width'] for m in x['measurements']]==[320,390,768,1024,1440,1920] and all(m['lang']==x['language'] for m in x['measurements']) for x in layout['rows'])
assert read(folder/'report-smoke.json')['scriptErrors']==0
cleanup=read(folder/'private-cleanup.json')
assert [cleanup[k] for k in ('containers','volumes','networks')]==[0,0,0]
for a in accounts:
    for observation in a.get('observedTaskResponses',[]):
        e=observation['receipt'];check(e);raw=get_pointer((folder/e['file']).resolve(),e['pointer'])
        assert raw['screen']==observation['screen']
        ix=int(e['pointer'].split('/')[2]);assert read(folder/'account-workflows.json')['rows'][ix]['card']==a['card']
    if 'installedGrantDefinition' in a:
        grant=a['installedGrantDefinition'];e=grant['evidence'];check(e);raw=get_pointer((folder/e['file']).resolve(),e['pointer'])
        assert raw['card']==a['card'] and raw['persona']==a['persona'] and raw['audiences']==grant['audiences'] and raw['clinicalRoster']==grant['clinicalRoster']
    check(a['grantEvidence'])
    check(a['taskEvidence'])
    for e in a['ownerCases']:check(e)
    assert set(a['moduleCoverage'])==modules
    for w in a.get('privateActions',[]):check(w['evidence'])
    if 'programmeEvidence' in a:check(a['programmeEvidence'])
    for s in a['screenChecks']:
        check(s['evidence'])
        if 'readEvidence' in s:check(s['readEvidence'])
    for t in a['tasks']:
        for name in ('earlierVisit','followupReceipt'):
            if name in t:check(t[name])
    for service,r in a['capabilities'].items():
        if isinstance(r,dict):
            grants,withheld,unknown=[set(r[k]) for k in ('granted','withheld','unknown')]
            assert not (grants & withheld or withheld & unknown or grants & unknown)
retest=read(folder/'workflow-round-summary.json')
previous=read(folder/'pre-followup-verdicts.json')
assert len(retest['modules'])==40 and {m['id'] for m in retest['modules']}==modules
assert sum(retest['blockers'].values())==ledger['counts']['BLOCKED']
assert previous['counts']=={'BLOCKED':1490,'PASSED':24,'FAILED':4}
for r in scenarios:
    assert r['previousStatus']==previous['verdicts'][r['id']]
    g=r['outstandingCase']
    if r['status']!='PASSED':assert all(g.get(k) for k in ['reason','accountOrTeam','workflow','fixture','requiredEvidence','responsibility']),r['id']
    else:assert not g
for m in retest['modules']:
    for act in m.get('earlierBrowserActions',[]):
        e=act['receipt'];check(e);raw=get_pointer((folder/e['file']).resolve(),e['pointer'])
        assert raw['screen']==act['screen'] and raw.get('atTask') and act['action'] in (raw.get('readAction'),(raw.get('interaction') or {}).get('control'))
    for act in m.get('browserActions',[]):
        e=act['receipt'];check(e);raw=get_pointer((folder/e['file']).resolve(),e['pointer'])
        assert raw['card']==act['card'] and raw['screen']==act['screen'] and raw.get('atTask')
        assert raw.get('clicked') or (raw.get('interaction') or {}).get('clicked')
    for suite in m.get('localSuites',[]):check(suite['evidence'])
    for t in m['cases']:
        e=t['receipt'];check(e);raw=get_pointer((folder/e['file']).resolve(),e['pointer']);assert raw['outcome']==t['outcome'] and t['test']==raw['class'].split('.')[-1]+'.'+raw['test']
for a in accounts:
    for e in a.get('operationalReads',[]):
        check(e);assert get_pointer((folder/e['file']).resolve(),e['pointer'])['card']==a['card']
    if 'workflowRetest' in a:
        e=a['workflowRetest']['evidence'];check(e)
        assert get_pointer((folder/e['file']).resolve(),e['pointer'])['card']==a['card']
    for h in a.get('handoffs',[]):check(h['evidence'])
    if 'homeControlSize' in a:
        e=a['homeControlSize'];check(e)
        raw=get_pointer((folder/e['file']).resolve(),e['pointer'])
        assert raw['type']=='account' and raw['card']==a['card']
html=(folder/'workflow-audit.html').read_text(encoding='utf8')
for i,obs in enumerate(read(folder/'account-workflows.json')['rows']):
    e=obs['sourceReceipt'];check(e)
    original=get_pointer((folder/e['file']).resolve(),e['pointer']);assert original['card']==obs['card']
embedded=json.loads(re.search(r'<script id="payload" type="application/json">(.*?)</script>',html,re.S)[1])
assert embedded['rows']==scenarios and embedded['accounts']==accounts
totals=Counter(r['status'] for r in scenarios)
service=read(folder/'service-cases.json')
for c in service['cases']:
    for run in c['runs']:
        raw=get_pointer((folder/run['receipt']).resolve(),run['pointer'])
        assert raw['test']==c['test'] and raw['outcome']==run['outcome'] and raw['class'].split('.')[-1]==c['testClass']
assert ledger['counts']==dict(totals)==embedded['meta']['totals']
table=(folder/'ACCOUNT-WORKFLOW-RESULTS.md').read_text(encoding='utf8')
assert set(re.findall('workflow-audit[.]html#card=([a-z0-9-]+)',table))=={a['card'] for a in accounts}
for file in [folder/'README.md',folder/'WORKFLOW-RETEST.md',folder/'ACCOUNT-WORKFLOW-RESULTS.md',folder.parent/'README.md']:
    for link in re.findall(r'\[[^\]]+\]\(([^)]+)\)',file.read_text(encoding='utf8')):
        if not link.startswith(('https:','http:','#')):assert (file.parent/link.split('#')[0]).exists(),link
sha={}
for p in sorted(folder.iterdir()):
    if p.is_file() and p.name!='verification.json':sha[p.name]=hashlib.sha256(p.read_bytes()).hexdigest()
summary={'verifiedUTC':datetime.datetime.now(datetime.timezone.utc).isoformat(),'designIDs':len(criteria),'modules':len(modules),'accountCards':len(accounts),'accountModulePairs':len(accounts)*len(modules),'specifiedScreens':len(screen_ids),'viewportMeasurements':sum(len(x['measurements']) for x in layout['rows']),'indexedOwnerCases':len(service['cases']),'uniqueEvidencePointers':len(cases),'counts':totals,'originalDesignCasesMatch':True,'offlineReportMatchesLedger':True,'filesSHA256':sha}
(folder/'verification.json').write_text(json.dumps(summary,indent=2)+'\n',encoding='utf8')
print(json.dumps({k:v for k,v in summary.items() if k!='filesSHA256'}))
