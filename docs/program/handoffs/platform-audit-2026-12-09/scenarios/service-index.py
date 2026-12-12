"""Join individual executed tests to the actual pinned source of each assertion."""
from collections import defaultdict
import json
from pathlib import Path
import re
import subprocess

folder=Path(__file__).resolve().parent
receipts=folder.parent/'evidence'
sources='service-db supporting-db clinical-followup additional-services client-retests m17-install m17-typed m17-install-named m17-typed-named m17-install-named-canonical m17-typed-named-canonical canonical-services pharmacy-peer reliability-fixture reliability-mounted'.split()
head=json.loads((receipts/'service-db.json').read_text())['head']
head_path=subprocess.check_output(['git','ls-tree','-r','--name-only',head,'services','packages']).decode().splitlines()
by_class=defaultdict(list)
for path in head_path:
    if '/src/test/' in path and path.endswith('.java'):by_class[Path(path).stem].append(path)
records={}
for src in sources:
    data=json.loads((receipts/(src+'.json')).read_text(encoding='utf8'))
    for li,lane in enumerate(data['lanes']):
        for ci,case in enumerate(lane['cases']):
            if not case['test']:continue
            cl=case['class'].split('.')[-1]
            key='/'.join([lane['service'],cl,case['test']])
            r=records.setdefault(key,{'id':key,'testClass':cl,'service':lane['service'],'test':case['test'],'runs':[]})
            r['runs'].append({'receipt':'../evidence/'+src+'.json','pointer':f'/lanes/{li}/cases/{ci}','outcome':case['outcome'],'started':lane['started']})
cache={}
for r in records.values():
    r['runs'].sort(key=lambda x:x['started']);r['latest']=r['runs'][-1]
    candidates=by_class[r['testClass']]
    within=[p for p in candidates if '/'+r['service']+'/' in p]
    if len(within or candidates)!=1:continue
    p=(within or candidates)[0]
    if p not in cache:cache[p]=subprocess.check_output(['git','show',head+':'+p]).decode('utf8').splitlines()
    bare=r['test'].split('(')[0].split('[')[0]
    line=next((i for i,s in enumerate(cache[p],1) if re.search(r'\b'+re.escape(bare)+r'\s*\(',s)),None)
    r['assertionSource']=p;r['assertionLine']=line
    r['sourceURL']='https://github.com/opeshealth/medicuria/blob/'+head+'/'+p+('#L'+str(line) if line else '')
(folder/'service-cases.json').write_text(json.dumps({'sourceHead':head,'cases':sorted(records.values(),key=lambda r:r['id'])},indent=2)+'\n',encoding='utf8')
