/**
 * The patient and visit handed from the queue to the consultation: read once, only for a short time, only by the same person, never kept
 * in the browser.
 * Needs the installed npm packages; no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
const require=createRequire(import.meta.url),ts=require("typescript");
const source=readFileSync(new URL("../apps/web/lib/clinical-notes-and-diagnoses/clinical-workspace-entry.ts",import.meta.url),"utf8");
const P="11111111-1111-4111-8111-111111111111",E="22222222-2222-4222-8222-222222222222";
function fixture(){let boundary="synthetic-session-a";const exports={};const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;vm.runInNewContext(code,{exports,require:name=>name.endsWith("workforce-routes.mjs")?{screenPath}:name.endsWith("clinical-bff")?{uuid:/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i}:{observationSessionBoundary:()=>boundary},Date});return {api:exports,boundary:value=>{boundary=value;}};}
test("entry carries only validated UUIDs once, without browser storage",()=>{const {api}=fixture();assert.equal(api.CLINICAL_WORKSPACE_ROUTE,screenPath("M05-S01"));assert.equal(api.handoffClinicalWorkspace({patient:P,encounter:E},"synthetic-session-a",100),true);assert.deepEqual(JSON.parse(JSON.stringify(api.takeClinicalWorkspaceEntry(101))),{patient:P,encounter:E});assert.equal(api.takeClinicalWorkspaceEntry(101),null);});
test("expiry, future clocks and invalid UUIDs fail closed and consume the hint",()=>{const {api}=fixture();api.handoffClinicalWorkspace({patient:P,encounter:E},"synthetic-session-a",100);assert.equal(api.takeClinicalWorkspaceEntry(120101),null);api.handoffClinicalWorkspace({patient:P,encounter:E},"synthetic-session-a",10000);assert.equal(api.takeClinicalWorkspaceEntry(0),null);assert.equal(api.handoffClinicalWorkspace({patient:"invalid",encounter:E},"synthetic-session-a",100),false);assert.equal(api.takeClinicalWorkspaceEntry(100),null);assert.equal(api.handoffClinicalWorkspace({patient:P,encounter:E},"synthetic-session-a",NaN),false);});
test("actor/session boundary changes reject both sending and receiving",()=>{const {api,boundary}=fixture();assert.equal(api.handoffClinicalWorkspace({patient:P,encounter:E},null,100),false);boundary("synthetic-session-b");assert.equal(api.handoffClinicalWorkspace({patient:P,encounter:E},"synthetic-session-a",100),false);boundary("synthetic-session-a");api.handoffClinicalWorkspace({patient:P,encounter:E},"synthetic-session-a",100);boundary("synthetic-session-b");assert.equal(api.takeClinicalWorkspaceEntry(101),null);boundary("synthetic-session-a");assert.equal(api.takeClinicalWorkspaceEntry(102),null);});
test("invalid replacement and explicit clear remove an earlier hint",()=>{const {api}=fixture();api.handoffClinicalWorkspace({patient:P,encounter:E},"synthetic-session-a",100);api.handoffClinicalWorkspace(null,"synthetic-session-a",101);assert.equal(api.takeClinicalWorkspaceEntry(102),null);api.handoffClinicalWorkspace({patient:P,encounter:E},"synthetic-session-a",100);api.clearClinicalWorkspaceEntry();assert.equal(api.takeClinicalWorkspaceEntry(101),null);});

test("queue navigation preserves the ticket's exact visit or explicit missing visit and triage reference",()=>{
 const {api,boundary}=fixture();
 for(const encounter of [E,""]){
  assert.equal(api.handoffQueueWorkspace({patient:P,encounter,triageEntryId:E},"synthetic-session-a",100),true);
  assert.deepEqual(JSON.parse(JSON.stringify(api.takeClinicalWorkspaceEntry(101))),{patient:P,encounter,triageEntryId:E});
 }
 assert.equal(api.handoffClinicalWorkspace({patient:P,encounter:""},"synthetic-session-a",100),false);
 assert.equal(api.handoffQueueWorkspace({patient:P,encounter:"invalid"},"synthetic-session-a",100),false);
 api.handoffQueueWorkspace({patient:P,encounter:""},"synthetic-session-a",100);
 boundary("synthetic-session-b");
 assert.equal(api.takeClinicalWorkspaceEntry(101),null);
});

test("a queue hand-off may name the ticket of a consultation in progress, so the chart can finish it",()=>{
 const {api}=fixture();
 assert.equal(api.handoffQueueWorkspace({patient:P,encounter:E,ticketId:E.toUpperCase()},"synthetic-session-a",100),true);
 assert.deepEqual(JSON.parse(JSON.stringify(api.takeClinicalWorkspaceEntry(101))),{patient:P,encounter:E,ticketId:E});
 assert.equal(api.handoffQueueWorkspace({patient:P,encounter:"",ticketId:E,triageEntryId:E},"synthetic-session-a",100),true);
 assert.deepEqual(JSON.parse(JSON.stringify(api.takeClinicalWorkspaceEntry(101))),{patient:P,encounter:"",triageEntryId:E,ticketId:E});
 // Only the queue names a ticket, and only a UUID is carried.
 api.handoffClinicalWorkspace({patient:P,encounter:E,ticketId:E},"synthetic-session-a",100);
 assert.deepEqual(JSON.parse(JSON.stringify(api.takeClinicalWorkspaceEntry(101))),{patient:P,encounter:E});
 api.handoffQueueWorkspace({patient:P,encounter:E,ticketId:"not-a-uuid"},"synthetic-session-a",100);
 assert.deepEqual(JSON.parse(JSON.stringify(api.takeClinicalWorkspaceEntry(101))),{patient:P,encounter:E});
});
