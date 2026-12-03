/** M20 payer rule body exactly as insurance-core InsuranceStore.addRule validates it; null when out of bounds. */
const SYSTEM=/^[A-Za-z0-9_.-]{1,40}$/,CODE=/^[A-Za-z0-9_.-]{1,64}$/;
export const PAYER_RULE_KINDS=["CODE","AUTH_REQUIRED","APPEAL_GROUND"] as const;
export function payerRuleBody(f:Record<string,string>):Record<string,unknown>|null{
 const kind=f.kind,system=(f.system??"").trim(),code=(f.code??"").trim(),description=(f.description??"").trim();
 if(!(PAYER_RULE_KINDS as readonly string[]).includes(kind)||!SYSTEM.test(system)||!CODE.test(code)||description.length>240)return null;
 return {ruleKind:kind,codeSystem:system,code,description:description||null,requiresAuthorization:kind==="AUTH_REQUIRED"?f.auth!=="false":null};
}
