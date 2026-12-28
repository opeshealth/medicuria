/**
 * Whether the rights of the signed-in person were read in full. A service that starts or is busy may not name them in time; its menu lines and pages are
 * then left out as if nothing were allowed. The shell asks again by itself and says so (components/app-shell/RightsLate.tsx). Nothing is granted here.
 */
/** Software timing, not a hospital choice: when the page asks again. */
export const RIGHTS_AGAIN_MS=Object.freeze([2000,5000,10_000,20_000]);
/** True when a service gave no answer. A refusal, an ended sign-in and a service that is not set up are answers: asking again cannot help. */
export function rightsLate(exchanges){
 return Object.values(exchanges??{}).some(r=>r.ok?!Array.isArray(r.permissions):r.status!==401&&r.status!==403&&r.error!=="service_token_not_configured");
}
