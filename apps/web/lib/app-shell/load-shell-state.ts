/**
 * Reads who is signed in and what they may open, on the server, for the bar and the menu. It decides what is shown; every service still checks each
 * request itself.
 */
import {createHash} from "node:crypto";
import {cache} from "react";
import {cookies} from "next/headers";
import {OPS_COOKIE,opsConfig} from "../operations-auth";
import {serviceBearer,type ServiceName} from "../service-token";
import {AUDIENCE_ENV} from "../service-token-exchange.mjs";
import {fetchIssuerJwks} from "../verified-oidc-session.mjs";
import {verifiedClaims,type VerifiedClaims} from "./verified-claims.mjs";
import {featureStatuses,moduleStatus,type ExchangeResult,type ModuleStatus} from "./module-status.mjs";
import catalog from "./catalog.json";
import {sessionTag,workspaceScopeKey} from "./scope-key.mjs";
import {rightsLate} from "./rights-late.mjs";
import {hiddenMenuEntries,resolveRoleProfile} from "./role-profile.mjs";
import {holdsSecondJob} from "./second-job.mjs";
import {dashboardProfile} from "./role-nav.mjs";
import {ownHomePage} from "./own-home";
import {demoLoginEnabled,demoReviewersOnly,demoRole} from "../demo-login.mjs";
import {isReviewerPersona} from "./reviewer.mjs";
import {readReviewerProof} from "./reviewer-proof.mjs";
import {sessionId} from "../session-renewal.mjs";
import {modulesOff,modulesVersion} from "../modules-off.mjs";
import {readShellPerson,type ShellPerson} from "./shell-person";

export type ShellState={
 signedIn:boolean;identityReady:boolean;
 /** The person's own name from their staff record, else the account's name: one name for the bar and every welcome card. */
 user:string|null;facility:string|null;
 /** The account's name from the sign-in token (for job sign-ins the job, "Doctor"), when user is the person's own name. */
 account?:string|null;
 /** The signed-in person's words, read on the server; null when they could not be read in time (the bar then reads them in the browser). */
 person?:ShellPerson|null;
 statuses:Record<string,ModuleStatus>;
 scopeKey?:string|null;
 /** One-way tag of this sign-in. It only says whose remembered role menu the browser holds. */
 sessionTag?:string|null;
 /** Role menu profile (role-nav.json) from verified claims or granted permissions; null when unknown. Chooses a menu only, grants nothing. */
 roleProfile?:string|null;
 /** The person holds rights of a job other than the one the menu is drawn for: "All my pages" is then offered in every menu. Presentation only. */
 severalJobs?:boolean;
 /** The address of this job's "My work" when it is a page of its own (own-home.ts), so the menu can mark "My work" there; null when /workforce shows it. */
 homePage?:string|null;
 /** A service did not say in time what this person may open, so menu lines or pages may be missing: the shell says so and asks again. */
 rightsLate?:boolean;
 /** Menu entries (screen ids or address prefixes) this session is known not to hold any permission for. No grant itself reaches the browser. */
 hiddenMenu?:string[];
 /** The signed-in person's own subject, for hiding an approve action from its proposer (presentation only; services enforce). */
 staffId?:string|null;
 /** The viewer holds pharmacy.stock.approve (head of pharmacy): shows the supplier money tabs. Presentation only; services enforce. */
 pharmacyAccounts?:boolean;
 /** The viewer holds pharmacy.stock.propose: may register batches and record movements. Presentation only; the service enforces. */
 pharmacyRecords?:boolean;
 /** The viewer holds pharmacy.config.propose: may propose a pharmacy rule or classify a medicine. Presentation only; the service enforces. */
 pharmacyRules?:boolean;
 /** How the viewer dispenses: "technician" holds pharmacy.dispense without the pharmacist's right to settle exceptions (the rule pharmacy-core
  * applies); null when they do not dispense. Chooses the pages and the wording; the service enforces. */
 pharmacyDispenser?:"pharmacist"|"technician"|null;
 /** The hospital administrator who reviews the platform, also inside a job account they opened: shows "Switch account". Presentation only. */
 reviewer?:boolean;
 /** The viewer holds m21:match (supplier invoice matching and credit notes): shows the stock 360 money tabs. Presentation only; services enforce. */
 stockAccounts?:boolean;
};

const short=(value:unknown)=>typeof value==="string"&&value?value.slice(0,8):null;
// Staff see a plain job title: the demo data marker and the internal module code at the front of a name are not shown.
const plainName=(value:string)=>{
 const name=value.replace(/^SYNTHETIC\s+/i,"").replace(/^M\d{2}\s+/,"").trim()||value;
 return name.charAt(0).toUpperCase()+name.slice(1);
};
const displayName=(claims:VerifiedClaims)=>{
 for(const value of [claims.name,claims.preferred_username])
  if(typeof value==="string"&&value.length>0&&value.length<=80)return plainName(value);
 // Never show the raw subject: without a name, the shell shows a neutral role label.
 return "Staff member";
};
const modules=catalog.groups.flatMap(group=>group.modules);
const services=[...new Set([...modules.map(m=>m.service).filter((s):s is ServiceName=>!!s),"programmes" as ServiceName])];

/** Per-process memory of answers that are slow to fetch and identical between page loads. Only successful answers are kept, never errors.
 * JWKS_TTL_MS is a cache lifetime for the identity provider's signing keys (software timing, not a hospital choice): a rotated key is picked up within five minutes. */
const CAPABILITY_TTL_MS=30_000,JWKS_TTL_MS=5*60_000,CAPABILITY_MAX=500;
const capabilityCache=new Map<string,{expires:number;result:ExchangeResult}>();
const jwksCache=new Map<string,{expires:number;value:Promise<unknown>}>();
/** The issuer keys, shared for five minutes; requests that arrive together share one fetch, and a failed fetch is forgotten at once. */
function cachedIssuerJwks(issuer:string):Promise<unknown>{
 const now=Date.now(),hit=jwksCache.get(issuer);
 if(hit&&hit.expires>now)return hit.value;
 const value=fetchIssuerJwks(issuer);
 jwksCache.set(issuer,{expires:now+JWKS_TTL_MS,value});
 value.catch(()=>{if(jwksCache.get(issuer)?.value===value)jwksCache.delete(issuer);});
 return value;
}
/** The public keys, asked for a second time when the first read failed: one lost answer sent a signed-in person to the sign-in page. The token is checked as before. */
const issuerJwks=(issuer:string)=>cachedIssuerJwks(issuer).catch(()=>cachedIssuerJwks(issuer));
/** The capabilities of one clinical bearer, kept 30 s under a hash of the bearer (never the bearer itself) and of the version of the module switches. */
async function clinicalCapabilities(bearer:string):Promise<ExchangeResult>{
 const key=createHash("sha256").update(bearer).update("\0").update(String(await modulesVersion()??"")).digest("hex"),now=Date.now(),hit=capabilityCache.get(key);
 if(hit&&hit.expires>now)return hit.result;
 const result=await fetchClinicalCapabilities(bearer);
 if(result.ok&&Array.isArray(result.permissions)){
  if(capabilityCache.size>=CAPABILITY_MAX)for(const [k,v] of capabilityCache)if(v.expires<=now||capabilityCache.size>=CAPABILITY_MAX)capabilityCache.delete(k);
  capabilityCache.set(key,{expires:now+CAPABILITY_TTL_MS,result});
 }
 return result;
}

/** The clinical token carries no permissions: clinical-core says which capabilities this bearer holds. Unknown stays unknown. */
async function fetchClinicalCapabilities(bearer:string):Promise<ExchangeResult>{
 const origin=process.env.MEDICURIA_CLINICAL_API_ORIGIN;
 const unknown:ExchangeResult={ok:true,permissions:null};
 if(!origin)return unknown;
 try{
  const res=await fetch(origin.replace(/\/$/,"")+"/api/v1/security/session",{headers:{Accept:"application/json",Authorization:"Bearer "+bearer},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(3000)});
  if(res.status===401||res.status===403)return {ok:false,status:res.status};
  if(!res.ok)return unknown;
  const body=await res.json() as {capabilities?:unknown};
  return Array.isArray(body.capabilities)?{ok:true,permissions:body.capabilities.filter((c):c is string=>typeof c==="string")}:unknown;
 }catch{return unknown;}
}

async function exchangeResult(token:string,service:ServiceName,issuer:string,jwks:unknown):Promise<{result:ExchangeResult;facility:string|null;scope?:unknown}>{
 const bearer=await Promise.race([
  serviceBearer(token,service),
  new Promise<null>(resolve=>setTimeout(()=>resolve(null),3000)),
 ]);
 if(!bearer)return {result:{ok:false,status:503,error:"service_token_unavailable"},facility:null};
 // Every right of the person here belongs to switched-off modules. The answer is known: nothing is held, and the other modules are not "unreachable".
 if(!bearer.ok&&bearer.error==="module_not_authorized")return {result:{ok:true,permissions:[]},facility:null};
 if(!bearer.ok)return {result:{ok:false,status:bearer.status,error:bearer.error},facility:null};
 const audience=process.env[AUDIENCE_ENV[service]]||"";
 const claims=verifiedClaims(bearer.token,{issuer,audience,jwks});
 // A token without a permissions claim (the clinical contract) leaves access to be decided by the service.
 const granted=claims&&Array.isArray(claims.medicuria_permissions)?claims.medicuria_permissions.filter((p):p is string=>typeof p==="string"):null;
 const result:ExchangeResult=service==="clinical"&&!granted?await clinicalCapabilities(bearer.token):{ok:true,permissions:granted};
 return {result,facility:short(claims?.medicuria_facility)||short(claims?.facility_id),scope:claims};
}

/** Server only. Reads the HttpOnly session and turns real signals into module statuses; no token or grant reaches the browser. */
const readSession=cache(async():Promise<ShellState>=>{
 let config:ReturnType<typeof opsConfig>|null=null;
 try{config=opsConfig();}catch{/* identity is not configured */}
 const identityReady=!!config?.clientSecret;
 // The session cookie, the issuer keys and the module switches are independent: read them at once (keys and switches come from memory).
 const [jar,keys,switches]=await Promise.all([cookies(),config?issuerJwks(config.issuer).then(value=>({value}),()=>null):Promise.resolve(null),modulesOff()]);
 const token=jar.get(OPS_COOKIE.token)?.value;
 let claims:VerifiedClaims|null=null,jwks:unknown=null;
 if(token&&config&&keys){
  try{jwks=keys.value;claims=verifiedClaims(token,{issuer:config.issuer,audience:config.clientId,jwks});}
  catch{/* invalid token or unreachable issuer: treated as not signed in, the server refuses anyway */}
 }
 const signedIn=!!claims;
 const exchanges:Record<string,ExchangeResult>={};
 let facility:string|null=null;
 let scopeKey:string|null=null;
 if(signedIn&&token&&config){
  const issuer=config.issuer;
  const answers=await Promise.all(services.map(service=>exchangeResult(token,service,issuer,jwks)));
  services.forEach((service,i)=>{exchanges[service]=answers[i].result;facility=facility||answers[i].facility;});
  // Every token of one sign-in carries the same sid, so a renewal does not empty the open forms. A token without one counts as its own sign-in.
  scopeKey=workspaceScopeKey(typeof claims?.sid==="string"?"sid:"+claims.sid:token,answers.map((answer,i)=>({service:services[i],scope:answer.scope??null,result:answer.result})));
 }
 // The role menu follows the signed-in person: a role claim of the identity provider, then (synthetic stack only) the demo sign-in the
 // issuer signed into the token, then the persona claim, then the permissions the services granted. Never the display name.
 const known:Record<string,string[]|null>=Object.fromEntries(Object.entries(exchanges).map(([service,result])=>[service,result.ok?result.permissions??null:null]));
 // The demo card counts only when it belongs to the persona the issuer signed in (a card of another persona is ignored).
 const card=claims&&demoLoginEnabled(process.env)?demoRole(claims.medicuria_role):null;
 const demo=card&&(claims?.medicuria_persona===undefined||claims.medicuria_persona===card.persona)?card:null;
 const roleProfile=signedIn?resolveRoleProfile({claims,demoMenu:demo?.menu??null,permissions:Object.values(known).flatMap(list=>list??[])}):null;
 // Fail closed: a module whose access could not be decided ("check") is not offered in any menu, action or dashboard.
 const statuses={...Object.fromEntries(modules.map(m=>{const status=moduleStatus(m,process.env,{signedIn,identityReady},exchanges,switches.off);return [m.id,status==="check"?"unreachable" as const:status];})),...featureStatuses(exchanges,switches.off)};
 const reviewer=signedIn&&demoLoginEnabled(process.env)&&(demoReviewersOnly(process.env)
  ?readReviewerProof(config?.clientSecret,jar.get(OPS_COOKIE.reviewer)?.value,sessionId(claims))!==null
  :isReviewerPersona(claims?.medicuria_persona)||jar.get(OPS_COOKIE.reviewer)?.value==="1");
 return {signedIn,identityReady,user:claims?displayName(claims):null,facility,statuses,scopeKey,sessionTag:sessionTag(claims?.sub,claims?.auth_time??claims?.iat),roleProfile,severalJobs:signedIn&&holdsSecondJob(dashboardProfile(roleProfile),Object.values(known).flatMap(list=>list??[])),homePage:ownHomePage(roleProfile,statuses),rightsLate:signedIn&&rightsLate(exchanges),hiddenMenu:signedIn?hiddenMenuEntries(known):[],staffId:signedIn&&typeof claims?.sub==="string"?claims.sub:null,pharmacyDispenser:!signedIn||!known.pharmacy?.includes("pharmacy.dispense")?null:known.pharmacy.includes("pharmacy.exception.resolve")?"pharmacist":"technician",pharmacyRecords:signedIn&&(known.pharmacy?.includes("pharmacy.stock.propose")??false),pharmacyRules:signedIn&&(known.pharmacy?.includes("pharmacy.config.propose")??false),pharmacyAccounts:signedIn&&Object.values(known).some(l=>l?.includes("pharmacy.stock.approve")),stockAccounts:signedIn&&(known.operations?.includes("m21:match")??false),reviewer};
});

/** The session with the person's own name, position and department, read at the same time, so the first picture names the person and nothing is
 * replaced afterwards. The record is used only for a session the token check accepted. */
export const loadShellState=cache(async():Promise<ShellState>=>{
 const token=(await cookies()).get(OPS_COOKIE.token)?.value;
 const [state,person]=await Promise.all([readSession(),token?readShellPerson(token):Promise.resolve(null)]);
 return state.signedIn&&person?{...state,person,account:state.user,user:person.name??state.user}:state;
});
