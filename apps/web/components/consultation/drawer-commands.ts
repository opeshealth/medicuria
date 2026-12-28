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

/** The service answered that the hospital has not set something up yet (503 with a code ending in _unconfigured). Nothing was recorded and trying again does not help. */
export const notSetUp=(code:string)=>code.endsWith("_unconfigured");
const answeredNo=(status:number,code:string)=>status>=400&&status<500||code==="module_not_authorized"||notSetUp(code);

/** One answer of the service read against the expected success body. 0 = no answer (network), 5xx = not confirmed: retry with the same key. */
export function outcome<T>(status:number,body:unknown,read:(body:Record<string,unknown>)=>T|null):Outcome<T>{
 if(status>=200&&status<300){const v=read(obj(body));return v===null?{kind:"unknown",status}:{kind:"saved",value:v};}
 if(answeredNo(status,errCode(body)))return {kind:"refused",status,code:errCode(body)};
 return {kind:"unknown",status};
}
/** Same, for clients that already split ok / error (lab, diagnoses, medication, imaging BFF clients). */
export function fromResult<T>(r:{ok:true;data:unknown;status:number}|{ok:false;error:string;status:number},read:(body:Record<string,unknown>)=>T|null):Outcome<T>{
 return r.ok?outcome(r.status,r.data,read):answeredNo(r.status,r.error)?{kind:"refused",status:r.status,code:r.error}:{kind:"unknown",status:r.status};
}

/** A service id in the answer, or null: a missing id is never replaced by one made up here. */
export const idFrom=(key:string)=>(b:Record<string,unknown>)=>typeof b[key]==="string"&&uuid.test(b[key] as string)?(b[key] as string).toLowerCase():null;

/** A saved prescription that was not signed, as read back from the service (null: it could not be read). True: the next press goes on with it, so a
 * signature whose answer was lost never leads to a second prescription of the same medicine. */
export const draftStillOpen=(order:Record<string,unknown>|null):boolean=>order===null||order.status==="DRAFT";

/** The SOAP fields map onto the note sections the service stores (M05-S02 keys). Empty sections are not sent. */
export const NOTE_SECTIONS=[["subjective","history"],["objective","examination"],["assessment","assessment"],["plan","plan"]] as const;

/** The service refused a signature because the signer's own right is not confirmed (no registration recorded and work by job off). */
export const SIGNING_RIGHT_MISSING="signing_authority_missing";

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
  unconfigured:"The hospital has not finished setting this up, so it cannot be done yet. Nothing was saved. Tell the head of the department or the IT administrator.",
  screening_incomplete:"Every safety-screening question must be answered. Nothing was sent.",
  signing_authority_missing:"The note is saved but not signed: your right to sign notes is not confirmed. Human Resources can record your registration and your right to sign; the hospital director can allow signing by approved job. Then sign again.",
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
  unconfigured:"L’hôpital n’a pas terminé la configuration nécessaire : cette action n’est pas encore possible. Rien n’a été enregistré. Prévenez le responsable du service ou l’administrateur informatique.",
  screening_incomplete:"Chaque question de sécurité doit avoir une réponse. Rien n’a été envoyé.",
  signing_authority_missing:"La note est enregistrée mais pas signée\u00a0: votre droit de signer les notes n’est pas confirmé. Les ressources humaines peuvent enregistrer votre inscription et votre droit de signer\u00a0; la direction de l’hôpital peut autoriser la signature selon le poste approuvé. Signez ensuite de nouveau.",
 },
} as const;
/** The staff-facing words for an outcome that is not a success, in EN or FR. Never raw codes. */
export function notSavedMessage(o:Outcome<unknown>,locale:"en"|"fr"):string{
 const w=WORDS[locale];
 if(o.kind==="saved")return "";
 if(o.kind==="unknown")return w.unknown;
 if(o.code==="module_not_authorized")return w.module;
 if(notSetUp(o.code))return w.unconfigured;
 if(o.code==="screening_incomplete")return w.screening_incomplete;
 if(o.code===SIGNING_RIGHT_MISSING)return w.signing_authority_missing;
 const k=String(o.status) as keyof typeof w;
 return (w as Record<string,string>)[k]??w[422];
}
