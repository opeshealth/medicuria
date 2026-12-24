/**
 * The registers of the support departments follow the approved drawings: all screens, words in both languages, own addresses, no sample
 * data and no fixed currency.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {SPEC16} from "../apps/web/components/drawn-support/register/spec16.ts";
import {SPEC17} from "../apps/web/components/drawn-support/register/spec17.ts";
import {AREA_OF,CATALOGUE,REPORT_SCOPE,idOfSlug,screenHref,SLUG_OF} from "../apps/web/components/drawn-support/register/routes.ts";

const specs=[SPEC16,SPEC17];
const bi=b=>b&&typeof b.en==="string"&&b.en&&typeof b.fr==="string"&&b.fr;

test("every drawn register has words in English and French, known states and an address",()=>{
 for(const spec of specs){
  assert.ok(Object.keys(spec.states).length>5);
  for(const [k,s] of Object.entries(spec.states))assert.ok(bi(s.l),spec.dw+" state "+k);
  for(const s of spec.screens){
   assert.ok(bi(s.n)&&bi(s.sub),s.id+" names");
   assert.ok(spec.states[s.start],s.id+" start state");
   assert.ok(AREA_OF[s.id],s.id+" has an area");
   assert.ok(screenHref(s.id).startsWith("/workforce/"),s.id+" has an address");
   assert.ok(!/\bM\d{2}\b|-S\d{2}/.test(screenHref(s.id)),s.id+": the address is plain words");
   for(const f of s.f)assert.ok(bi(f.l),s.id+" field "+f.k);
   for(const a of s.acts){
    assert.ok(bi(a.l),s.id+" step "+a.id);
    for(const from of a.from)assert.ok(spec.states[from],s.id+" "+a.id+" from "+from);
    assert.ok(!a.to||spec.states[a.to],s.id+" "+a.id+" to "+a.to);
   }
  }
 }
});

test("the drawings' screens and forms are all there (INTEGRATION.md counts of registers)",()=>{
 assert.equal(SPEC16.screens.length,15);
 assert.equal(SPEC17.screens.length,20);
 assert.deepEqual(SPEC16.roles.map(r=>r.id),["tech","nurse","lead","morgue","director"]);
 assert.deepEqual(SPEC17.roles.map(r=>r.id),["billing","director","doctor","coord","dispatch","crew"]);
});

test("no sample row, name or vehicle ships with the data",()=>{
 const text=JSON.stringify(specs);
 for(const sample of ["AMB-1","AMB-2","Paul Ndi","Ebenezer Tamba","Laure Fotso","PP-003980","U-26-1101","CNPS"])assert.ok(!text.includes(sample),sample);
});

test("addresses: each register is reachable, slugs are unique per area, catalogue screens map back",()=>{
 const seen=new Set();
 for(const id of Object.keys(AREA_OF)){
  const href=screenHref(id);
  assert.ok(!seen.has(href),"duplicate address "+href);seen.add(href);
 }
 for(const id of ["board","fleet","checks","tripcost"])assert.equal(idOfSlug("transport",SLUG_OF(id)),id);
 for(const id of ["payers","eligibility","claims","appeals"])assert.equal(idOfSlug("insurance",SLUG_OF(id)),id);
 assert.equal(CATALOGUE.units,"M15-S01");
 for(const ids of Object.values(REPORT_SCOPE))for(const id of ids)assert.ok(AREA_OF[id],id);
});

test("the hospital's currency is never typed into a drawn label or unit: it is the {currency} token",()=>{
 for(const spec of specs){
  const text=JSON.stringify(spec);
  assert.ok(!/\b(?:XAF|XOF|EUR|USD|FCFA)\b/.test(text),"a currency code is written in the drawn data");
  assert.ok(text.includes("{currency}"),"the money labels and units carry the {currency} token");
 }
});
