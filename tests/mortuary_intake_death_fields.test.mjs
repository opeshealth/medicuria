// Launch test of 28 December 2026, MO1: the mortuary intake keeps the date the body came (not only a time), and the date, time and cause of death
// as the death paper gives them. Contract first, then the service, then the form. Source-text checks; line ends are normalised because CI reads
// the files on Linux. (A patient who dies in the hospital already arrives from the ward as an expected body: connect-mortuary.ts, expected().)
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8").replace(/\r\n/g,"\n");
const web=read("apps/web/components/drawn-support/register/connect-mortuary.ts"),words=read("apps/web/components/drawn-support/register/text.ts");
const store=read("services/operations-core/src/main/java/org/medicuria/operations/mortuary/MortuaryRegisterStore.java");
const contract=read("contracts/openapi/medicuria-m27-mortuary-registers-v1.yaml");
const KEYS=["dateReceived","dateOfDeath","timeOfDeath","causeOfDeath"];

test("MO1: the contract, the service and the form name the same four intake fields",()=>{
 const intake=store.match(/"INTAKE",ordered\(([\s\S]*?)\),\n  "MOVE"/)[1];
 for(const k of KEYS){
  assert.ok(contract.includes(k+"?"),k+" is optional in the contract");
  assert.ok(intake.includes("\""+k+"\",false"),k+" is an optional intake field of the service");
  assert.match(web,new RegExp("\\{k:\""+k+"\",l:b\\(\"[^\"]+\",\"[^\"]+\"\\),t:\"(date|time|text)\""),k+" is asked in English and French");
 }
 // What the form asked before is unchanged and still required.
 assert.ok(intake.includes("\"sex\",true,\"from\",true,\"authorisingDocument\",true,\"belongings\",true,\"identityEvidence\",false,\"timeReceived\",true"));
});

test("MO1: the form asks the new fields, starts the date received at today, and sends them",()=>{
 assert.match(web,/createFields:INTAKE_MORE,\n  start:\(\)=>\(\{f6:timeNow\(\),dateReceived:facilityToday\(\)\}\),/);
 assert.match(web,/\{k:"dateReceived",l:b\("Date received","Date de réception"\),t:"date",r:true\}/,"the date received is required on the form");
 assert.match(web,/timeReceived:str\(i\.f6\)\.trim\(\),dateReceived:got,dateOfDeath:died,timeOfDeath:at,causeOfDeath:str\(i\.causeOfDeath\)\.trim\(\)/);
 // A body announced by a ward is received with today's date too.
 assert.match(web,/timeReceived:time,dateReceived:facilityToday\(\),/);
 // The record shows what was written.
 assert.match(web,/facts:intakeFacts\(r\)/);
});

test("MO1: a death after the day received, or a time of death without its day, is refused by the form in plain words and by the service",()=>{
 assert.match(web,/if\(at&&!died\)return \{ok:false,error:"death_time_without_day",status:422\};/);
 assert.match(web,/if\(died&&got&&died>got\)return \{ok:false,error:"death_after_received",status:422\};/);
 for(const k of ["death_time_without_day","death_after_received"])assert.match(words,new RegExp(" "+k+":\\{en:\"[^\"]+\",fr:\"[^\"]+\"\\},"));
 assert.match(store,/for\(String t:List\.of\("timeReceived","time","timeOfDeath"\)\)/);
 assert.match(store,/if\(out\.containsKey\("timeOfDeath"\)&&!out\.containsKey\("dateOfDeath"\)\)throw new WorkflowViolation\("invalid_mortuary_record"\);/);
 assert.match(store,/day\(out\.get\("dateOfDeath"\)\)\.isAfter\(day\(out\.get\("dateReceived"\)\)\)/);
});
