/**
 * M33 sync job contract: medicuria_identity.workforce_grants_feed -> medicuria_operations.workforce_grants.
 * Two DISTINCT authorities, never one connection:
 *   feedClient   : session as medicuria_identity_grant_feed_reader (read-only, identity DB)
 *   writerClient : session as medicuria_operations_grant_sync       (operations DB)
 * Clients are injected (pg-compatible: query(text,values)). The job takes an explicit cell
 * list; it never discovers cells, and never uses the operations runtime role.
 * Idempotent and monotonic: stale/replayed revisions are no-ops. Revocations propagate as
 * active=false rows. Rows are never deleted.
 * One facility that fails does not stop the others: every facility is tried, then the pass fails.
 * The pass also fails when operations already holds a higher revision than the feed (a stale or restored
 * feed), because a later revocation would then be ignored as "not newer". Active operations rows the feed
 * does not know are only counted (onUnfed): an operator may have seeded a service principal. deactivateUnfed
 * also marks them inactive, and keeps the revision so that later M33 revisions are not blocked further.
 * keepSourceRef: rows that somebody else writes on purpose (the synthetic stack's persona roster) are recognised by their exact source_ref in
 * operations and left as they are; every other person of the feed is synchronised as usual. Off (null) in production.
 * A row with the same revision as the feed but other authority fails the pass (feed_revision_conflict):
 * apply_workforce_grant_feed_row treats it as a replay and would silently ignore the M33 decision.
 */
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const FEED_COLUMNS=Object.freeze(["cell_id","facility_id","actor_id","grant_revision","permissions","active",
 "shift_from","shift_until","valid_until","approved_by","source_ref","reviewed_at"]);
// Same revision, other authority. source_ref, approved_by and reviewed_at do not change what a person may do.
const CONFLICTS=`SELECT count(*)::int AS n FROM jsonb_to_recordset($3::jsonb)
  AS f(actor_id uuid,grant_revision bigint,permissions text[],active boolean,shift_from timestamptz,shift_until timestamptz,valid_until timestamptz)
  JOIN medicuria_operations.workforce_grants w ON w.cell_id=$1 AND w.facility_id=$2 AND w.actor_id=f.actor_id AND w.grant_revision=f.grant_revision
  WHERE (w.permissions,w.active,w.shift_from,w.shift_until,w.valid_until) IS DISTINCT FROM (f.permissions,f.active,f.shift_from,f.shift_until,f.valid_until)`;
const guc=(c,k,v)=>c.query("SELECT set_config($1,$2,true)",[k,v]);
async function inTx(client,role,fn){
 await client.query("BEGIN");
 try{
  await client.query("SET LOCAL ROLE "+role);
  const out=await fn();
  await client.query("COMMIT");
  return out;
 }catch(e){try{await client.query("ROLLBACK");}catch{}throw e;}
}
/**
 * Optional clinical lane (V208/R208): a revoked or expired grant also closes the person's M04 ward grants and M05 professional authority grants in
 * clinical-core, as medicuria_clinical_grant_sync. Closing is one-way and repeat-safe; the M33 person who decided the revision is recorded as revoker.
 */
async function closeClinical(clinicalClient,fac,list,now){
 let closed=0;
 // A job grant that ran out is still active in the feed: one of two jobs may have ended. The identity service builds it again or closes it
 // (renew_ended_access), so only its answer counts here. Closing the wards on the date alone would take them from somebody who still works.
 const gone=list.filter(g=>!g.active||(Date.parse(g.valid_until)<=now&&!String(g.source_ref).startsWith("job-assignment:")));
 if(!gone.length)return 0;
 await inTx(clinicalClient,"medicuria_clinical_grant_sync",async()=>{
  await guc(clinicalClient,"app.facility_id",fac);
  for(const g of gone){
   const r=await clinicalClient.query("SELECT close_clinical_grants_after_m33_revocation($1,$2,$3,$4) AS closed",[fac,g.actor_id,g.approved_by,g.active?g.valid_until:(g.reviewed_at??new Date(now).toISOString())]);
   closed+=Number(r.rows[0].closed);
  }
 });
 return closed;
}
/** Who stands in for the hospital director now (director_stand_in_v1.sql), beside the jobs. None while that file is not installed. */
async function standIns(feedClient,cell,fac,jobs){
 const known=await feedClient.query("SELECT to_regprocedure('medicuria_identity.stand_in_holders(uuid,uuid)') IS NOT NULL AS known");
 if(known.rows[0]?.known!==true)return [];
 return (await feedClient.query("SELECT actor_id,profile_code,ends_at::text AS ends_at FROM medicuria_identity.stand_in_holders($1,$2)",[cell,fac])).rows
  .filter(r=>!jobs.some(j=>j.actor_id===r.actor_id&&j.profile_code===r.profile_code));
}
/**
 * Who holds which job now (staff_assignments, approved and running) -> medicuria_operations.staff_job_holders, so that urgent alerts reach the
 * holders of the hospital's chosen jobs. Its own transactions: nothing here can undo or stop the grants. An installation where the two scripts
 * (staff_job_holders_feed_v1.sql, operations_staff_job_holders_sync_v1.sql) are not applied yet is reported, not failed.
 */
async function syncJobHolders(feedClient,writerClient,cell,fac){
 const rows=await inTx(feedClient,"medicuria_identity_grant_feed_reader",async()=>{
  await guc(feedClient,"medicuria.cell",cell);
  await guc(feedClient,"medicuria.facility",fac);
  const jobs=(await feedClient.query("SELECT actor_id,profile_code,max(ends_at)::text AS ends_at FROM medicuria_identity.staff_assignments WHERE cell_id=$1 AND facility_id=$2 AND status='ACTIVE' AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp() GROUP BY actor_id,profile_code",[cell,fac])).rows;
  return jobs.concat(await standIns(feedClient,cell,fac,jobs));
 });
 return inTx(writerClient,"medicuria_operations_grant_sync",async()=>{
  await guc(writerClient,"medicuria.cell",cell);
  await guc(writerClient,"medicuria.facility",fac);
  return Number((await writerClient.query("SELECT medicuria_operations.apply_staff_job_holders($1,$2,$3::jsonb) AS changed",[cell,fac,JSON.stringify(rows)])).rows[0]?.changed??0);
 });
}
/**
 * Which jobs the hospital picked for each decision of operations (facility_settings, V1940 and V1941) -> medicuria_identity.picked_jobs, so that the
 * page that ends a job can say what is left without anybody, and the administrators are told. The setting stays in operations. Its own
 * transactions, as above.
 */
async function syncPickedJobs(feedClient,writerClient,cell,fac){
 // Inside a transaction: the login itself has no right to look into the schema.
 const known=await inTx(feedClient,"medicuria_identity_grant_feed_reader",()=>feedClient.query("SELECT to_regprocedure('medicuria_identity.note_picked_jobs(uuid,uuid,text,jsonb)') IS NOT NULL AS known"));
 if(known.rows[0]?.known!==true)return;
 const rows=await inTx(writerClient,"medicuria_operations_grant_sync",async()=>{
  await guc(writerClient,"medicuria.cell",cell);
  await guc(writerClient,"medicuria.facility",fac);
  return (await writerClient.query("SELECT setting_key,value #>> '{}' AS jobs FROM medicuria_operations.facility_settings WHERE cell_id=$1 AND facility_id=$2",[cell,fac])).rows;
 });
 // As decision_job_words (V1940): a text that lost its form counts as the shipped one, by right.
 const words=v=>/^(BY_RIGHT|JOB_[A-Z_]{2,44})(,(BY_RIGHT|JOB_[A-Z_]{2,44}))*$/.test(v??"")?v.split(","):["BY_RIGHT"];
 const picks=Object.fromEntries(rows.map(r=>[r.setting_key,words(r.jobs)]));
 await inTx(feedClient,"medicuria_identity_grant_feed_reader",async()=>{
  await guc(feedClient,"medicuria.cell",cell);
  await guc(feedClient,"medicuria.facility",fac);
  await feedClient.query("SELECT medicuria_identity.note_picked_jobs($1,$2,'OPERATIONS',$3::jsonb)",[cell,fac,JSON.stringify(picks)]);
 });
}
const NOT_INSTALLED=["42P01","42501","42883"]; // no such table, not allowed yet, no such function
export async function syncWorkforceGrantFeed({feedClient,writerClient,clinicalClient=null,cells,onUnfed=()=>{},onJobHolders=()=>{},deactivateUnfed=false,keepSourceRef=null,now=Date.now}){
 if(!feedClient||!writerClient||feedClient===writerClient)throw new Error("distinct_feed_and_writer_clients_required");
 if(clinicalClient&&(clinicalClient===feedClient||clinicalClient===writerClient))throw new Error("distinct_clinical_client_required");
 if(!Array.isArray(cells)||!cells.length||!cells.every(c=>typeof c==="string"&&UUID.test(c)))
  throw new Error("explicit_cell_list_required");
 const total={read:0,applied:0,skipped:0,...(clinicalClient?{clinicalClosed:0}:{})};
 const failures=new Set();
 for(const cell of cells){
  const rows=await inTx(feedClient,"medicuria_identity_grant_feed_reader",async()=>{
   await guc(feedClient,"medicuria.cell",cell);
   const r=await feedClient.query("SELECT "+FEED_COLUMNS.map(c=>/_from$|_until$|_at$/.test(c)?c+"::text AS "+c:c).join(",")+" FROM medicuria_identity.workforce_grants_feed WHERE cell_id=$1 ORDER BY facility_id,actor_id",[cell]);
   return r.rows;
  });
  const byFac=new Map();
  for(const r of rows){if(!byFac.has(r.facility_id))byFac.set(r.facility_id,[]);byFac.get(r.facility_id).push(r);}
  for(const [fac,list] of byFac){
   let mine=[];   // the people this pass synchronises: without the kept roster; empty when operations could not be read, so nothing is closed then
   try{
    const {held,conflicts}=await inTx(writerClient,"medicuria_operations_grant_sync",async()=>{
     await guc(writerClient,"medicuria.cell",cell);
     await guc(writerClient,"medicuria.facility",fac);
     const kept=keepSourceRef===null?new Set():new Set((await writerClient.query("SELECT actor_id FROM medicuria_operations.workforce_grants WHERE cell_id=$1 AND facility_id=$2 AND source_ref=$3",[cell,fac,keepSourceRef])).rows.map(r=>r.actor_id));
     mine=list.filter(g=>!kept.has(g.actor_id));
     total.read+=list.length-mine.length;total.skipped+=list.length-mine.length;
     for(const g of mine){
      const r=await writerClient.query("SELECT medicuria_operations.apply_workforce_grant_feed_row($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) AS applied",
       [g.cell_id,g.facility_id,g.actor_id,g.grant_revision,g.permissions,g.active,g.shift_from,g.shift_until,g.valid_until,g.approved_by,g.source_ref,g.reviewed_at]);
      total.read++;
      if(r.rows[0].applied)total.applied++;else total.skipped++;
     }
     const held=(await writerClient.query("SELECT actor_id,grant_revision::text,active FROM medicuria_operations.workforce_grants WHERE cell_id=$1 AND facility_id=$2",[cell,fac])).rows.filter(h=>!kept.has(h.actor_id));
     const conflicts=(await writerClient.query(CONFLICTS,[cell,fac,JSON.stringify(mine)])).rows[0].n;
     return {held,conflicts};
    });
    const fed=new Map(list.map(g=>[g.actor_id,BigInt(g.grant_revision)]));
    const behind=held.some(h=>fed.has(h.actor_id)&&BigInt(h.grant_revision)>fed.get(h.actor_id));
    if(behind)failures.add("feed_behind_operations");
    if(conflicts)failures.add("feed_revision_conflict");
    const unfed=held.filter(h=>h.active&&!fed.has(h.actor_id)).map(h=>h.actor_id);
    // A feed that is behind may also have lost rows, so it is no basis for taking access away.
    const deactivate=deactivateUnfed&&!behind&&unfed.length>0;
    if(deactivate)await inTx(writerClient,"medicuria_operations_grant_sync",async()=>{
     await guc(writerClient,"medicuria.cell",cell);
     await guc(writerClient,"medicuria.facility",fac);
     await writerClient.query("UPDATE medicuria_operations.workforce_grants SET active=false,source_ref='m33-sync:not-in-feed',reviewed_at=clock_timestamp() WHERE cell_id=$1 AND facility_id=$2 AND actor_id=ANY($3::uuid[]) AND active",[cell,fac,unfed]);
    });
    if(unfed.length)onUnfed(fac,unfed.length,deactivate);
   }catch(e){failures.add("operations_write_failed:"+(/^[0-9A-Z]{5}$/.test(e?.code)?e.code:"connection"));}
   if(clinicalClient)try{total.clinicalClosed+=await closeClinical(clinicalClient,fac,mine,now());}
   catch(e){failures.add("clinical_write_failed:"+(/^[0-9A-Z]{5}$/.test(e?.code)?e.code:"connection"));}
  }
  // After the grants and revocations of every facility: who may do what always goes first.
  for(const fac of byFac.keys()){
   try{onJobHolders(fac,{changed:await syncJobHolders(feedClient,writerClient,cell,fac)});}
   catch(e){if(NOT_INSTALLED.includes(e?.code))onJobHolders(fac,{skipped:e.code});else failures.add("job_holders_failed:"+(/^[0-9A-Z]{5}$/.test(e?.code)?e.code:"connection"));}
   try{await syncPickedJobs(feedClient,writerClient,cell,fac);}
   catch(e){if(!NOT_INSTALLED.includes(e?.code))failures.add("picked_jobs_failed:"+(/^[0-9A-Z]{5}$/.test(e?.code)?e.code:"connection"));}
  }
 }
 if(failures.size)throw new Error([...failures].sort().join(","));
 return total;
}
