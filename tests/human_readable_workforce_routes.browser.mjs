// Synthetic demo ONLY. Real sign-ins; no clinical/financial mutation, no screenshot or PHI export.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {DEMO_ROLES} from "../apps/web/lib/demo-login.mjs";
import {screens,roleHomes,screenIdForHref} from "../apps/web/lib/app-shell/workforce-routes.mjs";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const {revealAccount}=require("../deploy/synthetic/e2e/reveal-account.cjs");
const origin=new URL(process.env.MEDICURIA_UI_BASE_URL||"https://medicuria.hospital:13443").origin;
assert.ok(["medicuria.hospital","web-synthetic.test","localhost","127.0.0.1"].includes(new URL(origin).hostname),"synthetic origin only");
const code=/\b(?:M\d{2}(?:-P\d{2})?(?:-S\d{2})?|G-S\d{2}|S\d{2})\b/i;
const internal=path=>path==="/ui/catalog"||path.startsWith("/ui/catalog/")||path==="/workforce/clinical"||path==="/ui/printables"||path.startsWith("/ui/printables/")||path==="/hospital-documents"||path.startsWith("/documents/");
function plain(url){assert.doesNotMatch(decodeURIComponent(url.pathname),code);for(const key of ["area","screen"])assert.equal(url.searchParams.has(key),false,"coded selector "+key);}
async function assertView(page,label){
 const url=new URL(page.url());assert.equal(url.origin,origin);plain(url);
 await page.locator("body").waitFor();
 await page.locator("main,h1,[role=alert]").first().waitFor();
 if(internal(url.pathname))return;
 const view=await page.evaluate(()=>{
  const visible=el=>el.getClientRects().length>0&&getComputedStyle(el).visibility!=="hidden";
  return {title:document.title,body:document.body.innerText,labels:[...document.querySelectorAll("[aria-label],[title]")].filter(visible).flatMap(e=>[e.getAttribute("aria-label"),e.getAttribute("title")]).filter(Boolean),hrefs:[...document.querySelectorAll("a[href]")].map(a=>a.getAttribute("href"))};
 });
 for(const value of [view.title,view.body,...view.labels])assert.doesNotMatch(value,code,label+" contains a visible specification code");
 for(const href of view.hrefs){if(!href||href.startsWith("#"))continue;const link=new URL(href,origin);if(link.origin!==origin||internal(link.pathname))continue;plain(link);}
}
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--host-resolver-rules=MAP medicuria.hospital 127.0.0.1:13443, MAP oidc-synthetic.test 127.0.0.1:443","--no-sandbox"]});
let legacy=0,homes=0,tiles=0;const results=[];
try{
 const request=await browser.newContext({ignoreHTTPSErrors:true});
 try{
  for(const s of screens){
   const response=await request.request.get(origin+"/workforce/clinical/"+s.id+"?lang=fr",{maxRedirects:0});
   assert.ok([307,308].includes(response.status()),s.id+" must redirect");
   const location=new URL(response.headers().location,origin);assert.equal(location.origin,origin);assert.equal(location.pathname,s.route);assert.equal(location.searchParams.get("lang"),"fr");plain(location);legacy++;
  }
  for(const [area,path] of Object.entries(roleHomes)){const r=await request.request.get(origin+"/workforce?area="+area,{maxRedirects:0});assert.ok([307,308].includes(r.status()));assert.equal(new URL(r.headers().location,origin).pathname,path);}
 }finally{await request.close();}
 for(const lang of ["en","fr"])for(const role of DEMO_ROLES){
  const context=await browser.newContext({ignoreHTTPSErrors:true,locale:lang==="fr"?"fr-FR":"en-US",viewport:{width:1440,height:900}});
  const blocked=[],errors=[];
  try{
   await context.route("**/*",route=>{const req=route.request(),u=new URL(req.url());if(["GET","HEAD","OPTIONS"].includes(req.method())||req.method()==="POST"&&(u.hostname==="oidc-synthetic.test"||u.origin===origin&&u.pathname.startsWith("/api/operations/auth/")))return route.continue();blocked.push(req.method());return route.abort();});
   const page=await context.newPage();page.setDefaultTimeout(20000);page.on("pageerror",e=>errors.push(e.name));
   await page.goto(origin+"/login?lang="+lang);
   const card=await revealAccount(page,page.locator('button[data-demo-role="'+role.id+'"]'));
   await card.click();
   await page.waitForFunction(({origin,persona})=>location.origin===origin&&location.pathname!=="/login"||location.hostname==="oidc-synthetic.test"&&!!document.querySelector('button[data-persona="'+persona+'"]'),{origin,persona:role.persona});
   if(new URL(page.url()).hostname==="oidc-synthetic.test"){const account=await revealAccount(page,page.locator('button[data-persona="'+role.persona+'"]'));await account.click();}
   await page.waitForURL(u=>u.origin===origin&&u.pathname===role.home,{timeout:30000});
   await page.locator(role.portal?"main,[role=main]":"main[data-shell-home=workforce]").first().waitFor();
   await page.waitForLoadState("networkidle",{timeout:12000}).catch(()=>{});
   await assertView(page,role.id+"/"+lang);homes++;
   let clicked=0;
   if(["doctor","nurse","receptionist","accountant"].includes(role.id)){
    // Each rendered tile link (including repeated destinations) is clicked, not merely fetched.
    const targets=await page.locator("main a[href]").evaluateAll(els=>els.filter(e=>e.getClientRects().length>0).map(e=>e.getAttribute("href")));
    const destinations=targets.filter(h=>h&&screenIdForHref(h)&&h.startsWith("/workforce/"));
    assert.ok(destinations.length,role.id+" has no task links to verify");
    const occurrences=new Map();
    for(const href of destinations){
     const index=occurrences.get(href)||0;occurrences.set(href,index+1);
     const link=page.locator("main a[href]").filter({visible:true});
     const matching=page.locator("main a[href="+JSON.stringify(href)+"]:visible").nth(index);
     await matching.click();await page.waitForURL(u=>u.origin===origin&&u.pathname===new URL(href,origin).pathname,{timeout:20000});
     await assertView(page,role.id+" task");clicked++;tiles++;
     await page.goto(origin+role.home+"?lang="+lang);await page.locator("main[data-shell-home=workforce]").waitFor();await page.waitForLoadState("networkidle",{timeout:12000}).catch(()=>{});
    }
   }
   assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);results.push({role:role.id,language:lang,clicked});
  }finally{await context.close();}
 }
 console.log(JSON.stringify({legacyRedirects:legacy,legacyHomes:Object.keys(roleHomes).length,roleHomeVisits:homes,tileClicks:tiles,results}));
}finally{await browser.close();}
