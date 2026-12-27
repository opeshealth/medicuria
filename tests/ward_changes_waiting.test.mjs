// Changes of the ward settings and of the device-reading rule wait in the control panel, and the ward and observation pages say what the hospital decided.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {WARD_VALUES,deviceWaiting,wardWaiting} from "../apps/web/lib/facility-configuration/switch-off.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const now={roundHours:null,feverTenthsC:380,lowSpo2:94,cleanBeforeReuse:true},pending={version:3,values:{...now,roundHours:6,feverTenthsC:385},reasonCode:"LOCAL_POLICY",proposedBy:"p",proposedAt:"t"};

test("an open change of the ward settings waits with only the values that change, and is decided on the ward's own route",()=>{
 assert.deepEqual(wardWaiting({values:now,pending:null}),[]);assert.deepEqual(wardWaiting(null),[]);
 const [q]=wardWaiting({values:now,pending,secondPerson:true});
 assert.deepEqual(q.changes.map(c=>[c.name[0],c.now,c.asked]),[["Hours between nursing rounds",null,6],["Fever from (tenths of °C, 380 = 38.0 °C)",380,385]]);
 assert.deepEqual(q.approve,{path:"/api/beds/proxy/ward-observation-settings/3/decision",body:{decision:"APPROVE",reasonCode:"SECOND_PERSON_APPROVED"}});
 assert.equal(q.refuse.body.decision,"DECLINE");
});
test("the person who asked decides too only where the service says so",()=>{
 assert.equal(wardWaiting({values:now,pending,secondPerson:true})[0].mine,null);
 assert.equal(wardWaiting({values:now,pending})[0].mine,null,"not known: another person");
 assert.equal(wardWaiting({values:now,pending,secondPerson:false})[0].mine,false);
});
test("the names of the ward values are those of the register",()=>{
 const register=JSON.parse(read("registers/facility-settings.d/ward-observation.json"));
 assert.deepEqual(WARD_VALUES,Object.fromEntries(register.map(s=>[s.key.replace("m04.wards.",""),[s.labelEn,s.labelFr]])));
});
test("a waiting change of the device-reading rule is approved or refused with an empty body, as its door asks",()=>{
 const id="11111111-2222-4333-8444-555555555555",base="/api/clinical/observation-governance/device-verification";
 assert.deepEqual(deviceWaiting(base,{setting:{required:false,pending:null}}),[]);
 const [q]=deviceWaiting(base,{setting:{required:false,pending:{proposalId:id,required:true,reason:"New monitors",proposedBy:"p",proposedAt:"t"}}});
 assert.deepEqual([q.now,q.asked,q.reason,q.headerOnly],[false,true,"New monitors",true]);
 assert.deepEqual([q.approve,q.refuse],[{path:base+"/proposals/"+id+"/approve",body:{}},{path:base+"/proposals/"+id+"/reject",body:{}}]);
 const list=read("apps/web/components/facility-configuration/AwaitingApproval.tsx");
 assert.match(list,/wardWaiting\(reads\[WARD_SETTINGS\]\.data\)/);assert.match(list,/deviceWaiting\(DEVICE_READINGS,reads\[DEVICE_READINGS\]\.data\)/);
});
test("the panel says that no screen sends the device yet",()=>{
 const s=JSON.parse(read("registers/facility-settings.d/observation-device-verification.json"))[0];
 assert.match(s.helpEn,/today no reading is held/);assert.match(s.helpFr,/aucune mesure n’est donc retenue aujourd’hui/);
});
test("the shift message names the days of the hospital, never a fixed number",()=>{
 const panel=read("apps/web/components/beds/NurseAssignmentsPanel.tsx");
 assert.doesNotMatch(panel,/14 days|14 jours/);assert.match(panel,/"beds","GET","ward-list-settings"/);
 assert.equal(panel.split("{days}.").length,3);assert.equal(panel.split("daysUnread:\"").length,3);
});
test("the queue of held measurements does not promise a second person where the hospital lets one person do both",()=>{
 const page=read("apps/web/components/observations/ObservationGovernance.tsx");
 assert.match(page,/qIntro:"[^"]*unless your hospital lets one person do both\."/);assert.match(page,/qIntro:"[^"]*sauf si votre hôpital laisse une seule personne faire les deux\."/);
 assert.doesNotMatch(page,/A different person|Une autre personne les a libérés/);
});
