// Audit W5-08 / W7-08: lab and imaging print through catalogue forms (P04, P05), never window.print; a report that is not
// released (lab) or verified (imaging) is refused; the laboratory fires its own event name.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {loadP04,presentP04} from "./laboratory-result-report.ts";
import {loadP03,presentP03} from "./specimen-collection-label.ts";
import {loadP05,verifiedReport} from "../imaging/radiology-report.ts";
import {LAB_RESULTS_CHANGED,labPrintPath} from "./events.ts";
import {imagingPrintPath} from "../imaging/print.ts";

const ORDER="11111111-1111-4111-8111-111111111111",PAT="22222222-2222-4222-8222-222222222222",REQ="33333333-3333-4333-8333-333333333333";
const reader=(routes)=>async url=>{const hit=Object.entries(routes).find(([k])=>url.endsWith(k));return hit?{status:200,body:hit[1]}:{status:404,body:{}};};

test("print addresses go to the catalogue forms and only for a real reference",()=>{
 assert.equal(labPrintPath(ORDER.toUpperCase()),"/workforce/printables/laboratory/laboratory-result-report?ref="+ORDER);
 assert.equal(imagingPrintPath(REQ),"/workforce/printables/radiology/radiology-report?ref="+REQ);
 assert.equal(labPrintPath("not-an-id"),"");
 assert.equal(LAB_RESULTS_CHANGED,"medicuria:lab-results-changed");
});

test("P04 is refused when no report has been released",async()=>{
 assert.deepEqual(await loadP04("bad",reader({})),{reason:"badRef"});
 const r=await loadP04(ORDER,reader({["orders/"+ORDER]:{orderId:ORDER,patientId:PAT},["orders/"+ORDER+"/reports"]:{reports:[]}}));
 assert.deepEqual(r,{reason:"notFound"});
});

test("P04 shows the clinical review only when the server recorded it",async()=>{
 const base={["orders/"+ORDER]:{orderId:ORDER,patientId:PAT,specimens:[]},["orders/"+ORDER+"/results"]:{results:[]},["orders/"+ORDER+"/critical"]:{notifications:[]},["read/"+PAT]:{legalName:"Test Patient"}};
 const notSigned=await loadP04(ORDER,reader({...base,["orders/"+ORDER+"/reports"]:{reports:[{reportVersion:1,releasedAt:"2026-12-01T10:00:00Z",resultIds:[]}]}}));
 assert.ok("records" in notSigned);
 const text=JSON.stringify(presentP04(notSigned.records,"en"));
 assert.match(text,/Not yet clinically reviewed/);
 const signed=await loadP04(ORDER,reader({...base,["orders/"+ORDER+"/reports"]:{reports:[{reportVersion:1,releasedAt:"2026-12-01T10:00:00Z",acknowledgedAt:"2026-12-01T11:00:00Z",resultIds:[]}]}}));
 assert.doesNotMatch(JSON.stringify(presentP04(signed.records,"fr")),/Pas encore revu/);
});

test("P05 prints only a verified radiology report",async()=>{
 assert.equal(verifiedReport({reports:[{status:"DRAFT",versionNo:1}]}),null);
 assert.equal(verifiedReport({reports:[{status:"VERIFIED",versionNo:1},{status:"VERIFIED",versionNo:2},{status:"DRAFT",versionNo:3}]}).versionNo,2);
 assert.deepEqual(await loadP05(REQ,reader({["requests/"+REQ]:{requestId:REQ,reports:[{status:"PRELIMINARY",versionNo:1}]}})),{reason:"notFound"});
});

test("the lab and imaging workspaces do not print the screen and the lab does not fire another module's event",()=>{
 for(const f of ["../../components/lab/drawn/LabFlow.tsx","../../components/lab/drawn/LabDrawnFrame.tsx","../../components/imaging/ImagingWorkbench.tsx"]){
  const src=readFileSync(new URL(f,import.meta.url),"utf8");
  assert.doesNotMatch(src,/window\.print\(/,f);
  // The billing queues are told through billing's own announceQueueChanged, never by firing its event by name.
  assert.doesNotMatch(src,/m19-queue-changed/,f);
 }
});

test("P04 specimen fields come from the order's own specimens; what the service does not return stays missing",async()=>{
 const reports={["orders/"+ORDER+"/reports"]:{reports:[{reportVersion:1,releasedAt:"2026-12-01T10:00:00Z",resultIds:[]}]}};
 const base={["orders/"+ORDER+"/results"]:{results:[]},["orders/"+ORDER+"/critical"]:{notifications:[]},["read/"+PAT]:{legalName:"Test Patient"},...reports};
 const one={accessionNo:"L-0001",collectedBy:"44444444-4444-4444-8444-444444444444",specimenTypeCode:"SERUM",containerCode:"SST",collectedAt:"2026-12-01T08:00:00Z",receivedAt:"2026-12-01T08:30:00Z",status:"RECEIVED"};
 const r=await loadP04(ORDER,reader({...base,["orders/"+ORDER]:{orderId:ORDER,patientId:PAT,specimens:[one]}}));
 const f=presentP04(r.records,"en").fields;
 assert.deepEqual(f.specimen_1,{value:"L-0001"});assert.deepEqual(f.specimen_2,{value:"SERUM"});assert.deepEqual(f.specimen_5,{value:"SST"});
 assert.deepEqual(f.specimen_3,{value:"2026-12-01 08:00 UTC"});assert.deepEqual(f.specimen_6,{value:"2026-12-01 08:30 UTC"});assert.deepEqual(f.specimen_7,{value:"Received"});
 assert.deepEqual(f.specimen_4,{gap:"notRecorded"},"no registered collector name: never an id, never guessed");
 const two=await loadP04(ORDER,reader({...base,["orders/"+ORDER]:{orderId:ORDER,patientId:PAT,specimens:[{accessionNo:"L-0001",status:"REJECTED",rejectReasonCode:"HAEMOLYSED"},{accessionNo:"L-0002",status:"AWAITING_COLLECTION"}]}}));
 const g=presentP04(two.records,"fr").fields;
 assert.deepEqual(g.specimen_7,{value:"L-0001: Refusé (motif HAEMOLYSED); L-0002: En attente de prélèvement"});
 for(const k of ["specimen_2","specimen_3","specimen_5","specimen_6"])assert.deepEqual(g[k],{gap:"notRecorded"},k);
 const none=presentP04((await loadP04(ORDER,reader({...base,["orders/"+ORDER]:{orderId:ORDER,patientId:PAT,specimens:[]}}))).records,"en").fields;
 for(const n of [1,2,3,5,6,7])assert.deepEqual(none["specimen_"+n],{gap:"notRecorded"});
 assert.deepEqual(await loadP04(ORDER,reader(reports)),{reason:"notFound"},"no order, no document");
});

test("P04 names the collector from the server's registered name only",async()=>{
 const base={["orders/"+ORDER+"/reports"]:{reports:[{reportVersion:1,releasedAt:"2026-12-01T10:00:00Z",resultIds:[]}]},["orders/"+ORDER+"/results"]:{results:[]},["orders/"+ORDER+"/critical"]:{notifications:[]}};
 const r=await loadP04(ORDER,reader({...base,["orders/"+ORDER]:{orderId:ORDER,patientId:PAT,specimens:[{accessionNo:"L-0001",collectedByName:"Synthetic Nurse",status:"COLLECTED"}]}}));
 assert.deepEqual(presentP04(r.records,"en").fields.specimen_4,{value:"Synthetic Nurse"});
});

test("P03 is bound to the real order: refused without an order or a labelled specimen, filled only from the order and the registry",async()=>{
 assert.deepEqual(await loadP03("bad",reader({})),{reason:"badRef"});
 assert.deepEqual(await loadP03(ORDER,reader({})),{reason:"notFound"},"no order, no document");
 assert.deepEqual(await loadP03(ORDER,reader({["orders/"+ORDER]:{orderId:ORDER,patientId:PAT,specimens:[{status:"AWAITING_COLLECTION"}]}})),{reason:"notFound"},"nothing to label");
 assert.deepEqual(await loadP03(ORDER,async()=>({status:503,body:{code:"module_not_authorized"}})),{reason:"dark"});
 const order={orderId:ORDER,patientId:PAT,priority:"URGENT",tests:["GLU","NA"],collectionConstraints:"Fasting 8 h",
  specimens:[{accessionNo:"L-0001",specimenTypeCode:"SERUM",containerCode:"SST",collectedAt:"2026-12-01T08:00:00Z",collectedByName:"Synthetic Nurse",identifiersVerified:["NAME","DOB"],status:"COLLECTED"}]};
 const r=await loadP03(ORDER,reader({["orders/"+ORDER]:order,["read/"+PAT]:{legalName:"Test Patient",patientNumber:"SPH-0000123"}}));
 const f=presentP03(r.records,"en").fields;
 assert.deepEqual(f.patient_1,{value:"Test Patient"});assert.deepEqual(f.patient_2,{value:"SPH-0000123"});assert.deepEqual(f.patient_3,{gap:"policy"});
 assert.deepEqual(f.labOrder_1,{value:"GLU"+String.fromCharCode(10)+"NA"});assert.deepEqual(f.labOrder_2,{value:"L-0001 / SERUM / 2026-12-01 08:00 UTC"});
 assert.deepEqual(f.labOrder_3,{value:"Synthetic Nurse / Fasting 8 h"});assert.deepEqual(f.labOrder_4,{value:"Urgent"});assert.deepEqual(f.labOrder_6,{value:"Synthetic Nurse"});
 assert.deepEqual(f.labOrder_5,{gap:"noSource"},"the ordering clinician is an id in the order read, so no name is printed");
 assert.deepEqual(f.specimen_4,{value:"Synthetic Nurse"});assert.deepEqual(f.specimen_7,{value:"Collected"});
 assert.deepEqual(f.label_1,{value:"Test Patient / SPH-0000123"});assert.deepEqual(f.label_2,{value:"L-0001"});assert.deepEqual(f.label_6,{value:"identifiers verified: NAME, DOB"});
 for(const k of ["label_3"])assert.deepEqual(f[k],{gap:"notIssued"});for(const k of ["label_4","label_5"])assert.deepEqual(f[k],{gap:"noSource"});
 assert.deepEqual(presentP03(r.records,"fr").fields.labOrder_4,{value:"Urgente"});
 const noPatient=presentP03((await loadP03(ORDER,reader({["orders/"+ORDER]:order}))).records,"en").fields;
 assert.deepEqual(noPatient.label_1,{gap:"notRecorded"});assert.deepEqual(noPatient.patient_1,{gap:"notRecorded"});
});

test("P04 names the lines the released report has no value for",()=>{
 const records={order:{orderId:ORDER,specimens:[]},results:{results:[{resultId:"r1",testCode:"ECBU",analyteCode:"PH",valueNumeric:"6"}]},reports:{reports:[{reportVersion:1,resultIds:["r1"],notReported:[{testCode:"ECBU",analyteCode:"CASTS"}]}]}};
 assert.deepEqual(presentP04(records,"en").fields.labResults_1,{value:"ECBU PH: 6\nECBU CASTS: Not reported"});
 assert.match(presentP04(records,"fr").fields.labResults_1.value,/ECBU CASTS: Non rendu/);
});
