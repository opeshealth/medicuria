/**
 * The triage assessment page: ranges of the vital signs, no priority offered to the signer, times not before arrival, both languages.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildObservations,bodyMassIndex,readDeepLink,VITAL_FIELDS} from "../apps/web/lib/triage-vitals.mjs";
import {parseTriageCommand} from "../apps/web/lib/triage-connected.mjs";

const page=readFileSync(new URL("../apps/web/app/workforce/clinical/[screenId]/page.tsx",import.meta.url),"utf8");
const src=readFileSync(new URL("../apps/web/components/triage/TriageAssessmentWorkspace.tsx",import.meta.url),"utf8");

test("M03-S03 mounts the triage assessment workspace",()=>{
 assert.match(page,/if\(screenId==="M03-S03"\)return <TriageAssessmentWorkspace\/>;/);
});

test("every EN text key has an FR translation and vice versa",()=>{
 const block=src.slice(src.indexOf("export const ASSESSMENT_TEXT"),src.indexOf("} as const;"));
 const en=block.slice(block.indexOf(" en:{"),block.indexOf(" fr:{")),fr=block.slice(block.indexOf(" fr:{"));
 const keys=s=>new Set([...s.matchAll(/[{,\s]([A-Za-z0-9_]+):["{]/g)].map(m=>m[1]).filter(k=>k!=="en"&&k!=="fr"));
 const e=keys(en),f=keys(fr);
 assert.ok(e.size>60);
 assert.deepEqual([...e].filter(k=>!f.has(k)),[]);
 assert.deepEqual([...f].filter(k=>!e.has(k)),[]);
 for(const v of VITAL_FIELDS)assert.ok(e.has(v.key),v.key);
});

test("the signer is never offered a priority action",()=>{
 assert.doesNotMatch(src,/CLINICIAN_PRIORITY|acuity-labels/);
 for(const a of [...src.matchAll(/action:"([A-Z_]+)"/g)].map(m=>m[1]))
  assert.ok(["ASSESSMENT_BEGIN","ASSESSMENT_NARRATIVE","OBSERVATION_RECORD","ASSESSMENT_ATTEST","ESCALATION_RAISED","MEASUREMENT_DECLINED"].includes(a),a);
 assert.match(src,/checker:"Priority is set by a clinician\. If your hospital requires a second clinician/);
});

test("no UUIDs or demo text are rendered",()=>{
 assert.doesNotMatch(src,/\.slice\(0,8\)|synthetic|\bdemo\b|developer/i);
});

test("vitals validate ranges and map to accepted OBSERVATION_RECORD bodies",()=>{
 const now=new Date("2026-12-05T10:00:00Z");
 let n=0;const id=()=>`00000000-0000-4000-8000-${String(++n).padStart(12,"0")}`;
 const ok=buildObservations({systolic:"120",diastolic:"80",heartRate:"88",spo2:"97",oxygen:"ROOM_AIR",temperature:"37,2",avpu:"A",gcs:"15",pain:"3"},now,id);
 assert.deepEqual(ok.errors,{});
 assert.equal(ok.observations.length,8);
 assert.ok(ok.observations.some(o=>o.code==="SPO2_ROOM_AIR"&&o.unit==="%"));
 assert.ok(ok.observations.every(o=>o.takenAt===now.toISOString()));
 for(const o of ok.observations)assert.ok(parseTriageCommand({screen:"M03-S03",commandId:id(),expectedRevision:3,action:"OBSERVATION_RECORD",observation:o}));
 const set=observations=>parseTriageCommand({screen:"M03-S03",commandId:id(),expectedRevision:3,action:"OBSERVATION_SET",observations});
 assert.deepEqual(set(ok.observations).observations,ok.observations,"the whole set goes in one command");
 assert.equal(set([]),null);assert.equal(set([ok.observations[0],ok.observations[0]]),null,"one id twice");assert.equal(set([ok.observations[0],{...ok.observations[1],recordedBy:"x"}]),null);
 assert.equal(buildObservations({heartRate:"400"},now).errors.heartRate,"range");
 assert.equal(buildObservations({systolic:"120"},now).errors.diastolic,"pair");
 assert.equal(buildObservations({spo2:"95"},now).errors.oxygen,"oxygen");
 assert.equal(buildObservations({gcs:"12.5"},now).errors.gcs,"integer");
 assert.equal(buildObservations({takenAt:"2027-01-01T00:00"},now).errors.takenAt,"time");
 assert.equal(buildObservations({},now).errors.form,"empty");
});

test("deep link ?patient=&case= is read, validated and pre-selects the case",()=>{
 const p="11111111-1111-4111-8111-111111111111",c="22222222-2222-4222-8222-222222222222";
 assert.deepEqual(readDeepLink(`?patient=${p}&case=${c}`),{patientId:p,caseId:c});
 assert.equal(readDeepLink(`?patient=${p}&case=nope`),null);
 assert.equal(readDeepLink(`?case=${c}`),null);
 assert.match(src,/readDeepLink\(fullAddress\(\)\.search\)/);
 assert.match(src,/takeActivePatient\(legacy\?\{patient:legacy\.patientId,triageCase:legacy\.caseId\}:null\)/,"the shared patient context also carries the triage case in memory");
 assert.match(src,/setCaseId\(matched\.caseId\)/);
});

test("height, oxygen flow and BMI: carried as observations; BMI is display arithmetic only",()=>{
 const now=new Date("2026-12-05T10:00:00Z");
 const ok=buildObservations({height:"170",weight:"70",spo2:"92",oxygen:"SUPPLEMENTAL_OXYGEN",oxygenFlow:"2"},now);
 assert.deepEqual(ok.observations.map(o=>o.code).sort(),["BODY_HEIGHT","BODY_WEIGHT","OXYGEN_FLOW_RATE","SPO2_ON_OXYGEN"]);
 assert.equal(buildObservations({oxygenFlow:"2",oxygen:"ROOM_AIR"},now).errors.oxygenFlow,"flow");
 assert.equal(bodyMassIndex("70","170"),24.2);
 assert.equal(bodyMassIndex("70",""),null);
});

test("a measurement time before arrival is refused, but the arrival minute counts as arrival",()=>{
 const now=new Date("2026-12-05T10:00:00Z"),arrived="2026-12-05T09:00:30Z";
 assert.equal(buildObservations({heartRate:"80",takenAt:"2026-12-05T08:00:00Z"},now,undefined,arrived).errors.takenAt,"arrival");
 assert.equal(buildObservations({heartRate:"80",takenAt:"2026-12-05T09:00:00Z"},now,undefined,arrived).observations[0].takenAt,"2026-12-05T09:00:30.000Z");
});

/** The service keeps the arrival to the microsecond and refuses a reading taken before it, by however little: it then answers "Not recorded". */
test("a reading signed within the second of the arrival is never dated before it",()=>{
 const arrived="2026-12-25T11:10:15.123456Z",micros=iso=>Date.parse(iso)*1000+Number((/\.\d{3}(\d{3})/.exec(iso)??[])[1]??0);
 const cases=[["the clock of the service is read in whole seconds, so it can stand just before the arrival","2026-12-25T11:10:15.000Z",""],
  ["the very millisecond of the arrival","2026-12-25T11:10:15.123Z",""],["a paper sheet that carries the time of the arrival","2026-12-25T11:20:00.000Z",arrived]];
 for(const [why,now,takenAt] of cases){
  const r=buildObservations({heartRate:"88",takenAt},new Date(now),undefined,arrived);
  assert.deepEqual(r.errors,{},why);
  assert.ok(micros(r.observations[0].takenAt)>=micros(arrived),why+": "+r.observations[0].takenAt);
  assert.ok(parseTriageCommand({screen:"M03-S03",commandId:"11111111-1111-4111-8111-111111111111",expectedRevision:6,action:"OBSERVATION_RECORD",observation:r.observations[0]}),why);
 }
 assert.equal(buildObservations({heartRate:"88"},new Date("2026-12-25T11:10:16.000Z"),undefined,arrived).observations[0].takenAt,"2026-12-25T11:10:16.000Z","a later time stays as it was read");
});
test("arrival reason and second-clinician priority pass the strict command parser",()=>{
 const base={commandId:"00000000-0000-4000-8000-000000000001",expectedRevision:1};
 assert.ok(parseTriageCommand({...base,screen:"M03-S02",action:"ARRIVAL_REASON",text:"Chest pain"}));
 assert.ok(parseTriageCommand({...base,screen:"M03-S03",action:"CLINICIAN_PRIORITY_SET",text:"CODE-1"}));
});
