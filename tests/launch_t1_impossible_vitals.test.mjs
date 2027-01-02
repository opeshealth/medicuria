// Launch test T1 (28 December 2026): a temperature of 55 or a saturation of 150 % was only "unusual" and could be confirmed.
// A value no living person can have is refused, in the web and in the service; an unusual one is still confirmed.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {POSSIBLE,impossible,canConfirm,buildObservations} from "../apps/web/lib/triage-vitals.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const NOW=new Date("2026-12-28T10:00:00Z");
const whole={temperature:"37",systolic:"120",diastolic:"80",heartRate:"80",respRate:"16",spo2:"98",oxygen:"ROOM_AIR"};
const built=(over,confirmed)=>buildObservations({...whole,...over},NOW,()=>"00000000-0000-4000-8000-000000000001",null,{confirmed});

test("a reading no living person can have is impossible, never confirmable",()=>{
 for(const [key,raw] of [["temperature","55"],["temperature","12"],["spo2","150"],["heartRate","400"],["systolic","301"],["diastolic","201"],["respRate","151"]]){
  assert.equal(impossible(key,raw),true,key+" "+raw);
  assert.equal(canConfirm(key,raw),false,key+" "+raw);
 }
});
test("an unusual reading a person can have is still confirmed",()=>{
 for(const [key,raw] of [["heartRate","0"],["systolic","0"],["temperature","26"],["spo2","40"],["respRate","0"]]){
  assert.equal(impossible(key,raw),false,key+" "+raw);
  assert.equal(canConfirm(key,raw),true,key+" "+raw);
 }
 assert.equal(impossible("temperature","37,2"),false);
 assert.equal(canConfirm("respRate","96"),true,"a newborn in distress: unusual, confirmed, never refused");
 assert.equal(canConfirm("temperature","37"),false);
});
test("a confirmed impossible value is refused when the readings are built; a confirmed unusual one is recorded",()=>{
 assert.equal(built({temperature:"55"},["temperature"]).errors.temperature,"range");
 assert.equal(built({spo2:"150"},["spo2"]).errors.spo2,"range");
 const arrest=built({heartRate:"0"},["heartRate"]);
 assert.deepEqual(arrest.errors,{});
 assert.ok(arrest.observations.some(o=>o.code==="HEART_RATE"&&o.value==="0"));
});
test("the nurse is told in both languages, before the confirmation is asked",()=>{
 const field=read("apps/web/components/nursing/VitalField.tsx");
 assert.match(field,/eImpossible:"\{l\}: no living person can have \{v\}/);
 assert.match(field,/eImpossible:"\{l\} : aucune personne vivante ne peut avoir \{v\}/);
 const refuse=field.indexOf("if(impossible(VITAL_KEY[id],raw))"),ask=field.indexOf("if(canConfirm(VITAL_KEY[id],raw)&&!sure.includes(id))");
 assert.ok(refuse>0&&refuse<ask);
});
test("the service refuses the same figures as the web",()=>{
 const java=read("services/clinical-core/src/main/java/org/medicuria/observation/api/PossibleVitals.java");
 const code={temperature:"BODY_TEMPERATURE",systolic:"BP_SYSTOLIC",diastolic:"BP_DIASTOLIC",heartRate:"HEART_RATE",respRate:"RESPIRATORY_RATE"};
 for(const [key,c] of Object.entries(code))assert.ok(java.includes(`"${c}",of("${POSSIBLE[key].min}","${POSSIBLE[key].max}")`),c);
 assert.ok(java.includes(`SATURATION=of("${POSSIBLE.spo2.min}","${POSSIBLE.spo2.max}")`));
 const service=read("services/clinical-core/src/main/java/org/medicuria/triage/TriageAssessmentService.java");
 assert.equal(service.split("TriageVitalLimits.requirePossible(").length-1,2);
});
