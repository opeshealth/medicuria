// Imaging on a new hospital: no examination list, no safety questions, no report template, no machine, and a service that is slow the first time.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const bench=read("apps/web/components/imaging/ImagingWorkbench.tsx"),pages=read("apps/web/components/imaging-drawn/ImagingDrawnPages.tsx");

test("a slow read is asked once more by itself; a refusal and a save are not",()=>{
 const c=read("apps/web/lib/imaging/client.ts");
 const slow=new Set(JSON.parse(c.match(/const SLOW=new Set\((\[[^\]]+\])\)/)[1]));
 for(const code of ["imaging_unavailable","service_token_unavailable"])assert.ok(slow.has(code),code);
 for(const code of ["module_not_authorized","cell_not_integrated","permission_denied","offline"])assert.ok(!slow.has(code),code);
 assert.match(c,/return method==="GET"\?readTwice\([^\n]*SLOW\.has\(r\.error\)\}\):ask<T>\(method,route,body\);/);
});
test("the request form is shown only to a job that may ask for an examination; the reviews stay",()=>{
 assert.match(bench,/\{mayRequest&&<form className/);
 assert.ok(bench.indexOf("{mayRequest&&<form")<bench.indexOf("<Panel title={t.reviewTitle}>"));
 assert.match(pages,/function NewOrder\(\)\{[\s\S]{0,300}mayRequest\?/);
 assert.match(bench,/\{mayCancel&&<FormSection legend=\{t\.cancel\}>/);
});
test("without an examination list the typed fields are open, and a type without questions is never sent as another type",()=>{
 assert.match(bench,/onNone=\{\(\)=>setTypeByHand\(true\)\}/);assert.match(bench,/open=\{typeByHand\|\|tried/);
 assert.doesNotMatch(bench,/previous\.modality/);assert.match(bench,/typeNotReady&&<p/);
});
test("a missing report template is said before the report is written",()=>{
 assert.match(bench,/templateMissing&&<div[^\n]*report_template_not_configured/);
});
test("empty lists say what to set up and who does it, and approvals offers its steps only to who may decide",()=>{
 for(const w of ["No machine is registered yet.","No room is open for bookings yet.","No item is recorded yet.","Nothing is prepared yet:"])assert.ok(pages.includes(w),w);
 assert.equal((pages.match(/mayDecide&&x\.status/g)??[]).length,2);
 assert.doesNotMatch(pages,/t\.refused\+failures/);
});
