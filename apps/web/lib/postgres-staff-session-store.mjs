/**
 * Medicuria P03-B0037 — restricted PostgreSQL server-side staff session store.
 *
 * Browser ticket reference is random, short and opaque; only its SHA-256 digest
 * is sent to SQL. The server stores AES-GCM ciphertext with external vault key.
 * SQL role is narrowly scoped, FORCE-RLS and cannot change roles/entitlements
 * or overwrite ciphertext. This is not a substitute for live IdP revocation
 * and workforce authorization on clinical reads.
 */
import {sealOpaqueStaffTicket,openOpaqueStaffTicket,
 staffTicketReferenceDigest,StaffTicketError} from "./opaque-staff-session.mjs";

export class StaffSessionStoreError extends Error {
 constructor(){super("staff_session_store_unavailable");this.name="StaffSessionStoreError";}
}
const deny=()=>{throw new StaffSessionStoreError();};
export const SESSION_INSERT_SQL=
 "INSERT INTO medicuria_identity.staff_sessions(session_digest,sealed_record,expires_at) "+
 "SELECT $1::text,$2,to_timestamp($3/1000.0) "+
 "WHERE to_timestamp($3/1000.0)>clock_timestamp() "+
 "AND to_timestamp($3/1000.0)<=clock_timestamp()+INTERVAL '10 minutes' "+
 "AND medicuria_identity.m33_register_p03($1::text,$4::uuid,$5::uuid,$6::uuid,to_timestamp($3/1000.0)) "+
 "ON CONFLICT(session_digest) DO NOTHING";
export const SESSION_READ_SQL=
 "SELECT sealed_record,expires_at FROM medicuria_identity.staff_sessions "+
 "WHERE session_digest=$1::text::char(64) AND expires_at>clock_timestamp() "+
 "AND medicuria_identity.m33_active_p03($1::text,$2::uuid,$3::uuid)";
export const SESSION_REVOKE_SQL=
 "DELETE FROM medicuria_identity.staff_sessions "+
 "WHERE session_digest=$1::text::char(64) AND expires_at>clock_timestamp() "+
 "AND medicuria_identity.m33_signout_p03($1::text,$2::uuid,$3::uuid)";
function assertResult(result,max=1){
 if(!result||!Number.isSafeInteger(result.rowCount)||result.rowCount<0||
    result.rowCount>max||!Array.isArray(result.rows)||
    (result.rows.length!==0&&result.rows.length!==result.rowCount))deny();
}
function parseExpiry(date){
 if(date instanceof Date)return date.getTime();
 if(typeof date==="string"&&date.length<50)return Date.parse(date);
 return NaN;
}
export function createPostgresStaffSessionStore(client,{
 env=process.env,now=()=>Date.now()
}={}){
 if(!client||typeof client.query!=="function"||typeof now!=="function")deny();
 async function query(sql,args){
  try{return await client.query(sql,args);}catch{deny();}
 }
 const scope=()=>{
  const ids=[env.MEDICURIA_CELL_ID,env.MEDICURIA_EXPECTED_FACILITY_ID];
  if(!ids.every(id=>typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)))deny();
  return ids;
 };
 const store={
  async issue(record){
   const clock=now();
   if(!Number.isSafeInteger(clock))deny();
   let sealed;
   try{sealed=sealOpaqueStaffTicket(record,{env,now:clock});}catch{deny();}
   const [cell,facility]=scope();
   if(record.facilityId.toLowerCase()!==facility.toLowerCase())deny();
   const result=await query(SESSION_INSERT_SQL,[sealed.digest,sealed.ciphertext,sealed.expiresAt,
    cell,facility,record.actorId]);
   assertResult(result);
   if(result.rowCount!==1)deny();
   // Reference is returned only after authoritative durable insert.
   return sealed.reference;
  },
  async read(reference){
   let digest;
   try{digest=staffTicketReferenceDigest(reference);}catch{deny();}
   const result=await query(SESSION_READ_SQL,[digest,...scope()]);
   assertResult(result);
   if(result.rowCount===0)return null;
   if(result.rows.length!==1)deny();
   const row=result.rows[0],exp=parseExpiry(row?.expires_at),clock=now();
   if(!Number.isSafeInteger(clock)||!Number.isFinite(exp)||exp<=clock||
      typeof row?.sealed_record!=="string")deny();
   let record;
   try{record=openOpaqueStaffTicket(reference,row.sealed_record,{env,now:clock});}catch{deny();}
   if(record.expiresAt!==exp)deny();
   return record;
  },
  async revoke(reference){
   let digest;
   try{digest=staffTicketReferenceDigest(reference);}catch{deny();}
   const result=await query(SESSION_REVOKE_SQL,[digest,...scope()]);
   assertResult(result);
   return result.rowCount===1;
  }
 };
 return Object.freeze(store);
}
