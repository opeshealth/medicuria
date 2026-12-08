/**
 * Rules for the consultation order drawers (audit SY-01). Kept free of React so they can be tested on their own.
 * - "Saved" is shown only for a real success: a 2xx answer whose body carries what the service promises (an id, a revision).
 *   A refusal (4xx) or a missing / malformed answer is never shown as saved, and the staff member's draft is kept.
 * - The chart shows the id the service returned. Nothing here invents a record id or an accession number.
 */
export type Outcome<T>={kind:"saved";value:T}|{kind:"refused";status:number;code:string}|{kind:"unknown";status:number};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const obj=(v:unknown)=>(v&&typeof v==="object"&&!Array.isArray(v)?v:{}) as Record<string,unknown>;
const errCode=(body:unknown)=>{const b=obj(body);return typeof b.code==="string"?b.code:typeof b.error==="string"?b.error:"";};

/** One answer of the service read against the expected success body. 0 = no answer (network), 5xx = not confirmed: retry with the same key. */
export function outcome<T>(status:number,body:unknown,read:(body:Record<string,unknown>)=>T|null):Outcome<T>{
 if(status>=200&&status<300){const v=read(obj(body));return v===null?{kind:"unknown",status}:{kind:"saved",value:v};}
 if(status>=400&&status<500||errCode(body)==="module_not_authorized")return {kind:"refused",status,code:errCode(body)};
 return {kind:"unknown",status};
}
/** Same, for clients that already split ok / error (lab, diagnoses, medication, imaging BFF clients). */
export function fromResult<T>(r:{ok:true;data:unknown;status:number}|{ok:false;error:string;status:number},read:(body:Record<string,unknown>)=>T|null):Outcome<T>{
 return r.ok?outcome(r.status,r.data,read):r.status>=400&&r.status<500||r.error==="module_not_authorized"?{kind:"refused",status:r.status,code:r.error}:{kind:"unknown",status:r.status};
}

/** A service id in the answer, or null: a missing id is never replaced by one made up here. */
export const idFrom=(key:string)=>(b:Record<string,unknown>)=>typeof b[key]==="string"&&uuid.test(b[key] as string)?(b[key] as string).toLowerCase():null;

/** A note command answer: the encounter revision must move by exactly one (or be a replay of that step). */
export function noteRevision(expected:number){
 return (b:Record<string,unknown>)=>{
  const r=b.revision;
  if(!Number.isSafeInteger(r))return null;
  if(r===expected+1)return r as number;
  return b.replay===true&&(r as number)>expected?r as number:null;
 };
}

/** The SOAP fields map onto the note sections the service stores (M05-S02 keys). Empty sections are not sent. */
export const NOTE_SECTIONS=[["subjective","history"],["objective","examination"],["assessment","assessment"],["plan","plan"]] as const;
export type NoteStep={operation:string;inputs:Record<string,string>};
export function noteSteps(noteId:string,created:boolean,title:string,sections:Record<string,string>,confidential:boolean):NoteStep[]{
 const steps:NoteStep[]=[];
 if(!created)steps.push({operation:"note.create_draft",inputs:{noteId}});
 if(title.trim())steps.push({operation:"note.title_draft",inputs:{noteId,title:title.trim()}});
 for(const [field,section] of NOTE_SECTIONS){const text=(sections[field]??"").trim();if(text)steps.push({operation:"note.set_section",inputs:{noteId,section,text}});}
 if(confidential)steps.push({operation:"note.mark_confidential",inputs:{noteId,confidential:"true"}});
 return steps;
}
export const stepKey=(s:NoteStep)=>s.operation+" "+JSON.stringify(Object.entries(s.inputs).sort(([a],[b])=>a.localeCompare(b)));

const WORDS={
 en:{
  unknown:"The service did not confirm this. Nothing is shown as saved. Your entries are kept: try again; the same request is sent, so it cannot be recorded twice.",
  401:"Your session has ended. Sign in again; your entries are kept.",
  403:"Your role is not allowed to do this for this patient. Nothing was saved.",
  404:"This patient or visit could not be found, or is not in your care. Nothing was saved.",
  409:"This was not accepted: the record changed, or this step is not allowed now. Nothing was saved. Check the chart and try again.",
  422:"The service refused these details. Nothing was saved. Check the entries and try again.",
  400:"The service refused these details. Nothing was saved. Check the entries and try again.",
  module:"This service is not switched on in this hospital yet. Nothing was saved.",
  screening_incomplete:"Every safety-screening question must be answered. Nothing was sent.",
 },
 fr:{
  unknown:"Le service n’a pas confirmé l’opération. Rien n’est affiché comme enregistré. Vos saisies sont conservées : réessayez ; la même demande est renvoyée, elle ne peut pas être enregistrée deux fois.",
  401:"Votre session a expiré. Reconnectez-vous ; vos saisies sont conservées.",
  403:"Votre rôle ne permet pas cette action pour ce patient. Rien n’a été enregistré.",
  404:"Ce patient ou ce séjour est introuvable ou n’est pas sous votre responsabilité. Rien n’a été enregistré.",
  409:"Non accepté : le dossier a changé ou cette étape n’est pas permise maintenant. Rien n’a été enregistré. Vérifiez le dossier et réessayez.",
  422:"Le service a refusé ces informations. Rien n’a été enregistré. Vérifiez les saisies et réessayez.",
  400:"Le service a refusé ces informations. Rien n’a été enregistré. Vérifiez les saisies et réessayez.",
  module:"Ce service n’est pas encore activé dans cet hôpital. Rien n’a été enregistré.",
  screening_incomplete:"Chaque question de sécurité doit avoir une réponse. Rien n’a été envoyé.",
 },
} as const;
/** The staff-facing words for an outcome that is not a success, in EN or FR. Never raw codes. */
export function notSavedMessage(o:Outcome<unknown>,locale:"en"|"fr"):string{
 const w=WORDS[locale];
 if(o.kind==="saved")return "";
 if(o.kind==="unknown")return w.unknown;
 if(o.code==="module_not_authorized")return w.module;
 if(o.code==="screening_incomplete")return w.screening_incomplete;
 const k=String(o.status) as keyof typeof w;
 return (w as Record<string,string>)[k]??w[422];
}
