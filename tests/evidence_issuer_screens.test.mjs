// M16-S02, M27-S01 and M32-S03 authority-evidence screens: request, issue, reject, revoke and list through allow-listed BFF routes only.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const U="16200000-0000-4000-8000-000000000001";
const SHA="a".repeat(64);

test("each screen renders the shared evidence panel for its own module",()=>{
 assert.match(read("apps/web/components/referrals/ReferralWorkbench.tsx"),/screen==="M16-S02"&&<EvidencePanel module="M16"/);
 assert.match(read("apps/web/components/privacy/PrivacyWorkbench.tsx"),/screen==="M32-S03"&&<EvidencePanel module="M32"/);
 assert.match(read("apps/web/components/MortuaryWorkbench.tsx"),/screen==="M27-S01"&&<EvidencePanel module="M27"/);
 const ui=read("apps/web/components/evidence/EvidencePanel.tsx");
 for(const s of ["Issue","Émettre","Revoke","Révoquer","Reject","Rejeter","aria-live","independent_checker_required","evidence_signing_not_configured"])assert.ok(ui.includes(s),s);
 assert.ok(!/localStorage|sessionStorage/.test(ui));
});

test("claims carry exactly the keys each service accepts and are checked before sending",async()=>{
 const {SPECS,buildClaim}=await import("../apps/web/lib/evidence/client.ts");
 const keys=m=>SPECS[m].fields.map(f=>f.key).sort();
 const javaKeys=(file)=>[...read(file).match(/KEYS=Set\.of\(([^)]*)\)/)[1].matchAll(/"([a-z_0-9]+)"/g)].map(x=>x[1]).sort();
 assert.deepEqual(keys("M16"),javaKeys("services/referrals-core/src/main/java/org/medicuria/referrals/ReferralEvidenceApi.java"));
 assert.deepEqual(keys("M32"),javaKeys("services/privacy-core/src/main/java/org/medicuria/privacy/PrivacyEvidenceApi.java"));
 assert.deepEqual(keys("M27"),javaKeys("services/operations-core/src/main/java/org/medicuria/operations/MortuaryEvidenceApi.java"));
 const window={valid_from:"2026-12-01T08:00",valid_until:"2026-12-02T08:00",digest_sha256:SHA};
 const consent=buildClaim("M16",{kind:"PATIENT_CONSENT",patient_ref:U,recipient_facility:U.replace(/1$/,"2"),issuer:"CONSENT_DESK",...window});
 assert.ok(consent.ok);assert.equal(consent.claim.referral_id,null);assert.match(consent.claim.valid_from,/Z$/);
 assert.deepEqual(buildClaim("M16",{kind:"HANDOVER_RECEIPT",patient_ref:U,recipient_facility:U,issuer:"X",...window}),{ok:false,invalid:["referral_id"]});
 assert.deepEqual(buildClaim("M32",{subject_ref:U,purpose:"care",recipient:"LAB",operation:"READ",source_ref:"doc/1",issuer:"DPO",...window}),{ok:false,invalid:["purpose"]});
 assert.deepEqual(buildClaim("M32",{subject_ref:U,purpose:"CARE",recipient:"LAB",operation:"READ",source_ref:"doc/1",issuer:"DPO",...window,valid_until:"2026-11-30T08:00"}),{ok:false,invalid:["valid_until"]});
 const intake=buildClaim("M27",{for_action:"RECEIVE",proof_kind:"DEATH_CONFIRMED",decedent_ref:U,expected_version:"0",external_ref:"DC/1",authority_issuer:"REGISTRAR",...window});
 assert.ok(intake.ok);assert.equal(intake.claim.expected_version,0);assert.equal(intake.claim.case_id,null);
 assert.deepEqual(buildClaim("M27",{for_action:"DELETE",proof_kind:"X",decedent_ref:"x"}).invalid.slice(0,3),["for_action","proof_kind","decedent_ref"]);
});

test("M16 referrals BFF allow-lists the evidence list, request, decision and revocation only",async()=>{
 const {validSegments,policy,upstreamRoute,scopedQuery}=await import("../apps/web/lib/referrals/proxy-policy.ts");
 assert.ok(validSegments(["evidence","requests",U,"decision"]));
 assert.ok(policy("GET","evidence/requests")&&policy("POST","evidence/requests"));
 for(const a of ["decision","revocation"]){assert.ok(policy("POST","evidence/requests/"+U+"/"+a));assert.ok(!policy("GET","evidence/requests/"+U+"/"+a));}
 // PA-07: the evidence settings are readable (the hospital settings register shows them). PA-05: a proposal and a different
 // person's decision are proxied for the two known keys only, with the methods the service serves (GET read, POST writes).
 assert.ok(policy("GET","evidence/settings")&&!policy("POST","evidence/settings"));
 assert.equal(upstreamRoute("evidence/settings"),"/api/v1/referrals/evidence/settings");
 assert.equal(scopedQuery("GET",new URLSearchParams("x=1"),"evidence/settings"),null);
 assert.ok(validSegments(["evidence","settings","issuers","3","decision"]));
 for(const r of ["evidence/settings/issuers","evidence/settings/max_validity_days","evidence/settings/issuers/3/decision","evidence/settings/max_validity_days/12/decision"]){
  assert.ok(policy("POST",r)&&!policy("GET",r),r);
  assert.equal(upstreamRoute(r),"/api/v1/referrals/"+r);
 }
 for(const r of ["evidence/settings/other","evidence/settings/issuers/0/decision","evidence/settings/issuers/x/decision","evidence/requests/"+U,"evidence/requests/"+U+"/sign","evidence/requests/x/decision"])
  assert.ok(!policy("GET",r)&&!policy("POST",r),r);
 assert.equal(upstreamRoute("evidence/requests"),"/api/v1/referrals/evidence/requests");
 assert.equal(upstreamRoute("evidence/requests/"+U+"/revocation"),"/api/v1/referrals/evidence/requests/"+U+"/revocation");
 assert.equal(scopedQuery("GET",new URLSearchParams("state=ISSUED"),"evidence/requests")?.get("state"),"ISSUED");
 assert.equal(scopedQuery("GET",new URLSearchParams("state=ANY"),"evidence/requests"),null);
 assert.equal(scopedQuery("GET",new URLSearchParams("limit=5"),"evidence/requests"),null);
 assert.equal(scopedQuery("GET",new URLSearchParams("state=ISSUED"),"list"),null);
 assert.ok(read("apps/web/app/api/referrals/proxy/[...segments]/route.ts").includes("scopedQuery(method,request.nextUrl.searchParams,route)"));
});

test("M32 privacy BFF allow-lists the evidence list, request, decision and revocation only",async()=>{
 const {safeSegments,isAllowed,safeQuery}=await import("../apps/web/lib/privacy/proxy-policy.ts");
 assert.ok(safeSegments(["evidence","requests",U,"revocation"]));
 assert.ok(isAllowed("GET","evidence/requests")&&isAllowed("POST","evidence/requests"));
 assert.ok(isAllowed("POST","evidence/requests/"+U+"/decision")&&isAllowed("POST","evidence/requests/"+U+"/revocation"));
 // PA-05/PA-07: settings are read (GET) and proposed or decided (POST) for the two known keys only.
 assert.ok(isAllowed("GET","evidence/settings")&&!isAllowed("POST","evidence/settings"));
 assert.ok(safeSegments(["evidence","settings","max_validity_days","7","decision"]));
 for(const r of ["evidence/settings/issuers","evidence/settings/max_validity_days","evidence/settings/issuers/3/decision"])assert.ok(isAllowed("POST",r)&&!isAllowed("GET",r),r);
 assert.equal(safeQuery("evidence/settings",new URLSearchParams("x=1")),null);
 for(const r of ["evidence/settings/other","evidence/settings/issuers/0/decision","evidence/requests/"+U,"evidence/requests/x/decision"])assert.ok(!isAllowed("GET",r)&&!isAllowed("POST",r),r);
 assert.ok(!isAllowed("GET","evidence/requests/"+U+"/decision"));
 assert.equal(safeQuery("evidence/requests",new URLSearchParams("state=PENDING"))?.get("state"),"PENDING");
 assert.equal(safeQuery("evidence/requests",new URLSearchParams("state=x")),null);
 assert.equal(safeQuery("evidence/requests",new URLSearchParams("subject="+U)),null);
});

test("M27 operations BFF allow-lists the authority-evidence routes and filters state",()=>{
 const route=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
 const slot=route.slice(route.indexOf("M27-S01 authority evidence"),route.indexOf("proxy slot M21 begin"));
 assert.ok(route.indexOf("M27-S01 authority evidence")>0);
 assert.ok(slot.includes("const m27Evidence=/^M27\\/authority-evidence\\/requests$/;"));
 assert.ok(slot.includes('"^M27/authority-evidence/requests/"+uuid+"/(?:decision|revocation)$"'));
 assert.ok(slot.includes("PENDING|ISSUED|REJECTED|REVOKED"));
 // PA-05/PA-07: the settings are read, proposed and decided for the two known keys only.
 assert.ok(route.includes("/^M27\\/authority-evidence\\/settings$/"));
 assert.ok(route.includes("/^M27\\/authority-evidence\\/settings\\/(?:issuers|max_validity_days)(?:\\/[1-9][0-9]{0,8}\\/decision)?$/"));
});

test("M33 permission vocabulary and synthetic personas: requester and issuer are different people",()=>{
 const vocab=JSON.parse(read("demo-data/v3/permission-vocabulary.json")).permissions;
 const rows=read("deploy/synthetic/init/personas.catalog").split("\n").filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|"));
 const pairs=read("deploy/synthetic/e2e/persona-table.cjs");
 for(const m of ["m16","m27","m32"]){
  for(const a of ["evidence_request","evidence_issue","evidence_configure"])assert.ok(vocab.includes(m+":"+a),m+":"+a);
  const holders=a=>rows.filter(r=>(r[4]||"").split(",").includes(m+":"+a)).map(r=>r[1]);
  const req=holders("evidence_request"),iss=holders("evidence_issue");
  assert.equal(req.length,1);assert.equal(iss.length,1);assert.notEqual(req[0],iss[0]);
  assert.equal(holders("evidence_configure").length,2,"two configure holders so settings can pass four eyes");
  assert.ok(pairs.includes(`["${m}:evidence_request", "${m}:evidence_issue"]`));
 }
});
