/**
 * PIN step-up for M33 emergency access (contracts/openapi/medicuria-staff-signin-v1.yaml /internal/step-up). Server-side only.
 * The web server sends the person's PIN with the user_ref (sub) of the session it verified, never what the browser names, and the
 * SHA-256 of the canonical request; the sign-in service checks the PIN (same lockout, audited) and returns a signed proof that this
 * module verifies (key, person, purpose, request hash, expiry) before the break-glass request reaches the database. The PIN is
 * forwarded once and never logged or kept. Whether it is needed is the hospital setting emergency_access_pin_recheck (default on).
 */
import {createHash,createHmac,timingSafeEqual} from "node:crypto";
import {readFileSync} from "node:fs";

export const STEP_UP_PURPOSE="EMERGENCY_ACCESS";

/** The sign-in back channel (same secret as the screen lock), or null when not configured. */
export function signinBackChannel(env=process.env){
 const url=env.MEDICURIA_STAFF_SIGNIN_INTERNAL_URL?.replace(/\/$/,"");
 let secret=env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET??"";
 const file=env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET_FILE;
 if(!secret&&file){try{secret=readFileSync(file,"utf8").trim();}catch{return null;}}
 if(!url||secret.length<32)return null;
 try{const u=new URL(url);if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.search||u.hash)return null;}catch{return null;}
 return {url,secret};
}

/** SHA-256 hex of the parts of the break-glass request the proof authorises (permissions sorted, reason, resourceRef). */
export function breakGlassRequestHash(body){
 const b=body&&typeof body==="object"?body:{};
 const perms=Array.isArray(b.permissions)?b.permissions.map(String).sort():[];
 const canonical=JSON.stringify({permissions:perms,reason:typeof b.reason==="string"?b.reason:"",resourceRef:typeof b.resourceRef==="string"?b.resourceRef:""});
 return createHash("sha256").update(canonical,"utf8").digest("hex");
}

/** True only for a proof signed with the back-channel key, for this person, purpose and request, not expired. */
export function verifyStepUpProof(secret,proof,{userRef,purpose,requestHash,nowSeconds}){
 if(typeof proof!=="string"||proof.length>1024)return false;
 const [p,sig,...rest]=proof.split(".");
 if(!p||!sig||rest.length)return false;
 let payload;try{payload=Buffer.from(p,"base64url");}catch{return false;}
 const key=createHmac("sha256",secret).update("medicuria-pin-step-up-v1").digest();
 const want=createHmac("sha256",key).update(payload).digest();
 let got;try{got=Buffer.from(sig,"base64url");}catch{return false;}
 if(got.length!==want.length||!timingSafeEqual(got,want))return false;
 const f=payload.toString("utf8").split("|");
 if(f.length!==6||f[0]!=="v1")return false;
 const exp=Number(f[4]);
 return f[1]===String(userRef).toLowerCase()&&f[2]===purpose&&f[3]===requestHash&&Number.isInteger(exp)&&exp>=nowSeconds;
}

/**
 * Does this hospital ask for the PIN again before an emergency access (emergency_access_pin_recheck, absent = on)? Null when the sign-in service
 * cannot say: the page then shows the PIN field, and the request itself is refused until the service answers.
 */
export async function breakGlassPinRequired(channel,fetchImpl=fetch){
 if(!channel)return null;
 try{
  const r=await fetchImpl(channel.url+"/internal/screen-lock-settings",{headers:{Authorization:"Bearer "+channel.secret},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(5000)});
  return r.ok?(await r.json()).emergencyAccessPinRecheck!==false:null;
 }catch{return null;}
}

/**
 * Runs the step-up for a break-glass POST. Returns {ok:true} to go on, or {ok:false,status,error} to answer at once.
 * fetchImpl is injectable for tests.
 */
export async function requireBreakGlassStepUp({body,userRef,channel,fetchImpl=fetch,nowSeconds=Math.floor(Date.now()/1000)}){
 if(!channel)return {ok:false,status:503,error:"pin_check_unavailable"};
 const required=await breakGlassPinRequired(channel,fetchImpl);
 if(required===null)return {ok:false,status:503,error:"pin_check_unavailable"};
 if(!required)return {ok:true};
 const pin=body&&typeof body==="object"?body.pin:undefined;
 if(typeof pin!=="string"||!pin||pin.length>256)return {ok:false,status:422,error:"pin_required"};
 const requestHash=breakGlassRequestHash(body);
 try{
  const r=await fetchImpl(channel.url+"/internal/step-up",{method:"POST",cache:"no-store",redirect:"error",
   headers:{Authorization:"Bearer "+channel.secret,"Content-Type":"application/x-www-form-urlencoded"},
   body:new URLSearchParams({user_ref:userRef,pin,purpose:STEP_UP_PURPOSE,request_hash:requestHash}).toString()});
  if(r.status===403){const a=await r.json().catch(()=>({}));return {ok:false,status:403,error:a.signOut?"pin_locked":"pin_refused"};}
  if(!r.ok)return {ok:false,status:503,error:"pin_check_unavailable"};
  const a=await r.json();
  if(!verifyStepUpProof(channel.secret,a.proof,{userRef,purpose:STEP_UP_PURPOSE,requestHash,nowSeconds}))return {ok:false,status:403,error:"pin_refused"};
  return {ok:true};
 }catch{return {ok:false,status:503,error:"pin_check_unavailable"};}
}
