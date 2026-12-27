/**
 * Resolves the clinical staff context for a request from the staff session cookie: exchanges the session token for a clinical-audience token, then asks clinical-core who
 * that token is. Actor, tenant, facility and capabilities therefore come only from the service's own verification of its own token, never from the browser.
 * Configuration is all-or-nothing and there is no fallback. A failure lets nobody in; it is a SessionNotRead that says whether the session was refused
 * (401) or could not be read just now (503). The person and their rights are re-resolved on each request and never kept.
 * Only the issuer's public discovery document (which address exchanges tokens) is kept, for five minutes.
 */
import {createServiceTokenExchanger,sharedServiceTokenExchanger} from "./service-token-exchange.mjs";

const COOKIE="__Host-synq_ops_access";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const capability=/^[a-z][a-z0-9:._-]{2,63}$/;
const SESSION_MS=60000;
/**
 * Why no session came. 401: the person is not signed in, or a service refused this session. 404: signed in, but without any right here. 503: a service was
 * slow, down or answered nonsense; that says nothing about the session, so the page reads again and nobody is told that their sign-in has ended.
 */
export class SessionNotRead extends Error{
 constructor(message,status){super(message);this.name="SessionNotRead";this.status=status;}
}
const exchangers=new WeakMap();
function exchangerFor(fetcher){
 // The web server's own fetch: one memory of exchanged tokens with the other proxies.
 if(fetcher===globalThis.fetch)return sharedServiceTokenExchanger();
 let e=exchangers.get(fetcher);
 if(!e){e=createServiceTokenExchanger({fetcher});exchangers.set(fetcher,e);}
 return e;
}

export function exchangeSessionConfigured(env){
 return ["MEDICURIA_OPS_OIDC_ISSUER","MEDICURIA_OPS_OIDC_CLIENT_ID","MEDICURIA_OPS_OIDC_CLIENT_SECRET","MEDICURIA_CLINICAL_OIDC_AUDIENCE"].every(n=>typeof env?.[n]==="string"&&env[n].length>0);
}
function sessionToken(request){
 const parts=(request.headers.get("cookie")||"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+"="));
 return parts.length===1?parts[0].slice(COOKIE.length+1):null;
}
// The same five minutes as lib/service-token.ts: this was one more HTTPS call to the issuer before every clinical read. Calls that arrive together
// share one read; a failed read is not kept, so an issuer outage still refuses and the next call asks again.
const DISCOVERY_KEEP_MS=300_000;
const endpoints=new WeakMap();
function tokenEndpoint(env,fetcher){
 const issuer=env.MEDICURIA_OPS_OIDC_ISSUER,now=Date.now();
 let kept=endpoints.get(fetcher);
 if(!kept){kept=new Map();endpoints.set(fetcher,kept);}
 const hit=kept.get(issuer);
 if(hit&&hit.until>now)return hit.value;
 const entry={until:now+DISCOVERY_KEEP_MS,value:readTokenEndpoint(env,fetcher)};
 kept.set(issuer,entry);
 entry.value.catch(()=>{if(kept.get(issuer)===entry)kept.delete(issuer);});
 return entry.value;
}
async function readTokenEndpoint(env,fetcher){
 const issuer=env.MEDICURIA_OPS_OIDC_ISSUER.replace(/\/$/,"");
 if(!issuer.startsWith("https://"))throw new Error("issuer");
 const r=await fetcher(issuer+"/.well-known/openid-configuration",{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(6000)});
 if(r.status!==200)throw new Error("discovery");
 const d=await r.json();
 if(d.issuer!==issuer||typeof d.token_endpoint!=="string"||new URL(d.token_endpoint).origin!==new URL(issuer).origin)throw new Error("discovery");
 return d.token_endpoint;
}
function validSession(b){
 return b&&Object.keys(b).sort().join(",")==="actorId,capabilities,facilityId,tenantId"&&[b.actorId,b.tenantId,b.facilityId].every(x=>typeof x==="string"&&uuid.test(x))&&
  Array.isArray(b.capabilities)&&b.capabilities.length>0&&b.capabilities.length<=512&&new Set(b.capabilities).size===b.capabilities.length&&b.capabilities.every(c=>typeof c==="string"&&capability.test(c));
}
/**
 * clinical-core calls the patient read right patient:read; the BFF gates call it patient:view. This is the one place the two names meet. It only renames a right the
 * service itself returned for this verified token, so no right is created, and the service still enforces patient:read on every upstream call.
 */
export function toBffCapabilities(capabilities){
 return [...new Set(capabilities.map(c=>c==="patient:read"?"patient:view":c))];
}
/**
 * Throws SessionNotRead on anything other than a verified session; admission() answers with its status. `beside` is called with the exchanged bearer as the session read
 * starts, so a second read of the same admission can travel at the same time; its answer counts only when the session was accepted.
 */
export function createExchangedSessionResolver({env,origin,fetcher=fetch,now=Date.now,exchange=exchangerFor(fetcher),beside=null}){
 return async request=>{
  try{return await resolve(request);}
  catch(e){throw e instanceof SessionNotRead?e:new SessionNotRead("session unavailable",503);}
 };
 async function resolve(request){
  const subject=sessionToken(request);
  if(!subject)throw new SessionNotRead("no session",401);
  const endpoint=await tokenEndpoint(env,fetcher);
  const result=await exchange(subject,"clinical",{audiences:env,clientId:env.MEDICURIA_OPS_OIDC_CLIENT_ID,clientSecret:env.MEDICURIA_OPS_OIDC_CLIENT_SECRET,tokenEndpoint:endpoint,maxLoginAgeSeconds:env.MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS});
  if(!result.ok)throw new SessionNotRead(result.error,result.status===503?503:401);
  beside?.(result.token);
  const r=await fetcher(origin+"/api/v1/security/session",{headers:{Accept:"application/json",Authorization:"Bearer "+result.token},cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(7000)});
  if(r.status!==200)throw new SessionNotRead("session refused",r.status===401||r.status===403?401:503);
  const body=await r.json();
  if(Array.isArray(body?.capabilities)&&!body.capabilities.length)throw new SessionNotRead("no right",404);
  if(!validSession(body))throw new SessionNotRead("invalid session",503);
  return Object.freeze({...body,capabilities:toBffCapabilities(body.capabilities),bearer:result.token,sessionExpiresAt:now()+SESSION_MS});
 }
}
