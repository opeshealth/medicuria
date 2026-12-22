/**
 * The length of a staff sign-in, on the web server. The session token stays short (15 minutes at most). While the person works, the server asks
 * the sign-in issuer for the next one; the issuer checks the account again each time, and only the issuer decides. Nothing here grants anything.
 */
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";

export const RENEWAL_GRANT="urn:medicuria:params:oauth:grant-type:session-renewal";
/** A token with more than this left is kept as it is, so many tabs do not each ask the issuer. */
export const KEEP_SECONDS=600;
const MAX_TOKEN_SECONDS=900,SHARED=Symbol.for("medicuria.sessionRenewals");

/** The sign-in service's address and the web server's secret, or null when it is not configured here. Same rules as the screen lock. */
export function signinChannel(env=process.env){
 const url=env.MEDICURIA_STAFF_SIGNIN_INTERNAL_URL?.replace(/\/$/,"");
 let secret=env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET??"";
 const file=env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET_FILE;
 if(!secret&&file){try{secret=readFileSync(file,"utf8").trim();}catch{return null;}}
 if(!url||secret.length<32)return null;
 try{const u=new URL(url);if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.search||u.hash)return null;}catch{return null;}
 return {url,secret};
}

/**
 * Asks the issuer for the next token of this session. renewed: the new token. ended: the account or this session may not go on. unavailable: no
 * decision, so nothing changes and the running token ends at its own time. Requests with the same token that arrive together share one call.
 * @returns {Promise<{state:"renewed",token:string}|{state:"ended"}|{state:"unavailable"}>}
 */
export function renewToken(token,{tokenEndpoint,clientId,clientSecret,fetcher=fetch}){
 const running=globalThis[SHARED]??=new Map(),key=createHash("sha256").update(token).digest("base64url"),same=running.get(key);
 if(same)return same;
 const call=ask().catch(()=>({state:"unavailable"})).finally(()=>running.delete(key));
 running.set(key,call);
 return call;
 async function ask(){
  const response=await fetcher(tokenEndpoint,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json"},
   body:new URLSearchParams({grant_type:RENEWAL_GRANT,subject_token:token,client_id:clientId,client_secret:clientSecret}).toString(),
   cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)});
  const body=await response.json();
  if(response.status===403&&body?.error==="access_denied")return {state:"ended"};
  if(response.status!==200||body?.token_type!=="Bearer"||typeof body.access_token!=="string"||body.access_token.length<80||body.access_token.length>16000)return {state:"unavailable"};
  return {state:"renewed",token:body.access_token};
 }
}

/** The random id of one sign-in, the same in every token of it. */
export const sessionId=claims=>typeof claims?.sid==="string"?claims.sid:typeof claims?.jti==="string"?claims.jti:null;
/** The two token claims must be the same person and the same sign-in: a renewal never changes who is signed in. */
export const sameSession=(before,after)=>!!before&&!!after&&typeof before.sub==="string"&&before.sub===after.sub&&sessionId(before)!==null&&sessionId(before)===sessionId(after);
export const secondsLeft=(claims,now=Date.now())=>Math.min(MAX_TOKEN_SECONDS,Math.max(0,(Number.isSafeInteger(claims?.exp)?claims.exp:0)-Math.floor(now/1000)));
/** What the browser is told: seconds until this token ends, and until the hospital's longest sign-in ends (null when not known yet). Never who or why. */
export function sessionTimes(claims,now=Date.now()){
 return {expiresIn:secondsLeft(claims,now),endsIn:Number.isSafeInteger(claims?.session_end)?Math.max(0,claims.session_end-Math.floor(now/1000)):null};
}

/**
 * Tells the sign-in service that the person signed out of this session, so it is not renewed again. The claims must come from a checked token.
 * Best effort and short: the browser is signed out in any case, and an unreported session still ends with its short token.
 */
export async function reportSignOut(claims,{env=process.env,fetcher=fetch}={}){
 const channel=signinChannel(env),id=sessionId(claims);
 if(!channel||!id||typeof claims.sub!=="string")return false;
 try{
  const res=await fetcher(channel.url+"/internal/session-end",{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(3000),
   headers:{Authorization:"Bearer "+channel.secret,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({user_ref:claims.sub,session_id:id}).toString()});
  return res.status===200;
 }catch{return false;}
}
