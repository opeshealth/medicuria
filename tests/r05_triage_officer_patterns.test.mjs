// Node-side companion for r05_triage_officer.browser.mjs: checks the detection patterns and route wiring without a browser.
import test from "node:test";
import assert from "node:assert/strict";
import {DEMO_ROLES} from "../apps/web/lib/demo-login.mjs";
import {roleHomes,screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
const UUID=/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
const TEST_WORDING=/\b(synthetic|synth[eé]tique|demo|d[eé]mo)\b/i;
const SET_PRIORITY=/set priority|d[eé]finir la priorit[eé]|fixer la priorit[eé]/i;
test("UUID pattern",()=>{assert.match("Station 3f2b1c4d-1a2b-4c3d-8e9f-0123456789ab",UUID);assert.doesNotMatch("Bay 3, Dr Ngono",UUID);});
test("test wording pattern",()=>{assert.match("Synthetic patient",TEST_WORDING);assert.match("Données de démo",TEST_WORDING);assert.doesNotMatch("Demographics",TEST_WORDING);});
test("set priority pattern",()=>{assert.match("Set priority",SET_PRIORITY);assert.match("Définir la priorité",SET_PRIORITY);assert.doesNotMatch("Priority: urgent",SET_PRIORITY);});
test("triage nurse role and routes exist",()=>{
 const r=DEMO_ROLES.find(x=>x.id==="triage-nurse");assert.ok(r);assert.equal(r.home,roleHomes.M03);
 for(const id of ["M03-S01","M03-S02","M03-S03","M03-S04","M03-S05","M13-S01"])assert.ok(screenPath(id).startsWith("/"));
});
