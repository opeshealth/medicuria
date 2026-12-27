// Results of one sample reach the doctor although another sample of the same order is missing; an outside laboratory's answer reaches the
// result pages; a value waiting for the second person is named, never shown; a reaction can be reported after the end of a transfusion.
// Source and pure rules only: the SQL and the Java are not run here.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {SOURCES,notReviewed,resultsToReview} from "../apps/web/lib/dashboards/doctor.mjs";
import * as flow from "../apps/web/components/lab/lab-workflow.ts";
import {policy} from "../apps/web/lib/lab/proxy-policy.ts";
const allowed=(method,parts)=>policy(method,parts.join("/"));

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const DB="services/clinical-core/db/",JAVA="services/clinical-core/src/main/java/org/medicuria/laboratory/",WEB="apps/web/";
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",R="33333333-3333-4333-8333-333333333333",N="44444444-4444-4444-8444-444444444444";
const src=SOURCES.find(x=>x.id==="labResults"),row=more=>({orderId:A,patientId:B,status:"RECOLLECT_REQUIRED",...more});

test("the doctor's list asks for every order that has a result, finished or not",()=>{
 assert.equal(src.url(new Date()),"/api/lab/proxy/orders/status/WITH_RESULTS");
 assert.match(read(JAVA+"LabOrderService.java"),/WITH_RESULTS/);
 assert.equal(allowed("GET",["orders","status","WITH_RESULTS"]),true);
});
test("a result that came after the read report makes the order new again",()=>{
 const [x]=src.parse({orders:[row({latestReportId:R,newestUnreported:N,reportAcknowledged:true,orderedByMe:false})]});
 assert.equal(x.versionRef,N);assert.equal(x.readByColleague,false);
 const [y]=src.parse({orders:[row({latestReportId:R,newestUnreported:null,reportAcknowledged:true,orderedByMe:false})]});
 assert.equal(y.versionRef,R);assert.equal(y.readByColleague,true);
 assert.equal(resultsToReview({labResults:[x]}).length,1);
});
test("a review of an earlier report no longer counts as read, and stays in the answer",()=>{
 const java=read("services/clinical-core/src/main/java/org/medicuria/longitudinal/DoctorResultReviews.java"),doc=JSON.parse(read("contracts/openapi/medicuria-m05-doctor-desk-v1.json")).components.schemas;
 assert.match(java,/if\(latest!=null&&!latest\.equals\(report\)\)m\.put\("source",LAB_EARLIER\)/);
 assert.ok(doc.Review.properties.source.enum.includes("LAB_EARLIER"));assert.ok(!doc.NewReview.properties.source.enum.includes("LAB_EARLIER"),"never sent");
 const [x]=src.parse({orders:[row({latestReportId:R})]}),kept=source=>({items:[{source,sourceId:A,versionRef:N}]});
 assert.equal(notReviewed([x],kept("LAB_EARLIER")).length,1);
});
test("a sample validated after the report went out is on the list to release",()=>{
 const page=read(WEB+"components/lab/LabDrawnPages.tsx");
 assert.match(page,/release\?x\.waitingFor==="CORRECTED_REPORT":x\.amendsResultId/);assert.match(page,/correction:!!r\.amendsResultId/);
 assert.match(read(JAVA+"LabResultService.java"),/l\.amends_result_id IS NOT NULL OR lab_order_reportable\(/);
});
test("only the missing sample is asked for, and it can be closed while another remains",()=>{
 const order={status:"RECOLLECT_REQUIRED",tests:["HB","MALARIA"],reportable:true,specimens:[{specimenId:A,status:"RECEIVED"},{specimenId:B,status:"AWAITING_COLLECTION"}],closedTests:[]};
 assert.deepEqual(flow.awaitedSpecimens(order).map(x=>x.specimenId),[B]);
 assert.equal(flow.mayCloseSample(order),true);
 assert.equal(flow.mayCloseSample({...order,specimens:[order.specimens[1]]}),false,"the only sample is cancelled with the order");
 assert.deepEqual(flow.awaitedSpecimens({...order,closedTests:[{testCode:"MALARIA",specimenId:B}]}),[]);
 const values=[{resultId:R,testCode:"HB",status:"VERIFIED"}];
 assert.deepEqual(flow.testsToFollow(order,values),["MALARIA"]);
 assert.equal(flow.mayReleasePart(order,values,null),true);
 assert.equal(flow.mayReleasePart(order,values,{resultIds:[R]}),false,"already sent");
 assert.equal(flow.mayReleasePart({...order,reportable:false},values,null),false,"the service decides");
});
test("an empty line says whether it follows or is closed, in both languages",()=>{
 assert.deepEqual(flow.notReported({notReported:[{testCode:"A",analyteCode:"B"},{testCode:"C",analyteCode:"D",state:"TO_FOLLOW"}]}),[{testCode:"A",analyteCode:"B"},{testCode:"C",analyteCode:"D",state:"TO_FOLLOW"}]);
 assert.equal(flow.emptyLineWord({state:"TO_FOLLOW"},"fr"),"À suivre");assert.equal(flow.emptyLineWord({state:"CLOSED"},"en"),"Closed, no value here");assert.equal(flow.emptyLineWord({},"en"),"Not reported");
});
test("closing a sample: route, reason, both refusals in words, audit and message in the service",()=>{
 assert.equal(allowed("POST",["specimens",A,"close"]),true);
 const orders=read(JAVA+"LabOrderService.java"),text=read(WEB+"components/lab/lab-text.ts");
 assert.match(orders,/closeSample\(/);assert.match(orders,/lab\.specimen\.closed/);
 for(const code of ["specimen_closed:","only_sample:"])assert.equal(text.split(code).length,3,code+" in two languages");
 const sql=read(DB+"migration/V1510__m11_part_ready_orders_and_closed_tests.sql"),scope=read(DB+"runtime-authority/R1510__m11_part_ready_orders_and_closed_tests_runtime_scope.sql");
 assert.match(sql,/lab_test_closures/);assert.match(sql,/lab_order_reportable/);assert.match(scope,/lab_test_closures[\s\S]*tenant_id/);
 assert.ok(JSON.parse(read("contracts/openapi/medicuria-m11-laboratory-v1.json")).paths,"contract readable");
 assert.match(read("contracts/openapi/medicuria-m11-laboratory-v1.json"),/specimens\/\{[a-zA-Z]+\}\/close/);
});
test("the answer of an outside laboratory is on the result pages and stands for its test",()=>{
 assert.match(read(JAVA+"LabResultService.java"),/outsideResults/);assert.match(read(JAVA+"LabSendoutService.java"),/closeTest/);
 for(const p of ["components/dashboards/doctor/drawn/ResultReviewDrawer.tsx","components/consultation/ConsultationOverview.tsx","components/encounters/record-data.ts"])assert.match(read(WEB+p),/"outsideResults"/,p);
 assert.match(read(WEB+"components/lab/drawn/LabAnalyserSendout.tsx"),/testCode:nf\.code/);
});
test("a value waiting for the second person is named on consultation and inbox without its value",()=>{
 for(const p of ["components/dashboards/doctor/ResultsInbox.tsx","components/consultation/ConsultationOverview.tsx"]){
  assert.match(read(WEB+p),/Entered, waiting for validation/);assert.match(read(WEB+p),/Saisi, en attente de validation/);
 }
 assert.match(read(JAVA+"LabExpectedResultService.java"),/enteredWaiting/);
 // The consultation keeps a number, not the rows.
 assert.match(read(WEB+"components/consultation/ConsultationOverview.tsx"),/status==="ENTERED"\)\.length/);
});
test("a reaction can be reported after the end, for the days the hospital sets",async()=>{
 const {lateReactionPossible}=await import("../apps/web/lib/blood-bank/client.ts").catch(()=>({}));
 if(lateReactionPossible){
  const now=Date.parse("2026-12-26T08:00:00Z"),r={status:"COMPLETED",reactionOpen:false,reactionReportUntil:"2026-12-27T08:00:00Z"};
  assert.equal(lateReactionPossible(r,now),true);assert.equal(lateReactionPossible({...r,reactionReportUntil:"2026-12-25T08:00:00Z"},now),false);
  assert.equal(lateReactionPossible({...r,status:"ADMINISTERED"},now),false);
 }else assert.match(read(WEB+"lib/blood-bank/client.ts"),/lateReactionPossible=.*status==="COMPLETED"&&!r\.reactionOpen/);
 assert.match(read("registers/facility-settings.d/blood-bank-emergency.json"),/blood_reaction_report_days_after_end/);
 assert.match(read("services/operations-core/src/main/java/org/medicuria/operations/blood/BloodStore.java"),/reaction_report_too_late/);
 assert.match(read(WEB+"components/nursing/NurseTransfusion.tsx"),/lateReactionPossible\(u\.reservation\)/);
 assert.match(read(WEB+"lib/clinical/server-message.ts"),/reaction_report_too_late:p\(/);
});
