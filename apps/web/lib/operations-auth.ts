/**
 * Staff sign-in for the web server: configuration of the sign-in service, session cookies, and the origin and CSRF checks that every
 * staff route makes before it forwards a write. Used by all proxy routes under app/api.
 * Rules: only https addresses, the token stays in an HttpOnly cookie, and the job sign-in options work only when they are configured.
 */
import {createHash, randomBytes, timingSafeEqual} from "node:crypto";
import {NextResponse,type NextRequest} from "next/server";
import {demoLoginEnabled,demoReviewersOnly} from "./demo-login.mjs";
import {demoTicket} from "./app-shell/reviewer-proof.mjs";
import {installSyntheticPreviewFetch} from "./synthetic-preview/install.mjs";
import {syntheticInProcessEnabled} from "./synthetic-preview/oidc.mjs";

export const OPS_COOKIE={
  token:"__Host-synq_ops_access",
  state:"__Host-synq_ops_oauth_state",
  verifier:"__Host-synq_ops_oauth_verifier",
  csrf:"__Host-synq_ops_csrf",
  demoRole:"__Host-synq_ops_demo_role",
  /** The person who opened this job account came from the reviewer account: shows "Switch account" in the menu. It grants nothing.
   * With MEDICURIA_DEMO_LOGIN_FOR=reviewers it holds the signed proof of app-shell/reviewer-proof.mjs instead, and that proof is checked. */
  reviewer:"__Host-synq_ops_reviewer"
} as const;
export type OpsConfig={issuer:string;clientId:string;webOrigin:string;apiOrigin:string;clientSecret?:string};
function secureOrigin(value:string):string{
 const url=new URL(value);
 if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||url.pathname!=="/")
  throw new Error("operations_secure_origin_required");
 return url.origin;
}
/** Reads the sign-in settings of this installation. Throws when one is missing or not https, so no route works half configured. */
export function opsConfig():OpsConfig{
 installSyntheticPreviewFetch();
 const issuer=process.env.MEDICURIA_OPS_OIDC_ISSUER?.replace(/\/$/,"");
 const clientId=process.env.MEDICURIA_OPS_OIDC_CLIENT_ID;
 const web=process.env.MEDICURIA_OPS_WEB_ORIGIN;
 const api=process.env.MEDICURIA_OPS_API_ORIGIN;
 if(!issuer||!clientId||!web||!api||!/^[A-Za-z0-9_.:-]{3,120}$/.test(clientId))
  throw new Error("operations_identity_not_configured");
 const parsed=new URL(issuer);
 if(parsed.protocol!=="https:"||parsed.username||parsed.password||parsed.search||parsed.hash)
  throw new Error("operations_oidc_issuer_invalid");
 return {issuer,clientId,webOrigin:secureOrigin(web),apiOrigin:secureOrigin(api),
  clientSecret:process.env.MEDICURIA_OPS_OIDC_CLIENT_SECRET};
}
/** Compares two secrets in constant time, so that the answer time tells nothing about them. */
export function opsEqual(a:string,b:string):boolean{
 const one=new TextEncoder().encode(a),two=new TextEncoder().encode(b);
 return one.length===two.length && timingSafeEqual(one,two);
}
export function opsRandom(){return randomBytes(32).toString("base64url");}
export function opsChallenge(verifier:string){
 return createHash("sha256").update(verifier,"ascii").digest("base64url");
}
export function opsCallback(config:OpsConfig){
 return config.webOrigin+"/api/operations/auth/callback";
}
export type OidcDiscovery={issuer:string;authorization_endpoint:string;token_endpoint:string};
// The discovery document is public issuer metadata (same for every user). Keeping a validated copy for a few minutes saves one
// HTTPS round trip on every /login render and sign-in start. Only successes are kept, so an issuer outage is retried at once.
const DISCOVERY_KEEP_MS=300_000;
const discoveryKept=new Map<string,{value:OidcDiscovery;at:number}>();
export async function opsDiscovery(config:OpsConfig):Promise<OidcDiscovery>{
 const kept=discoveryKept.get(config.issuer);
 if(kept&&Date.now()-kept.at<DISCOVERY_KEEP_MS)return kept.value;
 const value=await fetchOpsDiscovery(config);
 discoveryKept.set(config.issuer,{value,at:Date.now()});
 return value;
}
/** Reads the sign-in service's own description. Its addresses must be https and on the issuer's own origin; anything else throws. */
async function fetchOpsDiscovery(config:OpsConfig):Promise<OidcDiscovery>{
 installSyntheticPreviewFetch();
 const endpoint=config.issuer+"/.well-known/openid-configuration";
 const response=await fetch(endpoint,{cache:"no-store",signal:AbortSignal.timeout(3000)});
 if(!response.ok)throw new Error("operations_oidc_unavailable");
 const json=await response.json() as Partial<OidcDiscovery>;
 const issuerOrigin=new URL(config.issuer).origin;
 for(const value of [json.authorization_endpoint,json.token_endpoint]){
  if(!value||new URL(value).protocol!=="https:"||new URL(value).origin!==issuerOrigin)
   throw new Error("operations_oidc_untrusted_endpoint");
 }
 if(json.issuer!==config.issuer)throw new Error("operations_oidc_issuer_mismatch");
 return json as OidcDiscovery;
}
const LOOPBACK=new Set(["localhost","127.0.0.1","[::1]"]);
/** The addresses this hospital's web app is opened under: its own name (https, any port), or this computer itself. The in-process preview has no fixed name. */
function ownAddress(origin:string,config:OpsConfig):boolean{
 if(syntheticInProcessEnabled(process.env))return true;
 try{
  const url=new URL(origin);
  return LOOPBACK.has(url.hostname)||(url.protocol==="https:"&&url.hostname===new URL(config.webOrigin).hostname);
 }catch{return false;}
}
export function opsRequestOrigin(request:NextRequest,config:OpsConfig):string{
 if(!demoLoginEnabled(process.env))return config.webOrigin;
 const proto=request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim()||request.nextUrl.protocol.replace(/:$/,"");
 const host=request.headers.get("x-forwarded-host")?.split(",")[0]?.trim()||request.headers.get("host")?.trim();
 if(host&&(proto==="https"||proto==="http")){
  try{const origin=new URL(`${proto}://${host}`).origin;if(ownAddress(origin,config))return origin;}catch{/* not a host name */}
 }
 return config.webOrigin;
}
export function opsCheckOrigin(request:NextRequest,config:OpsConfig){
 const origin=request.headers.get("origin");
 if(origin===config.webOrigin)return true;
 if(demoLoginEnabled(process.env)&&origin&&ownAddress(origin,config)){
  if(origin===opsRequestOrigin(request,config))return true;
  const host=request.headers.get("x-forwarded-host")?.split(",")[0]?.trim()||request.headers.get("host")?.trim();
  try{if(host&&new URL(origin).host===host)return true;}catch{/* invalid origin */}
 }
 return false;
}
export function opsCheckCsrf(request:NextRequest){
 const cookie=request.cookies.get(OPS_COOKIE.csrf)?.value;
 const header=request.headers.get("x-synq-ops-csrf");
 return !!cookie&&!!header&&opsEqual(cookie,header)&&cookie.length>=32;
}
export const opsCookieDefaults={secure:true,httpOnly:true,path:"/",sameSite:"lax" as const};
/**
 * Only the in-process preview is shown inside another site's frame and needs "none". With the job buttons on, a cookie of the whole site is "lax"
 * at most: the issuer may have another name there, and the first page after signing in must already see the session. A cookie of one address stays as asked.
 */
export function opsCookieOptions(extra:Record<string,unknown>={}){
 const options={...opsCookieDefaults,...extra};
 if(!demoLoginEnabled(process.env))return options;
 if(syntheticInProcessEnabled(process.env))return {...options,secure:true,sameSite:"none" as const};
 return {...options,secure:true,sameSite:options.path==="/"?"lax" as const:options.sameSite};
}
/** Sets the state and PKCE cookies and redirects to the issuer. loginHint and demoRole are added only by the gated demo route;
 * demoRole is sent only alongside a login hint and only as a plain slug (the issuer checks the same shape again). */
export async function opsBeginLogin(loginHint?:string,demoRole?:string):Promise<NextResponse>{
 const config=opsConfig(),discovery=await opsDiscovery(config);
 const state=opsRandom(),verifier=opsRandom();
 const url=new URL(discovery.authorization_endpoint);
 // No nonce: it protects an ID token, and none is used here. State and the PKCE challenge bind the answer to this browser.
 const entries:Record<string,string>={
  response_type:"code",client_id:config.clientId,redirect_uri:opsCallback(config),
  scope:"openid profile",state,code_challenge:opsChallenge(verifier),
  code_challenge_method:"S256",prompt:"login"
 };
 if(loginHint)entries.login_hint=loginHint;
 if(loginHint&&demoRole&&/^[a-z][a-z-]{0,47}$/.test(demoRole))entries.demo_role=demoRole;
 // Reviewers only: the issuer opens a job account without a password only with this web server's own signed request.
 if(loginHint&&demoReviewersOnly(process.env))entries.demo_ticket=demoTicket(config.clientSecret,entries);
 for(const [name,value] of Object.entries(entries))url.searchParams.set(name,value);
 const response=NextResponse.redirect(url,loginHint?303:302);
 response.cookies.set(OPS_COOKIE.state,state,opsCookieOptions({maxAge:300}));
 response.cookies.set(OPS_COOKIE.verifier,verifier,opsCookieOptions({maxAge:300}));
 return response;
}
