/** The words of a payroll run name the real next step, for hospitals with 2 steps and with 3 (setting pay_run_approval_steps). Needs no server. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {homeHasCheck,runState,runStateKey,sendWord,sentWord,stepsOf} from "./run-steps.ts";

test("two steps: the button and the message name the director, never an accountant",()=>{
 const r={status:"CALCULATED",nextApprovalSteps:2};
 assert.equal(sendWord(r),"run.submitDirector");assert.equal(sentWord(r),"run.checked");assert.equal(homeHasCheck(r),false);
 for(const l of ["en","fr"])assert.doesNotMatch(runState(l,{status:"SUBMITTED",approvalSteps:2}),/accountant|comptable/i);
 assert.match(runState("en",{status:"SUBMITTED",approvalSteps:2}),/director/);assert.match(runState("fr",{status:"SUBMITTED",approvalSteps:2}),/directeur/);
});
test("three steps: first the check, then the approval; no accountant is promised, because no accountant holds the right",()=>{
 const r={status:"CALCULATED",nextApprovalSteps:3};
 assert.equal(sendWord(r),"run.submit");assert.equal(sentWord(r),"run.submittedCheck");assert.equal(homeHasCheck(r),true);
 assert.match(runState("en",{status:"SUBMITTED",approvalSteps:3}),/checked by another person/);
 assert.match(runState("fr",{status:"SUBMITTED",approvalSteps:3,checkedBy:"x"}),/à approuver/);
 assert.notEqual(runStateKey({status:"SUBMITTED",approvalSteps:3}),runStateKey({status:"SUBMITTED",approvalSteps:3,checkedBy:"x"}),"two filters in the list");
});
test("the number stamped on a run wins over the setting of today; unknown steps promise nothing",()=>{
 assert.equal(stepsOf({status:"SUBMITTED",approvalSteps:3,nextApprovalSteps:2}),3);
 assert.equal(sendWord({status:"CALCULATED"}),"run.submitPlain");assert.equal(runState("en",{status:"SUBMITTED"}),"Awaiting approval");
 assert.equal(runState("en",{status:"APPROVED",approvalSteps:2}),"Approved");
});
