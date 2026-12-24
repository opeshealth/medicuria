/**
 * Steps of a consultation: a step counts as saved only when a record of this visit exists, an unread list is unknown and not zero, and
 * finishing asks once and names the patient.
 * Needs no database, browser or running service.
 */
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

test("the consultation workspace returns to the queue, and the list before finishing names the patient",()=>{
 const ov=read("components/encounters/EncounterOverview.tsx");
 assert.match(ov,/roleHomes\.M05/);
 assert.match(ov,/id="cw-gate-h"[^>]*>\{g\.title\+\(patientName\?/);
 assert.match(ov,/ticketToFinish\(/);
 // First delivery: the finish is one repeatable command (a command id kept for the retry); sendQueueCommand applies the receipt rule.
 assert.match(ov,/queueCommand\(ticket,"COMPLETE",newIntentKey\(\),undefined,undefined,seenRef\.current\)/);
 assert.match(ov,/sendQueueCommand\(/);
 assert.doesNotMatch(ov,/expectedRevision:/,"the chart never builds a queue action by hand");
});

test("finishing from a queue row asks one question, in both languages; the chart asks none",()=>{
 for(const lang of ["en","fr"]){
  const chart=finishConfirmation(lang,"chart"),row=finishConfirmation(lang,"queue");
  assert.equal(row.title,chart.title,lang);assert.equal(row.message,chart.message,lang);
  assert.notEqual(row.confirmLabel,chart.confirmLabel,"the chart goes back to the queue; the queue is already there");
  for(const words of [chart.title,chart.message,chart.confirmLabel,row.confirmLabel])assert.ok(typeof words==="string"&&words.length>8,lang);
 }
 assert.equal(finishConfirmation("en","chart").confirmLabel,"Finish and return to the queue");
 assert.equal(finishConfirmation("fr","chart").confirmLabel,"Terminer et revenir à la file");
 assert.equal(finishConfirmation("fr","queue").title,"Terminer cette consultation\u00a0?","a non-breaking space before the question mark");
 // One source: neither screen keeps its own copy of the question. The chart shows the patient, so its own press finishes (owner, 24 Dec: one press).
 const ov=read("components/encounters/EncounterOverview.tsx"),queue=read("components/triage/ConsultationQueue.tsx"),own=read("components/encounters/OwnConsultations.tsx");
 for(const source of [ov,queue]){assert.doesNotMatch(source,/finishTitle|finishMessage|finishConfirm:/);assert.doesNotMatch(source,/<ConfirmDialog /);}
 assert.match(queue,/<FinishConsultationDialog /);
 assert.match(own,/export function FinishConsultationDialog\(/);assert.match(own,/finishConfirmation\(lang,where,critical\.open\)/);
});

test("the queue row says an open or unread critical result in the question, and the doctor can still finish",()=>{
 for(const lang of ["en","fr"]){
  const plain=finishConfirmation(lang,"queue",[]),open=finishConfirmation(lang,"queue",[{resultId:"r",words:"K 6.9 mmol/L"}]),unread=finishConfirmation(lang,"queue",null);
  assert.equal(plain.warns,false);
  for(const q of [open,unread]){assert.equal(q.warns,true);assert.ok(q.message.endsWith(plain.message));}
  assert.ok(open.message.startsWith("K 6.9 mmol/L. "),"the result is named");assert.match(open.confirmLabel,/I have seen it|Je l’ai vu/);assert.equal(unread.confirmLabel,plain.confirmLabel);
  assert.notEqual(open.message,unread.message,"unread is never said as none, nor as one found");
 }
 // The chart's own sentence, word for word.
 const ov=read("components/encounters/EncounterOverview.tsx"),queue=read("components/triage/ConsultationQueue.tsx"),own=read("components/encounters/OwnConsultations.tsx");
 for(const lang of ["en","fr"]){const said=finishConfirmation(lang,"queue",[{resultId:"r",words:""}]).message.match(/^.*?(?:before finishing|avant de terminer)\./)?.[0];assert.ok(said&&ov.includes(said),lang);}
 // The same server read as the chart; the patient of the row is the one asked about.
 for(const source of [ov,own])assert.ok(source.includes("/api/lab/proxy/critical/open"));
 assert.match(queue,/<FinishConsultationDialog open=\{finishing!==null\} where="queue" lang=\{lang\} patientId=\{finishing\?\.patientId\?\?""\}/);
});
