
/**
 * Back channel to the staff sign-in service for "sessions valid after" (drawing 22, G-S02 done step: account recovery signs out the
 * person's other sessions). contracts/openapi/medicuria-staff-signin-v1.yaml, GET /internal/sessions-valid-after. Same address and
 * secret as the screen lock and recovery codes. Returns null when no channel is configured (then the check is skipped, as before).
 * validAfter(subject) resolves to epoch milliseconds or null; it throws when the answer cannot be trusted, so callers fail closed.
 * @returns {{validAfter:(subject:string)=>Promise<number|null>}|null}
 */
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Asks the sign-in service from which moment a person's sessions count. Null when it is not configured; an unclear answer throws. */
export function sessionEpochChannel(env=process.env,fetchImpl=fetch){
 const url=env.MEDICURIA_STAFF_SIGNIN_INTERNAL_URL?.replace(/\/$/,"");
 let secret=env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET??"";
 const file=env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET_FILE;
 if(!secret&&file){try{secret=globalThis.process?.getBuiltinModule?.("node:fs")?.readFileSync(file,"utf8")?.trim()??"";}catch{return null;}}
 if(!url||secret.length<32)return null;
 try{const u=new URL(url);if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.search||u.hash)return null;}catch{return null;}
 return Object.freeze({
  async validAfter(subject){
   // A subject that is not a sign-in user_ref (no staff-signin account) has nothing to compare.
   if(typeof subject!=="string"||!UUID.test(subject))return null;
   const res=await fetchImpl(url+"/internal/sessions-valid-after?user_ref="+encodeURIComponent(subject),
    {method:"GET",cache:"no-store",redirect:"error",headers:{Authorization:"Bearer "+secret}});
   if(res.status!==200)throw new Error("session_epoch_unavailable");
   const a=await res.json();
   if(!a||!("validAfter" in a))throw new Error("session_epoch_unavailable");
   if(a.validAfter===null)return null;
   if(!Number.isSafeInteger(a.validAfter))throw new Error("session_epoch_unavailable");
   return a.validAfter;
  }
 });
}
