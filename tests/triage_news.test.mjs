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
 assert.equal(TRIAGE_ACTIONS.ESCALATION_RAISED.cap,"triage:prioritize");
 assert.ok(TRIAGE_ACTIONS.ESCALATION_RAISED.screens.includes("M03-S03"));
 assert.equal(TRIAGE_ACTIONS.ESCALATION_RAISED.rationale,true);
 const nurse=read("apps/web/components/triage/TriageAssessmentWorkspace.tsx");
 assert.match(nurse,/action:"ESCALATION_RAISED",extra:\{rationale/);
 assert.match(nurse,/data-escalate-prompt/);
});
