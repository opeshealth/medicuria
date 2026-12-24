# The work record of version 0.13 is complete, with evidence, and claims no clinical acceptance. Reads registers only.
# Needs no database, browser or running service.
from pathlib import Path
import json
r=Path(__file__).resolve().parents[1]
l=json.loads((r/'registers/batch-ledger.json').read_text())
p=json.loads((r/'registers/phases.json').read_text())
e=json.loads((r/'evidence/batches/P01-P05-v130-ten-batches.json').read_text())
assert l['version']==p['version'] and tuple(map(int,l['version'].split('.'))) >= (0,13,0) and l['release_status']=='NOT_CERTIFIED'
assert e['batch_target']==e['batches_passed']==len(e['results'])==10
assert len({x['batch'] for x in e['results']})==10
assert len({x['id'] for x in l['batches']})==len(l['batches'])
for x in e['results']:
 b=next(b for b in l['batches'] if b['id']==x['batch'])
 assert x['verified'] and x['exit_code']==0 and all(c['exit_code']==0 for c in x['commands'])
 assert b['status']=='implemented_tested_not_production_integrated'
 assert not any(b[k] for k in ('clinical_screen_implementation','independently_reviewed','clinically_reviewed','accepted','external_certification'))
 assert all((r/f).is_file() for f in x['source_files'])
for phase in p['phases']:
 assert phase['batches_completed']==sum(b['id'].startswith(phase['id']+'-') and not b['status'].startswith('blocked') for b in l['batches'])
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import checkpoint_current
# Point in time: every screen was unimplemented then. The register no longer carries code_status; the lasting fact is that no
# screen is clinically reviewed, accepted or certified by source alone.
checkpoint_current.assert_release_gates_closed()
assert len(json.loads((r/'registers/canonical-modules.json').read_text())['module_register'])==40
print('PASS v0.13.0: 10 tested increments, canonical inventory and fail-closed clinical gates')
