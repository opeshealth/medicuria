import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const ids=["M20-S01","M20-S02","M20-S03","M20-S04","M20-S05","M20-S06"];
const U="20200000-0000-4000-8000-000000000001";
test("M20 workbench covers the six workflow screens bilingually with states and confirmations; M20-S07 is the payer set-up page",()=>{
 const ui=read(root+"components/insurance/InsuranceWorkbench.tsx");
 const canon=JSON.parse(read("registers/canonical-screens.json"));
 assert.deepEqual(canon.screen_register.filter(r=>r.module==="M20").map(r=>r.id).sort(),[...ids,"M20-S07"]);
 for(const id of ids)assert.ok(ui.includes(id),id);
 assert.ok(read(root+"components/insurance/PayersAndPlans.tsx").includes('data-screen-id="M20-S07"'),"M20-S07 is rendered by its own page");
 for(const s of ["Français","aria-live",'role="alert"',"StateMessage","Demande d'autorisation au payeur","Chargement",'api<Row[]>("GET"','api<Row>("POST"'])
  assert.ok(ui.includes(s),s);
 // Confirmations: the page's ConfirmDialog, or the open record dialog's own bar, never a stacked modal.
 assert.ok(ui.includes("useConfirmDialog")||ui.includes("useInFrontAwareConfirm"),"useConfirmDialog");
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
 for(const r of ["payers","coverages","eligibility","authorizations","claims","eligibility/"+U,"authorization/"+U,"auth-history/"+U,"claim/"+U,"claim-history/"+U])assert.ok(policy("GET",r),r);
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
test("payer set-up lives on M20-S07 (Insurance payers and plans), linked from M20-S01; rule bodies match the service bounds",async()=>{
 const ui=read(root+"components/insurance/PayerSettings.tsx");
 const page=read(root+"components/insurance/PayersAndPlans.tsx");
 const workbench=read(root+"components/insurance/InsuranceWorkbench.tsx");
 assert.ok(page.includes('data-screen-id="M20-S07"')&&page.includes("<PayerSettings lang={lang}"),"the payer settings form is on its own page");
 assert.ok(!workbench.includes("<PayerSettings"),"eligibility review no longer carries the payer form");
 assert.ok(/screen==="M20-S01"&&<>[\s\S]*?<Link href=\{screenPath\("M20-S07"\)\}/.test(workbench),"M20-S01 links to the payer set-up page");
 assert.ok(workbench.includes('{id:"M20-S07",en:"Insurance payers and plans",fr:"Assureurs et régimes d\'assurance"}'),"the page strip names it in EN and FR");
 for(const s of ["Payer settings","Paramètres des payeurs","expectedVersion","rule-add/","rule-retire/","payer-status/","payer-create"])assert.ok(ui.includes(s),s);
 const {payerRuleBody}=await import("../apps/web/lib/insurance/settings.ts");
 assert.deepEqual(payerRuleBody({kind:"AUTH_REQUIRED",system:"LOCAL",code:"SCAN",auth:"true"}),{ruleKind:"AUTH_REQUIRED",codeSystem:"LOCAL",code:"SCAN",description:null,requiresAuthorization:true});
 assert.equal(payerRuleBody({kind:"CODE",system:"LOCAL",code:"SCAN"}).requiresAuthorization,null);
 for(const bad of [{kind:"X",system:"L",code:"C"},{kind:"CODE",system:"bad sys",code:"C"},{kind:"CODE",system:"L",code:""}])assert.equal(payerRuleBody(bad),null);
});

test("insurance evidence: the clerk chooses the file and its SHA-256 is computed on the server, never typed or made up", () => {
 const forms=readFileSync(new URL("../apps/web/components/insurance/InsuranceForms.tsx",import.meta.url),"utf8");
 const route=readFileSync(new URL("../apps/web/app/api/insurance/evidence-digest/route.ts",import.meta.url),"utf8");
 assert.ok(!forms.includes("sha256Hex"),"no digest is generated from a reference and the clock");
 assert.ok(!/maxLength=\{64\} spellCheck=\{false\}/.test(forms),"no 64-character digest field to type into");
 assert.equal((forms.match(/<EvidenceFile /g)??[]).length,6,"every evidence step uses the file field");
 assert.ok(forms.includes('type="file"')&&forms.includes("digestEvidence(file)"));
 assert.ok(route.includes('createHash("sha256")')&&route.includes('moduleAuthorized("M20"')&&route.includes("opsCheckCsrf")&&route.includes("opsCheckOrigin")&&route.includes("serviceBearer"),"server hashing behind the same session, CSRF and release gate as the proxy");
 assert.ok(route.includes("EVIDENCE_MAX_BYTES")&&!/writeFile|fs\./.test(route),"bounded and not kept");
});

test("insurance writes keep one idempotency key per intent: reused on retry, new after success or changed inputs",()=>{
 const client=read(root+"lib/insurance/client.ts");
 assert.ok(!client.includes("crypto.randomUUID()"),"no fresh key per click");
 assert.ok(client.includes("intents.keyFor(intent)")&&client.includes("intents.settle(intent)"));
 assert.ok(/if\(res\.ok\)\{if\(intent\)intents\.settle\(intent\)/.test(client),"the key is released only after the server confirms");
 for(const f of ["InsuranceWorkbench.tsx","PayerSettings.tsx","PayersAndPlans.tsx","InsuranceForms.tsx"])
  assert.ok(!/Idempotency-Key|randomUUID/.test(read(root+"components/insurance/"+f)),f+" leaves the key to the client");
});
