/**
 * Resolves the clinical staff context for a request from the staff session cookie: exchanges the session token for a clinical-audience token, then asks clinical-core who
 * that token is. Actor, tenant, facility and capabilities therefore come only from the service's own verification of its own token, never from the browser.
 * Configuration is all-or-nothing and there is no fallback; a failure is a refusal by admission(). It is re-resolved on each request, so nothing long-lived is cached here.
 */
import {createServiceTokenExchanger} from "./service-token-exchange.mjs";

const COOKIE="__Host-synq_ops_access";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const capability=/^[a-z][a-z0-9:._-]{2,63}$/;
const SESSION_MS=60000;
const exchangers=new WeakMap();
function exchangerFor(fetcher){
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
async function tokenEndpoint(env,fetcher){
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
  Array.isArray(b.capabilities)&&b.capabilities.length>0&&b.capabilities.length<=128&&new Set(b.capabilities).size===b.capabilities.length&&b.capabilities.every(c=>typeof c==="string"&&capability.test(c));
}
/**
 * clinical-core calls the patient read right patient:read; the BFF gates call it patient:view. This is the one place the two names meet. It only renames a right the
 * service itself returned for this verified token, so no right is created, and the service still enforces patient:read on every upstream call.
 */
export function toBffCapabilities(capabilities){
 return [...new Set(capabilities.map(c=>c==="patient:read"?"patient:view":c))];
}
/** Throws on anything other than a verified session; admission() turns that into 401. */
export function createExchangedSessionResolver({env,origin,fetcher=fetch,now=Date.now,exchange=exchangerFor(fetcher)}){
 return async request=>{
  const subject=sessionToken(request);
  if(!subject)throw new Error("no session");
  const endpoint=await tokenEndpoint(env,fetcher);
  const result=await exchange(subject,"clinical",{audiences:env,clientId:env.MEDICURIA_OPS_OIDC_CLIENT_ID,clientSecret:env.MEDICURIA_OPS_OIDC_CLIENT_SECRET,tokenEndpoint:endpoint,maxLoginAgeSeconds:env.MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS});
  if(!result.ok)throw new Error(result.error);
  const r=await fetcher(origin+"/api/v1/security/session",{headers:{Accept:"application/json",Authorization:"Bearer "+result.token},cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(7000)});
  if(r.status!==200)throw new Error("session refused");
  const body=await r.json();
  if(!validSession(body))throw new Error("invalid session");
  return Object.freeze({...body,capabilities:toBffCapabilities(body.capabilities),bearer:result.token,sessionExpiresAt:now()+SESSION_MS});
 };
}
