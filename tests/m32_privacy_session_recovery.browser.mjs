/**
 * The privacy page when the session ends during work, in a real browser with invented answers: what was open stays, a link signs in
 * again, and without any session no record is shown.
 * Needs Chrome and the installed web packages; it builds the page itself and contacts no service.
 */
import assert from "node:assert/strict";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root=fileURLToPath(new URL("../",import.meta.url));
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-m32-session-"));
const synthetic="11111111-1111-4111-8111-111111111111";
const privacy=path.join(root,"apps/web/components/privacy/PrivacyWorkbench.tsx"),keeper=path.join(root,"apps/web/components/app-shell/SessionKeeper.tsx");
const bundle=path.join(temporary,"bundle.js");
let browser;
try{
 const loader=path.join(temporary,"ts.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.js"),navigation=path.join(temporary,"navigation.js");
 const entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,"const ts=require("+JSON.stringify(require.resolve("typescript"))+");module.exports=function(s){return ts.transpileModule(s,{fileName:this.resourcePath,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;};");
 await writeFile(css,'module.exports=()=> "export default new Proxy({},{get:(_,key)=>key});";');
 await writeFile(link,'import React from "react";export default function Link({children,...props}){return React.createElement("a",props,children)}');
 // The real next/navigation runs only inside a page built by Next (it reads "process"); here it answers from the address of the page.
 await writeFile(navigation,'export const useSearchParams=()=>new URLSearchParams(window.location.search);export const usePathname=()=>window.location.pathname;export const useRouter=()=>({push(){},replace(){},refresh(){}});');
 await writeFile(entry,'import React from "react";import {createRoot} from "react-dom/client";import {PrivacyWorkbench} from '+JSON.stringify(privacy)+';import {SessionKeeper} from '+JSON.stringify(keeper)+';'
  // As in the application: the page's frame (AppShell) carries the SessionKeeper, which says on every page that the sign-in has ended.
  +'createRoot(document.querySelector("main")).render(<><SessionKeeper lang={navigator.language.startsWith("fr")?"fr":"en"} person="staff-1" tag="tag-1" idleMs={null} locked={false}/><PrivacyWorkbench screen={location.pathname.split("/").pop()}/></>);');
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},devtool:false,performance:{hints:false},
  module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},
  resolve:{extensions:[".tsx",".ts",".js"],modules:[path.dirname(path.dirname(require.resolve("next/package.json")))],alias:{"next/link":link,"next/navigation$":navigation,
   react:path.dirname(require.resolve("react/package.json")),"react-dom":path.dirname(require.resolve("react-dom/package.json"))}}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
 for(const locale of ["en","fr"]){
  for(const scenario of ["initial","command","governance","read-denied","write-denied"]){
   const context=await browser.newContext({locale,viewport:{width:locale==="fr"?320:1440,height:1000}});
   try{
    await context.addCookies([{name:"__Host-synq_ops_csrf",value:"synthetic-form-token",url:"https://privacy.fixture/",secure:true}]);
    const page=await context.newPage(),errors=[];
    // Also printed at once: a page that breaks while it loads would otherwise only show as a wait that ran out.
    page.on("pageerror",error=>{errors.push(error.message);process.stderr.write("PAGE ERROR "+error.message+"\n");});
    let writes=0,reads=0,ended=scenario==="initial",asked=0;
    await page.route("https://privacy.fixture/**",async route=>{
     const request=route.request(),address=new URL(request.url());
     if(address.pathname==="/api/operations/auth/screen-lock"){
      asked++;
      return route.fulfill({json:ended?{state:"ended"}:{state:"active",person:"staff-1",tag:"tag-1",expiresIn:3600,endsIn:36000}});
     }
     if(!address.pathname.startsWith("/api/privacy/proxy/"))return route.fulfill({contentType:"text/html",body:"<!doctype html><main></main>"});
     if(request.method()==="POST"){
      writes++;
      if(scenario==="governance"||scenario==="command"){ended=true;return route.fulfill({status:401,contentType:"text/plain",body:"Expired"});}
      return route.fulfill({status:403,json:{error:"permission_denied"}});
     }
     reads++;
     if(scenario==="initial")return route.fulfill({status:401,json:{error:"identity_required"}});
     if(writes&&scenario==="read-denied")return route.fulfill({status:403,json:{error:"permission_denied"}});
     if(address.pathname.endsWith("/retention-policies"))return route.fulfill({json:[{id:synthetic,status:"DRAFT",record_class:"PRIVATE_MARKER",retention_days:7,version:1}]});
     return route.fulfill({json:[{id:synthetic,subject_ref:synthetic,status:"PROPOSED",purpose:"PRIVATE_MARKER",version:1,created_at:"2026-11-29T00:00:00Z"}]});
    });
    const screen=scenario==="governance"?"M32-S05":"M32-S03";
    await page.goto("https://privacy.fixture/workforce/clinical/"+screen);
    await page.addScriptTag({path:bundle});
    const again=page.locator('[data-session-notice="ended"]').getByRole("link");
    if(scenario!=="initial"){
     await page.getByRole("table").first().waitFor();
     assert.equal(await again.count(),0);
     if(scenario==="governance"){
      await page.locator("#gov-tab-policies").click();
      await page.getByRole("cell",{name:"Private marker",exact:true}).waitFor();
      await page.getByRole("row").last().getByRole("button").click();
      await page.getByRole("dialog").getByRole("button").last().click();
     }else{
      await page.getByRole("table").getByRole("button").first().click();
      // The chosen record opens as a list of facts under the table.
      await page.locator("dl").getByText("Private marker").first().waitFor();
      await page.getByRole("button",{name:locale==="fr"?/expirées/i:/mark expired directives/i}).click();
      await page.getByRole("dialog").getByRole("button").last().click();
     }
    }
    if(scenario==="write-denied"){
     await page.waitForFunction(()=>document.querySelector("table")&&document.querySelector(".form-error"));
     assert.ok(reads>=2);
     assert.equal(await page.getByRole("table").count(),1);
    }else if(scenario==="read-denied"){
     await page.locator('[data-kind="denied"]').waitFor();
     assert.equal(await page.getByRole("table").count(),0);
     assert.equal(await page.locator("dl").count(),0);
    }else if(scenario!=="initial"){
     // The sign-in ended on an open page: a visible link signs in again in a new tab, the refusal is said, and what was open stays.
     await again.waitFor();
     assert.equal(await again.getAttribute("href"),"/login?lang="+locale);
     assert.equal(await again.getAttribute("target"),"_blank");
     await page.locator(".form-error").first().waitFor();
     assert.ok(asked>=1,"the server was asked whether the sign-in has ended");
     assert.equal(await page.getByRole("table").count(),1);
     assert.equal(await page.locator('[data-kind="login"]').count(),0);
     assert.equal(await page.getByText("PRIVATE_MARKER",{exact:true}).count(),0);
    }else{
     const login=page.locator('[data-kind="login"]').getByRole("link");
     await login.waitFor();
     assert.equal(await login.getAttribute("href"),"/login?workspace=operations&lang="+locale);
     assert.equal(await page.locator("form,table,dl,details,[role=tablist]").count(),0);
     assert.equal(await page.getByText("PRIVATE_MARKER",{exact:true}).count(),0);
    }
    assert.equal(writes,scenario==="initial"?0:1);
    assert.deepEqual(errors,[]);
    process.stdout.write("PASS "+locale+" "+scenario+"\n");
   }finally{await context.close();}
  }
 }
}finally{await browser?.close();await rm(temporary,{recursive:true,force:true});}
