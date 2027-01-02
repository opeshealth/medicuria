/**
 * The safety questions asked when a patient arrives for a scan: who is held, what is sent, and which decision the radiologist's answer belongs to.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {arrivalAnswers,arrivalReviewWaits,heldAtArrival,reviewDecision} from "../apps/web/lib/imaging/arrival-safety.ts";
import {canHandOver,holdsOlderReport,olderReportWords} from "../apps/web/lib/imaging/report-held.ts";
import {policy} from "../apps/web/lib/imaging/proxy-policy.ts";

const ID="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const filled={pregnancy:"No",implant:"No",kidney:"Yes",contrast:"No",drugs:"No",latex:"No",goAhead:"YES",note:""};

test("a patient whose answers wait for review, or were refused, is held; one not asked yet is not",()=>{
 assert.equal(heldAtArrival("REVIEW"),true);assert.equal(heldAtArrival("DECLINED"),true);
 for(const v of ["CLEARED",null,undefined])assert.equal(heldAtArrival(v),false);
});
test("every question needs an answer, and an allergy cleared without a reason is not sent",()=>{
 for(const k of ["pregnancy","implant","kidney","contrast","drugs","latex","goAhead"])assert.equal(arrivalAnswers({...filled,[k]:""},3),null,k);
 assert.equal(arrivalAnswers({...filled,latex:"Yes"},3),null);
 assert.equal(arrivalAnswers({...filled,latex:"Yes",note:"  "},3),null);
 assert.equal(arrivalAnswers({...filled,latex:"Yes",note:" Latex-free room "},3).allergyNote,"Latex-free room");
 assert.equal(arrivalAnswers({...filled,latex:"Yes",goAhead:"ASK"},3).outcome,"REVIEW");
});
test("a possible pregnancy is cleared with a reason, unless the doctor wrote it or the scan is an ultrasound",()=>{
 const pregnant={...filled,pregnancy:"Yes"};
 assert.equal(arrivalAnswers(pregnant,3,{modalityCode:"CT"}),null);
 assert.equal(arrivalAnswers(pregnant,3),null);
 assert.equal(arrivalAnswers({...pregnant,note:"Shielded, life at risk"},3,{modalityCode:"CT"}).outcome,"CLEARED");
 assert.equal(arrivalAnswers({...pregnant,goAhead:"ASK"},3,{modalityCode:"CT"}).outcome,"REVIEW");
 assert.equal(arrivalAnswers(pregnant,3,{modalityCode:"US"}).outcome,"CLEARED");
 assert.equal(arrivalAnswers(pregnant,3,{modalityCode:"DX",doctorReason:"Trauma"}).outcome,"CLEARED");
 assert.equal(arrivalAnswers({...filled,pregnancy:"Not applicable"},3,{modalityCode:"CT"}).outcome,"CLEARED");
});
test("an implant or metal is cleared for an MRI with a reason, unless the hospital asks for none",()=>{
 const metal={...filled,implant:"Yes"};
 assert.equal(arrivalAnswers(metal,3,{modalityCode:"MR"}),null);
 assert.equal(arrivalAnswers({...metal,note:"MR-safe hip, card seen"},3,{modalityCode:"MR"}).allergyNote,"MR-safe hip, card seen");
 assert.equal(arrivalAnswers({...metal,goAhead:"ASK"},3,{modalityCode:"MR"}).outcome,"REVIEW");
 assert.equal(arrivalAnswers(metal,3,{modalityCode:"MR",implantNote:false}).outcome,"CLEARED");
 assert.equal(arrivalAnswers(metal,3,{modalityCode:"CT"}).outcome,"CLEARED");
});
test("a patient who holds an older report is named, and the corrected one can be given out once",()=>{
 const older={releasedAt:"2027-01-02T08:00:00Z",patientReportVersion:1,currentReportVersion:2};
 assert.equal(holdsOlderReport(older),true);assert.match(olderReportWords(older,false),/older report \(version 1\)\. Version 2/);assert.match(olderReportWords(older,true),/ancien compte rendu \(version 1\)/);
 assert.equal(canHandOver(older),true);
 assert.equal(canHandOver({...older,patientReportVersion:2}),false);assert.equal(olderReportWords({...older,patientReportVersion:2},false),"");
 assert.equal(canHandOver({...older,patientReportVersion:null}),true,"released to the doctor alone: the patient can still be given it");
 assert.equal(canHandOver({...older,releasedAt:null}),false,"the first release has its own form");
});
test("the body is the one the phone sends, with the version read",()=>{
 assert.deepEqual(arrivalAnswers(filled,3),{expectedVersion:3,answers:{PREGNANCY:"No",IMPLANT_OR_METAL:"No",KIDNEY_FUNCTION_CHECKED:"Yes"},
  allergyContrast:false,allergyDrugs:false,allergyLatex:false,outcome:"CLEARED"});
});
test("the radiologist's decision goes to the review that waits: the order's first, then the arrival's",()=>{
 const last=outcome=>({arrivalScreenings:[{outcome:"CLEARED"},{outcome}]});
 assert.equal(arrivalReviewWaits({screeningState:"CLEARED",...last("REVIEW")}),true);
 assert.equal(arrivalReviewWaits({screeningState:"CLEARED",...last("DECLINED")}),false);
 assert.equal(arrivalReviewWaits({screeningState:"PENDING_REVIEW",...last("REVIEW")}),false);
 assert.equal(arrivalReviewWaits({screeningState:"CLEARED"}),false);
 const order={requestId:ID,version:4,screeningState:"PENDING_REVIEW"},arrival={requestId:ID,version:4,screeningState:"CLEARED",...last("REVIEW")};
 assert.deepEqual(reviewDecision(order,true,"SAFE"),{route:"requests/"+ID+"/screening-review",body:{decision:"APPROVED",reasonCode:"SAFE"}});
 assert.deepEqual(reviewDecision(arrival,true,"SAFE"),{route:"requests/"+ID+"/arrival-screening-review",body:{decision:"CLEARED",reasonCode:"SAFE",expectedVersion:4}});
 assert.equal(reviewDecision(arrival,false,"METAL").body.decision,"DECLINED");
 for(const r of [order,arrival])assert.ok(policy("POST",reviewDecision(r,true,"SAFE").route));
});
test("the emergency doctor takes the next patient from the file, where Start treatment records the step that keeps the patient listed",()=>{
 const home=readFileSync("apps/web/components/dashboards/triage/emergency/EdScreens.tsx","utf8"),file=readFileSync("apps/web/components/dashboards/triage/emergency/EdCase.tsx","utf8");
 assert.match(home,/next&&\(role==="doctor"\|\|!mayTriage\)\?<Btn primary icon=\{Play\} label=\{t\.takeNext\} onClick=\{\(\)=>go\("patients",\{case:next\.caseId/);
 assert.match(file,/record\(row\.caseId,row\.patientId,"STAGE","TREATMENT",null\)/);
});
test("the scan room can ask the questions on the web, and a finished request never hides work to do",()=>{
 const pages=readFileSync("apps/web/components/imaging-drawn/ImagingDrawnPages.tsx","utf8"),jdbc=readFileSync("services/clinical-core/src/main/java/org/medicuria/imaging/ImagingJdbc.java","utf8");
 assert.match(pages,/<SafetyQuestionsForm /);
 assert.match(jdbc,/\(r\.cancelled_at IS NULL AND r\.released_at IS NULL\) DESC,r\.created_at DESC/);
 assert.match(jdbc,/ORDER BY \(a\.status='OPEN'\) DESC,a\.raised_at DESC/,"an open critical finding is never behind 200 closed ones");
});
