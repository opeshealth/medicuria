/**
 * The copy the billing service stored becomes a paper of the one print engine without losing a word: number, patient, every figure, its check code, its
 * copy mark, its notices and its places to sign.
 * Needs no browser, service or database.
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {JSDOM} from "jsdom";
globalThis.DOMParser=new JSDOM("").window.DOMParser;
const {storedCopyDoc}=await import("../apps/web/lib/billing-and-cashier/stored-copy.ts");
const {COPIES,PAPERS,EXPECTED}=await import("./support/billing-copy-samples.mjs");
const {codeInWords}=await import("../apps/web/lib/billing-and-cashier/paper-codes.ts");
const {words}=await import("../apps/web/components/print/print-doc.ts");
const read=(kind,lang="fr",more)=>storedCopyDoc(COPIES[kind](lang,more),{paper:PAPERS[kind]},{origin:"https://hospital.test"});
const cell=c=>c===null||c===undefined?"":typeof c==="object"?"blank" in c?"……":cell(c.text):String(c);
/** Every word a paper carries. */
const all=d=>[d.title,d.number,d.status,d.mark,d.period,...d.warnings??[],...[...d.subject??[],...d.meta??[]].flat().map(cell),...Object.values(d.issuer),d.printedBy,d.printedAt,...d.footLines,...d.signs.flatMap(x=>[x.label,x.hint]),
 ...d.sections.flatMap(s=>[s.title,s.text,...(s.rows??[]).flatMap(r=>Array.isArray(r)?r.map(cell):[r.label,cell(r.value)]),...(s.totals??[]).flat().map(cell),...(s.columns??[]).map(c=>c.label),...(s.items??[]).flatMap(x=>[x.label,cell(x.value)])])].filter(Boolean).map(x=>words(x,"fr")).join(" | ");

test("nothing of a stored copy is lost, in English, French and both",()=>{
 for(const lang of ["en","fr","bi"])for(const kind of Object.keys(COPIES)){
  const d=read(kind,lang),text=all(d),page=new DOMParser().parseFromString(COPIES[kind](lang),"text/html");
  assert.equal(d.lang,lang==="bi"?"both":lang);assert.equal(d.record,"stored","a stored copy is not counted again");assert.equal(d.copyNumber,1);assert.equal(d.checkCode,EXPECTED.CODE);
  assert.equal(d.verifyUrl,`https://hospital.test/verify?doc=${EXPECTED.ID}&sig=${EXPECTED.CODE}`);assert.ok(text.includes(EXPECTED.ID)&&text.includes(EXPECTED.CODE),"number and code to type");
  for(const e of page.querySelectorAll("article>p>span:last-child,section>p>span:last-child,td,.lh-signs b,.lh-m p[lang]")){
   const v=e.textContent.replace(/^(?:Imputé · Applied|Applied|Imputé) /,"").trim();if(!v||v==="FCFA")continue;   // the currency stands in each amount
   for(const part of v.split(" / "))assert.ok(text.includes(codeInWords(part,lang==="bi"?"both":lang))||text.includes(part),`${kind} ${lang}: "${part}" is on the paper`);
  }
 }
});
test("the hospital stands on the paper as it stood when the copy was made",()=>{
 const d=read("invoice");
 assert.deepEqual(d.issuer,{name:"Hôpital Synthétique de Démonstration",altName:null,taxNumber:"M0000000000",licenceNumber:"AUT-0000",address:"Akwa Nord, Douala, Cameroun",phone:"+237 600 00 00 00",email:"contact@hopital.example"});
 assert.deepEqual(d.meta,[["Série","2026-A"]]);assert.equal(d.printedBy,"Claire MBAPPE (SYNTHETIC)");assert.equal(d.printedAt,"2026-12-27 09:32");
});
test("a second copy keeps its mark, and an unapproved template or an interim bill its warning",()=>{
 const again=read("receipt","fr",{copy:2,draft:true});
 assert.equal(again.mark,"DUPLICATA · DUPLICATE");assert.equal(again.status,"DUPLICATA 2");assert.equal(again.copyNumber,2);assert.match(again.warnings[0],/^NON OFFICIEL/);assert.equal(read("receipt").mark,null);
 assert.match(read("interim","en").warnings[0],/NOT A FINAL INVOICE/);
});
test("a receipt is a roll, a report opens with its period and key figures, tables have headings and totals",()=>{
 assert.equal(read("receipt").kind,"receipt");assert.equal(read("receipt").paper,undefined,"the hospital's own roll width");assert.equal(read("slip").paper,"A5");
 assert.equal(read("receipt").subject[0][1],EXPECTED.PATIENT,"the patient first");
 const daily=read("daily","en");assert.equal(daily.kind,"report");assert.equal(daily.period,"2026-12-27 00:00 – 2026-12-27 16:00");assert.equal(daily.sections[0].type,"figures");assert.equal(daily.sections[0].items.length,4);
 for(const kind of Object.keys(COPIES))for(const s of read(kind).sections)if(s.type==="table"&&s.rows.length)assert.ok(s.columns.every(c=>c.label),kind+": every column has its heading");
 const ledger=read("ledger","en").sections;assert.equal(ledger.length,1);assert.deepEqual(ledger[0].totals[0].slice(0,2),["Total","Balanced"]);assert.equal(ledger[0].columns.length,5);
 assert.equal(read("aged").sections[0].totals.length,1);
 const count=read("count").sections[0];assert.deepEqual(count.rows[0][1],{blank:true});assert.equal(count.totals.length,1);
});
test("a code of the service is written in words of the paper's language, and nothing else is changed",()=>{
 for(const kind of Object.keys(COPIES))for(const lang of ["en","fr","bi"])assert.doesNotMatch(all(read(kind,lang)),/ORANGE_MONEY|MTN_MOMO|\bPOSTED\b|\bISSUED\b|\bCASH\b|\bLIABILITY\b/,kind+" "+lang);
 assert.match(all(read("interim","fr")),/Enregistré/);assert.match(all(read("deposit","bi")),/Orange Money/);assert.match(all(read("invoice","en")),/RC-412 · Cash/);assert.match(all(read("invoice","en")),/TVA0/,"a tax code stays a code");
 assert.equal(codeInWords("WAVE_WALLET","fr"),"Wave wallet");assert.equal(codeInWords("Espèces","fr"),"Espèces");
 assert.ok(read("deposit","en").sections.some(s=>s.title==="Amount in words, in French"));assert.ok(!read("deposit","fr").sections.some(s=>/in French/.test(s.title??"")));
});
test("a stored copy prints its own foot, never the hospital's lines of today",async()=>{
 const {layOut}=await import("../apps/web/components/print/print-engine.ts"),{STANDARD_PRINTING}=await import("../apps/web/components/print/print-settings.ts"),{letterheadModel}=await import("../apps/web/components/print/letterhead-model.ts");
 const hospital=letterheadModel({values:{hospitalName:"New name",openingHours:"HOURS OF TODAY",confidentialityLine:"LINE OF TODAY"}},{footerEn:"FOOTER OF TODAY"},"en");
 const paper=doc=>{const d=new JSDOM("<body><div></div></body>").window.document,root=d.querySelector("div");globalThis.Node??=d.defaultView.Node;layOut(d,root,{doc,lang:"en",settings:STANDARD_PRINTING,hospital:{...hospital,...doc.issuer},printedAt:"now"});return root.querySelector(".mp-page").textContent;};
 const stored=read("invoice","en");
 assert.doesNotMatch(paper(stored),/OF TODAY/);assert.equal(paper(stored).match(/Confidential: protected medical information\./g)?.length,1,"the stored line, once");
 assert.match(paper({...stored,record:undefined}),/FOOTER OF TODAY[\s\S]*LINE OF TODAY/,"any other paper keeps them");
});
test("a bill printed again keeps the image it was made with, not the logo and seal of today",async()=>{
 const {layOut}=await import("../apps/web/components/print/print-engine.ts"),{STANDARD_PRINTING}=await import("../apps/web/components/print/print-settings.ts"),{letterheadModel}=await import("../apps/web/components/print/letterhead-model.ts");
 const then="data:image/png;base64,T0xE",today=letterheadModel({values:{hospitalName:"H",logoMediaType:"image/png",logoBase64:"TkVX",sealMediaType:"image/png",sealBase64:"U0VBTA=="}},{},"en");
 const images=src=>{const doc=storedCopyDoc(COPIES.invoice("en").replace('src="data:,"',`src="${src}"`),{paper:"A4"}),d=new JSDOM("<body><div></div></body>").window.document,root=d.querySelector("div");
  layOut(d,root,{doc,lang:"en",settings:STANDARD_PRINTING,hospital:{...today,...doc.issuer},printedAt:"now"});
  return [root.querySelector(".mc-lh-emblem").getAttribute("src"),root.querySelector(".mc-lh-wm img").getAttribute("src")];};
 assert.deepEqual(images(then),[then,then]);
 assert.deepEqual(images("data:,"),[today.emblem,today.seal],"a copy without an image prints as before");
 assert.deepEqual(images("https://elsewhere.test/x.png"),[today.emblem,today.seal],"only an image the copy holds itself");
});
test("a person whose name could not be read is said in words, never as the start of an account reference",()=>{
 for(const [lang,said] of [["en","name not available"],["fr","nom non disponible"],["bi","nom non disponible · name not available"]]){
  const old=COPIES.receipt(lang).replaceAll("Claire MBAPPE (SYNTHETIC)","e60bf50d"),d=storedCopyDoc(old,{paper:"80mm"});
  assert.equal(d.printedBy,said);assert.equal(d.printedAt,"2026-12-27 09:32");assert.doesNotMatch(all(d),/e60bf50d/);
 }
 assert.equal(read("receipt").printedBy,"Claire MBAPPE (SYNTHETIC)","a name stays as stored");
 // The service reads the staff register with the names HR writes, and says the same words.
 const java=f=>readFileSync(new URL("../services/"+f,import.meta.url),"utf8"),hr=java("operations-core/src/main/java/org/medicuria/operations/HrPendingDecisions.java"),print=java("operations-core/src/main/java/org/medicuria/operations/billing/BillingPrintService.java");
 assert.match(hr,/path\("displayName"\)/);assert.match(hr,/path\("userRef"\)/);assert.doesNotMatch(hr,/"display_name"|"user_ref"/);
 assert.match(print,/put\("nameUnknown","name not available","nom non disponible"\)/);assert.doesNotMatch(print,/shortRef\(s\.get\("printedByRef"\)\)|shortRef\(r\.get\("cashier_id"\)\)/);
});
test("the account of a paper is the short reference of the billing desk, never the long one of the service",()=>{
 const long="3d51e94f-fbc2-4489-8df2-e91f8fa550a9";
 for(const lang of ["en","fr","bi"]){
  const d=storedCopyDoc(COPIES.deposit(lang).replaceAll("ACC-000124",long),{paper:"80mm"});
  assert.match(all(d),/3D51E94F/,lang);assert.ok(!all(d).includes(long),lang);
 }
});
test("a page that is not a stored copy gives no paper",()=>{assert.equal(storedCopyDoc("<html><body>signed out</body></html>",{}),null);});
test("billing has one way to print",()=>{
 const src=f=>readFileSync(new URL("../apps/web/components/billing-and-cashier/"+f,import.meta.url),"utf8");
 for(const f of ["cx/Preview.tsx","cx/Reports.tsx","PriceListPrint.tsx"]){assert.doesNotMatch(src(f),/\.print\(\)|cx-preview|@media print/,f);}
 assert.match(src("cx/Preview.tsx"),/<PrintPreview /);assert.match(src("PriceListPrint.tsx"),/printDocument\(docFromList/);
});
