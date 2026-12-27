// Clinical documents for doctors: "Clinical documents" in the doctor's menu opened only the M31 document-record workbench
// (template title, digest, storage reference), which has no link to a patient, so no clinical document of any patient ever showed.
// The patient's clinical documents are the notes recorded on each visit (clinical-core note index and note read).
// This test covers the pure helpers that turn those reads into one list, and the screen wiring.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";

const root=resolve(fileURLToPath(new URL("..",import.meta.url)));
const read=p=>readFileSync(resolve(root,p),"utf8");
const lib=await import(new URL("../apps/web/lib/clinical-documents/clinical-documents.mjs",import.meta.url).href);

const P="0b0b0b0b-1111-4222-8333-444444444444";
const E1="1c1c1c1c-1111-4222-8333-444444444444";
const E2="2d2d2d2d-1111-4222-8333-444444444444";
const N1="3e3e3e3e-1111-4222-8333-444444444444";
const N2="4f4f4f4f-1111-4222-8333-444444444444";
const N3="5a5a5a5a-1111-4222-8333-444444444444";
const S1="6b6b6b6b-1111-4222-8333-444444444444";

test("the doctor's Clinical documents screen shows the patient's documents first, and keeps the record workbench",()=>{
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 const branch=page.slice(page.indexOf('if(screenId==="M31-S04")'),page.indexOf('if(screenId==="M31-S05")'));
 assert.match(branch,/\{id:"patient"[^}]*content:<ClinicalDocuments role=\{nurse\?"nurse":undefined\}\/>\}/,"first tab is the patient's clinical documents (the nurse gets the nurse's New buttons)");
 assert.ok(branch.indexOf("ClinicalDocuments")<branch.indexOf("content:workbench"),"patient documents come before the record workbench");
 assert.match(branch,/content:workbench/,"the M31 record workbench stays for document administrators");
});

test("visits are read most recent first, at most the limit, valid identifiers only",()=>{
 const rows=[
  {patientId:P,encounterId:E1,stage:"FINISHED",revision:3,startedAt:"2026-11-01T08:00:00Z",updatedAt:"2026-11-02T08:00:00Z"},
  {patientId:P,encounterId:E2,stage:"ACTIVE",revision:1,startedAt:"2026-12-01T08:00:00Z",updatedAt:"2026-12-01T09:00:00Z"},
  {patientId:P,encounterId:"not-a-uuid",stage:"ACTIVE",revision:1,startedAt:null,updatedAt:"2026-12-05T09:00:00Z"},
  {patientId:"other",encounterId:N3,stage:"ACTIVE",revision:1,startedAt:null,updatedAt:"2026-12-05T09:00:00Z"}
 ];
 assert.deepEqual(lib.visitsToRead(rows,P).map(v=>v.encounterId),[E2,E1]);
 assert.deepEqual(lib.visitsToRead(rows,P,1).map(v=>v.encounterId),[E2]);
 assert.deepEqual(lib.visitsToRead(null,P),[]);
});

test("the note index answer becomes document rows that carry their visit; another patient's answer is refused",()=>{
 const visit={encounterId:E1,stage:"FINISHED",startedAt:"2026-11-01T08:00:00Z",updatedAt:"2026-11-02T08:00:00Z"};
 const body={resource:"note-index",patientId:P,encounterId:E1,data:{notes:[
  {id:N1,status:"SIGNED",title:"Consultation note",confidential:false,parent:null},
  {id:N2,status:"DRAFT",title:"",confidential:true,parent:null},
  {id:N3,status:"SIGNED",title:"Amendment",confidential:false,parent:N1}
 ],nextId:null}};
 const rows=lib.documentRows(body,P,visit);
 assert.equal(rows.length,3);
 assert.deepEqual(rows[0],{key:"note:"+N1,type:"note",at:"2026-11-01T08:00:00Z",id:N1,title:"Consultation note",status:"SIGNED",group:"signed",confidential:false,parent:null,encounterId:E1,visitStage:"FINISHED",visitAt:"2026-11-01T08:00:00Z"});
 assert.equal(rows[1].group,"progress");
 assert.equal(rows[2].parent,N1);
 assert.equal(lib.documentRows({...body,patientId:"x"},P,visit),null);
 assert.equal(lib.documentRows({...body,encounterId:E2},P,visit),null);
 assert.equal(lib.documentRows({data:{items:[]}},P,visit),null,"a different answer shape is an error, never an empty list");
});

test("status groups",()=>{
 assert.equal(lib.statusGroup("SIGNED"),"signed");
 assert.equal(lib.statusGroup("AMENDED"),"signed");
 assert.equal(lib.statusGroup("REVIEW"),"progress");
 assert.equal(lib.statusGroup("READY"),"progress");
 assert.equal(lib.statusGroup("ENTERED_IN_ERROR"),"error");
});

test("merging visit reads: a failed visit is reported, never shown as no documents",()=>{
 const ok={kind:"ok",rows:[{id:N1,group:"signed",visitAt:"2026-11-01T08:00:00Z"}]};
 const later={kind:"ok",rows:[{id:N2,group:"signed",visitAt:"2026-12-01T08:00:00Z"}]};
 const failed={kind:"failed",status:503};
 const merged=lib.mergeVisitReads([ok,failed,later]);
 assert.deepEqual(merged.rows.map(r=>r.id),[N2,N1],"most recent visit first");
 assert.equal(merged.failed,1);
 assert.equal(merged.state,"partial");
 assert.equal(lib.mergeVisitReads([failed,failed]).state,"failed");
 assert.equal(lib.mergeVisitReads([{kind:"failed",status:403}]).state,"denied");
 assert.equal(lib.mergeVisitReads([{kind:"failed",status:401}]).state,"login");
 assert.equal(lib.mergeVisitReads([{kind:"ok",rows:[]}]).state,"ready");
 assert.equal(lib.mergeVisitReads([]).state,"ready");
});

test("an opened note is accepted only for the requested document of this patient and visit",()=>{
 const note={id:N1,status:"SIGNED",author:S1,title:"Consultation note",body:"Text",confidential:false,signer:S1,signedAt:"2026-11-01T09:00:00Z",cosignPending:false,sections:{plan:"Rest"}};
 const body={resource:"note",patientId:P,encounterId:E1,data:note};
 assert.deepEqual(lib.documentDetail(body,P,E1,N1),note);
 assert.equal(lib.documentDetail(body,P,E1,N2),null);
 assert.equal(lib.documentDetail({...body,patientId:"x"},P,E1,N1),null);
 assert.equal(lib.documentDetail({...body,data:{...note,sections:null}},P,E1,N1),null);
});

test("section names are shown as words, never as raw keys",()=>{
 assert.equal(lib.sectionLabel("chiefComplaint"),"Chief complaint");
 assert.equal(lib.sectionLabel("history_of_present_illness"),"History of present illness");
 assert.equal(lib.sectionLabel("plan"),"Plan");
});

test("the screen reads only the existing allow-listed clinical routes, and carries no identifier in a link",()=>{
 const src=read("apps/web/components/clinical-documents/ClinicalDocuments.tsx");
 assert.match(src,/\/api\/clinical\/longitudinal\/"\+/);
 assert.match(src,/note-index\?limit=100/);
 assert.match(src,/"encounter-worklist-patient\/"\+/);
 assert.match(src,/<DetailPanel/);
 assert.match(src,/className="list-rows"/);
 // FINAL-doctor.html (13 Dec): the drawn Open is the platform Open button on the 32px row scale.
 assert.match(src,/className=\{"button-open "\+styles\.rowOpen\}/);
 assert.doesNotMatch(src,/localStorage|sessionStorage/);
 assert.doesNotMatch(src,/href=\{[^}]*(patient|encounter)Id/);
});

test("the note editor's sections are named in English and French",()=>{
 assert.equal(lib.sectionLabel("history","fr"),"Anamnèse");
 assert.equal(lib.sectionLabel("examination","en"),"Examination");
 assert.equal(lib.sectionLabel("assessment","fr"),"Évaluation");
});

const O1="7c7c7c7c-1111-4222-8333-444444444444";
const O2="8d8d8d8d-1111-4222-8333-444444444444";
const R1="9e9e9e9e-1111-4222-8333-444444444444";

test("a discharge is a confirmed outcome of this patient; proposed, cancelled or another patient's outcome is not",()=>{
 const visit={encounterId:E1,startedAt:"2026-11-01T08:00:00Z"};
 const body={outcomeId:R1,patientId:P,outcome:"DISCHARGED",status:"CONFIRMED",reason:"RECOVERED",proposedBy:S1,proposedAt:"2026-11-03T08:00:00Z",confirmedBy:S1,confirmedAt:"2026-11-03T09:00:00Z"};
 const d=lib.dischargeDoc(body,P,visit);
 assert.equal(d.type,"discharge");assert.equal(d.id,E1);assert.equal(d.at,"2026-11-03T09:00:00Z");assert.equal(d.data.reason,"RECOVERED");
 assert.equal(lib.dischargeDoc({...body,status:"PROPOSED"},P,visit),null);
 assert.equal(lib.dischargeDoc({...body,outcome:"ADMISSION_CANCELLED"},P,visit),null);
 assert.equal(lib.dischargeDoc({...body,patientId:E2},P,visit),null);
});

test("a laboratory report is an order with verified or amended results; entered or superseded results are not released",()=>{
 const orders=lib.labOrders({orders:[
  {orderId:O1,patientId:P,encounterId:E1,requestedAt:"2026-11-01T08:00:00Z",testCodes:["FBC"],priority:"ROUTINE"},
  {orderId:O2,patientId:P,encounterId:E1,requestedAt:"2026-12-01T08:00:00Z",testCodes:["CRP"]},
  {orderId:N3,patientId:E2,requestedAt:"2026-12-02T08:00:00Z"}]},P);
 assert.deepEqual(orders.map(o=>o.orderId),[O2,O1],"newest first, this patient only");
 assert.equal(lib.labOrders({items:[]},P),null);
 const doc=lib.labReportDoc(orders[1],{results:[
  {resultId:R1,testCode:"FBC",analyteCode:"HB",valueNumeric:12.5,unit:"g/dL",status:"VERIFIED",verifiedAt:"2026-11-02T08:00:00Z",verifiedBy:S1,interpretation:"NOT_EVALUATED"},
  {resultId:N1,testCode:"FBC",analyteCode:"WBC",valueNumeric:7,unit:"10^9/L",status:"ENTERED"}]});
 assert.equal(doc.type,"lab");assert.equal(doc.id,O1);assert.equal(doc.status,"VERIFIED");assert.equal(doc.at,"2026-11-02T08:00:00Z");
 assert.equal(doc.data.results.length,1);assert.equal(doc.data.results[0].value,"12.5");
 assert.equal(lib.labReportDoc(orders[1],{results:[{resultId:R1,status:"ENTERED"}]}),null,"nothing released yet");
 assert.equal(lib.labReportDoc(orders[1],{items:[]}),undefined,"a different answer is a failure");
 assert.equal(lib.labReportDoc(orders[1],{results:[{status:"AMENDED",valueText:"Positive"}]}).status,"AMENDED");
});

test("referral letters exist only once the referral was sent, and only for this patient",()=>{
 const page={items:[
  {id:R1,patient_ref:P,status:"SENT",reason_code:"CARDIOLOGY_REVIEW",urgency:"URGENT",recipient_facility:"HOSP-B",created_at:"2026-11-05T08:00:00Z",updated_at:"2026-11-06T08:00:00Z"},
  {id:N1,patient_ref:P,status:"DRAFT",created_at:"2026-11-07T08:00:00Z"},
  {id:N2,patient_ref:E2,status:"SENT",created_at:"2026-11-07T08:00:00Z"}],nextCursor:"x"};
 const docs=lib.referralDocs(page,P);
 assert.equal(docs.length,1);assert.equal(docs[0].type,"referral");assert.equal(docs[0].at,"2026-11-06T08:00:00Z");assert.equal(docs[0].data.urgency,"URGENT");
 assert.equal(lib.referralDocs({referrals:[]},P),null);
 assert.deepEqual([...lib.LETTER_REFERRAL_STATES],["SENT","ACCEPTED","TRANSFERRED","ATTENDED","CLOSED"]);
});

test("prescriptions are this patient's medication orders past draft",()=>{
 const docs=lib.prescriptionDocs({items:[
  {orderId:O1,patientId:P,status:"AUTHORIZED",medication:"Amoxicillin 500 mg",prescriberId:S1,updatedAt:"2026-11-04T08:00:00Z",priority:"ROUTINE"},
  {orderId:O2,patientId:P,status:"DRAFT",medication:"Paracetamol"},
  {orderId:N1,patientId:E2,status:"AUTHORIZED",medication:"Other"}]},P);
 assert.equal(docs.length,1);assert.equal(docs[0].title,"Amoxicillin 500 mg");assert.equal(docs[0].data.prescriberId,S1);
 assert.equal(lib.prescriptionDocs({orders:[]},P),null);
});

test("sources are merged newest first, counted by type, filtered, and every source that is not complete is reported",()=>{
 const merged=lib.combineSources([
  {type:"note",state:"ready",docs:[{key:"note:1",type:"note",at:"2026-11-01T08:00:00Z"}]},
  {type:"lab",state:"partial",docs:[{key:"lab:1",type:"lab",at:"2026-12-01T08:00:00Z"}]},
  {type:"imaging",state:"unavailable",docs:[]},
  {type:"referral",state:"limited",docs:[{key:"referral:1",type:"referral",at:"2026-11-15T08:00:00Z"}]},
  {type:"discharge",state:"denied",docs:[]},
  {type:"prescription",state:"ready",docs:[{key:"prescription:1",type:"prescription",at:null}]}
 ]);
 assert.deepEqual(merged.docs.map(d=>d.key),["lab:1","referral:1","note:1","prescription:1"]);
 assert.deepEqual(merged.problems,[{type:"lab",state:"partial"},{type:"imaging",state:"unavailable"},{type:"referral",state:"limited"},{type:"discharge",state:"denied"}]);
 assert.deepEqual(lib.typeCounts(merged.docs),{all:4,note:1,lab:1,imaging:0,referral:1,discharge:0,prescription:1});
 assert.deepEqual(lib.filterByType(merged.docs,"lab").map(d=>d.key),["lab:1"]);
 assert.equal(lib.filterByType(merged.docs,"all").length,4);
 assert.equal(lib.failureState(401),"login");assert.equal(lib.failureState(403),"denied");assert.equal(lib.failureState(503),"failed");
 assert.match(lib.IMAGING_GAP,/patients\/\{patientId\}\/reports/);
});

test("a nurse gets the drawn New buttons; other roles keep the doctor set",()=>{
 const ui=read("apps/web/components/clinical-documents/ClinicalDocuments.tsx");
 assert.match(ui,/export default function ClinicalDocuments\(\{role,pageMore\}:\{role\?:"nurse";/);
 for(const word of ["New nursing note","New care plan","New transfer note","New discharge instructions","Nouvelle note infirmière","Nouveau plan de soins"])assert.ok(ui.includes(word),word);
 assert.match(ui,/data-documents-new="nurse"/);
 assert.match(ui,/data-documents-new=""/,"the doctor set is still there");
});
test("missing buttons of the doctor: the chosen patient goes on, and a signed prescription is printed after the visit",()=>{
 const src=p=>readFileSync(new URL("../apps/web/components/"+p,import.meta.url),"utf8");
 const docs=src("clinical-documents/ClinicalDocuments.tsx"),record=src("encounters/PatientRecord.tsx"),forms=src("dashboards/doctor/drawn/DoctorAdtForms.tsx");
 assert.match(docs,/<PatientTaskLink screen="M04-S07" patient=\{patient\}/);assert.match(docs,/<PatientTaskLink screen="M16-S02" patient=\{patient\}/);
 assert.match(docs,/d\.type==="imaging"&&d\.status==="VERIFIED"\?imagingPrintPath/,"only a verified imaging report has a paper");
 assert.match(forms,/start\?null:takeActivePatient\(\)/,"admission, transfer and discharge do not ask for the patient again");
 assert.match(record,/go\("M02-S04"\)\} query=\{\{view:"book"\}\}/);
 assert.doesNotMatch(record,/docsWhy/);assert.match(record,/\?\.confidential===false/,"a confidential or unread document is counted, not listed");
 const panel=src("dashboards/doctor/drawn/OrderPanel.tsx"),print=src("dashboards/doctor/drawn/OrderForPatient.tsx");
 assert.match(panel,/rx&&order\.status==="AUTHORIZED"&&<Btn icon=\{Printer\}/);assert.match(print,/"detail\/"\+orderId/);assert.match(print,/kind="print" paperKind="rx"/);
});

test("a document cannot be printed while the patient's name is still being read",()=>{
 const page=read("apps/web/components/clinical-documents/ClinicalDocuments.tsx");
 assert.match(page,/disabled=\{printed\[openPatient\]\?\.loading\} onClick=\{\(\)=>print\(d\)\}/);
});
