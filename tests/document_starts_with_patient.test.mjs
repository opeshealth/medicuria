/** A document written for a patient starts with what the patient's record says: nobody copies the name and the record number by hand. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {emptyPatientFields,patientWords} from "../apps/web/lib/forms-and-documents/patient-words.ts";
const usual=JSON.parse(readFileSync(new URL("../services/operations-core/src/main/resources/usual-document-templates.json",import.meta.url),"utf8"));
const templates=Array.isArray(usual)?usual:usual.templates;
const patient={patientId:"p1",legalName:"SYNTHETIC Patient",dateOfBirth:"1990-02-03",patientNumber:"SPH-0000123"};
const wanted={patientName:"SYNTHETIC Patient",birthDate:"1990-02-03",recordNumber:"SPH-0000123"};

test("every usual template receives the name, the date of birth and the record number",()=>{
 assert.ok(templates.length>0);
 for(const t of templates)assert.deepEqual(patientWords(t.definition,{},patient),wanted);
});
test("words already there stay, and what the record does not hold stays empty",()=>{
 const d=templates[0].definition;
 assert.deepEqual(patientWords(d,{patientName:"Typed"},{...patient,dateOfBirth:null}),{recordNumber:"SPH-0000123"});
 assert.deepEqual(emptyPatientFields(d,wanted),[]);
});
test("only the patient section is filled, and only fields of the expected kind",()=>{
 const field=(key,type="text")=>({key,type,label:{en:"",fr:""}}),section=(key,fields)=>({key,title:{en:"",fr:""},fields});
 const d={schemaVersion:"1",sections:[section("contact",[field("patientName")]),section("patient",[field("birthDate"),field("other")])]};
 assert.deepEqual(patientWords(d,{},patient),{});
});
test("the panel asks for the document's own patient, and a late answer does not touch another document or a save",()=>{
 const s=readFileSync(new URL("../apps/web/components/forms-and-documents/DocumentContentPanel.tsx",import.meta.url),"utf8");
 assert.match(s,/if\(kept==="none"\)void fromRecord\(c,mine\)/);
 assert.match(s,/mine!==epoch\.current\|\|!who\.ok\|\|who\.data\.patientId!==about/);
 assert.match(s,/const mine=\+\+epoch\.current,body=/);
});
