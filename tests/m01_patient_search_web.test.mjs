/**
 * Patient search: how the typed text is understood (name, number, phone or too short) and what the page sends.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as p from "../apps/web/lib/registry/patient-search.ts";
const read=f=>readFileSync(f,"utf8");
test("M01-S01 query classification: name, reference, phone, too short",()=>{
 assert.deepEqual(p.classifyQuery("  Marie   Ngono "),{kind:"name",legalName:"Marie Ngono"});
 assert.equal(p.classifyQuery("0A1B2C3D-4E5F-4A6B-8C7D-9E0F1A2B3C4D").kind,"reference");
 assert.equal(p.classifyQuery("+237 6 77 12 34 56").kind,"phone");
 // 065768f83 accepts a single name of 2+ letters (people with one legal name). This opens no browsing: the server matches the
 // keyed hash of the whole normalized legal name (PatientLookupIndexer.token), so "Marie" finds only a person legally named "Marie".
 assert.deepEqual(p.classifyQuery("Marie"),{kind:"name",legalName:"Marie"});
 for(const q of ["a","Jean Paul 2","x".repeat(201)])assert.equal(p.classifyQuery(q).kind,"short",q);
 assert.equal(p.classifyQuery("").kind,"empty");
});
test("birth date, age, sex and request body",()=>{
 assert.ok(p.validBirthDate("")&&p.validBirthDate("1990-05-17"));
 for(const d of ["1990-13-01","1990-02-30","3000-01-01","17/05/1990"])assert.ok(!p.validBirthDate(d),d);
 assert.equal(p.ageYears("2000-12-06",new Date("2026-12-05T00:00:00Z")),25);
 assert.equal(p.ageYears("2000-12-05",new Date("2026-12-05T00:00:00Z")),26);
 assert.equal(p.ageYears(null),null);
 assert.equal(p.sexLabel("female","fr"),"Féminin");assert.equal(p.sexLabel("MALE","en"),"Male");
 // Two sexes only: no value, or any other value (legacy "unknown"/"other"), reads as not recorded and is never shown as a sex.
 for(const none of [null,undefined,"","x","other","unknown","intersex","U"]){
  assert.equal(p.sexLabel(none,"en"),"Not recorded",String(none));assert.equal(p.sexLabel(none,"fr"),"Non renseigné",String(none));
  assert.equal(p.isRecordedSex(none),false,String(none));assert.equal(p.sexShort(none,"en"),"",String(none));
 }
 assert.equal(p.isRecordedSex("female"),true);assert.equal(p.sexShort("female","en"),"Female");
 assert.deepEqual(p.searchRequest("Marie Ngono",""),{legalName:"Marie Ngono"});
 assert.deepEqual(p.searchRequest("Marie Ngono","1990-05-17"),{legalName:"Marie Ngono",dateOfBirth:"1990-05-17"});
 assert.equal(p.recordNumber("0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"),"—","no number read: never a piece of the reference");
});
test("search screen: no developer wording, icons on every button, bilingual, no scope from browser",()=>{
 const src=read("apps/web/components/registry/PatientSearch.tsx")+read("apps/web/components/registry/PatientIdentityPanel.tsx");
 const strings=[...src.matchAll(/"([^"]*)"/g)].map(m=>m[1]).join(" | ");
 assert.doesNotMatch(strings,/UUID|canonical|Exact-identifier|identifiers, no names|BFF/);
 assert.ok(src.includes('"POST","search"')&&src.includes('"GET","read/"'));
 assert.doesNotMatch(src,/tenantId|facilityId/);
 for(const b of src.split("<button").slice(1).map(x=>x.split("</button>")[0]))assert.match(b,/<[A-Z]\w* size=\{20\} aria-hidden="true"\/>/,"button without icon: "+b.slice(0,80));
 assert.match(src,/fr:\{query:/);
 const css=read("apps/web/components/registry/patient-search.module.css");
 assert.doesNotMatch(css,/gradient|box-shadow|#[0-9a-f]{3,6}\b/i);
});
