/* Where the focus is after leaving a hospital-services screen by "My work". The link at the foot of the screens is gone on purpose (32b074062,
 * 7 December); the menu and, on a phone, the bar at the foot take its place. The focus moves only when the page really changes, and a press that
 * does not leave the page never moves it or loses what was typed. Real shell and screens in Chrome, synthetic answers. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {drawnFixture,shellEntry,web} from "./drawn_browser_fixture.mjs";
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
const require=createRequire(import.meta.url),mortuary=require("../apps/web/lib/mortuary-screen-catalog.json"),ops=require("../apps/web/lib/operations-screen-catalog.json");
const REGISTER=screenPath("M27-S01"),INTAKE=screenPath("M27-S02"),STORES=screenPath("M22-S01");
const cases=[{id:"M22-S01",target:"/workforce"},{id:"M27-S01",target:"/workforce"},{id:"M27-S05",target:REGISTER},{id:"M29-S01",target:"/workforce"},{id:"M31-S02",target:"/workforce"}];
const catalogued=id=>(id.startsWith("M27")?mortuary.screens:ops.modules.find(m=>m.id===id.slice(0,3)).screens).find(s=>s.id===id);
const from=(name,file)=>`import {${name}} from ${JSON.stringify(web(file))};`;
const entry=shellEntry({
 imports:[from("ModuleHome","components/app-shell/ModuleHome.tsx"),from("OperationsWorkbench","components/OperationsWorkbench.tsx"),from("MortuaryWorkbench","components/MortuaryWorkbench.tsx"),
  from("M29ScreenFrame","components/facility-configuration/M29ScreenFrame.tsx"),from("TemplateFrame","components/forms-and-documents/TemplateFrame.tsx"),from("STRINGS as M31","lib/forms-and-documents/template-designer.ts"),from("useShellLanguage","lib/app-shell/lang-sync.ts"),
  `const SCREENS=${JSON.stringify(Object.fromEntries([...cases.map(c=>c.id),"M27-S02"].map(id=>[screenPath(id),{...catalogued(id),id}])))};
function Screen({screen}){
 const [lang,setLang]=useShellLanguage(),module=screen.id.slice(0,3),common={screenId:screen.id,name:screen.name,nameFr:screen.nameFr};
 if(module==="M22")return <OperationsWorkbench {...common} moduleId={module} action={screen.primaryAction} inputGroups={screen.dataInputGroups}/>;
 if(module==="M27")return <MortuaryWorkbench {...common} primaryAction={screen.primaryAction}/>;
 if(module==="M29")return <M29ScreenFrame screenId={screen.id} title={screen.name} locale={lang} setLocale={setLang} state="forbidden" onRefresh={()=>{}}>{null}</M29ScreenFrame>;
 return <TemplateFrame {...common} locale={lang} setLocale={setLang} t={M31[lang]} state="forbidden" notice="" onRefresh={()=>{}}>{null}</TemplateFrame>;
}`].join("\n"),
 // The typed text stands beside the page, so it shows whether a press lost anything.
 body:'<label>Unsent draft<input id="draft" defaultValue="SYNTHETIC UNSENT"/></label>{at==="/workforce"&&!scenario.samePath?<ModuleHome scope="workforce" state={state}/>:SCREENS[at]?<Screen key={at} screen={SCREENS[at]}/>:<h1>Existing page</h1>}'
});
let fixture,groups=0;
try{
 fixture=await drawnFixture({name:"return-focus",entry,api:async()=>[403,{error:"workforce_shift_inactive"}]});const {page,errors}=fixture;
 const state={statuses:{M22:"available",M27:"available",M29:"available",M31:"available"}};
 const open=(route,language,more={})=>page.evaluate(value=>window.__scenario(value),{route,language,state,...more});
 const path=()=>page.evaluate(()=>location.pathname),intents=()=>page.evaluate(()=>window.__intents.length);
 const frames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const onContent=()=>page.waitForFunction(()=>document.activeElement?.id==="app-content");
 const draft=page.locator("#draft"),draftKept=async()=>{assert.equal(await draft.inputValue(),"SYNTHETIC UNSENT");assert.equal(await draft.evaluate(e=>e===document.activeElement),true);};
 // The mortuary addresses open the drawn register; the working screens with their own frame stand behind ?classic=1.
 const address=id=>screenPath(id)+(id.startsWith("M27")?"?classic=1":"");
 for(const width of [1440,320])for(const language of ["en","fr"]){
  await page.setViewportSize({width,height:1000});
  for(const item of cases){
   const start=screenPath(item.id),home=item.target==="/workforce",phone=width<=900;
   await open(address(item.id),language);await page.locator(`[data-screen-id="${item.id}"][lang="${language}"]`).waitFor();await draft.focus();
   const back=page.locator(phone&&home?"[data-shell-mbar] a":"#app-sidebar nav a[href=\""+item.target+"\"]").first();
   const count=await intents();
   // A page that refuses to be left, and presses that open another tab or a file: same page, same focus, same text.
   await page.evaluate(()=>window.__veto=true);await back.dispatchEvent("click",{button:0});await page.evaluate(()=>window.__veto=false);
   assert.equal(await path(),start);assert.equal(await intents(),count);await draftKept();groups++;
   for(const modifier of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},{button:1}]){await back.dispatchEvent("click",{button:0,...modifier});assert.equal(await intents(),count);assert.equal(await path(),start);await draftKept();}
   for(const attribute of ["target","download"]){await back.evaluate((el,attribute)=>el.setAttribute(attribute,attribute==="target"?"_blank":""),attribute);await back.dispatchEvent("click",{button:0});assert.equal(await intents(),count);assert.equal(await path(),start);await back.evaluate((el,attribute)=>el.removeAttribute(attribute),attribute);}
   groups++;
   // The register is a line of the menu: on a phone the menu is opened first.
   if(phone&&!home)await page.locator('[data-shell-mbar] button[aria-controls="app-sidebar"]').press("Enter");
   await back.focus();await back.press("Enter");await page.waitForFunction(to=>location.pathname===to,item.target);await onContent();
   assert.equal(await intents(),count+1);assert.equal(await draft.inputValue(),"SYNTHETIC UNSENT");groups++;
   // The browser's Back: the screen again, and the focus still in the page, not on something hidden.
   await page.evaluate(()=>history.back());await page.waitForFunction(to=>location.pathname===to,start);await page.locator(`[data-screen-id="${item.id}"]`).waitFor();await frames();
   assert.equal(await page.evaluate(()=>!!document.activeElement?.closest("#app-content")&&document.activeElement.getClientRects().length>0),true);groups++;
  }
 }
 await page.setViewportSize({width:1440,height:1000});
 const first=page.locator("#app-sidebar nav a").first();
 // Other views of the page that is already open never take the focus or the text.
 for(const current of ["/workforce","/workforce?view=summary","/workforce#details"]){await open(current,"en",{samePath:true});await draft.focus();await first.dispatchEvent("click",{button:0});await frames();await draftKept();groups++;}
 // The person ended somewhere else (a redirect): the waiting focus is dropped and does not come back later.
 await open(STORES,"en");await page.locator('[data-screen-id="M22-S01"]').waitFor();await page.evaluate(()=>window.__hold=true);await draft.focus();await first.dispatchEvent("click",{button:0});
 await page.evaluate(to=>{window.__hold=false;window.__commit(to);},INTAKE);await page.locator('[data-screen-id="M27-S02"]').waitFor();await frames();await draftKept();
 await page.evaluate(()=>window.__commit("/workforce"));await frames();await draftKept();groups++;
 assert.equal(fixture.calls.filter(call=>call.method!=="GET"&&call.body?.action!=="renew").length,0);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({scope:"actual_shell_and_screens_return_focus",returnCases:cases.length*4,assertionGroups:groups,syntheticCommands:0,liveHospitalIntegration:false}));
}finally{await fixture?.close();}
