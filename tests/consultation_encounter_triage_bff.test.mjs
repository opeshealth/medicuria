/**
 * The triage record of a visit is read through one fixed address, read-only, and clinical-core still makes its own access checks.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {upstream} from "../apps/web/lib/consultation-bff.mjs";

const visit="22222222-2222-4222-8222-222222222222",entry="33333333-3333-4333-8333-333333333333";

test("the triage read by visit reaches exactly one clinical-core path",()=>{
 assert.equal(upstream("GET",["queue","encounter",visit,"triage"],""),"/api/v1/triage/consultation-queue/encounter/"+visit+"/triage");
});

test("the triage read by visit is read-only, without query, with a lower-case UUID",()=>{
 assert.equal(upstream("POST",["queue","encounter",visit,"triage"],""),null);
 assert.equal(upstream("GET",["queue","encounter",visit,"triage"],"x=1"),null);
 assert.equal(upstream("GET",["queue","encounter","aaaaaaaa-2222-4222-8222-bbbbbbbbbbbb".toUpperCase(),"triage"],""),null);
 assert.equal(upstream("GET",["queue","encounter","not-a-uuid","triage"],""),null);
 assert.equal(upstream("GET",["queue","encounter",visit],""),null);
 assert.equal(upstream("GET",["queue","encounter",visit,"triage","more"],""),null);
});

test("the existing queue routes are unchanged",()=>{
 assert.equal(upstream("GET",["queue",entry,"triage"],""),"/api/v1/triage/consultation-queue/"+entry+"/triage");
 assert.equal(upstream("GET",["queue"],""),"/api/v1/triage/consultation-queue");
 assert.equal(upstream("POST",["queue",entry],""),"/api/v1/triage/consultation-queue/"+entry);
});

test("clinical-core keeps the triage() checks for the read by visit and returns patient and visit",()=>{
 const src=readFileSync(new URL("../services/clinical-core/src/main/java/org/medicuria/triage/ConsultationHttpHandler.java",import.meta.url),"utf8");
 assert.match(src,/\|queue\/encounter\/\("\+U\+"\)\/triage(?:\||\)\$)/);
 const forVisit=src.slice(src.indexOf("private void triageForVisit("),src.indexOf("private void sendTriage("));
 assert.match(forVisit,/need\(a,"triage:read"\)/);
 assert.match(forVisit,/sendTriage\(/);
 const shared=src.slice(src.indexOf("private void sendTriage("),src.indexOf("private void add("));
 for(const check of [/need\(a,"triage:queue"\)/,/covered\(a,e\.patient\(\),"triage:read",now\)/,/TriageAudit\.verify\(c\)/,/db\.viewed\(a,entryId,e\.patient\(\),now\)/,/TriageRecordView\.forTicket\(c,e\.patient\(\),e\.encounterId\(\)\)/])
  assert.match(shared,check);
 // The answer itself is built by the builder shared with the nurse's read of the same case.
 const view=readFileSync(new URL("../services/clinical-core/src/main/java/org/medicuria/triage/TriageRecordView.java",import.meta.url),"utf8");
 assert.match(view,/static Map<String,Object> forTicket\(/);
 assert.match(view,/"patientId",patient,"encounterId",encounter/);
});
