/**
 * The allergy answer of a triage card goes to the allergy record, because the medicine checks read that record and not the triage note.
 * "none" is an explicit "no known allergy" assessment, "penicillin" an unconfirmed allergy as the patient said it. An allergy already on the record is
 * never replaced: the service refuses "none" while one is active. Another allergy has no name on the card, so a person must add it ("todo").
 */
const PENICILLIN=/p[eé]nicil/i;

/** What to send for this answer, or "nothing" (the record already says it) or "todo" (a person adds it). */
export function triageAllergyStep(answer,known,commandId,child=false){
 const sourceType=child?"CAREGIVER":"PATIENT",present=known?.status==="present";
 if(answer==="none")return present||known?.status==="none"?"nothing":{verb:"assess",body:{commandId,kind:"NO_KNOWN_ALLERGIES",sourceType}};
 if(answer==="penicillin")return present&&PENICILLIN.test(known.summary??"")?"nothing"
  :{verb:"record",body:{commandId,type:"allergy",verificationStatus:"unconfirmed",sourceType,substance:{text:"Penicillin"}}};
 return present?"nothing":"todo";
}

/** Saves the answer. After a lost or 5xx reply the same command is sent once more, so an answer that was saved is not asked for again. "todo" when it is not on the record afterwards, whatever the reason: the card then asks for it. */
export async function saveTriageAllergy({patientId,answer,known,commandId,child,call}){
 const step=triageAllergyStep(answer,known,commandId,child);
 if(typeof step==="string")return step;
 for(let i=0;i<2;i++){
  try{const r=await call("POST",step.verb+"/"+patientId.toLowerCase(),{body:step.body});if(r.ok)return "saved";if(r.status>0&&r.status<500)return "todo";}catch{/* no reply: once more */}
 }
 return "todo";
}
