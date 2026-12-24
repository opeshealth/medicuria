/**
 * The patient handed from a note to the vital-signs page: identifiers only, once, for a short time, never for the next person at the
 * computer.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import {handoffToObservationCapture,takeObservationCaptureHandoff,clearObservationCaptureHandoff,OBSERVATION_CAPTURE_ROUTE} from "../apps/web/lib/clinical-notes-and-diagnoses/observation-handoff.ts";
const patient="11111111-1111-4111-8111-111111111111",encounter="22222222-2222-4222-8222-222222222222";
let cookie="";Object.defineProperty(globalThis,"document",{configurable:true,value:{get cookie(){return cookie;}}});
const session=()=>{cookie="__Host-synq_ops_csrf=synthetic-session-a";clearObservationCaptureHandoff();};
test("existing observation capture destination carries UUIDs once and excludes all draft or note fields",()=>{session();const source={patient,encounter,note:patient,body:"UNSENT SYNTHETIC TEXT"};assert.equal(OBSERVATION_CAPTURE_ROUTE,screenPath("M06-S01"));assert.equal(handoffToObservationCapture(source,100),true);assert.deepEqual(takeObservationCaptureHandoff(101),{patient,encounter});assert.equal(takeObservationCaptureHandoff(102),null);});
test("source mutation cannot change the selected context",()=>{session();const source={patient,encounter};handoffToObservationCapture(source,100);source.patient="bad";assert.deepEqual(takeObservationCaptureHandoff(101),{patient,encounter});});
test("expired and future-dated handoffs fail closed",()=>{session();handoffToObservationCapture({patient,encounter},100);assert.equal(takeObservationCaptureHandoff(120101),null);handoffToObservationCapture({patient,encounter},10000);assert.equal(takeObservationCaptureHandoff(0),null);});
test("invalid identifiers or time clear a preceding handoff",()=>{session();for(const value of [{patient:"bad",encounter},{patient,encounter:"bad"},null]){handoffToObservationCapture({patient,encounter},100);assert.equal(handoffToObservationCapture(value,101),false);assert.equal(takeObservationCaptureHandoff(102),null);}assert.equal(handoffToObservationCapture({patient,encounter},NaN),false);});
test("persona/session changes cannot restore the former user's selected record",()=>{session();handoffToObservationCapture({patient,encounter},100);cookie="__Host-synq_ops_csrf=synthetic-session-b";assert.equal(takeObservationCaptureHandoff(101),null);assert.equal(takeObservationCaptureHandoff(102),null);});
test("missing or cleared session continuity cannot seed a destination",()=>{session();handoffToObservationCapture({patient,encounter},100);cookie="";assert.equal(takeObservationCaptureHandoff(101),null);assert.equal(handoffToObservationCapture({patient,encounter},102),false);});
test("explicit invalidation removes the one-use memory entry",()=>{session();handoffToObservationCapture({patient,encounter},100);clearObservationCaptureHandoff();assert.equal(takeObservationCaptureHandoff(101),null);});
