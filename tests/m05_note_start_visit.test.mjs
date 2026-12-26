// Source-level guard: the note screen offers to start a visit only when the patient's visit list was read and is empty. Not a browser test.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const note=read("apps/web/components/notes/NoteWorkbench.tsx");
const start=read("apps/web/components/notes/StartVisit.tsx");
const picker=read("apps/web/components/shared-pickers/pickers.tsx");

test("the button appears only when the list was read and is empty, and no visit is chosen",()=>{
 assert.match(note,/listed===true&&rows\.length===0/);
 assert.match(note,/noVisits&&!encounter&&<StartVisit/);
 assert.match(picker,/onLoaded\?\.\(accepted,valid\)/);
 assert.equal((picker.match(/onLoaded\?\.\(\[\],false\)/g)||[]).length,2);
});
test("starting a visit uses the provisioning route once per attempt and checks the receipt",()=>{
 assert.match(start,/\/provision/);
 assert.match(start,/retry\.current=\{patient:chosen,encounter:uuidV4\(\)\}/);
 assert.match(start,/receipt\.encounterId===encounter/);
 assert.match(start,/if\(pending\.current\)return/);
});
test("a visit opened by an attempt whose answer was lost is used, not called a conflict",()=>{
 assert.match(start,/r\.status===409&&typeof await readVisit\(chosen,encounter\)==="object"/);
 assert.doesNotMatch(start,/Choose it from the list above|Choisissez-la dans la liste/,"the list above is empty here");
});
test("a role that may not provision is told who to ask, in both languages",()=>{
 assert.match(start,/Ask reception or the ward/);
 assert.match(start,/Demandez à l’accueil ou au service/);
});
