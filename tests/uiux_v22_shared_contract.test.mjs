import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const strip=s=>s.replace(/\/\*[\s\S]*?\*\//g,"");
const globals=strip(read("apps/web/app/globals.css"));
const shell=strip(read("apps/web/components/app-shell/app-shell.module.css"));
const kit=strip(read("apps/web/components/dashboards/kit/kit.module.css"));
const home=strip(read("apps/web/components/app-shell/workspace-home.module.css"));
const tokens=read("packages/ux-core/src/tokens.ts");
const cssToken=name=>globals.match(new RegExp("--"+name+"\\s*:\\s*([^;}]+)"))?.[1].trim();
const tsToken=name=>tokens.match(new RegExp("\\b"+name+"\\s*:\\s*'([^']+)'"))?.[1];
const luminance=hex=>{const rgb=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]};
const ratio=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
test("v2.2 shared geometry and warm clinical tokens remain aligned",()=>{
 for(const [css,ts,value] of [
 ["canvas","canvas","#F7F5F0"],["surface","surface","#FFFFFF"],
 ["navy","navy","#073656"],["text","textPrimary","#172B4D"],
 ["muted","textSecondary","#475569"],["surface-hover","surfaceHover","#F5F7FA"],
 ["surface-pressed","surfacePressed","#E2E8F0"],["success-bg","successBackground","#E8F5EC"],
 ["link","link","#0B4AA2"],["focus","focus","#1664D4"]
 ]){assert.equal(cssToken(css),value,css);assert.equal(tsToken(ts),value,ts)}
 for(const [name,value] of [["radius","12px"],["radius-sm","8px"],["radius-status","4px"]])assert.equal(cssToken(name),value);
 for(const [name,value] of [["bodyPx",16],["labelPx",14],["desktopTitlePx",28],["mobileTitlePx",24],["minimumTouchPx",44],["bedsideTouchPx",48],["clinicalTablePx",16],["sidebarWidth",248]])assert.match(tokens,new RegExp("\\b"+name+"\\s*:\\s*"+value+"\\b"));
});
test("light-theme semantic text pairs retain 4.5:1 contrast",()=>{
 for(const [fg,bg] of [["textPrimary","surface"],["textSecondary","canvas"],["surface","navy"],["surface","navSelected"],["link","surface"],["infoForeground","infoBackground"],["successForeground","successBackground"],["warningForeground","warningBackground"],["dangerForeground","dangerBackground"],["neutralForeground","neutralBackground"]]){
 const a=tsToken(fg),b=tsToken(bg);assert.ok(a&&b,fg+"/"+bg);assert.ok(ratio(a,b)>=4.5,fg+"/"+bg);
 }
});
test("shared shell and dashboard styles retain the v2.2 baseline",()=>{
 assert.match(shell,/\.body\{[^}]*grid-template-columns:248px minmax\(0,1fr\)/);
 assert.match(shell,/\.sidebar a\{[^}]*min-height:48px[^}]*font-size:\.875rem/);
 assert.doesNotMatch(shell,/font-size:\s*20px\s*!important/);
 assert.match(kit,/\.panel\{[^}]*padding:24px/);
 assert.match(kit,/\.panel\{padding:16px\}/);
 assert.match(kit,/\.tileValue\{[^}]*font-size:1\.75rem/);
 assert.match(kit,/\.tileValue\{font-size:1\.5rem/);
 assert.match(home,/\.workspace\{[^}]*font-size:1rem/);
 for(const css of [shell,kit,home])assert.doesNotMatch(css,/(?:box|text)-shadow:\s*(?!none\b)[^;}]+|(?:linear|radial|conic)-gradient\(/);
 assert.doesNotMatch(kit,/\.panelDescription\s*\{[^}]*display:\s*none/);
});
