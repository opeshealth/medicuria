/** What is written into a new insurance record for the person, and what is left to them. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {SAID,billOf,claimFields,claimedOf,coverOf,eligibilityFields,major,notFollowed,paidAnswer,unpaidPart} from "../apps/web/components/drawn-support/register/known-values.ts";
const today="2026-12-24",P="1b2c3d4e-1111-4222-8333-444455556666";
const cover=(o={})=>({status:"ACTIVE",payer_name:"Insurer A",policy_ref:"P-1",member_ref:"M-1",coverage_from:"2026-01-01",coverage_to:"2026-12-31",...o});

test("one cover in force fills the card check",()=>{
 assert.deepEqual(eligibilityFields(coverOf([cover(),cover({payer_name:"Old",coverage_to:"2025-12-31"})],today)),{f1:"Insurer A",f2:"P-1",f3:"M-1",f4:"2026-01-01",f5:"2026-12-31"});
});
test("two covers in force: the person chooses",()=>assert.equal(coverOf([cover(),cover({payer_name:"Insurer B"})],today),null));
test("an ended cover gives the numbers, never the dates",()=>{
 assert.deepEqual(eligibilityFields(coverOf([cover({coverage_to:"2026-03-01"})],today)),{f1:"Insurer A",f2:"P-1",f3:"M-1"});
});
const bill={accountId:"a",patientRef:P,status:"OPEN",chargedMinor:7000,currency:"XAF",visitRef:"abcdef12-0000-4000-8000-000000000000",
 charges:[{status:"POSTED",description:"Consultation",quantity:1,netMinor:5000,taxMinor:0},{status:"INVOICED",description:"Dressing",quantity:2,netMinor:1800,taxMinor:200},{status:"CANCELLED",description:"Error",quantity:1,netMinor:900}]};
test("a claim takes the visit, the live charges and their total from the bill; the diagnosis code is left to the person",()=>{
 const f=claimFields({cover:coverOf([cover()],today),bill,approvals:[{id:"0011aabb-0000-4000-8000-000000000000"}],digits:0,currency:"XAF"});
 assert.deepEqual(f,{f1:"Insurer A",f6:"0011AABB",f2:"ABCDEF12",f4:"1 x Consultation = 5000\n2 x Dressing = 2000",f5:"7000"});
 assert.equal("f3" in f,false);
});
test("a bill in another currency, or two bills, fill no amount",()=>{
 assert.equal(claimFields({cover:null,bill,approvals:[],digits:2,currency:"EUR"}).f5,undefined);
 assert.equal(billOf([bill,{...bill,accountId:"b"}],P),null);
 assert.equal(billOf([bill,{...bill,accountId:"b",status:"CLOSED"}],P),bill);
});
// The same charge is not claimed twice by the form (26 December 2026).
const old=(o={})=>({id:"4f6f4566-0000-4000-8000-000000000000",status:"OK",patient_ref:P.toUpperCase(),created_at:"2026-12-24T10:00:00Z",fields:{f4:"1 x Consultation = 5000\r\n2 x Dressing = 2000"},...o});
const dated={...bill,charges:bill.charges.map(c=>({...c,createdAt:"2026-12-24T09:00:00.5+00:00"}))};
const again=(claims,answers=[],appeals=[],b=dated)=>claimFields({cover:null,bill:b,approvals:[],digits:0,currency:"XAF",claimed:claimedOf(claims,answers,appeals,P)});
test("charges of an open or paid claim are not filled in again, and the claim is named in both languages",()=>{
 for(const answers of [[],[{source_case:old().id,status:"SENT"}],[{source_case:old().id,status:"DONE"}],[{status:"DONE",fields:{f0:"4F6F4566"}}],[{source_case:old().id,status:"ALERT",answer_note:"500 · Part only"}]]){
  const f=again([old()],answers);
  assert.equal(f.f4,undefined);assert.equal(f.f5,undefined);assert.equal(f.f2,"ABCDEF12");
  assert.match(f[SAID.en],/claim 4F6F4566 \(1 x Consultation = 5000; 2 x Dressing = 2000\)/);assert.match(f[SAID.fr],/demande 4F6F4566/);
 }
});
test("a claim the insurer refused gives its charges back, unless it is appealed; another patient's claim holds nothing",()=>{
 const no=[{source_case:old().id,status:"ALERT",answer_note:"Not covered"}];
 assert.equal(again([old()],no).f5,"7000");assert.equal(again([old()],no)[SAID.en],undefined);
 assert.equal(again([old()],no,[{source_case:old().id,status:"SENT"}]).f5,undefined);
 assert.equal(again([old({patient_ref:"9b2c3d4e-1111-4222-8333-444455556666"})]).f5,"7000");
});
test("only what is claimed is left out: a new charge, the second of two equal ones and a later equal one stay",()=>{
 const one=old({fields:{f4:"1 x Consultation = 5000"}}),visit=dated.charges[0];
 assert.deepEqual([again([one]).f4,again([one]).f5],["2 x Dressing = 2000","2000"]);
 assert.equal(again([one],[],[],{...dated,charges:[visit,visit]}).f5,"5000");
 assert.equal(again([one],[],[],{...dated,charges:[{...visit,createdAt:"2026-12-25T09:00:00Z"}]}).f5,"5000");
});
test("amounts are written in the currency's own decimals",()=>{assert.equal(major(7000,0),"7000");assert.equal(major(1234,2),"12.34");assert.equal(major(null,0),"");});
test("an approved claim waits until a submission follows it",()=>{
 const claims=[{id:"1",status:"OK"},{id:"2",status:"OK"},{id:"3",status:"NEW"}];
 assert.deepEqual(notFollowed(claims,"OK",[{source_case:"1"}]).map(x=>x.id),["2"]);
});
test("an appeal claims what was not paid, and nothing when the payment is unknown",()=>{
 assert.equal(unpaidPart({amount_minor:7000,currency:"XAF"},{amount_minor:5000,currency:"XAF"},0),"2000");
 assert.equal(unpaidPart({amount_minor:7000,currency:"XAF"},{amount_minor:null,currency:"XAF"},0),"");
});
test("the amount the insurer paid is read back from the answer, a reason alone gives none",()=>{
 assert.deepEqual(paidAnswer("500 · Part only"),{paid:"500",why:"Part only"});assert.deepEqual(paidAnswer("1 500 · Short · late"),{paid:"1500",why:"Short · late"});
 assert.deepEqual(paidAnswer("Transfer 77"),{paid:"",why:"Transfer 77"});assert.deepEqual(paidAnswer(null),{paid:"",why:""});
});
