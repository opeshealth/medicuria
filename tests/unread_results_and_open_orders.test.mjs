// Safety audit, 22 December 2026 (HAZ-13, HAZ-20, F-07): what the program did not check or could not read is said in words.
//  - a result that no critical limit was compared with is marked "Not evaluated" to the person who validates it and to the doctor;
//  - before a discharge is signed, the doctor sees the orders and results still open; it informs and never blocks;
//  - vital signs that could not be read do not look like vital signs nobody recorded.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {canMarkCritical,criticalGap} from "../apps/web/lib/lab/critical-check.mjs";
import {parseOpenOrders,openOrderLines} from "../apps/web/lib/clinical/open-orders.mjs";
import {MOST_PAGES,allReadings,comesInPages,everyPage,latestReading,readingsOfCodes,vitalsLine} from "../apps/web/lib/clinical/vitals-line.mjs";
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
test("without a critical limit the laboratory is told to judge and phone itself, and a value outside its range is always marked",()=>{
 const low={valueKind:"QUANTITY",valueNumeric:3.1,unit:"g/dL",interpretation:"OUTSIDE_REFERENCE",criticalCheck:"NOT_EVALUATED",criticalCheckReason:"NO_LIMIT"};
 const en=criticalGap(low,"en",true),fr=criticalGap(low,"fr",true);
 assert.match(en.words,/no critical limit is set for this test\. Judge the value and phone the doctor yourself\./);assert.equal(en.warn,true);
 assert.match(fr.words,/aucune limite critique .* Jugez la valeur et téléphonez vous-même au médecin\./);
 assert.doesNotMatch(criticalGap(low,"en").words,/phone the doctor/,"the doctor who reads it is not told to phone the doctor");
 const flow=read("apps/web/components/lab/drawn/LabFlow.tsx");
 assert.match(flow,/criticalGap\(r,lang,true\)/);assert.match(flow,/data-outside-range=\{letter\}/);assert.match(flow,/data-no-range=""/);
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
 for(const f of ["lab/drawn/LabAnalyserSendout","dashboards/doctor/drawn/ResultReport","record-detail/LabOrderDetail","encounters/PatientRecord"])assert.match(read("apps/web/components/"+f+".tsx"),/criticalGap\(/,f);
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
 // The inpatients list: a number measured on oxygen is not read as one on room air.
 assert.equal(vitalsLine([none,none,none,none,{...ok("93","%"),o2:true}],"en"),"SpO₂ 93% on oxygen");
 assert.equal(vitalsLine([none,none,none,none,{...ok("93","%"),o2:true}],"fr"),"SpO₂ 93% sous oxygène");
 assert.equal(vitalsLine([none,none,none,none,ok("97","%")],"en"),"SpO₂ 97%");
 assert.match(read("apps/web/components/dashboards/doctor/drawn/DoctorInpatients.tsx"),/setLine\(vitalsLine\(/);
});
test("a result in words can be marked critical by a person, once",()=>{
 assert.equal(canMarkCritical({status:"ENTERED",criticalCheck:"NOT_EVALUATED"}),true);assert.equal(canMarkCritical({status:"ENTERED",criticalCheck:"MARKED"}),false);
 const ui=readFileSync("apps/web/components/lab/drawn/LabFlow.tsx","utf8");assert.equal(ui.split("<MarkCritical r={r}/>").length-1,2,"when validating and when releasing");
});
test("the latest vital sign is the newest reading that counts, on whatever page and under whichever oxygen code it stands",async()=>{
 const o=(id,value,measuredAt,status="CAPTURED")=>({id,value,unit:"%",measuredAt,status});
 const pages={SPO2_ROOM_AIR:[[o("a","98","2026-12-01T08:00:00Z")],[o("b","91","2026-12-03T08:00:00Z"),o("c","20","2026-12-05T08:00:00Z","INVALIDATED")]],SPO2_ON_OXYGEN:[[o("d","88","2026-12-04T08:00:00Z")]]};
 const get=async address=>{const q=new URL("https://x"+address).searchParams,list=pages[q.get("code")],n=q.get("afterId")?1:0;return {data:{observations:list[n],nextCursor:n+1<list.length?list[n].at(-1).id:null}};};
 assert.deepEqual(await latestReading("/r",["SPO2_ROOM_AIR"],get),{ok:true,v:"91",u:"%",at:"2026-12-03T08:00:00Z"});
 assert.deepEqual(await latestReading("/r",["SPO2_ROOM_AIR","SPO2_ON_OXYGEN"],get),{ok:true,v:"88",u:"%",at:"2026-12-04T08:00:00Z",o2:true});
 assert.deepEqual(await latestReading("/r",["X"],async()=>({data:{observations:[],nextCursor:null}})),{ok:true,v:null,u:""});
 assert.deepEqual(await latestReading("/r",["SPO2_ROOM_AIR"],async a=>a.includes("afterId")?null:get(a)),{ok:false},"a page that was not read is never shown as the latest value");
});
test("a list is read to its end, or it is not read: never its first page as the newest",async()=>{
 const V=`/api/clinical/longitudinal/${P}/${E}`,row=i=>({id:"r"+i,value:String(i),unit:"kg",measuredAt:new Date(Date.UTC(2026,0,1)+i*3600000).toISOString(),status:"CAPTURED"});
 let calls=0;
 const service=total=>async address=>{calls++;const q=new URL("https://x"+address).searchParams,from=q.get("afterId")?Number(q.get("afterId").slice(1))+1:0,n=Number(q.get("limit")??50),rows=Array.from({length:Math.min(n,total-from)},(_,i)=>row(from+i));
  return {data:{observations:rows,nextCursor:from+n<total?rows.at(-1).id:null}};};
 for(const total of [100,101,250])assert.equal((await latestReading(V,["BODY_WEIGHT"],service(total))).v,String(total-1),total+" readings");
 assert.equal((await allReadings(V,"BODY_WEIGHT",service(100*MOST_PAGES))).length,100*MOST_PAGES);
 calls=0;assert.deepEqual(await latestReading(V,["BODY_WEIGHT"],service(100*MOST_PAGES+1)),{ok:false},"longer than the bound: not read");assert.equal(calls,MOST_PAGES);
 // Page marks that go round in a circle end the reading.
 calls=0;assert.equal(await allReadings(V,"BODY_WEIGHT",async()=>({data:{observations:[],nextCursor:calls++%2?"a":"b"}})),null);assert.equal(calls,3);
 const asked=[];
 assert.deepEqual(await everyPage(V+"/note-index",async a=>{asked.push(a);return {data:asked.length<2?{notes:[1],nextId:"n1"}:{notes:[2],nextId:null}};}),[1,2]);
 assert.deepEqual(asked,[V+"/note-index",V+"/note-index?afterId=n1"]);
 asked.length=0;
 assert.deepEqual(await everyPage(V+"/audit?limit=100",async a=>{asked.push(a);return {data:asked.length<2?{history:[1],nextRevision:100}:{history:[2],nextRevision:null}};}),[1,2]);
 assert.equal(asked[1],V+"/audit?limit=100&afterRevision=100");
 assert.equal(comesInPages(V+"/notes/"+O),false);assert.equal(comesInPages("/api/blood-bank/proxy/audit?limit=100"),false);
});
test("several codes are read together; only a longer code is asked again, an older service code by code, and a failure is never an absence",async()=>{
 const V="/api/clinical/longitudinal/p/v";
 const row=(id,code)=>({id,code,value:"1"}),asked=[];
 const service=over=>async a=>{asked.push(a);return over(a);};
 const lists=[{code:"A",observations:[row(1,"A")],nextCursor:"n1"},{code:"B",observations:[],nextCursor:null}];
 const page2=a=>/afterId=n1/.test(a)?{status:200,body:{data:{observations:[row(2,"A")],nextCursor:null}}}:{status:503,body:null};
 let r=await readingsOfCodes(V,["A","B"],service(a=>/observation-lists/.test(a)?{status:200,body:{data:{lists}}}:page2(a)));
 assert.deepEqual(r,{A:[row(1,"A"),row(2,"A")],B:[]});
 assert.deepEqual(asked,[V+"/observation-lists?codes=A,B&limit=100",V+"/observations?code=A&limit=100&afterId=n1"]);
 r=await readingsOfCodes(V,["A","B"],service(a=>/observation-lists/.test(a)?{status:200,body:{data:{lists}}}:{status:503,body:null}));
 assert.deepEqual(r,{A:null,B:[]},"a further page that failed: that code is not read");
 r=await readingsOfCodes(V,["A","B","C"],service(()=>({status:200,body:{data:{lists:[lists[1]]}}})));assert.deepEqual(r,{A:null,B:[],C:null});
 asked.length=0;r=await readingsOfCodes(V,["A","B"],service(a=>/observation-lists/.test(a)?{status:404,body:null}:{status:200,body:{data:{observations:[],nextCursor:null}}}));
 assert.deepEqual(r,{A:[],B:[]});assert.equal(asked.length,3);
 for(const status of [0,401,403,503]){asked.length=0;r=await readingsOfCodes(V,["A","B"],service(()=>({status,body:null})));assert.deepEqual(r,{A:null,B:null});assert.equal(asked.length,1);}
});
test("the pages that show or use the latest reading go through the shared page reader",()=>{
 const src=f=>read("apps/web/components/"+f+".tsx");
 for(const [f,call] of [["dashboards/doctor/drawn/OrderForPatient","latestReading("],["consultation/ConsultationOverview","readingsOfCodes("],["dashboards/doctor/drawn/DoctorIncidents","allReadings("],["care-chart/PatientCareChart","allReadings("],["observations/ObservationLifecycle","allReadings("]])assert.ok(src(f).includes(call),f);
 assert.match(read("apps/web/components/encounters/record-data.ts"),/everyPage\(u,/);
 assert.match(src("consultation/ConsultationDrawers"),/patient\.weightUnread\?/);
 for(const code of ["SPO2_ROOM_AIR","SPO2_ON_OXYGEN"]){assert.ok(src("dashboards/doctor/drawn/DoctorIncidents").includes(code),code);assert.ok(read("apps/web/components/encounters/record-data.ts").includes(code),code);}
 for(const f of ["components/dashboards/nurse/NurseDashboard.tsx","components/dashboards/doctor/useDoctorData.ts"])assert.match(read("apps/web/"+f),/await readOpenAlerts\(/,f);
});
