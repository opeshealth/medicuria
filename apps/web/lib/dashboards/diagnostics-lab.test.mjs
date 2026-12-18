// Laboratory home (owner request 2026-12-09): the patients waiting for a sample come from the order reads already made for the status counts.
// Run: node --test apps/web/lib/dashboards/diagnostics-lab.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {labView} from "./diagnostics.mjs";

const ready=rows=>({phase:rows.length?"ready":"empty",rows});

test("patients to collect: accepted and recollection orders, most urgent first, then the longest waiting",()=>{
 const reads={
  "orders-ACCEPTED":ready([{orderId:"a",priority:"ROUTINE",requestedAt:"2026-12-09T08:00:00Z"},{orderId:"b",priority:"STAT",requestedAt:"2026-12-09T09:00:00Z"},{orderId:"c",priority:"ROUTINE",requestedAt:"2026-12-09T07:00:00Z"}]),
  "orders-RECOLLECT_REQUIRED":ready([{orderId:"d",priority:"URGENT",requestedAt:"2026-12-09T08:30:00Z"}]),
  "orders-COLLECTED":ready([{orderId:"e",priority:"STAT"}]),
 };
 assert.deepEqual(labView(reads).toCollect.map(r=>r.orderId),["b","d","c","a"]);
});

test("nothing is listed while the order reads are loading or failed",()=>{
 assert.deepEqual(labView({}).toCollect,[]);
 assert.deepEqual(labView({"orders-ACCEPTED":{phase:"unavailable"}}).toCollect,[]);
});

test("the home opens the patient on the collection step, carrying the patient and order in memory",()=>{
 const home=readFileSync(new URL("../../components/dashboards/diagnostics/DiagnosticsDashboard.tsx",import.meta.url),"utf8");
 assert.match(home,/<PatientTaskLink screen="M11-S03" patient=\{patient\} order=\{order\}/);
 // Owner's laboratory drawing (12 December): the "Pending" figure opens the orders list, and every queue row names the patient.
 assert.match(home,/title:w\("Pending \(time\)","En attente \(délai\)"\)[^\n]*to:g\.orders\}/,"the pending figure opens the laboratory orders");
 assert.match(home,/UUID_RE\.test\(id\)\?patientName\(id\)/,"queue rows name the patient");
});
