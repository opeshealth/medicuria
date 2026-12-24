/** The printed prescription holds only signed orders in force; the record holds the illnesses of every visit; finishing names what is still open. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {amountWords,readPaper,signedOrders} from "../apps/web/lib/consultation/prescription-paper.mjs";
import {activeProblems,finishWarnings} from "../apps/web/lib/consultation/active-problems.mjs";
import {policy as dxPolicy,upstreamRoute as dxRoute} from "../apps/web/lib/diagnoses/proxy-policy.ts";
import {scopedQuery as referralQuery} from "../apps/web/lib/referrals/proxy-policy.ts";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const P="11111111-1111-4111-8111-111111111111",E="22222222-2222-4222-8222-222222222222",OLD="33333333-3333-4333-8333-333333333333",DR="44444444-4444-4444-8444-444444444444";
const order=(id,over={})=>({orderId:id,encounterId:E,status:"AUTHORIZED",version:2,prescriberId:DR,authorizedBy:DR,dose:{value:"500",unitCode:"mg"},route:{code:"ORAL"},frequency:{code:"TDS"},
 duration:{value:"7",unitCode:"d"},dispenseQuantity:{value:"21",unitCode:"TABLET"},versions:[{status:"AUTHORIZED",version:2,recordedAt:"2026-12-22T09:00:00Z"}],fhir:{medicationReference:{display:"Paracetamol 500 mg"}},...over});

test("only signed orders of this visit are on the prescription, with duration, quantity and prescriber",async()=>{
 const rows=[{orderId:"a",status:"AUTHORIZED"},{orderId:"b",status:"AUTHORIZED"},{orderId:"c",status:"DRAFT"},{orderId:"d",status:"DISCONTINUED"},{orderId:"e",status:"AUTHORIZED",openStop:true},{orderId:"f",status:"HELD"}];
 assert.deepEqual(signedOrders(rows).map(r=>r.orderId),["a","b"]);
 const paper=await readPaper(async r=>r.startsWith("patientOrders/")?{ok:true,data:{items:rows}}:{ok:true,data:r==="detail/a"?order("a"):order("b",{encounterId:OLD})},P,E,"fr");
 assert.equal(paper.visit.length,1);assert.equal(paper.others.length,1);assert.equal(paper.waiting,1);assert.equal(paper.stopped,2);
 const line=paper.visit[0];
 assert.match(line.how,/500 mg.*3 fois par jour, pendant 7 jours/);
 assert.equal(line.quantity,"21 comprimés");assert.equal(line.prescriberId,DR);assert.equal(line.signedAt,"2026-12-22T09:00:00Z");
});
test("a prescription that could not be read whole is not printed",async()=>{
 assert.equal(await readPaper(async()=>({ok:false}),P,E,"en"),"failed");
 assert.equal(await readPaper(async r=>r.startsWith("patientOrders/")?{ok:true,data:{items:[{orderId:"a",status:"AUTHORIZED"}]}}:{ok:false},P,E,"en"),"failed");
 assert.equal(amountWords(null,"en"),"");
});
test("an illness of an earlier visit stays on the list, once, with its dates; a ruled-out one does not",()=>{
 const rows=[{id:"1",code:"E11.9",display:"Diabetes",status:"ACTIVE",certainty:"CONFIRMED",recordedAt:"2025-01-10T08:00:00Z"},{id:"2",code:"E11.9",display:"Type 2 diabetes",status:"ACTIVE",certainty:"CONFIRMED",recordedAt:"2026-12-01T08:00:00Z"},
  {id:"3",code:"A90",display:"Dengue",status:"ACTIVE",certainty:"RULED_OUT",recordedAt:"2026-12-01T08:00:00Z"},{id:"4",code:"I10",display:"Hypertension",status:"SUPERSEDED",certainty:"CONFIRMED",recordedAt:"2026-12-01T08:00:00Z"}];
 const out=activeProblems(rows);
 assert.equal(out.length,1);assert.equal(out[0].display,"Type 2 diabetes");assert.equal(out[0].since,"2025-01-10T08:00:00Z");assert.equal(out[0].last,"2026-12-01T08:00:00Z");
});
test("finishing names an unsigned note and a missing diagnosis; an unread list is never taken as complete",()=>{
 const ok=body=>({status:200,body});
 assert.deepEqual(finishWarnings({notes:ok({data:{notes:[{status:"SIGNED"}]}}),diagnoses:ok({diagnoses:[{status:"ACTIVE",certainty:"CONFIRMED"}]})}),[]);
 assert.deepEqual(finishWarnings({notes:ok({data:{notes:[{status:"SIGNED"},{status:"DRAFT"}]}}),diagnoses:ok({diagnoses:[]})}),["unsignedNote","noDiagnosis"]);
 assert.deepEqual(finishWarnings({notes:ok({data:{notes:[]}}),diagnoses:{status:503,body:null}}),["noNote","diagnosisUnread"]);
});
test("a chart reads diagnoses, referrals and imaging of its own patient on the server",()=>{
 assert.equal(dxPolicy("GET","patient/"+P),true);assert.equal(dxPolicy("POST","patient/"+P),false);
 assert.equal(dxRoute("patient/"+P),"/api/v1/clinical/diagnoses/patients/"+P);
 assert.equal(referralQuery("GET",new URLSearchParams({limit:"100",patient:P}),"page").get("patient"),P);
 assert.equal(referralQuery("GET",new URLSearchParams({patient:"x"}),"page"),null);
 assert.equal(referralQuery("GET",new URLSearchParams({patient:P}),"list"),null);
 for(const f of ["encounters/PatientRecord","encounters/ConsultationRecord","encounters/EncounterOverview","clinical-documents/ClinicalDocuments","consultation/ConsultationOverview"])
  assert.ok(!read("apps/web/components/"+f+".tsx").includes("/api/imaging/proxy/worklists/"),f);
 assert.ok(!read("apps/web/components/encounters/ConsultationRecord.tsx").includes("===e).slice("));
});
