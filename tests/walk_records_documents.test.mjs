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
test("the usual templates: a list in both languages the designer accepts, one press to prepare, one to publish by another person",()=>{
 const list=JSON.parse(read("services/operations-core/src/main/resources/usual-document-templates.json"));
 assert.ok(list.length>=6);assert.equal(new Set(list.map(x=>x.code)).size,list.length);
 for(const x of list){
  assert.match(x.code,/^[a-z][a-z-]+$/);for(const l of ["en","fr"]){assert.ok(x.title[l]);assert.ok(x.about[l]);}
  const fields=x.definition.sections.flatMap(s=>{assert.ok(s.title.en&&s.title.fr);return s.fields;});
  assert.equal(new Set(fields.map(f=>f.key)).size,fields.length,x.code+": a field key twice");
  for(const f of fields){assert.ok(f.label.en&&f.label.fr&&f.label.en.length<=200);assert.match(f.key,/^[a-z][a-zA-Z0-9_]{0,63}$/);assert.equal(f.type==="select",Array.isArray(f.options));}
  assert.ok(fields.some(f=>f.key==="patientName"&&f.required),x.code+" names its patient");
 }
 const api=read("services/operations-core/src/main/java/org/medicuria/operations/M31TemplateApi.java"),contract=JSON.parse(read("contracts/openapi/medicuria-operations-m31-usual-templates-v1.json"));
 for(const path of Object.keys(contract.paths))assert.ok(api.includes('"'+path.replace("/api/v1/operations/M31","")+'"'),path);
 const proxy=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
 assert.ok(proxy.includes("usual-templates$/")&&proxy.includes("(?:prepare|publish)$/"));
 assert.match(read("apps/web/components/analytics/director/decisions.ts"),/case "M31:DOCUMENT_TEMPLATES":return approve\?proxyPost\("\/api\/operations\/proxy\/M31\/usual-templates\/publish"/);
});
test("a blank paper has the hospital's name when it is drawn, and a missed read is tried again",()=>{
 assert.match(read("apps/web/app/ui/printables/layout.tsx"),/readPublicIdentity/);
 for(const page of ["page.tsx","[templateId]/page.tsx"])assert.doesNotMatch(read("apps/web/app/ui/printables/"+page),/force-static/);
 assert.match(read("apps/web/lib/facility-profile.ts"),/setTimeout\(load,AGAIN_MS\[missed\+\+\]\)/);
});
test("an erasure request offers the record classes that have an active keeping rule, and says what to do when there is none",()=>{
 const panel=read("apps/web/components/privacy/GovernancePanels.tsx"),words=read("apps/web/lib/privacy/strings.ts");
 const form=panel.slice(panel.indexOf("export function ErasureRequests"));
 assert.match(form,/"retention-policies",\{query:\{limit:100,status:"ACTIVE"\}\}/);
 assert.match(form,/classes\.map\(c=><option/);
 assert.equal(words.match(/erasureNoPolicy:/g).length,2);
});
test("privacy words read French in French, and a done erasure is not called \"Seen\"",async()=>{
 const {codeLabel}=await import("../apps/web/lib/dashboards/doctor.mjs");
 for(const [code,fr] of [["DENIED","Refusé"],["CARE","Soins"],["CARE_TEAM","Équipe de soins"],["CLINICAL_RECORD","Dossier clinique"]])assert.equal(codeLabel(code,"fr"),fr);
 assert.doesNotMatch(read("apps/web/components/privacy/GovernancePanels.tsx"),/codeLabel\(r\.status/);
});
test("the public document check names the document and its time in the language and time zone of the reader",()=>{
 const src=read("apps/web/components/billing-and-cashier/VerifyPanel.tsx");
 assert.match(src,/translate\(lang, "opt\."/);
 assert.doesNotMatch(src,/slice\(0, 19\)/);
});
test("a check of a document that gave no answer says why in words, never as a code",()=>{
 const src=read("apps/web/components/billing-and-cashier/VerifyPanel.tsx");
 assert.match(src,/noAnswer\(err, lang\)/);
 for(const code of ["sign_in_required","invalid_document_number","invalid_signature"])assert.ok(src.includes(code+": ["),code);
 assert.match(read("apps/web/app/api/operations/billing-and-cashier/verify/route.ts"),/upstream\.status===401\)return NextResponse\.json\(\{error:"sign_in_required"\}/);
});
test("the page says who closes a privacy case before a reason is written, and offers no button that would be refused",()=>{
 const page=read("apps/web/components/privacy/PrivacyWorkbench.tsx"),words=read("apps/web/lib/privacy/strings.ts");
 assert.match(page,/ownCase=!!me&&\(selected\?\.subject_ref===me\|\|selected\?\.opened_by===me&&!\(oneCloses&&selected\.category!=="COMPLAINT"&&selected\.category!=="INCIDENT"\)\)/);
 assert.match(page,/setOneCloses\]=useState\(false\)/);assert.match(page,/"case_closing_needs_second_person"\)\?\.value===0/);
 assert.match(page,/\{ownCase\?<p[^\n]*caseOwn\}<\/p>:<div className="form-stack">/);
 assert.match(page,/title=\{t\.open\} description=\{oneCloses\?gov\[lang\]\.caseCloserOne:gov\[lang\]\.caseCloser\}/);
 for(const key of ["caseOwn","caseCloser","caseCloserOne"])assert.equal(words.match(new RegExp(key+":\"","g")).length,2,key+" in both languages");
});
test("a privacy case is closed by another person: as shipped, in the service and in the database; complaints, incidents and one's own case always",()=>{
 // Since 27 December 2026 the second person for a patient's request is a setting (owner's order, V013).
 const java="services/privacy-core/src/main/java/org/medicuria/privacy/",store=read(java+"PrivacyStore.java"),rules=read(java+"PersonRules.java"),sql=read("services/privacy-core/db/migration/V013__m32_second_person_checks_are_settings.sql");
 // It ships with two people: in the register, in the service and in the database.
 assert.equal(JSON.parse(read("registers/facility-settings.d/privacy-second-person.json")).find(s=>s.key==="case_closing_needs_second_person").default,1);
 assert.match(rules,/r\.isEmpty\(\)\?new InForce\(1,0\)/);assert.match(sql,/c\.state='IN_FORCE' ORDER BY c\.version DESC LIMIT 1\),false\)/);
 // While it is on, one's own decision is refused; a complaint, an incident and a case about oneself never follow the setting.
 assert.match(store,/alone=actor\.id\(\)\.equals\(c\.get\("opened_by"\)\);\s*if\(actor\.id\(\)\.equals\(c\.get\("subject_ref"\)\)\|\|alone&&\(Set\.of\("COMPLAINT","INCIDENT"\)\.contains\(c\.get\("category"\)\)\|\|!oneMay\(actor,PersonRules\.CASES\)\)\)\s*throw new Problem\("independent_checker_required"\);/);
 assert.match(sql,/CHECK\(closed_by IS NULL OR closed_by<>opened_by OR \(single_person_allowed AND category NOT IN \('COMPLAINT','INCIDENT'\)\)\)/);
 assert.match(sql,/CHECK\(closed_by IS NULL OR closed_by<>subject_ref\)/);
 assert.match(sql,/person_rule_stamp\('case_closing_needs_second_person','closed_by','single_person_allowed'\)/,"the rule comes from the setting, never from the sender");
 // Switching it off takes a reason and another person.
 assert.match(rules,/String reason=text\(c\.reason\(\)\);/);assert.match(rules,/if\(value==0&&now\.value\(\)==1\)\{[\s\S]*?return new PrivacyStore\.Reply\(202,view\(a\)\);/);
 assert.match(rules,/if\(a\.id\(\)\.equals\(p\.get\("asked_by"\)\)\)throw new Problem\("independent_checker_required"\);/);
 assert.match(sql,/reason varchar\(300\) NOT NULL CHECK\(char_length\(btrim\(reason\)\) BETWEEN 5 AND 300\)/);
 assert.match(sql,/m32_rule_off_by_two CHECK\(decided_by IS NULL OR decided_by<>asked_by OR \(value=1 AND state='IN_FORCE'\)\)/);
});
