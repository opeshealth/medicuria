/** Consent for care on the screens: what is sent for each answer, and the words for each state the privacy service returns. No rule is decided here. */
const TEXT={
 en:{
  NOT_RECORDED:"Consent for care is not recorded. Reception can record it.",
  REFUSED:"The patient refused consent for care, or took it back. The record stays closed until a new consent is recorded.",
  WAITING_APPROVAL:"Consent is saved and waits for two other people to approve it. The record stays closed until then.",
  EMERGENCY_ENDED:"The time allowed for care without consent has ended. Record the consent, or say that it is still not possible.",
  EMERGENCY:"Consent is still to be collected. Care without it is allowed until {d}.",
  REFUSED_OPEN:"The patient refused consent for care, or took it back. The record stays open: the doctor decides with the patient.",
  OPEN:"Consent for care is not recorded. Care goes on; it can be recorded here.",
  UNKNOWN:"The consent for care could not be read. If it is not recorded, reception can record it.",
  record:"Record consent",title:"What did the patient say?",choose:"Choose",given:"Given by the patient",relative:"Given by a relative",
  notpossible:"Not possible now (emergency or unable to answer)",refused:"Refused, or taken back",save:"Save consent",retry:"Try again",cancel:"Cancel",
  failed:"The consent was not saved. Press Try again.",
  notAllowed:"Your job cannot record consent. Ask reception to do it before the patient is seen.",
  collected:"Consent is recorded.",
  limited:"The patient asked that this record is used for care only. Do not share it for any other purpose.",
  guardianName:"Name of the relative or guardian",guardianLink:"Relationship to the patient",
  guardianNeeded:"This patient is a child. Consent is given by a parent or guardian: choose “Given by a relative”, then give the name and relationship.",
  ageUnknown:"The age of this patient could not be read. If this is a child, choose “Given by a relative”, then give the name and relationship."},
 fr:{
  NOT_RECORDED:"Le consentement aux soins n’est pas enregistré. La réception peut l’enregistrer.",
  REFUSED:"Le patient a refusé ou retiré son consentement aux soins. Le dossier reste fermé jusqu’à un nouveau consentement.",
  WAITING_APPROVAL:"Le consentement est enregistré et attend l’accord de deux autres personnes. Le dossier reste fermé d’ici là.",
  EMERGENCY_ENDED:"Le délai autorisé pour soigner sans consentement est écoulé. Enregistrez le consentement, ou indiquez qu’il reste impossible.",
  EMERGENCY:"Le consentement reste à recueillir. Les soins sans consentement sont autorisés jusqu’au {d}.",
  REFUSED_OPEN:"Le patient a refusé ou retiré son consentement aux soins. Le dossier reste ouvert : le médecin décide avec le patient.",
  OPEN:"Le consentement aux soins n’est pas enregistré. Les soins continuent ; il peut être enregistré ici.",
  UNKNOWN:"Le consentement aux soins n’a pas pu être lu. S’il n’est pas enregistré, la réception peut l’enregistrer.",
  record:"Enregistrer le consentement",title:"Qu’a dit le patient\u00a0?",choose:"Choisir",given:"Donné par le patient",relative:"Donné par un proche",
  notpossible:"Impossible pour l’instant (urgence ou patient incapable de répondre)",refused:"Refusé ou retiré",save:"Enregistrer",retry:"Réessayer",cancel:"Annuler",
  failed:"Le consentement n’a pas été enregistré. Appuyez sur Réessayer.",
  notAllowed:"Votre fonction ne permet pas d’enregistrer le consentement. Demandez à la réception de le faire avant que le patient soit vu.",
  collected:"Le consentement est enregistré.",
  limited:"Le patient a demandé que ce dossier serve uniquement à ses soins. Ne le communiquez pas pour un autre motif.",
  guardianName:"Nom du proche ou du tuteur",guardianLink:"Lien avec le patient",
  guardianNeeded:"Ce patient est un enfant. Le consentement est donné par un parent ou un tuteur : choisissez « Donné par un proche », puis indiquez le nom et le lien.",
  ageUnknown:"L’âge de ce patient n’a pas pu être lu. S’il s’agit d’un enfant, choisissez « Donné par un proche », puis indiquez le nom et le lien."}
};
export const CHOICES=Object.freeze(["given","relative","notpossible","refused"]);
export const careConsentText=lang=>TEXT[lang==="fr"?"fr":"en"];

/** The call for one answer. relationship, ageYears: who the relative is to the patient, and the patient's age when known (a child needs a named guardian). "Not possible now" opens the follow-up that allows care for a limited time; every other answer is a consent or a refusal. */
export function consentRequest(choice,patientId,{emergency=false,source="RECEPTION",relativeName="",relationship="",ageYears=null,language=""}={}){
 if(choice==="notpossible")return {route:"consent-followups",body:{subjectRef:patientId,reason:emergency?"EMERGENCY":"PATIENT_UNABLE",source}};
 if(choice==="given"||choice==="relative"||choice==="refused")
  return {route:"care-consents",body:{subjectRef:patientId,decision:choice==="refused"?"REFUSED":"GIVEN",givenBy:choice==="relative"?"RELATIVE":"PATIENT",
   // Who the relative is and the language spoken are kept when the form already has them; nothing is asked for.
   ...(choice==="relative"&&relativeName.trim()?{giverName:relativeName.trim().slice(0,160)}:{}),
   ...(choice==="relative"&&relationship.trim()?{giverRelationship:relationship.trim().slice(0,80)}:{}),...(Number.isInteger(ageYears)?{subjectAgeYears:ageYears}:{}),...(language?{language}:{})}};
 return null;
}
/** Whole years between a birth date (YYYY-MM-DD) and today; null when it is not known. */
export function ageFrom(birth,today=new Date()){
 const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(birth??"");if(!m)return null;
 const years=today.getFullYear()-Number(m[1])-((today.getMonth()+1)*100+today.getDate()<Number(m[2])*100+Number(m[3])?1:0);
 return years>=0&&years<=150?years:null;
}
/** Said before anything is sent when a child's consent does not name the guardian. The privacy service refuses the same; "" when all is well or nothing is asked. */
export function guardianProblem(choice,{ageYears=null,underAge=0,relativeName="",relationship=""}={},lang="en"){
 if(choice!=="given"&&choice!=="relative"||!Number.isInteger(ageYears)||!(ageYears<underAge))return "";
 return choice==="relative"&&relativeName.trim()&&relationship.trim()?"":careConsentText(lang).guardianNeeded;
}
/** The words for an answer that was not kept: the desk must read them before the patient leaves it. */
export const consentFailure=(result,lang)=>result.status===403?careConsentText(lang).notAllowed:result.code==="guardian_required"?careConsentText(lang).guardianNeeded:careConsentText(lang).failed;

/**
 * What a page says about one patient's consent. result: the answer of GET care-consents. Null: nothing to say (recorded).
 * stops: the record is closed for lack of consent. An answer that names another patient is treated as unread.
 */
export function consentNotice(result,patientId,lang,when=v=>v){
 const t=careConsentText(lang),data=result?.ok?result.data:null;
 if(!data||data.subjectRef!==patientId||typeof t[data.state]!=="string"&&data.state!=="RECORDED")return {state:"UNKNOWN",text:t.UNKNOWN,stops:false,mayRecord:false};
 if(data.state==="RECORDED"&&data.allowed===true)return null;
 // This hospital does not require consent: the record is open whatever was recorded. A refusal is always said; the rest is a quiet reminder for the desk.
 if(data.required===false)return {state:data.state,text:data.state==="REFUSED"?t.REFUSED_OPEN:t.OPEN,stops:false,mayRecord:data.mayRecord===true,quiet:data.state!=="REFUSED"};
 return {state:data.state,text:t[data.state].replace("{d}",data.careUntil?when(data.careUntil):"—"),stops:data.allowed!==true,mayRecord:data.mayRecord===true};
}
