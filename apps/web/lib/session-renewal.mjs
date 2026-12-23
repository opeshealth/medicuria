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
export function signinChannel(env=process.env){return readChannel(env).channel??null;}
/** The channel, or in plain words what is missing for it (for the server log; never the secret itself). */
function readChannel(env){
 const url=env.MEDICURIA_STAFF_SIGNIN_INTERNAL_URL?.replace(/\/$/,"");
 let secret=env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET??"";
 const file=env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET_FILE;
 if(!secret&&file){try{secret=readFileSync(file,"utf8").trim();}catch(e){return {missing:"the secret file cannot be read ("+(e?.code??"error")+")"};}}
 if(!url)return {missing:"no address of the sign-in service is set"};
 if(secret.length<32)return {missing:"the secret is missing or too short"};
 try{const u=new URL(url);if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.search||u.hash)throw new Error();}catch{return {missing:"the address of the sign-in service is not valid"};}
 return {channel:{url,secret}};
}
const TOLD=Symbol.for("medicuria.signinFaults");
/**
 * Writes in the server log why a page got 503 instead of an answer of the sign-in service: once a minute for the same line, because every page asks.
 * found: the status it answered, the error of the call, or nothing when the connection itself is not set up. Never a secret, a token or a person.
 */
export function signinFault(where,found,{env=process.env,log=m=>console.warn(m),now=Date.now()}={}){
 const why=typeof found==="number"?"the sign-in service answered "+found
  :typeof found==="string"?found
  :found?"no answer from the sign-in service ("+(found.cause?.code??found.code??found.name??"error")+")"
  :readChannel(env).missing??"the web server's own sign-in settings are not complete";
 const told=globalThis[TOLD]??=new Map(),line="medicuria: "+where+" answered 503: "+why;
 if(now-(told.get(line)??-Infinity)<60000)return;
 if(told.size>200)told.clear();
 told.set(line,now);log(line);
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

// ---- a session that may not be used now ------------------------------------------------------------------------------------
/** How long one answer of the sign-in service is used again, and for how long after that it still serves while the next one is fetched. */
const STATE_KEEP_MS=20_000,STATE_STALE_MS=60_000;
/** The longest a page waits for a first answer. No answer refuses nobody: a slow or stopped sign-in service must not send staff away. */
const STATE_WAIT_MS=800;
const MARK_MS=(MAX_TOKEN_SECONDS+60)*1000,STATE=Symbol.for("medicuria.sessionState");
/** Shared by the pages and the proxies of this web server, which are separate bundles. */
const memory=()=>globalThis[STATE]??={ended:new Map(),locked:new Map(),asked:new Map()};
function forgetOld(map,now){for(const [k,v] of map)if(v.until<=now)map.delete(k);while(map.size>5000)map.delete(map.keys().next().value);}
/** The screen of this session is locked: tokens issued up to now open nothing until the PIN is given. The claims must come from a checked token. */
export function markLocked(claims,now=Date.now()){
 const id=sessionId(claims);if(!id)return;
 const {locked}=memory();forgetOld(locked,now);locked.set(id,{at:Math.floor(now/1000)+1,until:now+MARK_MS});
}
export function markUnlocked(claims){
 const {locked,asked}=memory(),id=sessionId(claims);locked.delete(id);
 // An answer from the time of the lock would keep the person out for some seconds after the right PIN.
 for(const [k,v] of asked)if(v.id===id)asked.delete(k);
}
/**
 * Keeps the lock at the sign-in service too, so a restart of this web server or another copy of it does not open a locked session (V441). Best effort
 * and short: the screen is locked here in any case, also with an older sign-in service that does not know the address.
 */
export async function reportLock(claims,{env=process.env,fetcher=fetch}={}){
 const channel=signinChannel(env),id=sessionId(claims);
 if(!channel||!id||typeof claims.sub!=="string")return false;
 try{
  const res=await fetcher(channel.url+"/internal/session-lock",{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(2000),
   headers:{Authorization:"Bearer "+channel.secret,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({user_ref:claims.sub,session_id:id}).toString()});
  return res.status===200;
 }catch{return false;}
}
export function sessionLocked(claims,now=Date.now()){
 const mark=memory().locked.get(sessionId(claims));
 return !!mark&&mark.until>now&&!(Number.isSafeInteger(claims?.iat)&&claims.iat>=mark.at);
}
/**
 * Whether this session token may not be used now: signed out or locked on this web server, or the sign-in service says the account or the session
 * may not go on (the same decision as at a renewal). The token itself is checked by whoever uses it; its claims are read here only to ask, and an
 * answer is kept for exactly this token, so a made-up token changes nothing for anybody else.
 */
export async function sessionRefused(token,{env=process.env,fetcher=fetch,now=Date.now,wait=STATE_WAIT_MS}={}){
 let claims;
 try{claims=JSON.parse(Buffer.from(String(token).split(".")[1]??"","base64url").toString("utf8"));}catch{return false;}
 const id=sessionId(claims),{ended,asked}=memory();
 if(!id)return false;
 if((ended.get(id)?.until??0)>now()||sessionLocked(claims,now()))return true;
 if(typeof claims.sub!=="string"||!Number.isSafeInteger(claims.auth_time)||!env.MEDICURIA_STAFF_SIGNIN_INTERNAL_URL)return false;
 const key=createHash("sha256").update(token).digest("base64url"),before=asked.get(key);
 if(before&&before.fresh>now())return before.settled?before.refused:first(before);
 forgetOld(asked,now());
 const entry={id,fresh:now()+STATE_KEEP_MS,until:now()+STATE_KEEP_MS+STATE_STALE_MS,settled:false,refused:before?.refused??false,answer:null};
 entry.answer=ask().then(refused=>{entry.refused=refused;},()=>{}).finally(()=>{entry.settled=true;});
 asked.set(key,entry);
 return before?.settled&&before.until>now()?before.refused:first(entry);
 async function first(of){
  let timer;
  await Promise.race([of.answer,new Promise(done=>{timer=setTimeout(done,wait);})]);
  clearTimeout(timer);
  return of.refused;
 }
 async function ask(){
  const channel=signinChannel(env);
  if(!channel)return false;
  const res=await fetcher(channel.url+"/internal/session-state",{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(3000),
   headers:{Authorization:"Bearer "+channel.secret,"Content-Type":"application/x-www-form-urlencoded"},
   body:new URLSearchParams({user_ref:claims.sub,session_id:id,signed_in_at:String(claims.auth_time)}).toString()});
  return res.status===200&&(await res.json())?.allowed===false;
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
 // This web server stops using the session at once, also the service tokens it still holds for it.
 if(id){const {ended,locked}=memory(),now=Date.now();forgetOld(ended,now);ended.set(id,{until:now+MARK_MS});locked.delete(id);}
 if(!channel||!id||typeof claims.sub!=="string")return false;
 try{
  const res=await fetcher(channel.url+"/internal/session-end",{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(3000),
   headers:{Authorization:"Bearer "+channel.secret,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({user_ref:claims.sub,session_id:id}).toString()});
  return res.status===200;
 }catch{return false;}
}
