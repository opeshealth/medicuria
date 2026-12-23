/* Moving around with today's shell: one menu on every page (the breadcrumb and the area chooser were removed on 7 December, commit 32b074062).
 * The menu marks the open page, a press that does not leave the page changes nothing, the focus goes to the new page once it is open, and the phone
 * menu closes behind the person. Real shell and home in Chrome under React StrictMode, synthetic answers. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {drawnFixture,shellEntry,web} from "./drawn_browser_fixture.mjs";
const require=createRequire(import.meta.url),catalog=require("../apps/web/lib/app-shell/catalog.json"),screen=id=>catalog.groups.flatMap(group=>group.modules).flatMap(module=>module.screens).find(s=>s.id===id);
const SEARCH="/workforce/patients/patient-search";
const cases=[
 {role:"doctor",id:"M04-S02",statuses:{M04:"check",M05:"check",M06:"check",M01:"check"}},
 {role:"nurse",id:"M09-S02",statuses:{M09:"available",M10:"check",M05:"check",M01:"check"}},
 {role:"pharmacist",id:"M13-S02",statuses:{M13:"available",M11:"role",M05:"check",M01:"check"}},
 {role:"laboratory",id:"M11-S03",statuses:{M11:"available",M13:"role",M05:"check",M01:"check"}},
 {role:"accountant",id:"M19-S03",statuses:{M19:"available",M20:"check",M05:"check",M01:"check"}},
 {role:"platform-admin",id:"M38-S02",statuses:{M38:"available",M39:"available",M40:"check"}}
];
const entry=shellEntry({imports:`import {ModuleHome} from ${JSON.stringify(web("components/app-shell/ModuleHome.tsx"))};`,
 body:'<label>Unsent draft<input id="draft" defaultValue="SYNTHETIC UNSENT"/></label>{scenario.home&&at==="/workforce"?<ModuleHome scope="workforce" state={state}/>:<h1>Existing task</h1>}'});
let fixture,groups=0;
try{
 fixture=await drawnFixture({name:"navigation-usability",entry,api:async({method})=>method==="GET"?[200,{items:[]}]:[503,{error:"fixture_closed"}]});const {page,errors,calls}=fixture;
 const at=()=>page.evaluate(()=>location.pathname+location.search+location.hash),intents=()=>page.evaluate(()=>window.__intents.length);
 const frames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const onContent=()=>page.waitForFunction(()=>document.activeElement?.id==="app-content"),focused=locator=>locator.evaluate(e=>e===document.activeElement);
 for(const width of [320,1440])for(const language of ["en","fr"])for(const item of cases){
  await page.setViewportSize({width,height:1000});
  const phone=width<=900,route=screen(item.id).route,open=(value={})=>page.evaluate(value=>window.__scenario(value),{language,route,state:{statuses:item.statuses},...value});
  await open();await page.locator(`div[lang="${language}"]:has(>[data-shell-header])`).waitFor();
  const draft=page.locator("#draft"),kept=async()=>{assert.equal(await at(),route);assert.equal(await draft.inputValue(),"SYNTHETIC UNSENT");assert.equal(await focused(draft),true);};
  const menu=page.locator("#app-sidebar nav a"),toggle=page.locator('[data-shell-mbar] button[aria-controls="app-sidebar"]'),expanded=value=>page.waitForFunction(value=>document.querySelector('[data-shell-mbar] button[aria-controls="app-sidebar"]').getAttribute("aria-expanded")===value,value);
  // The open page is marked once in the menu, by name and address.
  const current=page.locator('#app-sidebar a[aria-current="page"]');
  assert.equal(await current.count(),1);assert.equal(await current.getAttribute("href"),route,item.role+": the menu marks the open page");assert.ok((await current.textContent()).includes(screen(item.id)[language]));groups++;
  // Sizes: the lines of the phone menu 48px, the bar at the foot at least 48px; nothing wider than the screen.
  if(phone){
   assert.equal(await page.locator("[data-shell-mbar] a,[data-shell-mbar] button").evaluateAll(all=>all.filter(e=>e.offsetHeight<48||e.offsetWidth<48).length),0);
   await toggle.press("Enter");await expanded("true");assert.equal(await focused(menu.first()),true);
   assert.deepEqual(await menu.evaluateAll(all=>all.filter(e=>e.offsetHeight<48).map(e=>e.textContent)),[]);
   // The page that is already open: the menu closes, and the focus goes to that page instead of staying in the closed menu.
   await current.press("Enter");await expanded("false");await onContent();assert.equal(await at(),route);assert.equal(await draft.inputValue(),"SYNTHETIC UNSENT");
  }else{
   await current.focus();await current.press("Enter");await frames();assert.equal(await focused(current),true,"the open page never takes the focus from the menu");
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);groups++;
  await open();
  // Refused, modified and new-tab presses on the way home: same page, same focus, same text, nothing announced.
  const home=page.locator("header").getByRole("link",{name:"Medicuria",exact:true});assert.equal(await home.getAttribute("href"),"/workforce");
  await draft.focus();const count=await intents();
  await page.evaluate(()=>window.__veto=true);await home.dispatchEvent("click",{button:0});await page.evaluate(()=>window.__veto=false);await kept();
  for(const modifier of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},{button:1}])await home.dispatchEvent("click",{button:0,...modifier});
  await home.evaluate(element=>element.target="_blank");await home.dispatchEvent("click",{button:0});await home.evaluate(element=>element.removeAttribute("target"));
  await kept();assert.equal(await intents(),count);groups++;
  // Another part of the same page keeps the focus where it is.
  await page.evaluate(to=>{window.dispatchEvent(new CustomEvent("medicuria:navigation-intent",{detail:to}));window.__commit(to);},route+"#context");await frames();assert.equal(await focused(draft),true);groups++;
  // A press that came to nothing never moves the focus later.
  for(const cancellation of ["back","mismatch","external","unregistered"]){
   await open();await page.evaluate(()=>window.__hold=true);await home.focus();await home.press("Enter");
   await page.evaluate(([kind,search])=>{
    if(kind==="back")window.dispatchEvent(new PopStateEvent("popstate"));
    if(kind==="mismatch")window.__commit(search);
    if(kind==="external"||kind==="unregistered")window.dispatchEvent(new CustomEvent("medicuria:navigation-intent",{detail:kind==="external"?"https://elsewhere.invalid/workforce":"/workforce/unregistered-record"}));
   },[cancellation,SEARCH]);
   await frames();await page.evaluate(()=>{window.__hold=false;window.__commit(window.__queued);});await frames();
   assert.equal(await page.evaluate(()=>document.activeElement?.id==="app-content"),false,cancellation+" clears the waiting focus");groups++;
  }
  // With the keyboard: the focus stays on the link until the new page is there, then goes to its content.
  await open();await page.evaluate(()=>window.__hold=true);await home.focus();await home.press("Enter");await frames();
  assert.equal(await at(),route);assert.equal(await focused(home),true);
  await page.evaluate(()=>{window.__hold=false;window.__commit(window.__queued);});await onContent();assert.equal(await at(),"/workforce");groups++;
  // A line of the menu does the same, and the phone menu closes behind it.
  await open();if(phone){await toggle.press("Enter");await expanded("true");}
  const other=page.locator('#app-sidebar nav [data-menu-section] a:not([aria-current])').first(),target=await other.getAttribute("href");await other.focus();await other.press("Enter");
  await onContent();assert.equal(await at(),target);if(phone){await expanded("false");assert.equal(await menu.first().isVisible(),false);}groups++;
  // A page outside the screen catalogue (My profile, in the account menu) takes the focus too.
  await open();await page.locator("[data-shell-profile]>summary").press("Enter");
  const profile=page.locator('a[href="/workforce/my-profile"]:visible').first();await profile.focus();await profile.press("Enter");await page.waitForFunction(()=>location.pathname==="/workforce/my-profile");await onContent();groups++;
  if(item.role==="nurse"){
   // Work that is closed to the person leaves the menu and the home at once.
   const worklist="/workforce/nursing/ward-nursing-worklist";
   await open({route:"/workforce",home:true,state:{statuses:{M09:"available",M10:"available"}}});await page.locator(`[data-shell-home][lang="${language}"]`).waitFor();
   assert.equal(await page.locator(`#app-sidebar a[href="${worklist}"]`).count(),1);
   await open({route:"/workforce",home:true,state:{statuses:{M09:"available",M10:"off"}}});await page.locator(`[data-shell-home][lang="${language}"]`).waitFor();
   assert.equal(await page.locator(`a[href="${worklist}"]`).count(),0);groups++;
  }
  if(item.role==="platform-admin"){
   await open({route:"/workforce",home:true});
   const platform=page.locator('[data-shell-home] a[href="/platform"]');await platform.waitFor();assert.ok(await platform.evaluate(e=>e.offsetHeight)>=(phone?48:44));
   await platform.focus();await platform.press("Enter");await page.waitForFunction(()=>location.pathname==="/platform");await onContent();groups++;
  }
 }
 assert.equal(calls.filter(call=>call.method!=="GET"&&call.body?.action!=="renew").length,0);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({roleWidthLanguageScenarios:cases.length*4,assertionGroups:groups,reactMode:"development StrictMode",clinicalWrites:0,liveHospitalIntegration:false}));
}finally{await fixture?.close();}
