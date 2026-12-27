// Ctrl+P on a workforce page prints the page, an open receipt or an open preview, never a blank sheet (training note T42, 22 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=f=>readFileSync(path.join(root,f),"utf8");
const {PAGE_PRINT_CSS}=await import("../apps/web/components/print/page-print-css.ts");
const {isPrintKey,installPagePrintReleases}=await import("../apps/web/components/print/print-release.ts");
const L=await import("../apps/web/components/print/letterhead-model.ts");

test("no drawing sheet hides the whole page in print unless its own paper is on the page",()=>{
 const dir="apps/web/styles/drawn/";
 for(const f of readdirSync(path.join(root,dir))){
  const css=read(dir+f);
  assert.doesNotMatch(css,/@media print\{\.dw-\d+ \*\{visibility:hidden/,f+": blank Ctrl+P");
  assert.doesNotMatch(css,/@media print\{\.dw-\d+>\*:not\(#cx-preview\)\{display:none/,f+": blank Ctrl+P");
 }
 for(const f of ["apps/web/components/dashboards/office/reception-overrides.css","apps/web/components/billing-and-cashier/cx/cx-overrides.css"])
  assert.doesNotMatch(read(f),/@media print\{body \*\{visibility:hidden/,f);
});

test("everything is taken off the paper only while a preview or a receipt sheet is open",()=>{
 const hiding=PAGE_PRINT_CSS.match(/[^{}]*\*:not\(:has\([^{}]*\{display:none!important\}/g);
 assert.equal(hiding.length,2);
 assert.match(hiding[0],/^@media print\{?|:has\(#cx-preview \.pv-paper\)/);
 for(const h of hiding)assert.match(h,/body[^ ]*:has\((#cx-preview \.pv-paper|\.rsheet)\) \*/,"conditional: "+h);
 assert.match(PAGE_PRINT_CSS,/th button\[type="button"\]\{display:inline!important/,"column headings stay on the paper");
});

test("Ctrl+P and Cmd+P print through the page; other keys stay the browser's",()=>{
 const k=(key,o={})=>({key,ctrlKey:false,metaKey:false,shiftKey:false,altKey:false,...o});
 assert.ok(isPrintKey(k("p",{ctrlKey:true})));assert.ok(isPrintKey(k("P",{metaKey:true})));
 assert.ok(!isPrintKey(k("p")));assert.ok(!isPrintKey(k("p",{ctrlKey:true,shiftKey:true})));assert.ok(!isPrintKey(k("s",{ctrlKey:true})));
});

test("Ctrl+P with a preview open presses that preview's Print; without one it prints the page",async()=>{
 const keep={window:globalThis.window,document:globalThis.document,raf:globalThis.requestAnimationFrame,fetch:globalThis.fetch};
 let onKey,clicked=0,printed=0,preview={disabled:false,click(){clicked++;}};
 const w={addEventListener:(n,f)=>{if(n==="keydown")onKey=f;},removeEventListener(){},print(){printed++;},location:{pathname:"/workforce",origin:"http://localhost"}};
 globalThis.window=w;globalThis.document={title:"Arrivals",cookie:"",querySelector:()=>preview};globalThis.requestAnimationFrame=f=>f();
 globalThis.fetch=async()=>{throw new Error("the release service is away");};
 try{
  installPagePrintReleases();
  let stopped=0;const press=()=>onKey({key:"p",ctrlKey:true,metaKey:false,shiftKey:false,altKey:false,repeat:false,defaultPrevented:false,preventDefault(){stopped++;}});
  press();assert.equal(clicked,1);assert.equal(printed,0);
  preview=null;press();await new Promise(r=>setTimeout(r,20));
  assert.equal(printed,1,"the page still prints when the release service does not answer");assert.equal(stopped,2);
 }finally{globalThis.window=keep.window;globalThis.document=keep.document;globalThis.requestAnimationFrame=keep.raf;globalThis.fetch=keep.fetch;}
});

test("another paper or language after a lost reply is another print; the same one keeps its command",async()=>{
 const {commandFor}=await import("../apps/web/components/print/print-release.ts"),last={id:"",of:""},a={documentKind:"BILL",documentRef:"x",paper:"A4"};
 const first=commandFor(last,a);assert.equal(commandFor(last,{...a}),first);
 const other=commandFor(last,{...a,paper:"A5"});assert.notEqual(other,first);assert.notEqual(commandFor(last,{...a,paper:"A5",language:"fr"}),other);
});
test("the check code carries the configured address, and the one of the page only while that is not known",async()=>{
 const R=await import("../apps/web/components/print/print-release.ts"),keep={window:globalThis.window,fetch:globalThis.fetch},rel={verificationPath:"/verify?doc=1"};
 globalThis.window={location:{origin:"http://workstation:3999"}};
 try{
  globalThis.fetch=async()=>{throw new Error("away");};await R.readPublicOrigin();assert.equal(R.verifyUrlOf(rel),"http://workstation:3999/verify?doc=1");
  globalThis.fetch=async()=>({ok:true,json:async()=>({origin:"https://hospital.test"})});await R.readPublicOrigin();assert.equal(R.verifyUrlOf(rel),"https://hospital.test/verify?doc=1");
 }finally{globalThis.window=keep.window;globalThis.fetch=keep.fetch;}
});
test("a refused print without the preview opens the window with the reason; a stored copy keeps its code from the browser menu",()=>{
 const s=read("apps/web/components/print/PrintPreview.tsx");
 assert.match(s,/if\(refused\)\{setNote\(refused\);return false;\}/);assert.match(s,/if\(done\)\{onClose\(\);return;\}[\s\S]{0,200}setShownAnyway\(true\)/);assert.doesNotMatch(s,/print\(\)\.then\(onClose\)/);
 assert.match(s,/if\(!numbered\)copy\.classList\.add\("mp-off"\)/);
});
test("reception and nursing sheets print through the one print preview, never from a pop-up a browser can block",()=>{
 for(const f of ["apps/web/components/dashboards/office/ReceptionOutputs.tsx","apps/web/components/nursing/NursePrintSheet.tsx"]){
  const s=read(f);assert.doesNotMatch(s,/window\.open\(/,f);assert.match(s,/from "\.\.\/(\.\.\/)?print\/PrintPreview"/,f);assert.doesNotMatch(s,/openPrintFrame|srcdoc|@page/,f);
 }
 assert.match(read("apps/web/components/print/print-frame.ts"),/setAttribute\("sandbox",PRINT_FRAME_SANDBOX\)/);
});

test("after printing from a frame the keyboard goes back to the page, so Escape still closes the preview",async()=>{
 const {printAndReturn}=await import("../apps/web/components/print/print-frame.ts");
 const keep={window:globalThis.window,document:globalThis.document},log=[];
 const button={isConnected:true,focus(){log.push("button");}},frame={blur(){log.push("frame blur");}};
 const win={frameElement:frame,focus(){log.push("frame");globalThis.document.activeElement=frame;},print(){log.push("print");}};
 globalThis.window={focus(){log.push("page");}};globalThis.document={activeElement:button};
 try{
  printAndReturn(win);assert.deepEqual(log,["frame","print","frame blur","page","button"]);
  log.length=0;printAndReturn({...win,frameElement:null});assert.deepEqual(log,["frame","print"],"a window of its own keeps its focus");
 }finally{globalThis.window=keep.window;globalThis.document=keep.document;}
 for(const f of ["print/PrintPreview.tsx","print/print-release.ts"])assert.match(read("apps/web/components/"+f),/printAndReturn\(/,f);
});

test("the reception sheet footer follows the letterhead drawing: words beside the code, confidentiality line, page number, Medicuria",()=>{
 const m=L.letterheadModel({values:{hospitalName:"Synthetic General Hospital"}},{},"en");
 const words={code:"Verification code",printedBy:"Printed by",copy:"Copy",scan:"Scan to verify",confidential:"Confidential: protected medical information."};
 const foot=L.renderHtml(L.deskFootNode(m,"a4",words,{printedAt:"x",printedBy:"Y",pages:2}));
 assert.match(foot,/<span class="mc-lh-qr-box"><\/span><\/div><div class="mc-lh-m"><b class="mc-lh-cap">Scan to verify<\/b>/);
 assert.ok(foot.includes("Confidential: protected medical information."));assert.match(foot,/Page 1 \/ 2<\/b><span>Medicuria<\/span>/);
 assert.doesNotMatch(L.renderHtml(L.deskFootNode(m,"receipt-80mm",words,{printedAt:"x"})),/mc-lh-qr|Page 1/,"the 80 mm ticket has neither, as drawn");
 assert.match(L.LETTERHEAD_CSS,/\.mc-lh-title-text\{[^}]*font-size:var\(--lh-f0\)!important/,"a page's own heading size never enlarges the title of a paper");
});

// Owner, 27 December 2026: "one universal print and print preview that works everywhere".
test("reception, check-in, the portal, privacy and administration have no print window or paper of their own",()=>{
 const area=["dashboards/office/ReceptionDesk.tsx","dashboards/office/ReceptionPages.tsx","dashboards/office/ReceptionWorkflows.tsx","dashboards/office/ReceptionOutputs.tsx","dashboards/office/OfficeDashboard.tsx","dashboards/office/reception-overrides.css","gate/GateHome.tsx","gate/visitor-pass.ts",
  "check-in/CheckIn.tsx","check-in/SelfRegistration.tsx","consultation/PointPosters.tsx","consultation/point-posters.ts","patient-portal/PatientPortal.tsx","patient-portal/PortalAdminDrawn.tsx","patient-portal/PublicQueueRegister.tsx","patient-portal/forms/PrintButton.tsx",
  "patient-portal/forms/form-frame.module.css","privacy/GovernancePanels.tsx","identity-and-access/Drawn15.tsx","identity-and-access/admin-it/OneTimeSlips.tsx","identity-and-access/admin-it/Register.tsx","former-records/FormerRecords.tsx"];
 for(const f of area)assert.doesNotMatch(read("apps/web/components/"+f),/window\.print\(|printElement\(|openPrintFrame|srcdoc|@page|cx-preview|\.pv-paper/,f);
});
