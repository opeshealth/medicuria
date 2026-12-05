// R05 triage officer acceptance (spec R05-T01..T04). Runs against the installed demo only.
// Read-only: no clinical mutation; POST/PUT/PATCH/DELETE outside sign-in are aborted and counted.
// Run: node tests/r05_triage_officer.browser.mjs   (env: MEDICURIA_UI_BASE_URL, CHROME_PATH, PLAYWRIGHT_CORE_PATH)
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {DEMO_ROLES} from "../apps/web/lib/demo-login.mjs";
import {roleHomes,screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const {revealAccount}=require("../deploy/synthetic/e2e/reveal-account.cjs");
const origin=new URL(process.env.MEDICURIA_UI_BASE_URL||"https://medicuria.hospital:13443").origin;
assert.ok(["medicuria.hospital","web-synthetic.test","localhost","127.0.0.1"].includes(new URL(origin).hostname),"demo origin only");

export const UUID=/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
export const TEST_WORDING=/\b(synthetic|synth[eé]tique|demo|d[eé]mo)\b/i;
export const QUICK_ACTIONS={en:[/emergency intake/i,/start assessment/i,/reassess/i],fr:[/admission d.urgence|accueil d.urgence/i,/(commencer|d[eé]marrer).*(évaluation|evaluation)/i,/r[eé][eé]valu/i]};
export const SET_PRIORITY=/set priority|d[eé]finir la priorit[eé]|fixer la priorit[eé]/i;
export const READ_ACTION=/^(open|view|refresh|show|details?|print|ouvrir|voir|afficher|actualiser|imprimer|d[eé]tails?)\b/i;
const role=DEMO_ROLES.find(r=>r.id==="triage-nurse");
const home=roleHomes.M03;
const triageScreens=["M03-S01","M03-S02","M03-S03","M03-S04","M03-S05"];
const forbidden=[screenPath("M13-S01")];
const failures=[];const check=async(label,fn)=>{try{await fn();}catch(e){failures.push({label,message:String(e.message).split("\n")[0]});}};

async function visibleText(page){return page.evaluate(()=>{const v=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility!=="hidden";return [document.title,document.body.innerText,...[...document.querySelectorAll("[aria-label],[title],input[value],input[placeholder]")].filter(v).flatMap(e=>[e.getAttribute("aria-label"),e.getAttribute("title"),e.getAttribute("placeholder"),e.value])].filter(Boolean).join("\n");});}
async function cleanText(page,label){const t=await visibleText(page);assert.doesNotMatch(t,UUID,label+": visible UUID");assert.doesNotMatch(t,TEST_WORDING,label+": synthetic/demo wording");assert.doesNotMatch(t,SET_PRIORITY,label+": Set priority visible to triage nurse");}
async function settle(page){await page.locator("main,h1,[role=alert]").first().waitFor();await page.waitForLoadState("networkidle",{timeout:12000}).catch(()=>{});}

async function layout(page,label){
 for(const width of [1440,1024,375]){
  await page.setViewportSize({width,height:900});await page.waitForTimeout(300);
  const r=await page.evaluate(()=>{const v=e=>{const b=e.getBoundingClientRect();return b.width>0&&b.height>0&&getComputedStyle(e).visibility!=="hidden";};
   const small=[...document.querySelectorAll("main button,main a[href],main [role=button],main input,main select")].filter(v).map(e=>{const b=e.getBoundingClientRect();return {t:(e.innerText||e.getAttribute("aria-label")||e.tagName).trim().slice(0,40),w:Math.round(b.width),h:Math.round(b.height)};}).filter(x=>x.h<44||x.w<44);
   return {overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,small};});
  assert.ok(r.overflow<=1,label+"@"+width+": horizontal overflow "+r.overflow+"px");
  assert.deepEqual(r.small,[],label+"@"+width+": controls under 44px");
 }
 await page.setViewportSize({width:1440,height:900});
}

const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--host-resolver-rules=MAP medicuria.hospital 127.0.0.1:13443, MAP oidc-synthetic.test 127.0.0.1:443","--no-sandbox","--ignore-certificate-errors"]});
const blocked=[];
try{
 const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:900}});
 await context.route("**/*",route=>{const q=route.request(),u=new URL(q.url());if(["GET","HEAD","OPTIONS"].includes(q.method())||q.method()==="POST"&&(u.hostname==="oidc-synthetic.test"||u.origin===origin&&(u.pathname.startsWith("/api/operations/auth/")||/\/(read|query|search|queue)\b/.test(u.pathname))))return route.continue();blocked.push(q.method()+" "+u.pathname);return route.abort();});
 const page=await context.newPage();page.setDefaultTimeout(20000);
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 const denied=[];page.on("response",r=>{const u=new URL(r.url());if(u.origin===origin&&[403,404].includes(r.status()))denied.push(r.status()+" "+u.pathname);});

 // Sign in through the demo role button.
 await page.goto(origin+"/login?lang=en");
 const card=await revealAccount(page,page.locator('button[data-demo-role="triage-nurse"]'));await card.click();
 await page.waitForFunction(({origin,persona})=>location.origin===origin&&location.pathname!=="/login"||location.hostname==="oidc-synthetic.test"&&!!document.querySelector('button[data-persona="'+persona+'"]'),{origin,persona:role.persona});
 if(new URL(page.url()).hostname==="oidc-synthetic.test"){const a=await revealAccount(page,page.locator('button[data-persona="'+role.persona+'"]'));await a.click();}
 await page.waitForURL(u=>u.origin===origin&&u.pathname!=="/login"&&u.hostname!=="oidc-synthetic.test",{timeout:30000});
 await settle(page);

 await check("T01 home is triage station",async()=>{
  const p=new URL(page.url()).pathname;assert.equal(p,home,"landed on "+p);
  assert.notEqual(p,roleHomes.M04);assert.notEqual(p,roleHomes.M05);
 });
 await check("T01 quick actions",async()=>{const t=await visibleText(page);for(const re of QUICK_ACTIONS.en)assert.match(t,re,"missing "+re);});
 await check("T03 home text",()=>cleanText(page,"home"));

 await check("T02 auto-refresh",async()=>{
  const stamp=()=>page.evaluate(()=>{const m=document.body.innerText.match(/(Updated|Mis à jour)[^\n]*/i);return m?m[0]:null;});
  const first=await stamp();assert.ok(first,"no Updated timestamp");
  await page.waitForFunction(f=>{const m=document.body.innerText.match(/(Updated|Mis à jour)[^\n]*/i);return m&&m[0]!==f;},first,{timeout:40000});
 });

 await check("T04 EN/FR toggle",async()=>{
  await page.goto(origin+home+"?lang=fr");await settle(page);
  assert.equal(await page.evaluate(()=>document.documentElement.lang.slice(0,2)),"fr");
  const t=await visibleText(page);for(const re of QUICK_ACTIONS.fr)assert.match(t,re,"FR missing "+re);
  await cleanText(page,"home/fr");
  await page.goto(origin+home+"?lang=en");await settle(page);
  assert.equal(await page.evaluate(()=>document.documentElement.lang.slice(0,2)),"en");
 });

 await check("T04 home layout",()=>layout(page,"home"));

 for(const id of triageScreens){
  await check(id+" render",async()=>{
   denied.length=0;const resp=await page.goto(origin+screenPath(id)+"?lang=en");
   assert.ok(resp&&resp.status()===200,id+" status "+resp?.status());await settle(page);
   await cleanText(page,id);
   assert.deepEqual(denied,[],id+" load produced denied responses");
  });
  await check(id+" read actions allowed",async()=>{
   const labels=await page.locator("main button:visible,main [role=button]:visible").evaluateAll(els=>els.map(e=>(e.innerText||e.getAttribute("aria-label")||"").trim()));
   for(const [i,label] of labels.entries()){
    if(!READ_ACTION.test(label))continue;
    denied.length=0;const b=page.locator("main button:visible,main [role=button]:visible").nth(i);
    if(await b.isDisabled().catch(()=>true))continue;
    await b.click();await page.waitForLoadState("networkidle",{timeout:8000}).catch(()=>{});
    assert.deepEqual(denied,[],id+" '"+label+"' got 403/404");
    await page.goto(origin+screenPath(id)+"?lang=en");await settle(page);
   }
  });
  await check(id+" layout",()=>layout(page,id));
 }

 for(const path of forbidden){
  await check("forbidden "+path,async()=>{
   const resp=await page.goto(origin+path+"?lang=en");await settle(page);
   const status=resp?.status()??0,url=new URL(page.url());
   const refused=[401,403,404].includes(status)||url.pathname!==path||await page.locator("[role=alert],[data-access=denied],[data-domain-state=forbidden]").count()>0;
   assert.ok(refused,path+" was served to triage nurse");
   assert.equal(await page.locator("main table tbody tr").count(),0,path+" shows data rows");
  });
 }
 await check("no runtime errors",()=>assert.deepEqual(errors,[]));
 await check("no mutations attempted",()=>assert.deepEqual(blocked,[]));
 await context.close();
}finally{await browser.close();}
console.log(JSON.stringify({suite:"R05 triage officer",origin,failures},null,1));
assert.deepEqual(failures,[],"R05 acceptance failures");
