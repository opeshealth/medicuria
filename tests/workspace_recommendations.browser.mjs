/* What each person finds on opening the workstation: the pages of their own work in the menu, one "My work" page that never repeats that menu, and
 * only the reads that belong to their work. (The start cards, area chooser and overview panel of the first design were replaced on 7 December,
 * commit 32b074062: one shell, one home per role.) Real shell and homes in Chrome under React StrictMode, synthetic answers, nothing written. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {drawnFixture,shellEntry,web} from "./drawn_browser_fixture.mjs";
const require=createRequire(import.meta.url),catalog=require("../apps/web/lib/app-shell/catalog.json"),modules=catalog.groups.flatMap(group=>group.modules),pages=id=>modules.find(module=>module.id===id).screens.map(screen=>screen.route);
const HELP="/workforce/workspace/help-and-support";
const scenarios=[
 {name:"pharmacy",statuses:{M24:"role",M05:"check",M11:"check",M12:"check",M13:"available",M02:"check",M01:"check",M28:"check"},reads:["/api/pharmacy/proxy/queue"]},
 {name:"nurse",statuses:{M05:"check",M10:"available",M09:"available",M13:"role"},reads:["/api/dose-administration/proxy/worklist","/api/nursing/proxy/my-tasks"]},
 {name:"laboratory",statuses:{M11:"available",M12:"check",M13:"check",M05:"check"},reads:["/api/lab/proxy/critical/open","/api/lab/proxy/worklist"]},
 {name:"admin",shell:"platform",statuses:{M39:"check",M40:"available",M34:"check",M13:"available"},tasks:["M39","M40","M34"].map(id=>pages(id)[0]),reads:[]},
 // Nothing confirmed yet: one line for each kind of work, opened to find out.
 {name:"check-only",statuses:{M05:"check",M13:"check",M01:"check",M28:"check"},menu:["M01","M05","M13","M28"].map(id=>pages(id)[0]),reads:["/api/registry/proxy/provisional-worklist"]},
 {name:"analytics",statuses:{M28:"available",M01:"check"},reads:[]},
 {name:"platform-workforce",statuses:{M39:"available",M01:"check",M28:"check",M05:"check"},actions:["/platform"],reads:[]}
];
const entry=shellEntry({imports:`import {ModuleHome} from ${JSON.stringify(web("components/app-shell/ModuleHome.tsx"))};`,
 body:'{at==="/workforce"||at==="/platform"?<ModuleHome scope={scenario.shell??"workforce"} state={state}/>:<h1>Existing task</h1>}'});
// Every list is there and empty; the laboratory has one critical result, so its home has something urgent to show.
const api=async({method,path})=>method!=="GET"?[503,{error:"fixture_closed"}]
 :path==="/api/hr/proxy/gate/access"?[200,{self:true,attendant:false,workday:false}]
 :path==="/api/lab/proxy/critical/open"?[200,{notifications:[{id:"SYNTHETIC"}]}]
 :path==="/api/scheduling/proxy/facility/settings"||path.endsWith("/facility-profile/display")?undefined
 :path.startsWith("/api/programmes/")?[403,{error:"forbidden"}]
 :[200,{items:[],specimens:[],tasks:[],handovers:[],wards:[],notifications:[]}];
let fixture,groups=0;
try{
 fixture=await drawnFixture({name:"workspace-recommendations",entry,api});const {page,errors,calls}=fixture;
 const hrefs=locator=>locator.evaluateAll(nodes=>nodes.map(node=>new URL(node.getAttribute("href"),location.origin).pathname));
 const open=(scenario,language,route)=>page.evaluate(value=>window.__scenario(value),{language,route,shell:scenario.shell,state:{statuses:scenario.statuses}});
 for(const width of [320,1440])for(const language of ["en","fr"]){
  await page.setViewportSize({width,height:1000});
  for(const scenario of scenarios){
   const scope=scenario.shell??"workforce",before=calls.length;
   await open(scenario,language,"/"+scope);
   const home=page.locator(`[data-shell-home="${scope}"][lang="${language}"]`),menu=page.locator("#app-sidebar nav a");await home.waitFor();
   // The menu: every page of the work that is open to the person, and no page of work that is not.
   const listed=await hrefs(menu),available=Object.entries(scenario.statuses).filter(([,status])=>status==="available").map(([id])=>id);
   assert.equal(listed[0],"/workforce");assert.ok(listed.includes(HELP));
   if(scenario.menu)assert.deepEqual(listed.filter(href=>href!=="/workforce"&&href!==HELP),scenario.menu);
   for(const id of available)for(const route of pages(id))assert.ok(listed.includes(route),`${scenario.name}: ${route} is in the menu`);
   if(available.length)for(const id of Object.keys(scenario.statuses).filter(id=>!available.includes(id)))for(const route of pages(id))assert.ok(!listed.includes(route),`${scenario.name}: ${route} is not in the menu`);
   assert.equal(new Set(await menu.evaluateAll(nodes=>nodes.map(node=>node.getAttribute("href")))).size,listed.length,"no page is listed twice");groups++;
   // One page title, and page actions that the menu does not already offer.
   assert.deepEqual(await page.locator("#app-content h1").allInnerTexts(),[scope==="platform"?(language==="fr"?"Administration de la plateforme":"Platform operations"):language==="fr"?"Mon travail":"My work"]);
   const actions=await hrefs(home.locator("[data-home-actions] a"));assert.deepEqual(actions,scenario.actions??[]);
   if(scenario.actions)assert.equal(await page.getByRole("link",{name:language==="fr"?"Ouvrir l’espace plateforme":"Open platform workspace",exact:true}).getAttribute("href"),"/platform");
   assert.deepEqual(await hrefs(home.locator('section[aria-labelledby="workspace-tasks"] a')),scenario.tasks??[]);groups++;
   // The reads of the person's own work and nobody else's.
   await page.waitForFunction(()=>!document.querySelector("[data-home-skeleton]"));
   const read=calls.slice(before).filter(call=>call.method==="GET").map(call=>call.path);
   for(const path of scenario.reads)assert.ok(read.includes(path),`${scenario.name} reads ${path}`);
   for(const path of ["/api/registry/proxy/page","/api/analytics/proxy/dashboard","/api/audit/proxy/exports"])assert.ok(!read.includes(path),`${scenario.name} does not read ${path}`);
   // The frame reads the person's own profile and department ("me"); no other staff record.
   assert.deepEqual(read.filter(path=>path.startsWith("/api/hr/")&&!path.startsWith("/api/hr/proxy/me/")),[],"no staff records without that work");
   if(scenario.name==="laboratory"){
    // What cannot wait comes first, before the ordinary lists.
    const urgent=home.locator('[data-role-alerts] [data-dashboard-card="lab-critical"][data-alert]');await urgent.waitFor();
    assert.equal(await home.locator("[data-role-alerts]").evaluate(alerts=>!!(alerts.compareDocumentPosition(document.querySelector("[data-role-dashboard]"))&Node.DOCUMENT_POSITION_FOLLOWING)),true);
   }
   if(scope==="workforce"){
    const again=calls.length;await home.locator("[data-home-refresh]").click();
    if(scenario.reads.length){const until=Date.now()+8000;while(!calls.slice(again).some(call=>call.path===scenario.reads[0])){assert.ok(Date.now()<until,"Refresh reads the lists again");await page.waitForTimeout(20);}}
    assert.ok(await home.locator("[data-home-refresh]").evaluate(e=>e.offsetHeight)>=(width<768?48:44));
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,scenario.name+" fits "+width);groups++;
   if(scenario.name==="pharmacy"){
    // Work times open to the person: the attendance block joins the same page.
    const from=calls.length;await open({...scenario,statuses:{...scenario.statuses,M24:"available"}},language,"/workforce");
    await page.getByRole("region",{name:language==="fr"?"Présence du personnel":"Staff attendance"}).waitFor();
    const until=Date.now()+8000;while(!calls.slice(from).some(call=>call.path==="/api/hr/proxy/gate/access")){assert.ok(Date.now()<until,"attendance access is read");await page.waitForTimeout(20);}
    assert.equal(await page.locator("#app-content h1").count(),1);groups++;
   }
   // On a page of the work the menu marks that page, and only that one.
   const task=available.length?pages(available[0])[1]:pages("M13")[0];
   await open(scenario,language,task);await page.getByRole("heading",{name:"Existing task"}).waitFor();
   const phone=width<=900,toggle=page.locator('[data-shell-mbar] button[aria-controls="app-sidebar"]');
   if(phone)await toggle.click();
   const current=page.locator('#app-sidebar a[aria-current="page"]');assert.deepEqual(await hrefs(current),[task]);assert.equal(await current.isVisible(),true);
   if(phone){await toggle.click();await page.waitForFunction(()=>document.querySelector('[data-shell-mbar] button[aria-controls="app-sidebar"]').getAttribute("aria-expanded")==="false");}
   groups++;
  }
 }
 assert.equal(calls.filter(call=>call.method!=="GET"&&call.body?.action!=="renew").length,0,"the home only reads");assert.deepEqual(errors,[]);
 console.log(JSON.stringify({scope:"actual_React_StrictMode_menu_and_home",scenarios:scenarios.length*4,assertionGroups:groups,syntheticCommands:0,liveHospitalIntegration:false}));
}finally{await fixture?.close();}
