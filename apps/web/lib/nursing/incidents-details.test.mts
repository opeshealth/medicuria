/**
 * Details of an incident report are sent only when filled in, within the limits of the service.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {incidentBody,INCIDENT_DETAIL_KEYS} from "./incidents.ts";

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
