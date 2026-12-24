# The work record of version 0.24 is complete and agrees with the screen and module registers. Reads registers only.
# Needs no database, browser or running service.
from pathlib import Path
import json
r=Path(__file__).resolve().parents[1]
load=lambda f:json.loads((r/f).read_text())
ledger=load('registers/batch-ledger.json');ph=load('registers/phases.json')
assert ledger['version']==ph['version'] and tuple(map(int,ledger['version'].split('.'))) >= (0,24,0)
assert ledger['release_status']=='NOT_CERTIFIED'
report=load('evidence/batches/P02-P05-v240-ten-batches.json')
assert report['source_checkpoint']=='v0.23.0' and report['batches_passed']==report['batch_target']==10
expected={f'P05-B{i:04d}' for i in range(48,53)}|{f'P02-B{i:04d}' for i in range(78,83)}
assert {x['batch'] for x in report['results']}==expected
by_id={x['id']:x for x in ledger['batches']};assert len(by_id)==len(ledger['batches'])
for x in report['results']:
 assert x['verified'] and x['exit_code']==0
 assert x['batch'] in by_id
 row=by_id[x['batch']]
 assert row['status']=='implemented_unit_or_static_tested_NOT_production_integrated'
 assert not any(row[k] for k in ['clinical_screen_implementation','integration_tested','independently_reviewed','clinically_reviewed','accepted','external_certification'])
 assert 'PASS '+x['batch'] in (r/x['evidence_log']).read_text()
for phase in ph['phases']:
 assert phase['batches_completed']==sum(x['id'].startswith(phase['id']+'-') and not x['status'].startswith('blocked') for x in ledger['batches'])
 assert phase['certification']!='certified'
modules_live=load('registers/module-status-matrix.json')
assert modules_live['version']==ledger['version'] and len(modules_live['items'])==40
assert all(not x['implemented'] and not x['accepted'] for x in modules_live['items'])
screens_live=load('registers/screen-status-matrix.json')
# 261 screens and 86 implemented at v0.24; approved screens and implementations have been added since. The live matrix covers the
# canonical register exactly, never loses an implementation below this checkpoint, and nothing is accepted or clinically reviewed.
canonical_live=load('registers/canonical-screens.json')
assert len(screens_live['items'])==canonical_live['total_screens']==len(canonical_live['screen_register'])>=261
assert sum(x['implemented'] for x in screens_live['items'])>=86
assert sum(x['tested'] for x in screens_live['items'])>=16
assert all(not x['clinically_reviewed'] and not x['accepted'] for x in screens_live['items'])
assert len(load('registers/canonical-modules.json')['module_register'])==40
for app in ['web','staff-mobile','patient-mobile']:
 d=load('apps/'+app+'/package.json');assert d['version']==ledger['version'] and d['dependencies']['@medicuria/ux-core']==ledger['version']
assert any(x['id']=='P05-B0027' for x in ledger['batches'])  # historical milestone, not current next batch
assert (r/'docs/authority/MEDICURIA_Platform_Architecture_v2.1.md').is_file()
assert (r/'docs/authority/MEDICURIA_UIUX_Master_v1.1.md').is_file()
print('PASS historical v0.24.0 evidence in current '+ledger['version']+' checkpoint; 40 modules; 261 screens; release denied')
