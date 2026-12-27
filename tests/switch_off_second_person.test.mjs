// Switching off a rule that asks for a second person takes a second person (operations V1666, clinical V1590): the rule, its database check, its list and its proxies.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {operationsWaiting,clinicalWaiting,labWaiting,governedWaiting,programmesWaiting} from "../apps/web/lib/facility-configuration/switch-off.ts";
import {isAllowed,upstreamPath,isSettingsChange,isSafeSegments} from "../apps/web/lib/billing-and-cashier/proxy-policy.ts";
import {policy as blood,upstreamRoute as bloodRoute} from "../apps/web/lib/blood-bank/proxy-policy.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const ID="1f8fad5b-d9cb-469f-a165-70867728950e",BY="2f8fad5b-d9cb-469f-a165-70867728950e";
const item=o=>({proposalId:ID,module:"M22",key:"stock_exit_needs_second_person",labelEn:"A",labelFr:"B",value:1,proposed:0,reason:"One keeper on duty",proposedBy:BY,proposedAt:"2026-12-27T08:00:00Z",mine:false,...o});

test("a waiting change of the operations service is decided through the proxy of its module",()=>{
 const [one]=operationsWaiting({items:[item()]});
 assert.deepEqual([one.name,one.now,one.asked,one.mine],[["A","B"],1,0,false]);
 assert.deepEqual(one.approve,{path:"/api/operations/proxy/M22/facility-settings/proposals/"+ID+"/decision",body:{approve:true}});
 assert.equal(one.refuse.body.approve,false);assert.ok(one.refuse.body.note.length>=3);
 const path=m=>operationsWaiting({items:[item({module:m})]})[0].approve.path;
 const billing=path("M19").replace("/api/billing-and-cashier/proxy/","");
 assert.ok(isAllowed("POST",billing));assert.ok(isSettingsChange("POST",billing));assert.ok(isSafeSegments(billing.split("/")));
 assert.equal(upstreamPath(billing),"/api/v1/operations/M19/facility-settings/proposals/"+ID+"/decision");
 const m15=path("M15").replace("/api/blood-bank/proxy/","");
 assert.ok(blood("POST",m15));assert.equal(bloodRoute(m15),"/api/v1/operations/M15/facility-settings/proposals/"+ID+"/decision");
 const route=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
 for(const m of ["M14","M21","M22","M23","M25","M27","M29","M31"])assert.ok([...route.matchAll(/"\^(M[^/]*)\/facility-settings\/proposals\//g)].some(x=>new RegExp("^"+x[1]+"$").test(m)),m);
 for(const bad of [null,{},{items:[item({proposalId:"x"})]},{items:[item({module:"../M22"})]}])assert.deepEqual(operationsWaiting(bad),[]);
});
test("a waiting change of Human Resources or the kitchen is decided with the body its service reads",()=>{
 const got=governedWaiting("/api/hr/proxy/facility-settings",{settings:[{key:"min_rest_hours",proposal:null},{key:"contract_second_person_required",labelEn:"A",labelFr:"B",value:1,proposal:{proposalId:ID,value:0,reason:"One officer",proposedBy:BY,proposedAt:"2026-12-27T08:00:00Z",canDecide:true}}]});
 assert.equal(got.length,1);assert.equal(got[0].mine,false);assert.deepEqual(got[0].approve,{path:"/api/hr/proxy/facility-settings/contract_second_person_required/decision",body:{proposalId:ID,decision:"APPROVE"}});
 assert.equal(got[0].refuse.body.decision,"REJECT");assert.equal(got[0].headerOnly,true);
});
test("a clinical rule is finished by the second person with the same step, on the version the first one saw",()=>{
 const rules=[{key:"note.second_review_required",version:3,offAsked:null},{key:"registration.merge_second_person",version:3,offAsked:{by:BY,at:"2026-12-27T08:00:00Z",reasonCode:"STAFFING"}}];
 const got=clinicalWaiting({rules},k=>[k,k]);
 assert.equal(got.length,1);assert.equal(got[0].refuse,undefined);assert.equal(got[0].by,BY);
 assert.deepEqual(got[0].approve.body,{key:"registration.merge_second_person",enabled:false,version:3,reasonCode:"STAFFING"});
 const names=JSON.parse(read("apps/web/lib/facility-configuration/rule-names.json"));assert.equal(names["registration.merge_second_person"].length,2);
});
test("a check of the laboratory is finished by the second person with the same change, on the version in force",()=>{
 const now={statTurnaroundMinutes:45,qcStopOnFail:true,version:7,choicesAsked:[{key:"lab.ownResultValidationAllowed",field:"ownResultValidationAllowed",asked:true,by:BY,at:"2026-12-27T08:00:00Z",reasonCode:"STAFFING"}]};
 const [one,...rest]=labWaiting(now,k=>[k,k]);
 assert.equal(rest.length,0);assert.deepEqual([one.by,one.now,one.asked,one.mine,one.refuse],[BY,false,true,null,undefined]);
 assert.deepEqual(one.approve,{path:"/api/lab/proxy/lab-settings",body:{statTurnaroundMinutes:45,qcStopOnFail:true,ownResultValidationAllowed:true,reasonCode:"STAFFING",expectedVersion:7}});
 assert.equal(labWaiting({...now,choicesAsked:[{key:"lab.qcStopOnFail",field:"qcStopOnFail",asked:false,reasonCode:"STAFFING"}]},k=>[k,k])[0].approve.body.qcStopOnFail,false);
 for(const bad of [null,{},{...now,version:undefined},{...now,choicesAsked:[{key:"x",field:"__proto__",asked:true}]}])assert.deepEqual(labWaiting(bad,k=>[k,k]),[]);
});
test("the laboratory asks for the same checks in the service, the database and the register",()=>{
 const java=read("services/clinical-core/src/main/java/org/medicuria/laboratory/LabSettingsService.java"),sql=read("services/clinical-core/db/migration/V1590__m01_m06_m12_the_last_second_person_checks_are_settings.sql");
 const inJava=[...java.matchAll(/new Choice\("([^"]+)", "(\w+)", (true|false),/g)].map(m=>[m[1],m[2],m[3]]),inSql=[...sql.matchAll(/\('([^']+)', 'lab_settings_versions', '\w+', (true|false), (?:true|false)\)/g)].map(m=>[m[1],m[2]]);
 assert.equal(inJava.length,11);assert.deepEqual(inJava.map(x=>[x[0],x[2]]).sort(),inSql.sort());
 const settings=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")),names=JSON.parse(read("apps/web/lib/facility-configuration/rule-names.json"));
 for(const [key,field] of inJava){const s=settings.find(x=>x.key===key);assert.equal(s.web.valuePath,field,key);assert.equal(s.web.write.secondPersonFrom,field+"_waits",key);assert.equal(names[key].length,2,key);}
});
test("the rule is a setting that is on, and the service and the database read the names alike",()=>{
 const s=JSON.parse(read("registers/facility-settings.d/switch-off-second-person.json"))[0];
 assert.deepEqual([s.key,s.default,s.approval],["switch_off_needs_second_person",1,"two-person"]);
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java"),sql=read("services/operations-core/db/migration/V1666__switching_off_a_second_person_needs_two_people.sql");
 assert.match(java,/endsWith\("second_person"\)\?Long\.valueOf\(1\):key\.endsWith\("_person_allowed"\)\?Long\.valueOf\(0\)/);
 assert.match(sql,/LIKE '%second\\_person' THEN '1'/);assert.match(sql,/LIKE '%\\_person\\_allowed' THEN '0'/);
 assert.match(java,/"switch_off_needs_second_person"[\s\S]{0,420}?,1,0,1\)/);assert.match(sql,/'M29','switch_off_needs_second_person',1\)<>1/);
 // The approval is written before the setting, or the database would refuse the approved change.
 const decide=java.slice(java.indexOf("public Map<String,Object> decide("));assert.ok(decide.indexOf("facility_setting_proposals SET status")<decide.indexOf("facility_settings SET value"));
});
test("the money check of the health programmes waits in the same list and goes through its own proxy",()=>{
 const id="0a000000-0000-4000-8000-000000000001",[one]=programmesWaiting({items:[{proposalId:id,key:"money_second_person_required",labelEn:"Money",labelFr:"Argent",value:1,proposed:0,reason:"Why",proposedBy:"p",proposedAt:"t",mine:true}]});
 assert.equal(one.approve.path,"/api/programmes/proxy/facility-settings/proposals/"+id+"/decision");assert.equal(one.mine,true);assert.equal(one.now,1);assert.equal(one.asked,0);assert.ok(one.refuse.body.note.length>=5);
 for(const bad of [null,{},{items:[{proposalId:"../x"}]}])assert.deepEqual(programmesWaiting(bad),[]);
});
test("the kitchen goes back from two people to one only with a second person, in the service and the database",()=>{
 const java=read("services/nutrition-core/src/main/java/org/medicuria/nutrition/FacilitySettings.java"),sql=read("services/nutrition-core/db/migration/V018__m26_fewer_people_needs_two.sql");
 const reg=JSON.parse(read("registers/facility-settings.d/unhardcode.json"));
 for(const key of ["diet_order_people","meal_dispatch_people"]){
  assert.match(java,new RegExp('FEWER_NEEDS_TWO=Set\\.of\\([^)]*"'+key+'"'));assert.ok(sql.includes("'"+key+"'"),key);assert.equal(reg.find(s=>s.key===key).approval,"two-person");
 }
 assert.match(java,/if\(s\.twoPerson\(\)\|\|fewer\(s,now,value\)\)/);assert.match(sql,/p\.decided_by=NEW\.updated_by/);
 assert.match(read("services/nutrition-core/db/undo/U018__m26_fewer_people_needs_two.sql"),/DROP TRIGGER facility_settings_fewer_people/);
});
