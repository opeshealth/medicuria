// Universal letterhead and footer of every printed document (owner's drawing 0-letterhead.html, approved 13 Dec 2026):
// filled only from the hospital settings, English and French, the four drawn page sizes, no national header, no invented value,
// and every existing printout switched to it.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=f=>readFileSync(path.join(root,f),"utf8");
const M=await import("../apps/web/components/print/letterhead-model.ts");
const {letterheadModel,headNode,footNode,titleNode,patientNode,signsNode,watermarkNode,renderHtml,LETTERHEAD_CSS,PAPERS,paperOf,LETTERHEAD_TEXT}=M;

const profile={configured:true,values:{hospitalName:"Synthetic General Hospital",address:"1 Example Road, Sample City",phone:"+000 000 000",email:"desk@example.org",city:"Sample City",logoMediaType:null,logoBase64:null}};
const branding={nameFr:"Hôpital général synthétique",footerEn:"Footer text EN",footerFr:"Pied de page FR"};
const html=(m,paper,lang)=>renderHtml(headNode(m,paper,lang))+renderHtml(footNode(m,paper,lang,{printedAt:"04/12/2026 09:32"}));

test("the hospital comes from the settings: name in the print language, the other language under it, contacts on the right",()=>{
 const en=letterheadModel(profile,branding,"en"),fr=letterheadModel(profile,branding,"fr");
 assert.equal(en.name,"Synthetic General Hospital");assert.equal(en.altName,"Hôpital général synthétique");
 assert.equal(fr.name,"Hôpital général synthétique");assert.equal(fr.altName,"Synthetic General Hospital");
 assert.equal(en.footer,"Footer text EN");assert.equal(fr.footer,"Pied de page FR");
 const h=html(en,"a4","en");
 for(const v of ["Synthetic General Hospital","Hôpital général synthétique","1 Example Road, Sample City","+000 000 000","desk@example.org","Footer text EN"])assert.ok(h.includes(v),v);
 assert.match(h,/<address class="mc-lh-ct">/);assert.match(h,/class="mc-lh-band"/);
 const other=html(letterheadModel({values:{hospitalName:"Another Clinic"}},{},"en"),"a4","en");
 assert.ok(other.includes("Another Clinic")&&!other.includes("Synthetic General Hospital"),"a different setting prints a different hospital");
});

test("nothing is invented: no settings, no hospital, and the drawn slots without a setting stay empty",()=>{
 const m=letterheadModel(null,{},"fr"),h=html(m,"a4","fr");
 assert.equal(m.name,null);assert.equal(m.address,null);assert.equal(m.phone,null);
 assert.ok(h.includes(LETTERHEAD_TEXT.fr.noName),"says the name is not set");
 for(const slot of ["tax-number licence-number"]){
  const re=new RegExp("<(p|div|b)[^>]*data-awaiting-setting=\""+slot+"\"[^>]*></\\1>");
  assert.match(renderHtml(headNode(letterheadModel(profile,branding,"en"),"a4","en"))+renderHtml(footNode(letterheadModel(profile,branding,"en"),"a4","en")),re,slot+" keeps an empty slot");
 }
 assert.doesNotMatch(renderHtml(footNode(letterheadModel(profile,branding,"en"),"a4","en")),/<svg|<rect/,"no picture of a verification code is drawn");
 assert.equal(m.taxNumber,null);assert.equal(m.licenceNumber,null);assert.equal(m.confidentiality,null);
 const foot=renderHtml(footNode(letterheadModel(profile,branding,"en"),"a4","en")),pied=renderHtml(footNode(letterheadModel(profile,branding,"fr"),"a4","fr"));
 assert.match(foot,/data-not-connected="verification-code"[^>]*><span class="mc-lh-qr-box">Not available yet: verification code<\/span><\/div><div class="mc-lh-m"><b class="mc-lh-cap">Scan to verify<\/b>/,"the words stand beside the code, as drawn; without a code the box says so on screen");
 assert.match(pied,/Pas encore disponible: code de vérification.*Scannez pour vérifier/);
 assert.ok(LETTERHEAD_CSS.includes("@media print{.mc-lh-qr[data-not-connected]{display:none}}"),"no empty box on the paper");
 assert.match(foot,/data-confidentiality-line="">Confidential: protected medical information\.</,"the drawn standard line until the hospital writes its own");
 assert.match(pied,/data-confidentiality-line="">Confidentiel : informations médicales protégées\.</);
 assert.match(foot,/<span class="mc-lh-screen" data-not-connected="copy-number">Not available yet: copy number<\/span>/,"copy number: not connected, on screen only");
 assert.ok(LETTERHEAD_CSS.includes("@media print{.mc-lh-wm{position:fixed}.mc-lh-screen{display:none}}"),"copy-number note never printed");
 const set=letterheadModel({values:{...profile.values,confidentialityLine:"Confidential medical document",sealWatermark:true}},branding,"en");
 assert.equal(set.confidentiality,"Confidential medical document");assert.match(renderHtml(footNode(set,"a4","en")),/data-confidentiality-line="">Confidential medical document</);
 assert.equal(m.sealWatermark,true);assert.match(renderHtml(watermarkNode(m)),/<img src="data:image/,"seal behind the sheet by default");
 const off=letterheadModel({values:{...profile.values,sealWatermark:false}},branding,"en");
 assert.equal(off.sealWatermark,false);assert.equal(renderHtml(watermarkNode(off)),'<div class="mc-lh mc-lh-wm" aria-hidden="true" data-seal-watermark="off"></div>',"seal hidden only when explicitly false");
 assert.match(renderHtml(watermarkNode(set)),/<img src="data:image/,"seal drawn when the setting is on");assert.equal(m.verificationCode,null);assert.equal(m.copyNumber,null);
});

test("seal and logo: the hospital's own logo or seal, else the Medicuria seal drawn with its name; only validated images",()=>{
 const plain=letterheadModel(profile,{},"en");
 assert.match(plain.seal,/^data:image\/svg\+xml/);assert.ok(decodeURIComponent(plain.seal).includes("SYNTHETIC GENERAL HOSPITAL"));
 assert.equal(plain.emblem,plain.seal);
 const own=letterheadModel({values:{...profile.values,logoMediaType:"image/png",logoBase64:"iVBORw0KGgo=",sealMediaType:"image/png",sealBase64:"iVBORw0KGgo="}},{},"en");
 assert.equal(own.emblem,"data:image/png;base64,iVBORw0KGgo=");assert.equal(own.seal,"data:image/png;base64,iVBORw0KGgo=");
 assert.equal(letterheadModel({values:{...profile.values,logoMediaType:"image/svg+xml",logoBase64:"PHN2Zz4="}},{},"en").emblem,plain.seal);
 assert.match(renderHtml(watermarkNode(plain)),/^<div class="mc-lh mc-lh-wm" aria-hidden="true"><img src="data:image\/svg\+xml[^"]*" alt=""><\/div>$/);
});

test("every value is escaped",()=>{
 const h=html(letterheadModel({values:{hospitalName:"<script>x</script>",address:"\"><img src=x onerror=1>"}},{},"en"),"a4","en");
 assert.ok(!h.includes("<script>")&&h.includes("&lt;script&gt;"));assert.ok(!h.includes("<img src=x"));
});

test("the four drawn sizes: A4, A4 landscape, A5 and 80 mm receipt, with the drawn type sizes and nothing under 11px",()=>{
 assert.deepEqual([...PAPERS],["a4","a4-landscape","a5","receipt-80mm"]);
 const m=letterheadModel(profile,branding,"en");
 for(const p of PAPERS){
  assert.match(renderHtml(headNode(m,p,"en")),new RegExp("class=\"mc-lh mc-lh-"+p+" mc-lh-top\""));
  assert.match(renderHtml(footNode(m,p,"en")),new RegExp("class=\"mc-lh mc-lh-"+p+" mc-lh-bottom\""));
  assert.match(renderHtml(titleNode("T",p,"en")),new RegExp("mc-lh-"+p+" mc-lh-title"));
 }
 // Name 23px, title 21px, body 12px on A4; A5 21/19; 80 mm receipt name 18px, title 15px.
 assert.ok(LETTERHEAD_CSS.includes(".mc-lh{--lh-f0:21px;--lh-f1:23px;--lh-f2:13px;--lh-f3:12px;--lh-f4:11px;"));
 assert.ok(LETTERHEAD_CSS.includes(".mc-lh-a5{--lh-f0:19px;--lh-f1:21px;--lh-f2:12px;--lh-f3:12px;--lh-f4:11px}"));
 assert.ok(LETTERHEAD_CSS.includes(".mc-lh-receipt-80mm{--lh-f0:15px;--lh-f1:18px;--lh-f2:12px;--lh-f3:12px;--lh-f4:11px}"));
 for(const px of LETTERHEAD_CSS.matchAll(/(?:--lh-f\d|font-size):(\d+(?:\.\d+)?)px/g))assert.ok(Number(px[1])>=11,"type size "+px[0]);
 assert.ok(LETTERHEAD_CSS.includes(".mc-lh-receipt-80mm.mc-lh-signs{display:none}"),"no signature boxes on a receipt, as drawn");
 assert.ok(LETTERHEAD_CSS.includes(".mc-lh-receipt-80mm .mc-lh-head{flex-direction:column"),"receipt header is stacked, as drawn");
 assert.equal(paperOf("a4-portrait"),"a4");assert.equal(paperOf("a4-landscape"),"a4-landscape");assert.equal(paperOf("a5-proof"),"a5");
 assert.equal(paperOf("receipt-proof"),"receipt-80mm");assert.equal(paperOf("receipt"),"receipt-80mm");assert.equal(paperOf(null),"a4");
});

test("drawn parts: outlined title box, two-column patient table, two signature and stamp boxes, footer and contact band, page numbers",()=>{
 const en=renderHtml(titleNode("DOCUMENT TITLE","a4","en",{number:"N-1",date:"04/12/2026"}));
 assert.match(en,/<h1 class="mc-lh-title-text">DOCUMENT TITLE<\/h1><dl><div><dt>No\.<\/dt><dd>N-1<\/dd><\/div><div><dt>Date<\/dt><dd>04\/12\/2026<\/dd><\/div><\/dl>/);
 assert.match(renderHtml(titleNode("T","a4","fr",{number:"N-1",level:"h3",id:"x"})),/<h3 class="mc-lh-title-text" id="x">T<\/h3><dl><div><dt>N°<\/dt>/);
 assert.match(renderHtml(patientNode([["Patient","A"],["Record no.","B"]],"a4","en")),/<div><span>Patient<\/span><b>A<\/b><\/div><div><span>Record no\.<\/span><b>B<\/b><\/div>/);
 const signs=renderHtml(signsNode("a4","fr"));assert.ok(signs.includes("Établi par")&&signs.includes("Signature et cachet")&&signs.includes("Nom, signature, date"));
 assert.ok(renderHtml(signsNode("a4","en")).includes("Prepared by"));
 assert.ok(LETTERHEAD_CSS.includes(".mc-lh-title{")&&LETTERHEAD_CSS.includes("border:1px solid var(--navy,#073656)"),"outlined title box"); // updated 2026-12-19: drawn 1px outline all round (0f2fef2be)
 assert.ok(LETTERHEAD_CSS.includes(".mc-lh-who{display:grid;grid-template-columns:1fr 1fr;"),"two-column patient table");
 assert.ok(LETTERHEAD_CSS.includes(".mc-lh-wm{")&&LETTERHEAD_CSS.includes("opacity:.06"),"pale seal watermark");
 assert.match(LETTERHEAD_CSS,/@page\{@bottom-right\{content:"Page " counter\(page\) " \/ " counter\(pages\)/,"page numbers at print time");
 const foot=renderHtml(footNode(letterheadModel(profile,branding,"fr"),"a4","fr",{printedAt:"x",printedBy:"Y"}));
 assert.ok(foot.includes("Imprimé par Y · x"));
});

test("no national header, no hospital typed in the letterhead code, flat, colours from the shared tokens",()=>{
 const src=read("apps/web/components/print/letterhead-model.ts")+read("apps/web/components/print/Letterhead.tsx");
 const out=html(letterheadModel(profile,branding,"fr"),"a4","fr")+html(letterheadModel(profile,branding,"en"),"a4","en");
 for(const s of [src,out])assert.doesNotMatch(s,/R[ée]publique du Cameroun|Republic of Cameroon|Paix|Peace - Work|Padre Pio|Douala|\+237|Saint-Rapha/i);
 assert.doesNotMatch(LETTERHEAD_CSS,/shadow|gradient|glow/i);assert.doesNotMatch(LETTERHEAD_CSS,/<\//,"safe inside a style element");
 const sheet=read("apps/web/app/globals.css"),globals=sheet.replace(/var\((--light-[a-z-]+)\)/g,(_,name)=>sheet.match(new RegExp(name+":(#[0-9A-F]{6})"))[1]); // The tokens read the colour list at the top of globals.css (--light-danger and the others).
 for(const [,token,hex] of LETTERHEAD_CSS.matchAll(/var\(--([a-z-]+),(#[0-9A-Fa-f]{6})\)/g)){
  const def=globals.match(new RegExp("--"+token+":(#[0-9A-Fa-f]{6})"));
  assert.ok(def,"token --"+token+" exists in globals.css");assert.equal(def[1].toUpperCase(),hex.toUpperCase(),"fallback of --"+token+" is the token's own value");
 }
 assert.equal(LETTERHEAD_CSS.replace(/var\(--[a-z-]+,#[0-9A-Fa-f]{6}\)/g,"").match(/#[0-9A-Fa-f]{6}/g),null,"no colour outside a token");
 assert.match(globals,/Drawn colours[^\n]*\n[^\n]*--print-ink:#17202A;--print-muted:#52606D;/);
});

test("the React parts render the same letterhead, with its styles travelling with it",()=>{
 const appRequire=createRequire(path.join(root,"apps/web/package.json"));
 const React=appRequire("react"),{renderToStaticMarkup}=appRequire("react-dom/server"),ts=appRequire("typescript");
 const file=path.join(root,"apps/web/components/print/Letterhead.tsx");
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 // Record before print: the footer reads the release printWithRelease recorded (print-release stubbed here, no network).
 const release={releaseId:"r1",copyNumber:2,printKind:"COPY",verificationCode:"CHK-1",verificationPath:"/verify/CHK-1",printedAt:"x"};
 const printRelease={currentPrintRelease:()=>release,subscribePrintRelease:()=>()=>{},verifyUrlOf:()=>null};
 const mod={exports:{}};
 new Function("require","module","exports",out)(n=>n==="react"||n.startsWith("react/")?appRequire(n):n.includes("facility-profile")?{useFacilityProfile:()=>profile}:n==="./letterhead-model"?M:n==="./print-release"?printRelease:n==="./print-branding"?{usePrintBranding:()=>branding}:appRequire(n),mod,mod.exports);
 const {PrintLetterhead,PrintFooter,PrintTitle,PrintPatient,PrintSigns,PrintWatermark}=mod.exports;
 const m=letterheadModel(profile,branding,"fr");
 const page=renderToStaticMarkup(React.createElement("main",{className:"mc-lh-paper"},
  React.createElement(PrintWatermark,{model:m}),React.createElement(PrintLetterhead,{model:m,lang:"fr",paper:"a5"}),
  React.createElement(PrintTitle,{title:"ORDONNANCE",lang:"fr",paper:"a5",date:"x"}),React.createElement(PrintPatient,{rows:[["Patient","A"]],lang:"fr",paper:"a5"}),
  React.createElement(PrintSigns,{lang:"fr",paper:"a5"}),React.createElement(PrintFooter,{model:m,lang:"fr",paper:"a5"})));
 assert.ok(page.includes("<style data-letterhead-styles=\"\">"+LETTERHEAD_CSS+"</style>"),"styles inline, so a copied print keeps them");
 for(const s of ["data-letterhead=\"universal\"","data-letterfoot=\"universal\"","mc-lh mc-lh-a5 mc-lh-top","Hôpital général synthétique","Pied de page FR","ORDONNANCE","Signature et cachet","mc-lh-wm"])assert.ok(page.includes(s),s);
 assert.ok(page.includes("class=\"mc-lh-name\"")&&!page.includes("className"),"class names reach the DOM");
 assert.ok(page.includes('data-awaiting-setting="copy-number"'),"before a release is recorded the footer says Not connected, never a made-up copy number");
 const copy=renderToStaticMarkup(React.createElement(PrintFooter,{model:m,lang:"fr",copyNumber:release.copyNumber,checkCode:release.verificationCode}));
 assert.ok(copy.includes('data-copy-number="2"'),"the recorded release's copy number reaches the footer");
});

test("every printout with a hospital header uses the universal letterhead and footer",()=>{
 const switched={
  "apps/web/components/print-bound/BoundDocument.tsx":"bound hospital forms P01-P14 and HT-BLO",
  "apps/web/app/documents/DocumentRenderer.tsx":"document template samples",
  "apps/web/app/ui/printables/PrintablePreview.tsx":"printable catalogue proofs",
  "apps/web/components/forms-and-documents/TemplatePreview.tsx":"M31 template print preview",
 };
 for(const [f,what] of Object.entries(switched)){
  const s=read(f);
  assert.match(s,/from "(\.\.\/)+(components\/)?print\/Letterhead"/,what);
  assert.match(s,/<PrintLetterhead /,what+": letterhead");assert.match(s,/<PrintFooter /,what+": footer");assert.match(s,/<PrintWatermark /,what+": watermark");
  assert.match(s,/mc-lh-paper/,what+": paper holds the watermark");
  assert.doesNotMatch(s,/Saint-Raphaël University Hospital|Centre Hospitalier Universitaire Saint-Raphaël|Africa medical intelligence/,what+": no sample hospital in the letterhead");
 }
 // The papers of the doctors: made by the one print engine, no print of their own left.
 for(const f of ["consultation/ConsultationDrawers.tsx","clinical-documents/ClinicalDocuments.tsx","encounters/ConsultationRecord.tsx","encounters/PatientRecord.tsx","notes/NoteWorkbench.tsx","care-chart/PatientCareChart.tsx","referrals/ReferralWorkbench.tsx","medication/MedicationWorkbench.tsx","dashboards/doctor/drawn/ReportSheet.tsx","dashboards/doctor/drawn/ResultReport.tsx"]){
  const s=read("apps/web/components/"+f);assert.match(s,/print\/PrintPreview"|print\/print-doc"/,f);assert.doesNotMatch(s,/window\.print\(|printElement|window\.open\(""/,f);
 }
 // The pharmacy, blood bank, laboratory and imaging papers get the letterhead from the one print engine (tests/lab_imaging_blood_pharmacy_papers.test.mjs).
 assert.ok(existsSync(path.join(root,"apps/web/components/print/Letterhead.tsx")));
});

test("tax number (NIU) and authorisation number come from the facility profile and print as drawn, in both languages; unset keeps the empty slot",()=>{
 const set={values:{hospitalName:"Padre Pio Hospital",taxNumber:"M0123456789",authorisationNumber:"CM-2024-17"}};
 const en=letterheadModel(set,{},"en"),fr=letterheadModel(set,{},"fr");
 assert.equal(en.taxNumber,"M0123456789");assert.equal(en.licenceNumber,"CM-2024-17");
 assert.match(renderHtml(headNode(en,"a4","en")),/<p class="mc-lh-ids"[^>]*>NIU : M0123456789 · Licence : CM-2024-17<\/p>/);
 assert.match(renderHtml(headNode(fr,"a4","fr")),/NIU : M0123456789 · Autorisation : CM-2024-17<\/p>/);
 assert.match(renderHtml(headNode(letterheadModel({values:{taxNumber:"M0123456789"}},{},"en"),"a4","en")),/>NIU : M0123456789<\/p>/);
 assert.match(renderHtml(headNode(letterheadModel({values:{}},{},"en"),"a4","en")),/<p class="mc-lh-ids" data-awaiting-setting="tax-number licence-number"><\/p>/);
});