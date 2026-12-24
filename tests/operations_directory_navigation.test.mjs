/**
 * Old addresses of the operations modules lead to the real screens.
 * Needs the installed npm packages; no database, browser or running service.
 */
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import path from "node:path";
import vm from "node:vm";
const root=fileURLToPath(new URL("../",import.meta.url)),require=createRequire(import.meta.url),ts=require("typescript");
const catalog=require("../apps/web/lib/operations-screen-catalog.json"),mortuary=require("../apps/web/lib/mortuary-screen-catalog.json");
function route(relative){const filename=path.join(root,relative),exports={},redirected={kind:"redirect"},missing={kind:"missing"};const native=createRequire(filename);let destination;
 const output=ts.transpileModule(readFileSync(filename,"utf8"),{fileName:filename,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 vm.runInNewContext(output,{exports,require:key=>key==="next/navigation"?{redirect:value=>{destination=value;throw redirected;},notFound:()=>{throw missing;}}:key.includes("clinical/[screenId]/page")?{__esModule:true,default:props=>props}:key.endsWith("lib/app-shell/page-title")||key.endsWith("lib/app-shell/drawn-title")?new Proxy({},{get:()=>()=>undefined}):native(key)});
 return {exports,redirected,missing,get destination(){return destination;}};
}
test("existing directory bookmarks continue in the real workspace and mortuary register",()=>{
 for(const [file,target] of [["operations","/workforce"],["mortuary","/workforce/mortuary/mortuary-register"]]){const r=route(`apps/web/app/workforce/${file}/page.tsx`);assert.throws(()=>r.exports.default(),error=>error===r.redirected);assert.equal(r.destination,target);}
});
test("all40 legacy deep links still execute their validated exact canonical redirect",async()=>{
 const r=route("apps/web/app/workforce/operations/[module]/[screen]/page.tsx");const pairs=[...catalog.modules.flatMap(m=>m.screens.map(s=>({module:m.id,screen:s.id}))),...mortuary.screens.map(s=>({module:"M27",screen:s.id}))];assert.equal(pairs.length,40);assert.deepEqual(JSON.parse(JSON.stringify(r.exports.generateStaticParams())),pairs);
 for(const pair of pairs){await assert.rejects(r.exports.default({params:Promise.resolve(pair)}),error=>error===r.redirected);assert.equal(r.destination,screenPath(pair.screen));}
 for(const pair of [{module:"M21",screen:"M22-S01"},{module:"M27",screen:"M27-S99"}])await assert.rejects(r.exports.default({params:Promise.resolve(pair)}),error=>error===r.missing);
});
test("all seven functional module aliases redirect to their existing first workstation",async()=>{
 const r=route("apps/web/app/workforce/operations/[module]/page.tsx");assert.equal(catalog.modules.length,7);
 for(const module of catalog.modules){await assert.rejects(r.exports.default({params:Promise.resolve({module:module.id})}),error=>error===r.redirected);assert.equal(r.destination,screenPath(module.screens[0].id));}
 await assert.rejects(r.exports.default({params:Promise.resolve({module:"M99"})}),error=>error===r.missing);
});
