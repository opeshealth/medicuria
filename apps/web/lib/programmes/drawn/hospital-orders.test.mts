/** The malaria line keeps the hospital's own order, and a report is "Sent" only with who, when and how. Needs no database, browser or running service. */
import test from "node:test";
import assert from "node:assert/strict";
import {CONNECTORS} from "./connectors.ts";
import {SPEC} from "./spec.generated.ts";
import {ORDER_WORDS,SENT_FIELDS,isPatientField,orderKindOf,orderList,orderRows,sentBody,sentOf} from "./hospital-orders.ts";
const ID="0b0c8a5e-1111-4222-8333-944455556666",P="1b0c8a5e-1111-4222-8333-944455556666";

test("a typed report becomes ready, and sent only when a person writes who, when and how",()=>{
 for(const screen of ["idsr","mreport","notify","expend","access"]){
  const step=SPEC.screens[screen].acts.find(a=>a.id==="sent")!;
  assert.deepEqual([step.from,step.to],[["READY"],"SENT"],screen);
  assert.ok(SPEC.screens[screen].acts.every(a=>a.id==="sent"||a.to!=="SENT"),screen+": no other step says Sent");
  const reg=CONNECTORS[screen].also!.find(a=>a.tag==="register")!;
  const ready=reg.read.row({id:ID,status:"READY",version:3}),write=CONNECTORS[screen].steps!.sent;
  assert.equal(ready.st,"READY");assert.equal(write.when!(ready),true);assert.equal(write.path(ready),"registers/"+screen+"/"+ID+"/sent");
  assert.equal(write.body({sentBy:"Records office"},ready),null,"three facts are needed");
  assert.deepEqual(write.body({sentBy:" Records office ",sentOn:"2026-12-24",sentWay:SENT_FIELDS[2].opts[3]},ready),{expectedVersion:3,reason:null,sentBy:"Records office",sentOn:"2026-12-24",sentWay:"EMAIL"});
  // A row called Sent before anyone could write it is not shown as sent.
  assert.equal(reg.read.row({id:ID,status:"SENT",version:3}).st,"READY");
  assert.equal(reg.read.row({id:ID,status:"SENT",version:4,sentBy:"A",sentOn:"2026-12-24",sentWay:"PAPER"}).st,"SENT");
 }
 const own=CONNECTORS.notify.read.row({id:ID,drawnStatus:"PENDING_OWNER_APPROVAL",drawnVersion:2});
 assert.equal(own.st,"READY");assert.equal(CONNECTORS.notify.steps!.sent.path(own),"drawn/notify/"+ID+"/sent");
 const keyed=CONNECTORS.access.read.row({period:"2026-11",drawnKey:"2026-11",drawnStatus:"PENDING_OWNER_APPROVAL",drawnVersion:2});
 assert.equal((CONNECTORS.access.steps!.sent.body({sentBy:"A B",sentOn:"2026-12-24",sentWay:SENT_FIELDS[2].opts[0]},keyed) as {key:string;sentWay:string}).sentWay,"PAPER");
 assert.equal(sentBody({}),null);assert.equal(sentOf({}),null);
 assert.deepEqual(sentOf({drawnSentBy:"A",drawnSentOn:"2026-12-24",drawnSentWay:"PHONE"}),["A","2026-12-24","By telephone|Par téléphone"]);
});
test("a malaria line takes the order of its patient, and keeps it once",()=>{
 assert.equal(orderKindOf("fever"),null);
 for(const [screen,kind] of [["mtest","test"],["plan","medicine"],["severe","stay"]] as const){
  assert.equal(orderKindOf(screen),kind);assert.ok(orderList(kind,P).includes(P));assert.ok(ORDER_WORDS[kind].en.denied&&ORDER_WORDS[kind].fr.denied);
  const row=CONNECTORS[screen].also!.find(a=>a.tag==="register")!.read.row({id:ID,status:"NEW",version:1,patientRef:P});
  const w=CONNECTORS[screen].steps!.order;
  assert.equal(w.when!(row),true);assert.equal(w.body({},row),null);
  assert.deepEqual(w.body({ownerRef:P},row),{expectedVersion:1,reason:null,ownerRef:P});
  assert.equal(w.when!({...row,raw:{...row.raw,ownerRef:P}}),false);
 }
 const made=CONNECTORS.plan.create!.body({f0:"MAL-1",f1:"12",f2:"As prescribed",f3:"2026-12-26",patientRef:P,ownerRef:ID}) as {values:Record<string,unknown>};
 assert.equal(made.values.patientRef,P);assert.equal(made.values.ownerRef,ID);
});
test("the orders of a patient are read from their owner; cancelled ones and drafts are left out",()=>{
 const rows=orderRows("test",{orders:[{orderId:ID,status:"REQUESTED",requestedAt:"2026-12-20T08:00:00Z"},{orderId:P,status:"CANCELLED"}]},()=>"Malaria smear");
 assert.deepEqual(rows,[{id:ID,what:"Malaria smear",at:"2026-12-20T08:00:00Z"}]);
 assert.equal(orderRows("medicine",{items:[{orderId:ID,status:"DRAFT"}]},()=>"")!.length,0);
 assert.equal(orderRows("stay",{error:"x"},()=>""),null,"a refusal is never an empty list");
});
test("a patient is chosen, never typed",()=>{
 for(const s of Object.values(SPEC.screens))for(const f of s.f)if(/^Patient record/.test(f.en))assert.ok(isPatientField(f),s.id);
 assert.ok(isPatientField(SPEC.screens.mtest.f[0]));
});
