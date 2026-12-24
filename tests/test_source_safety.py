# Style and phone app sources keep the flat look and the shared colours, and the apps say when they are not connected.
# Needs no database, browser or running service.
from pathlib import Path
import re
root=Path(__file__).resolve().parents[1]
css=(root/'apps/web/app/globals.css').read_text()
for forbidden in ['linear-gradient(', 'radial-gradient(', 'box-shadow:', 'text-shadow:', 'filter:drop-shadow(', 'backdrop-filter:', 'overflow:hidden', 'transform:scale(']:
    # 'box-shadow:none' removes a shadow (flat rule), so it is not a forbidden pattern.
    assert forbidden not in css.replace('box-shadow:none', ''), f'Forbidden design pattern: {forbidden}'
for app in ('staff-mobile','patient-mobile'):
    text=(root/f'apps/{app}/App.tsx').read_text()
    assert "Not connected" in text
    assert 'accessibilityRole="tab"' in text
    assert text.count("id:'")>=4
    assert "import { colors } from '../../packages/mobile-runtime/ui/kit'" in text
    assert 'backgroundColor:colors.canvas' in text and 'color:colors.navy' in text
    kit=(root/'packages/mobile-runtime/ui/kit.tsx').read_text()
    tokens=(root/'packages/ux-core/src/tokens.ts').read_text()
    assert 'canvas: theme.canvas' in kit and 'navy: theme.navy' in kit
    assert "canvas: '#F7F5F0'" in tokens and "navy: '#073656'" in tokens
    assert 'clinical' in text.lower() or 'medical' in text.lower()
assert (root/'apps/web/app/workforce/page.tsx').exists()
assert (root/'apps/web/app/portal/page.tsx').exists()
assert (root/'apps/web/app/platform/page.tsx').exists()
print('PASS: static design prohibitions, native shell source and 3 web shell sources')
