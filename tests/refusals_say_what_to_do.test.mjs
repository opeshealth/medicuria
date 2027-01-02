/**
 * A refusal a service really sends is answered with words that say what to do, in both languages, never with a support code.
 * The codes are read from the Java source, so a new refusal without words fails here.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {serverMessage,isKnownServerCode} from "../apps/web/lib/clinical/server-message.ts";
import {operationsRefusal} from "../apps/web/lib/operations/refusals.mjs";
import {REFUSALS,SITE_REFUSALS,refusalWords} from "../apps/web/components/billing-and-cashier/cx/refusal-words.ts";

const ROOT=new URL("../",import.meta.url);
const files=(dir,ext)=>readdirSync(new URL(dir,ROOT),{withFileTypes:true}).flatMap(e=>
 e.isDirectory()?(/^(node_modules|\.next|contracts)/.test(e.name)?[]:files(dir+e.name+"/",ext)):ext.test(e.name)&&!/\.test\.|\.d\./.test(e.name)?[dir+e.name]:[]);
const read=f=>readFileSync(new URL(f,ROOT),"utf8");
const sent=(dir,call)=>{const found=new Map();for(const f of files(dir,/\.java$/))for(const m of read(f).matchAll(call))if(!found.has(m[1]))found.set(m[1],f);return found;};

// Codes that stop a service at its start or fail inside it: they never reach a person as an answer.
const START=/^(db_role_denied|roster_missing|synthetic_marker|duplicate_actor|facility_time_zone|clinical_runtime_invalid|token_missing|sha256_unavailable|hmac_unavailable)$|^(database_role|database_not|cell_|background_workers|staff_identity_)|_configuration$|_database_role|least_privileged$/;
const SUPPORT=/support code|code d’assistance|Reference for support|Référence pour l'assistance/;

test("every refusal of the clinical, appointment and referral services has words on its own page or in the shared list",()=>{
 const named=new Set();
 // One page at a time: the web app is large, and only its words are needed.
 for(const f of [...files("apps/web/components/",/\.(tsx?|mjs)$/),...files("apps/web/lib/",/\.(ts|tsx|mjs)$/),...files("apps/web/app/workforce/",/\.(tsx?|mjs)$/)])
  for(const [w] of read(f).matchAll(/[a-z][a-z0-9]*(?:_[a-z0-9]+)+/g))named.add(w).add(w.replace(/^[a-z]{1,3}_/,""));
 const missing=[];
 for(const service of ["clinical-core","scheduling-core","referrals-core"])
  for(const [code,file] of sent("services/"+service+"/src/main/java/",/new \w*(?:Refus\w*|Denied|Problem)\("([a-z][a-z0-9]*(?:_[a-z0-9]+)+)"/g))
   if(!START.test(code)&&!isKnownServerCode(code)&&!named.has(code))missing.push(code+" ("+file+")");
 assert.deepEqual(missing,[]);
});

test("the shared lists give two different sentences without a code, a placeholder or a technical word",()=>{
 const source=read("apps/web/lib/clinical/server-message.ts");
 const known=[...source.slice(source.indexOf("const KNOWN"),source.indexOf("const SUPPORT_CODE")).matchAll(/[ ,{]([a-z][a-z0-9_]*):(?:p\(|[A-Z])/g)].map(m=>m[1]);
 assert.ok(known.length>300,"the list was read: "+known.length);
 const ops=[...read("apps/web/lib/operations/refusals.mjs").matchAll(/^ ([a-z][a-z0-9_]*):\[/gm)].map(m=>m[1]);
 assert.ok(ops.length>150,"the list was read: "+ops.length);
 const say=[...known.map(c=>[c,serverMessage(c,"en"),serverMessage(c,"fr")]),...ops.map(c=>[c,operationsRefusal(c,"en"),operationsRefusal(c,"fr")]),
  ...Object.entries({...REFUSALS,...SITE_REFUSALS}).map(([c,[en,fr]])=>[c,en,fr])];
 for(const [code,en,fr] of say){
  assert.ok(en&&fr&&en!==fr,code);
  for(const text of [en,fr]){
   assert.doesNotMatch(text,SUPPORT,code);assert.doesNotMatch(text,/[a-z]_[a-z]|undefined|null/,code);
   assert.doesNotMatch(text,/\b(deployment|déploiement|endpoint|payload|tenant|backend|UUID|JSON)\b/i,code);
  }
 }
});

test("a detail that is not accepted sends the person back to the form, and a store code reads the same on every page",()=>{
 assert.match(serverMessage("invalid_something_new","en"),/Check what you typed/);
 assert.match(serverMessage("invalid_something_new","fr"),/Vérifiez votre saisie/);
 assert.match(refusalWords("invalid_something_new"),/Check what you typed/);
 assert.equal(refusalWords("brand_new_refusal"),undefined);
 assert.match(refusalWords("account_not_cleared:XAF"),/still owes money/);
 assert.equal(serverMessage("over_return","fr"),operationsRefusal("over_return","fr"));
 assert.match(serverMessage("encounter_patient_mismatch","en"),/^STOP\./);
});
