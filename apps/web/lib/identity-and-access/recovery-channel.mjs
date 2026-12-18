import {readFileSync} from "node:fs";
import {GrantAdminError} from "./grant-admin-service.mjs";

/**
 * The web server's back channel to the staff sign-in service for account recovery (drawing 22, G-S02;
 * contracts/openapi/medicuria-staff-signin-v1.yaml, POST /internal/recovery-code). Same address and secret as the screen lock.
 * The caller has already checked, on the server, that the signed-in person may issue codes; that person is passed as issuedBy.
 * Nothing is logged: the answer holds the code, shown once.
 * @returns {{issue:(a:{userRef:string,issuedBy:string,kind:string,reason:string})=>Promise<{code:string,expiresAt:string}>}|null}
 */
export function recoveryChannel(env=process.env,fetchImpl=fetch){
 const url=env.MEDICURIA_STAFF_SIGNIN_INTERNAL_URL?.replace(/\/$/,"");
 let secret=env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET??"";
 const file=env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET_FILE;
 if(!secret&&file){try{secret=readFileSync(file,"utf8").trim();}catch{return null;}}
 if(!url||secret.length<32)return null;
 try{const u=new URL(url);if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.search||u.hash)return null;}catch{return null;}
 return {
  async issue({userRef,issuedBy,kind,reason}){
   let res;
   try{
    res=await fetchImpl(url+"/internal/recovery-code",{method:"POST",cache:"no-store",redirect:"error",
     headers:{Authorization:"Bearer "+secret,"Content-Type":"application/x-www-form-urlencoded"},
     body:new URLSearchParams({user_ref:userRef,issued_by:issuedBy,kind,reason}).toString()});
   }catch{throw new GrantAdminError("recovery_unavailable",503);}
   if(res.status===200){
    const a=await res.json().catch(()=>null);
    if(!a||typeof a.code!=="string"||typeof a.expiresAt!=="string")throw new GrantAdminError("recovery_unavailable",503);
    return {code:a.code,expiresAt:a.expiresAt};
   }
   if(res.status===403)throw new GrantAdminError("recovery_refused",403);
   if(res.status===404)throw new GrantAdminError("account_has_no_sign_in",404);
   if(res.status===400)throw new GrantAdminError("invalid_request",422);
   throw new GrantAdminError("recovery_unavailable",503);
  }
 };
}
