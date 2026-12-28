/** Pay lines and unpaid people are named in words, never by code. Needs no server. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {itemName,notInstructed} from "./pay-items.ts";

test("every kind of debt taken by the pay run has a name in English and French",()=>{
 for(const kind of ["ADVANCE","COURT_ORDER","UNION_DUES","LOAN"]){
  const en=itemName("en","PAYBACK_"+kind),fr=itemName("fr","PAYBACK_"+kind);
  assert.ok(!en.includes("PAYBACK"));assert.ok(!fr.includes("PAYBACK"));assert.notEqual(en,fr);
 }
 // the changes of the month (seen as ADJ_ALLOWANCE on a payslip of the demo)
 for(const k of ["ALLOWANCE","BONUS","ARREARS","CORRECTION","BENEFIT","DEDUCTION"])for(const l of ["en","fr"])assert.ok(!itemName(l,"ADJ_"+k).includes("ADJ"),k);
 assert.equal(itemName("en","HOSPITAL_OWN_1"),"HOSPITAL_OWN_1","a hospital's own code stays");
});
test("a person without a payment instruction is named",()=>{
 const lines=[{familyName:"Family A",staffNumber:"S1"}];
 assert.equal(notInstructed(["NO_ACCOUNT:S1","ATTENDANCE_OVERLAP:S2"],lines),"Family A (S1), S2");
 assert.equal(notInstructed([],lines),"");
});
