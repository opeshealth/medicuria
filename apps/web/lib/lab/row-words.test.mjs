import assert from "node:assert/strict";
import test from "node:test";
import {dayMoment,escalationChoices,escalationWords,namedTests,nameAlone} from "./row-words.ts";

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

test("who is told of an unanswered critical result is chosen in words, and a saved code of the hospital stays", () => {
 assert.equal(escalationWords("JOB_MEDICAL_DIRECTOR","en"),"Medical director");
 assert.ok(!escalationChoices("HOSPITAL_MANAGEMENT","fr").some(x=>/_/.test(x.words)));
 assert.equal(escalationChoices("NIGHT_TEAM","en").at(-1).code,"NIGHT_TEAM");
 assert.equal(escalationChoices("","en").length,escalationChoices("JOB_DOCTOR","en").length);
});
