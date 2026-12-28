/**
 * The shared sizes, colours and form fields stay the same in the web, phone and deployment apps, with enough contrast.
 * Needs the installed npm packages; no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const strip=s=>s.replace(/\/\*[\s\S]*?\*\//g,"");
const sheet=strip(read("apps/web/app/globals.css")),globals=sheet.replace(/var\((--light-[a-z-]+)\)/g,(_,name)=>sheet.match(new RegExp(name+":(#[0-9A-F]{6})"))[1]); // The tokens read the colour list at the top of globals.css (--light-danger and the others).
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
 ["muted","textSecondary","#526174"],["surface-hover","surfaceHover","#F5F7FA"],
 ["surface-pressed","surfacePressed","#E2E8F0"],["success-bg","successBackground","#E8F5EC"],
 ["focus","focus","#1664D4"]
 ]){assert.equal(cssToken(css),value,css);assert.equal(tsToken(ts),value,ts)}
 // Updated 2026-12-28 (owner: one palette): a link is the navy, there is no separate link blue; cards have the 6px of the buttons.
 assert.equal(cssToken("link"),"#073656");assert.match(sheet,/--link:var\(--light-navy\);/);
 // One radius scale; the older names are aliases of it.
 for(const [name,value] of [["radius-card","6px"],["radius-control","6px"],["radius-tag","4px"],["radius","var(--radius-card)"],["radius-sm","var(--radius-control)"],["radius-status","var(--radius-tag)"]])assert.equal(cssToken(name),value);
 for(const [name,value] of [["bodyPx",16],["labelPx",14],["desktopTitlePx",28],["mobileTitlePx",24],["minimumTouchPx",44],["bedsideTouchPx",48],["clinicalTablePx",16],["sidebarWidth",248]])assert.match(tokens,new RegExp("\\b"+name+"\\s*:\\s*"+value+"\\b"));
});
test("light-theme semantic text pairs retain 4.5:1 contrast",()=>{
 for(const [fg,bg] of [["textPrimary","surface"],["textSecondary","canvas"],["surface","navy"],["surface","navSelected"],["link","surface"],["infoForeground","infoBackground"],["successForeground","successBackground"],["warningForeground","warningBackground"],["dangerForeground","dangerBackground"],["neutralForeground","neutralBackground"]]){
 const a=tsToken(fg),b=tsToken(bg);assert.ok(a&&b,fg+"/"+bg);assert.ok(ratio(a,b)>=4.5,fg+"/"+bg);
 }
});
test("shared shell and dashboard styles retain the v2.2 baseline",()=>{
 // UI rules 4.2: shell sizes come from tokens; the token values are the baseline.
 assert.match(shell,/\.body\{[^}]*grid-template-columns:var\(--side-width\) minmax\(0,1fr\)/);
 assert.match(shell,/\.shell\{[^}]*--side-width:var\(--sidebar-width\)/);assert.equal(cssToken("sidebar-width"),"254px");
 // Updated 2026-12-13: sidebar rows copy the owner's drawings (36px rows, 15.5px labels); the phone drawer keeps the 48px touch height.
 assert.match(shell,/\.sidebar a\{[^}]*min-height:var\(--sidebar-item-height\)[^}]*font-size:15\.5px/);assert.equal(cssToken("sidebar-item-height"),"36px");assert.match(shell,/@media\(max-width:1023px\)\{[^@]*\.sidebar a\{height:auto;min-height:var\(--space-8\)\}/);
 assert.equal(cssToken("control-height"),"44px");assert.equal(cssToken("type-small"),"var(--type-helper)");assert.equal(cssToken("type-helper"),".875rem");
 assert.doesNotMatch(shell,/font-size:\s*20px\s*!important/);
 // Kit sizes come from the tokens; the token values are the baseline.
 assert.match(kit,/\.panel\{[^}]*padding:var\(--card-padding\)/);
 assert.equal(cssToken("card-padding"),"16px");
 // Tiles are compact on every dashboard: the figure uses the section-title size, with no fixed tile height.
 assert.match(kit,/\.tileValue\{[^}]*font-size:var\(--type-section-title\)/);
 assert.doesNotMatch(kit,/\.tile\{[^}]*min-height/);
 assert.equal(cssToken("type-page-title"),"1.75rem");assert.equal(cssToken("type-page-title-mobile"),"1.5rem");
 assert.doesNotMatch(kit,/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
 assert.match(home,/\.workspace\{[^}]*font-size:var\(--type-body\)/);assert.equal(cssToken("type-body"),"1rem");
 for(const css of [shell,kit,home])assert.doesNotMatch(css,/(?:box|text)-shadow:\s*(?!none\b)[^;}]+|(?:linear|radial|conic)-gradient\(/);
 assert.doesNotMatch(kit,/\.panelDescription\s*\{[^}]*display:\s*none/);
});

test("shared form field keeps existing identity, validation and ARIA descriptions",()=>{
 const appRequire=createRequire(new URL("../apps/web/package.json",import.meta.url));
 const React=appRequire("react");
 const {renderToStaticMarkup}=appRequire("react-dom/server");
 const ts=appRequire("typescript");
 const source=read("apps/web/components/dashboards/kit/Form.tsx");
 const compiled=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const module={exports:{}};
 new Function("require","module","exports",compiled)(appRequire,module,module.exports);
 const {Field}=module.exports;
 const html=renderToStaticMarkup(React.createElement(Field,{label:"Patient name",lang:"en",hint:"Registered name",error:"Review value"},React.createElement("input",{id:"patient-name",name:"name",required:true,"aria-describedby":"existing-help","aria-invalid":true,defaultValue:"Synthetic Patient"})));
 assert.match(html,/for="patient-name"/);
 assert.match(html,/data-required-marker="managed"/);
 assert.match(html,/aria-describedby="existing-help patient-name-hint patient-name-error"/);
 assert.match(html,/aria-invalid="true"/);
 assert.match(html,/required=""/);
 assert.match(html,/id="patient-name-error"/);
 assert.match(html,/value="Synthetic Patient"/);
 const noError=renderToStaticMarkup(React.createElement(Field,{label:"Nom",lang:"fr"},React.createElement("input",{id:"name",required:true,"aria-describedby":"instructions","aria-invalid":"grammar"})));
 assert.match(noError,/aria-invalid="grammar"/);
 assert.match(noError,/aria-describedby="instructions"/);
 assert.match(noError,/obligatoire/);
 assert.match(globals,/label:not\(\[data-required-marker\]\):has/);
});

test("native and deployment shared components adopt v2.2 geometry without opening gated screens",()=>{
 const native=read("packages/mobile-runtime/ui/kit.tsx");
 assert.match(native,/warn: theme\.warningForeground, warnBg: theme\.warningBackground/);
 assert.match(native,/multiline: \{ minHeight: 120/);
 assert.match(native,/btn: \{ minHeight: 48/);
 assert.match(native,/chip: \{ minHeight: 48/);
 for(const app of ["patient-mobile","staff-mobile"]){
  const locked=read("apps/"+app+"/App.tsx");
  assert.match(locked,/import \{ colors \} from '\.\.\/\.\.\/packages\/mobile-runtime\/ui\/kit'/);
  assert.match(locked,/disabled=\{!nativeMoreCanOpen\(tab\.id,false\)\}/);
  assert.match(locked,/style=\{\[s\.tab,tab\.id===active&&s\.active\]\}/);
  const root=read("apps/"+app+"/Root.tsx");
  assert.match(root,/flexWrap: 'wrap', gap: 8, minHeight: 64/);
  assert.match(root,/!foreground\) return <App/);
 }
 const sedm=read("apps/deployment-manager/src/styles.css");
 assert.match(sedm,/\.sidebar button\{min-height:48px;font-size:\.875rem/);
 assert.match(sedm,/\.topbar\{min-height:64px\}/);
 assert.match(sedm,/\.alert\.error\{border-color:var\(--danger-fg\)\}/);
 assert.doesNotMatch(sedm,/border-color:var\(--primary\)/);
});
