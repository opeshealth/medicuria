/**
 * The mortuary screens: register fields, two-person checks and a sample record in both languages; no route to issue or sign from the
 * browser.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const ui=read("apps/web/components/MortuaryWorkbench.tsx");
const proxy=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
const css=read("apps/web/app/workforce/mortuary/mortuary.module.css");
const catalog=JSON.parse(read("registers/hospital-document-template-catalog-v1.json"));

test("proxy slot M27 exposes only the two read-only Issue 338 routes and no issue or signing route", () => {
 const begin=proxy.indexOf("// ===== proxy slot M27 begin =====");
 const end=proxy.indexOf("// ===== proxy slot M27 end =====");
 assert.ok(begin>0&&end>begin,"slot markers present once and ordered");
 assert.equal(proxy.split("// ===== proxy slot M27 begin =====").length-1,1);
 const slot=proxy.slice(begin,end);
 assert.match(slot,/release-record/);
 assert.match(slot,/reports\\\/summary/);
 assert.ok(slot.includes("extraGet.push(m27ReleaseRecord,m27Summary)"));
 assert.ok(!slot.includes("extraPost"),"no write route in the slot");
 assert.ok(!/issue|sign|print-confirm/i.test(slot.replace(/no issue, print-confirm or signing route is proxied/,"")),"no issuing path");
});

test("P17 remains SAMPLE_ONLY in the template catalogue, which is what the record model mirrors", () => {
 const p17=catalog.templates.find(t=>t.id==="P17");
 assert.equal(p17.module,"M27");
 assert.equal(p17.release.mode,"SAMPLE_ONLY");
 // Since 1f9568815 every catalogue template uses the shared release vocabulary of document-runtime.mjs (DOCUMENT_RELEASE); the meaning is unchanged: not signed, not legally approved, no retention policy.
 assert.equal(p17.release.clinical,"DENIED");
 assert.equal(p17.release.signatures,"NOT_LEGALLY_VALID");
 assert.equal(p17.release.legal,"NOT_AUTHORIZED");
 assert.equal(p17.release.retention,"POLICY_PENDING");
 assert.equal(p17.release.dataSource,"NO_LIVE_DATA");
 const model=read("services/operations-core/src/main/java/org/medicuria/operations/mortuary/MortuaryStore.java");
 for(const b of ["TEMPLATE_SAMPLE_ONLY","LEGAL_REVIEW_PENDING","SIGNATURES_UNVERIFIED","RETENTION_POLICY_REQUIRED"])assert.ok(model.includes(b),b);
 assert.ok(model.includes('"P17","SAMPLE_ONLY","SAMPLE_ONLY",false'),"never issuable");
});

test("Workbench shows the S01 register fields, the S04 dual-check list and the S05 SAMPLE_ONLY record, EN and FR", () => {
 // S01: decedent ID, received time, storage, identification and release status
 for(const needle of ["Decedent","Received","Identification: pending","Not released","Synthèse du registre","cases/reports/summary"])assert.ok(ui.includes(needle),needle);
 // S04: dual checks
 for(const needle of ["Release dual-check status","Reviewer and authorizer are different people","No active legal hold","Aucune opposition légale active"])assert.ok(ui.includes(needle),needle);
 // S05: SAMPLE_ONLY record, print preview only, blockers shown
 for(const needle of ["release-record","SAMPLE ONLY - not an issued or signed document","EXEMPLE UNIQUEMENT","Print sample preview","r.blockers","printDocument(custodyDoc(record)"])assert.ok(ui.includes(needle),needle);
 assert.ok(!/issue (the )?(certificate|record)|Émettre/.test(ui),"no issuing control");
});

test("every M01 identity gate refusal has an English and a French message and the screen uses the language when reporting", () => {
 for(const code of ["patient_identity_not_verified","patient_identity_merged","patient_identity_absent","patient_identity_unavailable","patient_identity_stale","patient_identity_gate_not_configured"]){
  const at=ui.indexOf(code+":{en:");
  assert.ok(at>0,code);
  const chunk=ui.slice(at,at+400);
  assert.match(chunk,/fr:"/,code+" has French text");
 }
 assert.ok(ui.includes("message(err,language)"));
 assert.doesNotMatch(ui,/localStorage|sessionStorage|Bearer /);
});

test("styles for the sample record keep the no-glow, focus and print rules", () => {
 assert.match(css,/\.record\{/);
 assert.match(css,/\.watermark\{/);
 assert.doesNotMatch(css,/box-shadow|text-shadow|filter:\s*drop-shadow/);
 assert.doesNotMatch(css,/@media print/,"the paper is laid out by the one print engine");
});
