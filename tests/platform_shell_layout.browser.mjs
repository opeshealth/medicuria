/**
 * The page frame in a real browser at several widths and in both languages: one menu, no overlap, nothing offered to a visitor who is not
 * signed in.
 * Needs Chrome and a built web app (next build); it starts the server itself on a free port.
 */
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
// The body is shown at --page-zoom (globals.css): its own scrollWidth is in its unzoomed pixels, so it is multiplied back before it is compared.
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
    // The shared screens render inside the one shell as a section (the shell owns <main id="app-content">).
    await page.locator(`section.ops001-page[data-screen-id="${id}"][lang="${language}"]`).waitFor();
    assert.equal(await page.locator("aside").count(),1,"exactly one global rail");
    assert.equal(await page.locator("#app-sidebar details").count(),0,"unverified module tree is omitted");
    assert.equal(await page.locator("#app-sidebar a").count(),0,"a signed-out visitor sees no work-area navigation");
    assert.equal(await page.locator("#app-sidebar [data-status]").count(),0,"sidebar has no permission badges");
    assert.equal(await page.locator(".ops001-sidebar").count(),0,"no nested sidebar");
    assert.equal(await page.locator("h1").count(),1,"single task title");
    const renderedText=await page.locator("body").innerText();
    assert.equal(renderedText.includes("\uFFFD"),false,"rendered French labels contain no replacement characters");
    assert.equal(/[\u00c2\u00c3]|\u00e2\u20ac/.test(renderedText),false,"rendered labels retain UTF-8 accents and punctuation");
    assert.doesNotMatch(renderedText,/\bG-S\d{2}\b/,"no screen codes on screen");
    const overflow=await page.evaluate(()=>Math.max(document.documentElement.scrollWidth,document.body.scrollWidth*document.body.currentCSSZoom)-innerWidth);
    assert.ok(overflow<=2,`document overflow ${overflow}px ${id}/${language}/${width}`);
    // Found and read in one step inside the page: an icon replaced by a re-render between the two has no computed style ("") and says nothing about the page.
    const filled=await page.evaluate(()=>[...document.querySelectorAll(".ops001-page svg")].filter(element=>getComputedStyle(element).fill!=="none").map(element=>`${getComputedStyle(element).fill} ${element.outerHTML.slice(0,200)}`));
    assert.deepEqual(filled,[],`outline iconography ${id}/${language}/${width}`);
    if(id==="G-S04"&&(width===320||width===1440))await page.screenshot({path:path.join(artifactDirectory,`shared-hub-${language}-${width}.png`),fullPage:true});
    scenarios.push({id,language,width,overflow,passed:true});
   }
   await page.goto(origin+"/workforce/workspace/sign-in",{waitUntil:"domcontentloaded"});
   const nextLanguage=language==="en"?"fr":"en";
   // Signed out, the shell bar keeps its language menu: open it, then pick the other language.
   await page.locator("header[data-shell-header] details summary").click();
   await page.locator(`header[data-shell-header] details button[lang="${nextLanguage}"]`).click();
   await page.waitForFunction(expected=>document.documentElement.lang===expected&&document.querySelector("section.ops001-page")?.lang===expected,nextLanguage);
   for(const home of ["/workforce","/platform"]){
    const response=await page.goto(origin+home,{waitUntil:"domcontentloaded"});
    assert.equal(response?.status(),200);
    const initialLanguage=await page.evaluate(markup=>new DOMParser().parseFromString(markup,"text/html").documentElement.lang,await response.text());
    assert.equal(initialLanguage,nextLanguage,`saved language on first response for ${home}`);
    await page.waitForFunction(expected=>document.documentElement.lang===expected,nextLanguage);
    await page.locator(`[data-shell-home][lang="${nextLanguage}"]`).waitFor();
    assert.equal(await page.locator("h1").count(),1,"home has a single clear title");
    const homeText=await page.locator("body").innerText();
    assert.doesNotMatch(homeText,/\bM\d{2}(?:-S\d{2})?\b|\bG-S\d{2}\b/,"home does not expose technical screen/module IDs");
    assert.doesNotMatch(homeText,/\uFFFD|[\u00c2\u00c3]|\u00e2\u20ac/,"home uses intact UTF-8 translations");
    assert.equal(await page.locator("#app-sidebar details").count(),0,"home hides unverified workarea trees");
    const homeOverflow=await page.evaluate(()=>Math.max(document.documentElement.scrollWidth,document.body.scrollWidth*document.body.currentCSSZoom)-innerWidth);
    assert.ok(homeOverflow<=2,`home overflow ${homeOverflow}px ${home}/${language}/${width}`);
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
 const scaledOverflow=await page.evaluate(()=>Math.max(document.documentElement.scrollWidth,document.body.scrollWidth*document.body.currentCSSZoom)-innerWidth);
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
