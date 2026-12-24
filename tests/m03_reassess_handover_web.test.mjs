/**
 * Second look at a waiting patient and triage handover: before and after are compared in hospital time, and a refusal needs a reason.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const trr=read("apps/web/app/workforce/clinical/TriageReassessmentReview.tsx");
const tcp=read("apps/web/components/triage/TriageCommandPanel.tsx");

test("M03-S04 no longer claims commands are locked while the panel performs them",()=>{
 assert.ok(!/locked|verrouill|LockKeyhole/i.test(trr));
 assert.ok(trr.includes("triageWord(e.operation,locale)"),"operations shown as EN/FR words");
 assert.ok(!trr.includes("{facilityId}"),"facility UUID not displayed");
});
test("M03-S04 shows before/after comparison and due/overdue in hospital time",()=>{
 for(const m of ["compareCaption","Avant et après cette réévaluation","showTime(info.reassessmentDueAt)","overdueNow","setBefore(snapshot)"])assert.ok(tcp.includes(m),m);
});
test("M03-S05 handover stepper with unaccepted highlight and staff short ref",()=>{
 for(const m of ["cx.stepper",'aria-current={current?"step":undefined}',"t.x.unaccepted","receiverName","HANDOVER_ACCEPT","RECEIVER_ACKNOWLEDGEMENT","HANDOVER_FINALIZED","deriveProgress"])assert.ok(tcp.includes(m),m);
});
test("actions hidden after a role refusal and focus returns to status",()=>{
 assert.ok(tcp.includes("setDenied(")&&tcp.includes('denied.has("receive")')&&tcp.includes("statusRef.current?.focus()"));
 assert.ok(!/tenantId|facilityId|actorId|localStorage|sessionStorage/.test(tcp));
});
test("S05 decline handover and patient not present send rationale, secondary style, gated",()=>{
 assert.ok(tcp.includes('{action:"HANDOVER_REJECT",extra:{rationale:f.declineReason}}')&&tcp.includes("!need(f.declineReason)"));
 assert.ok(tcp.includes('{action:"QUEUE_PATIENT_UNAVAILABLE",extra:{rationale:f.absentReason}}')&&tcp.includes("!need(f.absentReason)"));
 assert.ok(tcp.includes('stage==="CALLED"&&<div')&&tcp.includes("Refuser la transmission")&&tcp.includes("Patient absent"));
 assert.ok(!tcp.includes("gapLeft"));
 const bff=readFileSync("apps/web/lib/triage-connected.mjs","utf8");
 assert.match(bff,/HANDOVER_REJECT:\{[^}]*"M03-S05"[^}]*rationale:true/);
 assert.match(bff,/QUEUE_PATIENT_UNAVAILABLE:\{[^}]*"M03-S05"[^}]*rationale:true/);
});
