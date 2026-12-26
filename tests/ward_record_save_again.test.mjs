/** Ward record and maternity: Save pressed again after a lost answer, a decision whose note fails, a tag check that is not complete. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=f=>readFileSync(new URL("../apps/web/components/wards-maternity/"+f,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const rec=src("InpatientRecord.tsx"),mat=src("MaternityDrawn.tsx"),child=src("ChildHealth.tsx");

test("vital signs of the ward record go in one command, kept until it is answered",()=>{
 const save=rec.slice(rec.indexOf('if(k==="vitals")'),rec.indexOf("// M10 new task"));
 assert.match(save,/t\.vitals=vitalSetDraft\(/);assert.match(save,/repeated&&result===409/);
 assert.doesNotMatch(save,/capture_numeric|attach_source|request_verification/,"no reading is sent on its own");
});
test("the record keeps the time of the first press for vital signs and fluids",()=>{
 assert.match(rec,/:tryOf\(v\)\.at;/);assert.match(rec,/commandId:cmd,direction:[^\n]*measuredAt:t\.at/);
});
test("discharge: the form stays open while the note after the decision has not been sent, and sending back passes the reason on",()=>{
 const settle=rec.slice(rec.indexOf("const settle="),rec.indexOf("// V822 plan lines first"));
 assert.doesNotMatch(settle,/done\(\)/,"closing the form here hid the warning that follows");
 const back=rec.slice(rec.indexOf('if(k==="dcback")'),rec.indexOf("// Request a transfer"));
 assert.match(back,/handover-notes/);assert.match(back,/toUserId:t\.to/);assert.match(back,/NOT told why/);
});
test("the result written for a task that was done is saved",()=>{
 assert.match(rec,/"\/perform",\{commandId:cmd,expectedVersion:t\.version,\.\.\.\(\(v\.n/);
});
test("a tag check that is not complete is never shown as done, and its button stays",()=>{
 assert.match(mat,/!b\.confirmedAt&&!\(b\.motherChecked&&b\.tagApplied\)&&<button/);assert.match(mat,/Mother not checked","Mère non vérifiée/);
 assert.match(mat,/case "tag":if\(v\.motherChecked!=="1"&&v\.tagApplied!=="1"\)return why\(/);
});
test("a labour that ended meanwhile is asked for again; the vaccines due are read again after a dose",()=>{
 assert.match(mat,/labourOpen=labourSelected\?\.state==="ACTIVE"\?labourSel:null/);assert.match(child,/\[lang,child,saved\]/);
});
