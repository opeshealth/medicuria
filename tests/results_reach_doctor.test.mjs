// A released result reaches the doctor who asked: the rules of the lists, the hand-over of one result, and the names both services must agree on.
// The journey itself is tests/e2e_results_reach_doctor_browser.cjs.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {labUnreleased,markCritical,notReviewed,resultsToReview} from "../apps/web/lib/dashboards/doctor.mjs";
import {handOffResult,resultId,takeResult} from "../apps/web/lib/dashboards/open-result.ts";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8"),CORE="services/clinical-core/src/main/java/org/medicuria/";
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",V="33333333-3333-4333-8333-333333333333";
const lab=(id,more={})=>({id,sourceId:id,versionRef:null,patientId:A,at:"2026-12-23T08:00:00Z",critical:false,...more});

test("a reviewed order leaves My work, and a corrected report brings it back",()=>{
 const seen={items:[{source:"LAB",sourceId:A,versionRef:V}]};
 assert.deepEqual(notReviewed([lab(A,{versionRef:V}),lab(B)],seen).map(r=>r.id),[B]);
 assert.deepEqual(notReviewed([lab(A,{versionRef:B})],seen).map(r=>r.id),[A],"another version is a new result");
});
test("when the reviews cannot be read nothing is hidden",()=>{
 assert.equal(notReviewed([lab(A)],null).length,1);
 assert.equal(notReviewed([lab(A)],{error:"unavailable"}).length,1);
});
test("a report a colleague has read is done for the covering doctor, not for the doctor who asked",()=>{
 const rows=resultsToReview({labResults:[lab(A,{readByColleague:true}),lab(B,{readByColleague:false})]});
 assert.deepEqual(rows.map(r=>r.id),[B]);
});
test("critical results stand first",()=>{
 const rows=resultsToReview({labCritical:[lab(B,{critical:true,at:"2026-12-23T09:00:00Z"})],labResults:[lab(A)]});
 assert.deepEqual(rows.map(r=>r.id),[B,A]);
});
test("a critical value told by telephone keeps its red mark and its place until the doctor has read the result",()=>{
 const row=(id,source="LAB")=>({...lab(id),item:{source,sourceId:id}});
 const told=[{orderId:B,replaced:false}];
 const rows=markCritical([row(A),row(B)],told);
 assert.deepEqual(rows.map(r=>[r.id,r.marked]),[[B,true],[A,false]],"first and red");
 assert.equal(rows[0].critical,false,"the read-back is not asked for a second time");
 assert.equal(markCritical([row(B)],[{orderId:B,replaced:true}])[0].marked,false,"a corrected value is not red for the first one");
 assert.equal(markCritical([row(B,"BLOOD")],told)[0].marked,false,"only the laboratory order itself");
 assert.equal(markCritical([{...row(A),critical:true}],null)[0].marked,true,"an open alert is red when the other list cannot be read");
 const inbox=read("apps/web/components/dashboards/doctor/ResultsInbox.tsx");
 assert.match(inbox,/tab==="critical"\?all\.filter\(r=>r\.marked\)/);
 assert.match(inbox,/data-tone=\{r\.marked\?"urgent":"info"\}/);
});
test("one result is handed over once, and only an identifier is accepted",()=>{
 handOffResult(A.toUpperCase());
 assert.equal(takeResult(),A);
 assert.equal(takeResult(),null,"read once");
 handOffResult("../admin");
 assert.equal(takeResult(),null);
 assert.equal(resultId(A+"&x=1"),null);
});
test("the link of a message is a page and form the notification service accepts",()=>{
 const relay=read(CORE+"laboratory/LabNotificationRelay.java"),imaging=read(CORE+"imaging/ImagingAlertRelay.java");
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/domain/OperationWorkflow.java").match(/STAFF_PAGE\s*=\s*(?:java\.util\.regex\.)?Pattern\.compile\("((?:[^"\\]|\\.)*)"/);
 assert.ok(java,"STAFF_PAGE is found");
 assert.match(read("services/operations-core/src/main/java/org/medicuria/operations/NotificationDeliveryService.java"),/OperationWorkflow\.staffPage\(link\)/,"the composer asks the same rule");
 const accepted=new RegExp("^(?:"+java[1].replace(/\\\\/g,"\\")+")$");
 const page="/workforce/laboratory/critical-result-acknowledgement?result=",nurse="/workforce/laboratory/results?order=";
 for(const [source,link] of [[relay,page],[relay,nurse],[imaging,page]]){
  assert.ok(source.includes('"'+link+'"'),link);
  assert.match(link+A,accepted);
  assert.doesNotMatch(link+"x",accepted);
 }
 assert.doesNotMatch(imaging,/"NORMAL"/,"M37 has no severity NORMAL: such a message is refused");
});
test("the database admits exactly the events the laboratory writes, and each has words in both languages",()=>{
 const notices=read(CORE+"laboratory/LabReadyNotices.java"),policy=read("services/clinical-core/db/runtime-authority/R1260__m11_results_ready_notices_runtime_scope.sql"),words=read("apps/web/lib/service-links.mjs");
 const events=[...new Set([...notices.matchAll(/"(lab\.notice\.[a-z_]+)"/g)].map(m=>m[1]))].sort();
 const admitted=sql=>[...new Set([...sql.matchAll(/'(lab\.notice\.[a-z_]+)'/g)].map(m=>m[1]))].sort();
 // The rejected sample, told to the ward nurses as well (C5), was admitted before, for the message to the doctor (R1168).
 const before=admitted(read("services/clinical-core/db/runtime-authority/R1168__m11_lab_notices_outbox_scope.sql"));
 assert.deepEqual(events.filter(e=>before.includes(e)),["lab.notice.specimen_rejected"]);
 assert.deepEqual(admitted(policy),events.filter(e=>!before.includes(e)));
 assert.equal(events.length,4);
 for(const e of events)assert.match(words,new RegExp('"'+e.replaceAll(".","\\.")+'":\\["[^"]+","[^"]+"\\]'));
});
test("validation tells the doctor; the release waits for that message and is then no second one",()=>{
 assert.match(read(CORE+"laboratory/LabOrderService.java"),/LabReadyNotices\.validated\(/);
 // A part of an order is announced under its sample, a whole one under the order: the release asks for the one that carried its values.
 const relay=read(CORE+"laboratory/LabNotificationRelay.java");
 assert.match(relay,/"lab\.report\.released"\.equals\(e\.eventType\(\)\)/);assert.match(relay,/if\(backlog\.toldReady\([^;]+toldSampleId[^;]+\)return;/);
 assert.match(read(CORE+"laboratory/LabAlertBacklog.java"),/if\(found&&!told\)throw new ClinicalOutboxDispatcher\.Unavailable/);
});
test("the inbox reads again by itself and says when the result of a message is not in the lists",()=>{
 const inbox=read("apps/web/components/dashboards/doctor/ResultsInbox.tsx");
 assert.match(inbox,/useAutoRefresh\(/);
 assert.equal(inbox.match(/notListed:"/g)?.length,2,"English and French");
});
// The journey waits for these exact words and these exact steps; a change of either is seen here before a browser run.
test("the alert the journey waits for is the one triage sends for an emergency at the first look",()=>{
 const lane=read("tests/e2e_results_reach_doctor_browser.cjs"),words=new RegExp(lane.match(/ALERT = \/(.+?)\/i/)[1],"i");
 const relay=read(CORE+"triage/TriageEscalationRelay.java"),titles=[...relay.matchAll(/urgent\(event,caseId,[A-Z_]+,"([^"]+)"/g)].map(m=>m[1]).filter(t=>words.test(t));
 assert.equal(titles.length,1,"one message of triage has these words");
 for(const p of ["apps/web/components/nursing/NurseTriage.tsx","apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx"])
  assert.match(read(p),/ESCALATION_RAISED/,p+" tells the doctor after an emergency first look");
});
test("a result read before its release stays reviewed when it is released unchanged, and is new again when a value changed",()=>{
 const read={source:"LAB",sourceId:A,versionRef:null};
 assert.deepEqual(notReviewed([lab(A)],{items:[read]}),[],"before the release");
 assert.deepEqual(notReviewed([lab(A,{versionRef:V})],{items:[{...read,unchangedReportRef:V}]}),[],"released as it was read");
 assert.equal(notReviewed([lab(A,{versionRef:V})],{items:[{...read,unchangedReportRef:null}]}).length,1,"released with a change");
 assert.equal(notReviewed([lab(A,{versionRef:B})],{items:[{...read,unchangedReportRef:V}]}).length,1,"amended after the release");
});
test("a validated result that is not released yet says so, in the list and in the drawer",()=>{
 assert.equal(labUnreleased({latestReportId:null,newestUnreported:null}),true,"validated, no report");
 assert.equal(labUnreleased({latestReportId:V,newestUnreported:A}),true,"a correction or a later value waits for its report");
 assert.equal(labUnreleased({latestReportId:V,newestUnreported:null}),false,"released");
 assert.equal(labUnreleased({}),false,"a service that does not name the reports");
 const inbox=read("apps/web/components/dashboards/doctor/ResultsInbox.tsx"),drawer=read("apps/web/components/dashboards/doctor/drawn/ResultReviewDrawer.tsx");
 for(const page of [inbox,drawer]){assert.ok(page.includes('notReleased:"Not released yet"'));assert.ok(page.includes('notReleased:"Pas encore libéré"'));}
 assert.match(inbox,/\{unreleased\(r\)&&/);assert.match(drawer,/\{unreleased&&/);
});
test("on a phone the lines of a result stand as blocks, each value with its column name",()=>{
 const drawer=read("apps/web/components/dashboards/doctor/drawn/ResultReviewDrawer.tsx"),css=read("apps/web/components/dashboards/doctor/drawn/drawn.module.css");
 assert.match(drawer,/data-stack=\{head\.length>2/);assert.match(drawer,/data-label=\{head\[j\]\}/);
 assert.match(css,/@media screen and \(max-width:767px\)\{\s*\.box \.dl\[data-stack\]/);assert.match(css,/td::before\{content:attr\(data-label\)/);
});
