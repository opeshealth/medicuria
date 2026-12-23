// Mounts the actual emergency intake and queue in Chromium. An optional HTTP handler serves the real BFF integration test.
import {createServer} from "node:http";
import {mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const {webpack}=require("next/dist/compiled/webpack/webpack");
export async function withIntakeBrowser(run,apiHandler){
const temp=await mkdtemp(path.join(tmpdir(),"medicuria-m03-intake-"));
let server, browser;
try {
  const loader=path.join(temp,"tsx.cjs");
  await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(text){return ts.transpileModule(text,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText}`);
  const css=path.join(temp,"css.cjs");
  await writeFile(css,'module.exports=()=> "export default {}"');
  const entry=path.join(temp,"entry.jsx");
  const intake=JSON.stringify(path.join(root,"apps/web/components/triage/EmergencyIntakeWorkbench.tsx"));
  const queue=JSON.stringify(path.join(root,"apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx"));
  // The person the page was opened for: a test sets window.__staff before the page loads, as the page frame gives it in the application.
  const staff=JSON.stringify(path.join(root,"apps/web/components/app-shell/CurrentStaff.tsx"));
  await writeFile(entry,`import React from "react";import {CurrentStaff} from ${staff};import {createRoot} from "react-dom/client";import {EmergencyIntakeWorkbench} from ${intake};import Queue from ${queue};createRoot(document.getElementById("root")).render(React.createElement(CurrentStaff.Provider,{value:window.__staff??null},React.createElement(location.pathname.endsWith("M03-S01")?Queue:EmergencyIntakeWorkbench)));`);
  const compiler=webpack({mode:"development",devtool:false,entry,output:{path:temp,filename:"bundle.js"},
    plugins:[new webpack.ProvidePlugin({process:require.resolve("next/dist/compiled/process/browser")})],
    module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},
    resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:process.env.WEB_HARNESS_NODE_MODULES?process.env.WEB_HARNESS_NODE_MODULES.split(path.delimiter):[path.join(root,"node_modules")]}});
  await new Promise((resolve,reject)=>compiler.run((error,stats)=>compiler.close(()=>{
    if(error||stats?.hasErrors())reject(error||new Error(stats.toString({all:false,errors:true})));else resolve();
  })));
  const bundle=await readFile(path.join(temp,"bundle.js"));
  server=createServer((req,res)=>{
    if(apiHandler&&req.url.startsWith("/api/")){
      Promise.resolve(apiHandler(req,res)).catch(()=>{res.writeHead(500);res.end();});
      return;
    }
    if(req.url==="/bundle.js"){res.setHeader("Content-Type","application/javascript; charset=utf-8");res.end(bundle);return;}
    res.setHeader("Content-Type","text/html; charset=utf-8");res.end('<!doctype html><html><body><div id="root"></div><script src="/bundle.js"></script></body></html>');
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const origin="http://127.0.0.1:"+server.address().port;
  browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  return await run({browser,origin});
} finally {
  await browser?.close();
  if(server)await new Promise(resolve=>server.close(resolve));
  await rm(temp,{recursive:true,force:true});
}
}
