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
