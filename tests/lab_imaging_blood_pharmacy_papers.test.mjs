// Every paper of the laboratory, imaging, the blood bank, the mortuary and the pharmacy is a paper of the one print engine (components/print), with its
// number, its record of printing, its warnings and its signature places. Owner, 27 December 2026: one universal print and preview. Synthetic values only.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync,readdirSync} from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";
import * as sample from "./support/area-papers.mjs";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const web=createRequire(path.join(root,"apps/web/package.json")),ts=web("typescript");
const read=p=>readFileSync(path.join(root,p),"utf8").replace(/\r\n/g,"\n");
const C="apps/web/components/",files=new Map();
/** Loads a file of the web app with its own imports. */
function load(file){
 if(files.has(file))return files.get(file).exports;
 const mod={exports:{}};files.set(file,mod);
 if(file.endsWith(".json"))return mod.exports=JSON.parse(readFileSync(file,"utf8"));
 const js=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file.replace(/\.mjs$/,".ts"),compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","module","exports",js)(name=>{
  if(name.endsWith(".css"))return new Proxy({},{get:(_,k)=>k==="__esModule"?false:String(k)});
  if(!name.startsWith("."))return web(name);
  const base=path.resolve(path.dirname(file),name);
  for(const end of ["",".ts",".tsx",".mjs","/index.ts","/index.tsx"])if(existsSync(base+end)&&/\.\w+$/.test(base+end))return load(base+end);
  throw new Error("not found: "+name+" from "+file);
 },mod,mod.exports);
 return mod.exports;
}
const use=p=>load(path.join(root,p)),KIND=/^[A-Z][A-Z0-9_]{1,47}$/,REF=/^[A-Za-z0-9._:-]{1,120}$/;

test("each pharmacy paper keeps its size, its code, its reference and its record of printing",()=>{
 const {pharmacyDoc}=use(C+"pharmacy/drawn/prints-doc.ts"),{DOCLIST,docRecord,docTable}=use(C+"pharmacy/drawn/prints-data.ts");
 for(const m of DOCLIST){
  const doc=pharmacyDoc(m.id,sample.pharmacyData,0),said=JSON.stringify(doc);
  assert.deepEqual(doc.title,{fr:m.fr,en:m.en},m.id);assert.ok(said.includes(m.code),m.id+" says its code");
  assert.match(doc.record.kind,KIND);assert.match(doc.record.ref,REF,m.id);assert.equal(doc.record.ref,docRecord(m.id,sample.pharmacyData));
  if(m.paper==="100x75")assert.deepEqual([doc.kind,doc.label],["label",{width:100,height:75}],m.id);
  else{assert.equal(doc.paper,m.paper,m.id);assert.equal(doc.signs,m.paper==="80mm"?undefined:"standard",m.id);assert.ok(doc.date,m.id);}
  assert.ok(!said.includes("DUPLICATA"),m.id);assert.ok(JSON.stringify(pharmacyDoc(m.id,sample.pharmacyData,1)).includes("DUPLICATA · DUPLICATE #1"),m.id+": the second print says so");
  // No row of the paper is lost on the way.
  const t=docTable(m.id,sample.pharmacyData);
  if(doc.kind!=="label")assert.equal(doc.sections.filter(x=>x.type==="table").reduce((n,x)=>n+x.rows.length,0),t.rows.length+(t.second?.rows.length??0),m.id);
 }
 const sheet=pharmacyDoc("countsheet",sample.pharmacyData,0).sections[0];
 assert.equal(sheet.byHand,true);assert.deepEqual(sheet.rows[0].at(-1),{blank:true},"the counted quantity is written by hand");
 const daily=pharmacyDoc("daily",sample.pharmacyData,0);assert.equal(daily.kind,"report");assert.ok(daily.period);assert.deepEqual(daily.sections.map(x=>x.type),["figures","table","table"],"figures first, then the tables");
 assert.ok(JSON.stringify(pharmacyDoc("rxsheet",sample.pharmacyData,0).subject).includes("not read, check with the patient"),"allergies that were not read are said");
 const early=pharmacyDoc("label",{...sample.pharmacyData,dispense:{...sample.pharmacyData.dispense,status:"AUTHORIZED"}},0);
 assert.match(early.sections[0].html,/NON REMIS · NOT YET HANDED OVER/,"a label before the hand-over says so first");
});
test("a destroyed medicine has its certificate with the witness's name, and nobody is named who was not there",()=>{
 const {pharmacyDoc}=use(C+"pharmacy/drawn/prints-doc.ts"),{toDestroy}=use(C+"pharmacy/drawn/prints-data.ts");
 const A="00000000-0000-4000-8000-0000000000a1",B="00000000-0000-4000-8000-0000000000b2",W="00000000-0000-4000-8000-0000000000c3";
 const move={movementId:"00000000-0000-4000-8000-00000000000d",movementType:"ADJUST_OUT",reasonCode:"EXPIRED_WRITE_OFF",status:"APPROVED",productCode:"SYN",batchNo:"SYN-1",quantity:"4.0000",proposedBy:A,decidedBy:B};
 const staff=id=>({[A]:"SYNTHETIC Writer",[B]:"SYNTHETIC Approver",[W]:"SYNTHETIC Witness"})[id]??"";
 const paper=(m,controlled)=>pharmacyDoc("destroyed",{...sample.pharmacyData,staff,move:{...move,...m},controlled},0),fact=(doc,fr)=>doc.subject.find(([k])=>k.fr===fr)?.[1];
 assert.match(fact(paper({}),"Témoin"),/Witness not recorded/,"who approved is not the witness");assert.match(fact(paper({}),"Approuvé par"),/SYNTHETIC Approver/);
 assert.match(fact(paper({witnessId:W}),"Témoin"),/^SYNTHETIC Witness/);
 assert.match(fact(paper({decidedBy:A}),"Témoin"),/Witness not recorded/,"one person alone is not their own witness");
 assert.equal(fact(paper({},true),"Médicament contrôlé"),"Oui · Yes");assert.equal(fact(paper({}),"Médicament contrôlé"),undefined,"not read: not said");
 assert.equal(paper({}).record.ref,move.movementId);assert.equal(paper({}).signs,"standard");
 // Only what was approved to be destroyed has a certificate.
 assert.deepEqual([{},{status:"PROPOSED"},{reasonCode:"LOST"},{movementType:"RETURN",returnOutcome:"DESTROY"},{movementType:"RETURN",returnOutcome:"BACK_TO_STOCK"}].map(x=>toDestroy({...move,...x})),[true,false,false,true,false]);
 assert.match(read(C+"pharmacy/drawn/PharmacyDrawnPages.tsx"),/certificate=\{\(\)=>\{setGone\(m\);setDoc\("destroyed"\);\}\}/);
});
test("the laboratory report keeps every line, its flags, what was done and who signed, in both languages",()=>{
 const {resultReportDoc}=use(C+"lab/drawn/LabFlow.tsx"),doc=resultReportDoc(sample.labReport),said=JSON.stringify(doc);
 assert.equal(doc.bilingual,true);assert.deepEqual(doc.title,{en:"LABORATORY RESULT REPORT",fr:"COMPTE RENDU D’ANALYSES"});assert.equal(doc.number,"LABABCDEFGH23 · version 2");
 assert.deepEqual(doc.record,{kind:"LAB_RESULT_REPORT",ref:sample.labReport.report.reportId,version:2,title:"Laboratory result report"});
 const table=doc.sections[0];assert.equal(table.rows.length,6,"two lines without a value are said too");assert.equal(table.groups.length,2);
 assert.deepEqual(table.rows.map(r=>r[2]?.text??null),["LL","H",null,null,null,null]);assert.deepEqual([table.rows[0][1].tone,table.rows[0][2].tone],["critical","critical"],"a critical value says so, so it prints on solid red");
 assert.ok(!table.rows[1][1].tone&&table.rows[1][1].alert&&!table.rows[2][1].alert,"an abnormal value that is not critical is marked, not red");
 assert.equal(doc.subject.length,12);assert.deepEqual(doc.signs.map(x=>x.name),["SYNTHETIC A. Fouda","Dr SYNTHETIC B. Etame","Dr SYNTHETIC B. Etame"]);
 assert.match(said,/told to Dr SYNTHETIC C\. Mbarga/);assert.match(said,/it replaces version 1/);assert.match(said,/58410-2/);
});
test("tube labels: 70 by 40 mm, one after the other, with one record for the print",()=>{
 const {labelDoc}=use(C+"lab/specimen-label.ts"),doc=labelDoc([sample.tube,{...sample.tube,accession:"LABABCDEFGH24"}]);
 assert.deepEqual(doc.label,{width:70,height:40});assert.deepEqual(doc.sections.map(x=>x.type),["drawing","sheet","drawing"]);
 assert.match(doc.record.ref,REF);assert.equal(doc.record.ref,"LABABCDEFGH23_LABABCDEFGH24");
 assert.match(read(C+"lab/print-specimen-label.ts"),/if\(!labels\.length\|\|typeof document==="undefined"\)return false;/);
});
test("imaging: a register is a list, a document of one request says its facts and leaves the line to sign",()=>{
 const {imagingDoc}=use(C+"imaging-drawn/ImagingDrawnPrint.tsx");
 const list=imagingDoc({...sample.imagingRegister(3),note:"Latest 200."});assert.equal(list.kind,"list");assert.equal(list.sections[0].rows.length,3);assert.equal(list.sections[0].note,"Latest 200.");
 const form=imagingDoc(sample.imagingConsent);assert.equal(form.sections[0].rows.length,5);assert.deepEqual(form.signs,[{label:"Patient or guardian signature"}]);
 assert.equal(imagingDoc({...sample.imagingConsent,facts:"label"}).kind,"label");for(const d of [list,form])assert.equal(d.record.kind,"IMAGING_REGISTER");
});
test("the mortuary record stays a sample on paper, and no paper of these areas has its own print window or paper rules",()=>{
 const m=read(C+"MortuaryWorkbench.tsx");assert.match(m,/printDocument\(custodyDoc\(record\),language\)/);assert.match(m,/warnings:\[say\("SAMPLE ONLY/);
 for(const dir of ["lab","lab/drawn","imaging-drawn","pharmacy","pharmacy/drawn","blood-bank"])for(const f of readdirSync(path.join(root,C+dir)).filter(f=>/\.(tsx?|css)$/.test(f))){
  const s=read(C+dir+"/"+f).replace(/\/\*[\s\S]*?\*\//g,"");
  assert.doesNotMatch(s,/window\.print\(|printWithRelease|<PrintLetterhead|createElement\("iframe"\)|@page/,dir+"/"+f);
  for(const rule of s.match(/@media print\{[\s\S]*?\}\s*\}/g)??[])assert.match(rule,/display:none/,dir+"/"+f+" may only hide");
 }
});
test("the pharmacy papers name their department, and what is critical says so from the stored state",()=>{
 const {pharmacyDoc}=use(C+"pharmacy/drawn/prints-doc.ts");
 for(const id of ["label","shelf","slip","daily"])assert.deepEqual(pharmacyDoc(id,sample.pharmacyData,0).department,{fr:"Pharmacie",en:"Pharmacy"},id);
 const result=read(C+"dashboards/doctor/drawn/ResultReport.tsx"),sheet=read(C+"dashboards/doctor/drawn/ReportSheet.tsx"),theatre=read(C+"surgery-and-theatre/M14Workbench.tsx"),cssd=read(C+"surgery-and-theatre/TheatreCssd.tsx");
 assert.equal(result.split('data-critical={tone(flag)==="urg"?"":undefined}').length,3,"the value and its flag");assert.match(result,/v\.criticalFinding===true&&<p data-critical="">/);
 assert.match(sheet,/r\.critical\?<span key="f" data-critical="">/);assert.match(theatre,/\{text:w\("WRONG"\),tone:"critical"\}/);assert.match(cssd,/tone:c\.indicator==="FAIL"\?"critical":undefined/);
});

test("a problem that carries a record instead of words prints its kind, never [object Object]",()=>{
 const {pharmacyDoc}=use(C+"pharmacy/drawn/prints-doc.ts");
 const said=JSON.stringify(pharmacyDoc("problems",{...sample.pharmacyData,exceptions:[{exceptionId:"00000000-0000-4000-8000-000000000009",kind:"STOP_REQUESTED",status:"OPEN",evidence:{note:"x",dispenseStatusAtStop:"AUTHORIZED"}}]},0));
 assert.ok(!said.includes("object Object"));assert.equal(said.match(/Stop requested/g)?.length,2,"as its type and as what happened");
});

test("an imaging paper says yes or no in words, never a cross that reads as chosen",()=>{
 const {studyDocLines}=use(C+"imaging-drawn/ReportKit.tsx");
 const of=(k,d,fr)=>Object.fromEntries(studyDocLines(k,d,fr).map(l=>l.cells));
 assert.equal(of("request",{contrastRequired:false},false)["Contrast required"],"No");assert.equal(of("request",{contrastRequired:true},true)["Produit de contraste requis"],"Oui");
 assert.equal(of("consent",{contrastRequired:false,screeningAnswers:{"Kidney disease":false}},false)["Kidney disease"],"No");
 assert.equal(of("handover",{releasedAt:"2026-12-26T08:00:00Z",releaseIdentityChecked:true},false)["Identity checked"],"Yes");
});

test("the critical finding record names who was called, who was reached and who confirmed",()=>{
 const {studyDocLines}=use(C+"imaging-drawn/ReportKit.tsx");
 const alert={status:"Acknowledged",recipientName:"Dr Synthetic",raisedAt:"2026-12-26T08:00:00Z",acknowledgedBy:"Dr Other",acknowledgedAt:"2026-12-26T08:20:00Z",attempts:[{attemptedAt:"2026-12-26T08:05:00Z",methodCode:"Phone",outcomeCode:"Reached",attemptedBy:"R. Caller",reachedStaffId:"Dr Other"}]};
 const got=Object.fromEntries(studyDocLines("critrec",{criticalAlerts:[alert]},false).map(l=>l.cells));
 assert.equal(got["Doctor to be told"],"Dr Synthetic");assert.match(got["Call 1"],/Phone · Reached · by R\. Caller · reached: Dr Other/);assert.equal(got["Acknowledged by"],"Dr Other");
});

test("the doctor's report is made only when the doctor's own name is read",()=>{
 assert.match(read(C+"dashboards/doctor/drawn/ReportSheet.tsx"),/const waits=directory\.phase==="loading"\|\|\[\.\.\.ids/);
});
