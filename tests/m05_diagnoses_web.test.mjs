/**
 * Recording diagnoses: only the documented routes, only clinicians, corrections are added and nothing is overwritten.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as dx from "../apps/web/lib/diagnoses/proxy-policy.ts";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const ID="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

test("the diagnosis BFF allows exactly the documented routes and nothing else", () => {
 assert.ok(dx.policy("GET","lineage/"+ID));
 for (const r of ["record","correct","error"]) assert.ok(dx.policy("POST",r+"/"+ID), r);
 for (const r of ["record/"+ID,"correct/"+ID,"error/"+ID,"lineage","lineage/x"]) assert.ok(!dx.policy("GET",r), "GET "+r);
 for (const r of ["lineage/"+ID,"delete/"+ID,"record","correct/not-a-uuid","source/"+ID]) assert.ok(!dx.policy("POST",r), "POST "+r);
 assert.equal(dx.upstreamRoute("lineage/"+ID),"/api/v1/clinical/encounters/"+ID+"/diagnoses");
 assert.equal(dx.upstreamRoute("record/"+ID),"/api/v1/clinical/encounters/"+ID+"/diagnoses");
 assert.equal(dx.upstreamRoute("correct/"+ID),"/api/v1/clinical/diagnoses/"+ID+"/correction");
 assert.equal(dx.upstreamRoute("error/"+ID),"/api/v1/clinical/diagnoses/"+ID+"/error");
 assert.equal(dx.upstreamRoute("nope/"+ID),null);
 assert.ok(dx.validSegments(["lineage",ID])&&!dx.validSegments(["lineage"])&&!dx.validSegments(["..",ID])&&!dx.validSegments(["a","b","c"]));
 assert.equal(dx.scopedQuery("GET",new URLSearchParams("x=1")),null);
 assert.equal(dx.scopedQuery("POST",new URLSearchParams()).size,0);
});

test("the diagnosis proxy is authenticated, CSRF protected, origin pinned and bounded", () => {
 const proxy=read(root+"app/api/diagnoses/proxy/[...segments]/route.ts");
 for (const required of ["opsConfig","opsCheckCsrf","opsCheckOrigin","Idempotency-Key","Cache-Control",'redirect:"error"',"MEDICURIA_CLINICAL_API_ORIGIN","8192",'parsed.protocol!=="https:"',"lib/diagnoses/proxy-policy"]) assert.ok(proxy.includes(required), required);
 assert.ok(!proxy.includes("localStorage")&&!proxy.includes("PASSWORD"));
});

test("M05-S03 renders the live bilingual diagnosis workstation with clinician-only, append-only semantics", () => {
 const page=read(root+"app/workforce/clinical/[screenId]/page.tsx");
 const ui=read(root+"components/diagnoses/DiagnosisWorkbench.tsx");
 const canon=JSON.parse(read("registers/canonical-screens.json")).screen_register;
 assert.ok(canon.some(s=>s.id==="M05-S03"&&s.name==="Diagnosis and problem list"));
 assert.ok(page.includes('screenId==="M05-S03"')&&page.includes("<DiagnosisWorkbench/>"));
 for (const marker of ["Français",'aria-live="polite"','role="status"','role="alert"',"htmlFor=","aria-pressed","lang={lang}","never suggests, infers or codes"]) assert.ok(ui.includes(marker), marker);
 for (const call of ['"lineage/"','"record/"','"correct/"','"error/"']) assert.ok(ui.includes(call), call);
 // no source/provenance/scope field can be sent: provenance is fixed to the clinician by the server
 const bodies=ui.slice(ui.indexOf("const entry="),ui.indexOf("const active="));
 assert.ok(!/source\s*:|recordedBy|tenantId|facilityId|actorId|status\s*:|supersedes\s*:/.test(bodies), "no forged provenance or scope fields are sent");
 assert.ok(ui.includes("retry.current?.fingerprint!==fingerprint")&&ui.includes("commandId:key")&&ui.includes("\"Idempotency-Key\":command.key")&&bodies.includes("patientId:f.patient.toLowerCase()"));
 assert.ok(ui.includes("uuidV4()")&&!ui.includes("localStorage"));
 // a differential is only offered for SUSPECTED entries and only against active diagnoses
 assert.ok(ui.includes('disabled={f.certainty!=="SUSPECTED"}')&&ui.includes("active.map"));
 // closed rows cannot be selected for correction
 assert.ok(ui.includes('disabled={busy||r.status!=="ACTIVE"}'));
});

test("the BFF maps the practitioner registry and nothing else, and the registry and signing panels are bilingual", async () => {
 const U="11111111-1111-4111-8111-111111111111",base="/api/v1/clinical";
 for (const [method,route,path] of [["GET","practitioners/all","/practitioners"],["GET","practitioner/"+U,"/practitioners/"+U],["POST","register/new","/practitioners"],["POST","credential/"+U,"/practitioners/"+U+"/credentials"],
  ["POST","verify/"+U,"/practitioner-credentials/"+U+"/verification"],["POST","credential-revoke/"+U,"/practitioner-credentials/"+U+"/revocation"],["POST","privilege/new","/authority-grants"],
  ["POST","privilege-revoke/"+U,"/authority-grants/"+U+"/revocation"],["POST","attestation/self","/signing-attestation"]]) {
  assert.equal(dx.upstreamRoute(route),base+path);assert.equal(dx.policy(method,route),true,route);assert.equal(dx.policy(method==="GET"?"POST":"GET",route),false,route);
 }
 for (const method of ["GET","POST"]) assert.equal(dx.policy(method,"settings/work-by-job"),true);
 assert.equal(dx.upstreamRoute("settings/work-by-job"),base+"/authority-settings");
 for (const route of ["practitioners/"+U,"settings/other","attestation/"+U,"constructor/all","register/"+U]) assert.equal(dx.upstreamRoute(route),null,route);
 const {STRINGS,KEY_REASONS,SIGNATURE_REASONS}=await import("../apps/web/lib/signing/strings.ts");
 assert.deepEqual(Object.keys(STRINGS.en),Object.keys(STRINGS.fr));
 for (const k of [...KEY_REASONS,...SIGNATURE_REASONS]) assert.ok(STRINGS.en[k]&&STRINGS.fr[k],k);
 for (const f of ["Signatures","OperativeSummary","PractitionerRegistry","SigningSettings"]) {
  const source=read(root+"components/signing/"+f+".tsx");
  for (const [,k] of source.matchAll(/t\.(\w+)/g)) assert.ok(STRINGS.en[k],f+" "+k);
 }
});

test("the work-by-job setting speaks in words in both languages, and Hospital settings shows its form only to whoever may change it",async()=>{
 const {WORK_BY_JOB_REASONS,WORK_BY_JOB_TEXT,actsToCheck,reasonWord,refusalWord}=await import("../apps/web/lib/signing/work-by-job.ts");
 assert.deepEqual(Object.keys(WORK_BY_JOB_TEXT.en).sort(),Object.keys(WORK_BY_JOB_TEXT.fr).sort());
 for(const lang of ["en","fr"]){
  for(const code of [...WORK_BY_JOB_REASONS,"SOMETHING_ELSE"])assert.doesNotMatch(reasonWord(code,lang),/[A-Z]{3,}|_/);
  for(const code of ["self_grant_refused","permission_denied","conflict","unavailable"])assert.doesNotMatch(refusalWord(code,lang),/_/);
 }
 assert.equal(actsToCheck({registrationNotVerified:[{acts:"3"},{acts:"4"}]}),7);
 const setting=JSON.parse(readFileSync(new URL("../apps/web/lib/facility-configuration/facility-settings.json",import.meta.url),"utf8")).find(s=>s.key==="authority.workByJobAllowed");
 assert.equal(setting.web.write.mayPath,"mayChange");assert.ok(setting.web.write.whoEn&&setting.web.write.whoFr);
 const reasons=setting.web.write.fields.find(f=>f.name==="reasonCode");
 for(const code of reasons.options)assert.deepEqual(reasons.optionLabels[code],[reasonWord(code,"en"),reasonWord(code,"fr")]);
});
