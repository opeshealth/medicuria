// The identity document type is compulsory at registration (owner, 22 December 2026), and never holds up an emergency.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DOCUMENT_TEXT,NO_DOCUMENT,documentBody,documentProblem,documentRefusal,problemText} from "../apps/web/lib/registry/identity-document.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const f=(type="",number="",issuer="")=>({type,number,issuer});

test("the type is asked first, then its number; no document presented asks nothing more",()=>{
 assert.equal(documentProblem(f(),{required:true}),"type");
 assert.equal(documentProblem(f("PASSPORT"),{required:true}),"number");
 assert.equal(documentProblem(f("PASSPORT","  "),{required:false}),"number");
 assert.equal(documentProblem(f("PASSPORT","SYN-1"),{required:true}),null);
 assert.equal(documentProblem(f("PASSPORT","SYN-1"),{required:true,issuerRequired:true}),"issuer");
 assert.equal(documentProblem(f(NO_DOCUMENT),{required:true}),null);
});
test("emergency and unknown patients are not asked; a hospital can make the type optional",()=>{
 assert.equal(documentProblem(f(),{required:true,later:"EMERGENCY"}),null);
 assert.equal(documentProblem(f(),{required:true,later:"UNKNOWN_PATIENT"}),null);
 assert.equal(documentProblem(f(),{required:false}),null);
 assert.equal(documentProblem(f("","SYN-1"),{required:false}),"type","a typed number is never dropped silently");
});
test("only what was answered is sent",()=>{
 assert.deepEqual(documentBody(f()),{});
 assert.deepEqual(documentBody(f(),"EMERGENCY"),{identityDocumentLater:"EMERGENCY"});
 assert.deepEqual(documentBody(f(NO_DOCUMENT,"typed before")),{identityDocumentType:"NONE"});
 assert.deepEqual(documentBody(f("PASSPORT"," SYN-1 ")),{identityDocumentType:"PASSPORT",identityDocumentNumber:"SYN-1"});
});
test("every refusal names the field in both languages",()=>{
 assert.equal(DOCUMENT_TEXT.en.none,"No document presented");assert.equal(DOCUMENT_TEXT.fr.none,"Aucun document présenté");
 for(const lang of ["en","fr"]){
  for(const c of ["identity_document_required","identity_document_number_required","issuer_required","identifier_in_use","code_not_active","attributes_not_configured"])assert.ok(documentRefusal(c,lang)?.text,c);
  assert.match(problemText("type",lang),/document|pièce/);
 }
 assert.equal(documentRefusal("unavailable","en"),null);
});
test("every form that registers a patient asks for it and sends it with the registration",()=>{
 for(const p of ["apps/web/components/dashboards/office/ReceptionPages.tsx","apps/web/components/registry/RegistrationForm.tsx","apps/web/components/dashboards/doctor/drawn/PatientActions.tsx"]){
  const src=read(p);
  for(const word of ["documentProblem(","documentBody(","documentRefusal(","identityDocumentRequired","NO_DOCUMENT"])assert.ok(src.includes(word),p+" "+word);
 }
 assert.match(read("apps/web/components/dashboards/office/ReceptionPages.tsx"),/visitType==="EMERGENCY"\|\|v\.cs==="notpossible"\?"EMERGENCY"/);
});
