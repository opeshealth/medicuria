// 24 December 2026: the top box answered "Your job may not search patients" to a director looking for a request and to an administrator looking for staff.
import test from "node:test";
import assert from "node:assert/strict";
import {matchRecords,readOwnRecords,recordsOf,RECORD_WORDS} from "./own-records.ts";
const answer=(status:number,body:unknown)=>async()=>({status,body});

test("only the director and the administrators have records to look in, and only while their area may be open",()=>{
 assert.equal(recordsOf("R38",{}),"approvals");assert.equal(recordsOf("R38D",{}),"approvals");
 assert.equal(recordsOf("R39",{M33:"available"}),"accounts");assert.equal(recordsOf("R47",{}),"accounts");assert.equal(recordsOf("R39",{M33:"role"}),null);
 for(const other of ["R01","R06","R15","R41","R44",null])assert.equal(recordsOf(other,{M33:"available"}),null);
 for(const w of Object.values(RECORD_WORDS))for(const x of Object.values(w))assert.ok(x.en&&x.fr&&x.en!==x.fr);
});
test("a waiting request is found by its words and opens on Approvals",async()=>{
 const items=[{source:"M21",kind:"REQUISITION",id:"r1",title:"Oxygen concentrators",reason:"Réanimation"},{source:"M24",kind:"LEAVE",id:"l1",title:"Leave of a nurse"}];
 const r=await readOwnRecords("approvals","en",{get:answer(200,{items,unavailable:[]})});
 assert.deepEqual([r.state,r.whole],["ready",true]);
 assert.deepEqual(matchRecords(r.records,"concentr oxygen").map(x=>[x.title,x.detail,x.href]),[["Oxygen concentrators","Purchase","/workforce/analytics/director?view=approvals&key=r1"]]);
 assert.equal(matchRecords(r.records,"reanimation").length,1);assert.equal(matchRecords(r.records,"x").length,0);
 assert.equal((await readOwnRecords("approvals","en",{get:answer(200,{items,unavailable:["M24"]})})).whole,false);
});
test("a staff account is found by name, staff ID or job",async()=>{
 const accounts=[{account_id:"a1",staff_id:"NUR-001",given_name:"Sample",family_name:"Élément",jobs:[{name_en:"Nurse",name_fr:"Infirmier"}]}];
 const r=await readOwnRecords("accounts","fr",{get:answer(200,{accounts,limit:200})});
 for(const q of ["element","nur-001","infirmier sample"])assert.equal(matchRecords(r.records,q)[0]?.title,"Sample Élément",q);
 assert.equal(r.records[0].detail,"NUR-001 · Infirmier");assert.match(r.records[0].href,/\?record=a1$/);
 assert.equal((await readOwnRecords("accounts","fr",{get:answer(200,{accounts,limit:1})})).whole,false);
});
test("a list that was not read is never an empty one",async()=>{
 for(const [status,state] of [[401,"signin"],[403,"denied"],[503,"failed"],[200,"failed"]] as const)assert.equal((await readOwnRecords("accounts","en",{get:answer(status,{})})).state,state);
 assert.equal((await readOwnRecords("accounts","en",{get:async()=>{throw new Error("lost");}})).state,"failed");
});
