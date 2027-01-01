// A nurse signs her own nursing note on the form where she wrote it. The note editor is a doctor's page: a link to it threw the nurse back to her
// home page ("That page is not part of your role") and the note stayed a draft for ever (launch test of 28 December 2026, NW1).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=readFileSync(new URL("../../components/clinical-documents/NurseDocumentCreate.tsx",import.meta.url),"utf8").replace(/\r\n/g,"\n");

test("the nurse form signs the note as the fourth step, as the doctor's form does",()=>{
 assert.match(src,/\["note\.sign",\{noteId:cmd\.noteId\}\]/);
});
test("the nurse form never sends the nurse to the note editor",()=>{
 assert.ok(!src.includes("M05-S02"));
 assert.ok(!/note editor|éditeur de notes/i.test(src.slice(src.indexOf("export const DOCUMENT_CREATE_TEXT"))));
});
test("Sign is the main button and Save draft stays beside it, in English and French",()=>{
 assert.match(src,/sign:"Sign"/);
 assert.match(src,/sign:"Signer"/);
 assert.match(src,/type="submit" className="button-primary"[^>]*>\{busy&&signing\?turning:<FileSignature/);
 assert.match(src,/onClick=\{\(\)=>void save\(false\)\}/);
});
test("a refused signature keeps the draft and says so",()=>{
 assert.match(src,/signRefused:"/);
 assert.match(src,/setSavedNote\(cmd\.noteId\)/);
});

const list=readFileSync(new URL("../../components/clinical-documents/ClinicalDocuments.tsx",import.meta.url),"utf8").replace(/\r\n/g,"\n");
const signer=()=>readFileSync(new URL("../../components/clinical-documents/SignOwnDraft.tsx",import.meta.url),"utf8").replace(/\r\n/g,"\n");
test("the opened draft of a nurse offers Sign, not the doctor's editor page",()=>{
 const row=list.split("\n").find(l=>l.includes('"M05-S02":"M05-S04"'));
 assert.ok(row,"the editor link of an opened draft");
 assert.match(row,/!nurse&&/);
 assert.match(list,/nurse&&d\.type==="note"&&d\.encounterId&&!ofMerged&&d\.status==="DRAFT"&&<SignOwnDraft/);
});
test("signing an opened draft is one command at the visit's revision, sent once per press",()=>{
 const s=signer();
 assert.match(s,/operation:"note\.sign"/);
 assert.match(s,/expectedRevision/);
 assert.match(s,/commandId/);
 // Busy is not disabled (the button would turn grey and lose its words): the press itself is marked, and a second press returns at once.
 assert.match(s,/if\(busy\|\|pressed\.current\)return;\n\s*pressed\.current=true;/);
});
