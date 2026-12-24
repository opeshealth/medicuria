/**
 * Details of an incident report are sent only when filled in, within the limits of the service.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {incidentBody,listIncidents,INCIDENT_DESCRIPTION_MAX,INCIDENT_DETAIL_KEYS} from "./incidents.ts";

const base={category:"PATIENT_FALL",severity:"MINOR",description:"Patient slipped near bed 4"};

test("V920 drawn report details are sent when filled, as one line, within the service limits", () => {
 const r=incidentBody({...base,details:{affectedPerson:"  Patient in bed 4 ",sequenceOfEvents:"Got up alone\nslipped\r\nfound by nurse",vitalsAfter:"BP 120/80",examinedBy:""}},"c1");
 assert.equal(r.ok,true);
 if(!r.ok)return;
 assert.equal(r.body.affectedPerson,"Patient in bed 4");
 assert.equal(r.body.sequenceOfEvents,"Got up alone; slipped; found by nurse");
 assert.equal(r.body.vitalsAfter,"BP 120/80");
 assert.equal("examinedBy" in r.body,false);
 assert.equal("prevention" in r.body,false);
});

test("V920 details are capped at the contract lengths and never carry control characters", () => {
 const r=incidentBody({...base,details:{vitalsAfter:"x".repeat(900),prevention:"a\u0007b"}},"c2");
 assert.equal(r.ok,true);
 if(!r.ok)return;
 assert.equal(String(r.body.vitalsAfter).length,500);
 assert.equal(r.body.prevention,"a b");
 assert.equal(INCIDENT_DETAIL_KEYS.length,8);
});

test("a description is never cut without a word: 1000 characters go whole, more is refused", () => {
 const full="x".repeat(INCIDENT_DESCRIPTION_MAX),sent=incidentBody({...base,description:full},"c3");
 assert.equal(sent.ok&&sent.body.description,full);
 assert.deepEqual(incidentBody({...base,description:full+"x"},"c4"),{ok:false,field:"description"});
 // A full box with line breaks still fits: the breaks become spaces when "; " would not fit.
 const lines=("x".repeat(9)+"\n").repeat(100),folded=incidentBody({...base,description:lines},"c5");
 assert.equal(folded.ok&&folded.body.description,lines.replaceAll("\n"," ").trim());
});

test("both report forms stop at the length the service accepts", () => {
 for(const page of ["dashboards/nurse/NurseIncidents.tsx","profile/ReportIncident.tsx"])
  assert.match(readFileSync(new URL("../../components/"+page,import.meta.url),"utf8"),/<textarea[^>]*maxLength=\{INCIDENT_DESCRIPTION_MAX\}/,page);
});

test("an incident given to somebody is still open; only a closed one is closed", async () => {
 const kept=globalThis.fetch,asked:string[]=[];
 globalThis.fetch=(async(url:unknown)=>{asked.push(String(url));return new Response(JSON.stringify({incidents:["REPORTED","ASSIGNED","CLOSED"].map(status=>({incidentId:status,status}))}));}) as typeof fetch;
 // Node has a navigator without onLine, which the client would read as "offline".
 Object.defineProperty(globalThis.navigator,"onLine",{value:true,configurable:true});
 try{
  assert.deepEqual((await listIncidents("open")).rows?.map(r=>r.id),["REPORTED","ASSIGNED"]);
  assert.deepEqual((await listIncidents("closed")).rows?.map(r=>r.id),["CLOSED"]);
  assert.equal((await listIncidents("assigned")).rows?.length,3);
  assert.match(asked.at(-1)??"",/scope=assigned/);
 }finally{globalThis.fetch=kept;}
});
