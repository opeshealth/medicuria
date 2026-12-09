import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../apps/web/'+p,import.meta.url),'utf8');
const kit=read('components/dashboards/kit/Kit.tsx'),form=read('components/dashboards/kit/Form.tsx'),css=read('components/dashboards/kit/kit.module.css'),globals=read('app/globals.css');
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
const screenSheets=sheets.filter(p=>!/print/i.test(p)).map(p=>({p,css:readFileSync(p,'utf8')}));
test('CSS-01/03/06/13, L-06: no screen control is drawn between 24 and 43 px tall',()=>{
 const bad=screenSheets.flatMap(({p,css})=>[...css.matchAll(/([^{}]*)\{[^{}]*(?:min-height|min-block-size):\s*(2[4-9]|3\d|4[0-3])px/g)].filter(m=>/(button|btn|chip|tab|toggle|clear|input|select|close)/i.test(m[1])).map(m=>p+': '+m[1].trim()));
 assert.deepEqual(bad,[]);
});
test('bedside and touch controls are 48px: the touch alias points at the bedside height',()=>{
 assert.match(globals,/--control-height-bedside:48px/);assert.match(globals,/--control-height-touch:var\(--control-height-bedside\)/);
});
test('CSS-02/07/17, CSS-04, CSS-09: flat, no clamped clinical text, no pulsing',()=>{
 for(const {p,css} of screenSheets){
  assert.doesNotMatch(css,/backdrop-filter|filter:\s*blur|(?:linear|radial)-gradient\(/,p);
  assert.doesNotMatch(css,/line-clamp/,p);
  assert.doesNotMatch(css,/@keyframes\s+\w*pulse/i,p);
 }
});
test('one layering scale: every z-index comes from the --layer-* tokens',()=>{
 const raw=screenSheets.flatMap(({p,css})=>[...css.matchAll(/z-index:\s*-?\d+/g)].map(m=>p+': '+m[0]));
 assert.deepEqual(raw,[]);
});
test('L-01, CSS-05, CSS-16: the top bar keeps one row and offline always shows its words',()=>{
 const shell=read('components/app-shell/app-shell.module.css');
 assert.match(shell,/--side-width:248px/);
 assert.doesNotMatch(shell,/\.search\{order:6;flex-basis:100%/,'search no longer takes its own phone row');
 assert.match(shell,/@media\(max-width:767px\)\{[\s\S]*?\.search\{flex:none;width:var\(--control-height-bedside\)/);
 assert.match(shell,/@media\(min-width:768px\) and \(max-width:1023px\)\{[\s\S]*?\.search\{flex:none;width:var\(--control-height\)/);
 assert.match(shell,/\.online\[data-online="false"\]\{font-size:var\(--type-small\)/);
 assert.match(shell,/\.online:not\(\[data-online="false"\]\)/);
});
test('CSS-14, L-02/03: names and tab labels wrap instead of being cut off',()=>{
 const nurse=read('components/dashboards/nurse/nurse.module.css'),office=read('components/dashboards/office/office.module.css'),billing=read('components/m19/billing.module.css');
 assert.match(nurse,/\.censusWardName\{[^}]*overflow-wrap:anywhere/);assert.doesNotMatch(nurse,/\.censusWardName\{[^}]*ellipsis/);
 assert.match(office,/\.tabs button\{[^}]*white-space:normal/);
 assert.match(billing,/\.queueTab\{[^}]*overflow-wrap:anywhere/);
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
 for(const sel of ['handoverCard','handoverTop>div','bedCard','censusCard'])assert.match(nurse,new RegExp('\.'+sel.replace('>','>')+'\{[^}]*min-width:0'),sel);
});
test('L-13: the visually hidden statistics header row is clipped (overflow:clip, not hidden) inside its positioned frame',()=>{
 const stats=read('components/statistics/statistics.module.css');
 assert.match(stats,/\.figureWrap\{position:relative;/);
 assert.match(stats,/\.crossWrap\{position:relative;/);
 assert.match(stats,/\.figures thead\{position:absolute;[^}]*overflow:clip;clip-path:inset\(50%\)/);
});
test('L-01: below 480 px sign-out moves into the account menu so the bar stays one row with a scrollbar',()=>{
 const shell=read('components/app-shell/app-shell.module.css'),app=read('components/app-shell/AppShell.tsx');
 assert.match(shell,/@media\(max-width:479px\)\{\.tools>\[data-shell-signout\]\{display:none\}\.menuOnlySmall\{display:flex/);
 assert.match(shell,/@media\(max-width:359px\)\{\.tools>\[data-bar-lang\]\{display:none\}\.menuOnlySmall>\[data-menu-lang\]\{display:inline-flex\}\}/);
 assert.match(app,/data-shell-signout-menu/);assert.match(app,/className=\{styles\.lang\} data-menu-lang/);
});
