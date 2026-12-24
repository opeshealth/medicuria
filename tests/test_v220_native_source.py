# Both phone apps cover private content when they leave the screen, never unlock it on their own, and use the shared colours. Reads
# source text only.
# Needs no database, browser or running service.
from pathlib import Path
r=Path(__file__).resolve().parents[1]
for app in ('staff-mobile','patient-mobile'):
 s=(r/'apps'/app/'App.tsx').read_text()
 for token in ('NativePrivacyCurtain','nativePrivacyAnnouncement','nativeAccessStatus','curtain.background()','curtain.resume()','setPrivacyCovered(true)','accessibilityLiveRegion','disabled={!nativeMoreCanOpen(tab.id,false)}'):
  assert token in s,(app,token)
 assert 'curtain.confirm(' not in s,app # no untrusted client unlock
 # v0.22.0 hard-coded #F7F5F0/#073656; since the v2.2 design (6a4a45a99) both apps take every colour from the shared kit tokens.
 assert "import { colors } from '../../packages/mobile-runtime/ui/kit'" in s and "colors.canvas" in s,app
 import re; assert not re.search(r"#[0-9A-Fa-f]{6}\b",s),(app,"no hard-coded colour")
 if app=='staff-mobile':assert 'nativeStaffScope' in s
 else:assert 'nativeProxyGrantStatus' in s
for app in ('staff-mobile','patient-mobile','web'):
 import json
 p=json.loads((r/'apps'/app/'package.json').read_text())
 assert p['dependencies']['@medicuria/ux-core']==json.loads((r/'packages/ux-core/package.json').read_text())['version']
print('PASS v0.22.0 native source: both app integrations and workspace version alignment; NOT compiled or device-tested')
