/**
 * What a reception read's refusal means on the page. A 409 staff_record_not_linked is an answer from human resources (this account has no staff
 * record), not a lost connection: "No connection" would send staff to the paper list for nothing.
 */
export function deskReadPhase(status,code){
 if(status===401||status===403||status===404)return {phase:"denied",signedOut:status===401};
 return {phase:status===409&&code==="staff_record_not_linked"?"unlinked":"failed"};
}
