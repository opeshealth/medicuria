# The work record of version 0.23 is complete and claims no certification. Reads registers only.
# Needs no database, browser or running service.
import json
from pathlib import Path
import sys;sys.path.insert(0,str(__import__('pathlib').Path(__file__).parent))
import checkpoint_current
r=Path(__file__).resolve().parents[1]
load=lambda p:json.loads((r/p).read_text())
ledger=load('registers/batch-ledger.json');ph=load('registers/phases.json')
assert ledger['version']==ph['version']
assert ledger['release_status']=='NOT_CERTIFIED'
ev=load('evidence/batches/P02-P05-v230-ten-batches.json')
assert ev['source_checkpoint']=='v0.22.0' and ev['checkpoint']=='v0.23.0'
assert ev['batch_target']==ev['batches_passed']==len(ev['results'])==10
expected={f'P05-B{i:04d}' for i in range(43,48)}|{f'P02-B{i:04d}' for i in range(73,78)}
assert {row['batch'] for row in ev['results']}==expected
by_id={x['id']:x for x in ledger['batches']}
assert len(by_id)==len(ledger['batches'])
for row in ev['results']:
 assert row['exit_code']==0 and row['verified']
 assert row['batch'] in by_id
 b=by_id[row['batch']]
 assert b['status']=='implemented_unit_or_static_tested_NOT_production_integrated'
 assert not any(b[k] for k in ('clinical_screen_implementation','independently_reviewed','clinically_reviewed','accepted','external_certification'))
 log=(r/row['evidence_log']).read_text()
 if row['batch'].startswith('P05'):assert 'PASS '+row['batch'] in log
 else:assert '# pass 1' in log and '# fail 0' in log
for phase in ph['phases']:
 assert phase['batches_completed']==sum(x['id'].startswith(phase['id']+'-') and not x['status'].startswith('blocked') for x in ledger['batches'])
 assert phase['certification']!='certified'
checkpoint_current.assert_release_gates_closed()
assert len(load('registers/canonical-modules.json')['module_register'])==40
assert len(load('registers/canonical-screens.json')['screen_register'])==load('registers/canonical-screens.json')['total_screens']>=261  # 261 at this checkpoint; approved screens added since
checkpoint_current.assert_workspace_versions_aligned()
print('PASS v0.23.0: 10 verified batches, 40 modules, 261 screens, no clinical certification')
