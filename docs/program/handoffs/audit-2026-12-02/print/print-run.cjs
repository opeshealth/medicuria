const fs = require("node:fs"), path = require("node:path");
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const base="https://web-synthetic.test:13443", out=__dirname;
const rows=[], errors=[], pages=[];
const codes=Array.from({length:18},(_,i)=>"P"+String(i+1).padStart(2,"0"));
const options={headless:true,executablePath:process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe"};
async function groups(items,workers,fn){let i=0; await Promise.all(Array.from({length:workers},async()=>{while(i<items.length){const x=items[i++];try{await fn(x)}catch(e){errors.push({target:x,message:String(e.message).slice(0,350)});}}}));}
(async()=>{const browser=await chromium.launch(options);
try{
const ctx=await browser.newContext({viewport:{width:390,height:844},locale:"en-CA"});
// All document samples are public. Refuse site mutations during the sample/download audit.
await ctx.route("**/*",route=>["GET","HEAD","OPTIONS"].includes(route.request().method())?route.continue():route.abort());
await groups(codes,3,async code=>{
  const p=await ctx.newPage();try{
   const main=await p.goto(base+"/ui/printables/"+code,{waitUntil:"domcontentloaded",timeout:60000}); await p.locator(".syn-doc-sheet").waitFor();
   for(const lang of ["en","fr"]){
    await p.emulateMedia({media:"screen"}); if(lang==="fr"){for(let attempt=0;attempt<3;attempt++){await p.getByRole("button",{name:"Français"}).click();try{await p.waitForFunction(()=>document.querySelector(".syn-doc-status-badge")?.textContent.includes("NON VALIDE"),null,{timeout:3500});break;}catch(e){if(attempt===2)throw e;}}}
    const obs=await p.evaluate(()=>({title:document.querySelector(".syn-doc-heading h1")?.textContent,field:document.querySelector(".syn-doc-field span")?.textContent,signer:document.querySelector(".syn-doc-signer strong")?.textContent,notice:document.querySelector(".syn-doc-release-notice p")?.textContent,media:document.querySelector(".syn-doc-sheet")?.getAttribute("data-media"),badge:document.querySelector(".syn-doc-status-badge")?.textContent,width:innerWidth,scrollWidth:document.documentElement.scrollWidth}));
    await p.emulateMedia({media:"print"});const toolbarPrinted=await p.locator(".syn-doc-toolbar").isVisible(); const bytes=await p.pdf({format:"A4",preferCSSPageSize:true,printBackground:true,path:path.join(out,code+"-"+lang+".pdf")});
    rows.push({code,lang,route:"structured",status:main?.status(),...obs,toolbarPrinted,bytes:bytes.length});
   }
   await p.emulateMedia({media:"screen"}); const alt=await p.goto(base+"/documents/"+code+"?lang=fr",{waitUntil:"domcontentloaded",timeout:60000});const title=await p.locator("h1").first().innerText(); await p.emulateMedia({media:"print"}); const b=await p.pdf({format:"A4",preferCSSPageSize:true,printBackground:true,path:path.join(out,code+"-alt.pdf")});rows.push({code,route:"alternate",lang:"fr-request",title,status:alt?.status(),bytes:b.length});
  } finally{await p.close();}
});
const p=await ctx.newPage();
for(const route of ["/hospital-documents?lang=fr","/ui/printables?lang=fr","/documents?lang=fr","/portal/documents?lang=fr","/ui/catalog","/ui/catalog/components","/ui/catalog/workflows","/workforce/printables/P08","/workforce/printables/P08?ref=11111111-1111-4111-8111-111111111111"]){
 const r=await p.goto(base+route,{waitUntil:"domcontentloaded"});await p.waitForTimeout(120);const row=await p.evaluate(()=>({heading:document.querySelector("h1")?.textContent,summary:document.querySelector("[role=status]")?.textContent,alert:document.querySelector("[role=alert]")?.textContent,width:innerWidth,scrollWidth:document.documentElement.scrollWidth,lang:document.documentElement.lang,route:location.pathname})); pages.push({requested:route,http:r?.status(),...row});
 if(route.startsWith("/hospital-documents")){await p.getByRole("searchbox").fill("P03");await p.waitForFunction(()=>document.querySelector(".syn-unified-results")?.textContent.includes("1 matching"));pages.push({test:"library-search",status:await p.locator(".syn-unified-results").innerText(),ids:await p.locator(".syn-unified-card code").allTextContents()});}
}
await ctx.close();}finally{await browser.close();fs.writeFileSync(path.join(out,"print-obs.json"),JSON.stringify({rows:rows.sort((a,b)=>a.code.localeCompare(b.code)),pages,errors},null,2));console.log("PDF samples",rows.length,"auxiliary observations",pages.length,"errors",errors.length,errors);}})().catch(e=>{console.error(e);process.exitCode=1});
