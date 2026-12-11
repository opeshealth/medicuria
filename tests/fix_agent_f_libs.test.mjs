// Unit tests for the governed lists, referral digest resolution, scheduling day window and ADT worklist routes added by fix agent F.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolveCreate,resolveClose,noteDigest,DOCUMENT_KINDS} from "../apps/web/lib/referrals/summary-digest.mjs";
import {REFERRAL_REASONS,isReferralReason,referralReasonLabel,DOCUMENT_KIND_LABELS} from "../apps/web/lib/referrals/reason-codes.ts";
import {CHANGE_REASONS,MERGE_DECISION_REASONS,EVIDENCE_KINDS,evidenceRef,inList} from "../apps/web/lib/registry/governed-codes.ts";
import {NURSING_REASONS,isNursingReason} from "../apps/web/lib/nursing/reason-codes.ts";
import {policy as bedsPolicy,upstreamRoute as bedsUpstream,validSegments as bedsSegments} from "../apps/web/lib/beds/proxy-policy.ts";
import {scopedQuery,requestQuery} from "../apps/web/lib/scheduling/proxy-policy.ts";
import {BLOCK_REASONS,CLOSURE_REASONS,reasonLabel} from "../apps/web/lib/scheduling/reason-codes.ts";
import {TRANSPORT_MODES} from "../apps/web/lib/referrals/reason-codes.ts";

const P="11111111-1111-4111-8111-111111111111",E="22222222-2222-4222-8222-222222222222",N1="33333333-3333-4333-8333-333333333333",N2="44444444-4444-4444-8444-444444444444";
const note=(id,status="SIGNED")=>({id,status,title:"Synthetic",body:"synthetic body",sections:{b:"2",a:"1"},signer:"x",signedAt:"2026-01-01T00:00:00Z"});
const reader=(notes)=>async(patientId,encounterId,noteId)=>notes[noteId]?{status:200,body:{patientId,encounterId,data:notes[noteId]}}:{status:404,body:null};

test("referral create: digests are computed on the server from signed notes",async()=>{
 const r=await resolveCreate({patientRef:P,reasonCode:"SPECIALIST_REVIEW",summary:{encounterId:E,noteId:N1},documents:[{encounterId:E,noteId:N2,kindCode:"RESULTS_SUMMARY"}]},reader({[N1]:note(N1),[N2]:note(N2,"AMENDED")}));
 assert.equal(r.error,undefined);
 assert.equal(r.body.summarySha256,noteDigest(note(N1)));
 assert.equal(r.body.attachments.length,2);
 assert.equal(r.body.attachments[0].kindCode,"CLINICAL_SUMMARY");
 assert.ok(!("summary" in r.body)&&!("documents" in r.body));
 assert.match(r.body.summarySha256,/^[a-f0-9]{64}$/);
});
test("referral create: browser digests, unsigned notes, unknown kinds and duplicates are refused",async()=>{
 const read=reader({[N1]:note(N1),[N2]:note(N2,"DRAFT")});
 assert.equal((await resolveCreate({patientRef:P,summarySha256:"a".repeat(64),summary:{encounterId:E,noteId:N1}},read)).error,"digest_from_browser_refused");
 assert.equal((await resolveCreate({patientRef:P,summary:{encounterId:E,noteId:N2}},read)).error,"document_not_signed");
 assert.equal((await resolveCreate({patientRef:P,summary:{encounterId:E,noteId:N1},documents:[{encounterId:E,noteId:N1,kindCode:"OTHER_NOTE"}]},read)).error,"invalid_attachment");
 assert.equal((await resolveCreate({patientRef:P,summary:{encounterId:E,noteId:N1},documents:[{encounterId:E,noteId:N2,kindCode:"FREE_TEXT"}]},read)).error,"invalid_attachment");
 assert.equal((await resolveCreate({patientRef:P,summary:{encounterId:E,noteId:"44444444-0000-4000-8000-000000000000"}},read)).error,"document_not_found");
});
test("referral close: the returned advice digest comes from the server",async()=>{
 const r=await resolveClose({expectedVersion:3,proofId:null,returnedAdvice:{patientRef:P,encounterId:E,noteId:N1}},reader({[N1]:note(N1)}));
 assert.equal(r.body.returnedAdviceSha256,noteDigest(note(N1)));
 assert.equal((await resolveClose({returnedAdviceSha256:"b".repeat(64)},reader({}))).error,"digest_from_browser_refused");
});
test("referral reason and document kind lists are bilingual and code-shaped",()=>{
 for(const r of REFERRAL_REASONS){assert.match(r.code,/^[A-Z][A-Z0-9_]{1,63}$/);assert.ok(r.en&&r.fr);}
 assert.ok(isReferralReason("SPECIALIST_REVIEW"));assert.ok(!isReferralReason("anything"));
 assert.equal(referralReasonLabel("SECOND_OPINION","fr"),"Second avis");
 for(const k of DOCUMENT_KINDS)assert.ok(DOCUMENT_KIND_LABELS[k]?.en&&DOCUMENT_KIND_LABELS[k]?.fr,k);
});
test("registry and nursing governed lists are bilingual and evidence refs are structured",()=>{
 for(const list of [CHANGE_REASONS,MERGE_DECISION_REASONS,EVIDENCE_KINDS])for(const c of list){assert.match(c.code,/^[A-Z][A-Z0-9_]+$/);assert.ok(c.en&&c.fr);}
 assert.ok(inList(EVIDENCE_KINDS,"PASSPORT"));
 assert.equal(evidenceRef("PASSPORT","AB 123"),"PASSPORT:AB-123");
 assert.equal(evidenceRef("UNKNOWN","1"),null);
 assert.equal(evidenceRef("PASSPORT",""),null);
 for(const ctx of ["task","handover","plan"]){assert.ok(NURSING_REASONS[ctx].length>0);for(const r of NURSING_REASONS[ctx])assert.ok(r.en&&r.fr&&isNursingReason(ctx,r.code));}
 assert.ok(!isNursingReason("task","FREE_TEXT"));
});
test("beds proxy: pending ADT worklists map to the fixed awaiting filters only",()=>{
 assert.ok(bedsPolicy("GET","encounter-worklist-awaiting/admission"));
 assert.ok(bedsPolicy("GET","encounter-worklist-awaiting/transfer/"+N1));
 assert.ok(!bedsPolicy("GET","encounter-worklist-awaiting/discharge"));
 assert.ok(!bedsPolicy("POST","encounter-worklist-awaiting/admission"));
 assert.equal(bedsUpstream("encounter-worklist-awaiting/admission"),"/api/v1/clinical/encounters/worklist?awaiting=ADMISSION_APPROVAL");
 assert.equal(bedsUpstream("encounter-worklist-awaiting/transfer/"+N1),"/api/v1/clinical/encounters/worklist?awaiting=TRANSFER_ACCEPTANCE&after="+N1);
 assert.ok(bedsSegments(["encounter-worklist-awaiting","transfer",N1]));
});
test("scheduling proxy: the appointments day view keeps a bounded window",()=>{
 const q=s=>new URLSearchParams(s);
 assert.ok(scopedQuery("appointments/day",q("from=2026-12-08T00:00:00Z&to=2026-12-09T00:00:00Z")));
 assert.equal(scopedQuery("appointments/day",q("from=2026-12-08T00:00:00Z")),null);
 assert.equal(scopedQuery("appointments/day",q("from=2026-12-09T00:00:00Z&to=2026-12-08T00:00:00Z")),null);
 assert.equal(scopedQuery("appointments/day",q("from=2026-01-01T00:00:00Z&to=2026-03-01T00:00:00Z")),null);
 assert.equal(requestQuery("POST","appointments",q("x=1")),null);
});
test("detail panes are fenced against a changed selection",()=>{
 const rf=readFileSync(new URL("../apps/web/components/referrals/ReferralWorkbench.tsx",import.meta.url),"utf8");
 assert.ok(rf.includes("new AbortController()")&&rf.includes("detailFence.current.epoch!==epoch"));
 assert.ok(!rf.includes("summarySha256")&&!rf.includes("sha256Hex"),"no typed or browser-computed fingerprint");
 const sc=readFileSync(new URL("../apps/web/components/scheduling/SchedulingWorkbench.tsx",import.meta.url),"utf8");
 assert.ok(sc.includes("signal:abort.signal"));
 const rg=readFileSync(new URL("../apps/web/components/registry/RegistryWorkbench.tsx",import.meta.url),"utf8");
 assert.ok(rg.includes("epoch!==pickEpoch.current"));
});
test("scheduling reasons and referral transport modes are governed, bilingual and server-code shaped",()=>{
 for(const list of [BLOCK_REASONS,CLOSURE_REASONS,TRANSPORT_MODES])for(const r of list){assert.match(r.code,/^[A-Z][A-Z0-9_]{1,63}$/);assert.ok(r.en&&r.fr&&r.en!==r.fr||r.code==="CONTACT",r.code);}
 assert.equal(reasonLabel(BLOCK_REASONS,"MAINTENANCE","fr"),"Maintenance de l'équipement ou de la salle");
 assert.equal(reasonLabel(CLOSURE_REASONS,"LEGACY_CODE","en"),"Legacy code");
 assert.equal(reasonLabel(CLOSURE_REASONS,null,"en"),"—");
});
test("ward grant revoke, ward rounds and bed markers reach routes the clinical service serves",()=>{
 const java=readFileSync(new URL("../services/clinical-core/src/main/java/org/medicuria/facility/BedOccupancyHttpHandler.java",import.meta.url),"utf8");
 assert.ok(java.includes('wards/("+U+")/(rounds)|beds/("+U+")/(meta)'));
 assert.equal(bedsUpstream("rounds/"+N1),"/api/v1/clinical/wards/"+N1+"/rounds");
 assert.equal(bedsUpstream("bed-meta/"+N1),"/api/v1/clinical/beds/"+N1+"/meta");
 const adt=readFileSync(new URL("../apps/web/lib/adt-commands.mjs",import.meta.url),"utf8");
 assert.ok(adt.includes('"/api/v1/clinical/adt/staff-grants/"+v.grantId+"/revoke"'));
 const sql=readFileSync(new URL("../services/clinical-core/db/migration/V481__m04_ward_rounds_and_bed_markers.sql",import.meta.url),"utf8");
 for(const t of ["ward_rounds","ward_bed_markers"]){assert.ok(sql.includes("ALTER TABLE public."+t+" FORCE ROW LEVEL SECURITY"),t);}
 const r=readFileSync(new URL("../services/clinical-core/db/runtime-authority/R481__m04_ward_rounds_and_bed_markers_runtime_scope.sql",import.meta.url),"utf8");
 assert.ok(r.includes("recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid")&&r.includes("changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid"));
 assert.ok(!/GRANT[^;]*(UPDATE|DELETE)[^;]*ward_(rounds|bed_markers)/.test(r),"append-only: no update or delete grant");
});

// Wave 3: SY-14 shared stale banner, PA-08 roster routes, scheduling proxy closed to by-id reads the service does not serve.
import {isStale,STALE_CODES,STALE_TEXT} from "../apps/web/components/dashboards/kit/stale.ts";
import {policy as schedulingPolicy} from "../apps/web/lib/scheduling/proxy-policy.ts";

test("stale banner: 412 always, 409 only with a stale code; EN/FR text",()=>{
 assert.equal(isStale(412,null),true);
 assert.equal(isStale(409,"stale_version"),true);
 assert.equal(isStale(409,"stale_revision"),true);
 assert.equal(isStale(409,"slot_in_use"),false,"a business refusal stays a refusal");
 assert.equal(isStale(409,null),false);
 assert.equal(isStale(403,"stale_version"),false);
 assert.ok(STALE_CODES.includes("stale_merge_basis"));
 assert.match(STALE_TEXT.en,/latest version/);assert.match(STALE_TEXT.fr,/dernière version/);
 for(const f of ["components/scheduling/SchedulingWorkbench.tsx","components/scheduling/RosterPanel.tsx","components/referrals/ReferralWorkbench.tsx","components/triage/TriageCommandPanel.tsx",
  "components/triage/AcuityPolicyGovernance.tsx","components/beds/WardAdminPanel.tsx","components/registry/MergeGovernance.tsx","components/registry/MergeReversal.tsx"]){
  const src=readFileSync("apps/web/"+f,"utf8");
  assert.match(src,/<StaleBanner lang=\{lang\} show=\{stale\}\/>/,f);assert.match(src,/isStale\(/,f);
 }
});

test("PA-08 roster: reads and the staff link are proxied; shift ingest and revoke stay machine to machine",()=>{
 const id="0f6b2c3e-1a2b-4c3d-8e4f-5a6b7c8d9e0f";
 assert.ok(schedulingPolicy("GET","roster/shifts"));assert.ok(schedulingPolicy("GET","staff-resources"));assert.ok(schedulingPolicy("POST","staff-resources"));
 assert.ok(!schedulingPolicy("POST","roster/shifts"));assert.ok(!schedulingPolicy("POST","roster/shifts/"+id+"/revoke"));
 for(const r of ["slots/"+id,"waitlist/"+id,"resources/"+id])assert.ok(schedulingPolicy("GET",r),"served by scheduling-core: GET "+r);
 assert.ok(schedulingPolicy("POST","waitlist/"+id+"/cancel"),"served by scheduling-core");
 const panel=readFileSync("apps/web/components/scheduling/RosterPanel.tsx","utf8");
 assert.match(panel,/idempotencyKey=\(intents\.current\[intent\]\?\?=uuidV4\(\)\)/);
 assert.match(panel,/expectedVersion/);assert.doesNotMatch(panel,/"POST","roster\/shifts/);
 assert.match(readFileSync("apps/web/components/scheduling/SchedulingWorkbench.tsx","utf8"),/<RosterPanel lang=\{lang\}/);
});

test("BedBoard and AdtPanel announce through the shared queue event helper",()=>{
 for(const f of ["BedBoard","AdtPanel"]){
  const src=readFileSync("apps/web/components/beds/"+f+".tsx","utf8");
  assert.match(src,/announceQueueChanged\(\)/);assert.doesNotMatch(src,/new Event\("medicuria:m19-queue-changed"\)/);
 }
});
