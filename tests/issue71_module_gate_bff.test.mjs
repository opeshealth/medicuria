import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {moduleAuthorized,operationsSegmentAuthorized} from "../apps/web/lib/issue71-module-gate.mjs";

const REF="ISSUE-71/test-only-ref";
const on=m=>({[`MEDICURIA_${m}_ENABLED`]:"true",[`MEDICURIA_${m}_AUTHORIZATION_REF`]:REF});
const routes={M20:"insurance/proxy",M15:"m15/proxy",M19:"m19/proxy",M36:"m36/proxy",M17:"specialty/proxy",M18:"m18/patient"};

test("every Issue #71 module is dark by default and needs both valid settings",()=>{
 for(const m of ["M14","M15","M17","M18","M19","M20","M36"]){
  assert.equal(moduleAuthorized(m,{}),false);
  assert.equal(moduleAuthorized(m,{[`MEDICURIA_${m}_ENABLED`]:"true"}),false);
  assert.equal(moduleAuthorized(m,{[`MEDICURIA_${m}_AUTHORIZATION_REF`]:REF}),false);
  assert.equal(moduleAuthorized(m,{...on(m),[`MEDICURIA_${m}_ENABLED`]:"TRUE"}),false);
  assert.equal(moduleAuthorized(m,{...on(m),[`MEDICURIA_${m}_AUTHORIZATION_REF`]:"short"}),false);
  assert.equal(moduleAuthorized(m,on(m)),true);
 }
});
test("the shared operations proxy is dark for gated modules only",()=>{
 for(const m of ["M14","M15","M19","M36"]){assert.equal(operationsSegmentAuthorized(m,{}),false);assert.equal(operationsSegmentAuthorized(m,on(m)),true);}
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
