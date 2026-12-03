import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const ids=["M16-S01","M16-S02","M16-S03","M16-S04","M16-S05"];
test("M16 all canonical screens route to distinct bilingual workstations",()=>{
 const route=read(root+"app/workforce/referrals/[screen]/page.tsx");
 const ui=read(root+"components/referrals/ReferralWorkbench.tsx");
 const canon=JSON.parse(read("registers/canonical-screens.json"));
 assert.deepEqual(canon.screen_register.filter(r=>r.module==="M16").map(r=>r.id).sort(),ids);
 for(const id of ids){assert.ok(route.includes(id));assert.ok(ui.includes(id));}
 assert.ok(ui.includes("Français"));assert.ok(ui.includes("aria-current"));
 assert.ok(ui.includes("aria-live"));assert.ok(ui.includes("role=\"status\""));
});
test("M16 browser BFF is authenticated, CSRF protected, and origin pinned",()=>{
 const proxy=read(root+"app/api/referrals/proxy/[...segments]/route.ts");
 const policy=read(root+"lib/referrals/proxy-policy.ts");
 for(const required of ["opsConfig","opsCheckCsrf","opsCheckOrigin","Idempotency-Key",
   "Cache-Control",'redirect:"error"',"MEDICURIA_REFERRAL_API_ORIGIN"]){
  assert.ok(proxy.includes(required),required);
 }
 assert.ok(policy.includes("allowed")||policy.includes("policy"));
 assert.ok(!proxy.includes("localStorage"));
 assert.ok(!proxy.includes("MEDICURIA_PRIVACY_DB_PASSWORD"));
});
test("M16 client consumes live APIs and cannot synthesize operational records",()=>{
 const ui=read(root+"components/referrals/ReferralWorkbench.tsx");
 const client=read(root+"lib/referrals/client.ts");
 assert.ok(ui.includes('api<Row[]>("GET"')||ui.includes('api<History[]>("GET"'));
 assert.ok(ui.includes('"POST"'));
 assert.ok(client.includes('credentials:"same-origin"'));
 assert.ok(!ui.includes("mockData"));assert.ok(!ui.includes("fakePatient"));
});
const U="16200000-0000-4000-8000-000000000001";
test("M16 BFF allow-lists detail, page, links, escalations, ack and withdraw routes only",async()=>{
 const {validSegments,policy,upstreamRoute}=await import("../apps/web/lib/referrals/proxy-policy.ts");
 for(const r of ["list","page","detail/"+U,"history/"+U,"links/"+U,"escalations/"+U])assert.ok(policy("GET",r),r);
 for(const r of ["create","link/"+U,"escalate/"+U,"ack/"+U,"action/"+U+"/withdraw","action/"+U+"/cancel"])assert.ok(policy("POST",r),r);
 for(const r of ["detail/x","admin/"+U,"action/"+U+"/delete","ack/"+U+"/x","proofs"])assert.ok(!policy("POST",r)&&!policy("GET",r),r);
 assert.ok(!policy("GET","link/"+U));assert.ok(!policy("POST","detail/"+U));
 const b="/api/v1/referrals/";
 assert.equal(upstreamRoute("detail/"+U),b+U);
 assert.equal(upstreamRoute("page"),b+"page");
 assert.equal(upstreamRoute("links/"+U),b+U+"/links");
 assert.equal(upstreamRoute("link/"+U),b+U+"/links");
 assert.equal(upstreamRoute("escalate/"+U),b+U+"/escalations");
 assert.equal(upstreamRoute("escalations/"+U),b+U+"/escalations");
 assert.equal(upstreamRoute("ack/"+U),b+"escalations/"+U+"/acknowledge");
 assert.equal(upstreamRoute("action/"+U+"/withdraw"),b+U+"/withdraw");
 assert.equal(upstreamRoute("nope"),null);
 assert.ok(validSegments(["ack",U]));assert.ok(!validSegments(["a","b","c","d"]));assert.ok(!validSegments(["../x"]));
});
test("M16 BFF validates status, limit and cursor query with no pass-through",async()=>{
 const {scopedQuery}=await import("../apps/web/lib/referrals/proxy-policy.ts");
 const q=s=>scopedQuery("GET",new URLSearchParams(s));
 assert.equal(q("status=DRAFT&limit=50").get("status"),"DRAFT");
 assert.equal(q("limit=50").get("limit"),"50");
 assert.equal(q("after="+"A".repeat(30)).get("after"),"A".repeat(30));
 for(const bad of ["status=BOGUS","status=draft","limit=0","limit=101","after=short","after=a%20b","patient=1","status=DRAFT&status=SENT"])assert.equal(q(bad),null,bad);
 assert.equal(scopedQuery("POST",new URLSearchParams("status=DRAFT")),null);
 assert.equal(scopedQuery("POST",new URLSearchParams()).size,0);
});
test("M16 workbench wires detail, paging, status filter, links, escalations and withdraw bilingually",()=>{
 const ui=read(root+"components/referrals/ReferralWorkbench.tsx");
 for(const s of ['"GET","page"','"detail/"','"escalations/"','"link/"','"escalate/"','"ack/"','/withdraw','query.status=filter','Charger plus','Retirer la référence','Aucune escalade.','role="alert"','role="status"'])assert.ok(ui.includes(s),s);
 assert.ok(!ui.includes("proof_id")&&!ui.includes("consent_proof_id"));
});
test("M16 reject carries a mandatory reason and the workbench captures the UI/UX master fields",async()=>{
 const ui=read(root+"components/referrals/ReferralWorkbench.tsx");
 const {policy,upstreamRoute}=await import("../apps/web/lib/referrals/proxy-policy.ts");
 assert.match(ui,/"\/reject",\{expectedVersion:selected\.version,proofId:form\.transitionProofId,\s*reasonCode:form\.rejectReason/);
 assert.ok(ui.includes("!code.test(form.rejectReason)"));
 assert.ok(!ui.includes('action("reject"'),"reject may not use the reasonless generic action");
 for(const s of ["responseDeadline","urgency","capacityCode","transportCode","riskCodes","outstandingResultCodes","returnedAdviceSha256","attachments","Rouvrir en brouillon","Code du motif de refus"])assert.ok(ui.includes(s),s);
 assert.ok(policy("POST","action/"+U+"/reopen"));
 assert.equal(upstreamRoute("action/"+U+"/reopen"),"/api/v1/referrals/"+U+"/reopen");
});

test("M16: the loading and filter labels are localized, one language at a time",async()=>{
 const {readFileSync}=await import("node:fs");
 const src=readFileSync(new URL("../apps/web/components/referrals/ReferralWorkbench.tsx",import.meta.url),"utf8");
 for(const glued of ["Loading / Chargement","All / Tous"])assert.ok(!src.includes(glued),"no hard-coded bilingual label: "+glued);
 assert.match(src,/<p role="status">\{t\.loading\}<\/p>/,"the loading state uses the dictionary");
 for(const key of ["loading","all"]){
  assert.match(src,new RegExp(' en:\\{language:"Language",refresh:"Refresh",[^\\n]*\\b'+key+':"'),"English defines "+key);
  assert.match(src,new RegExp(' fr:\\{language:"Langue",refresh:"Actualiser",[^\\n]*\\b'+key+':"'),"French defines "+key);
 }
});
