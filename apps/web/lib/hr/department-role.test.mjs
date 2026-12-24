/**
 * Giving a person a post in a department: a post already held needs a confirmation, and a repeated step keeps its key.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {NO_CHOICE,choiceProblem,departmentRoleBody,outcomeLines,presentHolder,stableKey} from "./department-role.ts";
const en=(a)=>a,fr=(_a,b)=>b;
const leads={id:"d1",code:"MED",name:"Medicine",headStaffId:"s1",headName:"Head One",assistantStaffId:null,assistantName:null};
const reply=(department,role)=>({staffId:"s2",version:2,department:{id:"d1",status:department,changeId:null},role});

test("department is required, then the position where one is needed",()=>{
 assert.equal(choiceProblem(NO_CHOICE,{holder:null,positionNeeded:true},en),"Choose the department.");
 assert.equal(choiceProblem({...NO_CHOICE,departmentId:"d1"},{holder:null,positionNeeded:true},en),"Choose the position.");
 assert.equal(choiceProblem({...NO_CHOICE,departmentId:"d1"},{holder:null,positionNeeded:false},en),null);
});
test("a held post asks for a confirmation, and cannot go to a person who has not started",()=>{
 const c={departmentId:"d1",positionId:"p1",role:"HEAD",replace:false};
 const holder=presentHolder(c,leads);
 assert.deepEqual(holder,{id:"s1",name:"Head One"});
 assert.equal(choiceProblem(c,{holder,positionNeeded:true},en),"Confirm the replacement.");
 assert.equal(choiceProblem({...c,replace:true},{holder,positionNeeded:true},en),null);
 assert.match(choiceProblem({...c,replace:true},{holder,positionNeeded:true,starting:true},en),/not started/);
 assert.equal(presentHolder(c,leads,"s1"),null,"the holder does not replace himself");
 assert.equal(presentHolder({...c,role:"ASSISTANT"},leads),null);
 assert.equal(presentHolder({...c,role:"MEMBER"},leads),null);
});
test("a member sends no role",()=>{
 assert.deepEqual(departmentRoleBody({...NO_CHOICE,departmentId:"d1"}),{departmentId:"d1",positionId:null,role:null,replaceExisting:false});
 assert.equal(departmentRoleBody({departmentId:"d1",positionId:"p",role:"HEAD",replace:true},4).expectedVersion,4);
});
test("a part that waits is never shown as done, in either language",()=>{
 const waiting=reply("WAITING_APPROVAL",{role:"HEAD",status:"WAITING_APPROVAL",changeId:"c",takesEffect:"ON_APPROVAL",replacesStaffId:null});
 assert.deepEqual(outcomeLines(waiting,en).map(x=>x.tone),["warn","warn"]);
 assert.match(outcomeLines(waiting,fr)[1].text,/pas encore en vigueur/);
 const later=reply("CHANGED",{role:"ASSISTANT",status:"APPLIED",changeId:"c",takesEffect:"ON_ACTIVATION",replacesStaffId:null});
 assert.deepEqual(outcomeLines(later,en).map(x=>x.tone),["ok","warn"]);
 const now=reply("UNCHANGED",{role:"HEAD",status:"APPLIED",changeId:"c",takesEffect:"NOW",replacesStaffId:null});
 assert.match(outcomeLines(now,en)[1].text,/in force now/);
 assert.equal(outcomeLines(reply("CHANGED",null),en).length,1);
});
test("sending the same step again keeps its key; a changed step gets a new one",()=>{
 let n=0;const key=stableKey(()=>"k"+(++n));
 assert.equal(key({a:1}),"k1");assert.equal(key({a:1}),"k1");assert.equal(key({a:2}),"k2");
});
