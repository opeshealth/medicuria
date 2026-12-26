/**
 * The sign-in page in both languages, with and without the demonstration job list, and when the sign-in service does not answer.
 * Needs the installed web packages. The Chrome part runs only with MEDICURIA_LOGIN_UI_BROWSER=1.
 */
import test from "node:test";
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import {trackedStylesheets} from "./tracked_stylesheets.mjs";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {mkdtemp,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import path from "node:path";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const appRequire=createRequire(path.join(root,"apps/web/package.json"));
const React=appRequire("react"),{renderToStaticMarkup}=appRequire("react-dom/server"),ts=appRequire("typescript");
const {DRAWN_SIGN_IN_GROUPS,PICKER_ROLES,SIGN_IN_ROLES,demoRole}=appRequire("../../lib/demo-login.mjs".replace("../../lib",path.join(root,"apps/web/lib")));
const cache=new Map();
let discoveryReady=true;
let discoveryCalls=0;
function load(file){
 if(cache.has(file))return cache.get(file).exports;
 const mod={exports:{}};cache.set(file,mod);const from=createRequire(file);
 const output=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,reportDiagnostics:true,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
 assert.deepEqual((output.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error),[]);
 new Function("require","module","exports",output.outputText)(name=>{
  if(name==="react"||name.startsWith("react/"))return appRequire(name);
  if(name==="next/link")return {__esModule:true,default:({href,children,...props})=>React.createElement("a",{...props,href},children)};
  if(name==="../../lib/operations-auth")return {
   opsConfig:()=>({}),opsDiscovery:async()=>{discoveryCalls++;if(!discoveryReady)throw new Error("issuer unavailable");}
  };
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,key)=>String(key)})};
  if(name.startsWith(".")&&!path.extname(name))return load(path.resolve(path.dirname(file),(existsSync(path.resolve(path.dirname(file),name+".ts"))?name+".ts":name+".tsx")));
  return from(name);
 },mod,mod.exports);return mod.exports;
}
const Page=load(path.join(root,"apps/web/app/login/page.tsx")).default;
const css=readFileSync(path.join(root,"apps/web/app/login/login.module.css"),"utf8"),picker=readFileSync(path.join(root,"apps/web/app/login/LoginRolePicker.tsx"),"utf8"),globals=readFileSync(path.join(root,"apps/web/app/globals.css"),"utf8");
async function render(language="en",demo=true,{staffIssuer,operationsIssuer=true,workspace}={}){
 const keys=["MEDICURIA_DEMO_LOGIN","MEDICURIA_OPS_OIDC_ISSUER","MEDICURIA_OIDC_ISSUER"];const prior=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 try{
  process.env.MEDICURIA_DEMO_LOGIN=demo?"true":"false";
  if(operationsIssuer)process.env.MEDICURIA_OPS_OIDC_ISSUER="https://oidc-synthetic.test";else delete process.env.MEDICURIA_OPS_OIDC_ISSUER;
  if(staffIssuer)process.env.MEDICURIA_OIDC_ISSUER=staffIssuer;else delete process.env.MEDICURIA_OIDC_ISSUER;
  return renderToStaticMarkup(await Page({searchParams:Promise.resolve({lang:language,workspace})}));
 }
 finally{for(const key of keys){if(prior[key]===undefined)delete process.env[key];else process.env[key]=prior[key];}}
}
// Owner 2026-12-22: the hospital's name and seal lead the page; Medicuria stands below as "Powered by Medicuria IHIS", without its slogan.
test("the public login is the hospital's page, powered by Medicuria IHIS, in both languages",async()=>{
 for(const language of ["en","fr"]){
  const html=await render(language);
  assert.match(html,/<b>Medicuria IHIS<\/b>/);
  assert.doesNotMatch(html,/data-brand-logo|intelligence, synchroni/i);
 }
});
// Owner 2026-12-19: the demo list holds only roles whose dashboard was drawn, in one drop-down grouped by drawing.
const rolesIn=html=>[...html.matchAll(/data-demo-role="([^"]+)"/g)].map(m=>m[1]);
test("demo sign-in is one labelled drop-down of the drawn roles, grouped by drawing, in EN/FR",async()=>{
 for(const language of ["en","fr"]){
  const html=await render(language);const shown=rolesIn(html);
  assert.deepEqual(shown,PICKER_ROLES.map(r=>r.id),"the drop-down lists the drawn roles in drawing order");
  for(const r of SIGN_IN_ROLES)if(!shown.includes(r.id))assert.ok(!html.includes(`value="${r.id}"`),r.id+" is not offered");
  assert.ok(shown.includes("midwife"),"maternity (drawing 14) has its midwife");
  assert.ok(!shown.includes("job-medicaldirector"),"undrawn roles are hidden");
  assert.equal((html.match(/<select /g)||[]).length,1);
  assert.match(html,/<label for="demo-role"[^>]*>/);
  assert.equal((html.match(/<optgroup /g)||[]).length,DRAWN_SIGN_IN_GROUPS.length);
  for(const g of DRAWN_SIGN_IN_GROUPS)assert.ok(html.includes(`label="${g[language].replaceAll("&","&amp;")}"`),g.drawing);
  // Two forms: the patient portal button of the sign-in panel and the demo drop-down, both to the same demo route.
  assert.equal((html.match(/<form /g)||[]).length,2);
  assert.equal((html.match(/action="\/api\/operations\/auth\/demo-start"/g)||[]).length,2);
  assert.ok(html.includes(language==="fr"?"Se connecter avec ce poste":"Sign in with this job"));
  for(const id of shown){const role=PICKER_ROLES.find(r=>r.id===id);assert.ok(html.includes(role[language].replaceAll("&","&amp;").replaceAll("'","&#x27;")),id);}
  assert.doesNotMatch(html,/\uFFFD|\u00c3/);
 }
 // Every listed role still signs in on the server; hidden ones keep their accounts too.
 for(const r of PICKER_ROLES)assert.ok(demoRole(r.id),r.id);
 assert.ok(demoRole("job-medicaldirector"));
 const disabled=await render("en",false);assert.doesNotMatch(disabled,/<form /);assert.match(disabled,/href="\/api\/operations\/auth\/start"/);
});
// Owner 2026-12-24: a larger seal above the hospital's name, and the panel's and the form's words centred.
test("the hospital seal is large, keeps its place while loading, and the words are centred under it",async()=>{
 const html=await render("en");
 const seal=html.match(/<img[^>]*class="gseal"[^>]*>/)[0];
 assert.match(seal,/width="168"/);assert.match(seal,/height="168"/);
 for(const size of ["168px","128px","104px"])assert.ok(css.includes("--logo:"+size),size);
 assert.match(css,/\.gbrand\)\{--logo:168px;[^}]*text-align:center/);
 assert.match(css,/\.gform\) h2\{text-align:center!important\}/);
 const service=readFileSync(path.join(root,"services/staff-signin/src/main/resources/drawn-gate.css"),"utf8");
 assert.match(service,/#gate\.gx \.gseal\{width:168px;height:168px;/);
 assert.match(service,/^\.in\{width:100%/m,"the generated sheet still carries the drawing's field and button rules");
});
test("the demo picker is flat and uses shared control tokens",async()=>{
 assert.doesNotMatch(picker,/role="tab"|<details|isExtra/);
 assert.match(css,/\.pickerSelect\{[^}]*min-height:var\(--control-height\)/);
 assert.match(css,/@media\(max-width:600px\)\{[^}]*\.pickerSelect,\.pickerSubmit\{min-height:48px\}/);
 assert.doesNotMatch(css,/box-shadow|gradient/);
});
test("an unreachable operations issuer leaves the login page usable in both languages",async()=>{
 discoveryReady=false;
 try{
  for(const lang of ["en","fr"]){
   const html=await render(lang,true,{workspace:"operations"});
   assert.match(html,/role="alert"/);
   assert.ok(html.includes(lang==="fr"?"Vérifier de nouveau":"Check again"));
   assert.ok(html.includes("/login?lang="+lang+"&amp;workspace=operations"));
   assert.doesNotMatch(html,/href="\/api\/operations\/auth\/start"/);
   assert.equal((html.match(/<select [^>]*disabled/g)||[]).length,1);
  }
 }finally{discoveryReady=true;}
});
test("staff-only and mixed installations keep their established sign-in paths",async()=>{
 const staffIssuer="https://idp.hospital.example";
 const before=discoveryCalls;
 const staff=await render("en",true,{staffIssuer,operationsIssuer:false});
 assert.ok(staff.includes('href="'+screenPath("G-S01")+'"'));
 assert.doesNotMatch(staff,/href="\/api\/operations\/auth\/start"|<form /);
 assert.equal(discoveryCalls,before);
 const operations=await render("en",true,{staffIssuer,workspace:"operations"});
 assert.match(operations,/href="\/api\/operations\/auth\/start"/);
 assert.equal(discoveryCalls,before+1);
 const mixed=await render("en",false,{staffIssuer});
 assert.match(mixed,/href="\/api\/operations\/auth\/start"/);
});
test("actual SSR login HTML remains readable in Chrome EN/FR320/768/1440",{skip:process.env.MEDICURIA_LOGIN_UI_BROWSER!=="1",timeout:90000},async()=>{
 const {chromium}=appRequire(process.env.MEDICURIA_PLAYWRIGHT_CORE||"playwright-core");const browser=await chromium.launch({headless:true,executablePath:process.env.MEDICURIA_CHROME_EXECUTABLE});const artifactDirectory=await mkdtemp(path.join(tmpdir(),"medicuria-login-ui-"));let checks=0;
 // The page's own sheets in its own order; the module's :global(...) is written out as the build does.
 const sheet=[globals,...["styles/drawn/2-doctor.css","styles/gate.css"].map(file=>readFileSync(path.join(root,"apps/web",file),"utf8")),css.replace(/:global\(([^)]*)\)/g,"$1")].join("\n");
 const firstRole=DRAWN_SIGN_IN_GROUPS.find(group=>group.roles.length>0).roles[0].id;
 try{const page=await browser.newPage();const sheets=await trackedStylesheets(root,page);await page.route('https://fixture.invalid/**',async route=>{if(await sheets.serve(route,new URL(route.request().url())))return;await route.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'});});await page.goto('https://fixture.invalid/');for(const language of ["en","fr"]){for(const width of [320,768,1440]){await page.setViewportSize({width,height:1000});await page.setContent(`<!doctype html><html lang="${language}"><head><meta charset="utf-8"><style>${sheet}</style></head><body>${await render(language)}</body></html>`);assert.equal(await page.locator(".page").evaluate(e=>getComputedStyle(e).fontSize),"16px");
  // Owner 2026-12-19: the jobs stand in one drop-down.
  assert.equal(await page.locator("#demo-role").evaluate(e=>getComputedStyle(e).fontSize),"16px");assert.ok(await page.locator("#demo-role").isVisible());assert.equal(await page.locator("#demo-role option[data-demo-role]").count(),PICKER_ROLES.length);
  // The staff app: the code to scan from 601 px, the download link at every width.
  assert.ok(await page.locator("[data-login-app-download]").isVisible());assert.equal(await page.locator("[data-login-app] svg[role=img]").isVisible(),width>600);
  if(width>600){const code=await page.locator("[data-login-app] svg[role=img]").evaluate(e=>({fill:getComputedStyle(e).fill,ground:getComputedStyle(e).backgroundColor,width:e.getBoundingClientRect().width}));assert.notEqual(code.fill,"none");assert.notEqual(code.fill,code.ground);assert.equal(code.width,112);}
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=2);const forms=await page.locator("form").evaluateAll(items=>items.map(form=>({method:form.method,action:form.getAttribute("action"),role:new FormData(form).get("role")})));assert.deepEqual(forms.map(f=>f.role).sort(),[firstRole,"patient"].sort());assert.ok(forms.every(f=>f.method==="post"&&f.action==="/api/operations/auth/demo-start"));assert.ok((await page.locator("svg:not([data-login-app] svg[role=img])").evaluateAll(items=>items.map(e=>getComputedStyle(e).fill))).every(fill=>fill==="none"));await page.screenshot({path:path.join(artifactDirectory,`login-${language}-${width}.png`),fullPage:true});checks++;}}sheets.verify();console.log(JSON.stringify({loginUiChecks:checks,artifactDirectory,qualification:"actual_page_SSR_real_Chrome_no_auth_requests_or_session"}));}finally{await browser.close();}
});
