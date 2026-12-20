"""P02-B0089/P02-B0091 staff shell source contract checks, not a Next build.

ShellFrame.tsx was removed as unused on 2026-12-07 (56979e4d4); the staff shell is now AppShell.tsx with its language
state in lib/app-shell/lang-sync.ts. These checks keep the same properties (menu disclosure semantics and focus return,
More controller keyboard/pointer/resize handling, permission-gated navigation, address-driven locale) against those files.
"""
import unittest,pathlib
ROOT=pathlib.Path(__file__).resolve().parents[1]
SHELL=ROOT/'apps/web/components/app-shell/AppShell.tsx'
LANG=ROOT/'apps/web/lib/app-shell/lang-sync.ts'
class Shell(unittest.TestCase):
 def test_shellframe_stays_removed(self):
  self.assertFalse((ROOT/'apps/web/components/ShellFrame.tsx').exists())
 def test_more_focus(self):
  s=SHELL.read_text(encoding='utf-8')
  controller=(ROOT/'apps/web/lib/mobile-more-controller.ts').read_text(encoding='utf-8')
  for token in ('menuButton.current?.focus()', 'aria-controls="app-sidebar"', 'id="app-sidebar"',
                'aria-expanded={open}', 'if(previous?.closest("#app-sidebar"))focusMenu();'):
   self.assertIn(token,s)
  for token in ("export function attachMobileMoreDisclosure",
                "event.key === 'Escape'", "event.key !== 'Tab'",
                "document.addEventListener('pointerdown', pointer)",
                "document.removeEventListener('pointerdown', pointer)",
                "window.addEventListener('resize', resize)",
                "window.removeEventListener('resize', resize)"):
   self.assertIn(token,controller)
  # Denied by default: a destination is navigable only when its status says so.
  self.assertIn('const canOpen=(id:string)=>anyConfirmed?state.statuses[id]==="available":isNavigableStatus(state.statuses[id]);',s)
 def test_locale_propagation(self):
  s=SHELL.read_text(encoding='utf-8');lang=LANG.read_text(encoding='utf-8')
  self.assertIn('import {useShellLanguage} from "../../lib/app-shell/lang-sync";',s)
  self.assertIn('const [lang,change]=useShellLanguage();',s)
  self.assertIn('useEffect(()=>{document.documentElement.lang=lang;},[lang]);',s)
  for token in ('lang={lang}','aria-pressed={lang==="fr"}','aria-pressed={lang==="en"}'):
   self.assertIn(token,s)
  for token in ('new URLSearchParams(search)','queryLanguage(','document.documentElement.lang = language'):
   self.assertIn(token,lang)
  # The address language wins over stored choices and is read before any cookie or storage.
  read=lang[lang.index('export function readShellLang'):]
  self.assertLess(read.index('addressLanguage()'),read.index('cookieLanguage()'))
  self.assertLess(read.index('cookieLanguage()'),read.index('localStorage'))
  self.assertNotIn('sessionStorage',lang)
if __name__=='__main__':unittest.main()
