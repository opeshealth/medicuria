// The one print engine in a real browser (owner, 27 December 2026: "one universal print and print preview that works everywhere").
// The real preview is opened with a receipt, a bill, a laboratory result, a prescription, a long list and a wide report, in English and in French. The sheets in
// its frame are then printed to PDF. Proved for each: nothing is wider or longer than its sheet, no row is cut or lost, the column headings stand on every
// sheet, each sheet has its number, and the PDF has exactly the sheets of the preview.
// Pictures of the window and the PDF files go to MEDICURIA_UI_ARTIFACT_DIR (or are not kept).
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,mkdir,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const require=createRequire(path.join(root,"package.json"));
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-one-print-"));
const where=name=>path.dirname(require.resolve(name+"/package.json",{paths:[path.join(root,"apps/web")]}));
const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),entry=path.join(temporary,"entry.tsx");
await writeFile(loader,'const ts=require('+JSON.stringify(require.resolve("typescript"))+');module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;};');
await writeFile(css,`module.exports=function(source){
 const names={},file=this.resourcePath.replace(/^.*[\\\\/]|\\W/g,"")+"_",text=this.resourcePath.endsWith(".module.css")?source.replace(/:global\\(((?:[^()]|\\([^()]*\\))*)\\)/g,(m,g)=>g.replace(/\\./g,"\\u0001")).replace(/\\.([A-Za-z_][\\w-]*)/g,(m,n)=>{names[n]=file+n;return "."+names[n];}).replace(/\\u0001/g,"."):source;
 return "const style=document.createElement('style');style.textContent="+JSON.stringify(text)+";document.head.append(style);export default new Proxy("+JSON.stringify(names)+",{get:(o,k)=>o[k]??String(k)});";
};`);
const at=p=>JSON.stringify(path.join(root,"apps/web",p));
await writeFile(entry,`
import ${JSON.stringify(path.join(root,"packages/ux-core/src/action-colors.css"))};
import ${at("app/globals.css")};
import {printDocument,PrintPreview} from ${at("components/print/PrintPreview.tsx")};
import {docFromLetterhead,docFromList,docFromReport,docFromSections} from ${at("components/print/print-adapters.ts")};
import {inBoth} from ${at("components/print/print-doc.ts")};
import {installPagePrintReleases} from ${at("components/print/print-release.ts")};
installPagePrintReleases();
import {createElement} from "react";import {createRoot} from "react-dom/client";import {PaperColours} from ${at("components/facility-configuration/control-panel/PaperColours.tsx")};
import {testPage} from ${at("components/print/print-test-page.ts")};
import {DOCS} from ${JSON.stringify(path.join(root,"tests/support/print-samples.mjs"))};
const q=new URLSearchParams(location.search),lang=q.get("lang")==="fr"?"fr":"en";
document.documentElement.lang=lang;
const tools={docFromLetterhead,docFromList,docFromReport,docFromSections,testPage,inBoth};
if(q.get("what")==="settings")createRoot(document.getElementById("root")).render(createElement("div",{style:{padding:"16px"}},createElement(PaperColours,{locale:lang})));else{document.getElementById("root").innerHTML="<main><h1>THE PAGE BEHIND</h1><button id=go>Print</button></main>";
document.getElementById("go").onclick=()=>printDocument(DOCS[q.get("what")](lang,tools),lang,{onPrinted:r=>{window.printed=(window.printed??[]).concat([r]);}});
document.getElementById("go").focus();document.getElementById("go").click();}
`);
await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css},{test:/\.m?js$/,resolve:{fullySpecified:false}}]},
 resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules"),path.join(root,"apps/web/node_modules"),"node_modules"],alias:{react:where("react"),"react-dom":where("react-dom")}},devtool:false,performance:{hints:false}},
 (error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
const bundle=await readFile(path.join(temporary,"bundle.js"),"utf8"),font=await readFile(path.join(root,"apps/web/public/fonts/inter/InterVariable.woff2"));
const PAGE='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hospital page</title></head><body style="margin:0"><div id="root"></div><script>process={env:{NODE_ENV:"development"}}</script><script src="bundle.js"></script></body></html>';
const PROFILE={configured:true,version:3,timeZone:"Africa/Douala",values:{hospitalName:"Hôpital Synthétique de Démonstration",city:"Douala",address:"Akwa Nord, Douala, Cameroun",phone:"+237 600 00 00 00",email:"contact@hopital.example",openingHours:"Ouvert 24h/24",
 taxNumber:"M0000000000",authorisationNumber:"AUT-0000",defaultLanguage:"en",defaultCurrency:"XAF",dateFormat:"DD/MM/YYYY",timeFormat:"24H"}};
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const shots=process.env.MEDICURIA_UI_ARTIFACT_DIR?path.join(process.env.MEDICURIA_UI_ARTIFACT_DIR,"print-one"):null;
if(shots)await mkdir(shots,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe"});
let checks=0;const ok=(v,m="as said")=>{assert.ok(v,m);checks++;},is=(a,b,m="as said")=>{assert.deepEqual(a,b,m);checks++;};
try{
 const context=await browser.newContext({viewport:{width:1366,height:900}}),page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(String(e)));
 let printing={},recorded=[],answers=true,saved=null,sentColours=[];
 const json=(r,body,status=200)=>r.fulfill({status,contentType:"application/json",body:JSON.stringify(body)});
 const serve=async r=>{
  const p=new URL(r.request().url()).pathname;
  if(p.endsWith("bundle.js"))return r.fulfill({contentType:"text/javascript",body:bundle});
  if(p.endsWith(".woff2"))return r.fulfill({contentType:"font/woff2",body:font});
  if(p.endsWith("/facility-profile/display")||p.endsWith("/facility-profile"))return json(r,PROFILE);
  if(p.endsWith("/print-branding"))return json(r,{branding:{nameEn:"Synthetic Demonstration Hospital",nameFr:"Hôpital Synthétique de Démonstration"},...(printing?{printing}:{})});
  if(p.endsWith("/print-releases")){recorded.push(JSON.parse(r.request().postData()));return answers?json(r,{releaseId:"r",copyNumber:recorded.length,printKind:recorded.length>1?"COPY":"ORIGINAL",verificationCode:"K7Q2-M4XB",verificationPath:"/verify/K7Q2-M4XB",printedAt:"2026-12-27T09:00:00Z"}):json(r,{},503);}
  if(p.includes("/M31/facility-settings")){
   if(!saved)return json(r,{error:"x"},503);
   if(r.request().method()==="POST"){const key=p.split("/").pop(),b=JSON.parse(r.request().postData()),s=saved.find(x=>x.key===key);sentColours.push([key,b.value]);if(b.expectedVersion!==s.version)return json(r,{error:"stale_version"},409);s.value=b.value;s.version++;}
   return json(r,{settings:saved,canEdit:true});}
  if(p.endsWith("/me/profile"))return json(r,{linked:true,employment:{givenName:"Claire",familyName:"MBAPPE (SYNTHETIC)"}});
  return p.startsWith("/api/")?json(r,{},404):r.fulfill({contentType:"text/html",body:PAGE});
 };
 await context.route("https://hospital.fixture/**",serve);
 // The app hears Ctrl+P for every page (PageLetterhead); the fixture does the same.
 // Headless Chrome opens no print window: the call itself is noted, in the frame and on the page.
 await context.addInitScript(()=>{window.print=()=>{const top=window.top;top.prints=(top.prints??[]).concat([{frame:window!==top,sheets:document.querySelectorAll(".mp-page").length,title:top.document.title,html:document.documentElement.outerHTML}]);};});
 const sheets=()=>page.frameLocator("dialog iframe").locator(".mp-root");
 const open=async(what,lang,more={})=>{
  printing=more.printing??{};recorded=[];answers=more.answers!==false;
  await page.setViewportSize({width:more.width??1366,height:more.width?844:900});
  await page.goto(`https://hospital.fixture/?what=${what}&lang=${lang}`);
  await sheets().locator(".mp-page").first().waitFor({timeout:15000});await page.waitForTimeout(250);
 };
 /** Prints the sheets of the frame as they are, in a page of their own. */
 const pdf=async(html,name)=>{const p=await context.newPage();await p.goto("https://hospital.fixture/empty");await p.setContent(html,{waitUntil:"load"});await p.evaluate(()=>document.fonts.ready);
  const file=await p.pdf({preferCSSPageSize:true,printBackground:true});await p.close();if(shots)await writeFile(path.join(shots,name+".pdf"),file);
  return (file.toString("latin1").match(/\/Type\s*\/Page\b(?!s)/g)??[]).length;};
 const facts=()=>sheets().evaluate(r=>({lang:r.lang,pages:[...r.querySelectorAll(".mp-page")].map(p=>{
  const zoom=p.getBoundingClientRect().width/p.offsetWidth,edge=p.getBoundingClientRect(),foot=p.querySelector(".mp-foot").getBoundingClientRect(),body=p.querySelector(".mp-body"),last=body.lastElementChild?.getBoundingClientRect();
  return {w:p.offsetWidth,h:p.offsetHeight,room:last?(foot.top-last.bottom)/zoom:0,footIn:(edge.bottom-foot.bottom)/zoom,number:p.querySelector("[data-page]")?.textContent??"",
   heads:[...p.querySelectorAll(".mp-body table.mp-t:not(.mp-kv)")].every(t=>t.tHead&&t.tHead.rows.length>0),rows:[...p.querySelectorAll(".mp-body table.mp-t:not(.mp-kv) tbody tr:not(.t)")].map(x=>x.cells[0].textContent),
   wide:[...p.querySelectorAll("td,th,p,h1,h2,dd,dt,b,.mp-bl")].filter(x=>x.scrollWidth>x.clientWidth+1&&getComputedStyle(x).display!=="inline"&&!x.closest(".mc-lh-sr")).map(x=>x.textContent.slice(0,40)),
   out:[...p.querySelectorAll(".mp-body *,.mp-foot *,.mc-lh-head *")].filter(x=>{const b=x.getBoundingClientRect();return b.width>0&&(b.right>edge.right+1||b.left<edge.left-1);}).length,
   lonely:body.lastElementChild?.querySelector(":scope>h2.mp-h:only-child")?body.lastElementChild.textContent:""};})}));
 const size={"receipt":[302],"bill":[794,1123],"result":[794,1123],"prescription":[559,794],"list":[794,1123],"report":[1123,794]};
 for(const lang of ["en","fr"])for(const what of Object.keys(size)){
  await open(what,lang);
  const name=what+"-"+lang,f=await facts(),n=f.pages.length;
  for(const [i,p] of f.pages.entries()){
   ok(Math.abs(p.w-size[what][0])<=1&&(!size[what][1]||Math.abs(p.h-size[what][1])<=1.5),`${name}: sheet ${i+1} has its size ${p.w} x ${p.h}`);
   ok(p.room>=-.6,`${name}: the content of sheet ${i+1} ends above its footer (${p.room})`);ok(p.footIn>=0,`${name}: the footer of sheet ${i+1} is on the sheet`);
   is(p.wide,[],`${name}: words wider than their place`);is(p.out,0,`${name}: something stands outside sheet ${i+1}`);is(p.lonely,"",`${name}: a heading stands alone at the foot of sheet ${i+1}`);
   ok(p.heads,`${name}: the table of sheet ${i+1} has its column headings`);if(what!=="receipt")is(p.number,`Page ${i+1} / ${n}`,name+": page number");
  }
  if(what==="list"){ok(n>=3,"the long list fills three sheets or more: "+n);is(f.pages.flatMap(p=>p.rows),Array.from({length:96},(_,i)=>String(i+1)),name+": every row once, in order");ok(f.pages.every(p=>p.rows.length>1),name+": no sheet with one row alone");}
  if(shots){await page.mouse.move(1,1);await page.screenshot({path:path.join(shots,"window-"+name+".png")});}
  await page.locator("[data-print-now]").click();await page.waitForFunction(()=>window.prints?.length&&window.printed?.length);
  const sent=await page.evaluate(()=>window.prints);
  ok(sent.length===1&&sent[0].frame,name+": the sheets are printed, never the page behind");is(recorded.length,1,name+": the print is recorded once");
  ok(!sent[0].html.includes("THE PAGE BEHIND")&&sent[0].html.includes("mc-lh-qr-img"),name+": the paper carries its check code");
  is(await pdf(sent[0].html,name),n,name+": the PDF has the sheets of the preview");
 }
 // The hospital's choices reach the paper; a service that does not know them yet leaves the standard.
 await open("bill","en",{printing:{print_text_size:"LARGE",print_table_lines:"GRID",print_colour:"BLACK",print_letterhead_pages:"EVERY",print_logo:0,print_check_code:0,print_page_numbers:0,print_copies:2,print_margins:"WIDE",print_paper_documents:"A5"}});
 let f=await facts();ok(Math.abs(f.pages[0].w-559)<=1,"A5 chosen by the hospital");is(f.pages[0].number,"","no page number");is(await sheets().locator(".mc-lh-emblem,.mc-lh-qr").count(),0,"no logo, no code");
 ok(f.pages.every(p=>p.room>=-.6&&p.wide.length===0&&p.out===0),"nothing overflows on A5 with large letters "+JSON.stringify(f.pages));
 await page.locator("[data-print-now]").click();await page.waitForFunction(()=>window.prints?.length);
 if(shots)await pdf(await page.evaluate(()=>window.prints[0].html),"choices");
 is((await page.evaluate(()=>window.prints[0].sheets)),f.pages.length*2,"two copies on the paper");is((await facts()).pages.length,f.pages.length,"one in the preview");
 await open("receipt","fr",{printing:{print_receipt_roll:"MM58"}});f=await facts();ok(Math.abs(f.pages[0].w-219)<=1&&f.pages[0].out===0&&!f.pages[0].wide.length,"58 mm roll "+JSON.stringify(f.pages[0]));
 if(shots)await sheets().locator(".mp-page").first().screenshot({path:path.join(shots,"receipt-58.png")});
 // The colour code: every critical is white on solid red, an amount below zero is red wherever it stands, and what is no debt is not.
 const tall=async()=>{await page.setViewportSize({width:1366,height:1700});await page.waitForTimeout(200);};
 const RED="rgb(180, 35, 24)",BLACK="rgb(0, 0, 0)";
 const look=(where=".mp-sheets")=>sheets().evaluate((r,w)=>{const all=q=>[...r.querySelectorAll(w+" "+q)].map(x=>{const c=getComputedStyle(x);return {text:x.textContent.replace(/[\s\u00a0]+/g," ").trim(),color:c.color,back:c.backgroundColor,border:parseFloat(c.borderTopWidth),weight:+c.fontWeight,mark:getComputedStyle(x,"::before").content,shadow:c.boxShadow,image:c.backgroundImage};});
  return {critical:all(".mp-is-critical"),urgent:all(".mp-is-urgent"),negative:all(".mp-neg"),off:all(".mp-is-off"),bars:all(".mp-chart i.t-negative"),dots:[...r.querySelectorAll(w+" circle.t-critical")].map(x=>getComputedStyle(x).fill)};},where);
 for(const lang of ["en","fr"])for(const where of [".mp-sheets",".mp-read"]){
  await open("colours",lang);if(where===".mp-read"){await page.locator("dialog button[aria-pressed]").nth(1).click();await page.waitForTimeout(100);}
  const l=await look(where),name="colours "+lang+" "+where;
  is(l.critical.length,3,name+": warning, key figure and legend");for(const x of l.critical){is([x.color,x.back],["rgb(255, 255, 255)",RED],name+": critical is white on solid red");ok(x.mark.includes("!"),"with its mark");is([x.shadow,x.image],["none","none"]);}
  for(const x of l.urgent)is([x.color,x.back],[RED,"rgb(253, 236, 236)"],name+": urgent is outlined");
  is(l.negative.map(x=>x.text.replace(/[-−]/,"-")),[lang==="en"?"-12 500 FCFA":"-12 500 FCFA","-12 500 FCFA",lang==="en"?"-12,500":"-12 500",lang==="en"?"-8,500":"-8 500","-3 000",lang==="en"?"-12,500":"-12 500","-12 500 FCFA"],name+": the red figures, and no other");
  ok(l.negative.every(x=>x.color===RED&&x.weight>=700),name);is(l.off.length,1);is(l.bars.length,1);is(l.dots,[RED]);
  if(shots)await page.screenshot({path:path.join(shots,"colours-"+(where===".mp-read"?"read-":"")+lang+".png")});
  if(where===".mp-sheets"){const f=await facts();ok(f.pages.every(p=>p.room>=-.6&&!p.wide.length&&p.out===0),name+": everything fits "+JSON.stringify(f.pages));
   if(shots)await tall();if(shots)for(let i=0;i<f.pages.length;i++)await sheets().locator(".mp-page").nth(i).screenshot({path:path.join(shots,"colours-"+lang+"-"+(i+1)+".png")});}
 }
 await open("colours","en",{printing:{print_colour:"BLACK",print_colour_main:"TEAL"}});let l=await look();
 for(const x of l.critical){is(x.color,BLACK);ok(x.border>=2&&x.weight>=700&&x.mark.includes("!"),"black only: critical has a thick frame, bold letters and its mark");}
 ok(l.negative.every(x=>x.color===BLACK&&x.weight>=700),"black only: an amount below zero is bold");ok(l.negative[0].text.includes("−"),"and keeps its minus");
 ok(await sheets().evaluate(r=>[...r.querySelectorAll(".mp-sheets *")].every(x=>{const c=getComputedStyle(x);return [c.color,c.backgroundColor,c.borderTopColor].every(v=>{const n=v.match(/[\d.]+/g)?.map(Number)??[];return n.length<3||n.length>3&&n[3]===0||Math.max(...n.slice(0,3))-Math.min(...n.slice(0,3))<2;});})),"no colour is left");
 if(shots){await tall();await sheets().locator(".mp-page").first().screenshot({path:path.join(shots,"colours-black.png")});}
 await open("colours","fr",{printing:{print_colour_critical:"BURGUNDY",print_colour_negative:"DARK_RED",print_colour_main:"TEAL",print_colour_done:"NEON"}});l=await look();
 is([l.critical[0].back,l.negative[0].color],["rgb(110, 18, 38)","rgb(138, 20, 20)"],"the hospital's own shades");is(await sheets().locator(".mc-lh-name").first().evaluate(x=>getComputedStyle(x).color),"rgb(15, 94, 99)");
 if(shots){await tall();await sheets().locator(".mp-page").first().screenshot({path:path.join(shots,"colours-hospital.png")});}
 // Picking them in the control panel.
 const {CHOICES}=await import("../apps/web/components/print/print-colours.ts");
 for(const lang of ["en","fr"]){
  saved=Object.entries(CHOICES).map(([n,o])=>({key:"print_colour_"+n.slice(6).toLowerCase(),type:"CHOICE",value:o[0],default:o[0],options:o,version:0}));sentColours=[];
  await page.setViewportSize({width:1366,height:900});await page.goto("https://hospital.fixture/?what=settings&lang="+lang);await page.frameLocator("iframe").locator(".mp-page").waitFor({timeout:15000});await page.waitForTimeout(300);
  if(shots)await page.screenshot({path:path.join(shots,"settings-"+lang+".png"),fullPage:true});
  is(await page.locator("fieldset").count(),8);is(await page.locator("fieldset[data-meaning=colourCritical] input").evaluateAll(x=>x.map(i=>i.value)),[...CHOICES.colourCritical],"critical: reds only");
  ok((await page.locator("fieldset label").evaluateAll(x=>Math.min(...x.map(e=>e.getBoundingClientRect().height))))>=44,"44 px to press");
  ok(await page.frameLocator("iframe").locator(".mp-root").evaluate(r=>[...r.querySelectorAll(".mp-page *")].every(x=>x.getBoundingClientRect().right<=r.ownerDocument.documentElement.clientWidth+1)),"the whole sample is seen");
  is(await page.locator("[role=alert]").count(),0,"the standard colours warn of nothing");
  await page.locator("fieldset[data-meaning=colourCritical] input").first().focus();await page.keyboard.press("ArrowRight");await page.waitForTimeout(200);
  is(await page.frameLocator("iframe").locator(".mp-warn.mp-is-critical").first().evaluate(x=>getComputedStyle(x).backgroundColor),"rgb(200, 30, 30)","the arrow key picks, and the sample follows");
  await page.locator("fieldset[data-meaning=colourInfo] input[value=TEAL]").check();await page.locator("fieldset[data-meaning=colourDone] input[value=TEAL]").check();
  ok(await page.locator("[role=alert]").first().isVisible(),"two meanings in one colour: said");if(shots)await page.screenshot({path:path.join(shots,"settings-same-"+lang+".png"),fullPage:true});
  await page.locator("form button[type=submit]").click();is(sentColours,[],"no reason, nothing is sent");
  await page.locator("form input").fill("Hospital colours");await page.locator("form button[type=submit]").click();await page.waitForFunction(()=>!document.querySelector("form button[type=submit]"));
  is(sentColours.map(x=>x[1]).sort(),["SCARLET","TEAL","TEAL"],"only the changed ones are saved");
  await page.locator("form button").last().click();await page.waitForTimeout(100);is(await page.locator("fieldset[data-meaning=colourCritical] input:checked").inputValue(),"RED","back to the standard");
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(200);ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"nothing is wider than a phone");if(shots)await page.screenshot({path:path.join(shots,"settings-phone-"+lang+".png"),fullPage:true});
 }
 // A record that was not made: said on the screen, and no empty code box on the paper.
 await open("result","en",{answers:false});await page.locator("[data-print-now]").click();await page.waitForFunction(()=>window.prints?.length);
 ok(await page.getByText("could not be recorded").isVisible(),"an unrecorded print is said");is(await sheets().locator(".mc-lh-qr:visible").count(),0,"no code box without a code");
 const first=recorded[0].commandId;await page.locator("[data-print-now]").click();await page.waitForFunction(()=>window.prints?.length===2);is(recorded[1].commandId,first,"a second try is the same command");
 // Both languages on one sheet, then one of them; the test page and a label.
 await open("test","en");f=await facts();ok((await sheets().innerText()).includes("Laboratoire / Laboratory"),"French and English side by side");ok(f.pages.every(p=>p.out===0&&!p.wide.length&&p.room>=-.6));
 if(shots){await tall();await sheets().locator(".mp-page").first().screenshot({path:path.join(shots,"test-page.png")});}
 await page.locator("dialog select").nth(1).selectOption("fr");await page.waitForFunction(()=>!document.querySelector("dialog iframe").contentDocument.body.innerText.includes("Laboratory"));
 await page.locator("dialog select").first().selectOption("A4 landscape");await page.waitForFunction(()=>document.querySelector("dialog iframe").contentDocument.querySelector(".mp-page").offsetWidth>1100);
 await open("label","fr");f=await sheets().locator(".mp-page").evaluate(p=>({w:p.offsetWidth,h:p.offsetHeight,over:p.scrollHeight-p.clientHeight,side:p.scrollWidth-p.clientWidth}));
 ok(Math.abs(f.w-50*96/25.4)<=1&&f.over<=1&&f.side<=1,"the label holds all its words "+JSON.stringify(f));if(shots)await sheets().locator(".mp-page").screenshot({path:path.join(shots,"label.png")});
 // A cell longer than a sheet is the one thing that is cut, and no word is lost.
 await open("long","en");f=await facts();ok(f.pages.length>=2&&f.pages.every(p=>p.room>=-.6),"a very long note goes on "+JSON.stringify(f.pages.map(p=>p.room)));
 const said=await sheets().locator(".mp-page tbody").evaluateAll(x=>x.map(e=>e.innerText).join(" "));is([...said.matchAll(/word(\d+)/g)].map(m=>+m[1]),Array.from({length:1600},(_,i)=>i),"every word of it, in order");
 // Keyboard, focus and phone.
 await open("bill","en");ok(await page.evaluate(()=>document.activeElement.closest("dialog")!==null),"the focus is in the window");
 await page.keyboard.press("Control+p");await page.waitForFunction(()=>window.prints?.length===1);ok((await page.evaluate(()=>window.prints[0])).frame,"Ctrl+P prints this paper");
 await sheets().click();await page.keyboard.press("Escape");await page.waitForFunction(()=>!document.querySelector("dialog"));is(await page.evaluate(()=>document.activeElement.id),"go","the focus goes back to the button");
 for(const what of ["bill","report"]){await open(what,"fr",{width:390});const box=await page.frameLocator("dialog iframe").locator(".mp-page").first().boundingBox();
  ok(box.x>=0&&box.x+box.width<=390&&box.width>330,"the phone shows the whole sheet, made smaller "+JSON.stringify(box));ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"nothing is wider than the phone");
  if(shots)await page.screenshot({path:path.join(shots,"phone-"+what+".png")});
  await page.getByRole("button",{name:"À l’écran"}).click();await page.waitForTimeout(150);if(shots)await page.screenshot({path:path.join(shots,"phone-read-"+what+".png")});}
 // Printing without the preview, when the hospital chose so.
 printing={print_preview_first:0};recorded=[];await page.goto("https://hospital.fixture/?what=bill&lang=en");await page.waitForFunction(()=>window.prints?.length===1&&!document.querySelector("iframe"),null,{timeout:15000});is(await page.locator("dialog").count(),0,"no window");is(recorded.length,1);
 // The browser's own menu: the page behind steps aside for the sheets.
 await open("bill","en");await page.evaluate(()=>window.dispatchEvent(new Event("beforeprint")));await page.emulateMedia({media:"print"});
 is(await page.evaluate(()=>[...document.body.children].filter(x=>getComputedStyle(x).display!=="none").map(x=>"printSheets" in x.dataset)),[true],"only the sheets are printed from the browser menu");
 await page.evaluate(()=>window.dispatchEvent(new Event("afterprint")));is(await page.locator("[data-print-sheets]").count(),0);
 assert.deepEqual(errors,[]);console.log("one print engine: "+checks+" checks passed"+(shots?", pictures in "+shots:""));
}finally{await browser.close();await rm(temporary,{recursive:true,force:true});}
