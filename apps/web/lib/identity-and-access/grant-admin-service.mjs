/**
 * M33 grant-admin data service (server-only). Talks to the merged SECURITY DEFINER
 * functions in medicuria_identity. The pool is injected by the deployment (a distinct LOGIN
 * principal that may SET ROLE medicuria_identity_admin_runtime). Admin id and cell/facility
 * come ONLY from a verified session identity object, never from request data.
 */
const ROLE="medicuria_identity_admin_runtime";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export class GrantAdminError extends Error{
 constructor(code,status){super(code);this.name="GrantAdminError";this.code=code;this.status=status;}
}
const CODES=[
 ["SCOPE_DENIED",403,"scope_denied"],["AUTHORITY_DENIED",403,"authority_denied"],
 ["OWN_JOB_RIGHT_FORBIDDEN",403,"own_job_right_forbidden"],
 ["SELF_GRANT_FORBIDDEN",403,"self_grant_forbidden"],["MAKER_CHECKER_VIOLATION",403,"maker_checker_violation"],
 ["UNKNOWN_PERMISSION",422,"unknown_permission"],["IDEMPOTENCY_CONFLICT",409,"idempotency_conflict"],
 ["INVALID_TRANSITION",409,"invalid_transition"],["REQUEST_EXPIRED",409,"request_expired"],
 ["REQUEST_NOT_FOUND",404,"request_not_found"],["GRANT_NOT_FOUND",404,"grant_not_found"],
 ["REASON_REQUIRED",422,"reason_required"],["STALE_VERSION",409,"stale_version"],["administration_has_no_clinical_access",422,"administration_no_clinical"],["check constraint",422,"invalid_request"],
 ["invalid input",422,"invalid_request"],["violates",422,"invalid_request"],
];
export function mapDbError(e){
 if(e instanceof GrantAdminError)return e;
 const m=String(e?.message||"");
 for(const [needle,status,code] of CODES)if(m.includes(needle))return new GrantAdminError(code,status);
 return new GrantAdminError("grant_admin_unavailable",503);
}
function assertIdentity(id){
 if(!id||!UUID.test(id.adminId||"")||!UUID.test(id.cell||"")||!UUID.test(id.facility||""))
  throw new GrantAdminError("identity_denied",401);
}
/**
 * Access requests and grants in the identity database. Each call is one transaction under a restricted role, limited to the person's
 * facility. The database functions decide who may request, approve or revoke, and refuse a person who decides for themselves.
 */
export function createGrantAdminService({pool}){
 if(!pool||typeof pool.connect!=="function")throw new GrantAdminError("grant_admin_not_configured",503);
 async function tx(identity,fn){
  assertIdentity(identity);
  let client;
  try{client=await pool.connect();}catch{throw new GrantAdminError("grant_admin_unavailable",503);}
  try{
   await client.query("BEGIN");
   await client.query("SET LOCAL ROLE "+ROLE);
   await client.query("SELECT set_config('medicuria.cell',$1,true),set_config('medicuria.facility',$2,true)",
    [identity.cell,identity.facility]);
   const out=await fn(client);
   await client.query("COMMIT");
   return out;
  }catch(e){
   try{await client.query("ROLLBACK");}catch{}
   throw mapDbError(e);
  }finally{client.release();}
 }
 const iso=v=>v instanceof Date?v.toISOString():v;
 return Object.freeze({
  /**
   * May this person read the facility's requests, grants, role profiles and audit trail?
   * True only with an active, unexpired authority to request, approve or revoke access: the
   * same admin_authorities row the write functions check through assert_authority. The see-only flag can_view_grants
   * (access_review_viewer_v1.sql) opens these reads and no step; it is read by name, so an older database answers "no".
   */
  canRead:identity=>tx(identity,async c=>{
   const r=await c.query(`SELECT true AS ok FROM medicuria_identity.admin_authorities a
    WHERE a.cell_id=$1 AND a.facility_id=$2 AND a.admin_id=$3 AND a.active AND a.valid_until>clock_timestamp()
     AND (a.can_request OR a.can_approve OR a.can_revoke OR COALESCE((to_jsonb(a)->>'can_view_grants')::boolean,false)) LIMIT 1`,[identity.cell,identity.facility,identity.adminId]);
   return r.rows.length===1&&r.rows[0].ok===true;
  }),
  listRequests:(identity,{status}={})=>tx(identity,async c=>{
   const r=await c.query(`SELECT request_id,actor_id,permissions,shift_from,shift_until,valid_until,requested_by,status,decided_by,decided_at,created_at
    FROM medicuria_identity.grant_requests WHERE facility_id=$1 AND ($2::text IS NULL OR status=$2) ORDER BY created_at DESC,request_id LIMIT 200`,
    [identity.facility,status??null]);
   return r.rows.map(x=>({...x,shift_from:iso(x.shift_from),shift_until:iso(x.shift_until),valid_until:iso(x.valid_until),
    decided_at:iso(x.decided_at),created_at:iso(x.created_at)}));
  }),
  listGrants:identity=>tx(identity,async c=>{
   const r=await c.query(`SELECT g.actor_id,g.grant_revision::text AS grant_revision,g.permissions,g.active,g.shift_from,g.shift_until,g.valid_until,
    g.approved_by,g.revoked_at,g.revoked_by,rr.reason AS revocation_reason
    FROM medicuria_identity.workforce_grants g
    LEFT JOIN medicuria_identity.grant_revocation_reasons rr ON rr.cell_id=g.cell_id AND rr.facility_id=g.facility_id
     AND rr.actor_id=g.actor_id AND rr.grant_revision=g.grant_revision
    WHERE g.facility_id=$1 ORDER BY g.actor_id LIMIT 500`,[identity.facility]);
   return r.rows.map(x=>({...x,shift_from:iso(x.shift_from),shift_until:iso(x.shift_until),valid_until:iso(x.valid_until),revoked_at:iso(x.revoked_at)}));
  }),
  /** Role profiles of the facility, switched-off ones included so an administrator can switch them on again. Reading one grants nothing; the request carries the plain permissions. */
  listProfiles:identity=>tx(identity,async c=>{
   const r=await c.query(`SELECT p.profile_code,p.category,p.name_en,p.name_fr,p.audiences,p.permissions,p.version::int AS version,p.active,
    NOT EXISTS(SELECT 1 FROM unnest(p.permissions) x(permission)
     WHERE NOT EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog k WHERE k.cell_id=p.cell_id AND k.permission=x.permission AND k.active)) AS usable
    FROM medicuria_identity.role_profiles p WHERE p.facility_id=$1 ORDER BY p.category,p.profile_code LIMIT 200`,[identity.facility]);
   return r.rows;
  }),
  listAudit:identity=>tx(identity,async c=>{
   const r=await c.query(`SELECT seq::text AS seq,kind,request_id,actor_id,admin_id,occurred_at,prev_hash,entry_hash
    FROM medicuria_identity.admin_audit WHERE facility_id=$1 ORDER BY seq DESC LIMIT 200`,[identity.facility]);
   return r.rows.map(x=>({...x,occurred_at:iso(x.occurred_at)}));
  }),
  submit:(identity,b)=>tx(identity,async c=>{
   const r=await c.query("SELECT medicuria_identity.submit_grant_request($1,$2,$3,$4,$5,$6,$7,$8,$9) AS id",
    [b.requestId,identity.cell,identity.facility,b.actorId,b.permissions,b.shiftFrom,b.shiftUntil,b.validUntil,identity.adminId]);
   return {requestId:r.rows[0].id};
  }),
  installProfiles:identity=>tx(identity,async c=>{
   const r=await c.query("SELECT medicuria_identity.install_standard_role_profiles($1,$2,$3) AS n",[identity.cell,identity.facility,identity.adminId]);
   return {added:r.rows[0].n};
  }),
  saveProfile:(identity,b)=>tx(identity,async c=>{
   const r=await c.query("SELECT medicuria_identity.save_role_profile($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)::int AS version",
    [identity.cell,identity.facility,identity.adminId,b.code,b.expectedVersion,b.category,b.nameEn,b.nameFr,b.audiences,b.permissions,b.active]);
   return {version:r.rows[0].version};
  }),
  decide:(identity,requestId,approve)=>tx(identity,async c=>{
   const r=await c.query("SELECT medicuria_identity.decide_grant_request($1,$2,$3) AS rev",[requestId,identity.adminId,approve]);
   return {decision:approve?"APPROVED":"REJECTED",grantRevision:String(r.rows[0].rev)};
  }),
  revoke:(identity,actorId,reason)=>tx(identity,async c=>{
   const r=await c.query("SELECT medicuria_identity.revoke_workforce_grant_with_reason($1,$2,$3,$4,$5) AS rev",
    [identity.cell,identity.facility,actorId,identity.adminId,reason]);
   return {grantRevision:String(r.rows[0].rev)};
  }),
 });
}
