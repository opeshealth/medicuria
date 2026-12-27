// Switching a module off and on: the sign-in service has its own copy of the module catalogue, the database, the service and the contract must agree.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const catalog=JSON.parse(read("apps/web/lib/app-shell/catalog.json"));
const {modules:copy,stays}=JSON.parse(read("services/staff-signin/src/main/resources/module-permissions.json"));
const ALWAYS=["M01","M29","M30","M32","M33","M34","M40"];
const migration=read("services/staff-signin/db/migration/V443__module_switches.sql");

test("the copy in the sign-in service is the catalogue of the web app, with the health programmes",()=>{
 const wanted=[...catalog.groups.flatMap(g=>g.modules).map(({id,service,permissionPrefixes})=>({id,service,permissionPrefixes})),
  {id:"PROGRAMMES",service:"programmes",permissionPrefixes:["programmes:"]}];
 assert.deepEqual(copy.map(({id,service,permissionPrefixes})=>({id,service,permissionPrefixes})),wanted,
  "copy id, service and permissionPrefixes of apps/web/lib/app-shell/catalog.json into module-permissions.json");
});
test("the modules that can never be off are the same in the service and in both tables",()=>{
 assert.deepEqual(copy.filter(m=>m.alwaysOn).map(m=>m.id).sort(),ALWAYS);
 const checks=[...migration.matchAll(/_always_on CHECK\(\w+ OR module_id NOT IN\(([^)]*)\)\)/g)].map(m=>m[1].replaceAll("'","").split(",").sort());
 assert.deepEqual(checks,[ALWAYS,ALWAYS]);
 for(const m of copy)assert.match(m.id,/^(M[0-9]{2}|PROGRAMMES)$/,"the tables accept this id");
});
test("no beginning belongs to two modules of one service, and each has the shape the issuer and clinical-core read",()=>{
 const seen=new Set();
 for(const m of copy)for(const p of m.permissionPrefixes){
  assert.match(p,/^[a-z][a-z0-9_.:-]{1,95}$/);
  assert.ok(!seen.has(m.service+" "+p),m.service+" "+p);seen.add(m.service+" "+p);
 }
});
test("what no switch takes away lies inside a module that can be off, and is written as the issuer reads it",()=>{
 for(const [service,list] of Object.entries(stays))for(const p of list){
  assert.match(p,/^[a-z][a-z0-9_.:-]{1,95}$/);
  assert.ok(copy.some(m=>m.service===service&&!m.alwaysOn&&m.permissionPrefixes.some(x=>p.startsWith(x))),service+" "+p);
 }
});
test("the claim of a clinical token stays short with every clinical module off",()=>{
 const limit=Number(read("services/clinical-core/src/main/java/org/medicuria/security/ModulesOff.java").match(/MAX_TEXT=(\d+)/)[1]);
 const longest=copy.filter(m=>m.service==="clinical").flatMap(m=>m.permissionPrefixes.map(p=>"!"+p)).concat(stays.clinical.map(p=>"!"+p)).join(" ").length;
 assert.ok(longest<limit/2,`${longest} of ${limit} characters`);
});
test("V443 keeps every audit kind there was",()=>{
 const kinds=text=>text.split("audit_kind_check CHECK").at(-1).split("));")[0].match(/'[A-Z_]+'/g);
 assert.deepEqual(kinds(migration).filter(k=>k!=="'MODULE_SWITCHED'"),kinds(read("services/staff-signin/db/migration/V441__screen_lock_is_kept.sql")));
});
test("the contract has the three addresses",()=>{
 const contract=read("contracts/openapi/medicuria-staff-signin-v1.yaml");
 for(const path of ["/internal/workforce/modules:","/internal/workforce/modules/{id}/switch:","/internal/modules-off:"])assert.ok(contract.includes("\n  "+path),path);
});
