// A new hospital: hardly a ward, a patient or a connected source, and services whose first answer is slow. The doctor's inpatient, result and report
// pages then say what is missing and who puts it right; a service without an answer is never called a missing right.
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import {readTwice} from "../apps/web/lib/read-again.mjs";

const root=path.join(path.dirname(fileURLToPath(import.meta.url)),".."),web=f=>readFileSync(path.join(root,"apps/web/components",f),"utf8");
const D="dashboards/doctor/";

test("a service that gives no answer is not shown as a right the doctor lacks",()=>{
 const inbox=web(D+"ResultsInbox.tsx"),kit=web(D+"drawn/Kit.tsx");
 assert.doesNotMatch(inbox,/p==="denied"\|\|p==="off"|==="denied"\|\|(?:rd\.phase|shownPhase\(imgReq\))==="off"/);
 assert.doesNotMatch(inbox,/"loading":"error"/);
 assert.match(inbox,/failedSrc\.length===0&&<p className=\{drawnMore\.none\}>\{t\.none\}/);
 const unread=kit.slice(kit.indexOf("export function Unread"));
 assert.ok(unread.indexOf('phase==="off"?')>0&&unread.indexOf('phase==="off"?')<unread.indexOf("Not open to your role"));
 assert.match(unread,/prévenez l’administrateur/);
});
test("a hospital without wards, and a doctor without inpatients, are told what comes next in both languages",()=>{
 const page=web(D+"drawn/DoctorInpatients.tsx");
 for(const k of ["noWards","noneMine","noneLeaving"])assert.equal(page.split(k+':"').length,3,k);
 assert.equal(page.split("{wardNote}").length,3,"in the admission and in the transfer");
});
test("the admission form says why a visit cannot be admitted, in words and not in codes",()=>{
 const form=web(D+"drawn/DoctorAdtForms.tsx");
 assert.match(form,/\{stopped&&<p role="note">\{stopped\}<\/p>\}/);
 assert.doesNotMatch(form,/\{summary\.stage\}|t\.stage\+" "\+e\.summary\.stage/);
 for(const k of ["readFail","notStarted","leaving","ended","placeUnread"])assert.equal(form.split(k+':"').length,3,k);
});
test("a read without an answer is asked once more, a refusal is not, and no save is repeated",async()=>{
 let n=0;assert.equal((await readTwice(async()=>({status:n++?200:503}),{wait:0})).status,200);
 n=0;assert.equal((await readTwice(async()=>{n++;return {status:403};},{wait:0})).status,403);assert.equal(n,1);
 for(const f of [D+"drawn/encounter-commands.ts",D+"drawn/DoctorInpatients.tsx",D+"drawn/DoctorAdtForms.tsx",D+"drawn/read-all.ts",D+"drawn/report-data.ts","hr/people/DepartmentResults.tsx"]){
  const s=web(f);assert.match(s,/readTwice\(/,f);
  assert.doesNotMatch(s,/readTwice\([^\n]*(?:"POST"|adtCommand|postEncounterCommand|sendSave)/,f);
 }
});
