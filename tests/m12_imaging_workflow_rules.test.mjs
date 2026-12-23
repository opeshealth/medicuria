/** M12 drawn workflow rules (V870), drawn forms wired to real M12 routes: source-level checks of the web, Java and contract. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as im from "../apps/web/lib/imaging/proxy-policy.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const forms=read("apps/web/components/imaging-drawn/ImagingDrawnForms.tsx"),extras=read("apps/web/components/imaging-drawn/DrawnExtras.tsx"),
 pages=read("apps/web/components/imaging-drawn/ImagingDrawnPages.tsx"),jdbc=read("services/clinical-core/src/main/java/org/medicuria/imaging/ImagingJdbc.java"),
 http=read("services/clinical-core/src/main/java/org/medicuria/imaging/ImagingHttpHandler.java"),v870=read("services/clinical-core/db/migration/V870__m12_imaging_workflow_rules.sql"),
 contract=JSON.parse(read("contracts/openapi/medicuria-m12-imaging-v1.json")),register=JSON.parse(read("registers/facility-settings.d/imaging-workflow.json"));
const RULES=["riskyScreeningSecondPerson","onlyOrderingDoctorAcknowledges","paymentBeforeScan","sonographerPreliminaryReports"];

test("the four rules are facility settings with the same defaults in register, SQL and Java",()=>{
 const def=Object.fromEntries(register.map(r=>[r.key.replace("m12.workflow.",""),r.default]));
 assert.deepEqual(RULES.map(k=>def[k]),[false,false,false,true]);
 assert.match(read("services/clinical-core/db/migration/V1232__m12_screening_review_rule_stamped.sql"),/risky_screening_second_person SET DEFAULT false/); // V870 said true
 assert.match(v870,/only_ordering_doctor_acknowledges boolean NOT NULL DEFAULT false/);
 assert.match(v870,/payment_before_scan boolean NOT NULL DEFAULT false/);
 assert.match(v870,/sonographer_preliminary_reports boolean NOT NULL DEFAULT true/);
 assert.match(jdbc,/WorkflowRules DEFAULT=new WorkflowRules\(false,false,false,true,true,false\)/); // the fifth: a scan waits for the arrival (V1170)
 for(const r of register)assert.equal(r.writeApi,"POST /api/v1/imaging/settings");
});

test("contract first: POST /settings documents the four optional booleans and the handler allows exactly them",()=>{
 const props=contract.paths["/api/v1/imaging/settings"].post.requestBody.content["application/json"].schema.properties;
 for(const k of RULES){assert.equal(props[k].type,"boolean",k);assert.ok(http.includes('"'+k+'"'),k);}
 assert.ok(im.policy("POST","settings")&&im.policy("POST","config"));
});

test("only-the-ordering-doctor is enforced in Java and again by the database trigger",()=>{
 assert.match(jdbc,/onlyOrderingDoctorAcknowledges\(\)&&!a\.actorId\(\)\.equals\(uid\(al\.get\("recipientId"\)\)\)\)throw new ImagingRefusal\("not_recipient"\)/);
 assert.match(v870,/CREATE TRIGGER imaging_critical_ack_rule_guard BEFORE UPDATE ON imaging_critical_alerts/);
});

test("settings form saves the rules only when the service returned them (an older service is never reset)",()=>{
 // A service without the fifth rule (before V1170) still saves its four; only a rule the service itself returned is ever sent.
 assert.match(forms,/const shown=WORKFLOW_RULE_KEYS\.filter\(k=>typeof initial\[k\]==="boolean"\),hasRules=shown\.length>=4;/);
 assert.match(forms,/\.\.\.\(hasRules\?Object\.fromEntries\(shown\.map\(k=>\[k,rules\[k\]\]\)\):\{\}\)/);
 assert.match(extras,/<SettingsExtras|export function SettingsExtras\(\{lang,values\}/);
 assert.match(pages,/<SettingsExtras lang=\{lang\} values=\{settings\}\/>/);
});

test("drawn forms carry the drawn titles and post to real routes",()=>{
 assert.ok(pages.includes('"Find a patient or order"')&&pages.includes('"Name, patient number or order number"'));
 assert.ok(extras.includes('"Image system connection"')&&/post\("config",\{kind:"PACS_CONNECTION",key:"default",content\}\)/.test(extras));
 assert.ok(!/Africa\/Douala/.test(extras),"time zone comes from the facility profile");
 assert.ok(pages.includes('"Draft a configuration version"'));
 assert.ok(read("apps/web/components/imaging-drawn/imaging-drawn-text.ts").includes('recordMovement:"Record use, wastage or count"'));
 assert.match(pages,/t\.qcCheck\+\(lang==="fr"\?" : ":": "\)\+picked\.title/);
});

test("V871: the other three rules are enforced in their steps (Java) and two of them again in the database",()=>{
 const v871=read("services/clinical-core/db/migration/V871__m12_workflow_rules_enforced.sql");
 assert.match(jdbc,/a\.actorId\(\)\.equals\(r\.requesterId\(\)\)&&settingsCurrent\(c\)\.rules\(\)\.riskyScreeningSecondPerson\(\)/);
 assert.match(v871,/NEW\.reviewer_id = r\.requester_id AND imaging_risky_screening_second_person/);
 assert.match(jdbc,/paymentBeforeScan\(\)\)\{[\s\S]{0,200}"STAT"[\s\S]{0,80}payment_required/);
 assert.match(v871,/NEW\.priority <> 'STAT' AND NEW\.payment_receipt_ref IS NULL/);
 assert.match(jdbc,/"US"\.equals\(r\.modality\(\)\)&&!a\.capabilities\(\)\.contains\("imaging:verify"\)&&!settingsCurrent\(c\)\.rules\(\)\.sonographerPreliminaryReports\(\)/);
 assert.match(http,/Set\.of\("paymentReceiptRef"\)/);
 assert.equal(contract.paths["/api/v1/imaging/requests/{requestId}/check-in"].post.requestBody.content["application/json"].schema.properties.paymentReceiptRef.type,"string");
 assert.match(forms,/paymentReceiptRef:rc/);
 assert.ok(read("apps/web/lib/imaging/messages.ts").includes("payment_required:"));
});

test("patient cards, payment value chart and QC words come from rows the service returned",()=>{
 assert.match(pages,/useImaging\(\["requests","dose"\]\)/);
 assert.match(pages,/patient=\{n&&shown\.length===1/);
 assert.ok(pages.includes('id="pay-value"')&&pages.includes('id="rep-qc"'));
 assert.ok(forms.includes('"Passed"')&&forms.includes('"Résultat"'));
});
