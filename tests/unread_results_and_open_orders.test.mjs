// Safety audit, 22 December 2026 (HAZ-13, HAZ-20, F-07): what the program did not check or could not read is said in words.
//  - a result that no critical limit was compared with is marked "Not evaluated" to the person who validates it and to the doctor;
//  - before a discharge is signed, the doctor sees the orders and results still open; it informs and never blocks;
//  - vital signs that could not be read do not look like vital signs nobody recorded.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {canMarkCritical,criticalGap} from "../apps/web/lib/lab/critical-check.mjs";
import {parseOpenOrders,openOrderLines} from "../apps/web/lib/clinical/open-orders.mjs";
import {vitalsLine} from "../apps/web/lib/clinical/vitals-line.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const P="11111111-1111-4111-8111-111111111111",E="22222222-2222-4222-8222-222222222222",O="33333333-3333-4333-8333-333333333333";

test("a result in words, or in another unit, is said to be not evaluated, in English and French",()=>{
 const word={valueKind:"TEXT",valueText:"positive",interpretation:"NOT_EVALUATED",criticalCheck:"NOT_EVALUATED",criticalCheckReason:"WORD_RESULT"};
 assert.match(criticalGap(word,"en").words,/^Not evaluated: .*in words/);
 assert.match(criticalGap(word,"fr").words,/^Non évalué : /);
 const unit={valueKind:"QUANTITY",valueNumeric:7,unit:"mg/dL",interpretation:"WITHIN_REFERENCE",criticalCheck:"NOT_EVALUATED",criticalCheckReason:"OTHER_UNIT"};
 assert.match(criticalGap(unit,"en").words,/mg\/dL/);
 assert.equal(criticalGap(unit,"en").warn,true,"another unit is a warning even when the value is inside its normal range");
 assert.equal(criticalGap({...unit,criticalCheckReason:"NO_LIMIT"},"en").warn,false);
});
test("a checked result, and a test that was not done, say nothing",()=>{
 assert.equal(criticalGap({valueKind:"QUANTITY",criticalCheck:"CHECKED",criticalCheckReason:null},"en"),null);
 assert.equal(criticalGap({valueKind:"NOT_PERFORMED",interpretation:"NOT_EVALUATED",criticalCheck:"NOT_APPLICABLE"},"en"),null);
});
test("an answer of the older service, without the new fields, still marks what it did not evaluate",()=>{
 assert.equal(criticalGap({valueKind:"TEXT",interpretation:"NOT_EVALUATED"},"en").warn,true);
 assert.match(criticalGap({valueKind:"QUANTITY",interpretation:"NOT_EVALUATED"},"en").words,/^Not evaluated/);
 assert.equal(criticalGap({valueKind:"QUANTITY",interpretation:"WITHIN_REFERENCE"},"en"),null);
});
test("the validator and the doctor both see it",()=>{
 const flow=read("apps/web/components/lab/drawn/LabFlow.tsx");
 const part=(a,b)=>flow.slice(flow.indexOf(a),flow.indexOf(b));
 for(const [a,b] of [["function Validate(","function Release("],["function Release(","function ReleaseCorrection("],["function ReleaseCorrection(","const AMEND"]])assert.match(part(a,b),/<CriticalGap r=\{r\}\/>/,a);
 for(const f of ["lab/drawn/LabAnalyserSendout","dashboards/doctor/drawn/ResultReviewDrawer","record-detail/LabOrderDetail","encounters/PatientRecord"])assert.match(read("apps/web/components/"+f+".tsx"),/criticalGap\(/,f);
});
test("the laboratory service sends the check with each value",()=>{
 const java=read("services/clinical-core/src/main/java/org/medicuria/laboratory/LabResultService.java");
 assert.equal((java.match(/putCriticalCheck\(m\)/g)??[]).length,3,"one order, waiting values, analyser values");
 const spec=JSON.stringify(JSON.parse(read("contracts/openapi/medicuria-m11-laboratory-v1.json")));
 assert.match(spec,/criticalCheckReason/);
});

const answer={patientId:P,encounterId:E,items:[
 {kind:"lab",orderId:O,state:"RESULT_AWAITED",display:"Full blood count",orderedAt:"2026-12-20T08:00:00Z",thisVisit:true},
 {kind:"imaging",orderId:P,state:"RESULT_NOT_READ",display:"Chest X-ray",orderedAt:"2026-12-19T08:00:00Z",thisVisit:false}],truncated:false,unavailable:[]};
test("open orders and unread results are named, and an order of another visit says so",()=>{
 const v=openOrderLines(parseOpenOrders(answer,P,E),"en");
 assert.equal(v.lines.length,2);
 assert.match(v.lines[0].text,/Full blood count.*result not back/i);
 assert.match(v.lines[1].text,/Chest X-ray.*not marked as read.*another visit/i);
 assert.match(openOrderLines(parseOpenOrders(answer,P,E),"fr").lines[0].text,/résultat pas encore rendu/i);
 assert.equal(v.none,false);
});
test("'nothing open' is said only when every kind was read in full",()=>{
 const empty={...answer,items:[]};
 assert.equal(openOrderLines(parseOpenOrders(empty,P,E),"en").none,true);
 const part=openOrderLines(parseOpenOrders({...empty,unavailable:[{kind:"imaging",reason:"forbidden"}]},P,E),"en");
 assert.equal(part.none,false);assert.match(part.gaps[0],/Imaging.*your job does not see them/i);
 assert.match(openOrderLines(parseOpenOrders({...empty,unavailable:[{kind:"imaging",reason:"module_not_authorized"}]},P,E),"en").gaps[0],/Imaging.*could not be read/i);
 assert.equal(openOrderLines(parseOpenOrders({...empty,truncated:true},P,E),"en").none,false);
});
test("an answer for another patient, or of another shape, is not read as nothing open",()=>{
 assert.equal(parseOpenOrders(answer,O,E),null);
 assert.equal(parseOpenOrders({items:[]},P,E),null);
 assert.equal(parseOpenOrders({...answer,items:[{kind:"lab"}]},P,E),null);
 assert.equal(parseOpenOrders({...answer,addedLater:1},P,E).items.length,2,"a field added later does no harm");
});
test("the proxy lets the read through, GET only",async()=>{
 const src=read("apps/web/lib/beds/proxy-policy.ts");
 const {policy,upstreamRoute,scopedQuery}=await import("../apps/web/lib/beds/proxy-policy.ts");
 const route="open-orders/"+P+"/"+E;
 assert.ok(src.includes("open-orders"));
 assert.equal(policy("GET",route),true);assert.equal(policy("POST",route),false);
 assert.equal(policy("GET","open-orders/"+P),false);
 assert.equal(upstreamRoute(route),"/api/v1/clinical/orders/open/"+P+"/"+E);
 assert.equal(scopedQuery("GET",new URLSearchParams("x=1"),route),null);
});
test("every web page where a doctor signs a discharge shows them, and none waits for them",()=>{
 for(const f of ["dashboards/doctor/drawn/DoctorInpatients","dashboards/doctor/drawn/DoctorAdtForms","encounters/EncounterCommands","wards-maternity/InpatientRecord"])
  assert.match(read("apps/web/components/"+f+".tsx"),/<OpenOrdersNotice /,f);
 const notice=read("apps/web/components/encounters/OpenOrdersNotice.tsx");
 assert.doesNotMatch(notice,/onBlock|disabled|checkbox|confirm/i,"information only");
 const ip=read("apps/web/components/dashboards/doctor/drawn/DoctorInpatients.tsx");
 const sign=ip.slice(ip.indexOf("const signDischarge="),ip.indexOf("const bedBusyRef"));
 assert.doesNotMatch(sign,/open-orders|openOrder/i,"signing never asks for the list");
});
test("the contract, the handler and the module reads agree on the open orders",()=>{
 const spec=JSON.parse(read("contracts/openapi/medicuria-m05-doctor-desk-v1.json"));
 const get=spec.paths["/api/v1/clinical/orders/open/{patientId}/{encounterId}"]?.get;
 assert.ok(get);
 const item=spec.components.schemas.OpenOrder.properties;
 const java=read("services/clinical-core/src/main/java/org/medicuria/longitudinal/OpenOrders.java");
 for(const k of Object.keys(item))assert.ok(java.includes('"'+k+'"'),k);
 for(const s of item.state.enum)assert.ok(["laboratory/api/LabOrderReads","imaging/api/ImagingOrderReads","medication/api/MedicationOrderReads"].some(f=>read("services/clinical-core/src/main/java/org/medicuria/"+f+".java").includes("'"+s+"'")),s);
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/longitudinal/OrderSearchHttpHandler.java"),/"\/api\/v1\/clinical\/orders\/open\/\{patientId\}\/\{encounterId\}"/);
});

const ok=(v,u)=>({ok:true,v,u}),none={ok:true,v:null,u:""},bad={ok:false};
test("vital signs: read, none recorded and could not be read are three different answers",()=>{
 assert.equal(vitalsLine([ok("120","mmHg"),ok("80","mmHg"),ok("72","/min"),none,none],"en"),"BP 120/80 mmHg · HR 72 /min");
 assert.equal(vitalsLine([none,none,none,none,none],"en"),"—");
 assert.equal(vitalsLine([bad,bad,bad,bad,bad],"en"),"Could not be read");
 assert.equal(vitalsLine([bad,bad,bad,bad,bad],"fr"),"Lecture impossible");
 assert.equal(vitalsLine([ok("120","mmHg"),bad,ok("72","/min"),none,none],"en"),"BP 120/? mmHg · HR 72 /min · some could not be read");
 assert.equal(vitalsLine([none,none,bad,none,none],"en"),"Some could not be read");
 assert.match(read("apps/web/components/dashboards/doctor/drawn/DoctorInpatients.tsx"),/setLine\(vitalsLine\(/);
});
test("a result in words can be marked critical by a person, once",()=>{
 assert.equal(canMarkCritical({status:"ENTERED",criticalCheck:"NOT_EVALUATED"}),true);assert.equal(canMarkCritical({status:"ENTERED",criticalCheck:"MARKED"}),false);
 const ui=readFileSync("apps/web/components/lab/drawn/LabFlow.tsx","utf8");assert.equal(ui.split("<MarkCritical r={r}/>").length-1,2,"when validating and when releasing");
});
