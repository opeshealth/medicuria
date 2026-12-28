/**
 * The allergy answer of a triage card goes to the allergy record, because the medicine checks read that record and not the triage note.
 * "none" is an explicit "no known allergy" assessment, "penicillin" an unconfirmed allergy as the patient said it. An allergy already on the record is
 * never replaced: the service refuses "none" while one is active. "other" is the substance the nurse chose from the published lists or wrote in words;
 * without a name a person must add it ("todo").
 */
const PENICILLIN=/p[eé]nicil/i;

/** The name of a chosen or written substance; "" when there is none. */
export const substanceName=other=>String(other?.display||other?.text||other?.code||"").trim();
const names=(known,name)=>String(known?.summary??"").toLowerCase().includes(name.toLowerCase());
/**
 * What the banner says: `has` the allergies (record first, then the one just answered), `none` no known allergy, `gap` the record does not say. An answer
 * closes the gap of a patient who was never asked; a record that could not be read stays said, whatever is answered.
 */
export function allergyNote(record,answer,said=""){
 const name=said.trim(),onRecord=record?.status==="present"?record.summary??"":"";
 const has=[onRecord,name&&!names(record,name)?name:""].filter(Boolean).join(", ");
 const asked=record?.status==="unknown"&&(record.why==="not-assessed"||record.why==="incomplete");
 return {has,none:!has&&answer==="none"&&(asked||record?.status==="none"),gap:record?.status==="unknown"&&!(asked&&(answer==="none"||!!name))};
}

/** What to send for this answer, or "nothing" (the record already says it) or "todo" (a person adds it). */
export function triageAllergyStep(answer,known,commandId,child=false,other=null){
 const sourceType=child?"CAREGIVER":"PATIENT",present=known?.status==="present";
 if(answer==="none")return present||known?.status==="none"?"nothing":{verb:"assess",body:{commandId,kind:"NO_KNOWN_ALLERGIES",sourceType}};
 if(answer==="penicillin")return present&&PENICILLIN.test(known.summary??"")?"nothing"
  :{verb:"record",body:{commandId,type:"allergy",verificationStatus:"unconfirmed",sourceType,substance:{text:"Penicillin"}}};
 const name=answer==="other"?substanceName(other):"";
 if(!name)return present?"nothing":"todo";
 return present&&names(known,name)?"nothing":{verb:"record",body:{commandId,type:"allergy",verificationStatus:"unconfirmed",sourceType,
  substance:other.code?{system:other.system,code:other.code,...(other.display?{display:other.display}:{})}:{text:other.text.trim()}}};
}

/** Saves the answer. After a lost or 5xx reply the same command is sent once more, so an answer that was saved is not asked for again. "todo" when it is not on the record afterwards, whatever the reason: the card then asks for it. */
export async function saveTriageAllergy({patientId,answer,known,commandId,child,other,call}){
 const step=triageAllergyStep(answer,known,commandId,child,other);
 if(typeof step==="string")return step;
 for(let i=0;i<2;i++){
  try{const r=await call("POST",step.verb+"/"+patientId.toLowerCase(),{body:step.body});if(r.ok)return "saved";if(r.status>0&&r.status<500)return "todo";}catch{/* no reply: once more */}
 }
 return "todo";
}
