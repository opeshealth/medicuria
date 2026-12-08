// Server-side fingerprint (SHA-256) of an evidence source document: authority evidence of M16, M27 and M32, and the two-person
// evidence issuance on operations records (M21, M22, M23, M25, M29, M31; EvidenceIssuanceService permission "<module>:evidence_request").
// Which modules may ask, through which service token, and with which permission. Pure: used by the route and its tests.
export const DIGEST_MAX_BYTES=20*1024*1024;
const MODULES=Object.freeze({
 M16:Object.freeze({module:"M16",service:"referrals",permission:"m16:evidence_request"}),
 M27:Object.freeze({module:"M27",service:"operations",permission:"m27:evidence_request"}),
 M32:Object.freeze({module:"M32",service:"privacy",permission:"m32:evidence_request"}),
 ...Object.fromEntries(["M21","M22","M23","M25","M29","M31"].map(m=>[m,Object.freeze({module:m,service:"operations",permission:m.toLowerCase()+":evidence_request"})])),
});
/** The module's settings, or null for anything that is not exactly one of those module codes. */
export function digestModule(value){
 return typeof value==="string"&&Object.hasOwn(MODULES,value)?{...MODULES[value]}:null;
}
/** True only when the signature-checked claims list the module's evidence request permission. Unknown is a refusal. */
export function mayDigest(claims,spec){
 const list=claims&&Array.isArray(claims.medicuria_permissions)?claims.medicuria_permissions:null;
 return !!spec&&!!list&&list.includes(spec.permission);
}
