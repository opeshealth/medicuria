"""Source-level gates only, not a Next or native app execution claim.

The original ShellFrame.tsx (bilingual, denied-by-default shell) was removed as unused on 2026-12-07 (56979e4d4); the staff
shell is AppShell.tsx, whose behaviour is covered in depth by tests/app_shell_web.test.mjs. These checks keep the lasting facts.
"""
from pathlib import Path
root=Path(__file__).resolve().parents[1]
assert not (root/'apps/web/components/ShellFrame.tsx').exists()
web=(root/'apps/web/components/app-shell/AppShell.tsx').read_text(encoding='utf-8')
for marker in ('"use client"','lang={lang}','aria-pressed={lang==="en"}','aria-pressed={lang==="fr"}','document.documentElement.lang=lang'):
    assert marker in web,marker
css=(root/'apps/web/app/globals.css').read_text(encoding='utf-8')
assert '[aria-pressed="true"]' in css and 'min-height:44px' in css
assert 'overflow:hidden' not in css and 'linear-gradient(' not in css
print('PASS: bilingual staff shell (AppShell) and restrained responsive style source assertions')
