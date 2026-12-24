// The patient search of the cashier, billing and insurance pages (22 Dec 2026): a refusal is said as a refusal, every page uses the one search,
// and the three office jobs that take or bill money may search the registry (identity only).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {searchState,patientSearchBody,SEARCH_WORDS} from "../apps/web/lib/billing-and-cashier/patient-find.ts";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const CX="apps/web/components/billing-and-cashier/cx/";

test("each answer of the registry has its own state; only a real failure is 'not answering'",()=>{
 const of=(status,ok=false,data)=>searchState({ok,status,data}).state;
 assert.equal(of(403),"denied");assert.equal(of(401),"signin");assert.equal(of(429),"limited");assert.equal(of(422),"short");
 assert.equal(of(503),"failed");assert.equal(of(0),"failed");
 const id="11111111-1111-4111-8111-111111111111",merged="22222222-2222-4222-8222-222222222222";
 assert.deepEqual(searchState({ok:true,status:200,data:{items:[{patientId:id},{patientId:merged,identityStatus:"MERGED"},{}]}}),{state:"done",ids:[id]});
 assert.deepEqual(searchState({ok:true,status:200,data:{items:[]}}),{state:"done",ids:[]});
});
test("a name, a phone number or the 8-character record number is searched; one letter is not",()=>{
 assert.deepEqual(patientSearchBody(" Ngo Bassa "),{legalName:"Ngo Bassa"});
 assert.deepEqual(patientSearchBody("1A2B3C4D"),{recordPrefix:"1a2b3c4d"});
 assert.deepEqual(patientSearchBody("677 00 11 22"),{phone:"677 00 11 22"});
 assert.equal(patientSearchBody("N"),null);
});
test("every refusal has English and French words, and the refusal is not the failure",()=>{
 const words=read(CX+"words.ts");
 for(const s of Object.values(SEARCH_WORDS))assert.ok(words.includes(JSON.stringify(s)+":"),s);
 assert.notEqual(SEARCH_WORDS.denied,SEARCH_WORDS.failed);
});
test("the cashier desk, patient accounts and insurance pages share the one search",()=>{
 for(const f of ["CashierDesk","Accounts","Insurance"]){
  const s=read(CX+f+".tsx");
  assert.match(s,/from "\.\/patient-find"/,f);assert.doesNotMatch(s,/"registry","POST","search"|classifyQuery/,f);
 }
});
test("cashier, billing officer and insurance clerk may find a patient: identity only; reporting an incident is for every job (REC-18)",()=>{
 const rows=read("deploy/synthetic/init/pilot-roles.catalog").split(/\r?\n/).filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|"));
 for(const job of ["cashier","billing","insuranceclerk"]){
  const mine=rows.filter(r=>r[0]===job&&r[1]==="clinical");
  assert.equal(mine.length,1,job);assert.equal(mine[0][2],"care",job);assert.deepEqual(mine[0][3].split(",").sort(),["incident:read","incident:report","patient:read","patient:search"],job);
 }
});
