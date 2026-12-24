/**
 * Tests loadSignedCases: the list of signed patients takes three reads however long it is, and a state that could not be read is not shown as "not
 * sent".
 */
import test from "node:test";
import assert from "node:assert/strict";
import {clearRequestCache} from "../../lib/request-cache.mjs";
import {loadSignedCases} from "./signed-cases.ts";

const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const POINT=id(900);
const standings=[
 {handoff:{outcome:"QUEUED",pointId:POINT},ticketState:"WAITING"},
 {handoff:{outcome:"HELD",pointId:POINT,waitingReason:"AWAITING_PAYMENT"},ticketState:null},
 {handoff:{outcome:"NONE",pointId:null},ticketState:null},
 null,
];
const rows=(n:number,withStanding:boolean)=>Array.from({length:n},(_,i)=>({patientId:id(100+i),caseId:id(200+i),stage:"ASSESSED",arrivedAt:"2026-12-22T08:00:00Z",...(withStanding?{visitReason:"Synthetic",standing:standings[i%4]}:{})}));
async function load(items:unknown[]){
 clearRequestCache();
 const calls:string[]=[],real=globalThis.fetch;
 globalThis.fetch=(async(url:string)=>{calls.push(url);
  const body=url.includes("AWAITING_PRIORITY")?{items,truncated:false}:url.includes("AWAITING_ASSIGNMENT")?{items:[],truncated:false}
   :url.endsWith("/points")?{points:[{pointId:POINT,nameEn:"Room A",nameFr:"Salle A",active:true,staff:[]}]}
   :url.endsWith("/handoff")?{handoff:{outcome:"NONE",pointId:null},ticketState:null}:{entries:[]};
  return Response.json(body);}) as typeof fetch;
 try{return {calls,read:await loadSignedCases()};}finally{globalThis.fetch=real;}
}

test("30 signed patients are three reads, never one read for each patient",async()=>{
 const {calls,read}=await load(rows(30,true));
 assert.equal(calls.length,3,calls.join("\n"));
 assert.equal(read.state,"ready");if(read.state!=="ready")return;
 assert.equal(read.rows.length,30);
 assert.deepEqual(read.standings[id(200)],{kind:"waiting",pointId:POINT,nameEn:"Room A",nameFr:"Salle A"});
 assert.equal(read.standings[id(201)]?.kind,"heldPayment");
 assert.equal(read.standings[id(202)]?.kind,"notSent");
 assert.equal(read.standings[id(203)],undefined,"a standing the service could not read is not shown as not sent");
});
test("rows of an older service, without the standing, are still asked case by case",async()=>{
 const {calls,read}=await load(rows(2,false));
 assert.equal(calls.filter(c=>c.endsWith("/handoff")).length,2);
 assert.equal(read.state==="ready"&&read.standings[id(200)]?.kind,"notSent");
});
