/** Saving a new document of a visit (nurse and doctor): what is sent again after a refusal, a lost answer or changed words. No browser, no service. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {afterStep,draftFor} from "../apps/web/components/clinical-documents/draft-steps.ts";
import {noteTitle} from "../apps/web/lib/clinical-documents/note-title.ts";
const read=p=>readFileSync(new URL("../apps/web/components/"+p,import.meta.url),"utf8");
let n=0;const id=()=>"id"+(++n);
test("a lost answer or an ended session sends the very same command again",()=>{
 for(const status of [200,401,500,503]){
  const d=draftFor(null,"visit","text",id);d.revision=4;const before=structuredClone(d);
  afterStep(d,status,id);assert.deepEqual(d,before,String(status));
  assert.equal(draftFor(d,"visit","text",id),d);
 }
});
test("a visit that changed meanwhile is read again, so the next press can be accepted",()=>{
 const d=draftFor(null,"visit","text",id);d.revision=4;d.next=1;const ids=[...d.ids];
 afterStep(d,409,id);
 assert.equal(d.revision,null);assert.equal(d.next,1);assert.equal(d.ids[0],ids[0]);assert.notEqual(d.ids[1],ids[1]);assert.notEqual(d.ids[2],ids[2]);
});
test("changed words go into the same draft; another visit is another document",()=>{
 const d=draftFor(null,"visit","text",id);d.revision=6;d.next=2;
 const again=draftFor(d,"visit","other text",id);
 assert.equal(again.noteId,d.noteId);assert.equal(again.next,1);assert.equal(again.revision,null);assert.equal(again.ids[0],d.ids[0]);assert.notEqual(again.ids[1],d.ids[1]);
 assert.notEqual(draftFor(d,"other visit","text",id).noteId,d.noteId);
 const lost=draftFor(null,"visit","text",id);lost.revision=6;
 const same=draftFor(lost,"visit","other text",id);
 assert.equal(same.ids[0],lost.ids[0]);assert.equal(same.revision,6,"a creation that may have been stored is repeated exactly");
});
test("both forms use these steps, and another kind or patient starts an empty form",()=>{
 for(const f of ["clinical-documents/ClinicalDocuments.tsx","clinical-documents/NurseDocumentCreate.tsx"]){
  const s=read(f);assert.match(s,/afterStep\(cmd,(?:r\.)?status,uuidV4\)/);assert.ok(!s.includes("toast.includes("),f);
 }
 const page=read("clinical-documents/ClinicalDocuments.tsx");
 assert.match(page,/<NurseDocumentCreate key=\{createKind\+patient\}/);assert.match(page,/<DoctorDocumentCreate key=\{doctorKind\+patient\}/);
});
test("a certificate is signed with its own command, and a signature that was refused is sent again without writing the text twice",()=>{
 const d=draftFor(null,"visit","text",id);assert.equal(d.ids.length,4,"one command for each step, the signature included");
 d.revision=7;d.next=3;assert.equal(draftFor(d,"visit","text",id).next,3);
 const page=read("clinical-documents/ClinicalDocuments.tsx");
 assert.match(page,/\.\.\.\(sign\?\[\["note\.sign",\{noteId:cmd\.noteId\}\]/);assert.match(page,/void save\(true\)/);assert.match(page,/void save\(false\)/);
});
test("a consultation note without a title is never shown as an untitled draft",()=>{
 assert.equal(noteTitle("Untitled draft","en"),"Consultation note");assert.equal(noteTitle("","fr"),"Note de consultation");assert.equal(noteTitle(" Medical report ","en"),"Medical report");
});
