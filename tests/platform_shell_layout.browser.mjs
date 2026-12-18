import assert from "node:assert/strict";
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {mkdir,mkdtemp,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";

const repository=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.MEDICURIA_PLAYWRIGHT_CORE||"playwright-core");
const next=createRequire(path.join(repository,"apps/web/package.json")).resolve("next/dist/bin/next");
const reservation=createServer();
await new Promise(resolve=>reservation.listen(0,"127.0.0.1",resolve));
const {port}=reservation.address();
await new Promise(resolve=>reservation.close(resolve));
const origin=`http://127.0.0.1:${port}`;
const artifactDirectory=process.env.MEDICURIA_UI_ARTIFACT_DIR||await mkdtemp(path.join(tmpdir(),"medicuria-platform-shell-"));
await mkdir(artifactDirectory,{recursive:true});
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith("MEDICURIA_")));
env.NEXT_TELEMETRY_DISABLED="1";
const server=spawn(process.execPath,[next,"start","--hostname","127.0.0.1","--port",String(port)],{cwd:path.join(repository,"apps/web"),env,stdio:["ignore","ignore","ignore"],windowsHide:true});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function ready(){
 for(let attempt=0;attempt<120;attempt++){
  if(server.exitCode!==null)throw Error(`Next.js exited before becoming ready (${server.exitCode})`);
  try{const response=await fetch(origin+"/workforce/workspace/sign-in");if(response.ok)return;}catch{}
  await wait(500);
 }
 throw Error("Next.js did not become ready");
}
const scenarios=[];
const homeScenarios=[];
const pages=["G-S01","G-S02","G-S04","G-S05","G-S07","G-S08","G-S09"];
let browser;
try{
 await ready();
 browser=await chromium.launch({headless:true,...(process.env.MEDICURIA_CHROME_EXECUTABLE?{executablePath:process.env.MEDICURIA_CHROME_EXECUTABLE}:{})});
 for(const width of [320,768,1024,1440]){
  for(const language of ["en","fr"]){
   const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:"reduce",locale:language==="fr"?"fr-FR":"en-US"});
   const page=await context.newPage();
   const runtimeErrors=[];
   page.on("pageerror",error=>runtimeErrors.push(error.message));
   for(const id of pages){
    const response=await page.goto(origin+screenPath(id),{waitUntil:"domcontentloaded"});
    assert.equal(response?.status(),200,`${id}/${language}/${width}`);
    await page.locator(`main.ops001-page[data-screen-id="${id}"][lang="${language}"]`).waitFor();
    assert.equal(await page.locator("aside").count(),1,"exactly one global rail");
    assert.equal(await page.locator("#app-sidebar details").count(),0,"unverified module tree is omitted");
    assert.equal(await page.locator("#app-sidebar a").count(),1,"unverified session sees workspace home only");
    assert.equal(await page.locator("#app-sidebar [data-status]").count(),0,"sidebar has no permission badges");
    assert.equal(await page.locator(".ops001-sidebar").count(),0,"no nested sidebar");
    assert.equal(await page.locator("h1").count(),1,"single task title");
    const taskNav=page.locator("details.ops001-task-nav");
    assert.equal(await taskNav.getAttribute("open"),null,"peer tasks begin collapsed");
    assert.equal(await taskNav.locator("summary").textContent(),language==="fr"?"T\u00e2ches de l\u2019espace partag\u00e9":"Shared workspace tasks");
    const renderedText=await page.locator("body").innerText();
    assert.equal(renderedText.includes("\uFFFD"),false,"rendered French labels contain no replacement characters");
    assert.equal(/[\u00c2\u00c3]|\u00e2\u20ac/.test(renderedText),false,"rendered labels retain UTF-8 accents and punctuation");
    await taskNav.locator("summary").click();
    assert.equal(await taskNav.locator("a").count(),8,"all existing peer routes remain reachable");
    assert.equal(await taskNav.locator('a[aria-current="page"]').getAttribute("href"),screenPath(id));
    const overflow=await page.evaluate(()=>Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-innerWidth);
    assert.ok(overflow<=2,`document overflow ${overflow}px ${id}/${language}/${width}`);
    const clipped=await taskNav.locator("a").evaluateAll(links=>links.filter(link=>link.scrollWidth>link.clientWidth+1).length);
    assert.equal(clipped,0,"task labels are not clipped");
    const icons=await page.locator(".ops001-page svg").evaluateAll(elements=>elements.map(element=>getComputedStyle(element).fill));
    assert.ok(icons.every(fill=>fill==="none"),"outline iconography");
    if(id==="G-S05")assert.equal(await page.locator("#ops001-patient").isDisabled(),true,"patient lookup stays unauthorized");
    if(id==="G-S09")assert.equal(await page.locator(".ops001-card button").isDisabled(),true,"emergency access remains gated");
    if(id==="G-S04"&&(width===320||width===1440))await page.screenshot({path:path.join(artifactDirectory,`shared-hub-${language}-${width}.png`),fullPage:true});
    await taskNav.locator("summary").click();
    scenarios.push({id,language,width,overflow,passed:true});
   }
   await page.goto(origin+"/workforce/workspace/sign-in",{waitUntil:"domcontentloaded"});
   const sharedPage=page.locator("main.ops001-page");
   const nextLanguage=language==="en"?"fr":"en";
   await sharedPage.getByRole("button",{name:nextLanguage.toUpperCase(),exact:true}).click();
   await page.waitForFunction(expected=>document.documentElement.lang===expected&&document.querySelector("main.ops001-page")?.lang===expected,nextLanguage);
   await page.keyboard.press("Tab");
   if(width<1200){
    const menu=page.locator('[aria-controls="app-sidebar"]');
    await menu.click();
    await page.waitForFunction(()=>document.getElementById("app-sidebar")?.contains(document.activeElement));
    await page.keyboard.press("Escape");
    assert.equal(await menu.getAttribute("aria-expanded"),"false");
    assert.equal(await menu.evaluate(element=>element===document.activeElement),true,"drawer returns focus to trigger");
   }else{
    assert.equal(await page.locator("#app-sidebar a").first().evaluate(element=>getComputedStyle(element).fontSize),"14px","main navigation text is readable");
   }
   for(const home of ["/workforce","/platform"]){
    const response=await page.goto(origin+home,{waitUntil:"domcontentloaded"});
    assert.equal(response?.status(),200);
    const initialLanguage=await page.evaluate(markup=>new DOMParser().parseFromString(markup,"text/html").documentElement.lang,await response.text());
    assert.equal(initialLanguage,nextLanguage,`saved language on first response for ${home}`);
    await page.waitForFunction(expected=>document.documentElement.lang===expected,nextLanguage);
    await page.locator(`main[data-shell-home][lang="${nextLanguage}"]`).waitFor();
    assert.equal(await page.locator("h1").count(),1,"home has a single clear title");
    const homeText=await page.locator("body").innerText();
    assert.doesNotMatch(homeText,/\bM\d{2}(?:-S\d{2})?\b|\bG-S\d{2}\b/,"home does not expose technical screen/module IDs");
    assert.doesNotMatch(homeText,/\uFFFD|[\u00c2\u00c3]|\u00e2\u20ac/,"home uses intact UTF-8 translations");
    assert.equal(await page.locator("#app-sidebar details").count(),0,"home hides unverified workarea trees");
    const homeOverflow=await page.evaluate(()=>Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-innerWidth);
    assert.ok(homeOverflow<=2,`home overflow ${homeOverflow}px ${home}/${language}/${width}`);
    assert.equal(await page.locator("#app-sidebar a").first().evaluate(element=>getComputedStyle(element).fontSize),"14px");
    const frameFont=await page.locator("#app-sidebar").evaluate(element=>getComputedStyle(element.parentElement.parentElement).fontSize);
    assert.equal(frameFont,"16px");
    await page.screenshot({path:path.join(artifactDirectory,`${home.slice(1)}-home-${nextLanguage}-${width}.png`),fullPage:true});
    homeScenarios.push({home,language:nextLanguage,width,overflow:homeOverflow,passed:true});
   }
   assert.deepEqual(runtimeErrors,[],"no client runtime errors");
   await context.close();
  }
 }
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 const page=await context.newPage();
 await page.goto(origin+"/workforce/workspace/role-home-and-task-hub",{waitUntil:"domcontentloaded"});
 await page.evaluate(()=>{document.documentElement.style.fontSize="200%";});
 await page.locator("details.ops001-task-nav summary").click();
 const scaledOverflow=await page.evaluate(()=>Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-innerWidth);
 assert.ok(scaledOverflow<=2,`200% text overflow ${scaledOverflow}px`);
 await context.close();
 const evidence={qualification:"real_next_and_chrome_unauthenticated_layout_only",clinicalAcceptance:false,routeWidthLanguageChecks:scenarios.length,homeWidthLanguageChecks:homeScenarios.length,scenarios,homeScenarios,textScaling:{percent:200,overflow:scaledOverflow},workingTree:"work/codex-platform-ui-2026-11-28",artifactDirectory};
 await writeFile(path.join(artifactDirectory,"results.json"),JSON.stringify(evidence,null,2)+"\n");
 console.log(JSON.stringify({passed:true,routeWidthLanguageChecks:scenarios.length,homeWidthLanguageChecks:homeScenarios.length,artifactDirectory}));
}catch(error){
 console.error(error?.stack||String(error));
 console.error("The local Next.js server did not complete the UI verification.");
 process.exitCode=1;
}finally{
 if(browser)await browser.close().catch(()=>{});
 server.kill("SIGTERM");
 for(let attempt=0;attempt<20&&server.exitCode===null;attempt++)await wait(100);
 if(server.exitCode===null)server.kill("SIGKILL");
}
