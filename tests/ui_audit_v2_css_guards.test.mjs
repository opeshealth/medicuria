// UI/UX audit report v2 (2026-12-08), section 10 (CSS-10..17) and section 12.2 (L-10, L-11, L-15): guards for the shared kit, the specialty,
// operations and sign-in stylesheets, the global base styles and the role menus. Authority: docs/authority/MEDICURIA_Master_Styling_v3.0.md.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const kit=read("apps/web/components/dashboards/kit/kit.module.css");
const specialty=read("apps/web/components/specialty/specialty-clinical.module.css");
const operations=read("apps/web/app/workforce/operations/operations.module.css");
const login=read("apps/web/app/login/login.module.css");
const globals=read("apps/web/app/globals.css");
const rule=(css,selector)=>{const i=css.indexOf(selector+"{");assert.ok(i>=0,"rule "+selector);return css.slice(i,css.indexOf("}",i));};

test("L-11: kit panel headings and tile labels wrap; nothing in the kit ends text with an ellipsis or a line clamp",()=>{
 const head=rule(kit,".panelHead h2,.panelHead h3");
 assert.match(head,/overflow-wrap:anywhere/);
 assert.doesNotMatch(head,/nowrap|ellipsis|overflow:hidden/);
 assert.doesNotMatch(rule(kit,".tileLabel"),/nowrap|ellipsis/);
 assert.doesNotMatch(kit,/text-overflow|line-clamp/);
});

test("L-15: every <summary> disclosure is at least 44px tall (global base rule)",()=>{
 assert.match(globals,/\nsummary\{min-block-size:var\(--control-height\);cursor:pointer\}/);
 assert.match(globals,/--control-height:44px/);
});

test("CSS-10: the specialty builder row has no fixed tracks and a value pair stacks below 600px",()=>{
 const row=rule(specialty,".builderRow ");
 assert.match(row,/repeat\(auto-fit, minmax\(min\(100%, 160px\), 1fr\)\)/);
 assert.doesNotMatch(specialty,/grid-template-columns:\s*\d{3}px/);
 assert.match(specialty,/@media \(max-width: 599px\) \{\n {2}\.pair \{ grid-template-columns: minmax\(0, 1fr\); \}/);
});

test("CSS-11: dashboard tiles are one column on phones (below 600px, so below 480px too)",()=>{
 assert.match(kit,/@media\(max-width:599px\)\{\.tiles\{grid-template-columns:minmax\(0,1fr\)\}\}/);
});

test("CSS-12: kit badges and tabs wrap long (French) words instead of forcing one line",()=>{
 for(const s of [".badge",".tab"]){const r=rule(kit,s);assert.match(r,/white-space:normal/,s);assert.match(r,/overflow-wrap:anywhere/,s);}
});

test("CSS-13: M31 template designer order buttons and sign-in department tabs are 44px targets",()=>{
 const order=rule(operations,".opsOrderBtns button");
 assert.match(order,/min-height:var\(--control-height\)/);assert.match(order,/min-width:var\(--control-height\)/);
 assert.match(rule(login,".deptTab"),/min-height:var\(--control-height\)/);
});

test("CSS-15: the kit, operations, specialty and sign-in stylesheets use type-scale tokens, no raw font sizes",()=>{
 for(const [name,css] of Object.entries({kit,operations,specialty,login})){
  const raw=css.match(/font-size:\s*[0-9.]+(px|rem|em)\b/g)??[];
  assert.deepEqual(raw,[],name+" raw font sizes");
 }
});

test("CSS-17: flat UI: no gradient on the page body, no gradient or blur on the sign-in page",()=>{
 assert.doesNotMatch(globals,/radial-gradient/);
 assert.match(globals,/\nbody\{margin:0;background:var\(--canvas\);/);
 assert.doesNotMatch(login,/gradient|blur|box-shadow/);
});

test("L-10: the transport desk opens its fleet entry with read access only (no asset change, no audit grant)",()=>{
 const line=read("deploy/synthetic/init/pilot-roles.catalog").split("\n").find(l=>l.startsWith("driver|operations||"));
 const perms=line.split("|")[3].split(",");
 assert.ok(perms.includes("m23:read"));
 assert.deepEqual(perms.filter(p=>p.startsWith("m23:")),["m23:read"]);
 assert.ok(!perms.some(p=>p.startsWith("m34:")));
});
