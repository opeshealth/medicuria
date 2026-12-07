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

export type ShellState={
 signedIn:boolean;identityReady:boolean;
 user:string|null;facility:string|null;
 statuses:Record<string,ModuleStatus>;
 scopeKey?:string|null;
 /** One-way tag of this sign-in. It only says whose remembered role menu the browser holds. */
 sessionTag?:string|null;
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

/** The clinical token carries no permissions: clinical-core says which capabilities this bearer holds. Unknown stays unknown. */
async function clinicalCapabilities(bearer:string):Promise<ExchangeResult>{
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
 if(!bearer.ok)return {result:{ok:false,status:bearer.status,error:bearer.error},facility:null};
 const audience=process.env[AUDIENCE_ENV[service]]||"";
 const claims=verifiedClaims(bearer.token,{issuer,audience,jwks});
 // A token without a permissions claim (the clinical contract) leaves access to be decided by the service.
 const granted=claims&&Array.isArray(claims.medicuria_permissions)?claims.medicuria_permissions.filter((p):p is string=>typeof p==="string"):null;
 const result:ExchangeResult=service==="clinical"&&!granted?await clinicalCapabilities(bearer.token):{ok:true,permissions:granted};
 return {result,facility:short(claims?.medicuria_facility)||short(claims?.facility_id),scope:claims};
}

/** Server only. Reads the HttpOnly session and turns real signals into module statuses; no token or grant reaches the browser. */
export const loadShellState=cache(async():Promise<ShellState>=>{
 const token=(await cookies()).get(OPS_COOKIE.token)?.value;
 let config:ReturnType<typeof opsConfig>|null=null;
 try{config=opsConfig();}catch{/* identity is not configured */}
 const identityReady=!!config?.clientSecret;
 let claims:VerifiedClaims|null=null,jwks:unknown=null;
 if(token&&config){
  try{jwks=await fetchIssuerJwks(config.issuer);claims=verifiedClaims(token,{issuer:config.issuer,audience:config.clientId,jwks});}
  catch{/* issuer unreachable: treated as not signed in, the server refuses anyway */}
 }
 const signedIn=!!claims;
 const exchanges:Record<string,ExchangeResult>={};
 let facility:string|null=null;
 let scopeKey:string|null=null;
 if(signedIn&&token&&config){
  const issuer=config.issuer;
  const answers=await Promise.all(services.map(service=>exchangeResult(token,service,issuer,jwks)));
  services.forEach((service,i)=>{exchanges[service]=answers[i].result;facility=facility||answers[i].facility;});
  scopeKey=workspaceScopeKey(token,answers.map((answer,i)=>({service:services[i],scope:answer.scope??null,result:answer.result})));
 }
 // Fail closed: a module whose access could not be decided ("check") is not offered in any menu, action or dashboard.
 const statuses={...Object.fromEntries(modules.map(m=>{const status=moduleStatus(m,process.env,{signedIn,identityReady},exchanges);return [m.id,status==="check"?"unreachable" as const:status];})),...featureStatuses(exchanges)};
 return {signedIn,identityReady,user:claims?displayName(claims):null,facility,statuses,scopeKey,sessionTag:sessionTag(claims?.sub,claims?.auth_time??claims?.iat)};
});
