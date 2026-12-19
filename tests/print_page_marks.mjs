// Renders sample and preview documents to PDF and reads every physical page on its own, as a detached sheet would be read.
// Needs a running web UI, Chromium and poppler's pdftotext. CHROME_PATH / PLAYWRIGHT_CORE_PATH select local installs.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";

const local=process.env.PLAYWRIGHT_CORE_PATH;
const engine=await import(local?pathToFileURL(local).href:"playwright");
const chromium=engine.chromium??engine.default.chromium;
const base=process.env.MEDICURIA_PRINT_BASE_URL||"http://127.0.0.1:3000";
const out=process.env.MEDICURIA_PRINT_MARKS_DIR||"/tmp/medicuria-print-marks";
mkdirSync(out,{recursive:true});
const fr=JSON.parse(readFileSync(new URL("../apps/web/components/print-marks/print-fr.json",import.meta.url),"utf8"));
const same=new Set(Object.keys(fr).filter(k=>fr[k]===k));
const codes=Array.from({length:18},(_,i)=>"P"+String(i+1).padStart(2,"0"));
const failures=[],files=[];
const flat=s=>s.replace(/\s+/g," ");

// Staff never see screen or template codes (formReference hides P01-P18), so a page's identity is the document title the mark
// prints, read from the rendered mark; the code still counts where a template shows one.
function inspect(name,id,title){
 const text=execFileSync(process.env.PDFTOTEXT||"pdftotext",["-enc","UTF-8",resolve(out,name+".pdf"),"-"],{encoding:"utf8"});
 const pages=text.split("\f").slice(0,-1).map(flat);
 pages.forEach((p,i)=>{
  const missing=[];
  if(!/NOT VALID/.test(p))missing.push("english-marker");
  if(!/NON VALIDE/.test(p))missing.push("french-marker");
  if(!new RegExp("\\b"+id+"\\b").test(p)&&!(title&&p.includes(title)))missing.push("identity");
  if(!p.includes("Page "+(i+1)+" / "+pages.length))missing.push("page-x-of-y");
  if(missing.length)failures.push({name,page:i+1,of:pages.length,missing});
 });
 files.push({name,pages:pages.length});
 return pages.length;
}
// Background graphics stay off: the marker must survive a plain monochrome print.
async function print(page,name,id){
 await page.emulateMedia({media:"print"});
 const ink=await page.evaluate(()=>{const m=document.querySelector(".print-mark");if(!m)return null;const s=getComputedStyle(m),b=getComputedStyle(m.firstElementChild);return [s.color,s.display,b.borderTopStyle].join("|");});
 if(ink!=="rgb(0, 0, 0)|table-header-group|solid")failures.push({name,issue:"monochrome-mark",ink});
 const title=await page.evaluate(()=>{const s=document.querySelector(".print-mark>div>span:last-child");return s?s.textContent.replace(/\s+/g," ").trim():null;});
 await page.pdf({path:resolve(out,name+".pdf"),preferCSSPageSize:true,printBackground:false,format:"A4"});
 await page.emulateMedia({media:"screen"});
 return inspect(name,id,title);
}
const labels=page=>page.evaluate(()=>["h2",".syn-doc-field>span",".syn-doc-check-row span","th",".syn-doc-signer strong",".syn-doc-release-notice p",".syn-doc-proof-hint"]
 .flatMap(q=>[...document.querySelectorAll(".syn-doc-sheet "+q)].map(e=>e.textContent.trim())));
async function french(page){
 await page.getByRole("button",{name:"Français"}).click();
 await page.waitForFunction(()=>document.querySelector(".syn-doc-status-badge").textContent.includes("NON VALIDE"));
}

const browser=await chromium.launch({headless:true,args:["--no-sandbox"],executablePath:process.env.CHROME_PATH||undefined});
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 // Blank sample readiness is its rendered mark and loaded fonts, not an unrelated facility-profile request or link prefetch.
 // This suite does not verify a commissioned facility-profile service.
 const open=async path=>{
  await page.emulateMedia({media:"screen"});
  const r=await page.goto(base+path,{waitUntil:"domcontentloaded"});assert.equal(r.status(),200,path);
  await page.locator(".print-mark").waitFor({state:"attached"});
  // The installed shell persists the chosen language. Start each EN/FR comparison explicitly in English.
  if(path.startsWith("/ui/printables/")){await page.getByRole("button",{name:"English",exact:true}).click();await page.waitForFunction(()=>document.querySelector(".syn-doc-sheet")?.getAttribute("lang")==="en");}
  await page.evaluate(()=>document.fonts.ready);
 };
 for(const id of codes){
  await open("/ui/printables/"+id);
  const before=await labels(page);
  await print(page,id+"-en",id);
  await french(page);
  const after=await labels(page);
  const kept=before.filter((e,i)=>e&&e===after[i]&&!same.has(e));
  if(before.length!==after.length||kept.length)failures.push({name:id+"-fr",issue:"english-text-in-french",kept});
  await print(page,id+"-fr",id);
  await open("/documents/"+id);
  await print(page,id+"-documents",id);
 }
 // Long records: the mark must follow the overflow on landscape, portrait and 80 mm receipt paper.
 for(const id of ["P06","P10","P11"]){
  await open("/ui/printables/"+id);
  await french(page);
  await page.evaluate(()=>{const b=document.querySelector(".syn-doc-record-table tbody"),r=b.rows[0];for(let i=0;i<150;i++)b.append(r.cloneNode(true));});
  assert.ok(await print(page,id+"-fr-overflow",id)>=6,id+" overflow");
 }
 // DOC-M18-01 is no longer checked here: the public blank hospital forms (/portal/documents/*) are empty paper a patient
 // prints and fills by hand, never an issued or preview document, so they carry no "SAMPLE · NOT VALID" mark by design.
}finally{await browser.close();}
const pages=files.reduce((n,f)=>n+f.pages,0);
writeFileSync(resolve(out,"print-page-marks.json"),JSON.stringify({files,pages,failures},null,2)+"\n");
console.log(JSON.stringify({documents:files.length,pages,pagesWithMissingMarks:failures.filter(f=>f.page).length,failures:failures.length,examples:failures.slice(0,8)},null,1));
assert.equal(failures.length,0,"See print-page-marks.json");
