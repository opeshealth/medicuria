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
 * does not know are only counted (onUnfed): an operator may have seeded a service principal.
 */
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const FEED_COLUMNS=Object.freeze(["cell_id","facility_id","actor_id","grant_revision","permissions","active",
 "shift_from","shift_until","valid_until","approved_by","source_ref","reviewed_at"]);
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
export async function syncWorkforceGrantFeed({feedClient,writerClient,cells,onUnfed=()=>{}}){
 if(!feedClient||!writerClient||feedClient===writerClient)throw new Error("distinct_feed_and_writer_clients_required");
 if(!Array.isArray(cells)||!cells.length||!cells.every(c=>typeof c==="string"&&UUID.test(c)))
  throw new Error("explicit_cell_list_required");
 const total={read:0,applied:0,skipped:0};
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
   try{
    const held=await inTx(writerClient,"medicuria_operations_grant_sync",async()=>{
     await guc(writerClient,"medicuria.cell",cell);
     await guc(writerClient,"medicuria.facility",fac);
     for(const g of list){
      const r=await writerClient.query("SELECT medicuria_operations.apply_workforce_grant_feed_row($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) AS applied",
       [g.cell_id,g.facility_id,g.actor_id,g.grant_revision,g.permissions,g.active,g.shift_from,g.shift_until,g.valid_until,g.approved_by,g.source_ref,g.reviewed_at]);
      total.read++;
      if(r.rows[0].applied)total.applied++;else total.skipped++;
     }
     return (await writerClient.query("SELECT actor_id,grant_revision::text,active FROM medicuria_operations.workforce_grants WHERE cell_id=$1 AND facility_id=$2",[cell,fac])).rows;
    });
    const fed=new Map(list.map(g=>[g.actor_id,BigInt(g.grant_revision)]));
    if(held.some(h=>fed.has(h.actor_id)&&BigInt(h.grant_revision)>fed.get(h.actor_id)))failures.add("feed_behind_operations");
    const unfed=held.filter(h=>h.active&&!fed.has(h.actor_id)).length;
    if(unfed)onUnfed(fac,unfed);
   }catch(e){failures.add("operations_write_failed:"+(/^[0-9A-Z]{5}$/.test(e?.code)?e.code:"connection"));}
  }
 }
 if(failures.size)throw new Error([...failures].sort().join(","));
 return total;
}
