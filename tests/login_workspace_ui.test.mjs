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
const {DEMO_ROLES,PICKER_ROLES,SIGN_IN_ROLES}=appRequire("../../lib/demo-login.mjs".replace("../../lib",path.join(root,"apps/web/lib")));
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
test("the public login carries the Medicuria name in both languages",async()=>{
 for(const language of ["en","fr"]){
  const html=await render(language);
  assert.match(html,/<p class="brand"><img[^>]*alt="Medicuria"[^>]*data-brand-logo/);
 }
});
// The page opens on the hospital jobs (docs/specs/SPEC-job-roles.md); every other account is in the fold-out below them.
const QUICK=["job-doctor","job-nurse","job-triagenurse","job-receptionist","job-surgeon","job-pharmacist","job-laboratoryscientist","job-cashier","job-hospitaldirector","job-statistician","patient"];
const rolesIn=html=>[...html.matchAll(/data-demo-role="([^"]+)"/g)].map(m=>m[1]);
test("sign-in gate and role POST contracts are preserved in EN/FR",async()=>{
 for(const language of ["en","fr"]){
  const html=await render(language);const shown=rolesIn(html);
  assert.doesNotMatch(html,/<details/,"no fold-out of other accounts");
  // Owner 12-18: the page holds only the primary job cards and the patient portal; second persons and single-step accounts are never offered.
  const all=PICKER_ROLES.map(r=>r.id);
  for(const r of SIGN_IN_ROLES)if(!all.includes(r.id))assert.ok(!html.includes(`name="role" value="${r.id}"`),r.id+" is not offered");
  assert.deepEqual(shown,QUICK,"the page opens on the everyday roles, in catalogue order");
  // One form per role button, plus the patient portal form of the sign-in panel.
  assert.equal((html.match(/<form /g)||[]).length,shown.length+1);
  assert.equal((html.match(/action="\/api\/operations\/auth\/demo-start"/g)||[]).length,shown.length+1);
  for(const id of shown){const role=PICKER_ROLES.find(r=>r.id===id);assert.ok(role,id);assert.ok(html.includes(`name="role" value="${id}"`));assert.ok(html.includes(role[language].replaceAll("&","&amp;")));}
  assert.doesNotMatch(html,/\uFFFD|\u00c3/);
 }
 // Every catalogue role has an icon and a department in the picker, so none is unreachable from the tabs or the search.
 for(const role of DEMO_ROLES){const key=/^[a-z]+$/.test(role.id)?role.id:`"${role.id}"`;assert.ok((picker.split(key+":").length-1)>=2,role.id+" needs an icon and a department");}
 const disabled=await render("en",false);assert.doesNotMatch(disabled,/<form /);assert.match(disabled,/href="\/api\/operations\/auth\/start"/);
});
test("role picker is a labelled search, a keyboard tab list and icon buttons; the page is flat",async()=>{
 const html=await render();
 assert.match(html,/<label for="[^"]+">Find a role<\/label>/);
 assert.match(html,/role="tablist" aria-label="Departments"/);
 assert.equal((html.match(/role="tab"/g)||[]).length,7);
 assert.equal((html.match(/<button[^>]*role="tab"[^>]*tabindex="0"/g)||[]).length,1,"one tab stop");
 assert.match(html,/role="tabpanel" aria-labelledby="[^"]+"/);
 const icons=[...html.matchAll(/<button[^>]*data-demo-role="([^"]+)"[^>]*>\s*(?:<span[^>]*aria-hidden="true"[^>]*>\s*)?<svg/g)];
 assert.equal(icons.length,rolesIn(html).length,"each role button starts with one icon");
 assert.doesNotMatch(picker,/<details|isExtra/);
 // The sign-in page keeps the owner-approved design of commit 57e0bc362; its stylesheet is exempt from the flat-style guards.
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
   assert.equal((html.match(/<button[^>]*disabled/g)||[]).length,rolesIn(html).length);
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
 try{const page=await browser.newPage();const sheets=await trackedStylesheets(root,page);await page.route('https://fixture.invalid/**',async route=>{if(await sheets.serve(route,new URL(route.request().url())))return;await route.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'});});await page.goto('https://fixture.invalid/');for(const language of ["en","fr"]){for(const width of [320,768,1440]){await page.setViewportSize({width,height:1000});await page.setContent(`<!doctype html><html lang="${language}"><head><meta charset="utf-8"><style>${globals}\n${css}</style></head><body>${await render(language)}</body></html>`);assert.equal(await page.locator(".page").evaluate(e=>getComputedStyle(e).fontSize),"16px");assert.equal(await page.locator("button[data-demo-role]").first().evaluate(e=>getComputedStyle(e).fontSize),"16px");assert.equal(await page.locator("button[data-demo-role]:visible").count(),QUICK.length);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=2);const forms=await page.locator("form").evaluateAll(items=>items.map(form=>({method:form.method,action:form.getAttribute("action"),role:new FormData(form).get("role")})));assert.deepEqual(forms.map(f=>f.role).sort(),[...QUICK,"patient"].sort());assert.ok(forms.every(f=>f.method==="post"&&f.action==="/api/operations/auth/demo-start"));assert.ok((await page.locator("svg").evaluateAll(items=>items.map(e=>getComputedStyle(e).fill))).every(fill=>fill==="none"));await page.screenshot({path:path.join(artifactDirectory,`login-${language}-${width}.png`),fullPage:true});checks++;}}sheets.verify();console.log(JSON.stringify({loginUiChecks:checks,artifactDirectory,qualification:"actual_page_SSR_real_Chrome_no_auth_requests_or_session"}));}finally{await browser.close();}
});
