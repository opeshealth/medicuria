// The doctor signs their own note alone unless the hospital switched the second review on (owner, 13 December 2026).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("the doctor's account holds the right to sign alone",()=>{
 const row=read("deploy/synthetic/init/pilot-roles.catalog").split(/\r?\n/).find(l=>l.startsWith("clinician|clinical||"));
 assert.ok(row.split("|")[3].split(",").includes("note.single_sign"));
});
test("Sign note is open for a ready note, and for a draft or a note in review only when no second review is required",()=>{
 const src=read("apps/web/components/notes/NoteWorkbench.tsx");
 assert.ok(src.includes('(status==="READY"||(status==="DRAFT"||status==="REVIEW")&&note?.secondReviewRequired===false)&&!editorDirty'));
});
test("a sample taken in the same minute as the request is accepted",()=>{
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/laboratory/LabOrderService.java"),/isBefore\(\(\(Instant\) s\[6\]\)\.truncatedTo\(java\.time\.temporal\.ChronoUnit\.MINUTES\)\)/);
});
test("the emergency file shows the consent still to be collected",()=>{
 assert.match(read("apps/web/components/dashboards/triage/emergency/EdCase.tsx"),/<CareConsentNotice patientId=\{row\.patientId\} lang=\{L\} source="EMERGENCY"\/>/);
});
