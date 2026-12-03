/**
 * Dark-by-default gate for Issue #71 modules, matching M07-M13. Every BFF route answers 503 module_not_authorized unless
 * MEDICURIA_<M>_ENABLED is exactly "true" and MEDICURIA_<M>_AUTHORIZATION_REF is well formed. Merged by owner override of
 * Issue #71; independent review remains required before enablement.
 */
const REF=/^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$/;
export const DARK_OPERATIONS_MODULES=Object.freeze(["M14","M15","M19","M36"]);
export function moduleAuthorized(module,env){
 const ref=env?.[`MEDICURIA_${module}_AUTHORIZATION_REF`];
 return env?.[`MEDICURIA_${module}_ENABLED`]==="true"&&typeof ref==="string"&&REF.test(ref.trim());
}
export function operationsSegmentAuthorized(segment,env){
 return !DARK_OPERATIONS_MODULES.includes(segment)||moduleAuthorized(segment,env);
}
