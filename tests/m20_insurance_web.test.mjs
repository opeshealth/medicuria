import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const ids=["M20-S01","M20-S02","M20-S03","M20-S04","M20-S05","M20-S06"];
const U="20200000-0000-4000-8000-000000000001";
test("M20 workbench covers all six canonical screens bilingually with states and confirmations",()=>{
 const ui=read(root+"components/insurance/InsuranceWorkbench.tsx");
 const canon=JSON.parse(read("registers/canonical-screens.json"));
 assert.deepEqual(canon.screen_register.filter(r=>r.module==="M20").map(r=>r.id).sort(),ids);
 for(const id of ids)assert.ok(ui.includes(id),id);
 for(const s of ["Français","aria-live",'role="alert"',"StateMessage","window.confirm","Demande d'autorisation au payeur","Chargement","Non accepté pour la production",'api<Row[]>("GET"','api<Row>("POST"'])
  assert.ok(ui.includes(s),s);
 assert.ok(!ui.includes("mockData")&&!ui.includes("localStorage"));
 // forms use the shared kit (inline errors wired by Field), pick records from lists and carry cover ending through the existing route
 const forms=read(root+"components/insurance/InsuranceForms.tsx");
 for(const s of ["form-stack","noValidate","RequiredNote","FormSection","FormError","FormActions","error={f.errors.","PatientPicker","coverage-end/","APPEAL_GROUND"])assert.ok(forms.includes(s),s);
 assert.ok(!forms.includes("mockData")&&!forms.includes("localStorage"));
});
test("M20 BFF is authenticated, CSRF protected, origin pinned and reaches payer configuration only through the M20-S01 settings routes",async()=>{
 const proxy=read(root+"app/api/insurance/proxy/[...segments]/route.ts");
 for(const required of ["opsConfig","opsCheckCsrf","opsCheckOrigin","Idempotency-Key","Cache-Control",'redirect:"error"',"MEDICURIA_INSURANCE_API_ORIGIN"])assert.ok(proxy.includes(required),required);
 const {policy,upstreamRoute,validSegments,scopedQuery}=await import("../apps/web/lib/insurance/proxy-policy.ts");
 for(const r of ["payers","coverages","authorizations","claims","eligibility/"+U,"authorization/"+U,"auth-history/"+U,"claim/"+U,"claim-history/"+U])assert.ok(policy("GET",r),r);
 for(const r of ["coverage-create","eligibility-record","auth-create","claim-prepare","auth-submit/"+U,"auth-decision/"+U,"auth-close/"+U+"/expire","auth-close/"+U+"/cancel",
  "claim-validate/"+U,"claim-submit/"+U,"claim-revise/"+U,"claim-cancel/"+U,"adjudication/"+U,"adjudication-confirm/"+U,"appeal/"+U,"appeal-decision/"+U,"settlement/"+U])assert.ok(policy("POST",r),r);
 // payer settings (gaps-forms): create, rule add/retire and status go through the BFF; the service enforces m20:configure, m20:payer_activate and the second person
 for(const r of ["payer-create","rule-add/"+U,"rule-retire/"+U,"payer-status/"+U])assert.ok(policy("POST",r),r);
 assert.equal(upstreamRoute("payer-create"),"/api/v1/insurance/payers");
 assert.equal(upstreamRoute("rule-add/"+U),"/api/v1/insurance/payers/"+U+"/rules");
 assert.equal(upstreamRoute("rule-retire/"+U),"/api/v1/insurance/rules/"+U+"/retire");
 assert.equal(upstreamRoute("payer-status/"+U),"/api/v1/insurance/payers/"+U+"/status");
 for(const r of ["payers","rules/"+U,"auth-close/"+U+"/delete","claim/"+U,"x/"+U,"rule-add/nope"])assert.ok(!policy("POST",r),r);
 assert.ok(!policy("GET","rules/"+U+"/x")&&!policy("GET","claim-submit/"+U));
 const b="/api/v1/insurance";
 assert.equal(upstreamRoute("claim-submit/"+U),b+"/claims/"+U+"/submit");
 assert.equal(upstreamRoute("adjudication-confirm/"+U),b+"/adjudications/"+U+"/confirm");
 assert.equal(upstreamRoute("appeal-decision/"+U),b+"/appeals/"+U+"/decision");
 assert.equal(upstreamRoute("eligibility/"+U),b+"/coverages/"+U+"/eligibility");
 assert.equal(upstreamRoute("auth-close/"+U+"/expire"),b+"/authorizations/"+U+"/expire");
 assert.equal(upstreamRoute("settlement/"+U),b+"/claims/"+U+"/settlement");
 assert.equal(upstreamRoute("eligibility-record"),b+"/eligibility");
 assert.equal(upstreamRoute("nope"),null);
 assert.ok(validSegments(["claim",U]));assert.ok(!validSegments(["../x"]));assert.ok(!validSegments(["a","b","c","d"]));
 const q=s=>scopedQuery("GET",new URLSearchParams(s));
 assert.equal(q("status=SUBMITTED&limit=50").get("status"),"SUBMITTED");
 for(const bad of ["status=BOGUS","limit=0","limit=101","patientRef=x","cell=1","status=DRAFT&status=SENT"])assert.equal(q(bad),null,bad);
 assert.equal(scopedQuery("POST",new URLSearchParams("status=DRAFT")),null);
});
test("M20 client parsers refuse malformed services and evidence instead of guessing",async()=>{
 const {parseServices,parseEvidence}=await import("../apps/web/lib/insurance/client.ts");
 assert.deepEqual(parseServices("LOCAL,SCAN,2,15000"),[{codeSystem:"LOCAL",serviceCode:"SCAN",quantity:2,estimatedMinor:15000}]);
 for(const bad of ["","LOCAL,SCAN,0,1","LOCAL,SCAN,1","LOCAL,SC AN,1,1","LOCAL,SCAN,1,-5"])assert.equal(parseServices(bad),null,bad);
 assert.deepEqual(parseEvidence("EV-1,"+"a".repeat(64)),[{ref:"EV-1",sha256:"a".repeat(64)}]);
 for(const bad of ["EV-1,short","EV-1","EV-1,"+"A".repeat(64)])assert.equal(parseEvidence(bad),null,bad);
});
test("M20-S01 carries the bilingual payer settings form; rule bodies match the service bounds",async()=>{
 const ui=read(root+"components/insurance/PayerSettings.tsx");
 assert.ok(read(root+"components/insurance/InsuranceWorkbench.tsx").includes("<PayerSettings lang={lang}"));
 for(const s of ["Payer settings","Paramètres des payeurs","expectedVersion","rule-add/","rule-retire/","payer-status/","payer-create"])assert.ok(ui.includes(s),s);
 const {payerRuleBody}=await import("../apps/web/lib/insurance/settings.ts");
 assert.deepEqual(payerRuleBody({kind:"AUTH_REQUIRED",system:"LOCAL",code:"SCAN",auth:"true"}),{ruleKind:"AUTH_REQUIRED",codeSystem:"LOCAL",code:"SCAN",description:null,requiresAuthorization:true});
 assert.equal(payerRuleBody({kind:"CODE",system:"LOCAL",code:"SCAN"}).requiresAuthorization,null);
 for(const bad of [{kind:"X",system:"L",code:"C"},{kind:"CODE",system:"bad sys",code:"C"},{kind:"CODE",system:"L",code:""}])assert.equal(payerRuleBody(bad),null);
});
