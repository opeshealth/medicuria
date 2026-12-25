// What the live walk of 25 December found in the records officer's pages and in the printed documents. Each test fails on the code as it was.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const root=new URL("../",import.meta.url),read=p=>readFileSync(new URL(p,root),"utf8");

test("a French template page takes its title from the print translation when the catalogue repeats the English one",()=>{
 const src=read("apps/web/app/documents/DocumentRenderer.tsx");
 assert.match(src,/ownFr!==template\.title\?ownFr:frenchText\(template\.title\)/);
 const fr=JSON.parse(read("apps/web/components/print-marks/print-fr.json"));
 const same=JSON.parse(read("registers/hospital-document-template-catalog-v1.json")).templates.filter(t=>t.titleFr?.trim()===t.title);
 assert.deepEqual(same.filter(t=>!fr[t.title]).map(t=>t.id),[],"templates without a French title");
});
test("a sample paper names no other hospital",()=>{
 assert.doesNotMatch(read("apps/web/app/documents/DocumentRenderer.tsx"),/saint-raphael|SRH-/i);
});
test("nobody types a code to refuse an allergy correction or decide a reading",()=>{
 const src=["components/records/connections-21.ts","components/observations/ObservationGovernance.tsx","lib/observations/resolution-reasons.ts"].map(p=>read("apps/web/"+p)).join("\n");
 assert.equal(/capitals, digits, underscore/.test(src),false,"a code is still typed");
 // The services accept only this shape of code.
 const lists=[...src.matchAll(/\{code:"([^"]+)",en:"([^"]+)",fr:"([^"]+)"\}/g)];
 assert.ok(lists.length>=15);
 for(const [,code] of lists)assert.match(code,/^[A-Z][A-Z0-9_]{2,63}$/);
});
test("the public print check gives the time on the reader's clock, not in UTC",()=>{
 const src=read("apps/web/app/verify/print/[cell]/[facility]/[code]/page.tsx");
 assert.match(src,/<PrintedTime at=\{a\.printedAt\}\/>/);
 assert.doesNotMatch(src,/printedAt\.slice/);
});
test("the clinical record history names the patient, never the start of an internal reference",()=>{
 const src=read("apps/web/lib/identity-and-access/admin-it/bindings/audit.ts"),part=src.slice(src.indexOf("export const PROVENANCE"));
 assert.match(part,/record:ctx\.patient\(r\.subject_ref\)/);
 assert.match(part,/patientRefs:r=>\[r\.subject_ref\]/);
 assert.doesNotMatch(part,/slice\(0,8\)/);
});
test("Report a duplicate, Propose a merge and New document save, instead of opening a form that cannot",()=>{
 const src=read("apps/web/components/records/connections-21.ts");
 const part=name=>{const i=src.indexOf("const "+name+":Conn={");assert.ok(i>0,name);return src.slice(i,i+400);};
 for(const name of ["duplicates","merges"])assert.match(part(name),/\.\.\.proposePair/,name);
 assert.match(part("workbench"),/createFields:documentFields/);
 // Both patients are chosen by name, and a record is never joined to itself.
 assert.match(src,/k:"keep",en:"Record kept",fr:"Dossier conservé",type:"patient"/);
 assert.match(src,/if\(source===target\)return \{ok:false,status:422,error:"same_patient"\}/);
 // The two pickers of one form say which record is which.
 assert.match(read("apps/web/components/support-clinics/register/FormDialog.tsx"),/label=\{label\+\(f\.req\?" \*":""\)\}/);
});
test("a page opened from a patient or from a button shows that patient and that form",()=>{
 // Request a correction opens on the patient whose file was open.
 const registry=read("apps/web/components/registry/RegistryWorkbench.tsx");
 assert.match(registry,/takePatientHandoff\(\);if\(id\)void pick\(id\)/);
 // New request, Record one, New export: the form is brought onto the screen (it stood more than a page below the button).
 assert.match(read("apps/web/components/identity-and-access/admin-it/OlderForms.tsx"),/querySelector<HTMLElement>\("form"\)/);
 // Data erasure requests opens on the erasure forms.
 assert.match(read("apps/web/components/privacy/PrivacyWorkbench.tsx"),/get\("view"\)==="erasure"\?"erasure":"cases"/);
 // The public check of a document follows the reader's language.
 assert.match(read("apps/web/components/billing-and-cashier/VerifyPanel.tsx"),/chosenLang \?\? shellLang/);
});
test("the records officer's correction is accepted, a case names its patient, an export says its one-day limit",()=>{
 const registry=read("apps/web/components/registry/RegistryWorkbench.tsx");
 assert.match(registry,/const corrected=\{\.\.\.body,correction:true\}/);
 assert.match(registry,/r\.status===403&&other/);
 assert.match(read("apps/web/lib/identity-and-access/admin-it/bindings/privacy.ts"),/from:ctx\.patient\(r\.subject_ref\)/);
 assert.match(read("apps/web/components/audit/AuditWorkbench.tsx"),/expiryAt<=Date\.now\(\)\+86_400_000/);
});
test("a disclosure reads the consents of its own patient, not the first hundred of the hospital",()=>{
 assert.match(read("apps/web/components/privacy/PrivacyWorkbench.tsx"),/query:\{limit:100,status:"ACTIVE",subjectRef:activeOf\}/);
});
