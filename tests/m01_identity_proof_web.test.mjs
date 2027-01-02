/**
 * Undoing a patient merge and proving an identity: only the documented addresses, the person approves exactly what they read, and the
 * signed proof never reaches the page.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {policy,upstreamRoute} from "../apps/web/lib/registry/proxy-policy.ts";
import {allowed} from "../apps/web/lib/scheduling/proxy-policy.ts";
const id="0f0e0d0c-1111-4222-8333-444455556666",base="/api/v1/clinical/patients";
const read=p=>readFileSync("apps/web/components/"+p,"utf8");

test("reversal, provisional and proof routes reach only their documented upstream path and method",()=>{
 const routes=[["GET","unmerge-preview/"+id,`/${id}/unmerge-preview`],["GET","reversal-items","/reversal-items"],
  ["POST","reversal-proposal/"+id,`/reversal-items/${id}/proposal`],["POST","reversal-decision/"+id,`/reversal-items/${id}/decision`],
  ["POST","identity-proof/"+id,`/${id}/identity-proofs`],["POST","provisional-reason/"+id,`/${id}/provisional-reason`]];
 for(const [method,route,path] of routes){
  assert.ok(policy(method,route),route);assert.ok(!policy(method==="GET"?"POST":"GET",route),route);assert.equal(upstreamRoute(route),base+path);
 }
 for(const m of ["GET","POST"])assert.ok(policy(m,"identity-proof-settings"));
 assert.equal(upstreamRoute("identity-proof-settings"),base+"/identity-proof-settings");
 // Read by everybody who works the list; the POST puts nameless emergency patients from before on it.
 for(const m of ["GET","POST"])assert.ok(policy(m,"provisional-worklist"));
 assert.equal(upstreamRoute("provisional-worklist"),base+"/provisional-worklist");
 assert.ok(!policy("POST","identity-proof/x"));
 assert.ok(allowed("POST","patient-proofs"));assert.ok(!allowed("GET","patient-proofs"));assert.ok(!allowed("POST","patient-proofs/"+id));
});
test("a reversal sends the digest of the effect that was read, for the proposal and for the approval",()=>{
 const s=read("registry/MergeGovernance.tsx");
 assert.match(s,/evidenceRef:proof,impactDigest\}/);
 assert.match(s,/kind==="unmerge"&&approve&&!impactDigest/);
 assert.match(s,/stale_impact_preview/);
});
test("the signed proof is never shown or stored in the browser",()=>{
 const s=read("registry/IdentityProofIssue.tsx");
 assert.ok(!/localStorage|sessionStorage|console\./.test(s));
 assert.equal(s.split("p.data.token").length,2);
});
test("every new English text has a French one",()=>{
 const keys=(s,from,to)=>[...s.slice(s.indexOf(from),s.indexOf(to)).matchAll(/(?<=[{, ])([A-Za-z_]+):(?=["{])(?!",)/g)].map(x=>x[1]).sort();
 for(const f of ["registry/IdentityProofIssue.tsx","registry/ProvisionalIdentity.tsx","registry/IdentityProofSettings.tsx","registry/MergeReversal.tsx","registry/MergeGovernance.tsx"]){
  const s=read(f),en=keys(s,"\n en:{","\n fr:{").filter(k=>k!=="en"),fr=keys(s,"\n fr:{","\n} as const").filter(k=>k!=="fr");
  assert.ok(en.length>5,f);assert.deepEqual(fr,en,f);
 }
});

test("every record type a merge reversal can list has an English and a French name on the screen",()=>{
 const java=readFileSync("services/clinical-core/src/main/java/org/medicuria/registration/PatientMergeReversal.java","utf8");
 const records=java.slice(java.indexOf("static final List<Source> RECORDS"),java.indexOf("static final Set<String> NOT_RECORDS"));
 const tables=[...records.matchAll(/new Source\("([a-z0-9_]+)"/g)].map(m=>m[1]);
 assert.ok(tables.length>=30,"the record list was read");
 const screen=read("registry/MergeReversal.tsx");const names=screen.slice(screen.indexOf("export const RECORD_TYPES"),screen.indexOf("const SERVICES"));
 const unnamed=tables.filter(t=>!new RegExp("[{, \\n]"+t+":\\[\"[^\"]+\",\"[^\"]+\"\\]").test(names));
 assert.deepEqual(unnamed,[],"a reviewer would see the table name instead of a record name");
});
