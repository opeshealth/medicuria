/** Payment before the service (owner, 23 December 2026): an outpatient pays before the sample, the scan and the medicine; an admitted patient and an
 *  emergency never wait. The words and filters of the three lists, and source checks that each service enforces it and the database repeats it. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {paymentKind,paymentWords,paymentFilters,paymentFilterOf,PAYMENT_REFUSALS} from "../apps/web/lib/payment-state.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const clinical="services/clinical-core/src/main/java/org/medicuria/",ops="services/operations-core/src/main/java/org/medicuria/operations/";

test("every list says the same words for paid, not paid, no price and pays later",()=>{
 const row=(paymentState,paysLater=false)=>({paymentState,paysLater});
 assert.equal(paymentKind({}),null,"a finished row says nothing");
 assert.equal(paymentWords(row("PAID"),"pharmacy",false),"Paid · not dispensed");
 assert.equal(paymentWords(row("PAID"),"lab",true),"Payé · pas encore fait");
 assert.equal(paymentWords(row("NOT_PAID"),"imaging",false),"Not paid");
 assert.equal(paymentWords(row("PART_PAID"),"imaging",false),"Part paid");
 assert.equal(paymentKind(row("INSURED")),"paid");
 assert.equal(paymentKind(row("NOT_PAID",true)),"later");
 for(const s of ["NO_PRICE","NOT_CHARGED"])assert.equal(paymentKind(row(s)),"price");
 assert.equal(paymentKind(row("UNKNOWN")),"unknown");
});
test("each list has the two filters, and a patient who pays later is in neither",()=>{
 for(const place of ["pharmacy","lab","imaging"])for(const fr of [false,true])assert.deepEqual(paymentFilters(place,fr).map(f=>f.key),["pay:paid","pay:unpaid"]);
 assert.equal(paymentFilterOf({paymentState:"PAID"}),"pay:paid");
 assert.equal(paymentFilterOf({paymentState:"NOT_CHARGED"}),"pay:unpaid");
 assert.equal(paymentFilterOf({paymentState:"NOT_PAID",paysLater:true}),null);
 for(const f of ["lab/drawn/LabFlow.tsx","imaging-drawn/ImagingDrawnPages.tsx","pharmacy/drawn/PharmacyDrawnPages.tsx"]){
  const src=read("apps/web/components/"+f);assert.ok(src.includes("paymentFilters("),f);assert.ok(src.includes("paymentWords("),f);}
});
test("the refusal is said in plain words in both languages wherever a service is given",()=>{
 assert.deepEqual(PAYMENT_REFUSALS.payment_required,["Not paid yet: send the patient to the cashier.","Pas encore payé : envoyez le patient à la caisse."]);
 for(const f of ["components/lab/lab-text.ts","lib/imaging/messages.ts","lib/clinical/server-message.ts"])for(const pair of Object.values(PAYMENT_REFUSALS))for(const w of pair)
  assert.ok(read("apps/web/"+f).includes(w),f+": "+w);
 for(const f of ["lab/drawn/LabFlow.tsx","nursing/NurseSamples.tsx","imaging-drawn/ImagingDrawnForms.tsx","imaging/ImagingWorkbench.tsx","pharmacy/drawn/dispense.tsx"])
  assert.ok(read("apps/web/components/"+f).includes("paymentOverrideReason"),f+" offers the written reason");
});
test("the three settings ship switched on",()=>{
 const found={};
 for(const f of ["lab-payment-first","imaging-workflow","pharmacy-payment-first"])for(const s of JSON.parse(read(`registers/facility-settings.d/${f}.json`)))if(/pay/i.test(s.key))found[f]=s.default;
 assert.deepEqual(Object.values(found).map(v=>v===true||v===1||v==="true"),[true,true,true],JSON.stringify(found));
 assert.match(read(clinical+"workflowrules/WorkflowRule.java"),/LAB_PAYMENT_BEFORE_COLLECTION\("lab\.payment_before_collection",true\)/);
});
test("the server decides, records the ground, and the database refuses a service without it",()=>{
 const sql=read("services/clinical-core/db/migration/V1249__m11_m12_payment_before_the_service.sql");
 assert.match(sql,/CREATE TRIGGER lab_payment_before_collection_guard BEFORE UPDATE ON lab_specimens/);
 assert.match(sql,/BEFORE INSERT ON imaging_acquisitions/);
 for(const f of ["laboratory/LabOrderService.java","imaging/ImagingJdbc.java"]){const j=read(clinical+f);assert.ok(j.includes("ServicePayment.decide(")&&j.includes("ServicePayment.record("),f);}
 assert.match(read("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/DispenseService.java"),/if\(ground\.refusal\(\)!=null&&unpaidReason==null\)throw new Violation\(ground\.refusal\(\)\)/);
 const shared=read(clinical+"workflowrules/ServicePayment.java");
 assert.ok(shared.indexOf('if(paysLater)return')<shared.indexOf("if(answer==null)return")&&shared.indexOf("if(answer==null)return")<shared.indexOf('"payment_required"'),"emergency first, then a silent billing, then the refusal");
});
test("billing answers the state only, never an amount",()=>{
 const doc=JSON.parse(read("contracts/openapi/medicuria-operations-m19-billing-v1.json")).paths["/api/v1/operations/M19/billing/payment-states"].get;
 const item=doc.responses["200"].content["application/json"].schema.properties.items.items;
 assert.deepEqual(Object.keys(item.properties).sort(),["paymentState","ref"]);
 assert.ok(!/[Mm]inor|amount/i.test(read(ops+"billing/ServicePaymentsApi.java").replace(/\/\*[\s\S]*?\*\/|\/\/.*/g,"")));
});
