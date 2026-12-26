// P03 canonical shell contract regression tests. Run: node --test apps/web/lib/app-shell/catalog.contract.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {featureStatuses,screenOffered} from "./module-status.mjs";

const catalog=JSON.parse(readFileSync(new URL("./catalog.json",import.meta.url),"utf8"));
const registered=JSON.parse(readFileSync(new URL("../../../../registers/canonical-screens.json",import.meta.url),"utf8")).screen_register;
const modules=catalog.groups.flatMap(group=>group.modules);
const screens=[...catalog.shared.screens,...modules.flatMap(module=>module.screens)];

test("canonical shell exposes exactly 261 module and 12 shared screens",()=>{
 assert.equal(catalog.shared.screens.length,12);
 assert.equal(modules.flatMap(module=>module.screens).length,261);
 assert.equal(screens.length,273);
});
test("screen IDs and routes are globally unique",()=>{
 for(const key of ["id","route"]){
  const values=screens.map(screen=>screen[key]);
  assert.equal(new Set(values).size,values.length,`duplicate ${key} in canonical shell catalog`);
 }
});
test("all navigation labels are bilingual and all destinations are local paths",()=>{
 for(const item of [catalog.shared,...catalog.groups,...modules,...screens]){
  assert.equal(typeof item.en,"string");
  assert.ok(item.en.trim(),`missing English label for ${item.id??"shared"}`);
  assert.equal(typeof item.fr,"string");
  assert.ok(item.fr.trim(),`missing French label for ${item.id??"shared"}`);
 }
 for(const screen of screens){
  assert.match(screen.route,/^\/(?!\/)[^#]*$/,`invalid local route for ${screen.id}`);
  const url=new URL(screen.route,"https://medicuria.invalid");
  assert.equal(url.search,"");assert.match(url.pathname,/^\/(workforce|portal)\/[a-z0-9-]+\/[a-z0-9-]+$/);
  const slug=registered.find(s=>s.id===screen.id).slug;assert.ok(screen.route.endsWith("/"+slug));
 }
});
test("M01 has the six distinct canonical registration and identity routes",()=>{
 const m01=modules.find(module=>module.id==="M01");
 assert.ok(m01,"M01 module missing");
 assert.deepEqual(m01.screens.map(screen=>screen.id),[
  "M01-S01","M01-S02","M01-S03","M01-S04","M01-S05","M01-S06"
 ]);
 for(const screen of m01.screens){
  assert.equal(screen.route,"/workforce/"+registered.find(s=>s.id===screen.id).slug);
 }
});
test("a page of the privacy office is offered only to who may read it",()=>{
 const offered=(...permissions)=>modules.find(module=>module.id==="M32").screens.map(screen=>screen.id)
  .filter(id=>screenOffered(featureStatuses({privacy:{ok:true,permissions}}),id)).map(id=>id.slice(-3)).join();
 assert.equal(offered("m32:read"),"","the IT administrator: every one of these pages would refuse");
 assert.equal(offered("m32:read","m32:directive_create","m32:care_consent_record"),"S02","doctor and reception: writing down a consent");
 assert.equal(offered("m32:read","m32:directive_verify"),"S01,S02,S03","who checks consents");
 assert.equal(offered("m32:read","m32:erasure_review"),"S01,S02,S03,S04,S05","the hospital director");
 // An answer that is missing hides nothing: the service then decides. A page without a rule is always offered.
 assert.ok(screenOffered(featureStatuses({}),"M32-S05"));
 assert.ok(screenOffered(featureStatuses({privacy:{ok:true,permissions:["m32:read"]}}),"M01-S01"));
});
