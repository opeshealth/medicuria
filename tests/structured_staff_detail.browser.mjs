/* Real React/Chrome, synthetic same-origin API fixtures. No live clinical writes or acceptance claim. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core"),webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-structured-detail-"));
const source=path.join(root,"apps/web/components/StructuredRecord.tsx"),reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
let browser,assertions=0;const errors=[];
try{
 const loader=path.join(temporary,"loader.cjs"),cssLoader=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(cssLoader,'module.exports=function(){return "export default new Proxy({},{get:(_,key)=>String(key)});";};');
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=function Link({onClick,...props}){return React.createElement("a",{...props,onClick:event=>{onClick?.(event);if(!event.defaultPrevented&&props.href?.startsWith("/workforce/clinical/M13-")){event.preventDefault();window.__navigate(props.href);}}});};`);
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";import {StructuredRecord} from ${JSON.stringify(source)};const root=createRoot(document.getElementById("root"));window.render=(value,lang)=>root.render(<main lang={lang}><StructuredRecord value={value} lang={lang}/></main>);`);
 await new Promise((resolve,reject)=>webpack({mode:"production",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:cssLoader}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 const context=await browser.newContext();const page=await context.newPage();page.on("pageerror",error=>errors.push(error.message));page.on("dialog",dialog=>dialog.accept());
 const answer=(route,code,value)=>route.fulfill({status:code,contentType:"application/json",body:JSON.stringify(value)});

 await page.route("https://fixture.invalid/",r=>r.fulfill({status:200,contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><div id="root"></div>'}));
 await page.goto("https://fixture.invalid/");await page.addStyleTag({content:"*{box-sizing:border-box}body{margin:0;padding:12px;font:20px sans-serif}main{min-width:0}"+await readFile(path.join(root,"apps/web/components/structured-record.module.css"),"utf8")});await page.addScriptTag({content:await readFile(path.join(temporary,"bundle.js"),"utf8")});
 const values=[{code:"P15",templateStatus:"BLANK_SPECIMEN_UNAPPROVED",purchaseRef:"SYNTHETIC-ORDER",totalMinor:"1200",lines:[{description:"SYNTHETIC ITEM",quantity:2}],extraField:"retained"},{services:[{code_system:"SYNTHETIC",service_code:"TEST",quantity:1}],versions:[{claim_version:1,content_sha256:"a".repeat(64)}],validations:[{outcome:"PASS",findings:[]}],adjudications:[{outcome:"APPROVED",approved_minor:1200}],appeals:[],settlement:null},{services:[],versions:[],validations:[],adjudications:[],appeals:[],settlement:null}];
 for(const lang of ["en","fr"])for(const [i,value] of values.entries()){
 await page.evaluate(({value,lang})=>window.render(value,lang),{value,lang});await page.waitForTimeout(80);for(let j=0;j<5;j++)await page.locator("details:not([open])").evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
 assert.equal(await page.locator("pre").count(),0);assert.ok(await page.locator("dt").count()>0);assertions++;
 if(i===0){assert.equal(await page.getByText("retained",{exact:true}).count(),1);assert.match(await page.locator("main").innerText(),/BLANK_SPECIMEN_UNAPPROVED/);assertions++;}
 if(i===1){assert.equal(await page.getByText("a".repeat(64),{exact:true}).count(),1);assertions++;}
 if(i===2){assert.match(await page.locator("main").innerText(),lang==="fr"?/Aucun .l.ment retourn./:/No entries returned/);assert.match(await page.locator("main").innerText(),lang==="fr"?/Non renseign./:/Not provided/);assertions++;}
 for(const width of [320,1440]){await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assertions++;}}
 assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:"real_React_Chrome_synthetic_response_presentation_only",assertions,widths:[320,1440],languages:["en","fr"],databaseOrSaveVerification:false}));await context.close();
}finally{await browser?.close();await rm(temporary,{recursive:true,force:true});}
