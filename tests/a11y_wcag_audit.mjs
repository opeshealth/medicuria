// WCAG 2.2 AA browser audit (automated subset) for the web screens of M01-M06 and M21-M27.
//
//   cd tests/a11y && npm ci          (pins axe-core 4.10.2 + playwright-core 1.56.1; not a root workspace)
//   npm run build --workspace apps/web && (cd apps/web && ../../node_modules/.bin/next start --port 3000) &
//   node tests/a11y_wcag_audit.mjs
//
// Env: A11Y_BASE (default http://127.0.0.1:3000), A11Y_OUT (default ./a11y-evidence),
//      A11Y_CHROME (explicit browser path), A11Y_ROUTES (comma list of substrings; a trailing $ means exact path), A11Y_WIDTHS (default 320,768,1280), A11Y_SHARD ("i/n" to split routes across processes),
//      A11Y_STRICT=1 (exit 1 when violations remain; default is report-only / non-gating),
//      A11Y_REQUIRE_BROWSER=1 (fail instead of skip when no Chrome/Chromium is found; implied when CI or GITHUB_ACTIONS is set),
//      A11Y_ALLOW_SKIP=1 (explicit opt-out: skip with exit 0 even in CI).
// In CI a missing browser or missing audit dependency is a FAILURE (exit 1): an audit that did not run is not a pass.
// On a developer machine (no CI variable) the script still skips with exit 0 and a clear message.
// Automated checks cannot prove WCAG conformance: see docs/certification/WCAG_AUDIT_2026-11-08.md.
import {existsSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {dirname,resolve} from "node:path";
import {fileURLToPath} from "node:url";

const here=dirname(fileURLToPath(import.meta.url));
const root=resolve(here,"..");
const base=(process.env.A11Y_BASE||"http://127.0.0.1:3000").replace(/\/$/,"");
const out=resolve(process.env.A11Y_OUT||"a11y-evidence");
const widths=(process.env.A11Y_WIDTHS||"320,768,1280").split(",").map(Number);
const strict=process.env.A11Y_STRICT==="1";

function findChrome(){
 const c=[process.env.A11Y_CHROME,process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe","C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/usr/bin/google-chrome","/usr/bin/google-chrome-stable","/usr/bin/chromium","/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].filter(Boolean);
 return c.find(p=>existsSync(p));
}
function skip(msg){
 const inCi=process.env.GITHUB_ACTIONS==="true"||(!!process.env.CI&&process.env.CI!=="false"&&process.env.CI!=="0");
 const mustRun=(inCi||process.env.A11Y_REQUIRE_BROWSER==="1")&&process.env.A11Y_ALLOW_SKIP!=="1";
 if(mustRun){console.error("A11Y-AUDIT FAILED (did not run): "+msg);process.exit(1);}
 console.log("A11Y-AUDIT SKIPPED: "+msg);
 process.exit(0);
}
const req=createRequire(resolve(here,"a11y","package.json"));
let chromium,axeSource;
try{
 ({chromium}=req("playwright-core"));
 axeSource=readFileSync(req.resolve("axe-core/axe.min.js"),"utf8");
}catch(e){skip("dependencies missing (run `npm ci` in tests/a11y): "+e.message);}
let chrome=findChrome();
if(!chrome){try{const pw=chromium.executablePath();if(pw&&existsSync(pw))chrome=pw;}catch{/* playwright browser not installed */}}
if(!chrome)skip("no Chrome/Chromium/Edge executable found (set A11Y_CHROME).");

// ---- route list: canonical screens of the owned modules + native non-canonical roots ----
const reg=JSON.parse(readFileSync(resolve(root,"registers/screen-routes.json"),"utf8"));
const owned=/^M(0[1-6]|2[1-7])$/;
const routes=[
 ...reg.screens.filter(s=>owned.test(s.module)).map(s=>({id:s.screen_id,path:s.route,module:s.module})),
 ...["/workforce/clinical","/workforce/patients/new","/workforce/scheduling","/workforce/operations","/workforce/nutrition",
  "/workforce/nutrition/orders","/workforce/nutrition/worklist","/workforce/nutrition/production","/workforce/nutrition/delivery",
  "/workforce/mortuary"].map(p=>({id:p,path:p,module:"ROOT"}))
];
const filter=(process.env.A11Y_ROUTES||"").split(",").filter(Boolean);
let selected=filter.length?routes.filter(r=>filter.some(f=>f.endsWith("$")?r.path===f.slice(0,-1):r.path.includes(f))):routes;
const [shardI,shardN]=(process.env.A11Y_SHARD||"0/1").split("/").map(Number);
selected=selected.filter((_,i)=>i%shardN===shardI);

const INTERACTIVE='a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],[tabindex]:not([tabindex="-1"])';

async function activateFrench(page){
 // Per-screen language switches are local component state; find any FR control generically.
 return page.evaluate(()=>{
  const vis=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=="hidden"&&s.display!=="none"};
  for(const e of document.querySelectorAll("button,[role=tab],[role=radio],a")){
   const t=(e.getAttribute("aria-label")||e.textContent||"").trim();
   if(/^(FR|Fran[cç]ais|French)$/i.test(t)&&vis(e)){e.click();return "button:"+t;}
  }
  for(const s of document.querySelectorAll("select")){
   const o=[...s.options].find(x=>/^(fr|fran[cç]ais)$/i.test(x.value)||/^fran[cç]ais$/i.test(x.text.trim()));
   if(o){const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set;set.call(s,o.value);s.dispatchEvent(new Event("change",{bubbles:true}));return "select";}
  }
  // Individual workstation controls take precedence. The shared header's descriptive accessible name varies by locale.
  for(const button of document.querySelectorAll("header button[aria-pressed]")){
   if(button.textContent.trim()==="FR"&&vis(button)){button.click();return "shell:"+button.getAttribute("aria-label");}
  }
  return null;
 });
}

async function structural(page){
 return page.evaluate((INTERACTIVE)=>{
  const vis=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=="hidden"&&s.display!=="none"};
  const f=[];
  const lang=document.documentElement.lang;
  if(!/^[a-z]{2}(-[A-Za-z]+)?$/.test(lang))f.push({rule:"html-lang",detail:"lang="+JSON.stringify(lang)});
  const mains=document.querySelectorAll("main,[role=main]").length;
  if(mains!==1)f.push({rule:"landmark-main-count",detail:String(mains)});
  const h1=document.querySelectorAll("h1").length;
  if(h1!==1)f.push({rule:"h1-count",detail:String(h1)});
  if(!document.title.trim())f.push({rule:"document-title",detail:"empty"});
  // async status carriers without live region
  for(const e of document.querySelectorAll("[data-clinical-read-status],[data-triage-queue-status],[data-status],[data-loading]")){
   const live=e.closest("[aria-live],[role=status],[role=alert],[role=log]");
   if(!live&&vis(e))f.push({rule:"status-without-live-region",detail:e.outerHTML.slice(0,120)});
  }
  // target size 2.5.8 (24x24 CSS px, exempt when 24px circle around centre touches no other target)
  const targets=[...document.querySelectorAll(INTERACTIVE)].filter(e=>vis(e)&&!e.disabled&&getComputedStyle(e).pointerEvents!=="none");
  const rects=targets.map(e=>e.getBoundingClientRect());
  targets.forEach((e,i)=>{
   const r=rects[i];
   if(r.width>=24&&r.height>=24)return;
   if(e.tagName==="A"&&getComputedStyle(e).display==="inline"&&e.closest("p,li,span,td"))return; // inline-in-text exception
   const cx=r.left+r.width/2,cy=r.top+r.height/2;
   const clash=rects.some((o,j)=>{if(j===i)return false;
    const dx=Math.max(o.left-cx,0,cx-o.right),dy=Math.max(o.top-cy,0,cy-o.bottom);return Math.hypot(dx,dy)<12;});
   if(clash||Math.min(r.width,r.height)<12)f.push({rule:"target-size-24",detail:`${Math.round(r.width)}x${Math.round(r.height)} ${e.tagName.toLowerCase()} "${(e.getAttribute("aria-label")||e.textContent||e.name||"").trim().slice(0,40)}"`});
  });
  // horizontal scroll (reflow 1.4.10)
  const d=document.documentElement;
  if(d.scrollWidth>innerWidth+1)f.push({rule:"reflow-horizontal-scroll",detail:`scrollWidth ${d.scrollWidth} > ${innerWidth}`});
  return {f,focusable:targets.length,live:document.querySelectorAll("[aria-live],[role=status],[role=alert],[role=log]").length};
 },INTERACTIVE);
}

async function keyboard(page){
 const found=[];const seen=new Set();let trap=null;
 await page.evaluate(()=>{document.activeElement&&document.activeElement.blur&&document.activeElement.blur();window.scrollTo(0,0);});
 const total=await page.evaluate((I)=>[...document.querySelectorAll(I)].filter(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=="hidden"&&!e.disabled}).length,INTERACTIVE);
 const limit=Math.min(total+15,400);
 let last="",stuck=0;
 for(let i=0;i<limit;i++){
  await page.keyboard.press("Tab");
  const info=await page.evaluate(()=>{
   const e=document.activeElement;if(!e||e===document.body||e===document.documentElement)return {body:true};
   const r=e.getBoundingClientRect(),s=getComputedStyle(e);
   window.__a11yN=window.__a11yN||0;if(!e.hasAttribute("data-a11y-id"))e.setAttribute("data-a11y-id",String(++window.__a11yN));const key=e.getAttribute("data-a11y-id");
   const outline=s.outlineStyle!=="none"&&parseFloat(s.outlineWidth)>0;
   const shadow=s.boxShadow!=="none";
   // focus not obscured (2.4.11): element at the centre of the focused control must be it or a descendant/ancestor
   e.scrollIntoView({block:"nearest",inline:"nearest"});
   const r2=e.getBoundingClientRect();
   const hit=document.elementFromPoint(Math.min(Math.max(r2.left+r2.width/2,0),innerWidth-1),Math.min(Math.max(r2.top+r2.height/2,0),innerHeight-1));
   const obscured=!!hit&&!(e===hit||e.contains(hit)||hit.contains(e));
   const name=(e.getAttribute("aria-label")||e.getAttribute("aria-labelledby")||e.labels&&e.labels.length||e.textContent||e.getAttribute("title")||e.getAttribute("alt")||"").toString().trim();
   return {key,tag:e.tagName.toLowerCase(),outline,shadow,obscured,name:!!name,
    desc:e.tagName.toLowerCase()+(e.id?"#"+e.id:"")+" \""+(e.getAttribute("aria-label")||e.textContent||"").trim().slice(0,40)+"\"",
    fv:e.matches(":focus-visible"),multi:/^(date|time|datetime-local|month|week)$/.test(e.type||"")};
  });
  if(info.body){ if(i>0&&seen.size>0){break;} continue; } // wrapped out of document to browser chrome: cycle complete
  if(info.key===last){stuck++;if(stuck>=(info.multi?8:3)){trap=info.desc;break;}}else stuck=0;
  last=info.key;
  if(seen.has(info.key)&&info.key!==last){break;} // wrapped to start without leaving document
  seen.add(info.key);found.push(info);
 }
 const f=[];
 if(trap)f.push({rule:"keyboard-trap",detail:trap});
 for(const e of found){
  if(!e.outline&&!e.shadow&&!(e.multi&&!e.fv))f.push({rule:"focus-visible",detail:e.desc});
  if(e.obscured)f.push({rule:"focus-not-obscured",detail:e.desc});
  if(!e.name&&!["input","select","textarea"].includes(e.tag))f.push({rule:"focus-no-name",detail:e.desc});
 }
 const reached=found.length;
 if(reached<total&&!trap)f.push({rule:"tab-reach",detail:`reached ${reached} of ${total} visible interactive elements`});
 return {f,reached,total};
}

mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:chrome,headless:true,args:["--no-sandbox"]});
const results=[];
try{
 for(const route of selected){
  for(const width of widths){
   for(const locale of ["en","fr"]){
    const ctx=await browser.newContext({viewport:{width,height:900},locale:locale==="fr"?"fr-FR":"en-GB"});
    const page=await ctx.newPage();
    const rec={route:route.path,module:route.module,width,locale,status:null,frSwitch:null,violations:[],keyboard:null,error:null};
    try{
     const resp=await page.goto(base+route.path,{waitUntil:"load",timeout:30000});
     await page.waitForTimeout(600);
     rec.status=resp?resp.status():null;
     if(locale==="fr"){rec.frSwitch=await activateFrench(page);await page.waitForTimeout(250);}
     await page.addScriptTag({content:axeSource});
     const axe=await page.evaluate(async()=>await window.axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]},resultTypes:["violations"]}));
     for(const v of axe.violations)for(const n of v.nodes)rec.violations.push({source:"axe",rule:v.id,impact:v.impact,detail:n.target.join(" ")+" :: "+(n.failureSummary||"").split("\n")[1]?.trim()});
     const s=await structural(page);
     for(const x of s.f)rec.violations.push({source:"structural",...x});
     rec.live=s.live;rec.title=await page.title();
     rec.focusable=s.focusable;
     rec.landingPath=new URL(page.url()).pathname;
     rec.language=await page.evaluate(()=>({
      document:document.documentElement.lang,
      main:[...document.querySelectorAll("main")].map(e=>e.closest("[lang]")?.lang||""),
     }));
     if(locale==="fr"){
      if(!rec.frSwitch)rec.violations.push({source:"structural",rule:"fr-control-unobserved",detail:"No visible French language control was observed"});
      if(rec.language.document!=="fr"||rec.language.main.some(lang=>lang!=="fr")){
       rec.violations.push({source:"structural",rule:"fr-lang-attribute",detail:"Expected French document and main landmarks: "+JSON.stringify(rec.language)});
      }
     }
     const k=await keyboard(page);
     rec.keyboard={reached:k.reached,total:k.total};
     for(const x of k.f)rec.violations.push({source:"keyboard",...x});
    }catch(e){rec.error=String(e).slice(0,300);}
    await ctx.close();
    results.push(rec);
   }
  }
  const last=results.filter(r=>r.route===route.path);
  console.log(route.path.padEnd(38),last.map(r=>`${r.width}${r.locale}:${r.error?"ERR":r.violations.length}`).join(" "));
 }
}finally{await browser.close();}

const total=results.reduce((n,r)=>n+r.violations.length,0);
const byRule={};
for(const r of results)for(const v of r.violations){const k=v.source+":"+v.rule;(byRule[k]??={count:0,routes:new Set()});byRule[k].count++;byRule[k].routes.add(r.route);}
const summary=Object.fromEntries(Object.entries(byRule).map(([k,v])=>[k,{count:v.count,routes:[...v.routes]}]));
writeFileSync(resolve(out,"a11y-results"+(shardN>1?"-"+shardI:"")+".json"),JSON.stringify({base,chrome,widths,axe:"4.10.2",generated:new Date().toISOString(),pages:results.length,totalViolations:total,summary,results},null,1));
console.log(`\nA11Y-AUDIT: ${results.length} page-states, ${total} findings, ${results.filter(r=>r.error).length} errors -> ${resolve(out,"a11y-results"+(shardN>1?"-"+shardI:"")+".json")}`);
for(const [k,v] of Object.entries(summary))console.log(" ",k.padEnd(40),v.count,"on",v.routes.length,"routes");
process.exit(strict&&(total>0||results.some(r=>r.error))?1:0);
