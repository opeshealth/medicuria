import {uuidV4} from "../../../lib/uuid";
import {facilityClock,facilityDayOf} from "../../../lib/facility-profile";
import {dictionaries,type Key} from "../../../lib/nutrition/i18n";
import {operationsRefusal} from "../../../lib/operations/refusals.mjs";
import {allergyRefusal} from "../../../lib/nutrition/allergens";
import type {ActResult,Both,ListResult,Phase} from "./types";

const CSRF="__Host-synq_ops_csrf=";
function csrf():string{
 if(typeof document==="undefined")return "";
 const v=document.cookie.split("; ").find(x=>x.startsWith(CSRF));
 return v?decodeURIComponent(v.slice(CSRF.length)):"";
}
export const newKey=():string=>uuidV4();
export type Http<T>={ok:true;status:number;data:T}|{ok:false;status:number;error:string};

/** Same-origin call to a BFF proxy. A POST carries the caller's idempotency key and the double-submit header. */
export async function http<T>(method:"GET"|"POST",url:string,opts?:{body?:unknown;key?:string;signal?:AbortSignal}):Promise<Http<T>>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)return {ok:false,status:0,error:"offline"};
 const headers:Record<string,string>={Accept:"application/json"};
 if(method==="POST"){headers["Content-Type"]="application/json";headers["Idempotency-Key"]=opts?.key??newKey();headers["x-synq-ops-csrf"]=csrf();}
 try{
  const res=await fetch(url,{method,headers,credentials:"same-origin",cache:"no-store",signal:opts?.signal,body:method==="POST"?JSON.stringify(opts?.body??{}):undefined});
  let body:unknown=null;
  try{body=await res.json();}catch{body=null;}
  if(res.ok)return {ok:true,status:res.status,data:body as T};
  const b=body as {error?:unknown;code?:unknown}|null;
  return {ok:false,status:res.status,error:typeof b?.code==="string"?b.code:typeof b?.error==="string"?b.error:"request_failed"};
 }catch(e){
  if((e as Error)?.name==="AbortError")return {ok:false,status:0,error:"aborted"};
  return {ok:false,status:0,error:"unavailable"};
 }
}
export function phaseOf(status:number,error:string):Phase{
 if(status===401)return "login";
 if(status===403||status===404)return "denied";
 if(status===503&&/not_authorized|not_enabled|gate/.test(error))return "off";
 return "unavailable";
}
export const failed=(r:{status:number;error:string}):ListResult=>({ok:false,phase:phaseOf(r.status,r.error)});
/** The rows of a list answer: a bare array or an object holding one list; null when the body is not a list. */
export function itemsOf(body:unknown):Record<string,unknown>[]|null{
 if(Array.isArray(body))return body as Record<string,unknown>[];
 if(!body||typeof body!=="object")return null;
 const o=body as Record<string,unknown>;
 for(const k of ["items","rows","content","results","data"])if(Array.isArray(o[k]))return o[k] as Record<string,unknown>[];
 return null;
}
export const str=(v:unknown):string=>typeof v==="string"?v:typeof v==="number"||typeof v==="boolean"?String(v):"";
/** A calendar day; a moment gives its day at the hospital, not in Greenwich. */
export const day=(v:unknown):string=>{const s=str(v);return !/^\d{4}-\d{2}-\d{2}/.test(s)?"":s.length>10?facilityDayOf(s)??s.slice(0,10):s;};
/** The time on the hospital clock. */
export const hhmm=(v:unknown):string=>{const s=str(v);return /T\d{2}:\d{2}/.test(s)?facilityClock(s):"";};
export const codeWords=(v:unknown):string=>str(v).replace(/_/g," ").toLowerCase().replace(/^./,c=>c.toUpperCase());
export const short=(v:unknown):string=>str(v).slice(0,8).toUpperCase();

/** What a failed step says to the person. The code is the service's own; nothing is invented. */
export function refusal(error:string,lang:"en"|"fr",details:readonly string[]=[]):string{
 const allergy=allergyRefusal(error,details,lang);
 if(allergy)return allergy;
 const known:Record<string,Both>={
  offline:["You are offline. Nothing was sent.","Hors connexion. Rien n'a été envoyé."],
  unavailable:["The service did not answer. Try again.","Le service n'a pas répondu. Réessayez."],
  forbidden:["Your job does not include this step.","Votre fonction ne comprend pas cette étape."],
  stale_version:["This record changed meanwhile. It was read again; check it and try again.","Cet enregistrement a changé. Il a été relu ; vérifiez puis réessayez."],
  different_person_required:["A different person must do this step.","Une autre personne doit faire cette étape."],
  maker_checker_same_person:["A different person must do this step.","Une autre personne doit faire cette étape."],
  stale_revision:["This record changed meanwhile. It was read again; check it and try again.","Cet enregistrement a changé. Il a été relu ; vérifiez puis réessayez."],
  stale_merge_basis:["One of the two records changed since the merge was asked for. Refuse this request and propose the merge again.","L'un des deux dossiers a changé depuis la demande. Refusez-la, puis proposez de nouveau la fusion."],
  already_decided:["This was already decided. The list was read again.","La décision est déjà prise. La liste a été relue."],
  already_pending:["This was already asked for and waits for a decision.","La demande existe déjà et attend une décision."],
  conflict:["This was already asked for, or the record changed. The list was read again.","La demande existe déjà ou le dossier a changé. La liste a été relue."],
  patient_merged:["This record was already merged into another one.","Ce dossier est déjà fusionné avec un autre."],
  open_work:["Work is still open on the record that would close. Close this form, open the step again and check what is open.","Du travail est encore ouvert sur le dossier à fermer. Fermez ce formulaire, rouvrez l'étape et vérifiez ce qui est ouvert."],
  invalid_evidence:["Choose the document and write the number shown on it.","Choisissez la pièce et écrivez le numéro inscrit dessus."],
  wristband_not_read:["The wristband was not read. Scan it again.","Le bracelet n'a pas été lu. Lisez-le de nouveau."],
  meal_not_awaiting:["This meal already has a tray, or it may not leave yet. Open the form again.","Ce repas a déjà un plateau, ou ne peut pas encore partir. Rouvrez le formulaire."],
  open_followups:["A visit is still planned. First say if it was done or missed.","Une visite est encore prévue. Indiquez d'abord si elle a eu lieu."],
  invalid_enrolment:["Choose the patient, the pathway, the clinician and the start date.","Choisissez le patient, le parcours, le clinicien et la date de début."],
  no_referral_facility:["Write the referral to the other hospital first.","Écrivez d'abord la référence vers l'autre hôpital."],
  technician_required:["Name the technician on the work order first.","Indiquez d'abord le technicien sur l'ordre de travail."],
  no_active_hold:["This equipment is not blocked. The list was read again.","Cet équipement n'est pas bloqué. La liste a été relue."],
  maintenance_clearance_not_verified:["The repair of this equipment is not signed yet.","La réparation de cet équipement n'est pas encore signée."],
  patient_required:["Choose the patient from the list.","Choisissez le patient dans la liste."],
  invalid_order:["Choose the diet, the texture and the start date.","Choisissez le régime, la texture et la date de début."],
  allergies_not_read:["The allergies of this patient could not be read, so nothing was sent. This does not mean there are none. Try again.","Les allergies de ce patient n'ont pas pu être lues ; rien n'a été envoyé. Cela ne veut pas dire qu'il n'en a pas. Réessayez."],
  reason_required:["Give the reason.","Indiquez le motif."],
  second_person_required:["A different person must do this step.","Une autre personne doit faire cette étape."],
 };
 const k=known[error],fr=lang==="fr";
 if(k)return k[fr?1:0];
 const meal=dictionaries[lang]["err."+error as Key]??operationsRefusal(error,lang);
 return meal??(fr?"L'étape a été refusée. Rien n'a été enregistré. Référence pour l'assistance : ":"The step was refused. Nothing was saved. Reference for support: ")+error;
}
export const fail=(r:{status:number;error:string}):ActResult=>({ok:false,status:r.status,error:r.status===403?"forbidden":r.error});

