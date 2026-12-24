/**
 * Totals of a person's own work: the day starts at midnight in the hospital's time zone, and an unknown figure stays unknown.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {periodBounds,myWorkTotalsUrl,parseMyWorkTotals,dayStart} from "./my-work-totals.ts";

test("hospital day starts at local midnight (Africa/Douala is UTC+1)",()=>{
 assert.equal(dayStart("2026-12-19","Africa/Douala").toISOString(),"2026-12-18T23:00:00.000Z");
 assert.equal(dayStart("2026-12-19","UTC").toISOString(),"2026-12-19T00:00:00.000Z");
});
test("today, this week (Monday first) and this month end at the start of tomorrow",()=>{
 assert.deepEqual(periodBounds("today","2026-12-19","Africa/Douala"),{from:"2026-12-18T23:00:00Z",to:"2026-12-19T23:00:00Z"});
 assert.equal(periodBounds("week","2026-12-19","Africa/Douala").from,"2026-12-13T23:00:00Z"); // Monday 14 December
 assert.equal(periodBounds("month","2026-12-19","Africa/Douala").from,"2026-11-30T23:00:00Z");
});
test("no zone, no read; the url carries only from, to and zone",()=>{
 assert.equal(myWorkTotalsUrl("today","2026-12-19",null),null);
 const u=new URL("https://x"+myWorkTotalsUrl("today","2026-12-19","Africa/Douala"));
 assert.deepEqual([...u.searchParams.keys()],["from","to","zone"]);
});
test("parse keeps numbers, nulls unknown figures, drops malformed rows",()=>{
 const p=parseMyWorkTotals({totals:{patientsSeen:4,prescriptions:2,averageWaitMinutes:null,admissions:"x"},seenByDay:[{date:"2026-12-19",patientsSeen:4},{date:5}],topDiagnoses:[{codeSystem:"ICD-10",code:"B54",count:3}]});
 assert.equal(p?.totals.patientsSeen,4);assert.equal(p?.totals.admissions,null);assert.equal(p?.seenByDay.length,1);assert.equal(p?.topDiagnoses[0].code,"B54");
 assert.equal(parseMyWorkTotals({}),null);
});
