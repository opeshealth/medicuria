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
const {SIGN_IN_ROLES,signInDepartments}=appRequire("../../lib/demo-login.mjs".replace("../../lib",path.join(root,"apps/web/lib")));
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
async function render(language="en",demo=true,{staffIssuer,operationsIssuer=true,workspace,reviewers}={}){
 const keys=["MEDICURIA_DEMO_LOGIN","MEDICURIA_DEMO_LOGIN_FOR","MEDICURIA_OPS_OIDC_ISSUER","MEDICURIA_OIDC_ISSUER"];const prior=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 try{
  process.env.MEDICURIA_DEMO_LOGIN=demo?"true":"false";
  if(operationsIssuer)process.env.MEDICURIA_OPS_OIDC_ISSUER=operationsIssuer===true?"https://oidc-synthetic.test":operationsIssuer;else delete process.env.MEDICURIA_OPS_OIDC_ISSUER;
  if(reviewers)process.env.MEDICURIA_DEMO_LOGIN_FOR=reviewers;else delete process.env.MEDICURIA_DEMO_LOGIN_FOR;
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
// Owner 2026-12-27: every job stands open under its department, each one button; a search box finds it by an everyday word.
const rolesIn=html=>[...html.matchAll(/data-demo-role="([^"]+)"/g)].map(m=>m[1]);
const escaped=text=>text.replaceAll("&","&amp;").replaceAll("'","&#x27;");
test("the job list shows every department with its jobs, nothing folded away, in EN/FR",async()=>{
 const departments=signInDepartments(),jobs=departments.flatMap(d=>d.roles);
 for(const language of ["en","fr"]){
  const html=await render(language);const shown=rolesIn(html);
  assert.deepEqual(shown,jobs.map(r=>r.id),"every job, by department");
  for(const r of SIGN_IN_ROLES)if(!shown.includes(r.id))assert.ok(!html.includes(`value="${r.id}"`),r.id+" is not offered");
  assert.ok(shown.includes("midwife"));
  assert.equal((html.match(/<div role="group" aria-labelledby="department-/g)||[]).length,departments.length);
  for(const d of departments)assert.match(html,new RegExp(`<h3 id="department-${d.id}"><svg[^>]*aria-hidden="true".*?</svg>${escaped(d[language])}</h3>`),d.id);
  assert.match(html,/<label for="job-search"[^>]*>/);assert.match(html,/<input id="job-search" type="search"[^>]*aria-describedby="job-search-hint"/);
  // Two forms: the patient portal button of the sign-in panel and the job list, both to the same route. The search box is in neither.
  assert.equal((html.match(/<form /g)||[]).length,2);
  assert.equal((html.match(/action="\/api\/operations\/auth\/demo-start"/g)||[]).length,2);
  assert.ok(html.indexOf('id="job-search"')<html.indexOf("data-role-picker"));
  for(const job of jobs)assert.ok(html.includes(">"+escaped(job[language])+"</button>"),job.id);
  assert.doesNotMatch(html,/\uFFFD|\u00c3/);
  // The whole list stays small: it comes with the page and nothing is fetched for it.
  const panel=html.slice(html.indexOf('data-testid="demo-panel"'));assert.doesNotMatch(panel,/<select |<details/);assert.ok(panel.length<60000,"the list is "+panel.length+" characters");
 }
 const disabled=await render("en",false);assert.doesNotMatch(disabled,/<form /);assert.match(disabled,/href="\/api\/operations\/auth\/start"/);
});
test("on a production issuer, and for a stranger where only reviewers may choose, the page holds no job and no search",async()=>{
 const none=async(why,...how)=>assert.doesNotMatch(await render(...how),/data-demo-role|data-role-picker|job-search|choose-job|demo-start|data-job-words/,why);
 await none("production operations issuer","en",true,{operationsIssuer:"https://idp.hospital.example"});
 await none("production staff issuer","en",true,{staffIssuer:"https://idp.hospital.example"});
 await none("switched off","fr",false);
 await none("reviewers only, nobody signed in","en",true,{reviewers:"reviewers"});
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
// Launch test S1, 28 December 2026: on a phone the form stood below the seal, the picture and the sample numbers.
test("on a small screen the form comes first and the picture with its sample numbers is not shown, on both sign-in pages",()=>{
 const small=text=>[...text.matchAll(/@media\(max-width:900px\)\{([\s\S]*?\})\s*\}/g)].map(m=>m[1]).join("\n");
 assert.match(small(css),/#gate\.gx \.gform\)\{order:-1\}/);
 assert.match(small(css),/#gate\.gx \.ganat\)\{display:none\}/);
 assert.match(small(css),/#gate\.gx \.gtop\)\{order:-2;position:static/,"the server line and the clock stay above the form and never lie over it");
 const service=readFileSync(path.join(root,"services/staff-signin/src/main/resources/drawn-gate.css"),"utf8");
 assert.match(small(service),/#gate\.gx \.gform\{order:-1\}/);
});
test("the demo picker is flat and uses shared control tokens",async()=>{
 assert.doesNotMatch(picker,/role="tab"|<details|isExtra/);
 assert.match(css,/\.job\{[^}]*min-height:var\(--control-height\)/);assert.match(css,/\.searchBox input\{[^}]*min-height:var\(--control-height\)/);
 assert.match(css,/@media\(max-width:600px\)\{[^}]*\.job,\.searchBox input\{min-height:48px\}/);
 assert.match(css,/\.department\[hidden\],\.jobList li\[hidden\]\{display:none\}/);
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
   assert.equal((html.match(/<button [^>]*data-demo-role[^>]*>/g)||[]).filter(b=>b.includes(" disabled")).length,rolesIn(html).length);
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
 try{const page=await browser.newPage();const sheets=await trackedStylesheets(root,page);await page.route('https://fixture.invalid/**',async route=>{if(await sheets.serve(route,new URL(route.request().url())))return;await route.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'});});await page.goto('https://fixture.invalid/');for(const language of ["en","fr"]){for(const width of [320,768,1440]){await page.setViewportSize({width,height:1000});await page.setContent(`<!doctype html><html lang="${language}"><head><meta charset="utf-8"><style>${sheet}</style></head><body>${await render(language)}</body></html>`);assert.equal(await page.locator(".page").evaluate(e=>getComputedStyle(e).fontSize),"16px");
  // Owner 2026-12-27: the jobs stand open under their departments.
  assert.equal(await page.locator("#job-search").evaluate(e=>getComputedStyle(e).fontSize),"16px");assert.ok(await page.locator("#job-search").isVisible());assert.ok(await page.locator('[data-demo-role="midwife"]').isVisible());assert.ok((await page.locator("button[data-demo-role]").evaluateAll(items=>items.map(e=>e.getBoundingClientRect().height))).every(h=>h>=(width>600?44:48)));
  // The staff app: the code to scan from 601 px, the download link at every width.
  assert.ok(await page.locator("[data-login-app-download]").isVisible());assert.equal(await page.locator("[data-login-app] svg[role=img]").isVisible(),width>600);
  if(width>600){const code=await page.locator("[data-login-app] svg[role=img]").evaluate(e=>({fill:getComputedStyle(e).fill,ground:getComputedStyle(e).backgroundColor,width:e.getBoundingClientRect().width}));assert.notEqual(code.fill,"none");assert.notEqual(code.fill,code.ground);assert.equal(code.width,112);}
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=2);const forms=await page.locator("form").evaluateAll(items=>items.map(form=>({method:form.method,action:form.getAttribute("action"),role:new FormData(form).get("role")})));assert.deepEqual(forms.map(f=>f.role).sort(),[null,"patient"].sort());assert.ok(forms.every(f=>f.method==="post"&&f.action==="/api/operations/auth/demo-start"));assert.ok((await page.locator("svg:not([data-login-app] svg[role=img])").evaluateAll(items=>items.map(e=>getComputedStyle(e).fill))).every(fill=>fill==="none"));await page.screenshot({path:path.join(artifactDirectory,`login-${language}-${width}.png`),fullPage:true});checks++;}}sheets.verify();console.log(JSON.stringify({loginUiChecks:checks,artifactDirectory,qualification:"actual_page_SSR_real_Chrome_no_auth_requests_or_session"}));}finally{await browser.close();}
});
