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
 assert.deepEqual(Object.keys(item.properties).sort(),["paymentState","paysLater","ref"]);
 assert.ok(!/[Mm]inor|amount/i.test(read(ops+"billing/ServicePaymentsApi.java").replace(/\/\*[\s\S]*?\*\/|\/\/.*/g,"")));
});
test("a procedure, a transfusion and a planned trip ask the same reading, and a doctor reads the state of the own orders",()=>{
 const gate=read(ops+"api/ServicePaymentGate.java");
 for(const f of ["M14Service.java","blood/BloodStore.java","TransportRegisterService.java"])assert.ok(read(ops+f).includes("ServicePaymentGate"),f);
 assert.ok(!/[Mm]inor|amount/i.test(gate.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g,"")),"the gate holds no money");
 for(const m of ["medicuria-m08-medication-v1","medicuria-m11-laboratory-v1","medicuria-m12-imaging-v1"])assert.ok(read("contracts/openapi/"+m+".json").includes("paymentState"),m);
});
test("emergency or admitted is one rule: the clinical database holds it, and billing asks it and copies nothing",()=>{
 const sql=read("services/clinical-core/db/migration/V1249__m11_m12_payment_before_the_service.sql"),pay=read(ops+"billing/ServicePayments.java");
 assert.match(sql,/visit_type IS NOT DISTINCT FROM 'EMERGENCY' OR a\.payment_intent IS NOT DISTINCT FROM 'EMERGENCY_PAY_LATER'/);
 assert.ok(pay.includes("patient_pays_later(")&&!/m19_inpatient_stays|m19_patient_arrivals/.test(pay));
 assert.match(read("services/operations-core/db/source-authority/clinical__m19_capture.sql"),/GRANT EXECUTE ON FUNCTION patient_pays_later\(uuid,uuid,uuid,timestamptz\), patient_in_emergency/);
 // the default of the time limit is the same in the database, the service and the register
 assert.match(sql,/emergencyPaysLaterHours'\)::integer[\s\S]{0,200}?, 72\)/);
 assert.match(read(clinical+"triage/ArrivalOption.java"),/"emergencyPaysLaterHours",1,720,72\)/);
 assert.equal(JSON.parse(read("registers/facility-settings.d/registration-triage-workflow.json")).find(x=>x.key==="m03.emergency.paysLaterHours").default,72);
});
test("an ambulance waits for its payment only when somebody said that it is no emergency",()=>{
 assert.match(read(ops+"TransportRegisterService.java"),/EMERGENCY="f6",PLANNED="No"/);
 assert.match(read("apps/web/components/drawn-support/register/spec17.ts").split('"id": "trequest"')[1].split('"acts"')[0],/"k": "f6",\n\s+"l": \{\n\s+"en": "Emergency",\n\s+"fr": "Urgence"/);
});
test("a typed receipt number never makes an unpaid scan paid",()=>{
 assert.match(read(clinical+"imaging/ImagingJdbc.java"),/paymentReceiptRef\(\)!=null&&asked\.state\(\)!=null&&Set\.of\("NO_PRICE","NOT_CHARGED"\)\.contains\(asked\.state\(\)\)/);
});
test("a paper request of an outside doctor carries the doctor and pays first",()=>{
 const j=read(clinical+"laboratory/LabOrderService.java");
 assert.ok(j.includes("lab:outside_request")&&j.includes("invalid_outside_doctor"));
 const roles=read("deploy/synthetic/init/pilot-roles.catalog");
 for(const r of ["labtech","labreceiver"])assert.match(roles,new RegExp("^"+r+"\\|[^\\n]*lab:outside_request","m"),r);
 for(const r of ["wardnurse","midwife","wardmanager"])assert.match(roles,new RegExp("^"+r+"\\|pharmacy\\|[^\\n]*pharmacy\\.order_care\\.read","m"),r+" records medicine taken from the ward stock");
});
test("the pharmacist's question goes to the prescriber through the clinical outbox, without its text",()=>{
 const relay=read(clinical+"medication/PharmacyQuestionRelay.java"),release=read(clinical+"medication/MedicationRelease.java");
 assert.ok(relay.includes("connectors/M37/compose")&&release.includes("PharmacyQuestionRelay.ASKED"));
 assert.match(read("services/clinical-core/db/runtime-authority/R1251__m08_pharmacy_question_outbox_scope.sql"),/aggregate_type='medication_question' AND event_type='medication\.question\.asked'/);
 for(const root of ["production/ProductionCompositionRoot.java","testdeployment/SyntheticTestCompositionRoot.java"])assert.ok(read(clinical+root).includes("PharmacyQuestionRelay.configured("),root);
 assert.ok(read("apps/web/components/pharmacy/drawn/dispense.tsx").includes("/tell-doctor"));
});
test("a return asks whose medicine it is and its condition; a doubtful one never goes back in stock",async()=>{
 const forms=read("apps/web/components/pharmacy/drawn/SupplyForms.tsx"),pages=read("apps/web/components/pharmacy/drawn/PharmacyDrawnPages.tsx");
 assert.ok(pages.includes("<PatientPicker id=\"ph-return-patient\"")&&pages.includes("<ReturnState ")&&forms.includes("refundAsked:refund"));
 const src=forms.match(/export const returnFate=\(.*?\)=>(.*);\n/)[1],fate=new Function("state","chosen","rule","return "+src);
 assert.equal(fate("DAMAGED","BACK_TO_STOCK"),"QUARANTINE");assert.equal(fate("UNKNOWN",""),"QUARANTINE");assert.equal(fate("DAMAGED","DESTROY"),"DESTROY");
 assert.equal(fate("SEALED_GOOD","","BACK_TO_STOCK"),"BACK_TO_STOCK");assert.equal(fate("SEALED_GOOD",""),"DESTROY");
 assert.match(read("services/pharmacy-core/db/migration/V573__m13_returned_medicine_condition_and_money.sql"),/a quarantined return enters a quarantine place only/);
});
test("a count warns of stock that moved, and stays blind",()=>{
 const j=read("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/CountsCounsellingService.java");
 assert.match(j,/s\.on_hand<>l\.expected_on_hand\) AS moved"/);
 assert.equal((read("apps/web/components/pharmacy/PharmacyStockPages.tsx").match(/countMoved:/g)||[]).length,2);
});
