import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {dayMoment,dispatchBatch,escalationChoices,escalationWords,namedTests,nameAlone} from "./row-words.ts";

test("a row that shows the number under the name shows the name alone above it",()=>{
 assert.equal(nameAlone("Amina Delta · 75b2d525"),"Amina Delta");
 assert.equal(nameAlone("75b2d525"),"75b2d525");
 assert.equal(nameAlone("—"),"—");
});
test("tests are read by the hospital's names, and by their code only when the list has no name",()=>{
 assert.equal(namedTests({testCodes:["CRP","FBC"]},{CRP:"C-reactive protein",FBC:"Full blood count"},"en"),"C-reactive protein, Full blood count");
 assert.notEqual(namedTests({testCodes:["CRP"]},{},"en"),"");
 assert.equal(namedTests({},{},"en"),"");
});
test("a calendar day keeps its day; anything else is no date",()=>{
 assert.equal(dayMoment("2026-12-30"),"2026-12-30T12:00:00Z");
 assert.equal(dayMoment(null),"");
});

test("a dispatch list names the samples of its own box only",()=>{
 const row=(sendoutId,outsideLabId,status,courierName,performedAt)=>({sendoutId,outsideLabId,status,events:courierName?[{eventKind:"DISPATCHED",courierName,performedAt}]:[]});
 const all=[row("a","L1","TO_SEND"),row("b","L1","TO_SEND"),row("c","L2","TO_SEND"),row("d","L1","SENT","Syn Courier","2026-12-25T23:30:00Z"),row("e","L1","REVIEWED","syn courier ","2026-12-26T08:00:00Z"),
  row("f","L1","SENT","Syn Courier","2026-12-24T09:00:00Z"),row("g","L1","SENT","Other","2026-12-26T08:00:00Z"),row("h","L1","CANCELLED","Syn Courier","2026-12-26T08:00:00Z")];
 const dayOf=at=>new Date(Date.parse(at)+3600000).toISOString().slice(0,10),ids=id=>dispatchBatch(all,all.find(x=>x.sendoutId===id),dayOf).map(x=>x.sendoutId);
 assert.deepEqual(ids("a"),["a","b"],"before departure: what waits for this laboratory");
 assert.deepEqual(ids("d"),["d","e"],"the same courier on the same hospital day, one hour ahead of UTC");
 assert.deepEqual(ids("f"),["f"],"another day is another box");
 assert.deepEqual(ids("h"),["d","e","h"],"the opened one is always on its own paper");
});
test("a sent-out paper and a refused step speak plainly",()=>{
 const page=readFileSync(new URL("../../components/lab/drawn/LabAnalyserSendout.tsx",import.meta.url),"utf8"),words=readFileSync(new URL("../../components/lab/lab-text.ts",import.meta.url),"utf8");
 assert.match(page,/save:E\("Cancel it","Annuler l’envoi"\)/,"the two French buttons of this window differ");
 assert.match(page,/staffName\(people,str\(rev\.performedBy\)/,"Reviewed by names the person");
 for(const code of ["test_not_ordered","message_state"])assert.equal(words.split("  "+code+":\"").length-1,2,code);
});

test("who is told of an unanswered critical result is chosen in words, and a saved code of the hospital stays", () => {
 assert.equal(escalationWords("JOB_MEDICAL_DIRECTOR","en"),"Medical director");
 assert.ok(!escalationChoices("HOSPITAL_MANAGEMENT","fr").some(x=>/_/.test(x.words)));
 assert.equal(escalationChoices("NIGHT_TEAM","en").at(-1).code,"NIGHT_TEAM");
 assert.equal(escalationChoices("","en").length,escalationChoices("JOB_DOCTOR","en").length);
});
