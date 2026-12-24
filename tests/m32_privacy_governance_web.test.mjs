/**
 * Keeping periods, legal holds, erasure and disclosure lists: only allowed steps, asked first, and no staff number shown in the
 * disclosure list.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {isAllowed,safeQuery,safeSegments} from "../apps/web/lib/privacy/proxy-policy.ts";
import {gov,failureText} from "../apps/web/lib/privacy/strings.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const ID="12345678-1234-4234-8234-123456789abc";
const q=s=>new URLSearchParams(s);

test("proxy allow-list: governance collections are listable and creatable",()=>{
 for(const c of ["retention-policies","legal-holds","erasure-requests","directives","disclosures","cases"]){
  assert.equal(isAllowed("GET",c),true,c);
  assert.equal(isAllowed("POST",c),true,c);
 }
 assert.equal(isAllowed("GET","disclosure-accounting"),true);
 assert.equal(isAllowed("POST","disclosure-accounting"),false,"report is read-only");
});
test("proxy allow-list: only declared transitions per collection, with a UUID",()=>{
 const ok=["retention-policies/"+ID+"/activate","retention-policies/"+ID+"/retire","legal-holds/"+ID+"/release",
  "erasure-requests/"+ID+"/review","erasure-requests/"+ID+"/fulfil","directives/"+ID+"/verify",
  "directives/"+ID+"/activate","directives/"+ID+"/revoke","disclosures/"+ID+"/review","cases/"+ID+"/close"];
 for(const p of ok)assert.equal(isAllowed("POST",p),true,p);
 const bad=["retention-policies/"+ID+"/release","legal-holds/"+ID+"/activate","erasure-requests/"+ID+"/close",
  "cases/"+ID+"/review","disclosures/"+ID+"/close","directives/not-a-uuid/verify","legal-holds/"+ID,
  "retention-policies/"+ID+"/activate/extra","feed/authority","authorization/evaluate"];
 for(const p of bad)assert.equal(isAllowed("POST",p),false,p);
 assert.equal(isAllowed("GET","retention-policies/"+ID+"/activate"),false);
 assert.equal(isAllowed("GET","feed/authority"),false);
});
test("safeSegments bounds path shape",()=>{
 assert.equal(safeSegments(["legal-holds"]),true);
 assert.equal(safeSegments(["a","b","c","d"]),false);
 assert.equal(safeSegments(["..","x"]),false);
 assert.equal(safeSegments(["a b"]),false);
});
test("query allow-list: limit/offset/status on collections; strict on accounting",()=>{
 assert.equal(safeQuery("legal-holds",q("limit=26&offset=25&status=ACTIVE")).toString(),"limit=26&offset=25&status=ACTIVE");
 assert.equal(safeQuery("legal-holds",q("")).toString(),"");
 for(const bad of ["limit=0","limit=101","limit=abc","offset=-1","offset=100001","status=active","status=A%27%3B--","subject="+ID,"limit=1&limit=2","x=1"])
  assert.equal(safeQuery("erasure-requests",q(bad)),null,bad);
 assert.equal(safeQuery("disclosure-accounting",q("subject="+ID+"&limit=25&offset=50")).toString(),"subject="+ID+"&limit=25&offset=50");
 for(const bad of ["","subject=nope","limit=25","subject="+ID+"&status=ACTIVE","subject="+ID+"&limit=500","subject="+ID+"&subject="+ID])
  assert.equal(safeQuery("disclosure-accounting",q(bad)),null,bad);
 assert.equal(safeQuery("retention-policies/"+ID+"/retire",q("limit=1")),null);
});
test("EN and FR dictionaries have identical keys and no empty values",()=>{
 const flat=(o,pre="")=>Object.entries(o).flatMap(([k,v])=>typeof v==="object"?flat(v,pre+k+"."):[[pre+k,v]]);
 const en=flat(gov.en),fr=flat(gov.fr);
 assert.deepEqual(en.map(x=>x[0]).sort(),fr.map(x=>x[0]).sort());
 for(const [k,v] of [...en,...fr])assert.ok(String(v).trim().length>0,k);
 assert.match(failureText("fr","legal_hold_active"),/gel juridique/);
 assert.match(failureText("en","something_new"),/support code: something_new/);assert.match(failureText("fr","something_new"),/code d’assistance : something_new/);
});
test("governance UI: real wiring, confirmations, states, no placeholders",()=>{
 const ui=read("apps/web/components/privacy/GovernancePanels.tsx");
 for(const r of ['"retention-policies"','"legal-holds"','"erasure-requests"','"disclosure-accounting"',
  "/activate","/retire","/release","/review","/fulfil"])assert.ok(ui.includes(r),r);
 assert.ok(ui.includes("useConfirmDialog")&&ui.includes("patientName"),"kit confirmation dialog that names the patient");
 for(const m of ["retireConfirm","releaseConfirm","approveConfirm","fulfilConfirm"])assert.ok(ui.includes("message:t."+m)||ui.includes("+t."+m),m);
 for(const s of ["loading","empty","forbidden","signin","offline","error"])assert.ok(ui.includes('"'+s+'"'),s);
 assert.ok(ui.includes("<TabList")&&ui.includes("<TabPanel"),"status filters use the kit tabs (keyboard handling lives in the kit)");
 assert.ok(ui.includes("error={"),"errors are shown next to their fields");
 assert.ok(ui.includes("expectedVersion"));
 assert.ok(!/mockData|fakePatient|setInterval|localStorage|TODO/.test(ui));
 assert.ok(!ui.includes("clinicalDataIncluded:true"));
});
test("governance UI is mounted in the canonical M32 workbench",()=>{
 const wb=read("apps/web/components/privacy/PrivacyWorkbench.tsx");
 assert.ok(wb.includes('<TabList idPrefix="gov"'));
 assert.ok(wb.includes("<DisclosureAccounting"));
 for(const c of ["<ErasureRequests","<RetentionPolicies","<LegalHolds"])assert.ok(wb.includes(c),c);
 assert.ok(wb.includes("revokeConfirm")&&wb.includes("closeCaseConfirm"));
});
test("accounting screen never renders staff identifiers or reason text",()=>{
 const ui=read("apps/web/components/privacy/GovernancePanels.tsx");
 const part=ui.slice(ui.indexOf("export function DisclosureAccounting"));
 for(const forbidden of ["requester","reviewer","creator","actor","reason","directive_id"])
  assert.ok(!part.includes(forbidden),forbidden);
});
test("backend serves every route the proxy policy allows",()=>{
 const api=read("services/privacy-core/src/main/java/org/medicuria/privacy/PrivacyApi.java");
 for(const r of ["/disclosure-accounting","/retention-policies","/legal-holds","/erasure-requests",
  "/retention-policies/{id}/activate","/retention-policies/{id}/retire","/legal-holds/{id}/release",
  "/erasure-requests/{id}/review","/erasure-requests/{id}/fulfil"])assert.ok(api.includes('"'+r+'"'),r);
});
