/**
 * Navigation status for the app shell. Convenience only: the BFFs and services keep enforcing every gate, grant and policy.
 * Each status comes from a real signal (gate state, deployment configuration, the session and the issuer's answer to the
 * service-token exchange). When no signal can decide, the status stays "check", never "available".
 */
import {moduleAuthorized} from "../issue71-module-gate.mjs";

export const STATUS=Object.freeze({AVAILABLE:"available",OFF:"off",SETUP:"setup",ROLE:"role",UNREACHABLE:"unreachable",CHECK:"check",SIGNIN:"signin"});

/**
 * @param module catalog module {id,gated,originEnv,service,permissionPrefixes}
 * @param env deployment environment
 * @param session {signedIn:boolean,identityReady:boolean}
 * @param exchange map of service -> {ok:boolean,status?:number,permissions?:string[]|null}
 */
export function moduleStatus(module,env,session,exchange){
 if(module.gated&&!moduleAuthorized(module.id,env))return STATUS.OFF;
 if(!session.identityReady||!env?.[module.originEnv])return STATUS.SETUP;
 if(!session.signedIn)return STATUS.SIGNIN;
 if(!module.service)return STATUS.CHECK;
 const result=exchange?.[module.service];
 if(!result)return STATUS.CHECK;
 if(!result.ok){
  if(result.status===403)return STATUS.ROLE;
  if(result.status===401)return STATUS.SIGNIN;
  return result.error==="service_token_not_configured"?STATUS.SETUP:STATUS.UNREACHABLE;
 }
 if(!Array.isArray(result.permissions))return STATUS.CHECK;
 return result.permissions.some(p=>module.permissionPrefixes.some(prefix=>p.startsWith(prefix)))?STATUS.AVAILABLE:STATUS.ROLE;
}

/** True when a code means the screen cannot serve anyone in this state, as opposed to a business rule on one action. */
export function isRefusalCode(code){
 return typeof code==="string"&&/^(module_not_authorized|identity_denied|service_access_denied|forbidden|permission_denied|workforce_shift_inactive)$|not_configured|not_integrated|not_deployed|_unavailable$/.test(code);
}
/** Plain reason for a BFF refusal so one component can explain it the same way everywhere. */
export function refusalKind(status,code){
 const c=typeof code==="string"?code:"";
 if(c==="module_not_authorized")return "off";
 if(status===401||c==="identity_denied")return "signin";
 if(c==="workforce_shift_inactive")return "shift";
 if(status===403||/service_access_denied|forbidden|permission_denied/.test(c))return "role";
 if(/not_configured|not_integrated|not_deployed/.test(c))return "setup";
 return "unreachable";
}
