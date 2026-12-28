/* The way back from the hospital-services screens (stores, mortuary, hospital settings, documents). The link "Back to your workspace" at the foot of
 * each screen was removed on purpose on 7 December (commit 32b074062, "One shell, one home per role"): the menu is the same on every page, so its
 * first line, "My work", is the way back, and on a phone the bar at the foot of the screen has it. Real shell, home and screens in Chrome,
 * synthetic same-origin answers; nothing is written. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {drawnFixture,shellEntry,web} from "./drawn_browser_fixture.mjs";
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
const require=createRequire(import.meta.url),mortuary=require("../apps/web/lib/mortuary-screen-catalog.json"),ops=require("../apps/web/lib/operations-screen-catalog.json");
const ids=["M22-S01",...Array.from({length:5},(_,i)=>"M27-S0"+(i+1)),"M29-S01","M29-S04","M31-S02","M31-S03"];
const REGISTER=screenPath("M27-S01"),DRAFT="SYNTHETIC UNSENT TITLE";
const catalogued=id=>(id.startsWith("M27")?mortuary.screens:ops.modules.find(m=>m.id===id.slice(0,3)).screens).find(s=>s.id===id);
const api=async({method,path})=>{
 if(method!=="GET")return [503,{error:"fixture_closed"}];
 if(path.endsWith("/cases/reports/summary"))return [200,{generatedAt:"2026-11-29T00:00:00Z",totalCases:0,byState:{},occupiedBays:0,awaitingReleaseAuthorization:0,activeLegalHolds:0,oldestUnreleasedReceivedAt:null}];
 if(path==="/api/operations/proxy/catalog")return [200,[{id:"M22",steps:[]}]];
 return path.startsWith("/api/operations/proxy/")?[200,[]]:undefined;
};
const from=(name,file)=>`import {${name}} from ${JSON.stringify(web(file))};`;
const entry=shellEntry({
 // As in the running application, a typed title is kept for the session, for the signed-in person only. React's development double mount would drop it, so this script mounts once.
 strict:false,
 imports:[from("ModuleHome","components/app-shell/ModuleHome.tsx"),from("OperationsWorkbench","components/OperationsWorkbench.tsx"),from("MortuaryWorkbench","components/MortuaryWorkbench.tsx"),
  from("M29ScreenFrame","components/facility-configuration/M29ScreenFrame.tsx"),from("TemplateFrame","components/forms-and-documents/TemplateFrame.tsx"),from("STRINGS as M31","lib/forms-and-documents/template-designer.ts"),
  from("useShellLanguage","lib/app-shell/lang-sync.ts"),
  `const SCREENS=${JSON.stringify(Object.fromEntries(ids.map(id=>[screenPath(id),{...catalogued(id),id}])))};
function Screen({screen}){
 const [lang,setLang]=useShellLanguage(),module=screen.id.slice(0,3),common={screenId:screen.id,name:screen.name,nameFr:screen.nameFr};
 if(module==="M22")return <OperationsWorkbench {...common} moduleId={module} action={screen.primaryAction} inputGroups={screen.dataInputGroups}/>;
 if(module==="M27")return <MortuaryWorkbench {...common} primaryAction={screen.primaryAction}/>;
 const kept=<button id="retained-action" onClick={()=>window.retainedActions=(window.retainedActions||0)+1}>{lang==="fr"?"Action conservée":"Retained action"}</button>,refresh=()=>window.refreshes=(window.refreshes||0)+1;
 return module==="M29"?<M29ScreenFrame screenId={screen.id} title={lang==="fr"?screen.nameFr:screen.name} locale={lang} setLocale={setLang} state="authorized" onRefresh={refresh}>{kept}</M29ScreenFrame>
  :<TemplateFrame {...common} locale={lang} setLocale={setLang} t={M31[lang]} state="authorized" notice="" onRefresh={refresh}>{kept}</TemplateFrame>;
}`].join("\n"),
 body:'{at==="/workforce"?<ModuleHome scope="workforce" state={state}/>:SCREENS[at]?<Screen key={at} screen={SCREENS[at]}/>:<h1>Existing destination</h1>}'
});
let fixture,groups=0;
try{
 fixture=await drawnFixture({name:"workspace-return",entry,api});const {page,errors}=fixture;
 const path=()=>page.evaluate(()=>location.pathname),onContent=()=>page.waitForFunction(()=>document.activeElement?.id==="app-content");
 // The mortuary addresses open the drawn register; the working screens with their own frame stand behind ?classic=1.
 const address=id=>screenPath(id)+(id.startsWith("M27")?"?classic=1":"");
 for(const width of [320,1440])for(const language of ["en","fr"]){
  await page.setViewportSize({width,height:1000});
  const home=()=>page.locator(width<=900?"[data-shell-mbar] a":"#app-sidebar nav a").first();
  for(const id of ids){
   const route=screenPath(id);
   await page.evaluate(value=>window.__scenario(value),{route:address(id),language,state:{staffId:"SYNTHETIC-STAFF-A",statuses:{M22:"available",M27:"available",M29:"available",M31:"available"}}});
   const scope=page.locator(`[data-screen-id="${id}"][lang="${language}"]`);await scope.locator("h1").waitFor();
   assert.doesNotMatch(await scope.locator(":scope > :first-child").innerText(),/\bM\d{2}(?:-S\d{2})?\b/);
   assert.equal(await scope.locator('a[href^="/workforce#"],a[href="/workforce"],a[href="/workforce/operations"],a[href="/workforce/mortuary"]').count(),0,"the page does not repeat the menu");groups++;
   if(id.startsWith("M27")){
    const subtitleFr={"M27-S01":"Ouvrir le dossier de garde","M27-S02":"Enregistrer l’admission","M27-S03":"Enregistrer le transfert de garde","M27-S04":"Autoriser la remise","M27-S05":"Confirmer la remise"};
    assert.equal(await scope.locator("header p").first().innerText(),language==="fr"?subtitleFr[id]:catalogued(id).primaryAction);groups++;
    // The register keeps its own line in the menu, one press away from every mortuary screen.
    if(width<=900)await page.locator('[data-shell-mbar] button[aria-controls="app-sidebar"]').click();
    const register=page.locator(`#app-sidebar a[href="${REGISTER}"]`);assert.equal(await register.count(),1);await register.click();
    if(id!=="M27-S01"){await page.waitForFunction(to=>location.pathname===to,REGISTER);await page.locator('[data-screen-id="M27-S01"] h1').first().waitFor();await onContent();await page.evaluate(()=>history.back());await page.waitForFunction(to=>location.pathname===to,route);await scope.locator("h1").waitFor();}
    else await page.waitForFunction(narrow=>!narrow||document.activeElement?.id==="app-content",width<=900);
    groups++;
   }
   if(id.startsWith("M29")||id.startsWith("M31")){
    const before=await page.evaluate(()=>[window.retainedActions||0,window.refreshes||0]);
    await page.locator("#retained-action").click();await scope.getByRole("button",{name:language==="fr"?"Actualiser":"Refresh",exact:true}).click();
    assert.deepEqual(await page.evaluate(()=>[window.retainedActions,window.refreshes]),before.map(n=>n+1));groups++;
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,id+" fits "+width);
   // The way back, by its name, with the keyboard: the person's own page, and the focus in it.
   assert.equal((await home().innerText()).trim(),language==="fr"?"Mon travail":"My work");assert.equal(await home().getAttribute("href"),"/workforce");
   if(id==="M22-S01"){
    const title=page.locator("#create-M22-title"),question=page.locator("dialog[open]");
    // The create form opens in front, from the button of the page head; closing it keeps what was typed.
    // The form exists only while its window is open, so the title is read with the window opened again.
    const openCreate=async()=>{await page.locator("[data-open-create]").click();await title.waitFor();},closeCreate=async()=>{await page.keyboard.press("Escape");await page.waitForFunction(()=>!document.querySelector("dialog[open]"));};
    await openCreate();await title.fill(DRAFT);await closeCreate();
    assert.equal(await page.locator("[data-open-create]").evaluate(element=>element===document.activeElement),true,"closing the form gives the focus back to its button");
    await home().press("Enter");await question.getByRole("button",{name:language==="fr"?"Continuer la saisie":"Keep editing",exact:true}).click();
    assert.equal(await path(),route,"staying keeps the page");await openCreate();assert.equal(await title.inputValue(),DRAFT,"staying keeps what was typed");await closeCreate();
    await home().press("Enter");await question.getByRole("button",{name:language==="fr"?"Abandonner et continuer":"Discard and continue",exact:true}).click();
   }else await home().press("Enter");
   await page.waitForFunction(()=>location.pathname==="/workforce");await onContent();
   assert.equal(await page.locator("#app-content h1").first().innerText(),language==="fr"?"Mon travail":"My work");groups++;
   // The browser's Back opens the screen again; a title typed before is still there.
   await page.evaluate(()=>history.back());await page.waitForFunction(to=>location.pathname===to,route);await page.locator(`[data-screen-id="${id}"] h1`).first().waitFor();
   if(id==="M22-S01"){
    await page.locator("[data-open-create]").click();await page.waitForFunction(text=>document.querySelector("#create-M22-title")?.value===text,DRAFT);
    await page.keyboard.press("Escape");await page.waitForFunction(()=>!document.querySelector("dialog[open]"));
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent("medicuria:session-reset")));
   }
   groups++;
  }
 }
 assert.equal(fixture.calls.filter(call=>call.method!=="GET"&&call.body?.action!=="renew").length,0);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({scope:"real_shell_home_and_screens_way_back",renders:ids.length*4,assertionGroups:groups,syntheticCommands:0,liveHospitalIntegration:false}));
}finally{await fixture?.close();}
