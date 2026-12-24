/**
 * The NEWS2 score at triage: points and advised response, the right oxygen reading, and escalation with a reason. It advises; it decides
 * nothing.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {newsPointsOf,triageNews,NEWS_RESPONSE} from "../apps/web/lib/triage-news.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");

test("NEWS2 from triage readings follows the standard responses: 7+ emergency, 5-6 or a single 3 urgent, 1-4 ward, 0 routine",()=>{
 assert.equal(triageNews([]),null);
 assert.equal(triageNews([{code:"BODY_WEIGHT",value:70},{code:"GCS_TOTAL",value:15}]),null,"signs NEWS2 does not score give no score");
 assert.equal(triageNews([{code:"HEART_RATE",value:"80"},{code:"BODY_TEMPERATURE",value:"37"}]).response,"routine");
 const ward=triageNews([{code:"BODY_TEMPERATURE",value:"38.4"},{code:"HEART_RATE",value:"96"}]);
 assert.equal(ward.total,2);assert.equal(ward.response,"ward");assert.deepEqual(ward.points,{BODY_TEMPERATURE:1,HEART_RATE:1});
 const single=triageNews([{code:"SPO2_ROOM_AIR",value:"90"}]);
 assert.equal(single.total,3);assert.equal(single.extreme,true);assert.equal(single.response,"urgent","one sign in the danger range is urgent");
 assert.equal(triageNews([{code:"RESPIRATORY_RATE",value:22},{code:"HEART_RATE",value:115},{code:"BODY_TEMPERATURE",value:38.4}]).response,"urgent","5 is urgent");
 const em=triageNews([{code:"RESPIRATORY_RATE",value:26},{code:"SPO2_ON_OXYGEN",value:93},{code:"BP_SYSTOLIC",value:95},{code:"AVPU",value:"V"}]);
 assert.ok(em.total>=7);assert.equal(em.response,"emergency");
 assert.equal(em.points.AVPU,3);
});

test("oxygen adds its points only when the saturation was taken on oxygen; commas and junk are handled",()=>{
 assert.equal(triageNews([{code:"SPO2_ON_OXYGEN",value:"97"}]).total,2);
 assert.equal(triageNews([{code:"SPO2_ROOM_AIR",value:"97"}]).total,0);
 assert.equal(newsPointsOf("BODY_TEMPERATURE","38,4"),1);
 assert.equal(newsPointsOf("HEART_RATE","fast"),0);
 assert.equal(newsPointsOf("AVPU","X"),0);
});

test("every response has English and French words",()=>{
 for(const r of ["emergency","urgent","ward","routine"])assert.ok(NEWS_RESPONSE[r].en&&NEWS_RESPONSE[r].fr);
});

test("the doctor's triage view shows NEWS2, marks values out of range, names GCS and lists what was not measured",()=>{
 const doctor=read("apps/web/components/triage/QueueTriageRecord.tsx");
 assert.match(doctor,/triageNews\(/);
 assert.match(doctor,/GCS_TOTAL:\["Glasgow Coma Scale"/);
 assert.match(doctor,/declinedMeasurements/);
 assert.match(doctor,/data-news-response/);
});

test("the nurse can escalate from the assessment, and the proxy lets ESCALATION_RAISED through with a reason",async()=>{
 const {TRIAGE_ACTIONS}=await import("../apps/web/lib/triage-connected.mjs");
 assert.equal(TRIAGE_ACTIONS.ESCALATION_RAISED.cap,"triage:assess");
 assert.ok(TRIAGE_ACTIONS.ESCALATION_RAISED.screens.includes("M03-S03"));
 assert.equal(TRIAGE_ACTIONS.ESCALATION_RAISED.rationale,true);
 const nurse=read("apps/web/components/triage/TriageAssessmentWorkspace.tsx");
 assert.match(nurse,/action:"ESCALATION_RAISED",extra:\{rationale/);
 assert.match(nurse,/data-escalate-prompt/);
});

// Review on PR #630: room air and on-oxygen readings are one sign. The newest of them is scored, with the oxygen context of that reading.
test("the newest saturation is scored across room-air and on-oxygen readings", () => {
 const at=m=>`2026-12-12T08:${String(m).padStart(2,"0")}:00Z`;
 const r=triageNews([
  {code:"SPO2_ROOM_AIR",value:"98",takenAt:at(10)},
  {code:"SPO2_ON_OXYGEN",value:"98",takenAt:at(20)},
  {code:"SPO2_ROOM_AIR",value:"90",takenAt:at(30)},
 ]);
 assert.equal(r.total,3,"room air 90% scores 3, no oxygen point");
 assert.equal(r.response,"urgent");
 // Out of time order in the list: the time decides, not the position.
 const s=triageNews([{code:"SPO2_ROOM_AIR",value:"90",takenAt:at(30)},{code:"SPO2_ON_OXYGEN",value:"98",takenAt:at(20)}]);
 assert.equal(s.total,3);
 // On oxygen last: the oxygen point counts and the earlier room-air value does not.
 const o=triageNews([{code:"SPO2_ROOM_AIR",value:"90",takenAt:at(10)},{code:"SPO2_ON_OXYGEN",value:"97",takenAt:at(20)}]);
 assert.equal(o.total,2,"on oxygen scores 2; 97% on scale 1 scores 0");
 assert.equal(o.points.SPO2_ROOM_AIR,undefined,"the replaced reading has no points");
 // The doctor's view keeps one saturation for the score.
 const src=readFileSync("apps/web/components/triage/QueueTriageRecord.tsx","utf8");
 assert.match(src,/newsSign\(o\.code\)/);
});

// Review on PR #630: an escalation reason typed for one patient never stays on screen for the next one.
test("the escalation form starts empty for each patient", () => {
 const src=readFileSync("apps/web/components/triage/TriageAssessmentWorkspace.tsx","utf8");
 assert.match(src,/<RecordedForVisit key=\{row\.caseId\}/,"the recorded section, which holds the escalation form, is keyed on the case");
});

// Owner request 2026-12-12 (borrowed workflow): the urgent prompt is heard once per patient; a measurement not taken is recorded with its reason.
test("the urgent prompt sounds once and a measurement not taken carries its reason", () => {
 const src=readFileSync("apps/web/components/triage/TriageAssessmentWorkspace.tsx","utf8");
 assert.match(src,/\{urgent&&news&&<><AlertTone\/>/,"the tone plays with the urgent alert line only");
 assert.match(src,/function AlertTone\(\)\{\s*useEffect\(\(\)=>\{[\s\S]*?\},\[\]\);/,"once per mount, and the section is keyed on the case");
 assert.match(src,/action:"MEASUREMENT_DECLINED",extra:\{text:d\.code,rationale:/);
 const proxy=readFileSync("apps/web/lib/triage-connected.mjs","utf8");
 assert.match(proxy,/MEASUREMENT_DECLINED:\{cap:"triage:assess",screens:\["M03-S03"[^\]]*\],shape:"text",rationale:true\}/,"the reason reaches the service");
});
