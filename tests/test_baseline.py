"""Planning integrity of the canonical registers. Counts are derived from the registers, never from constants."""
from pathlib import Path
from collections import Counter
import json
root=Path(__file__).resolve().parents[1]
read=lambda p:json.loads((root/p).read_text(encoding='utf-8'))
modules_file=read('registers/canonical-modules.json')
screens_file=read('registers/canonical-screens.json')
mods=modules_file['module_register']
screens=screens_file['screen_register']
phases=read('registers/phases.json')['phases']
platform=read('registers/acceptance/platform.json')
shared=read('registers/acceptance/shared-screens.json')['requirements']
ids=[m['id'] for m in mods]
assert ids==[f'M{i:02d}' for i in range(1,len(mods)+1)] and len(set(ids))==len(ids)
assert len({m['fileStem'] for m in mods})==len(mods)
assert len({s['id'] for s in screens})==len(screens)
assert screens_file['total_screens']==len(screens)
ct=Counter(s['module'] for s in screens)
assert set(ct)-{'SHARED'}==set(ids)
module_screens=sum(ct[i] for i in ids)
assert module_screens+ct['SHARED']==len(screens)
# The acceptance registers must have been brought in line with the canonical counts.
assert platform['moduleCount']==len(mods)
assert platform['canonicalScreenCount']==len(screens)
assert platform['moduleScreenCount']==module_screens
assert platform['sharedScreenCount']==ct['SHARED']
assert sorted(r['id'] for r in shared)==sorted(s['id'] for s in screens if s['module']=='SHARED')
for m in mods:
    recorded=read(f"registers/acceptance/modules/{m['fileStem']}.json")['canonicalScreenIds']
    assert sorted(recorded)==sorted(s['id'] for s in screens if s['module']==m['id']),m['id']
assert [p['id'] for p in phases]==[f'P{i:02d}' for i in range(len(phases))]
coverage=[m for p in phases for m in p['modules']]
assert len(coverage)==len(set(coverage))==len(mods) and set(coverage)==set(ids)
# The register describes what is specified. It must not carry any build, test or acceptance claim.
assert screens_file['status']=='specified_only'
CLAIMS={'code_status','implemented','tested','verified','accepted','clinically_reviewed','status'}
assert all(s.get('code_status','not_implemented')=='not_implemented' for s in screens)
assert not [s['id'] for s in screens if (set(s)&CLAIMS)-{'code_status'}]
print(f'PASS: planning integrity, {len(mods)} unique modules, {len(screens)} unique canonical screens ({module_screens} module, {ct["SHARED"]} shared), {len(phases)} phases, no build or acceptance claim in the register')
