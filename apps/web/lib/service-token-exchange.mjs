/**
 * One staff session, one token per service (RFC 8693 token exchange).
 *
 * The browser holds only the session access token, whose audience is the web client and which no service accepts. Before calling a service the BFF exchanges it at
 * the issuer for a token whose audience is that service. The issuer decides the claims, so each service keeps its own strict validator and audience.
 * There is no fallback: if the exchange is not configured or the issuer refuses, the request is refused and the session token is never forwarded.
 * Exchanged tokens stay in memory here, keyed by a digest of the session token, and never reach the browser.
 */
import {createHash} from "node:crypto";
import {sessionRefused} from "./session-renewal.mjs";
import {modulesOff,serviceTouched} from "./modules-off.mjs";

export const AUDIENCE_ENV=Object.freeze({
 audit:"MEDICURIA_AUDIT_OIDC_AUDIENCE",clinical:"MEDICURIA_CLINICAL_OIDC_AUDIENCE",content:"MEDICURIA_CONTENT_OIDC_AUDIENCE",fleet:"MEDICURIA_FLEET_OIDC_AUDIENCE",
 hr:"MEDICURIA_HR_OIDC_AUDIENCE",insurance:"MEDICURIA_INSURANCE_OIDC_AUDIENCE",specialty:"MEDICURIA_SPECIALTY_OIDC_AUDIENCE",analytics:"MEDICURIA_ANALYTICS_OIDC_AUDIENCE",integrations:"MEDICURIA_INTEGRATION_MANAGEMENT_OIDC_AUDIENCE",nutrition:"MEDICURIA_NUTRITION_OIDC_AUDIENCE",offline:"MEDICURIA_OFFLINE_OIDC_AUDIENCE",
 operations:"MEDICURIA_OPS_OIDC_AUDIENCE",pharmacy:"MEDICURIA_PHARMACY_OIDC_AUDIENCE",portal:"MEDICURIA_PORTAL_OIDC_AUDIENCE",privacy:"MEDICURIA_PRIVACY_OIDC_AUDIENCE",referrals:"MEDICURIA_REFERRAL_OIDC_AUDIENCE",
 programmes:"MEDICURIA_PROGRAMMES_OIDC_AUDIENCE",reliability:"MEDICURIA_RELIABILITY_OIDC_AUDIENCE",scheduling:"MEDICURIA_SCHEDULING_OIDC_AUDIENCE"
});
const GRANT="urn:ietf:params:oauth:grant-type:token-exchange",ACCESS="urn:ietf:params:oauth:token-type:access_token";
const bearerShape=/^[A-Za-z0-9_.~-]{16,16000}$/;
const audienceShape=/^[A-Za-z0-9_.:/-]{3,180}$/;
const denied=(status,error)=>Object.freeze({ok:false,status,error});
const loginAgeShape=/^[1-9][0-9]{0,8}$/;
const SAFETY_SECONDS=20,OLD_LIST_MS=5_000;
function jwtClaims(token){
 const parts=token.split(".");
 if(parts.length!==3)return null;
 try{const c=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));return c&&typeof c==="object"?c:null;}catch{return null;}
}
/**
 * The last instant this token may be served from memory. The claims are read only to shorten the cache, never to trust the token: the service verifies it on every call.
 * clinical-core refuses a token once its login is older than MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS, so without that limit or a readable auth_time a clinical token is not cached at all.
 */
function cacheUntil(token,service,lifetime,nowMs,maxLoginAgeSeconds){
 let until=nowMs+Math.min(lifetime-SAFETY_SECONDS,840)*1000;
 const claims=jwtClaims(token);
 if(Number.isSafeInteger(claims?.exp))until=Math.min(until,(claims.exp-SAFETY_SECONDS)*1000);
 // The person's rights in the token end before the token itself (medicuria_grant_expires, ten minutes against fifteen). Served after that, every
 // service refuses it: a director's pages all answered 401 and 403 from the tenth minute on when the session had not been renewed.
 if(Number.isSafeInteger(claims?.medicuria_grant_expires))until=Math.min(until,(claims.medicuria_grant_expires-SAFETY_SECONDS)*1000);
 if(service!=="clinical")return until;
 const limit=String(maxLoginAgeSeconds??"").trim();
 if(!loginAgeShape.test(limit)||!Number.isSafeInteger(claims?.auth_time))return nowMs;
 return Math.min(until,(claims.auth_time+Number(limit)-SAFETY_SECONDS)*1000);
}

/**
 * The one exchanger of this web server. Pages, proxies and the clinical reads are separate bundles; each used to keep its own memory, so a new
 * sign-in was exchanged two or three times for the same service. The rules of the memory are unchanged (createServiceTokenExchanger): a token is
 * kept for one session and one audience only, and every service still checks the person's present rights on every call.
 */
const SHARED=Symbol.for("medicuria.serviceTokenExchanger");
export function sharedServiceTokenExchanger(){
 // fetch is looked up at each call, so what is installed on it at start-up (speed alarm, preview) stays in use.
 return globalThis[SHARED]??=withSessionCheck(createServiceTokenExchanger({fetcher:(url,init)=>fetch(url,init)}));
}
/**
 * A session that was signed out, locked or ended by an administrator gets no service token, also not one still in memory. A token from before the
 * last module switch is not used either: the version of the switches goes with every exchange. Both answers normally come from memory.
 */
export function withSessionCheck(exchange,refused=sessionRefused,switches=modulesOff){
 return async(subjectToken,service,config)=>{
  const [stopped,{version,off}]=await Promise.all([typeof subjectToken==="string"&&refused(subjectToken),switches()]);
  if(stopped)return denied(401,"identity_denied");
  const answer=await exchange(subjectToken,service,version?{...config,modulesVersion:version}:config);
  return config?.member?answer:saidOff(answer,service,off);
 };
}
/**
 * What every member of the hospital may read in the operations service without any right: the hospital's name and seal, its areas and the state of
 * alert (FacilityMembership.java). A token with an empty list is good for these, so they stay when all the person's modules are off (config.member).
 */
export const memberRead=(method,path)=>method==="GET"&&/^M29\/(?:facility-profile\/display|hospital-areas|emergency-status)$/.test(path);
/**
 * A person whose every right in a service belongs to switched-off modules gets a token with an empty list. The services and the check of the token
 * refuse it like a broken sign-in, and a phone signs out on that answer, so it is said here instead: the module is switched off. The claims only
 * choose the words of a refusal, never an access. The clinical token has no such list; clinical-core answers for itself.
 */
export function saidOff(answer,service,off){
 if(!answer.ok||!serviceTouched(service,off))return answer;
 const held=jwtClaims(answer.token)?.medicuria_permissions;
 return Array.isArray(held)&&!held.length?denied(503,"module_not_authorized"):answer;
}

/**
 * Exchanges the session token for one that a single backend service accepts. Kept in memory under a fingerprint, never longer than it is
 * valid. 401 means sign in again, 403 no access to that service, 503 the sign-in service did not answer properly.
 * modulesVersion: the version of the module switches the token must follow; a token kept under another version is not used, and one the issuer made
 * from an older list is kept for a few seconds only.
 */
export function createServiceTokenExchanger({fetcher=fetch,now=Date.now,maxEntries=2048}={}){
 const cache=new Map();
 const remember=(key,token,expiresAt)=>{
  for(const [k,v] of cache)if(v.expiresAt<=now())cache.delete(k);
  while(cache.size>=maxEntries)cache.delete(cache.keys().next().value);
  cache.set(key,{token,expiresAt});
 };
 // One issuer round trip per session and audience at a time: a page that opens 15 reads at once waits on the same exchange instead of making 15.
 const inflight=new Map();
 return async function exchange(subjectToken,service,{audiences,clientId,clientSecret,tokenEndpoint,maxLoginAgeSeconds,modulesVersion:switches}){
  if(typeof subjectToken!=="string"||!bearerShape.test(subjectToken))return denied(401,"identity_denied");
  const envName=AUDIENCE_ENV[service],audience=envName?audiences[envName]:undefined;
  if(typeof audience!=="string"||!audienceShape.test(audience)||typeof clientId!=="string"||!clientId||
     typeof clientSecret!=="string"||clientSecret.length<16||typeof tokenEndpoint!=="string")return denied(503,"service_token_not_configured");
  const key=createHash("sha256").update(subjectToken).update("\0").update(audience).update("\0").update(String(switches??"")).digest("base64url");
  const cached=cache.get(key);
  if(cached&&cached.expiresAt>now())return Object.freeze({ok:true,token:cached.token});
  cache.delete(key);
  const pending=inflight.get(key);
  if(pending)return pending;
  const request=issue(subjectToken,service,audience,key,{clientId,clientSecret,tokenEndpoint,maxLoginAgeSeconds,switches});
  inflight.set(key,request);
  try{return await request;}finally{if(inflight.get(key)===request)inflight.delete(key);}
 };
 async function issue(subjectToken,service,audience,key,{clientId,clientSecret,tokenEndpoint,maxLoginAgeSeconds,switches}){
  let response;
  try{
   response=await fetcher(tokenEndpoint,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json"},
    body:new URLSearchParams({grant_type:GRANT,subject_token:subjectToken,subject_token_type:ACCESS,requested_token_type:ACCESS,audience,client_id:clientId,client_secret:clientSecret,...(switches==null?{}:{modules_version:String(switches)})}).toString(),
    cache:"no-store",redirect:"error",signal:AbortSignal.timeout(6000)});
  }catch{return denied(503,"service_token_unavailable");}
  let body;
  try{body=await response.json();}catch{return denied(503,"service_token_unavailable");}
  if(response.status===400||response.status===401||response.status===403){
   if(body?.error==="invalid_target")return denied(403,"service_access_denied");
   if(body?.error==="invalid_grant"||body?.error==="invalid_token")return denied(401,"identity_denied");
   return denied(503,"service_token_unavailable");
  }
  const lifetime=Number(body?.expires_in);
  if(response.status!==200||body?.issued_token_type!==ACCESS||typeof body.token_type!=="string"||body.token_type.toLowerCase()!=="bearer"||
     typeof body.access_token!=="string"||!bearerShape.test(body.access_token)||!Number.isFinite(lifetime)||lifetime<30)return denied(503,"service_token_unavailable");
  let until=cacheUntil(body.access_token,service,lifetime,now(),maxLoginAgeSeconds);
  // The issuer could not read the switches and used an older list (or does not say which): asked again soon, but not by every read of one page.
  if(switches!=null&&!(body.modules_version>=switches))until=Math.min(until,now()+OLD_LIST_MS);
  if(until>now())remember(key,body.access_token,until);
  return Object.freeze({ok:true,token:body.access_token});
 }
}
