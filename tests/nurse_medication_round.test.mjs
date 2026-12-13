// Nurse Medication round as drawn (3-nurse.html, <DOSE>) and the bedside controlled-medicine witness. Synthetic values only; no real PIN.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import {sealStaffSession,STAFF_COOKIE} from "../apps/web/lib/clinical-session.mjs";
import {handleDoseAdministrationRequest,parseBody,VERBS} from "../apps/web/lib/dose-administration/dose-administration-bff.mjs";
import {dict,errorText} from "../apps/web/components/dose-administration/dose-administration-i18n.ts";
import {MED_ROUND_TEXT} from "../apps/web/components/nursing/nurse-medication-round-i18n.ts";
const read=p=>readFileSync(p,"utf8");
const SRC=read("apps/web/components/nursing/NurseMedicationRound.tsx");
const CSS=read("apps/web/components/nursing/nurse-medication-round.module.css");
const I18N=read("apps/web/components/nursing/nurse-medication-round-i18n.ts");
const PAGE=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
const SPEC=JSON.parse(read("contracts/openapi/medicuria-m09-medication-administration-v1.json"));
const SIGNIN=read("contracts/openapi/medicuria-staff-signin-v1.yaml");
const JDBC=read("services/clinical-core/src/main/java/org/medicuria/doseadministration/DoseAdministrationJdbc.java");
const HANDLER=read("services/clinical-core/src/main/java/org/medicuria/doseadministration/DoseAdministrationHttpHandler.java");
const STORE=read("services/staff-signin/src/main/java/org/medicuria/signin/CredentialStore.java");
const V509=read("services/clinical-core/db/migration/V509__m09_bedside_witness_pin.sql");
const R509=read("services/clinical-core/db/runtime-authority/R509__m09_bedside_witness_pin_runtime_scope.sql");

const actor="11111111-1111-4111-8111-111111111111",tenant="22222222-2222-4222-8222-222222222222",facility="33333333-3333-4333-8333-333333333333",patient="44444444-4444-4444-8444-444444444444",dose="55555555-5555-4555-8555-555555555555",checkId="66666666-6666-4666-8666-666666666666",cmd="a7777777-7777-4777-a777-777777777777";
const ORIGIN="https://staff.examplehospital.cm";
const env={MEDICURIA_STAFF_COOKIE_KEY:randomBytes(32).toString("hex"),MEDICURIA_TRUSTED_CELL_ORIGIN:"https://clinical.examplehospital.cm/",MEDICURIA_WEB_PUBLIC_ORIGIN:ORIGIN,MEDICURIA_M09_ENABLED:"true",MEDICURIA_M09_AUTHORIZATION_REF:"SYNTHETIC-AUTH-REF-0001"};
const stamp=Date.now();
const cookie=caps=>sealStaffSession({issuer:"MEDICURIA_OIDC_VERIFIED_V1",actorId:actor,tenantId:tenant,facilityId:facility,bearer:"VerifiedOpaqueToken1234567890",issuedAt:stamp-2000,expiresAt:stamp+600000,capabilities:caps},{env,now:stamp});
const json=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const PIN="482913";   // synthetic test value
const body=(o={})=>({commandId:cmd,doseId:dose,patientId:patient,checkId,witnessStaffId:"SYN-000002-0",witnessPin:PIN,...o});
const post=(b,caps=["patient:view","medication:read","medication:administer"])=>new Request(ORIGIN+"/api/dose-administration/proxy/witnessBedside/"+dose,{method:"POST",headers:{cookie:STAFF_COOKIE+"="+cookie(caps),origin:ORIGIN,"Content-Type":"application/json"},body:JSON.stringify(b)});
/** A clinical service double that behaves as the contract says: one attestation per command, the witness checked by staff sign-in. */
function clinical(rules){
 const rows=new Map(),calls=[];
 return {calls,rows,fetcher:async(url,init)=>{
  if(url.endsWith("/api/v1/facility/context"))return json({facilityId:facility,revision:2});
  const b=JSON.parse(init.body);calls.push(b);
  const prior=rows.get(b.commandId);if(prior)return json({attestationId:prior,replay:true},200);
  const refusal=rules(b);if(refusal)return json({code:refusal},refusal==="witness_pin_unavailable"?503:403);
  const id="77777777-7777-4777-8777-"+String(rows.size+1).padStart(12,"0");rows.set(b.commandId,id);return json({attestationId:id,replay:false},201);
 }};
}
const accounts={"SYN-000002-0":{ref:"99999999-9999-4999-8999-999999999999",pin:PIN,eligible:true},"SYN-000003-0":{ref:"88888888-8888-4888-8888-888888888888",pin:PIN,eligible:false},"SYN-000001-0":{ref:actor,pin:PIN,eligible:true}};
const rules=b=>{const a=accounts[b.witnessStaffId];if(!a||a.pin!==b.witnessPin)return "witness_not_verified";if(a.ref===actor)return "witness_same_as_actor";if(!a.eligible)return "witness_not_eligible";return null;};

test("bedside witness: the contract, the BFF verb and the Java route agree, and the PIN is write-only everywhere",()=>{
 const op=SPEC.paths["/api/v1/clinical/medication-dose-witnesses/bedside"].post;
 const props=op.requestBody.content["application/json"].schema;
 assert.equal(props.additionalProperties,false);
 assert.deepEqual([...props.required].sort(),["checkId","commandId","doseId","patientId","witnessPin","witnessStaffId"]);
 assert.equal(props.properties.witnessPin.writeOnly,true);
 assert.equal(VERBS.witnessBedside.cap,"medication:administer");assert.equal(VERBS.witnessBedside.bindDose,true);
 assert.equal(VERBS.witnessBedside.path(dose),"/api/v1/clinical/medication-dose-witnesses/bedside");
 for(const code of ["witness_not_verified","witness_same_as_actor","witness_not_eligible","bedside_witness_disabled"])assert.ok(JSON.stringify(op.responses["403"]).includes(code),code);
 assert.ok(/\/internal\/verify-witness:/.test(SIGNIN)&&/writeOnly: true/.test(SIGNIN),"staff sign-in back channel in its contract");
 assert.ok(HANDLER.includes('case "witness-bedside"')&&/b\.remove\("witnessPin"\)/.test(HANDLER),"the handler takes the PIN out of the body map");
 assert.doesNotMatch(JDBC.slice(JDBC.indexOf("witnessAtBedside")),/hash\([^)]*pin/i,"the PIN is never in the request hash");
});

test("BFF closed body: only the six fields, a staff ID shape and a digits-only PIN",()=>{
 assert.ok(parseBody("witnessBedside",body()));
 for(const bad of [body({witnessId:actor}),body({actorId:actor}),body({witnessPin:12345}),body({witnessPin:"12ab"}),body({witnessPin:""}),body({witnessStaffId:""}),body({witnessStaffId:"x".repeat(41)}),body({checkId:"nope"}),{...body(),purpose:"ADMINISTRATION"}])
  assert.equal(parseBody("witnessBedside",bad),null,JSON.stringify(Object.keys(bad)));
 const {witnessPin:_,...noPin}=body();assert.equal(parseBody("witnessBedside",noPin),null);
});

test("bedside witness through the BFF: verified once, a retry is a replay, and refusals never reveal the PIN or whether the staff ID exists",async()=>{
 const svc=clinical(rules);
 const first=await handleDoseAdministrationRequest(post(body()),"witnessBedside",dose,JSON.stringify(body()),{env,fetcher:svc.fetcher});
 assert.equal(first.status,201);const a=await first.json();assert.equal(a.replay,false);
 // lost reply: the same command id is sent again; nothing new is created
 const again=await handleDoseAdministrationRequest(post(body()),"witnessBedside",dose,JSON.stringify(body()),{env,fetcher:svc.fetcher});
 const b=await again.json();assert.equal(again.status,200);assert.equal(b.replay,true);assert.equal(b.attestationId,a.attestationId);assert.equal(svc.rows.size,1);
 // self-witness, ineligible witness, wrong PIN, unknown staff ID
 const cases=[["SYN-000001-0",PIN,"witness_same_as_actor"],["SYN-000003-0",PIN,"witness_not_eligible"],["SYN-000002-0","000000","witness_not_verified"],["SYN-999999-0",PIN,"witness_not_verified"]];
 for(const [id,pin,code] of cases){
  const bb=body({commandId:"b"+cmd.slice(1,-1)+String(cases.findIndex(c=>c[0]===id&&c[1]===pin)),witnessStaffId:id,witnessPin:pin});
  const r=await handleDoseAdministrationRequest(post(bb),"witnessBedside",dose,JSON.stringify(bb),{env,fetcher:svc.fetcher});
  const text=await r.text();
  assert.equal(r.status,403,id);assert.equal(JSON.parse(text).code,code,id);
  assert.ok(!text.includes(pin)&&!text.includes(id),"the reply names neither the PIN nor the staff ID");
 }
 assert.equal(svc.rows.size,1,"no refusal wrote anything");
 // the witness permission is the nurse's administer capability; without it the BFF refuses before the PIN leaves
 const before=svc.calls.length;
 const denied=await handleDoseAdministrationRequest(post(body(),["patient:view","medication:read"]),"witnessBedside",dose,JSON.stringify(body()),{env,fetcher:svc.fetcher});
 assert.equal(denied.status,403);assert.equal(svc.calls.length,before);
 for(const code of ["witness_not_verified","witness_not_eligible","bedside_witness_disabled","witness_pin_unavailable"])for(const l of ["en","fr"]){assert.ok(dict[l]["e_"+code],l+" "+code);assert.ok(!errorText(l,code).includes(PIN));}
});

test("server rules: same lockout as sign-in, self and checker refused, witness grant enforced in service and database",()=>{
 const verify=STORE.slice(STORE.indexOf("verifyWitnessPin"));
 assert.match(verify,/limiter\.afterFailure/);assert.match(verify,/verifyAgainstNothing/);assert.match(verify,/WITNESS_PIN_DENIED/);assert.match(verify,/Arrays\.fill\(pin/);
 const bedside=JDBC.slice(JDBC.indexOf("witnessAtBedside"));
 for(const code of ["witness_same_as_actor","witness_not_verified","witness_not_eligible","bedside_witness_disabled","check_not_own"])assert.ok(bedside.includes('"'+code+'"'),code);
 assert.match(V509,/requiredPrivilegeCodes/);assert.match(V509,/professional_authority_grants/);assert.match(V509,/BEDSIDE_PIN/);
 assert.match(R509,/witness_id\s*<>\s*recorded_by/);
});

test("screen: the PIN is uncontrolled, never stored and cleared after every attempt; drawn words in English and French",()=>{
 assert.match(SRC,/id="mr-wpin" ref=\{pinRef\} type="password"[^>]*autoComplete="off"/);
 assert.doesNotMatch(SRC,/useState[^;]*[Pp]in/,"no PIN in React state");
 assert.doesNotMatch(SRC,/localStorage|sessionStorage|indexedDB|offline-queue|enqueue/);
 assert.match(SRC,/const pin=pinRef\.current\?\.value\?\?"";clearPin\(\);/);
 assert.match(SRC,/\{secret:\{witnessPin:pin\}\}/,"the PIN is sent outside the retry key");
 assert.match(SRC,/const key=JSON\.stringify\(\[verb,subject,body,opts\?\.ifMatch\]\)/);
 assert.match(SRC,/<CriticalAlert /,"a block shows in the one critical alert");
 assert.match(SRC,/"check",d\.doseId/,"the pre-administration check runs before administer");
 assert.ok(SRC.indexOf('send<{checkId:string')<SRC.indexOf('send("administer"'));
 const en=MED_ROUND_TEXT.en,fr=MED_ROUND_TEXT.fr;
 assert.deepEqual(Object.keys(en).sort(),Object.keys(fr).sort());
 for(const k of Object.keys(en))assert.ok(fr[k]&&fr[k]!==""&&en[k]!=="",k);
 const drawn=["Medication round","Start with the most urgent","Search this list","Ward and bed","Give dose","Print controlled register","Doses today","Doses by time due","Give medicines","Next patient","Allergies not asked yet","Ask the patient or carer, then record","Name and date of birth match","Scan wristband","Identity confirmed","Amount given","Time given","Batch number (scan or type)","Expiry (month/year)","Controlled medicine: a second staff member watches and signs","Witness staff ID","Witness PIN, typed by the witness","Amount thrown away","Comment or reason for a different amount","Not given","Record as given","Why is it not being given now?","Try again later (stays due)","Not given (doctor is told)","Try again at (if later)","Tell the doctor and hold","Effect after 30 minutes","Save check","Add a correction note","Correction or note (the record itself is never changed)","Add note"];
 const values=new Set(Object.values(en));for(const w of drawn)assert.ok(values.has(w),w);
 assert.doesNotMatch(SRC+I18N,/\b(mg|mcg|ml|paracetamol|insulin|morphine|oral|intravenous)\b/i,"no clinical vocabulary");
 assert.ok(PAGE.includes('if(screen.module==="M09"&&nurse)return <NurseMedicationRound/>;'));
 assert.doesNotMatch(CSS.replace(/\/\*[\s\S]*?\*\//g,""),/#[0-9A-Fa-f]{3,6}\b/,"colours only through tokens");
 assert.doesNotMatch(CSS,/box-shadow|gradient/);
});
