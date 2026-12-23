/* The way back without any application script: slow computers and lost connections leave the page as the server drew it. Real server-drawn shell and
 * hospital-services screens, the shell's own stylesheet, native links and keyboard, JavaScript off. The link at the foot of the screens was removed on
 * purpose (32b074062, 7 December): "My work" in the menu, and in the bar at the foot of a phone, is the way back. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync,existsSync} from "node:fs";
import {createServer} from "node:http";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),web=file=>path.join(root,"apps/web",file),require=createRequire(import.meta.url),appRequire=createRequire(web("package.json"));
const React=appRequire("react"),{renderToString}=appRequire("react-dom/server"),ts=require("typescript");
const ops=require("../apps/web/lib/operations-screen-catalog.json"),mortuary=require("../apps/web/lib/mortuary-screen-catalog.json");
let logicalPath="/workforce",language="en",role,browser,groups=0,nonGetRequests=0;
// Loads the application's own sources for the server drawing; only next/link, next/dynamic, next/navigation and the CSS class names are substituted.
const cache=new Map();
const load=file=>{
 if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}},native=createRequire(file);cache.set(file,module);
 const local=name=>{
  if(name==="react"||name.startsWith("react/"))return appRequire(name);
  if(name==="next/dynamic")return {__esModule:true,default:()=>()=>null}; // a home loaded apart arrives with the script; the frame is what is checked here
  if(name==="next/link")return {__esModule:true,default:React.forwardRef(function Link({children,prefetch:_,...props},ref){return React.createElement("a",{...props,ref},children);})};
  if(name==="next/navigation")return {usePathname:()=>logicalPath,useSearchParams:()=>new URLSearchParams(),useRouter:()=>({refresh(){},push(){},replace(){}})};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,key)=>String(key)})};
  if(name.startsWith("."))for(const suffix of ["",".ts",".tsx",".mjs",".js",".json","/index.ts","/index.tsx"]){
   const target=path.resolve(path.dirname(file),name)+suffix;if(!path.extname(target)||!existsSync(target))continue;
   if(/\.(tsx?|mjs)$/.test(target))return load(target);
   const value=native(target);return target.endsWith(".json")?Object.assign(Array.isArray(value)?value:{...value},{default:value,__esModule:true}):value;
  }
  return native(name);
 };
 const source=readFileSync(file,"utf8").replace(/\s+with\s*\{\s*type:\s*"json"\s*\}/g,"");
 const compiled=ts.transpileModule(source,{fileName:file.replace(/\.mjs$/,".js"),compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,allowJs:true}}).outputText.replace(/import\.meta\.url/g,JSON.stringify("file:///"+file.replaceAll("\\","/")));
 new Function("require","module","exports",compiled)(local,module,module.exports);return module.exports;
};
const {AppShell}=load(web("components/app-shell/AppShell.tsx")),{ModuleHome}=load(web("components/app-shell/ModuleHome.tsx")),{InitialShellLanguage}=load(web("lib/app-shell/lang-sync.ts")),{OperationsWorkbench}=load(web("components/OperationsWorkbench.tsx")),{MortuaryWorkbench}=load(web("components/MortuaryWorkbench.tsx")),{M29ScreenFrame}=load(web("components/facility-configuration/M29ScreenFrame.tsx")),{TemplateFrame}=load(web("components/forms-and-documents/TemplateFrame.tsx")),{STRINGS:M31}=load(web("lib/forms-and-documents/template-designer.ts")),{screenPath}=load(web("lib/app-shell/workforce-routes.mjs"));
const cases=["M22-S01","M27-S01","M27-S05","M29-S01","M29-S04","M31-S02","M31-S03","M05-S01"].map(id=>({id,home:"/workforce"}));
// A job with its own home: the link names the content, so the browser itself puts the focus there.
cases.push({id:"M22-S01",role:"R11",home:"/workforce/pharmacy#app-content"});
const styles=["app/globals.css","components/app-shell/app-shell.module.css"].map(file=>readFileSync(web(file),"utf8").replace(/:global\(([^)]*)\)/g,"$1")).join("\n");
function draw(route){
 logicalPath=route;const h=React.createElement,noop=()=>{},id=cases.map(item=>item.id).find(id=>screenPath(id)===route),module=id?.slice(0,3);
 const state={identityReady:true,signedIn:true,user:"Synthetic fixture",facility:"Synthetic fixture",roleProfile:role,statuses:{M13:"available",M22:"available",M27:"available",M29:"available",M31:"available"}};
 const screen=!id?null:module==="M27"?mortuary.screens.find(s=>s.id===id):ops.modules.find(m=>m.id===module)?.screens.find(s=>s.id===id),common=screen&&{screenId:id,name:screen.name,nameFr:screen.nameFr};
 const body=!id?h(ModuleHome,{scope:"workforce",state})
  :module==="M22"?h(OperationsWorkbench,{...common,moduleId:module,action:screen.primaryAction,inputGroups:screen.dataInputGroups})
  :module==="M27"?h(MortuaryWorkbench,{...common,primaryAction:screen.primaryAction})
  :module==="M29"?h(M29ScreenFrame,{screenId:id,title:language==="fr"?screen.nameFr:screen.name,locale:language,setLocale:noop,state:"forbidden",onRefresh:noop},null)
  :module==="M31"?h(TemplateFrame,{...common,locale:language,setLocale:noop,t:M31[language],state:"forbidden",notice:"",onRefresh:noop},null)
  :h("section",{"data-screen-id":id},h("h1",null,"Existing page"));
 const tree=h(InitialShellLanguage.Provider,{value:language},h(AppShell,{shell:"workforce",state},body));
 return '<!doctype html><html lang="'+language+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Native return fixture</title><style>'+styles+"</style></head><body>"+renderToString(tree)+"</body></html>";
}
const server=createServer((request,response)=>{
 if(request.method!=="GET"){nonGetRequests++;response.writeHead(405).end();return;}
 const {pathname}=new URL(request.url,"http://fixture.invalid");
 if(!pathname.startsWith("/workforce")){response.writeHead(204).end();return;}
 try{response.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}).end(draw(pathname));}catch(error){response.end("Fixture failed: "+error.stack);}
});
try{
 // Every page draws on the server before a browser is started.
 for(const item of cases){role=item.role;for(const route of [screenPath(item.id),item.home.split("#")[0]])assert.match(draw(route),/<main[^>]*id="app-content"[^>]*tabindex="-1"/i);}
 if(process.argv.includes("--draw-only"))console.log("server drawing passed");
 else{
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));const origin="http://127.0.0.1:"+server.address().port,results=[];
  const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe"});
  for(const width of [320,1440])for(const lang of ["en","fr"]){
   language=lang;const context=await browser.newContext({javaScriptEnabled:false,viewport:{width,height:1000}}),page=await context.newPage();
   for(const item of cases){
    role=item.role;const route=screenPath(item.id),home=new URL(item.home,origin);
    await page.goto(origin+route,{waitUntil:"load"});
    const link=page.locator(width<=900?"[data-shell-mbar] a":"#app-sidebar nav a").first();
    assert.equal(await link.getAttribute("href"),item.home);assert.equal(await page.locator("script").count(),0);groups++;
    // Reach the way back with Tab alone, then follow it with Enter.
    let tabs=0;while(!await link.evaluate(el=>el===document.activeElement)){assert.ok(tabs++<200,"the way back is reachable with the keyboard");await page.keyboard.press("Tab");}
    await page.keyboard.press("Enter");await page.waitForURL(url=>url.pathname===home.pathname);await page.waitForLoadState("load");groups++;
    const onContent=()=>page.evaluate(()=>document.activeElement?.id==="app-content");
    // Without a script the new page starts at its top: the first Tab is the skip link, and Enter goes to the content.
    if(!home.hash){await page.keyboard.press("Tab");assert.equal(await page.locator("a.skip").evaluate(el=>el===document.activeElement),true,"the skip link comes first");await page.keyboard.press("Enter");}
    await page.waitForURL(url=>url.hash==="#app-content");assert.equal(await onContent(),true,"the focus is in the content");groups++;
    if(!home.hash)await page.goBack({waitUntil:"load"});
    await page.goBack({waitUntil:"load"});assert.equal(new URL(page.url()).pathname,route,"the browser's Back returns to the screen");groups++;
    results.push({id:item.id,role:item.role??null,language:lang,width,nativeTabs:tabs});
   }
   await context.close();
  }
  assert.equal(results.length,cases.length*4);assert.equal(nonGetRequests,0);
  console.log(JSON.stringify({scope:"server_drawn_shell_native_keyboard",nativeCases:results.length,assertionGroups:groups,applicationScripts:0,backendWrites:nonGetRequests,liveHospitalIntegration:false,results}));
 }
}finally{await browser?.close();if(server.listening)await new Promise(resolve=>server.close(resolve));}
