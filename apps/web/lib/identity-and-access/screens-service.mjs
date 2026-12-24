/**
 * M33 screens data service (server-only): workforce accounts (S01/S02), clinical privileges (S04),
 * staff sessions (S06) and break-glass review (S07 / G-S09). Talks to SECURITY DEFINER functions in
 * medicuria_identity (m33_screens_v1.sql, break_glass_v1.sql). Cell/facility/actor come ONLY from a
 * verified session identity object. Authority and maker-checker for every action are enforced by the
 * database. The lists themselves check nothing (sessions excepted): the HTTP core asks screensAuthority /
 * breakGlassAuthority first and refuses the read without a fitting authority.
 */
import {GrantAdminError,authoritiesByJob} from "./grant-admin-service.mjs";

export const SCREENS_ROLE="medicuria_identity_m33_screens_runtime";
export const BG_ROLE="medicuria_identity_break_glass_runtime";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CODES=[
 ["SCOPE_DENIED",403,"scope_denied"],["AUTHORITY_DENIED",403,"authority_denied"],
 ["MAKER_CHECKER_VIOLATION",403,"maker_checker_violation"],["SELF_ONBOARD_FORBIDDEN",403,"self_onboard_forbidden"],
 ["SELF_REVIEW_FORBIDDEN",403,"self_review_forbidden"],
 ["UNKNOWN_ROLE",422,"unknown_role"],["UNKNOWN_PROCEDURE",422,"unknown_procedure"],["EXPIRY_IN_PAST",422,"invalid_request"],
 ["REASON_REQUIRED",422,"reason_required"],["ESCALATION_NOTE_REQUIRED",422,"note_required"],["INVALID_DECISION",422,"invalid_request"],
 ["IDEMPOTENCY_CONFLICT",409,"idempotency_conflict"],["INVALID_TRANSITION",409,"invalid_transition"],
 ["ACCOUNT_EXPIRED",409,"account_expired"],["ACCOUNT_NOT_ACTIVE",409,"account_not_active"],["REQUEST_EXPIRED",409,"request_expired"],
 ["GRANT_STILL_ACTIVE",409,"grant_still_active"],["ACCOUNT_NOT_FOUND",404,"not_found"],["PRIVILEGE_NOT_FOUND",404,"not_found"],
 ["SESSION_NOT_FOUND",404,"not_found"],["GRANT_NOT_FOUND",404,"not_found"],["PERMISSION_NOT_ELIGIBLE",422,"permission_not_eligible"],
 ["SCOPE_REQUIRED",422,"invalid_request"],["DUPLICATE_PERMISSION",422,"invalid_request"],["ACTIVE_GRANT_EXISTS",409,"active_grant_exists"],
 ["duplicate key",409,"already_exists"],["check constraint",422,"invalid_request"],["invalid input",422,"invalid_request"],
 ["violates",422,"invalid_request"],
];
export function mapScreensError(e){
 if(e instanceof GrantAdminError)return e;
 const m=String(e?.message||"");
 for(const [needle,status,code] of CODES)if(m.includes(needle))return new GrantAdminError(code,status);
 return new GrantAdminError("m33_unavailable",503);
}
function assertIdentity(id){
 if(!id||!UUID.test(id.adminId||"")||!UUID.test(id.cell||"")||!UUID.test(id.facility||""))
  throw new GrantAdminError("identity_denied",401);
}
const iso=v=>v instanceof Date?v.toISOString():v;
const dates=(x,keys)=>{const o={...x};for(const k of keys)if(k in o)o[k]=iso(o[k]);return o;};

/**
 * Staff accounts, privileges, sessions and emergency access in the identity database. Each call is one transaction under a restricted
 * role, limited to the person's facility; the database functions decide who may do it.
 */
export function createScreensService({pool}){
 if(!pool||typeof pool.connect!=="function")throw new GrantAdminError("m33_not_configured",503);
 async function tx(identity,role,fn){
  assertIdentity(identity);
  let client;
  try{client=await pool.connect();}catch{throw new GrantAdminError("m33_unavailable",503);}
  try{
   await client.query("BEGIN");
   await client.query("SET LOCAL ROLE "+role);
   await client.query("SELECT set_config('medicuria.cell',$1,true),set_config('medicuria.facility',$2,true)",
    [identity.cell,identity.facility]);
   const out=await fn(client);
   await client.query("COMMIT");
   return out;
  }catch(e){
   try{await client.query("ROLLBACK");}catch{}
   throw mapScreensError(e);
  }finally{client.release();}
 }
 const S=(id,fn)=>tx(id,SCREENS_ROLE,fn);
 const B=(id,fn)=>tx(id,BG_ROLE,fn);
 // The authorities of a row together with those of an approved job, each once.
 const withJob=(held,more)=>Array.isArray(more)?[...new Set([...held,...more])]:held;
 const names=(row,pairs)=>row?pairs.filter(([,column])=>row[column]===true).map(([name])=>name):[];
 return Object.freeze({
  /**
   * Which screens authorities this person holds now, by the names m33s_authority checks. Reads the same
   * active, unexpired m33_authorities row the write functions check. No row: no authority.
   */
  screensAuthority:identity=>S(identity,async c=>withJob(names((await c.query(
   // The see-only flag (access_review_viewer_v1.sql) is read by name, so a database that does not have it yet answers "no" instead of failing.
   `SELECT a.can_onboard,a.can_verify,a.can_request_privilege,a.can_approve_privilege,a.can_revoke_session,
     COALESCE((to_jsonb(a)->>'can_view_sessions')::boolean,false) AS can_view_sessions
     FROM medicuria_identity.m33_authorities a
     WHERE a.cell_id=$1 AND a.facility_id=$2 AND a.admin_id=$3 AND a.active AND a.valid_until>clock_timestamp() LIMIT 1`,
   [identity.cell,identity.facility,identity.adminId])).rows[0],
   [["ONBOARD","can_onboard"],["VERIFY","can_verify"],["PRIV_REQUEST","can_request_privilege"],
    ["PRIV_APPROVE","can_approve_privilege"],["SESSION_REVOKE","can_revoke_session"],["SESSION_VIEW","can_view_sessions"]]),(await authoritiesByJob(c,identity))?.screens)),
  /** Which emergency access authorities this person holds now, by the names bg_assert_authority checks (same bg_authorities row). */
  breakGlassAuthority:identity=>B(identity,async c=>{
   const row=(await c.query(
   `SELECT a.can_request,a.can_review,COALESCE((to_jsonb(a)->>'can_view_queue')::boolean,false) AS can_view_queue FROM medicuria_identity.bg_authorities a
     WHERE a.cell_id=$1 AND a.facility_id=$2 AND a.actor_id=$3 AND a.active AND a.valid_until>clock_timestamp() LIMIT 1`,
   [identity.cell,identity.facility,identity.adminId])).rows[0];
   const held=names(row,[["REQUEST","can_request"],["REVIEW","can_review"],["VIEW","can_view_queue"]]);
   // The administrator by job sees the list; the hospital director reviews when the hospital switched that on.
   const byJob=await authoritiesByJob(c,identity);
   if(byJob)return withJob(held,byJob.emergencyAccess);
   // Without a row of their own a person may ask by their job (break_glass_request_by_job_v1.sql); a database without that file answers as before.
   if(row||(await c.query("SELECT to_regprocedure('medicuria_identity.bg_may_request_by_job(uuid,uuid,uuid)') IS NOT NULL AS ready")).rows[0]?.ready!==true)return held;
   const job=await c.query("SELECT medicuria_identity.bg_may_request_by_job($1,$2,$3) AS may",[identity.cell,identity.facility,identity.adminId]);
   return job.rows[0]?.may===true?["REQUEST"]:held;
  }),
  /** What the pages also need to know about access: who approves, what this person may do with grants, and that a request adds to the job. Empty on an older database. */
  accessFacts:identity=>S(identity,async c=>{
   const {grants,approver,requestsAddToJob}=await authoritiesByJob(c,identity)??{};
   return {grants,approver,requestsAddToJob};
  }),
  listAccounts:identity=>S(identity,async c=>(await c.query(
   `SELECT account_id,subject_id,organization,evidence_ref,contact_ref,employment_ref,roles,status,expires_at,submitted_by,
     created_at,verified_by,verified_at FROM medicuria_identity.workforce_accounts WHERE facility_id=$1
     ORDER BY created_at DESC,account_id LIMIT 200`,[identity.facility])).rows
   .map(x=>dates(x,["expires_at","created_at","verified_at"]))),
  /** The subject (the sign-in user_ref) of one account of this facility, or null: who a recovery code is for. */
  accountSubject:(identity,accountId)=>S(identity,async c=>(await c.query(
   "SELECT subject_id FROM medicuria_identity.workforce_accounts WHERE account_id=$1 AND facility_id=$2",[accountId,identity.facility])).rows[0]?.subject_id??null),
  submitAccount:(identity,b)=>S(identity,async c=>{
   const r=await c.query("SELECT medicuria_identity.submit_workforce_account($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS id",
    [b.accountId,identity.cell,identity.facility,b.subjectId,b.organization,b.evidenceRef,b.contactRef,b.employmentRef,
     b.roles,b.expiresAt,identity.adminId]);
   return {accountId:r.rows[0].id};
  }),
  verifyAccount:(identity,accountId,approve)=>S(identity,async c=>{
   const r=await c.query("SELECT medicuria_identity.verify_workforce_account($1,$2,$3,$4,$5) AS s",
    [accountId,identity.cell,identity.facility,identity.adminId,approve]);
   return {status:r.rows[0].s};
  }),
  listPrivileges:identity=>S(identity,async c=>(await c.query(
   `SELECT privilege_id,subject_id,procedure_code,credential_ref,evidence_ref,valid_from,valid_until,status,requested_by,
     created_at,decided_by,decided_at,decision_note,to_jsonb(p)->>'withdrawn_by' AS withdrawn_by,(to_jsonb(p)->>'withdrawn_at')::timestamptz AS withdrawn_at,
     to_jsonb(p)->>'withdraw_reason' AS withdraw_reason FROM medicuria_identity.clinical_privileges p WHERE facility_id=$1
     ORDER BY created_at DESC,privilege_id LIMIT 200`,[identity.facility])).rows
   .map(x=>dates(x,["valid_from","valid_until","created_at","decided_at","withdrawn_at"]))),
  listProcedures:identity=>S(identity,async c=>(await c.query(
   "SELECT procedure_code FROM medicuria_identity.m33_procedure_catalog ORDER BY procedure_code LIMIT 500")).rows.map(x=>x.procedure_code)),
  listRoles:identity=>S(identity,async c=>(await c.query(
   "SELECT role_code FROM medicuria_identity.m33_role_catalog ORDER BY role_code LIMIT 500")).rows.map(x=>x.role_code)),
  requestPrivilege:(identity,b)=>S(identity,async c=>{
   const r=await c.query("SELECT medicuria_identity.request_clinical_privilege($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) AS id",
    [b.privilegeId,identity.cell,identity.facility,b.subjectId,b.procedureCode,b.credentialRef,b.evidenceRef,
     b.validFrom,b.validUntil,identity.adminId]);
   return {privilegeId:r.rows[0].id};
  }),
  decidePrivilege:(identity,id,approve,note)=>S(identity,async c=>{
   const r=await c.query("SELECT medicuria_identity.decide_clinical_privilege($1,$2,$3,$4,$5,$6) AS s",
    [id,identity.cell,identity.facility,identity.adminId,approve,note??null]);
   return {status:r.rows[0].s};
  }),
  listSessions:identity=>S(identity,async c=>{
   // A person who may only see the sessions holds the see-only flag; everyone else must hold the right to end them. The row policy checks both again.
   const viewer=await c.query(`SELECT true AS ok FROM medicuria_identity.m33_authorities a WHERE a.cell_id=$1 AND a.facility_id=$2 AND a.admin_id=$3
     AND a.active AND a.valid_until>clock_timestamp() AND (to_jsonb(a)->>'can_view_sessions')::boolean LIMIT 1`,
    [identity.cell,identity.facility,identity.adminId]);
   if(viewer.rows[0]?.ok===true)await c.query("SELECT set_config('medicuria.actor',$1::uuid::text,true)",[identity.adminId]);
   else await c.query("SELECT medicuria_identity.m33s_authority($1,$2,$3,'SESSION_REVOKE'),set_config('medicuria.actor',$3::uuid::text,true)",
    [identity.cell,identity.facility,identity.adminId]);
   return (await c.query(
   `SELECT session_ref,actor_id,authenticator,created_at,last_activity_at,expires_at,revoked_at,revoked_by,revoke_reason,
     (revoked_at IS NULL AND signed_out_at IS NULL AND expires_at>clock_timestamp()) AS active
     FROM medicuria_identity.staff_session_registry WHERE facility_id=$1 ORDER BY active DESC,last_activity_at DESC
     LIMIT GREATEST(200,(SELECT count(*) FROM medicuria_identity.staff_session_registry
      WHERE facility_id=$1 AND revoked_at IS NULL AND signed_out_at IS NULL AND expires_at>clock_timestamp()))`,
   [identity.facility])).rows.map(x=>dates(x,["created_at","last_activity_at","expires_at","revoked_at"]));
  }),
  revokeSession:(identity,id,reason)=>S(identity,async c=>{
   await c.query("SELECT medicuria_identity.revoke_staff_session($1,$2,$3,$4,$5)",[id,identity.cell,identity.facility,identity.adminId,reason]);
   return {revoked:true};
  }),
  listAudit:identity=>S(identity,async c=>(await c.query(
   `SELECT seq::text AS seq,kind,subject_ref,actor_id,occurred_at,prev_hash,entry_hash
     FROM medicuria_identity.m33_screens_audit WHERE facility_id=$1 ORDER BY seq DESC LIMIT 200`,[identity.facility])).rows
   .map(x=>dates(x,["occurred_at"]))),
  // The person's own grants only, unless the whole queue is asked for (the HTTP core asks for it for a reviewer only).
  listBreakGlass:(identity,{everyone}={})=>B(identity,async c=>(await c.query(
   `SELECT grant_id,actor_id,permissions,resource_ref,reason,granted_at,expires_at,revoked_at,review_status,reviewed_by,
     reviewed_at,review_note,review_deadline,overdue,no_review_shift_configured,currently_active
     FROM medicuria_identity.break_glass_review_queue WHERE facility_id=$1 AND ($2::boolean OR actor_id=$3)
     ORDER BY overdue DESC,granted_at DESC LIMIT 200`,[identity.facility,everyone===true,identity.adminId])).rows
   .map(x=>dates(x,["granted_at","expires_at","revoked_at","reviewed_at","review_deadline"]))),
  readBreakGlassAudit:identity=>B(identity,async c=>{
   const rows=(await c.query(
    `SELECT seq::text AS seq,kind,grant_id,actor_ref,by_ref,occurred_at,prev_hash,entry_hash,link_ok,hash_ok,chain_ok,
      first_bad_seq::text AS first_bad_seq,chain_length::text AS chain_length
      FROM medicuria_identity.read_break_glass_audit($1,$2,$3,200)`,[identity.cell,identity.facility,identity.adminId])).rows
    .map(x=>dates(x,["occurred_at"]));
   return {chainOk:rows.length?rows[0].chain_ok:true,firstBadSeq:rows.length?rows[0].first_bad_seq:null,
    chainLength:rows.length?rows[0].chain_length:"0",
    entries:rows.map(({chain_ok,first_bad_seq,chain_length,...e})=>e)};
  }),
  listBgEligible:identity=>B(identity,async c=>(await c.query(
   "SELECT permission FROM medicuria_identity.bg_eligible_permissions WHERE active ORDER BY permission LIMIT 500")).rows.map(x=>x.permission)),
  requestBreakGlass:(identity,b)=>B(identity,async c=>{
   const r=await c.query("SELECT medicuria_identity.request_break_glass($1,$2,$3,$4,$5,$6,$7) AS exp",
    [b.grantId,identity.cell,identity.facility,identity.adminId,b.permissions,b.reason,b.resourceRef]);
   return {grantId:b.grantId,expiresAt:iso(r.rows[0].exp)};
  }),
  reviewBreakGlass:(identity,id,decision,note)=>B(identity,async c=>{
   const r=await c.query("SELECT medicuria_identity.review_break_glass($1,$2,$3,$4,$5,$6) AS s",
    [id,identity.cell,identity.facility,identity.adminId,decision,note??null]);
   return {status:r.rows[0].s};
  }),
  revokeBreakGlass:(identity,id)=>B(identity,async c=>{
   await c.query("SELECT medicuria_identity.revoke_break_glass($1,$2,$3,$4)",[id,identity.cell,identity.facility,identity.adminId]);
   return {revoked:true};
  }),
 });
}
