# The work record of version 0.25 is complete, with a log for each item. Reads registers only.
# Needs no database, browser or running service.
from pathlib import Path
import sys;sys.path.insert(0,str(__import__('pathlib').Path(__file__).parent))
import checkpoint_current
import json
r=Path(__file__).resolve().parents[1]
load=lambda x:json.loads((r/x).read_text())
ledger=load('registers/batch-ledger.json');phases=load('registers/phases.json');report=load('evidence/batches/P01-P02-P05-v250-ten-batches.json')
assert ledger['version']==phases['version']
assert report['source_checkpoint']=='v0.24.0' and report['batch_target']==report['batches_passed']==10
assert len(report['results'])==10 and all(x['verified'] and x['exit_code']==0 for x in report['results'])
assert len({x['batch'] for x in report['results']})==10
assert {x['batch'] for x in report['results']}==({f'P01-B{i:04d}' for i in range(33,36)}|{f'P02-B{i:04d}' for i in range(84,86)}|{f'P05-B{i:04d}' for i in range(53,58)})
for x in report['results']:
 assert (r/x['evidence_log']).exists()
 assert x['batch'] in (r/x['evidence_log']).read_text()
byid={x['id']:x for x in ledger['batches']};assert len(byid)==len(ledger['batches'])
for x in report['results']:
 b=byid[x['batch']];assert b['status'].startswith('implemented')
 assert not any(b[k] for k in ('clinical_screen_implementation','integration_tested','independently_reviewed','clinically_reviewed','accepted','external_certification'))
for x in ('P02-B0083','P05-B0027'):
 assert byid[x]['status'].startswith('blocked')
for p in phases['phases']:
 assert p['batches_completed']==sum(x['id'].startswith(p['id']+'-') and not x['status'].startswith('blocked') for x in ledger['batches'])
 assert p['certification']!='certified'
checkpoint_current.assert_release_gates_closed()
assert len(load('registers/canonical-modules.json')['module_register'])==40
assert len(load('registers/canonical-screens.json')['screen_register'])==load('registers/canonical-screens.json')['total_screens']>=261  # 261 at this checkpoint; approved screens added since
checkpoint_current.assert_workspace_versions_aligned()
for f in ('docs/authority/MEDICURIA_Platform_Architecture_v2.1.md','docs/authority/MEDICURIA_UIUX_Master_v1.1.md'):
 assert (r/f).exists()
for f in ('v250-regression-core.json','v250-regression-browser.json'):
 d=load('evidence/batches/'+f);assert d['expected_gates_met']
print('PASS v0.25.0: 10 individually tested, 40 modules/261 screens preserved, blocked gates denied')
