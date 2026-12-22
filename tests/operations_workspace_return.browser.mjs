import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),require=createRequire(import.meta.url),webpack=require("next/dist/compiled/webpack/webpack").webpack;
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-workspace-return-"));let browser,groups=0,posts=0;const errors=[];
try{
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.tsx"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,`module.exports=function(source){return "const style=document.createElement('style');style.textContent="+JSON.stringify(source)+";document.head.append(style);export default new Proxy({}, {get:(_,key)=>String(key)});";};`);
 await writeFile(link,'import React from "react";export default function Link({children,href,...props}){return <a {...props} href={href} onClick={event=>{event.preventDefault();window.clickedHref=href;}}>{children}</a>;}');
 await writeFile(entry,`import React,{useState} from "react";import {createRoot} from "react-dom/client";
 import {OperationsWorkbench} from ${JSON.stringify(path.join(root,"apps/web/components/OperationsWorkbench.tsx"))};
 import {MortuaryWorkbench} from ${JSON.stringify(path.join(root,"apps/web/components/MortuaryWorkbench.tsx"))};
 import {M29ScreenFrame} from ${JSON.stringify(path.join(root,"apps/web/components/facility-configuration/M29ScreenFrame.tsx"))};
 import {TemplateFrame} from ${JSON.stringify(path.join(root,"apps/web/components/forms-and-documents/TemplateFrame.tsx"))};
 import {STRINGS as M29} from ${JSON.stringify(path.join(root,"apps/web/lib/facility-configuration/hierarchy.ts"))};
 import {STRINGS as M31} from ${JSON.stringify(path.join(root,"apps/web/lib/forms-and-documents/template-designer.ts"))};
 import {useShellLanguage} from ${JSON.stringify(path.join(root,"apps/web/lib/app-shell/lang-sync.ts"))};
 import ops from ${JSON.stringify(path.join(root,"apps/web/lib/operations-screen-catalog.json"))};import mortuary from ${JSON.stringify(path.join(root,"apps/web/lib/mortuary-screen-catalog.json"))};
 function Fixture(){const [id,setId]=useState(null),[lang,setLang]=useShellLanguage();window.view=setId;if(!id)return null;const module=id.slice(0,3),screen=module==="M27"?mortuary.screens.find(s=>s.id===id):ops.modules.find(m=>m.id===module).screens.find(s=>s.id===id);
 if(module==="M22")return <OperationsWorkbench key={id} moduleId={module} screenId={id} name={screen.name} nameFr={screen.nameFr} action={screen.primaryAction} inputGroups={screen.dataInputGroups}/>;
 if(module==="M27")return <MortuaryWorkbench key={id} screenId={id} name={screen.name} nameFr={screen.nameFr} primaryAction={screen.primaryAction}/>;
 const Frame=module==="M29"?M29ScreenFrame:TemplateFrame,t=module==="M29"?M29[lang]:M31[lang];return <Frame key={id} screenId={id} name={screen.name} nameFr={screen.nameFr} locale={lang} setLocale={setLang} t={t} state="authorized" notice="" onRefresh={()=>window.refreshes=(window.refreshes||0)+1}><button id="retained-action" onClick={()=>window.retainedActions=(window.retainedActions||0)+1}>{lang==="fr"?"Action conservée":"Retained action"}</button></Frame>;
 }createRoot(document.getElementById("root")).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js",publicPath:"/"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules")],alias:{"next/link$":link,react:path.dirname(require.resolve("react/package.json")),"react-dom":path.dirname(require.resolve("react-dom/package.json"))}},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 const ids=["M22-S01",...Array.from({length:5},(_,i)=>"M27-S0"+(i+1)),"M29-S01","M29-S04","M31-S02","M31-S03"];
 for(const width of [320,1440])for(const language of ["en","fr"]){const context=await browser.newContext({viewport:{width,height:1000}});await context.addInitScript(lang=>localStorage.setItem("synq_lang",lang),language);const page=await context.newPage();page.on("pageerror",e=>errors.push(e.name));
 await page.route("https://workspace-return.fixture/**",async route=>{const req=route.request(),url=new URL(req.url());if(url.pathname.startsWith("/api/")){if(req.method()!=="GET"){posts++;await route.abort("blockedbyclient");return;}await route.fulfill({json:url.pathname.endsWith("/cases/reports/summary")?{generatedAt:"2026-11-29T00:00:00Z",totalCases:0,byState:{},occupiedBays:0,awaitingReleaseAuthorization:0,activeLegalHolds:0,oldestUnreleasedReceivedAt:null}:[]});return;}await route.fulfill({contentType:"text/html",body:'<!doctype html><html><meta charset="utf-8"><style>html,body{margin:0;font:20px system-ui}*{box-sizing:border-box}#root{padding:16px}</style><script>window.process={env:{}}</script><div id="root"></div></html>'});});
 await page.goto("https://workspace-return.fixture/");await page.addScriptTag({path:path.join(temporary,"bundle.js")});
 for(const id of ids){await page.evaluate(id=>window.view(id),id);const scope=page.locator('[data-screen-id="'+id+'"]');await scope.locator('h1').waitFor();await page.waitForFunction(({id,language})=>document.querySelector('[data-screen-id="'+id+'"]')?.getAttribute("lang")===language,{id,language});
 const header=scope.locator(':scope > :first-child');assert.doesNotMatch(await header.innerText(),/\bM\d{2}(?:-S\d{2})?\b/);assert.equal(await scope.getAttribute("data-screen-id"),id);groups++;
 const home=scope.getByRole("link",{name:language==="fr"?"Retour à votre espace de travail":"Back to your workspace",exact:true});assert.equal(await home.getAttribute("href"),"/workforce#app-content");assert.equal(await scope.locator('a[href="/workforce/operations"],a[href="/workforce/mortuary"]').count(),0);await home.click();assert.equal(await page.evaluate(()=>window.clickedHref),"/workforce#app-content");groups++;
 if(id.startsWith("M27")){const expectedFr={"M27-S01":"Ouvrir le dossier de garde","M27-S02":"Enregistrer l’admission","M27-S03":"Enregistrer le transfert de garde","M27-S04":"Autoriser la remise","M27-S05":"Confirmer la remise"};const expectedEn=require("../apps/web/lib/mortuary-screen-catalog.json").screens.find(screen=>screen.id===id).primaryAction;assert.equal(await scope.locator("header p").first().innerText(),language==="fr"?expectedFr[id]:expectedEn);groups++;const register=scope.locator('a[href="/workforce/mortuary/mortuary-register#app-content"]');assert.equal(await register.count(),id==="M27-S01"?0:1);if(id!=="M27-S01")assert.equal(await register.innerText(),language==="fr"?"Retour au registre mortuaire":"Back to the mortuary register");groups++;}
 if(id.startsWith("M29")||id.startsWith("M31")){const before=await page.evaluate(()=>window.retainedActions||0);await page.locator('#retained-action').click();assert.equal(await page.evaluate(()=>window.retainedActions),before+1);const refreshBefore=await page.evaluate(()=>window.refreshes||0);await scope.getByRole("button",{name:language==="fr"?"Actualiser":"Refresh",exact:true}).click();assert.equal(await page.evaluate(()=>window.refreshes),refreshBefore+1);groups++;}
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);groups++;
 }
 await context.close();}
 assert.equal(posts,0);assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:"real_React_StrictMode_existing_workspace_frames",renders:40,assertionGroups:groups,syntheticCommands:0,liveHospitalIntegration:false}));
}finally{await browser?.close();if(!temporary.startsWith(path.join(tmpdir(),"medicuria-workspace-return-")))throw Error("Unsafe cleanup");await rm(temporary,{recursive:true,force:true});}
