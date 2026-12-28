// Laboratory repairs of 22 December 2026: what staff type at the bench, and the two one-person choices (V1221).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {asKeptCode,CONTAINERS,keptUnit,readNumber} from "../apps/web/lib/lab/specimen-input.mjs";
import {versionsOf} from "../apps/web/lib/clinical/first-day-setup.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
// The service's own shapes (LabKernel.CODE, LabResultService.NUM and the unit check).
const CODE=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/,NUM=/^-?\d{1,18}(\.\d{1,12})?$/;

test("a container or method in words becomes a code the service accepts",()=>{
 assert.equal(asKeptCode("EDTA tube"),"EDTA_TUBE");
 assert.equal(asKeptCode("Tube violet"),"TUBE_VIOLET");
 assert.equal(asKeptCode(" Tube hépariné "),"TUBE_HEPARINE");
 assert.equal(asKeptCode("SYN-CONTAINER"),"SYN-CONTAINER","a code is kept as written");
 for(const bad of [""," ","!!!","x ".repeat(60)])assert.equal(asKeptCode(bad),"");
 for(const c of CONTAINERS)for(const words of c)assert.match(asKeptCode(words),CODE,words);
});

test("a decimal comma is a decimal point; a text with two meanings is refused, never guessed",()=>{
 for(const [typed,kept] of [["5,4","5.4"],["5.4","5.4"],[" 12 ","12"],["-0,5","-0.5"],["0,123","0.123"],["1.234","1.234"],["1234,567","1234.567"],["5,40","5.40"]]){
  assert.deepEqual(readNumber(typed),{ok:true,value:kept},typed);assert.match(kept,NUM);}
 for(const typed of ["1,234","12,345","-1,234","1,234,567"])assert.deepEqual(readNumber(typed),{ok:false,why:"ambiguous"},typed);
 for(const typed of ["","5,","1.234,5","1,234.5","1 234","<5","5,4,3","positif"])assert.deepEqual(readNumber(typed),{ok:false,why:"number"},typed);
});

test("a unit loses its spaces and keeps its meaning",()=>{
 assert.equal(keptUnit("g / dL"),"g/dL");assert.equal(keptUnit(" mmol/L "),"mmol/L");assert.equal(keptUnit("mm Hg"),"mmHg");assert.equal(keptUnit("cells per field"),"cells/field");
 assert.equal(keptUnit(" "),"");
});

test("the manager's own proposal is offered for approval only when the service says so",()=>{
 const item={service:"lab",key:"R1",kind:"REJECTION_REASON"},row={configId:"c",status:"PROPOSED",reasonCode:"R1",proposedByMe:true};
 assert.equal(versionsOf(item,{versions:[row]})[0].mine,true);
 assert.equal(versionsOf(item,{versions:[{...row,ownProposalAllowed:true}]})[0].mine,false);
});

test("buttons a person may not use are not shown, and the refusals have words in both languages",()=>{
 const flow=read("apps/web/components/lab/drawn/LabFlow.tsx"),words=read("apps/web/components/lab/lab-text.ts");
 assert.match(flow,/mayRegister=useLabRequestRight\(\)/);assert.match(flow,/\{mayRegister&&<button[^>]*onClick=\{\(\)=>openRegister\(\)\}/);
 assert.match(flow,/\{mayOrder&&<Act onClick=\{\(\)=>openRegister\(who\)\}/);
 // The right comes from the server's own list: the full request, the paper request of an outside doctor, or nothing.
 assert.match(read("apps/web/components/lab/drawn/LabViewer.tsx"),/includes\("lab:order"\)\?"order":r\.includes\("lab:outside_request"\)\?"paper":false/);
 assert.match(flow,/\{mayOrder&&<Act onClick=\{\(\)=>cancelling/);
 for(const code of ["invalid_collection","invalid_result","self_receipt_refused","self_review_refused"])assert.equal(words.split(code+":\"").length-1,2,code);
});

test("V1221: both choices are on by default, stamped and checked by the database",()=>{
 const sql=read("services/clinical-core/db/migration/V1221__m11_lab_one_person_settings.sql");
 assert.match(sql,/received_by <> collected_by OR same_person_receipt_allowed/);
 assert.equal(sql.split("reviewed_by <> proposed_by OR self_review_allowed").length-1,2);
 for(const s of JSON.parse(read("registers/facility-settings.d/lab-one-person.json"))){assert.equal(s.default,s.key==="lab.paperRequestCallSecondPerson"?0:1);assert.ok(s.labelFr);}
 assert.doesNotMatch(sql,/lab_result_verifications/,"nobody validates their own result: untouched");
});

test("V1252: one person may tell the doctor of a paper request, unless the hospital asks for two",()=>{
 const sql=read("services/clinical-core/db/migration/V1252__m11_paper_request_call_second_person_setting.sql");
 assert.match(sql,/reached_staff_id <> attempted_by OR same_person_call_allowed/);assert.match(sql,/told_staff_id <> acknowledged_by OR same_person_call_allowed/);
 assert.match(sql,/paper_call_second_person boolean NOT NULL DEFAULT false/);
 const flow=read("apps/web/components/lab/drawn/LabFlow.tsx");
 assert.match(flow,/row\.callNeedsColleague===true\?say\(/);assert.match(flow,/request entered and call made by/);assert.match(flow,/demande saisie et appel passé par/);
});

test("the overdue sweep runs by itself and escalates to someone other than the ordering doctor",()=>{
 const compose=read("deploy/synthetic/compose.yaml");
 assert.match(compose,/CRITICAL_SWEEP_ACTOR_ID:-[0-9a-f-]{36}\}/);assert.match(compose,/CRITICAL_SWEEP_SECONDS:-60\}/);
 assert.match(read("deploy/synthetic/e2e/seed-demo-clinical-config.mjs"),/escalateToRoleCode: "HOSPITAL_MANAGEMENT"/);
});

test("the laboratory names a doctor of the staff directory, and never offers that person in a list of practitioners",()=>{
 const names=read("apps/web/components/notes/use-staff-names.ts"),kit=read("apps/web/components/lab/lab-kit.tsx");
 assert.match(names,/list\.people\.find\(same\)\?\?list\.others\?\.find\(same\)/);assert.match(kit,/others:entries\.flatMap/);
 for(const f of ["ExpectedResultWorklist.tsx","LabDrawnPages.tsx","drawn/LabAnalyserSendout.tsx","drawn/LabFlow.tsx","drawn/LabQualityEquipment.tsx","drawn/LabReagentsReports.tsx"])
  assert.doesNotMatch(read("apps/web/components/lab/"+f),/useStaffNames[^\n]*from "[./]*notes\/use-staff-names"/,f);
});

test("the laboratory is not offered a patient search, a stock count or a batch receipt that its job may not do",()=>{
 const status=read("apps/web/lib/app-shell/module-status.mjs"),flow=read("apps/web/components/lab/drawn/LabFlow.tsx"),stock=read("apps/web/components/lab/drawn/LabReagentsReports.tsx");
 assert.match(status,/"read\.stockCount":\["operations",\["m22:count"\]\]/);assert.match(status,/"read\.stockReceive":\["operations",\["m22:receive"\]\]/);
 assert.match(flow,/\{!maySearch\?<p[^\n]*\{noSearch\}<\/p>:<>/);assert.match(flow,/r\.status===403\)return "denied";/);assert.match(flow,/if\(found==="denied"\)setSearchErr\(findWords\.current\.noSearch\)/); // the search while typing answers "denied"; the same words are shown
 assert.match(stock,/\{mayCount&&<button/);assert.match(stock,/statusWord==="EXPIRED"&&mayCount/);assert.match(stock,/:storesOn&&<Link className=\{css\.chip\} href=\{STOCK_REQUESTS\}>/);
});
