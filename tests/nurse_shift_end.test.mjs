// The end proposed for a nurse's shift is that of the hospital's own shift list, also across midnight.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {minutesToShiftEnd} from "../apps/web/lib/beds/shift-end.ts";
const shifts=[{startTime:"07:00:00",durationMinutes:480},{startTime:"15:00",durationMinutes:480},{startTime:"23:00",durationMinutes:480},{startTime:"07:00",durationMinutes:720}];
test("the shift running now gives the end; the night shift goes over midnight",()=>{
 assert.equal(minutesToShiftEnd(shifts,"07:00"),480);assert.equal(minutesToShiftEnd(shifts,"14:30"),30);
 assert.equal(minutesToShiftEnd(shifts,"15:00"),480,"the shift that started last");assert.equal(minutesToShiftEnd(shifts,"02:00"),300);
});
test("nothing is proposed without a running shift, a clock or a usable line",()=>{
 assert.equal(minutesToShiftEnd([shifts[0]],"16:00"),null);assert.equal(minutesToShiftEnd([shifts[0]],"15:00"),null);
 assert.equal(minutesToShiftEnd(shifts,""),null);assert.equal(minutesToShiftEnd([],"08:00"),null);
 assert.equal(minutesToShiftEnd([{...shifts[0],retired:true},{startTime:"x",durationMinutes:60},{startTime:"08:00",durationMinutes:0}],"08:10"),null);
});
test("an end somebody typed is kept",()=>assert.match(readFileSync(new URL("../apps/web/components/beds/NurseAssignmentsPanel.tsx",import.meta.url),"utf8"),/endTyped\.current\|\|!r\.ok/));
