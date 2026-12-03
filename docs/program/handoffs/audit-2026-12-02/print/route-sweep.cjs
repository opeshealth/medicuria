const fs=require("node:fs"),path=require("node:path"),{chromium}=require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const root=process.cwd(),app=path.join(root,"apps/web/app"),dir=__dirname,base="https://web-synthetic.test:13443";
const json=p=>JSON.parse(fs.readFileSync(path.join(root,p),"utf8")), scr=json("registers/canonical-screens.json").screen_register,ops=json("apps/web/lib/operations-screen-catalog.json").modules, mort=json("apps/web/lib/mortuary-screen-catalog.json").screens;
const docs=fs.readdirSync(path.join(app,"ui/printables")).filter(p=>/^catalog-.+\.json$/.test(p)).flatMap(p=>json("apps/web/app/ui/printables/"+p));
const alt=json("registers/hospital-document-template-catalog-v1.json").templates;
const mappings={"access-admin":"M33",audit:"M34","blood-bank":"M15",devices:"M36",insurance:"M20",integrations:"M35",privacy:"M32",referrals:"M16",scheduling:"M02",specialties:"M17"};
const rows=new Map();
function add(f,r){if(!rows.has(r))rows.set(r,{page:f,route:r})}
function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const abs=path.join(d,e.name);if(e.isDirectory())walk(abs);else if(e.name==="page.tsx"){
 const f="/"+path.relative(app,d).split(path.sep).join("/");if(f.startsWith("/workforce/clinical"))continue;
 if(!f.includes("["))add(f,f);else if(f==="/ui/catalog/[screenId]")scr.forEach(s=>add(f,"/ui/catalog/"+s.id));
 else if(f==="/documents/[templateId]")alt.forEach(x=>add(f,"/documents/"+x.id));
 else if(f==="/ui/printables/[templateId]")docs.forEach(x=>add(f,"/ui/printables/"+x.id));
 else if(f==="/portal/documents/[docId]")alt.filter(x=>x.id.startsWith("DOC-M18-")).forEach(x=>add(f,"/portal/documents/"+x.id));
 else if(f==="/workforce/printables/[code]")["P01","P02","P08","P09","P13","P14"].forEach(x=>add(f,"/workforce/printables/"+x));
 else if(f==="/workforce/operations/[module]")ops.forEach(x=>add(f,"/workforce/operations/"+x.id));
 else if(f==="/workforce/operations/[module]/[screen]"){for(const m of ops)for(const s of m.screens)add(f,"/workforce/operations/"+m.id+"/"+s.id);for(const s of mort)add(f,"/workforce/operations/M27/"+s.id);}
 else {const section=f.split("/")[2],m=mappings[section];if(!m)throw Error("Unknown pattern "+f);let s=scr.filter(x=>x.module===m);if(section==="specialties")s=s.filter(x=>/^M17-S0[1-4]$/.test(x.id));s.forEach(x=>add(f,f.replace("[screen]",x.id)));}
}}}
walk(app);
(async()=>{const browser=await chromium.launch({headless:true,channel:"chrome"});const ctx=await browser.newContext({viewport:{width:390,height:844}});const out=[];
try{const page=await ctx.newPage();await page.goto(base+"/api/operations/auth/start",{waitUntil:"domcontentloaded"});const btn=page.locator('button[data-persona="registrar"]');await btn.waitFor({state:"attached",timeout:15000});if(!await btn.isVisible())await page.locator("details").filter({has:btn}).locator("summary").click();await Promise.all([page.waitForURL(u=>u.origin===base&&u.pathname.startsWith("/workforce"),{timeout:45000}),btn.click()]);await ctx.route("**/*",r=>["GET","HEAD","OPTIONS"].includes(r.request().method())?r.continue():r.abort());
const all=[...rows.values()];for(let i=0;i<all.length;i+=32){const batch=all.slice(i,i+32); const part=await page.evaluate(async jobs=>{const results=[];let j=0;
 async function doWork(){while(j<jobs.length){const job=jobs[j++];try{const r=await fetch(job.route,{method:"GET",redirect:"follow",credentials:"same-origin",headers:{Accept:"text/html"},signal:AbortSignal.timeout(20000)});const html=await r.text();const doc=new DOMParser().parseFromString(html,"text/html");const final=new URL(r.url).pathname;results.push({...job,http:r.status,final,meta:doc.querySelector('meta[http-equiv="refresh"]')?.getAttribute("content")??null,heading:(doc.querySelector("h1")?.textContent||"").slice(0,110),fallback:!!doc.querySelector(".syn-route-lang"),sample:!!doc.querySelector(".syn-doc-status-badge,.syn-doc-sample-ribbon"),template:doc.querySelector("[data-print-code]")?.getAttribute("data-print-code")||doc.querySelector("[data-template-id]")?.getAttribute("data-template-id")||null});}catch(e){results.push({...job,error:String(e.message).slice(0,180)})}}}
 await Promise.all([doWork(),doWork(),doWork()]);return results;},batch);out.push(...part);if(i%160===0)console.log("examined",out.length,"/",all.length);}
}finally{await browser.close();fs.writeFileSync(path.join(dir,"loose-routes.json"),JSON.stringify(out,null,1));console.log("Routes",out.length,"source patterns",new Set(out.map(x=>x.page)).size,"HTTP distribution",out.reduce((a,x)=>(a[x.http||"ERR"]=(a[x.http||"ERR"]||0)+1,a),{}));}})().catch(e=>{console.error(e.message);process.exitCode=1});
