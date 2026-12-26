/**
 * Opens the clinical screens in a real browser without a session: each has one address and shows no patient data.
 * Needs a running web app (MEDICURIA_UI_BASE_URL) and Chromium.
 */
import { screenEvidenceName } from "./helpers/screen-evidence-name.cjs";
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import assert from "node:assert/strict";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {resolve} from "node:path";
import {chromium} from "playwright";
const base=process.env.MEDICURIA_UI_BASE_URL||"http://127.0.0.1:3000";
const folder=process.env.MEDICURIA_REAL_UI_EVIDENCE||"/tmp/medicuria-real-screen-evidence";
mkdirSync(folder,{recursive:true});
const screens=["G-S03","G-S06","G-S10","G-S11","G-S12","M01-S01","M01-S03","M03-S01","M03-S03","M03-S04","M03-S05","M04-S02","M05-S01","M05-S04","M05-S05","M06-S02","M06-S03","M06-S04","M06-S05"];
// Registry completeness belongs to the canonical register, not a user-facing table.
const canonical=JSON.parse(readFileSync(new URL("../registers/canonical-screens.json",import.meta.url),"utf8")).screen_register;
const registered=JSON.parse(readFileSync(new URL("../registers/screen-routes.json",import.meta.url),"utf8")).screens;
// 261 original screens plus later registrations; both registers must stay in step.
assert.ok(canonical.length>=261);
assert.equal(registered.length,canonical.length);
assert.equal(new Set(canonical.map(screen=>screen.id)).size,canonical.length);
assert.equal(new Set(registered.map(screen=>screen.route)).size,canonical.length);
for(const screen of canonical){
 const matches=registered.filter(route=>route.screen_id===screen.id);
 assert.equal(matches.length,1,"one canonical route per screen");
 assert.equal(matches[0].route,screenPath(screen.id));
}
const errors=[],samples=[],views=[],scopeRefusals=[];
// Where each screen's own component marks itself; most carry data-real-screen-id.
const readyAttr={"M01-S01":"data-m01-panel","M01-S03":"data-m01-panel","M03-S03":"data-m03-assessment","M03-S05":"data-m03-command-screen"};
const readySelector=screen=>`[${readyAttr[screen]??"data-real-screen-id"}="${screen}"]`;
// A missing element fails one case in seconds instead of stalling the whole job.
const STEP_TIMEOUT=15000;
let apiChecks=0,verifiedRedirects=0;
const browser=await chromium.launch({headless:true,args:["--no-sandbox"],...(process.env.MEDICURIA_CHROMIUM_EXECUTABLE?{executablePath:process.env.MEDICURIA_CHROMIUM_EXECUTABLE}:{})});
const patient="44444444-4444-4444-8444-444444444444",caseId="55555555-5555-4555-8555-555555555555";
try{
 const api=[
  ["/api/clinical/facility",401],
  ["/api/clinical/patients/"+patient,401],
  ["/api/clinical/triage/"+patient+"/"+caseId,401],
  ["/api/clinical/health",503],
  ["/api/clinical/patients/bad-patient-id",400],
  ["/api/clinical/triage/"+patient+"/"+caseId+"/history",401],
  ["/api/clinical/triage/bad-patient-id/"+caseId,400],
  ["/api/clinical/longitudinal/"+patient+"/"+caseId+"/summary",401],
  ["/api/clinical/longitudinal/"+patient+"/"+caseId+"/observations?code=8310-5",401],
  ["/api/clinical/longitudinal/bad-patient/"+caseId+"/summary",400],
  ["/api/clinical/longitudinal/"+patient+"/"+caseId+"/observations/66666666-6666-4666-8666-666666666666/lineage",401]
 ];
 for(const [path,status] of api){
  const r=await fetch(base+path,{headers:{Accept:"application/json"}});
  if(r.status!==status)errors.push({path,issue:"unexpected status",expected:status,actual:r.status});
  if(r.headers.get("cache-control")!=="no-store, private")errors.push({path,issue:"missing private no-store"});
  if(!r.headers.get("content-type")?.includes("application/json"))errors.push({path,issue:"missing JSON"});
  apiChecks++;
  const body=await r.json();
  if(!body.code||JSON.stringify(body).includes("Bearer"))errors.push({path,issue:"unsafe response"});
 }
 const triageNoSession=await fetch(base+"/api/clinical/triage/views/"+patient,{method:"POST",headers:{"Origin":base,"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({view:"FACILITY_QUEUE",caseIds:[caseId]})});
 apiChecks++;
 if(triageNoSession.status!==401)errors.push({path:"triage/worklist",issue:"missing staff session was not denied",actual:triageNoSession.status});
 if(triageNoSession.headers.get("cache-control")!=="no-store, private")errors.push({path:"triage/worklist",issue:"missing response privacy"});
 for(const width of [320,768,1440]){
  for(const screen of screens){
   const page=await browser.newPage({viewport:{width,height:900}});
   page.setDefaultTimeout(STEP_TIMEOUT);
   const js=[];page.on("pageerror",e=>js.push(String(e)));
   // Picker sources. The reads under test still reach the real BFF and are refused without a session.
   const mock=(glob,body)=>page.route(glob,r=>r.fulfill({status:200,contentType:"application/json",body:JSON.stringify(body)}));
   await mock("**/api/registry/proxy/page*",{items:[{patientId:patient,identityStatus:"PROVISIONAL",revision:1}],nextAfter:null});
   await mock("**/api/beds/proxy/encounter-worklist-patient/*",{items:[{patientId:patient,encounterId:caseId,stage:"ACTIVE",revision:1,startedAt:null,updatedAt:"2026-11-09T10:00:00Z"}],nextAfter:null});
   await mock("**/note-index",{
    resource:"note-index",patientId:patient,encounterId:caseId,
    data:{notes:[{id:"66666666-6666-4666-8666-666666666666",status:"SIGNED",title:"Synthetic note",confidential:false,parent:null}],nextId:null}
   });
   if(screen==="M03-S03"||screen==="M03-S04")await mock("**/api/clinical/triage/facility-queue*",{items:[{patientId:patient,caseId,stage:"WAITING",revision:1,station:null,assignee:null,arrivedAt:"2026-11-09T10:00:00Z",paused:false,safetyHold:false,manualEscalation:false,emergency:false,firstLook:null,paymentState:null,paymentCheckedAt:null}],truncated:false});
   try{
    process.stderr.write(`real-screen ${screen} @${width}\n`);
    // Triage opens on the short card (tests/m03_sign_and_send_harness.mjs); the full assessment screen is the one checked here.
    const response=await page.goto(base+screenPath(screen)+(screen==="M03-S03"?"?details=1":""),{waitUntil:"domcontentloaded"});
    assert.equal(response?.status(),200);
    // Signed out, the page stays on its own address (no refusal redirect) and the screen's own component renders.
    assert.equal(new URL(page.url()).pathname,screenPath(screen));
    await page.locator(readySelector(screen)).first().waitFor();
    const bounds=await page.evaluate(()=>{
     const doc=document.documentElement;
     // A closed menu (<details>) keeps its size in Chrome but is not shown: checkVisibility leaves its buttons out.
     const buttons=[...document.querySelectorAll("button")].filter(b=>{if(!b.checkVisibility())return false;const r=b.getBoundingClientRect(),s=getComputedStyle(b);return r.width>0&&r.height>0&&s.display!=="none"&&s.visibility!=="hidden"});
     const glow=buttons.filter(b=>{const s=getComputedStyle(b);return s.boxShadow!=="none"||s.textShadow!=="none"||s.filter.includes("drop-shadow")}).length;
     let overlap=0;const overlapping=[];
     for(let i=0;i<buttons.length;i++)for(let j=i+1;j<buttons.length;j++){
      const a=buttons[i].getBoundingClientRect(),b=buttons[j].getBoundingClientRect();
      if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>3&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>3){overlap++;overlapping.push([buttons[i],buttons[j]].map(x=>(x.textContent||x.getAttribute("aria-label")||"").trim().slice(0,40)));}
     }
     return {overflow:doc.scrollWidth>innerWidth+2,glow,overlap,overlapping:overlapping.slice(0,3)};
    });
    if(bounds.overflow||bounds.glow||bounds.overlap||js.length)errors.push({screen,width,bounds,js});
    if(width!==768){
     await page.screenshot({path:resolve(folder,screenEvidenceName(screen+"-"+width)+".png"),fullPage:true});samples.push(screenEvidenceName(screen+"-"+width));
    }
    if(screen==="G-S03"){
     // Real BFF: no staff session, the facility read is refused and the screen says so.
     await page.locator('[data-clinical-read-status="unauthenticated"]').waitFor();
     const again=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/clinical/facility");
     await page.getByRole("button",{name:"Check again"}).click();
     const refused=await again;
     assert.equal(refused.status(),401);
     assert.equal(refused.headers()["cache-control"],"no-store, private");
     await page.locator('[data-clinical-read-status="unauthenticated"]').waitFor();
     scopeRefusals.push({screen,width,status:401,privateNoStore:true});
    }
    if(screen==="G-S10")await page.locator('[data-clinical-read-status="unavailable"]').waitFor();
    if(screen==="M03-S01"){
     // The queue reads the real BFF on open; without a session it shows the sign-in state and no rows.
     await page.locator('[data-triage-queue-status="login"]').waitFor();
     assert.equal(await page.locator('[data-real-screen-id="M03-S01"] tbody tr').count(),0);
    }
    if(screen==="M03-S04")await page.locator('[data-audit-status="idle"]').waitFor();
    if(["M06-S02","M06-S03","M06-S04","M06-S05"].includes(screen)){
     await page.locator('[data-clinical-status]').first().waitFor({state:"attached"});
     const commands=["Verify observation","Reject observation","Request recheck","Submit correction","Verify correction","Invalidate observation"];
     for(const name of commands)if(await page.getByRole("button",{name,exact:true}).count()!==0)errors.push({screen,width,issue:"protected command visible without an authorized record: "+name});
    }
    if(screen==="G-S11"){
     await page.getByLabel("Search help topics").fill("triage");
     if(await page.locator(".syn-live-topics > li").count()!==1)errors.push({screen,width,issue:"help search mismatch"});
     await page.getByLabel("Search help topics").fill("");
    }
    if(screen==="G-S12"){
     if(await page.getByRole("heading",{name:"Not found or retired feature"}).count()!==1)errors.push({screen,width,issue:"safe not-found title missing"});
    }
    if(screen==="G-S06"){
     const prefs=page.locator('[data-real-screen-id="G-S06"]');
     await prefs.getByLabel("Language",{exact:true}).selectOption("fr");
     await prefs.getByLabel("Contraste",{exact:true}).selectOption("high");
     await prefs.getByRole("button",{name:"Enregistrer les préférences"}).click();
     const stored=await page.evaluate(()=>window.localStorage.getItem("medicuria.ui.preferences.v1"));
     if(!stored||!stored.includes('"contrast":"high"')||stored.includes("Bearer")||stored.length>512)errors.push({screen,width,issue:"unsafe preferences storage"});
     await page.reload();
     // The saved choices are read after hydration, so the page is given time to show them before it is judged.
     await page.waitForFunction(()=>document.documentElement.getAttribute("data-medicuria-contrast")==="high",null,{timeout:STEP_TIMEOUT}).catch(()=>{});
     if(await page.locator('[data-real-screen-id="G-S06"]').getByLabel("Contraste",{exact:true}).inputValue()!=="high")errors.push({screen,width,issue:"preferences failed persistence"});
     if(await page.locator("html").getAttribute("data-medicuria-contrast")!=="high")errors.push({screen,width,issue:"contrast not applied"});
    }
    views.push({screen,width,...bounds});
   }catch(e){errors.push({screen,width,issue:String(e).slice(0,450)});}
   finally{await page.close();}
  }
 }
 const page=await browser.newPage();
 page.setDefaultTimeout(STEP_TIMEOUT);
 await page.goto(base+"/workforce/clinical");
 // The canonical entry opens the working app; it must not restore the old screen-ID directory.
 await page.locator('main [data-shell-home="workforce"], [data-shell-home="workforce"]').first().waitFor();
 assert.equal(new URL(page.url()).pathname,"/workforce");
 verifiedRedirects++;
 // No identity provider in this job: the home says sign-in must be configured and lists no work.
 await page.getByRole("heading",{name:"Hospital sign-in needs to be configured",exact:true}).waitFor();
 assert.equal(await page.locator('[data-route-directory]').count(),0);
 assert.equal(await page.locator('main tbody tr').count(),0);
 await page.goto(base+"/login");
 assert.equal(new URL(page.url()).pathname,"/login");
 await page.getByRole("heading",{name:"Sign in",exact:true}).waitFor();
 await page.getByText("The sign-in service is unavailable. Check again to continue.",{exact:true}).waitFor();
 // M31-S01/S03 and M23 are served by the operations workbench; with no BFF configured they must fail closed.
 for(const [id,title] of [["M31-S01","Template catalogue"],["M31-S03","Template preview and approval"],["M23-S02","Asset detail and commissioning"],["M23-S04","Maintenance execution"],["M23-S05","Asset return to service or retirement"]]){
  process.stderr.write(`real-screen ${id} fail-closed\n`);
  await page.goto(base+screenPath(id));
  if(new URL(page.url()).pathname!==screenPath(id))errors.push({screen:id,issue:"route unexpectedly redirected"});
  if(await page.getByRole("heading",{name:title}).count()<1)errors.push({screen:id,issue:"workbench heading missing"});
  // The fail-closed state (sign-in required or refusal) appears after hydration and the first session probe.
  await page.locator('[data-kind="login"],[data-kind="unavailable"],[data-kind="denied"],[role="alert"]').first().waitFor({timeout:STEP_TIMEOUT}).catch(()=>errors.push({screen:id,issue:"workbench did not fail closed"}));
  // no dedicated M23 panel or lifecycle transition control may render without an authenticated, configured session
  if(await page.getByRole("button",{name:/Commission asset|Activate asset|Submit maintenance record|Return to service|Retire asset|Verify work/}).count()>0)errors.push({screen:id,issue:"transition control visible while unconfigured"});
 }
 await page.close();
}finally{await browser.close();}
const results={canonicalRegisteredRoutes:registered.length,workspaceHomeNavigationVerified:true,screens:screens.length,viewportCases:views.length,expectedViewportCases:screens.length*3,apiChecks,scopeRefusals,redirects:verifiedRedirects,images:samples.length,errors,clinicalCertification:"DENIED",limits:["No deployed OIDC session issuer","No configured real clinical cell in tests","Clinical field dictionaries and clinical mutation APIs unfinished"]};
writeFileSync(resolve(folder,"real-screen-browser.json"),JSON.stringify(results,null,2)+"\n");
console.log(JSON.stringify({screens:results.screens,viewports:results.viewportCases,apiChecks:results.apiChecks,redirects:results.redirects,errors:errors.length,samples:results.images},null,2));
assert.deepEqual(errors,[]); // first: names the screen, the width and the issue in the log
assert.equal(results.viewportCases,results.expectedViewportCases);
