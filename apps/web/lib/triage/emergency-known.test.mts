/**
 * Registering an emergency arrival for a patient who already has a record, beside the provisional one.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {knownHits,knownEmergencyBody} from "./emergency-known.mjs";
import {parseKnownEmergencyIntake,parseEmergencyIntake} from "../triage-emergency-intake.mjs";
const A="0b9a3c1e-1111-4222-8333-444455556666",B="1b9a3c1e-1111-4222-8333-444455556666",C="2b9a3c1e-1111-4222-8333-444455556666";
test("hits show name with record number or birth year, once, and never a raw id", () => {
 const h=knownHits({items:[{patientId:A.toUpperCase(),legalName:"Test Patient",mrn:"PP-1"},{patientId:A},{id:"nope"},null,{patientId:B,legalName:"Other",dateOfBirth:"1990-04-02"},{patientId:C}]});
 assert.deepEqual(h,[{id:A,label:"Test Patient · PP-1"},{id:B,label:"Other · 1990"}]);
 assert.ok(h.every(x=>!x.label.includes(x.id.slice(0,8))));
 assert.deepEqual(knownHits(null),[]);
});
test("known emergency body passes the BFF allowlist; provisional body still does", () => {
 const body=knownEmergencyBody(A,{caseId:B,commandId:C},"AMBULANCE"," Test Companion ");
 assert.deepEqual(body,{commandId:C,arrivalMode:"AMBULANCE",patientId:A,caseId:B,companionName:"Test Companion"});
 assert.ok(parseKnownEmergencyIntake(body));
 assert.equal(parseKnownEmergencyIntake({...body,legalName:"x"}),null);
 assert.equal(parseKnownEmergencyIntake({...body,companionPhone:"call me"}),null);
 assert.throws(()=>knownEmergencyBody("x",{caseId:B,commandId:C},"WALK_IN"));
 assert.ok(parseEmergencyIntake({commandId:C,arrivalMode:"WALK_IN",birthInformation:"UNKNOWN",sex:"female",companionName:"Test"}));
 assert.equal(parseEmergencyIntake({commandId:C,arrivalMode:"WALK_IN",birthInformation:"UNKNOWN",sex:"other"}),null);
});
