// The create form of the operations workbench stands in front (a dialog opened from the page head). When the page forgets its drafts
// (another person signs in, sign-out, another screen) the form must close too, or it would open by itself for the next person.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";

const source=readFileSync(new URL("../apps/web/components/OperationsWorkbench.tsx",import.meta.url),"utf8");

test("forgetting the drafts closes the create form in front",()=>{
 const body=source.slice(source.indexOf("function clearPrivateDrafts(){"),source.indexOf("function sameSession(){"));
 assert.ok(body.includes("setNewValues({})"),"the typed create fields are forgotten");
 assert.ok(body.includes("setCreating(false);"),"and the form that showed them is closed");
 for(const caller of ["function forgetPerson(){sessionBoundary.current=csrf();clearPrivateDrafts();","clearPrivateDrafts();clearCreateDraft();setItems([]);setState(\"signin\")","clearPrivateDrafts();sessionBoundary.current=csrf();setRecordQuery(\"\")"])
  assert.ok(source.includes(caller),"still called when "+caller.slice(0,40));
});

test("the create form is only in the page while its dialog is open, and closing it never discards the draft",()=>{
 assert.match(source,/<InFrontDialog open=\{canCreate&&creating\} onClose=\{\(\)=>setCreating\(false\)\}[^>]*dirty=\{false\}/);
});
