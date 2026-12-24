/**
 * What the prescriber must do about allergies before signing, from the service's answer (allergy-check). Kept apart from the panel so it is tested alone.
 *  "list"        an allergy is recorded: read it and tick
 *  "unassessed"  nobody ever recorded the allergy status: an empty list does not mean "no allergy"
 *  "none"        the status was assessed: no known allergies (also an older service that does not name the status)
 */
export function allergyQuestion(check){
 if(check.allergies.length)return "list";
 return !check.allergyStatus||check.allergyStatus==="NO_KNOWN_ALLERGIES"?"none":"unassessed";
}
/** `digest` only when the prescriber ticked. `ready` false: the order cannot be signed yet. */
export function allergyChoice(check,ticked){
 if(!check)return {ready:false};
 const question=allergyQuestion(check);
 if(question==="none")return {ready:true};
 // The hospital's safety rules refuse an order without an allergy status, so only recording the status helps; a tick alone would be refused later.
 if(question==="unassessed"&&check.statusMustBeRecorded)return {ready:false};
 return ticked&&check.allergyListDigest?{digest:check.allergyListDigest,ready:true}:{ready:!check.confirmationRequired};
}
