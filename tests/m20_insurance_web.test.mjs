/**
 * The insurance screens and routes: every step of the service, malformed lines refused, evidence fingerprints made by the server, one key
 * per command.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const ids=["M20-S01","M20-S02","M20-S03","M20-S04","M20-S05","M20-S06"];
const U="20200000-0000-4000-8000-000000000001";
test("M20 is three drawn pages covering the seven screens, with every step the service has, in both languages",()=>{
 const ui=read(root+"components/billing-and-cashier/cx/Insurance.tsx"),route=read(root+"app/workforce/clinical/[screenId]/page.tsx"),words=read(root+"components/billing-and-cashier/cx/words.ts");
 const canon=JSON.parse(read("registers/canonical-screens.json"));
 assert.deepEqual(canon.screen_register.filter(r=>r.module==="M20").map(r=>r.id).sort(),[...ids,"M20-S07"]);
 assert.ok(route.includes('<DrawnInsurance page={screenId==="M20-S07"?"insurers":["M20-S01","M20-S02","M20-S03"].includes(screenId)?"cover":"claims"}/>'),"every M20 screen opens its drawn page");
 // Every step the old pages had is on the drawn ones.
 for(const s of ["coverage-create","coverage-end/","eligibility-record","auth-create","auth-submit/","auth-decision/","auth-close/","claim-prepare","claim-validate/","claim-submit/","claim-cancel/","claim-revise/",
  "adjudication/","adjudication-confirm/","adjudication-refuse/","settlement/","appeal/","appeal-decision/","payer-create","payer-status/","rule-add/","rule-retire/"])assert.ok(ui.includes('post("'+s)||ui.includes('"'+s),s);
 // A claim that fails the check says what is wrong; it is never reported as saved.
 assert.match(ui,/if\(!wrong\.length\)\{done\(w\("Saved"\)\);return "";\}/);assert.ok(words.includes('"The claim did not pass the check:":"La demande'));
 assert.ok(!ui.includes("mockData")&&!ui.includes("localStorage"));
 for(const f of ["InsuranceWorkbench","PayersAndPlans","PayerSettings","InsuranceRecord","InsuranceForms"])assert.ok(!existsSync(root+"components/insurance/"+f+".tsx"),f+" (old page) is gone");
});
test("M20 BFF is authenticated, CSRF protected, origin pinned and reaches payer configuration only through the M20-S01 settings routes",async()=>{
 const proxy=read(root+"app/api/insurance/proxy/[...segments]/route.ts");
 for(const required of ["opsConfig","opsCheckCsrf","opsCheckOrigin","Idempotency-Key","Cache-Control",'redirect:"error"',"MEDICURIA_INSURANCE_API_ORIGIN"])assert.ok(proxy.includes(required),required);
 const {policy,upstreamRoute,validSegments,scopedQuery}=await import("../apps/web/lib/insurance/proxy-policy.ts");
 for(const r of ["payers","coverages","eligibility","authorizations","claims","eligibility/"+U,"authorization/"+U,"auth-history/"+U,"claim/"+U,"claim-history/"+U])assert.ok(policy("GET",r),r);
 for(const r of ["coverage-create","eligibility-record","auth-create","claim-prepare","auth-submit/"+U,"auth-decision/"+U,"auth-close/"+U+"/expire","auth-close/"+U+"/cancel",
  "claim-validate/"+U,"claim-submit/"+U,"claim-revise/"+U,"claim-cancel/"+U,"adjudication/"+U,"adjudication-confirm/"+U,"adjudication-refuse/"+U,"appeal/"+U,"appeal-decision/"+U,"settlement/"+U])assert.ok(policy("POST",r),r);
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
 assert.equal(upstreamRoute("adjudication-refuse/"+U),b+"/adjudications/"+U+"/refuse");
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
test("payer set-up is the drawn Insurers & rules page; rule bodies match the service bounds",async()=>{
 const {payerRuleBody}=await import("../apps/web/lib/insurance/settings.ts");
 assert.deepEqual(payerRuleBody({kind:"AUTH_REQUIRED",system:"LOCAL",code:"SCAN",auth:"true"}),{ruleKind:"AUTH_REQUIRED",codeSystem:"LOCAL",code:"SCAN",description:null,requiresAuthorization:true});
 assert.equal(payerRuleBody({kind:"CODE",system:"LOCAL",code:"SCAN"}).requiresAuthorization,null);
 for(const bad of [{kind:"X",system:"L",code:"C"},{kind:"CODE",system:"bad sys",code:"C"},{kind:"CODE",system:"L",code:""}])assert.equal(payerRuleBody(bad),null);
});

test("a wrongly recorded insurer's answer can be refused, counts for nothing afterwards, and an ended cover asks for the service date",async()=>{
 const ui=read(root+"components/billing-and-cashier/cx/Insurance.tsx"),{claimWord,insuranceRefusal,insuranceCodeLabel}=await import("../apps/web/lib/insurance/settings.ts");
 assert.ok(ui.includes('recorded.length>0&&refuseAnswer'),"the button stands beside Confirm");
 assert.ok(ui.includes('everyAnswer.filter(a=>a.status!=="REFUSED")'),"a refused answer is never the claim's answer");
 assert.ok(ui.includes('cv.status==="ACTIVE"||cv.status==="ENDED"'));
 for(const k of ["refuseTitle","refuseInfo","refuseWho","refusedBefore","insurerPart","recordedAmount"]){assert.ok(claimWord(k,"en"));assert.notEqual(claimWord(k,"fr"),claimWord(k,"en"),k);}
 assert.match(insuranceRefusal("invalid_service_date","fr"),/date de la prestation/);assert.match(insuranceRefusal("coverage_not_active","en"),/service date/);
 assert.equal(insuranceCodeLabel("REFUSED","fr"),"Refusée");
});
test("a journal file that billing cut at its limit is never saved as the whole journal",async()=>{
 const {EXPORT_LINES,exportIsCut,exportCutText}=await import("../apps/web/lib/billing-and-cashier/ledger-export.ts");
 const service=read("services/operations-core/src/main/java/org/medicuria/operations/billing/LedgerReportService.java"),books=read(root+"components/billing-and-cashier/cx/Books.tsx");
 // Older and newer services: the limit is this one, or one line more to tell a cut list.
 assert.match(service,new RegExp("LIMIT ("+EXPORT_LINES+"|"+(EXPORT_LINES+1)+")\\b"));
 assert.ok(exportIsCut(10,true),"billing said it left lines out");assert.ok(!exportIsCut(EXPORT_LINES,false),"exactly full and whole");
 assert.ok(!exportIsCut(EXPORT_LINES-1));assert.ok(exportIsCut(EXPORT_LINES));assert.notEqual(exportCutText("fr"),exportCutText("en"));
 const at=books.indexOf("exportIsCut(items.length,r.data?.truncated)");assert.ok(at>0&&at<books.indexOf("ledger-export-\""),"checked before the file is made");
});
test("the money an insurer paid leaves the insurance desk as a figure with its bank reference",async()=>{
 const connect=read(root+"components/drawn-support/register/connect-insurance.ts"),words=read(root+"components/drawn-support/register/text.ts"),{insuranceRefusal}=await import("../apps/web/lib/insurance/settings.ts");
 assert.ok(connect.includes('step==="a1"?[PAID,BANK_REF]:step==="a0"?[PAID_ALL,BANK_REF]:[]'),"both answers ask for it");
 assert.ok(connect.includes("{amountMinor:m.amountMinor,currency:m.currency}),...(ref?{paymentRef:ref}:{})"),"and send it, not only in the note");
 for(const c of ["claim_not_joined","claim_visit_not_found","claim_is_on_claims_page","insurer_share_not_on_bill","paid_more_than_claimed","payment_already_in_billing","billing_ledger_unavailable"]){
  assert.match(words,new RegExp("^ "+c+':\\{en:"[^"]{20,}",fr:"[^"]{20,}"\\}',"m"),c);}
 assert.match(insuranceRefusal("payment_already_in_billing","en"),/same reference and amount/);assert.match(insuranceRefusal("payment_already_in_billing","fr"),/même référence/);
});
test("a claim above what the insurer agreed to is told with both figures",async()=>{
 const {overAgreementText:t}=await import("../apps/web/lib/insurance/settings.ts"),m=n=>n+" F";
 assert.match(t({kind:"OVER_AGREED_AMOUNT",claimed:5000,agreed:3000},"en",m),/5000 F claimed, 3000 F agreed/);
 assert.match(t({kind:"OVER_AGREED_QUANTITY",claimed:5,agreed:3},"fr",m),/5 demandés, 3 accordés/);
 assert.equal(t({kind:"CODE_NOT_CONFIGURED"},"en",m),null);
});
test("a deposit can be taken off a bill, and the way is said when a cancellation is refused",async()=>{
 const {isAllowed}=await import("../apps/web/lib/billing-and-cashier/proxy-policy.ts"),{REFUSALS}=await import(new URL("../"+root+"components/billing-and-cashier/cx/refusal-words.ts",import.meta.url));
 const id="10000000-0000-4000-8000-000000000001";
 assert.ok(isAllowed("POST","deposit-applications/"+id+"/release")&&isAllowed("GET","deposits/"+id+"/applications")&&isAllowed("GET","ledger/checks"));
 assert.ok(!isAllowed("GET","deposit-applications/"+id+"/release"));
 assert.match(REFUSALS.invoice_has_used_deposit[0],/Take the deposit off this bill/);assert.match(REFUSALS.invoice_has_used_deposit[1],/Retirer le dépôt de cette facture/);
 const ui=read(root+"components/billing-and-cashier/cx/ReceiptsRefunds.tsx"),books=read(root+"components/billing-and-cashier/cx/Books.tsx");
 assert.ok(ui.includes("<DepositUses "));assert.ok(books.includes("<BooksToCheck/>"));
});
test("insurance evidence: the clerk chooses the file and its SHA-256 is computed on the server, never typed or made up", () => {
 const ui=read(root+"components/billing-and-cashier/cx/Insurance.tsx");
 const route=read(root+"app/api/insurance/evidence-digest/route.ts");
 assert.ok(!ui.includes("sha256Hex"),"no digest is generated from a reference and the clock");
 assert.ok(ui.includes('type:"file"')&&ui.includes("digestEvidence(f)"),"every evidence step uses the file field");
 assert.ok(route.includes('createHash("sha256")')&&route.includes('moduleAuthorized("M20"')&&route.includes("opsCheckCsrf")&&route.includes("opsCheckOrigin")&&route.includes("serviceBearer"),"server hashing behind the same session, CSRF and release gate as the proxy");
 assert.ok(route.includes("EVIDENCE_MAX_BYTES")&&!/writeFile|fs\./.test(route),"bounded and not kept");
});

test("insurance writes keep one idempotency key per intent: reused on retry, new after success or changed inputs",()=>{
 const client=read(root+"lib/insurance/client.ts");
 assert.ok(!client.includes("crypto.randomUUID()"),"no fresh key per click");
 assert.ok(client.includes("intents.keyFor(intent)")&&client.includes("intents.settle(intent)"));
 assert.ok(/if\(res\.ok\)\{if\(intent\)intents\.settle\(intent\)/.test(client),"the key is released only after the server confirms");
 assert.ok(!/Idempotency-Key|randomUUID/.test(read(root+"components/billing-and-cashier/cx/Insurance.tsx")),"the page leaves the key to the client");
});
