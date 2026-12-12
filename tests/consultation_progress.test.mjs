import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {COUNTED_STEPS,sameId,countForVisit,stepState,progressSummary,ticketToFinish,finishConfirmed,finishConfirmation} from "../apps/web/lib/consultation/consultation-progress.mjs";

const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");
const E="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",O="1b2c3d4e-5f60-4b7c-8d9e-0f1a2b3c4d5e";

test("a record counts for this visit whatever the letter case; an unread list is unknown, not zero",()=>{
 assert.ok(sameId(E,E.toUpperCase()));
 assert.ok(!sameId("",""));
 assert.equal(countForVisit([{encounter:E.toUpperCase()},{encounter:O},{encounter:""}],E),1);
 assert.equal(countForVisit(null,E),null);
 assert.equal(countForVisit([{encounterId:E}],E,"encounterId"),1);
});

test("a step is saved, not yet saved, or has no state; a save confirmed from the chart counts at once",()=>{
 assert.deepEqual([...COUNTED_STEPS],["vitals","note","dx","rx","lab","img"]);
 assert.equal(stepState("note",{note:2}),"saved");
 assert.equal(stepState("note",{note:0}),"todo");
 assert.equal(stepState("note",{note:null}),null);
 assert.equal(stepState("rx",{},new Set(["rx"])),"saved");
 assert.equal(stepState("allergy",{allergy:3}),null);
 assert.equal(stepState("discharge",{},new Set(["discharge"])),null);
 assert.deepEqual(progressSummary(["saved","todo",null,"saved"]),{saved:2,known:3});
});

test("finishing from the chart: only the ticket in consultation, at the revision the server returned",()=>{
 assert.deepEqual(ticketToFinish(null,E),{kind:"unreadable"});
 assert.deepEqual(ticketToFinish({entries:[]},E),{kind:"gone"});
 assert.deepEqual(ticketToFinish({entries:[{entryId:E,state:"CALLED",revision:3}]},E),{kind:"not-started",state:"CALLED"});
 assert.deepEqual(ticketToFinish({entries:[{entryId:O,state:"IN_CONSULTATION",revision:1},{entryId:E,state:"IN_CONSULTATION",revision:4}]},E),{kind:"ready",entryId:E,revision:4});
 assert.ok(finishConfirmed({entryId:E,revision:4},{entryId:E,revision:5}));
 assert.ok(!finishConfirmed({entryId:E,revision:4},{entryId:E,revision:4}));
 assert.ok(!finishConfirmed({entryId:E,revision:4},{entryId:O,revision:5}));
 assert.ok(!finishConfirmed({entryId:E,revision:4},null));
});

test("the chart shows step progress, refreshes from the server after each save and links to lab, imaging and pharmacy",()=>{
 const chart=read("components/consultation/ConsultationOverview.tsx");
 assert.match(chart,/stepState\(/);
 for(const cb of ["onNoteSaved","onDxSaved","onRxSaved","onLabSaved","onImgSaved"])
  assert.match(chart,new RegExp(cb+"=\\{[^\\n]*afterSave\\("),cb);
 for(const screen of ["M11-S01","M12-S01","M13-S01"])assert.ok(chart.includes('screen="'+screen+'"'),screen);
});

test("the consultation workspace returns to the queue, and finishing asks first and names the patient",()=>{
 const ov=read("components/encounters/EncounterOverview.tsx");
 assert.match(ov,/roleHomes\.M05/);
 assert.match(ov,/<FinishConsultationDialog[^>]*patientName=\{patientName\}/);
 assert.match(ov,/ticketToFinish\(/);
 // First delivery: the finish is one repeatable command (a command id kept for the retry); sendQueueCommand applies the receipt rule.
 assert.match(ov,/queueCommand\(ticket,"COMPLETE",newIntentKey\(\)\)/);
 assert.match(ov,/sendQueueCommand\(/);
 assert.doesNotMatch(ov,/expectedRevision:/,"the chart never builds a queue action by hand");
});

test("finishing asks one question, the same from the chart and from the queue row, in both languages",()=>{
 for(const lang of ["en","fr"]){
  const chart=finishConfirmation(lang,"chart"),row=finishConfirmation(lang,"queue");
  assert.equal(row.title,chart.title,lang);assert.equal(row.message,chart.message,lang);
  assert.notEqual(row.confirmLabel,chart.confirmLabel,"the chart goes back to the queue; the queue is already there");
  for(const words of [chart.title,chart.message,chart.confirmLabel,row.confirmLabel])assert.ok(typeof words==="string"&&words.length>8,lang);
 }
 assert.equal(finishConfirmation("en","chart").confirmLabel,"Finish and return to the queue");
 assert.equal(finishConfirmation("fr","chart").confirmLabel,"Terminer et revenir à la file");
 assert.equal(finishConfirmation("fr","queue").title,"Terminer cette consultation\u00a0?","a non-breaking space before the question mark");
 // One source: neither screen keeps its own copy of the question, and both ask it through the one dialog.
 const ov=read("components/encounters/EncounterOverview.tsx"),queue=read("components/triage/ConsultationQueue.tsx"),own=read("components/encounters/OwnConsultations.tsx");
 for(const source of [ov,queue]){assert.doesNotMatch(source,/finishTitle|finishMessage|finishConfirm:/);assert.match(source,/<FinishConsultationDialog /);assert.doesNotMatch(source,/<ConfirmDialog /);}
 assert.match(own,/export function FinishConsultationDialog\(/);assert.match(own,/finishConfirmation\(lang,where\)/);
});
