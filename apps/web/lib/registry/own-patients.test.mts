// T49: the top search asked the registry for jobs that may not search it (nurse, laboratory, cashier), so every search was refused.
import test from "node:test";
import assert from "node:assert/strict";
import {matchOwn,OWN_SEARCH_WORDS,patientSearchBy,readOwnPatients} from "./own-patients.ts";
import {featureStatuses} from "../app-shell/module-status.mjs";
const A="aaaa1111-0000-4000-8000-000000000001",B="bbbb2222-0000-4000-8000-000000000002";
const names=(async(ids:string[],found:(a:Record<string,unknown>)=>void)=>{found(Object.fromEntries(ids.map(id=>[id,{patientId:id,legalName:id===A?"Éxample Alpha":"Sample Beta",dateOfBirth:"1990-02-01"}])));}) as never;
const getter=(answers:Record<string,{status:number;body:unknown}>,asked:string[]=[])=>async(url:string)=>{asked.push(url);return Object.entries(answers).find(([k])=>url.includes(k))?.[1]??{status:503,body:null};};

test("the right to search comes from the service's own permission",()=>{
 const rights=(permissions:string[])=>featureStatuses({clinical:{ok:true,permissions}})["read.patientSearch"];
 assert.equal(rights(["patient:read"]),"role");assert.equal(rights(["patient:read","patient:search"]),"available");
 assert.equal(featureStatuses({})["read.patientSearch"],"check");
});
test("the registry is asked only by a job that may, the others look in the lists of their own work or find pages",()=>{
 const no={"read.patientSearch":"role","read.patients":"available","read.billing":"available",M03:"available",M04:"available",M11:"available",M19:"available"};
 assert.equal(patientSearchBy({...no,"read.patientSearch":"available"},"M10"),"registry");
 assert.equal(patientSearchBy({},"M10"),"registry");
 assert.equal(patientSearchBy(no,"M10"),"nurse");assert.equal(patientSearchBy(no,"M11"),"laboratory");
 assert.equal(patientSearchBy({...no,"read.patients":"role"},"M19"),"billing");
 assert.equal(patientSearchBy({...no,"read.patients":"role"},"M11"),null);
 assert.equal(patientSearchBy(no,"M24"),null);assert.equal(patientSearchBy(no,null),null);assert.equal(patientSearchBy({...no,M11:"role"},"M11"),null);
 for(const w of Object.values(OWN_SEARCH_WORDS))assert.ok(w.en&&w.fr&&w.en!==w.fr);
});
test("the nurse's patients come once from both lists, with their names, and never from the registry search",async()=>{
 const asked:string[]=[];
 const r=await readOwnPatients("nurse",{names,get:getter({"facility-queue":{status:200,body:{items:[{patientId:A},{patientId:A}]}},"my-shift":{status:200,body:{patients:[{patientId:B}]}}},asked)});
 assert.deepEqual([r.state,r.whole,r.patients.map(p=>p.id)],["ready",true,[A,B]]);assert.ok(asked.every(u=>!u.includes("search")));
 assert.deepEqual(matchOwn(r.patients,"example al").map(p=>p.id),[A]);assert.deepEqual(matchOwn(r.patients,"BBBB2222").map(p=>p.id),[B]);assert.deepEqual(matchOwn(r.patients,"x"),[]);
});
test("a list that failed is said, a refused one is not the job's, and nothing read is never 'nobody'",async()=>{
 const queue={"facility-queue":{status:200,body:{items:[{patientId:A}]}}};
 assert.equal((await readOwnPatients("nurse",{names,get:getter(queue)})).whole,false);
 assert.equal((await readOwnPatients("nurse",{names,get:getter({...queue,"my-shift":{status:403,body:null}})})).whole,true);
 for(const [status,state] of [[403,"denied"],[401,"signin"],[500,"failed"]] as const)assert.equal((await readOwnPatients("laboratory",{names,get:getter({orders:{status,body:null}})})).state,state);
});
test("billing uses the names its accounts carry and does not ask the registry",async()=>{
 const r=await readOwnPatients("billing",{names:(async()=>{throw new Error("not asked");}) as never,get:getter({"patient-debt":{status:200,body:{items:[{patientRef:A,patientName:"Example Alpha"}]}}})});
 assert.deepEqual([r.whole,r.patients[0].name],[true,"Example Alpha"]);
});
