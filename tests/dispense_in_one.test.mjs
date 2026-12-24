// One "Dispense" action in the pharmacy: the screen runs the same service steps a pharmacist ran on four screens, in order, and stops at the
// first one the pharmacy service refuses. Nothing is skipped: every step is still the service's own command.
import {test} from "node:test";
import assert from "node:assert/strict";
import {dispenseInOne} from "../apps/web/lib/pharmacy/dispense-in-one.mjs";

const ORDER="11111111-1111-4111-8111-111111111111",ID="22222222-2222-4222-8222-222222222222";
const INPUT={orderRef:ORDER,productCode:"SYNTH_PARACETAMOL",quantity:"9",unit:"UNIT",locationCode:"MAIN",checks:["PRODUCT","LABEL"],recipientRef:"Patient",recipientCheckCode:"NAME_CHECKED",instructionsAcknowledged:true};
/** A pharmacy service that walks RESERVED -> RELEASE_REQUESTED -> PREPARED -> AUTHORIZED -> HANDED_OVER; `refuse` names a route suffix it refuses. */
function service({refuse="",start="",witnessRequired=false,decision="AUTHORIZED"}={}){
 const calls=[];let status=start;
 const next={"dispenses":"RESERVED","release-request":"RELEASE_REQUESTED","preparation":"PREPARED","release-consumption":decision,"handover":"HANDED_OVER"};
 return {calls,status:()=>status,
  get:async route=>{
   if(route==="orders/"+ORDER+"/dispenses")return status?[{dispenseId:ID,status}]:[];
   if(route==="dispenses/"+ID)return {dispenseId:ID,status,witnessRequired,quantity:"9",unit:"UNIT"};
   return null;
  },
  post:async(route,body,secret)=>{
   const step=route.split("/").pop();calls.push(secret?[step,body,secret]:[step,body]);
   if(step===refuse)return false;
   status=next[step];return true;
  }};
}

test("a new prescription is reserved, released, prepared, authorised and handed over in one action",async()=>{
 const s=service();
 const r=await dispenseInOne(s,INPUT);
 assert.deepEqual(r,{done:true,dispenseId:ID});
 assert.deepEqual(s.calls.map(c=>c[0]),["dispenses","release-request","preparation","release-consumption","handover"]);
 assert.deepEqual(s.calls[0][1],{orderRef:ORDER,productCode:"SYNTH_PARACETAMOL",quantity:"9",unit:"UNIT",locationCode:"MAIN",substitutionId:null,partialReasonCode:null}); // updated 2026-12-19: the M13 reservation carries partialReasonCode (cf543aaef)
 assert.deepEqual(s.calls[2][1],{checks:["PRODUCT","LABEL"]});
 assert.deepEqual(s.calls[4][1],{recipientRef:"Patient",recipientCheckCode:"NAME_CHECKED",quantity:"9",instructionsAcknowledged:true,witnessId:null});
});
test("a dispense already under way continues from where it stands and never reserves twice",async()=>{
 const s=service({start:"PREPARED"});
 const r=await dispenseInOne(s,{...INPUT,dispenseId:ID});
 assert.equal(r.done,true);
 assert.deepEqual(s.calls.map(c=>c[0]),["release-consumption","handover"]);
});
test("a refused step stops the run there and reports the step; later steps are not attempted",async()=>{
 const s=service({refuse:"preparation"});
 const r=await dispenseInOne(s,INPUT);
 assert.deepEqual(r,{done:false,dispenseId:ID,stoppedAt:"preparation",reason:"refused"});
 assert.deepEqual(s.calls.map(c=>c[0]),["dispenses","release-request","preparation"]);
});
test("a release the medication service denies is never handed over",async()=>{
 const s=service({decision:"DENIED"});
 const r=await dispenseInOne(s,INPUT);
 assert.deepEqual(r,{done:false,dispenseId:ID,stoppedAt:"release-consumption",reason:"DENIED"});
 assert.ok(!s.calls.some(c=>c[0]==="handover"));
});
test("a medicine that needs a witness is not handed over without one",async()=>{
 const s=service({witnessRequired:true});
 const r=await dispenseInOne(s,INPUT);
 assert.deepEqual(r,{done:false,dispenseId:ID,stoppedAt:"handover",reason:"witness_required"});
 assert.ok(!s.calls.some(c=>c[0]==="handover"));
 const w={witnessStaffId:"SYNTHETIC-2",witnessPin:"synthetic-pin"};
 assert.equal((await dispenseInOne(s,{...INPUT,dispenseId:ID,witness:{...w,witnessPin:""}})).reason,"witness_required","an ID without the PIN is not a witness");
 const again=await dispenseInOne(s,{...INPUT,dispenseId:ID,witness:w});
 assert.equal(again.done,true);
 assert.deepEqual(s.calls.at(-1)[2],w,"beside the body, never in it");
 assert.equal(s.calls.at(-1)[1].witnessId,null);
});
test("the interaction review is recorded once, before the release is requested, and a refused review stops the run",async()=>{
 const s=service();const order=[];
 const post=s.post;s.post=async(r,b)=>{order.push(r.split("/").pop());return post(r,b);};
 s.review=async()=>{order.push("review");return true;};
 assert.equal((await dispenseInOne(s,INPUT)).done,true);
 assert.deepEqual(order,["dispenses","review","release-request","preparation","release-consumption","handover"]);
 const no=service();no.review=async()=>false;
 assert.deepEqual(await dispenseInOne(no,INPUT),{done:false,dispenseId:ID,stoppedAt:"interaction-review",reason:"refused"});
 assert.deepEqual(no.calls.map(c=>c[0]),["dispenses"]);
});
test("a stop requested by the prescriber halts the run",async()=>{
 const s=service({start:"AUTHORIZED"});
 const get=s.get;s.get=async r=>{const d=await get(r);return d&&!Array.isArray(d)?{...d,stopRequested:true}:d;};
 const r=await dispenseInOne(s,{...INPUT,dispenseId:ID});
 assert.deepEqual(r,{done:false,dispenseId:ID,stoppedAt:"handover",reason:"stop_requested"});
});
test("an unread dispense or a refused reservation stops before anything else",async()=>{
 const s=service({refuse:"dispenses"});
 assert.deepEqual(await dispenseInOne(s,INPUT),{done:false,dispenseId:"",stoppedAt:"dispenses",reason:"refused"});
 const blind=service({start:"RESERVED"});blind.get=async()=>null;
 assert.deepEqual(await dispenseInOne(blind,{...INPUT,dispenseId:ID}),{done:false,dispenseId:ID,stoppedAt:"read",reason:"unavailable"});
});
