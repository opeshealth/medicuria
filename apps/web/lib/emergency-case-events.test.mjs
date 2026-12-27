/**
 * Events and settings of an emergency case: only fixed addresses and known fields pass.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {caseEventsUpstream,parseCaseEventCommand,servesCaseEvents} from "./emergency-case-events.mjs";

const C="00000000-0000-4000-8000-000000000001",P="00000000-0000-4000-8000-000000000011",K="00000000-0000-4000-8000-0000000000c1";

test("route table is fixed",()=>{
 assert.equal(caseEventsUpstream("GET",["board"],"").path,"/api/v1/triage/emergency/board");
 assert.equal(caseEventsUpstream("POST",["board"],""),null);
 // Who changes the emergency settings may also read them (26 December 2026); the board and the cases keep the clinical right alone.
 assert.deepEqual(caseEventsUpstream("GET",["settings"],"").capability,["triage:read","clinical:workflow_rules"]);
 assert.equal(caseEventsUpstream("GET",["board"],"").capability,"triage:read");
 assert.equal(caseEventsUpstream("POST",["settings"],"").capability,"clinical:workflow_rules");
 assert.equal(caseEventsUpstream("GET",["cases",C,"events"],"").path,"/api/v1/triage/emergency/cases/"+C+"/events");
 assert.equal(caseEventsUpstream("POST",["cases",C,"events"],"").action,"event");
 assert.equal(caseEventsUpstream("GET",["cases","AAAAAAAA-0000-4000-8000-000000000001","events"],""),null);
 assert.equal(caseEventsUpstream("GET",["board"],"x=1"),null);
 assert.equal(caseEventsUpstream("GET",["handovers"],""),null);
 assert.equal(caseEventsUpstream("GET",["patients",P,"events"],"").path,"/api/v1/triage/emergency/patients/"+P+"/events");
 assert.equal(caseEventsUpstream("GET",["patients",P,"events"],"").capability,"triage:read");
 assert.equal(caseEventsUpstream("POST",["patients",P,"events"],""),null);assert.equal(caseEventsUpstream("GET",["patients","x","events"],""),null);
 assert.ok(servesCaseEvents(["patients",P,"events"]));assert.ok(!servesCaseEvents(["patients",P]));
 assert.ok(servesCaseEvents(["board"]));assert.ok(!servesCaseEvents(["handovers"]));assert.ok(!servesCaseEvents(["resuscitations"]));
});

test("event body is allowlisted",()=>{
 assert.deepEqual(parseCaseEventCommand("event",{commandId:K,patientId:P,kind:"STAGE",code:"OBSERVATION"}),{commandId:K,patientId:P,kind:"STAGE",code:"OBSERVATION"});
 assert.deepEqual(parseCaseEventCommand("event",{commandId:K,patientId:P,kind:"OBS_REVIEW",note:"  Stable "}),{commandId:K,patientId:P,kind:"OBS_REVIEW",note:"Stable"});
 assert.equal(parseCaseEventCommand("event",{commandId:K,patientId:P,kind:"OTHER"}),null);
 assert.equal(parseCaseEventCommand("event",{commandId:K,patientId:P,kind:"STAGE",code:"<b>"}),null);
 assert.equal(parseCaseEventCommand("event",{commandId:K,patientId:P,kind:"STAGE",by:P}),null);
 assert.equal(parseCaseEventCommand("event",{commandId:K,kind:"STAGE"}),null);
 assert.equal(parseCaseEventCommand("event",{commandId:K,patientId:P,kind:"DOCUMENT",note:"x".repeat(2001)}),null);
});

test("settings body is allowlisted, lists one value per line",()=>{
 const ok={commandId:K,expectedVersion:0,observationBeds:"OBS 1\nOBS 2",arrivalModes:"WALK_IN\nAMBULANCE",commonConcerns:"",reason:"HOSPITAL_SETUP"};
 assert.deepEqual(parseCaseEventCommand("settings",ok),ok);
 assert.equal(parseCaseEventCommand("settings",{...ok,arrivalModes:""}),null);
 assert.equal(parseCaseEventCommand("settings",{...ok,reason:"setup"}),null);
 assert.equal(parseCaseEventCommand("settings",{...ok,expectedVersion:-1}),null);
 assert.equal(parseCaseEventCommand("settings",{...ok,observationBeds:["OBS 1"]}),null);
 assert.equal(parseCaseEventCommand("settings",{...ok,extra:1}),null);
});

test("V1310: a police case passes with or without the reference of the request",()=>{
 assert.deepEqual(parseCaseEventCommand("event",{commandId:K,patientId:P,kind:"POLICE_CASE",code:"PV 12/2026",note:" Brought by the police "}),{commandId:K,patientId:P,kind:"POLICE_CASE",code:"PV 12/2026",note:"Brought by the police"});
 assert.equal(parseCaseEventCommand("event",{commandId:K,patientId:P,kind:"POLICE_CASE",note:"Road accident"})?.code,undefined);
});

test("V840 kinds pass: care notes, escalations, second opinions",()=>{
 for(const kind of ["CARE_NOTE","ESCALATION","SECOND_OPINION"])assert.equal(parseCaseEventCommand("event",{commandId:K,patientId:P,kind,note:"x"})?.kind,kind);
});
test("V844 settings proposals and decisions are routed and allowlisted",()=>{
 assert.equal(caseEventsUpstream("GET",["settings","proposals"],"")?.path,"/api/v1/triage/emergency/settings/proposals");
 assert.equal(caseEventsUpstream("POST",["settings","proposals",C,"decision"],"")?.action,"decision");
 assert.equal(caseEventsUpstream("GET",["settings","proposals",C,"decision"],""),null);
 assert.deepEqual(parseCaseEventCommand("decision",{commandId:K,decision:"APPROVED"}),{commandId:K,decision:"APPROVED"});
 assert.equal(parseCaseEventCommand("decision",{commandId:K,decision:"MAYBE"}),null);
});
test("V844 optional pre-alert limit and two-person switch",()=>{
 const base={commandId:K,expectedVersion:1,observationBeds:"OBS 1",arrivalModes:"WALK_IN",commonConcerns:"",reason:"WARD_PRACTICE"};
 assert.deepEqual(parseCaseEventCommand("settings",{...base,preAlertMaxMinutes:300,twoPerson:false}),{...base,preAlertMaxMinutes:300,twoPerson:false});
 assert.equal(parseCaseEventCommand("settings",{...base,preAlertMaxMinutes:0}),null);
 assert.equal(parseCaseEventCommand("settings",{...base,twoPerson:"no"}),null);
});
