/** Safety information that is missing on a prescription, and its name in words. The service decides; this only reads and words it. */
const WORDS={
 "m07.allergy_status":["allergies","allergies"],
 "medication.active_orders":["current medicines","médicaments en cours"],
 "medication.reconciled_history":["medicines taken before","médicaments pris auparavant"],
 "m09.dose_event":["doses already given","doses déjà administrées"],
};
/** "rule:RENAL_DOSE" is a safety rule that could not be decided because a value is missing. */
export function unknownWords(ids,fr){
 const plain=s=>s.replace(/^m[0-9]{2}\.|^medication\./,"").replace(/[_.:-]+/g," ").trim().toLowerCase();
 return ids.map(id=>WORDS[id]?.[fr?1:0]??(id.startsWith("rule:")?(fr?"contrôle impossible : ":"check not possible: ")+plain(id.slice(5)):plain(id))).join(", ");
}
export function unknownTick(ids,fr){
 return fr?`Ne peut pas être connu maintenant : ${unknownWords(ids,true)}. Je prescris en le sachant.`:`Cannot be known now: ${unknownWords(ids,false)}. I prescribe knowing this.`;
}
/** What a recorded assessment says is missing: inputs without a value or out of date, and rules that could not be decided. */
export function unknownInputs(assessment){
 if(!assessment)return [];
 return [...new Set([...(assessment.inputVersions??[]).filter(i=>i.missing||i.stale).map(i=>i.inputId),
  ...(["REVIEW_REQUIRED","INPUTS_INCOMPLETE"].includes(assessment.outcome)?(assessment.findings??[]).filter(f=>f.severity==="INDETERMINATE").map(f=>"rule:"+f.code):[])])].sort();
}
/** A reason is asked for what a rule found, not for what it could not check. */
export function reasonNeeded(assessment){
 if(!assessment||!["REVIEW_REQUIRED","INPUTS_INCOMPLETE"].includes(assessment.outcome))return false;
 const found=(assessment.findings??[]).some(f=>f.severity!=="INDETERMINATE"&&f.severity!=="INFO");
 return found||assessment.outcome==="REVIEW_REQUIRED"&&!unknownInputs(assessment).length;
}
