/**
 * Vital signs in one command: the whole set is saved together or not at all, a press after a lost answer sends the same command, and a value that
 * must wait for a second person is named while the others are saved. Used by the nurse, the ward round, the ward record and the doctor.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {heldWords,sendVitalSet,vitalSetDraft} from "../apps/web/lib/observations/vital-set.mjs";
import {parseObservationCommand} from "../apps/web/lib/longitudinal-observation-commands.mjs";
import {observationSteps} from "../apps/web/lib/triage-handoff.mjs";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const draftOf=()=>{let n=0;return vitalSetDraft({revision:4,source:"MANUAL_ENTRY",measuredAt:"2026-12-25T08:00:00.000Z",newId:()=>"00000000-0000-4000-8000-"+String(++n).padStart(12,"0"),
 entries:[{code:"HEART_RATE",value:"80",unit:"/min",context:"sitting"},{code:"BODY_TEMPERATURE",value:"370",unit:"°C"},{code:"CONSCIOUSNESS_AVPU",value:"A",unit:"{AVPU}",categorical:true}]});};
const held=ids=>Response.json({status:409,code:"observation_set_held",observationIds:ids},{status:409});

test("one press is one command the web server accepts",async()=>{
 const d=draftOf(),sent=[];
 assert.equal(await sendVitalSet(d,async c=>{sent.push(c);return Response.json({revision:5});}),"complete");
 assert.equal(sent.length,1);assert.equal(sent[0].inputs.readings.length,3);
 const parsed=parseObservationCommand(JSON.parse(JSON.stringify(sent[0])));
 assert.deepEqual(JSON.parse(JSON.stringify(parsed)),JSON.parse(JSON.stringify(sent[0])));
});
test("the web server refuses a set that is empty, too long, repeated, or carries anything else",()=>{
 const base=JSON.parse(JSON.stringify(draftOf().commands[0])),[one]=base.inputs.readings,withReadings=readings=>parseObservationCommand({...base,inputs:{...base.inputs,readings}});
 assert.ok(withReadings([one]));
 for(const bad of [[],Array(21).fill(one),[one,one],[{...one,author:"x"}],[{...one,kind:"text"}],[{...one,value:""}],[{...one,context:"x".repeat(257)}],"x",[null]])assert.equal(withReadings(bad),null,JSON.stringify(bad).slice(0,80));
 assert.equal(parseObservationCommand({...base,inputs:{...base.inputs,tenantId:one.observationId}}),null);
});
test("a lost answer: the next press sends the same command",async()=>{
 const d=draftOf(),sent=[];
 await assert.rejects(sendVitalSet(d,async c=>{sent.push(JSON.stringify(c));throw Error("lost");}));
 assert.equal(await sendVitalSet(d,async c=>{sent.push(JSON.stringify(c));return Response.json({revision:5,replay:true});}),"complete");
 assert.equal(sent[0],sent[1]);
});
test("a held value is named, the others are saved as a new set, and it never counts as recorded",async()=>{
 const d=draftOf(),wrong=d.observations[1].observationId,sent=[];
 assert.equal(await sendVitalSet(d,async c=>{sent.push(c);return c.inputs.readings.some(r=>r.observationId===wrong)?held([wrong]):Response.json({revision:5});}),"complete");
 assert.equal(sent.length,2);assert.notEqual(sent[0].commandId,sent[1].commandId);assert.equal(sent[1].expectedRevision,4,"nothing of the first set was recorded");
 assert.deepEqual(d.observations.map(o=>o.code),["HEART_RATE","CONSCIOUSNESS_AVPU"]);
 assert.match(heldWords(d.held,"en"),/second person.*Temperature/);assert.match(heldWords(d.held,"fr"),/seconde personne.*Température/);
 const all=draftOf();
 assert.equal(await sendVitalSet(all,async()=>held(all.observations.map(o=>o.observationId))),"held");
 assert.doesNotMatch(heldWords(all.held,"en"),/_/,"names, not codes");assert.equal(heldWords([],"en"),"");
});
test("another refusal is given back once, never repeated by itself",async()=>{
 for(const [status,code] of [[409,"state_conflict"],[409,"observation_set_held"],[422,"unknown_unit"],[503,"x"]]){let n=0;
  assert.equal(await sendVitalSet(draftOf(),async()=>{n++;return Response.json({code,observationIds:["someone-else"]},{status});}),status);assert.equal(n,1);}
});
test("no form records a set reading by reading any more",()=>{
 assert.deepEqual(observationSteps([]),[]);assert.deepEqual(observationSteps([{id:"a"}]),[{action:"OBSERVATION_SET",extra:{observations:[{id:"a"}]}}]);
 for(const f of ["nursing/NurseTriage.tsx","nursing/NurseTriageAgain.tsx","triage/TriageAssessmentWorkspace.tsx","dashboards/doctor/drawn/DoctorTriageForms.tsx","nursing/NurseVitalsRecord.tsx","nursing/WardRound.tsx","wards-maternity/InpatientRecord.tsx","dashboards/nurse/NurseDashboard.tsx"])
  assert.doesNotMatch(read("apps/web/components/"+f),/action:"OBSERVATION_RECORD"|"observation\.capture_(numeric|categorical)"/,f);
});
