// M33 grant sync, optional clinical lane (V208/R208): a revoked or expired feed row closes the person's clinical ward and authority grants.
// Fake pg clients record every statement; the database half is proven by M33RevocationClosesGrantsPgIntegrationTest on PostgreSQL 18.6.
import test from "node:test";
import assert from "node:assert/strict";
import {syncWorkforceGrantFeed} from "../services/identity/sync/workforce_grant_feed_sync.mjs";

const cell="11111111-1111-4111-8111-111111111111",fac="22222222-2222-4222-8222-222222222222";
const row=(actor,active,validUntil)=>({cell_id:cell,facility_id:fac,actor_id:actor,grant_revision:"3",permissions:["m04:admit"],active,
 shift_from:"2026-12-01T00:00:00Z",shift_until:"2026-12-31T00:00:00Z",valid_until:validUntil,approved_by:"33333333-3333-4333-8333-333333333333",source_ref:"m33",reviewed_at:"2026-12-03T08:00:00Z"});
const revoked="44444444-4444-4444-8444-444444444444",expired="55555555-5555-4555-8555-555555555555",live="66666666-6666-4666-8666-666666666666";
function client(answer){
 const seen=[];
 return {seen,async query(text,values){seen.push({text,values});return answer(text,values);}};
}
const feed=()=>client(t=>/FROM medicuria_identity/.test(t)?{rows:[row(revoked,false,"2027-01-01T00:00:00Z"),row(expired,true,"2026-12-02T00:00:00Z"),row(live,true,"2027-01-01T00:00:00Z")]}:{rows:[]});
const writer=()=>client(t=>/apply_workforce_grant_feed_row/.test(t)?{rows:[{applied:true}]}:/count\(\*\)/.test(t)?{rows:[{n:0}]}:{rows:[]});

test("a revoked or expired grant closes the clinical grants of that person only",async()=>{
 const clinical=client(t=>/close_clinical_grants/.test(t)?{rows:[{closed:2}]}:{rows:[]});
 const total=await syncWorkforceGrantFeed({feedClient:feed(),writerClient:writer(),clinicalClient:clinical,cells:[cell],now:()=>Date.parse("2026-12-03T09:00:00Z")});
 assert.equal(total.clinicalClosed,4);
 const calls=clinical.seen.filter(q=>/close_clinical_grants/.test(q.text));
 assert.deepEqual(calls.map(q=>q.values[1]),[revoked,expired],"the live grant is not touched");
 assert.deepEqual(calls[0].values,[fac,revoked,"33333333-3333-4333-8333-333333333333","2026-12-03T08:00:00Z"],"the M33 decision maker and time are recorded");
 assert.equal(calls[1].values[3],"2026-12-02T00:00:00Z","an expired grant closes at its end");
 assert.ok(clinical.seen.some(q=>q.text==="SET LOCAL ROLE medicuria_clinical_grant_sync"),"the lane role, never the clinical runtime");
 assert.ok(clinical.seen.some(q=>/set_config/.test(q.text)&&q.values[0]==="app.facility_id"&&q.values[1]===fac));
});

test("a job grant that ran out waits for the identity service: one of two jobs may go on",async()=>{
 const rows=[{...row(expired,true,"2026-12-02T00:00:00Z"),source_ref:"job-assignment:"+expired},{...row(revoked,false,"2026-12-02T00:00:00Z"),source_ref:"job-assignment:"+revoked}];
 const clinical=client(t=>/close_clinical_grants/.test(t)?{rows:[{closed:1}]}:{rows:[]});
 await syncWorkforceGrantFeed({feedClient:client(t=>/FROM medicuria_identity/.test(t)?{rows}:{rows:[]}),writerClient:writer(),clinicalClient:clinical,cells:[cell],now:()=>Date.parse("2026-12-03T09:00:00Z")});
 assert.deepEqual(clinical.seen.filter(q=>/close_clinical_grants/.test(q.text)).map(q=>q.values[1]),[revoked]);
});

test("without the clinical lane the pass is unchanged, and a clinical failure fails the pass",async()=>{
 assert.deepEqual(await syncWorkforceGrantFeed({feedClient:feed(),writerClient:writer(),cells:[cell]}),{read:3,applied:3,skipped:0});
 const broken=client(t=>{if(/close_clinical_grants/.test(t)){const e=new Error("x");e.code="42501";throw e;}return {rows:[]};});
 await assert.rejects(()=>syncWorkforceGrantFeed({feedClient:feed(),writerClient:writer(),clinicalClient:broken,cells:[cell]}),/clinical_write_failed:42501/);
 const same=writer();
 await assert.rejects(()=>syncWorkforceGrantFeed({feedClient:feed(),writerClient:same,clinicalClient:same,cells:[cell]}),/distinct_clinical_client_required/);
});

test("rows with the kept source stay as they are; the same feed still reaches everybody else",async()=>{
 const seen=[];
 // Operations holds the synthetic roster's own row for "live", at another revision and with other rights than the feed.
 const ops={async query(text,values){seen.push({text,values});
  if(/source_ref=\$3/.test(text))return {rows:values[2]==="SEED"?[{actor_id:live}]:[]};
  if(/apply_workforce_grant_feed_row/.test(text))return {rows:[{applied:true}]};
  if(/count\(\*\)/.test(text))return {rows:[{n:0}]};
  if(/grant_revision::text/.test(text))return {rows:[{actor_id:live,grant_revision:"9",active:true}]};
  return {rows:[]};}};
 assert.deepEqual(await syncWorkforceGrantFeed({feedClient:feed(),writerClient:ops,cells:[cell],keepSourceRef:"SEED"}),{read:3,applied:2,skipped:1});
 assert.deepEqual(seen.filter(q=>/apply_workforce/.test(q.text)).map(q=>q.values[2]),[revoked,expired],"a revocation always passes");
 await assert.rejects(()=>syncWorkforceGrantFeed({feedClient:feed(),writerClient:ops,cells:[cell]}),/feed_behind_operations/,"without the setting nothing changes");
 // A kept person whose feed row has ended keeps the clinical entries too, as operations keeps their row.
 const ended=client(t=>/FROM medicuria_identity/.test(t)?{rows:[row(live,false,"2027-01-01T00:00:00Z"),row(revoked,false,"2027-01-01T00:00:00Z")]}:{rows:[]});
 const clinical=client(t=>/close_clinical_grants/.test(t)?{rows:[{closed:1}]}:{rows:[]});
 await syncWorkforceGrantFeed({feedClient:ended,writerClient:ops,clinicalClient:clinical,cells:[cell],keepSourceRef:"SEED"});
 assert.deepEqual(clinical.seen.filter(q=>/close_clinical_grants/.test(q.text)).map(q=>q.values[1]),[revoked]);
});

// V1323: who holds which job, for the urgent alerts to hospital management.
test("the pass copies the job holders per facility; an installation without the table is reported and keeps its grants",async()=>{
 const holder={actor_id:live,profile_code:"JOB_HOSPITAL_DIRECTOR",ends_at:"2027-01-01 00:00:00+00"};
 const feedWithJobs=client(t=>/staff_assignments/.test(t)?{rows:[holder]}:/workforce_grants_feed/.test(t)?{rows:[row(live,true,"2027-01-01T00:00:00Z")]}:{rows:[]});
 const ops=answer=>client(t=>/apply_staff_job_holders/.test(t)?answer():/apply_workforce_grant_feed_row/.test(t)?{rows:[{applied:true}]}:/count\(\*\)/.test(t)?{rows:[{n:0}]}:{rows:[]});
 const said=[],run=o=>syncWorkforceGrantFeed({feedClient:feedWithJobs,writerClient:o,cells:[cell],onJobHolders:(f,r)=>said.push([f,r])});
 const good=ops(()=>({rows:[{changed:1}]}));
 assert.deepEqual(await run(good),{read:1,applied:1,skipped:0});
 assert.deepEqual(good.seen.find(q=>/apply_staff_job_holders/.test(q.text)).values,[cell,fac,JSON.stringify([holder])]);
 assert.match(feedWithJobs.seen.find(q=>/staff_assignments/.test(q.text)).text,/status='ACTIVE' AND starts_at<=clock_timestamp\(\) AND ends_at>clock_timestamp\(\)/);
 // who stands in for the director goes with the jobs; somebody who already has the job is named once
 const standIn={actor_id:"33333333-3333-4333-8333-333333333399",profile_code:"JOB_STAND_IN_PURCHASES",ends_at:"2027-01-01 00:00:00+00"};
 const both=client(t=>/to_regprocedure/.test(t)?{rows:[{known:true}]}:/stand_in_holders/.test(t)?{rows:[standIn,holder]}:/staff_assignments/.test(t)?{rows:[holder]}:/workforce_grants_feed/.test(t)?{rows:[row(live,true,"2027-01-01T00:00:00Z")]}:{rows:[]});
 const named=ops(()=>({rows:[{changed:2}]}));
 await syncWorkforceGrantFeed({feedClient:both,writerClient:named,cells:[cell]});
 assert.deepEqual(named.seen.find(q=>/apply_staff_job_holders/.test(q.text)).values,[cell,fac,JSON.stringify([holder,standIn])]);
 const fails=code=>ops(()=>{throw Object.assign(new Error("x"),{code});});
 assert.deepEqual(await run(fails("42883")),{read:1,applied:1,skipped:0},"older operations database: the grants still pass");
 assert.deepEqual(said,[[fac,{changed:1}],[fac,{skipped:"42883"}]]);
 await assert.rejects(()=>run(fails("57014")),/job_holders_failed:57014/);
});
