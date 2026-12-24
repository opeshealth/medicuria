/** Consent for care (M32): what each answer sends, what the pages say for each state, the proxy's limits, and the set-up of an existing installation. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ageFrom,guardianProblem,careConsentText,CHOICES,consentFailure,consentNotice,consentRequest} from "../apps/web/lib/privacy/care-consent.mjs";
import {isAllowed,safeQuery} from "../apps/web/lib/privacy/proxy-policy.ts";
const P="11111111-1111-4111-8111-111111111111",Q="22222222-2222-4222-8222-222222222222";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
const answer=(state,more={})=>({ok:true,status:200,data:{subjectRef:P,state,allowed:state==="RECORDED"||state==="EMERGENCY",...more}});

test("each answer at the desk becomes one governed call",()=>{
 assert.deepEqual(consentRequest("given",P),{route:"care-consents",body:{subjectRef:P,decision:"GIVEN",givenBy:"PATIENT"}});
 assert.equal(consentRequest("relative",P).body.givenBy,"RELATIVE");
 assert.equal(consentRequest("refused",P).body.decision,"REFUSED");
 assert.deepEqual(consentRequest("notpossible",P,{emergency:true}),{route:"consent-followups",body:{subjectRef:P,reason:"EMERGENCY",source:"RECEPTION"}});
 assert.equal(consentRequest("notpossible",P).body.reason,"PATIENT_UNABLE");
 assert.equal(consentRequest("",P),null);
 assert.equal(consentRequest("relative",P,{relativeName:" Parent Synthetic "}).body.giverName,"Parent Synthetic");
 assert.ok(!("giverName" in consentRequest("given",P,{relativeName:"Parent Synthetic"}).body),"a patient's own consent names no relative");
});
test("a closed record says why, in English and French, and offers the button only to those who may",()=>{
 const n=consentNotice(answer("NOT_RECORDED",{mayRecord:true}),P,"en");
 assert.equal(n.text,"Consent for care is not recorded. Reception can record it.");assert.equal(n.stops,true);assert.equal(n.mayRecord,true);
 assert.equal(consentNotice(answer("NOT_RECORDED"),P,"fr").mayRecord,false);
 for(const s of ["REFUSED","WAITING_APPROVAL","EMERGENCY_ENDED"])assert.equal(consentNotice(answer(s),P,"fr").stops,true,s);
 const e=consentNotice(answer("EMERGENCY",{careUntil:"2026-12-25T10:00:00Z"}),P,"en",v=>v.slice(0,10));
 assert.equal(e.stops,false);assert.match(e.text,/still to be collected.*2026-12-25/);
 assert.equal(consentNotice(answer("RECORDED"),P,"en"),null);
});
test("where consent is optional nothing is closed; a refusal is still said",()=>{
 const none=consentNotice(answer("NOT_RECORDED",{allowed:true,required:false,mayRecord:true}),P,"en");
 assert.equal(none.stops,false);assert.equal(none.quiet,true);assert.equal(none.mayRecord,true);assert.match(none.text,/Care goes on/);
 const no=consentNotice(answer("REFUSED",{allowed:true,required:false}),P,"fr");
 assert.equal(no.stops,false);assert.equal(no.quiet,false);assert.match(no.text,/refusé/);
});
test("consent is off by default in the service, the database, the register and the form",()=>{
 assert.match(read("services/privacy-core/db/migration/V010__m32_care_consent_optional.sql"),/required boolean NOT NULL DEFAULT false/);
 assert.match(read("services/privacy-core/src/main/java/org/medicuria/privacy/CareConsents.java"),/new InForce\(false,AT_DESK/);
 const rows=JSON.parse(read("registers/facility-settings.d/care-consent.json"));
 assert.equal(rows.find(r=>r.key==="privacy.careConsentRequired").default,false);
 assert.match(read("services/clinical-core/db/migration/V1216__m04_admission_consent_optional.sql"),/'admission\.consent_required', false/);
 assert.match(read("apps/web/components/dashboards/office/ReceptionPages.tsx"),/if\(!v\.cs&&consentRequired\)/);
});
test("an unread answer, or one about another patient, never says that consent is recorded",()=>{
 for(const r of [null,{ok:false,status:503,code:"x"},{ok:true,status:200,data:null},{ok:true,status:200,data:{subjectRef:Q,state:"RECORDED",allowed:true}},answer("SOMETHING_NEW")])
  assert.equal(consentNotice(r,P,"en").state,"UNKNOWN");
});
test("both languages carry the same words, and a failure is said loudly",()=>{
 assert.deepEqual(Object.keys(careConsentText("en")).sort(),Object.keys(careConsentText("fr")).sort());
 for(const c of CHOICES)assert.ok(careConsentText("fr")[c]);
 assert.match(consentFailure({status:0},"en"),/not saved/);assert.match(consentFailure({status:403},"fr"),/réception/);
});
test("a child's consent names the parent or guardian, and nothing is asked where the hospital does not ask",()=>{
 const day=new Date(2026,11,23);
 assert.equal(ageFrom("2008-12-23",day),18);assert.equal(ageFrom("2008-12-24",day),17);assert.equal(ageFrom("",day),null);
 const child={ageYears:9,underAge:18};
 assert.match(guardianProblem("given",child,"en"),/parent or guardian/);assert.match(guardianProblem("relative",{...child,relativeName:"Mother Synthetic"},"fr"),/tuteur/);
 assert.equal(guardianProblem("relative",{...child,relativeName:"Mother Synthetic",relationship:"Mother"}),"");
 // Care and registration never wait for it.
 for(const c of ["","notpossible","refused"])assert.equal(guardianProblem(c,child),"");
 assert.equal(guardianProblem("given",{ageYears:9,underAge:0}),"");assert.equal(guardianProblem("given",{ageYears:18,underAge:18}),"");assert.equal(guardianProblem("given",{ageYears:null,underAge:18}),"");
 const sent=consentRequest("relative",P,{relativeName:"Mother Synthetic",relationship:"Mother",ageYears:9}).body;
 assert.equal(sent.subjectAgeYears,9);assert.equal(sent.giverRelationship,"Mother");
 assert.match(consentFailure({status:422,code:"guardian_required"},"en"),/parent or guardian/);
 assert.match(read("services/privacy-core/db/migration/V012__m32_restriction_takes_effect_and_guardian_of_a_child.sql"),/NOT guardian_needed OR/);
});
test("the usual retention periods are one browser route, and only that one",()=>{
 assert.ok(isAllowed("POST","retention-policies/usual"));assert.ok(!isAllowed("GET","retention-policies/usual"));
});
test("the browser reaches the consent routes for one patient only",()=>{
 assert.ok(isAllowed("GET","care-consents"));assert.ok(isAllowed("POST","care-consents"));assert.ok(isAllowed("POST","care-consents/settings"));
 assert.ok(!isAllowed("POST","care-consents/"+P+"/activate"));
 assert.equal(safeQuery("care-consents",new URLSearchParams({subjectRef:P})).get("subjectRef"),P);
 assert.equal(safeQuery("care-consents",new URLSearchParams({subjectRef:"x"})),null);
 assert.equal(safeQuery("care-consents",new URLSearchParams({subjectRef:P,limit:"5"})),null);
});
test("registration keeps the page and one key until the consent is saved",()=>{
 const s=read("apps/web/components/dashboards/office/ReceptionPages.tsx");
 assert.match(s,/data-reception-consent-retry/);
 assert.match(s,/key:due\.key,body:due\.request\.body/,"the retry repeats the same command");
 assert.doesNotMatch(s,/keep this record"\)/,"the desk no longer invents its own purpose codes");
});
test("the purpose the desk records is the one the patient record asks for",()=>{
 const java=read("services/privacy-core/src/main/java/org/medicuria/privacy/CareConsents.java");
 assert.match(java,/PURPOSE="CARE",RECIPIENT="CARE_TEAM",OPERATION="READ"/);
 assert.match(read("deploy/synthetic/init/care-consent-link.sh"),/\|CARE\|CARE_TEAM\|READ/);
 assert.match(read("deploy/synthetic/init/secrets.sh"),/care-consent-link\.sh/);
 // Nobody asks for a consent that no desk can record: neither the chart nor the kitchen's allergy feed.
 for(const f of ["init/secrets.sh","compose.e2e.yaml"])assert.doesNotMatch(read("deploy/synthetic/"+f),/SYNTHETIC_E2E_CARE|SYNTHETIC_CARE_TEAM/,f);
 assert.match(read("deploy/synthetic/init/secrets.sh"),/allergy:feed\|CARE\|CARE_TEAM\|READ/);
 assert.match(read("deploy/synthetic/compose.e2e.yaml"),/MEDICURIA_NUTRITION_RELAY_RECIPIENT: CARE_TEAM/);
 assert.match(read("services/clinical-core/db/migration/V1355__m07_kitchen_feed_asks_for_the_care_consent.sql"),/SET consent_recipient='CARE_TEAM'/);
 const catalog=read("deploy/synthetic/init/pilot-roles.catalog");
 for(const who of ["clinician","wardnurse","triagenurse"])assert.match(catalog,new RegExp("^"+who+"\\|privacy\\|\\|m32:care_consent_record(,|$)","m"));
});
