// T32: the names of a list are read together, not one by one after the list is drawn.
import test from "node:test";
import assert from "node:assert/strict";
import {readNamesTogether,type NameRecord} from "./names-together.ts";
import {namesQuery,policy,upstreamRoute} from "./proxy-policy.ts";
const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const run=async(ids:string[],reply:(url:string)=>{status:number;body:unknown})=>{
 const asked:string[]=[],got:Record<string,NameRecord|null|undefined>={};
 await readNamesTogether(ids,a=>Object.assign(got,a),{get:async url=>{asked.push(url);return reply(url);}});
 return {asked,got};
};
test("60 patients take two reads, and a patient left out of the answer has no name",async()=>{
 const {asked,got}=await run(Array.from({length:60},(_,i)=>id(i)),url=>({status:200,body:{items:url.split("=")[1].split(",").filter(x=>x!==id(3)).map(patientId=>({patientId,legalName:"P"}))}}));
 assert.equal(asked.length,2);
 assert.equal(got[id(0)]?.legalName,"P");assert.equal(got[id(3)],null);assert.equal(Object.keys(got).length,60);
});
test("a registry without the list read is asked patient by patient",async()=>{
 const {got}=await run([id(1),id(2),id(4)],url=>url.includes("names?")?{status:404,body:null}:url.endsWith(id(2))?{status:503,body:null}:url.endsWith(id(4))?{status:404,body:null}:{status:200,body:{patientId:id(1),legalName:"One"}});
 assert.equal(got[id(1)]?.legalName,"One");assert.equal(got[id(2)],undefined);assert.equal(got[id(4)],null);
});
test("a refusal is final and is not repeated for each patient",async()=>{
 const {asked,got}=await run([id(1),id(2)],()=>({status:403,body:null}));
 assert.equal(asked.length,1);assert.equal(got[id(1)],null);
});
test("the proxy lets through only a well-formed list of ids",()=>{
 assert.equal(policy("GET","names"),true);assert.equal(policy("POST","names"),false);
 assert.equal(upstreamRoute("names"),"/api/v1/clinical/patients/names");
 assert.equal(namesQuery(new URLSearchParams({ids:id(1)+","+id(2)}))?.get("ids"),id(1)+","+id(2));
 for(const bad of [{},{ids:""},{ids:"x"},{ids:id(1),limit:"5"},{ids:Array(51).fill(id(1)).join(",")}])assert.equal(namesQuery(new URLSearchParams(bad as Record<string,string>)),null);
});
