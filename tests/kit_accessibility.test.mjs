/**
 * The shared components and style sheets: names for screen readers, labels tied to fields, contrast, touch sizes, one layer scale and a
 * flat look.
 * Needs no database, browser or running service.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../apps/web/'+p,import.meta.url),'utf8');
const kit=read('components/dashboards/kit/Kit.tsx'),form=read('components/dashboards/kit/Form.tsx'),css=read('components/dashboards/kit/kit.module.css'),sheet=read('app/globals.css'),globals=sheet.replace(/var\((--light-[a-z-]+)\)/g,(_,name)=>sheet.match(new RegExp(name+":(#[0-9A-F]{6})"))[1]); // The tokens read the colour list at the top of globals.css (--light-danger and the others).
const lum=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};
const ratio=(a,b)=>{const[x,y]=[lum(a),lum(b)].sort((m,n)=>n-m);return(x+.05)/(y+.05)};
const token=n=>globals.match(new RegExp('--'+n+':(#[0-9A-Fa-f]{6})'))[1];
test('Panel always has an accessible name, even without an id',()=>{assert.match(kit,/useId\(\)/);assert.match(kit,/aria-labelledby=\{hid\}/);assert.doesNotMatch(kit,/hid=id\?id\+"-title":undefined/)});
test('loading states are marked busy, errors are alerts, icons are hidden',()=>{assert.match(kit,/aria-busy=\{kind==="loading"/);assert.match(kit,/"alert":"status"/);assert.doesNotMatch(kit,/<I(?![^>]*aria-hidden)/)});
test('tables have caption, column scope and a keyboard-focusable scroll region',()=>{assert.match(kit,/<caption>/);assert.match(kit,/scope="col"/);assert.match(kit,/tabIndex=\{0\}/)});
test('form fields link label, hint and error to the control',()=>{assert.match(form,/htmlFor=\{id\}/);assert.match(form,/"aria-invalid":error\?true/);assert.match(form,/"aria-describedby":describedBy/);assert.match(form,/role="alert"/);assert.match(form,/aria-hidden="true"/)});
test('interactive targets are at least 44px and focus is visible',()=>{assert.match(css,/\.action\{[^}]*min-height:var\(--control-height\)/);assert.match(css,/\.tile a\{[^}]*min-height:var\(--control-height\)/);assert.match(globals,/--control-height:44px/);assert.match(css,/:focus-visible\{outline:2px/);assert.match(globals,/min-height:44px/)});
test('flat tone tokens meet 4.5:1 on their backgrounds',()=>{
 for(const[fg,bg]of[['danger','danger-bg'],['warning','warning-bg'],['info','info-bg'],['success','success-bg'],['muted','surface-subtle'],['danger','surface'],['link','surface']])assert.ok(ratio(token(fg),token(bg))>=4.5,fg+' on '+bg);
});

// Report v2 section 10 and 12 (CSS-01..18, L-01..06): stylesheet-wide guards.
import {readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const webRoot=fileURLToPath(new URL('../apps/web/',import.meta.url));
const sheets=[];
const walk=d=>{for(const n of readdirSync(d)){if(n==='node_modules'||n==='.next')continue;const p=join(d,n);if(statSync(p).isDirectory())walk(p);else if(n.endsWith('.css'))sheets.push(p);}};
walk(join(webRoot,'app'));walk(join(webRoot,'components'));
// The sign-in page keeps the owner-approved design of commit 57e0bc362; it is exempt from the flat-style guards.
const screenSheets=sheets.filter(p=>!/print/i.test(p)&&!/login[\\/]login\.module\.css$/.test(p)).map(p=>({p,css:readFileSync(p,'utf8')}));
test('CSS-01/03/06/13, L-06: no screen control is drawn between 24 and 43 px tall',()=>{
 const bad=screenSheets.flatMap(({p,css})=>[...css.matchAll(/([^{}]*)\{[^{}]*(?:min-height|min-block-size):\s*(2[4-9]|3\d|4[0-3])px/g)].filter(m=>/(button|btn|chip|tab|toggle|clear|input|select|close)/i.test(m[1])).map(m=>p+': '+m[1].trim()));
 assert.deepEqual(bad,[]);
});
test('bedside and touch controls are 48px: the touch alias points at the bedside height',()=>{
 assert.match(globals,/--control-height-bedside:48px/);assert.match(globals,/--control-height-touch:var\(--control-height-bedside\)/);
});
test('CSS-02/07/17, CSS-04, CSS-09: flat, no clamped clinical text, no pulsing',()=>{
 for(const {p,css} of screenSheets){
  // Updated 2026-12-09: the owner's 8 December shell design (restored after a211e72fa) gives the top bar and the workspace tabs a
  // frosted surface (backdrop-filter). Only those two shell rules may blur; every other screen sheet stays flat.
  // Updated 2026-12-09: the consultation drawer is flat now (user request; UI rules 4.1 win), so it has no exemption any more.
  const flatCss=/app-shell[\\/]app-shell\.module\.css$/.test(p)?css.replace(/\.top\{[^}]*\}/g,""):css;
  assert.doesNotMatch(flatCss,/backdrop-filter|filter:\s*blur|(?:linear|radial)-gradient\(/,p);
  // Updated 2026-12-28 (owner, launch test O3): the bell's drop-down shows the text of an ordinary message on two lines, with the whole text in the
  // drawer and on the notification's page; an urgent or critical alert is never shortened there (tests/notification_bell_panel.test.mjs). No other sheet may clamp.
  if(!/app-shell[\\/]notification-bell\.module\.css$/.test(p))assert.doesNotMatch(css,/line-clamp/,p);
  assert.doesNotMatch(css,/@keyframes\s+\w*pulse/i,p);
 }
});
test('one layering scale: every z-index comes from the --layer-* tokens',()=>{
 const raw=screenSheets.flatMap(({p,css})=>[...css.matchAll(/z-index:\s*-?\d+/g)].map(m=>p+': '+m[0]));
 assert.deepEqual(raw,[]);
});
// Updated 2026-12-09: the owner's 8 December shell layout (restored after a211e72fa) keeps a 252px sidebar and search on its own
// phone row, so the layout pins of main's L-01 are gone. Kept as behaviour: offline always shows its words, at every width.
test('L-01, CSS-05, CSS-16: offline always shows its words, on phones too',()=>{
 const shell=read('components/app-shell/app-shell.module.css');
 assert.match(shell,/\.online\[data-online="false"\]\{font-size:var\(--type-small\)/);
 assert.match(shell,/@media\(max-width:767px\)\{[\s\S]*?\.online\[data-online="false"\]\{order:7;flex-basis:100%/,'offline stays in the phone top bar');
 assert.match(shell,/\.online:not\(\[data-online="false"\]\)/);
});
test('CSS-14, L-02/03: names and tab labels wrap instead of being cut off',()=>{
 const nurse=read('components/dashboards/nurse/nurse.module.css'),office=read('components/dashboards/office/office.module.css');
 assert.match(nurse,/\.censusWardName\{[^}]*overflow-wrap:anywhere/);assert.doesNotMatch(nurse,/\.censusWardName\{[^}]*ellipsis/);
 assert.match(office,/\.tabs button\{[^}]*white-space:normal/);
});
test('L-09, L-16, L-04: dashboard tab buttons wrap; the tab strip wraps instead of scrolling the page',()=>{
 const dash=screenSheets.filter(({p})=>/[\/]components[\/]dashboards[\/]/.test(p));
 const bad=dash.flatMap(({p,css})=>[...css.matchAll(/([^{}]*\.tabs? button[^{}]*)\{([^{}]*)\}/g)].filter(m=>/white-space:\s*nowrap/.test(m[2])).map(m=>p+': '+m[1].trim()));
 assert.deepEqual(bad,[]);
 for(const p of ['components/dashboards/diagnostics/diagnostics.module.css','components/dashboards/nurse/nurse.module.css']){
  const css=read(p);
  assert.match(css,/\.tabs\{display:flex;flex-wrap:wrap;[^}]*min-width:0/,p);
  assert.match(css,/\.tabs button\{[^}]*min-width:0;max-width:100%;overflow-wrap:break-word/,p);
 }
});
test('L-04: nurse patient labels and the cards that hold them can shrink and wrap',()=>{
 const nurse=read('components/dashboards/nurse/nurse.module.css');
 assert.doesNotMatch(nurse,/\.ref\{[^}]*nowrap/);
 // Patients are always a list (owner rule): handover and bed cards became list rows; the ward cards hold no patients.
 for(const sel of ['censusCard'])assert.match(nurse,new RegExp('\\.'+sel+'\\{[^}]*min-width:0'),sel);
});
test('L-13: the visually hidden statistics header row is clipped (overflow:clip, not hidden) inside its positioned frame',()=>{
 const stats=read('components/statistics/statistics.module.css');
 assert.match(stats,/\.figureWrap\{position:relative;/);
 assert.match(stats,/\.crossWrap\{position:relative;/);
 assert.match(stats,/\.figures thead\{position:absolute;[^}]*overflow:clip;clip-path:inset\(50%\)/);
});
test('L-01: below 480 px sign-out moves into the account menu so the bar stays one row with a scrollbar',()=>{
 const shell=read('components/app-shell/app-shell.module.css'),app=read('components/app-shell/AppShell.tsx');
 // Updated 2026-12-13 (drawn top bar): sign-out is always an item of the account menu, so the bar has no sign-out button to hide on phones.
 assert.match(shell,/@media\(max-width:479px\)\{\.menuOnlySmall\{display:flex/);assert.doesNotMatch(app,/data-shell-signout[ >]/);
 assert.match(shell,/@media\(max-width:359px\)\{\.tools>\[data-bar-lang\]\{display:none\}\.menuOnlySmall>\[data-menu-lang\]\{display:inline-flex\}\}/);
 assert.match(app,/data-shell-signout-menu/);assert.match(app,/className=\{styles\.lang\} data-menu-lang/);
});

// Report v2, second fix round (2026-12-09): guards for the findings closed in the shell, the dashboards, the bed board and the consultation drawer.
// Updated 2026-12-09 for the owner's connection chip (a dot and a word; restored after a211e72fa): between 768 and 1439 px the online
// chip is a dot with its word in the accessible name, and offline always shows its word, so the two states differ by the word, not colour.
test('CSS-05: the connection chip is never colour alone: offline shows its word at every width, the word is always in its name',()=>{
 const shell=read('components/app-shell/app-shell.module.css'),app=read('components/app-shell/AppShell.tsx');
 assert.doesNotMatch(shell,/\.online\[data-online="false"\]\{[^}]*font-size:0/,'offline is never reduced to a dot');
 assert.match(app,/online\?<Wifi size=\{20\} aria-hidden="true"\/>:<WifiOff size=\{20\} aria-hidden="true"\/>/);
 assert.match(app,/className=\{styles\.onlineWord\}/);
 // Updated 2026-12-13: the drawn chip reads "Server: Online"; the visible words are its accessible name.
 assert.match(app,/<span className=\{styles\.onlineWord\}>\{t\.server\}\{connectionWord\}/,'the word stays in the accessible name');
 assert.match(app,/className=\{styles\.menuConnection\}/);assert.match(shell,/@media\(max-width:767px\)\{\.menuConnection\{display:flex\}\}/,'phones read the state in the account menu');
});
test('L-14: the account label wraps instead of being cut with an ellipsis',()=>{
 const shell=read('components/app-shell/app-shell.module.css');
 const rule=shell.match(/\.profileName\{([^}]*)\}/)[1];
 assert.doesNotMatch(rule,/nowrap|overflow:hidden|ellipsis|(?:^|;)width:/);assert.match(rule,/overflow-wrap:break-word/);
});
// Updated 2026-12-22: the row of page tabs and the icon rail went with the old shell; the menu shows its labels at every width.
test('CSS-02/16: no gradient or shadow on the top bar, and the sidebar labels are always shown',()=>{
 const shell=read('components/app-shell/app-shell.module.css');
 assert.doesNotMatch(shell.match(/\.top\{([^}]*)\}/)[1],/gradient|shadow|rgba/);
 assert.doesNotMatch(shell,/workspaceTabs|railToggle|\.sidebar a span\{[^}]*clip-path/);
});
test('CSS-03: nurse and bed-board controls use the 48px bedside height at every width',()=>{
 const nurse=read('components/dashboards/nurse/nurse.module.css'),beds=read('components/beds/bed-board.module.css');
 for(const sel of ['filterBtn','viewBtn','quickChip','boardSearch'])assert.match(nurse,new RegExp('\\.'+sel+'\\{[^}]*min-height:var\\(--control-height-bedside\\)'),sel);
 assert.match(beds,/\.bedFilters>button,\.viewBtn,\.subtleBtn,\.bedSelectBtn,\.bedsideChip,[^{]*\{min-height:var\(--control-height-bedside\)\}/);
 assert.doesNotMatch(beds,/@media[^{]*\{\.bedFilters>button/,'not a touch-only override');
 assert.doesNotMatch(beds,/shadow/);
});
test('CSS-04/14: SBAR situation not clamped; ward name wraps; MAR bed label and medicine names at least 14px',()=>{
 const nurse=read('components/dashboards/nurse/nurse.module.css');
 assert.doesNotMatch(nurse.match(/\.handoverSituation\{([^}]*)\}/)[1],/clamp|-webkit-box|ellipsis|max-height|overflow:hidden/);
 assert.doesNotMatch(nurse.match(/\.censusWardName\{([^}]*)\}/)[1],/ellipsis|nowrap/);
 // handoverMeta went with the handover cards (now list rows); the remaining labels keep their size.
 for(const sel of ['marPatientMeta','marDoseMed','marDoseDue'])assert.match(nurse,new RegExp('\\.'+sel+'\\{[^}]*font-size:var\\(--type-(?:helper|body)\\)'),sel);
});
test('CSS-01: dashboard search clear buttons are a full 44px target',()=>{
 for(const p of ['diagnostics/diagnostics','office/office'])assert.match(read('components/dashboards/'+p+'.module.css'),/\.searchClear\{[^}]*min-height:var\(--control-height\)/,p);
});
test('CSS-06/07: consultation drawer: 44px close and inputs, 16px input text, 24px checkboxes, tokens only, flat',()=>{
 const css=read('components/consultation/consultation-overview.css').replace(/\/\*[\s\S]*?\*\//g,'');
 assert.match(css,/\.cvw-drawer-close\{[^}]*width:var\(--control-height\);height:var\(--control-height\)/);
 assert.match(css,/select,textarea\)\{[^}]*font-size:var\(--type-body\)[^}]*min-height:var\(--control-height\)/);
 for(const sel of ['cvw-check','cvw-check-card'])assert.match(css,new RegExp('\\.'+sel+' input\\[type="checkbox"\\]\\{width:var\\(--icon-lg\\);height:var\\(--icon-lg\\)'),sel);
 // Updated 2026-12-09: the drawer is flat and token-only (user request; UI rules 4.1, 4.2): no shadow, blur, gradient or literal colour.
 assert.doesNotMatch(css,/box-shadow|backdrop-filter|gradient\(|#[0-9a-fA-F]{3,8}\b|rgba?\(/);
 assert.match(globals,/--icon-lg:24px/);
});
test('CSS-09: no pulsing badges in the office dashboard or billing',()=>{
 for(const p of ['components/dashboards/office/office.module.css','components/billing-and-cashier/billing.module.css'])assert.doesNotMatch(read(p),/animation|@keyframes/,p);
});
test('L-18: on narrow screens a dashboard tab is at least 12rem and fills its row, never a tall narrow column',()=>{
 for(const p of ['components/dashboards/office/office.module.css','components/dashboards/diagnostics/diagnostics.module.css']){const css=read(p);assert.match(css,/\.tabs button\{flex:1 1 12rem\}/,p);assert.doesNotMatch(css,/flex:1 1 45%/,p);}
});
test('L-08: ?lang in the address sets the language of that view, read again for each new address',()=>{
 const sync=read('lib/app-shell/lang-sync.ts'),proxy=read('proxy.ts');
 assert.match(proxy,/"\/workforce\/:path\*"/);assert.match(proxy,/headers\.set\(LANGUAGE_HEADER, language\)/);
 assert.match(sync,/if \(search === checkedSearch\) return null;/);
 assert.ok(sync.indexOf('const fromAddress = addressLanguage();')<sync.indexOf('if (inPageChoice) return inPageChoice;'),'the address is read before an earlier in-page choice');
});
test('L-05: a page the role may not open returns to My work with the ?refused=1 notice, never silently',()=>{
 const files=[];
 const walkTs=d=>{for(const n of readdirSync(d)){const p=join(d,n);if(statSync(p).isDirectory())walkTs(p);else if(/\.(tsx?|mjs)$/.test(n))files.push(p);}};
 walkTs(join(webRoot,'app','workforce'));walkTs(join(webRoot,'components','record-detail'));
 // Two directory entry bookmarks forward to My work without any refusal (nothing was refused), so they carry no notice.
 const entries=new Set(['app/workforce/clinical/page.tsx','app/workforce/operations/page.tsx']);
 const bare=files.filter(p=>!entries.has(p.slice(webRoot.length).replace(/\\/g,'/'))).filter(p=>/redirect\(\s*["'`]\/workforce["'`]\s*\)/.test(readFileSync(p,'utf8'))).map(p=>p.slice(webRoot.length));
 assert.deepEqual(bare,[]);
 for(const p of entries)assert.doesNotMatch(read(p),/statuses|access|role/,p+' must stay a plain entry forward, not a refusal');
 assert.match(read('components/record-detail/guard.ts'),/redirect\("\/workforce\?refused=1"\)/);
 assert.match(read('app/workforce/page.tsx'),/refused=\{query\.refused==="1"\}/);
 assert.match(read('components/app-shell/ModuleHome.tsx'),/\{refused&&!state\.rightsLate&&<p className=\{styles\.refusedNotice\} role="status" data-refused-notice><ShieldCheck aria-hidden="true"\/>\{t\.refused\}<\/p>\}/);
});
