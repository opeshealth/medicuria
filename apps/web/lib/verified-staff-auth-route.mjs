/**
 * Medicuria P03-B0064: explicit, verified, server-only Next.js identity bridge.
 * This process-local binding does not create credentials, DB connections or
 * authorize users. Deployment must bootstrap a verified runtime from trusted
 * TLS DB clients/IdP configuration before enabling the auth API routes.
 * A missing bootstrap always returns a private 503, never demo identity.
 */
import {assertVerifiedStaffIdentityRuntime}
 from "./staff-identity-runtime.mjs";
import {assertSafeStaffAuthResponse} from "./identity-http-response-policy.mjs";
import {requireClinicalIdentitySafety} from "./clinical-identity-safety.mjs";
const SAFE_HEADERS=Object.freeze({
 "Cache-Control":"no-store, private",
 "Pragma":"no-cache",
 "Referrer-Policy":"no-referrer",
 "X-Content-Type-Options":"nosniff"
});
export class StaffRouteBootstrapError extends Error{
 constructor(){super("staff_route_bootstrap_denied");this.name="StaffRouteBootstrapError";}
}
const deny=()=>{throw new StaffRouteBootstrapError();};
// Next can load instrumentation and route handlers from different bundles in the same Node process.
const runtimeKey=Symbol.for("org.medicuria.p03.verifiedStaffRouteRuntime");

export function bindVerifiedStaffRouteRuntime(runtime){
 try{assertVerifiedStaffIdentityRuntime(runtime);}catch{deny();}
 if(!runtime?.http||!["start","callback","logout"].every(x=>typeof runtime.http[x]==="function"))deny();
 const installed=globalThis[runtimeKey];
 if(installed&&installed!==runtime)deny();
 if(!installed)Object.defineProperty(globalThis,runtimeKey,{value:runtime});
 return Object.freeze({bound:true});
}
export function boundClinicalAuthority(env){
 const runtime=globalThis[runtimeKey];
 if(!runtime)return null;
 try{requireClinicalIdentitySafety(env);}catch{return null;}
 const cfg=runtime.configuration;
 if(cfg.publicOrigin!==env.MEDICURIA_PUBLIC_ORIGIN||
    cfg.trustedCellOrigin!==env.MEDICURIA_TRUSTED_CELL_ORIGIN||
    cfg.expectedTenantId!==env.MEDICURIA_EXPECTED_TENANT_ID||
    cfg.expectedFacilityId!==env.MEDICURIA_EXPECTED_FACILITY_ID)return null;
 return {authorize:runtime.authorize,auditWriter:runtime.auditWriter};
}
export function staffRouteNotReady(){
 return new Response(null,{status:503,headers:SAFE_HEADERS});
}
export async function dispatchVerifiedStaffAuthRoute(operation,request){
 if(!["start","callback","logout"].includes(operation)||!request||typeof request.url!=="string")deny();
 const current=globalThis[runtimeKey];
 if(!current)return staffRouteNotReady();
 try{
  const answer=await current.http[operation](request);
  assertSafeStaffAuthResponse(answer,{operation,issuer:current.configuration?.identityIssuer});
  return answer;
 }catch{
  return staffRouteNotReady();
 }
}
/** No production route is allowed to call this reset function. For tests,
 * isolate Node modules in a fresh process rather than disabling a live binding.
 */
