/** Patient portal: a released document is shown as a page that can run nothing, a closed portal says so, and codes never reach the patient. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {humanize} from "../apps/web/lib/patient-portal/words.ts";
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");

test("the released page is shown in a frame with an empty sandbox",()=>{
 const page=read("components/patient-portal/PatientPortal.tsx");
 const frames=page.match(/<iframe[^>]*>/g)??[];
 assert.equal(frames.length,1);
 assert.match(frames[0],/sandbox=""/);assert.match(frames[0],/title=\{/);
 assert.doesNotMatch(page,/dangerouslySetInnerHTML/);
});
test("a document reference is a word for the patient",()=>{
 assert.equal(humanize("m31-document:0b5c1a52-1111-4111-8111-111111111111"),"Document");
 assert.equal(humanize("LAB_RESULT"),"Lab result");
});
test("a refusal of the hospital has its sentence in both languages",()=>{
 const words=read("lib/clinical/server-message.ts"),i18n=read("lib/patient-portal/patient-i18n.ts");
 for(const code of ["portal_closed","appointment_requests_off","booking_not_cancellable","booking_cancel_unavailable"])assert.match(words,new RegExp("\\n "+code+":p\\("));
 assert.equal((i18n.match(/\n  closed:"/g)??[]).length,2);
});
test("a message to staff can open its own tab",()=>{
 assert.match(read("components/patient-portal/ProxyAccessWorkbench.tsx"),/s==="messages"\|\|s==="bookings"\|\|s==="corrections"\|\|s==="accounts"/);
});
