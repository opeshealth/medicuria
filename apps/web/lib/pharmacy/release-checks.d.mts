// What must be answered before a medicine is released.
// Types only: the code and the reasons are in release-checks.mjs; a change there is made here too.
export type SubstituteFinding={code:string;severity:string;action:string;with:{orderRef:string;productCode:string}[]};
/** GET /substitutions/{id}/safety-check. */
export type SubstituteCheck={substitutionId:string;productCode:string;allergyState:string;status:"NOT_CONFIGURED"|"NOT_COMPARABLE"|"CLEAR"|"FINDINGS";contentVersion:number|null;
 findings:SubstituteFinding[];overrideReasonCodes:string[];blocked:boolean;overrideRequired:boolean;acknowledgementRequired:boolean;digest:string};
export function allergyNotRead(state:{status:string;why?:string}|null|undefined):boolean;
export function substituteProblem(check:SubstituteCheck|null|"failed",answer:{digest:string;reason:string;technician:boolean}):""|"unread"|"blocked"|"acknowledge"|"pharmacist"|"reason";
export function releaseBody(answer:{allergyRead?:boolean;allergyReason?:string;substitute?:SubstituteCheck|null;digest?:string;reason?:string}):Record<string,unknown>;
