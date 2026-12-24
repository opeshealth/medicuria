/**
 * The switches of the gated clinical modules: which are on by default, which need both settings, and that each route checks its switch
 * first.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {moduleAuthorized,operationsSegmentAuthorized} from "../apps/web/lib/issue71-module-gate.mjs";

const REF="ISSUE-71/test-only-ref";
const on=m=>({[`MEDICURIA_${m}_ENABLED`]:"true",[`MEDICURIA_${m}_AUTHORIZATION_REF`]:REF});
const routes={M20:"insurance/proxy",M15:"blood-bank/proxy",M19:"billing-and-cashier/proxy",M36:"devices-and-gateways/proxy",M17:"specialty/proxy",M18:"patient-portal/patient"};
// Switched on by the hospital owner's order of 11 December 2026: on unless explicitly switched off.
const OWNER_ON=["M15","M18","M19","M36"];

test("modules the owner switched on are on unless MEDICURIA_<M>_ENABLED is exactly false",()=>{
 for(const m of OWNER_ON){
  assert.equal(moduleAuthorized(m,{}),true);
  assert.equal(moduleAuthorized(m,undefined),true);
  assert.equal(moduleAuthorized(m,{[`MEDICURIA_${m}_ENABLED`]:"true"}),true);
  assert.equal(moduleAuthorized(m,{[`MEDICURIA_${m}_ENABLED`]:"false"}),false);
  assert.equal(moduleAuthorized(m,{...on(m),[`MEDICURIA_${m}_ENABLED`]:"false"}),false);
 }
});
test("every other Issue #71 module is dark by default and needs both valid settings",()=>{
 for(const m of ["M14","M17","M20"]){
  assert.equal(moduleAuthorized(m,{}),false);
  assert.equal(moduleAuthorized(m,{[`MEDICURIA_${m}_ENABLED`]:"true"}),false);
  assert.equal(moduleAuthorized(m,{[`MEDICURIA_${m}_AUTHORIZATION_REF`]:REF}),false);
  assert.equal(moduleAuthorized(m,{...on(m),[`MEDICURIA_${m}_ENABLED`]:"TRUE"}),false);
  assert.equal(moduleAuthorized(m,{...on(m),[`MEDICURIA_${m}_AUTHORIZATION_REF`]:"short"}),false);
  assert.equal(moduleAuthorized(m,on(m)),true);
 }
});
test("the shared operations proxy is dark for gated modules only",()=>{
 assert.equal(operationsSegmentAuthorized("M14",{}),false);assert.equal(operationsSegmentAuthorized("M14",on("M14")),true);
 for(const m of ["M15","M19","M36"]){assert.equal(operationsSegmentAuthorized(m,{}),true);assert.equal(operationsSegmentAuthorized(m,{[`MEDICURIA_${m}_ENABLED`]:"false"}),false);}
 assert.equal(operationsSegmentAuthorized("M27",{}),true);
});
test("each module BFF refuses as its first statement",()=>{
 for(const [m,route] of Object.entries(routes)){
  const src=readFileSync(new URL(`../apps/web/app/api/${route}/[...segments]/route.ts`,import.meta.url),"utf8");
  assert.match(src,new RegExp(`async function proxy\\([^\\n]*\\{\\r?\\n if\\(!moduleAuthorized\\("${m}",process\\.env\\)\\)return \\w+\\("module_not_authorized",503\\);`),route);
 }
 const ops=readFileSync(new URL("../apps/web/app/api/operations/proxy/[...segments]/route.ts",import.meta.url),"utf8");
 assert.match(ops,/async function proxy\([^\n]*\{\r?\n if\(!operationsSegmentAuthorized\(/);
});
