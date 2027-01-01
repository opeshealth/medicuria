import {uuidV4} from "../../../lib/uuid";
import {LOST_CODE,answerCode,sameCommand,serviceOf} from "../../../lib/answer-lost";
import {answerLostText} from "../../../lib/clinical/server-message";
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
 if(method==="POST"){headers["Content-Type"]="application/json";headers["x-synq-ops-csrf"]=csrf();}
 // Pressed again after a lost answer, it is the first command with its own id and its own time (lib/answer-lost.ts).
 const service=serviceOf(url),sent=method==="POST"?sameCommand(service,method,url,opts?.body??{},opts?.key??newKey()):null;
 if(sent)headers["Idempotency-Key"]=sent.command.key;
 const told=(code:string)=>{const c=answerCode(service,method,url,code);sent?.settle(c);return c;};
 try{
  const res=await fetch(url,{method,headers,credentials:"same-origin",cache:"no-store",signal:opts?.signal,body:sent?JSON.stringify(sent.command.body):undefined});
  let body:unknown=null,readable=true;
  try{body=await res.json();}catch{readable=false;}
  if(res.ok&&!readable&&sent&&res.status!==204)return {ok:false,status:503,error:told("invalid_response")};
  if(res.ok)sent?.settle(null);
  if(res.ok)return {ok:true,status:res.status,data:body as T};
  const b=body as {error?:unknown;code?:unknown}|null;
  return {ok:false,status:res.status,error:told(typeof b?.code==="string"?b.code:typeof b?.error==="string"?b.error:sent&&res.status>=500?service+"_unavailable":"request_failed")};
 }catch(e){
  if((e as Error)?.name==="AbortError")return {ok:false,status:0,error:"aborted"};
  return {ok:false,status:0,error:sent?told(service+"_unavailable"):"unavailable"};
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
 if(LOST_CODE.test(error))return answerLostText(lang);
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
  evidence_mismatch:["What the patient said is not what the record says. Check that this is the right patient.","Ce que dit le patient ne correspond pas au dossier. Vérifiez que c'est le bon patient."],
  date_of_birth_required:["Write the date of birth the patient told you.","Écrivez la date de naissance dite par le patient."],
  verified_identity_required:["The identity of this patient must be verified first.","L'identité de ce patient doit d'abord être vérifiée."],
  patient_deceased:["This patient is recorded as deceased.","Ce patient est enregistré comme décédé."],
  outside_preferred_window:["This time is not in the days the patient asked for.","Cette heure n'est pas dans les jours souhaités par le patient."],
  slot_not_open:["This time was just taken or closed. Open the form again.","Cette heure vient d'être prise ou fermée. Rouvrez le formulaire."],
  invalid_offer_expiry:["The answer day must be from today to 30 days ahead.","La date de réponse doit être entre aujourd'hui et 30 jours."],
  offer_expired:["The day to answer has passed. Press Offer expired.","La date de réponse est passée. Appuyez sur Proposition expirée."],
  end_after_start:["The end must be after the start.","La fin doit être après le début."],
  repeat_until_required:["Write the day the repeat ends, not before the first day.","Écrivez le dernier jour de la répétition, pas avant le premier."],
  slot_overlaps:["It overlaps a slot that already exists.","Elle chevauche une plage existante."],
  invalid_recurrence:["A repeat lasts at most 92 days, and a slot at least 5 minutes.","Une répétition dure au plus 92 jours, et une plage au moins 5 minutes."],
  evidence_unavailable:["The identity check of this patient is no longer valid. Check the identity again.","Le contrôle d'identité de ce patient n'est plus valable. Contrôlez de nouveau son identité."],
  invalid_slot:["Check the day and the hours: a slot starts in the future.","Vérifiez le jour et les heures : une plage commence dans le futur."],
  choices_not_read:["The choices could not be read. Close this form and try again.","Les choix n'ont pas pu être lus. Fermez ce formulaire et réessayez."],
  no_slot_made:["No slot was made: they already exist, or none of the days falls in the period.","Aucune plage n'a été créée : elles existent déjà, ou aucun jour ne tombe dans la période."],
  same_patient:["The two records are the same one. Choose the other record.","Les deux dossiers sont le même. Choisissez l'autre dossier."],
  document_template_not_published:["Choose a published template. If the list is empty, publish one in Document templates first.","Choisissez un modèle publié. Si la liste est vide, publiez-en d'abord un dans Modèles de documents."],
  invalid_evidence:["Choose the document and write the number shown on it.","Choisissez la pièce et écrivez le numéro inscrit dessus."],
  wristband_not_read:["The wristband was not read. Scan it again.","Le bracelet n'a pas été lu. Lisez-le de nouveau."],
  meal_not_awaiting:["This meal already has a tray, or it may not leave yet. Open the form again.","Ce repas a déjà un plateau, ou ne peut pas encore partir. Rouvrez le formulaire."],
  open_followups:["A visit is still planned. First say if it was done or missed.","Une visite est encore prévue. Indiquez d'abord si elle a eu lieu."],
  invalid_enrolment:["Choose the patient, the pathway, the clinician and the start date.","Choisissez le patient, le parcours, le clinicien et la date de début."],
  no_referral_facility:["Write the referral to the other hospital first.","Écrivez d'abord la référence vers l'autre hôpital."],
  technician_required:["Name the technician on the work order first.","Indiquez d'abord le technicien sur l'ordre de travail."],
  technician_not_on_verified_shift:["This person does not do maintenance, or is not on duty now. Choose a technician who is on duty.","Cette personne ne fait pas la maintenance, ou n'est pas en service. Choisissez un technicien en service."],
  technician_must_be_workforce_member:["Choose the technician from the list.","Choisissez le technicien dans la liste."],
  asset_not_offline_for_work:["Work can start only on equipment that is out of service. If it was never put into service, do that first on the page Commissioning.","Le travail ne commence que sur un équipement hors service. S'il n'a jamais été mis en service, faites-le d'abord dans la page Mise en service."],
  asset_already_under_service:["Work is already open on this equipment. Finish that work order first.","Un travail est déjà ouvert sur cet équipement. Terminez d'abord cet ordre."],
  asset_under_safety_hold:["This equipment is blocked as unsafe. Mark it safe first.","Cet équipement est bloqué comme dangereux. Levez d'abord le blocage."],
  hold_already_active:["This equipment is already blocked as unsafe.","Cet équipement est déjà bloqué comme dangereux."],
  calibration_expired_or_missing:["The calibration is missing or out of date. Record a new one first.","L'étalonnage manque ou est dépassé. Enregistrez-en d'abord un nouveau."],
  verifier_must_be_independent_of_technician:["A different person from the technician must check this work.","Une autre personne que le technicien doit vérifier ce travail."],
  verifier_must_be_independent_of_completer:["A different person from the one who finished the work must check it.","Une autre personne que celle qui a terminé le travail doit le vérifier."],
  releaser_must_differ_from_placer:["A different person from the one who blocked the equipment must do this step.","Une autre personne que celle qui a bloqué l'équipement doit faire cette étape."],
  work_order_not_verified:["The repair is not checked yet. A second person checks it first.","La réparation n'est pas encore vérifiée. Une deuxième personne la vérifie d'abord."],
  trusted_evidence_required:["The records office must confirm this inspection first. Nothing was saved.","Le bureau des dossiers doit d'abord confirmer cette inspection. Rien n'a été enregistré."],
  no_active_hold:["Nobody blocked this equipment as unsafe. If it was repaired, return it to service on the page Return to service.","Personne n'a bloqué cet équipement comme dangereux. S'il a été réparé, remettez-le en service dans la page Retour en service."],
  invalid_fasting_instruction:["Write the reason for fasting, and check the day and time.","Écrivez le motif du jeûne et vérifiez le jour et l'heure."],
  invalid_batch:["Choose the meal, the ward, the day and the cut-off time.","Choisissez le repas, le service, le jour et l'heure limite."],
  meal_not_planned:["This meal is no longer in an open plan. Open the form again.","Ce repas n'est plus dans un plan ouvert. Rouvrez le formulaire."],
  allergens_required:["Write the allergens of the replacement, or only the word None.","Écrivez les allergènes du remplacement, ou seulement le mot Aucun."],
  tray_required:["Choose the tray from the list.","Choisissez le plateau dans la liste."],
  role_required:["Choose who it goes to.","Choisissez le destinataire."],
  invalid_role:["This person is no longer on the hospital's list. Open the form again.","Ce destinataire n'est plus dans la liste de l'hôpital. Rouvrez le formulaire."],
  invalid_quantity:["Write a quantity above zero, with at most three decimals.","Écrivez une quantité supérieure à zéro, avec trois décimales au plus."],
  invalid_unit:["Write a short unit without spaces, for example PCS or L.","Écrivez une unité courte sans espace, par exemple PCS ou L."],
  invalid_amount:["Write the amount with figures only, for example 25 000.","Écrivez le montant en chiffres, par exemple 25 000."],
  invalid_currency:["Write the three letters of the currency.","Écrivez les trois lettres de la devise."],
  invalid_issuer:["Write who issued the paper.","Écrivez qui a émis le document."],
  work_order_closed:["This repair is finished and checked: no part can be added.","Cette réparation est terminée et vérifiée : aucune pièce ne peut être ajoutée."],
  part_already_recorded:["This part with this lot is already on the repair.","Cette pièce avec ce lot figure déjà sur la réparation."],
  cost_already_recorded:["This cost is already on the repair. Give another invoice number for a second one.","Ce coût figure déjà sur la réparation. Donnez un autre numéro de facture pour un second."],
  reference_already_recorded:["This paper is already on the repair.","Ce document figure déjà sur la réparation."],
  invalid_asset_serial:["Write the serial number with 3 to 64 letters or figures, without spaces.","Écrivez le numéro de série avec 3 à 64 lettres ou chiffres, sans espace."],
  invalid_asset_manufacturer:["Write the maker with simple letters and figures.","Écrivez le fabricant avec des lettres et chiffres simples."],
  invalid_asset_model:["Write the type with simple letters and figures.","Écrivez le type avec des lettres et chiffres simples."],
  invalid_asset_supplier:["Write the supplier with simple letters and figures.","Écrivez le fournisseur avec des lettres et chiffres simples."],
  invalid_asset_warranty_date:["Check the end of the warranty.","Vérifiez la fin de la garantie."],
  invalid_asset_installation_date:["Check the installation date.","Vérifiez la date d'installation."],
  invalid_asset:["Write the name of the equipment.","Écrivez le nom de l'équipement."],
  invalid_work_order:["Choose the equipment, and write the fault and the due day.","Choisissez l'équipement, puis écrivez la panne et l'échéance."],
  fault_place_required:["Write the place of the fault (room, ward): it is not in the equipment list.","Écrivez le lieu de la panne (salle, service) : elle est hors liste des équipements."],
  fault_kind_required:["Choose the kind of fault.","Choisissez le type de panne."],
  fault_work_required:["Write what was done.","Écrivez le travail effectué."],
  invalid_facility_category:["This kind of fault is not in the hospital's list. Choose another.","Ce type de panne n'est pas dans la liste de l'hôpital. Choisissez-en un autre."],
  work_order_required:["Choose the work order from the list.","Choisissez l'ordre de travail dans la liste."],
  asset_required:["Choose the equipment from the list.","Choisissez l'équipement dans la liste."],
  maintenance_clearance_not_verified:["The repair of this equipment is not signed yet.","La réparation de cet équipement n'est pas encore signée."],
  patient_required:["Choose the patient from the list.","Choisissez le patient dans la liste."],
  invalid_order:["Choose the diet, the texture and the start date.","Choisissez le régime, la texture et la date de début."],
  allergies_not_read:["The allergies of this patient could not be read, so nothing was sent. This does not mean there are none. Try again.","Les allergies de ce patient n'ont pas pu être lues ; rien n'a été envoyé. Cela ne veut pas dire qu'il n'en a pas. Réessayez."],
  text_over_240:["The care team and the referral are too long: 240 characters are kept in all. Nothing was saved: shorten them and try again.","L'équipe de soins et l'orientation sont trop longues : 240 caractères sont gardés en tout. Rien n'a été enregistré : raccourcissez-les et recommencez."],
  reason_required:["Give the reason.","Indiquez le motif."],
  invalid_period:["Check the two days: the last one is not before the first.","Vérifiez les deux jours : le dernier n'est pas avant le premier."],
  invalid_definition:["Write a name that starts with a letter. A condition needs its value and the same source as what is counted; a percentage needs a condition.","Écrivez un nom qui commence par une lettre. Une condition demande sa valeur et la même source que ce qui est compté ; un pourcentage demande une condition."],
  invalid_report:["Write a name of at least two letters, choose at least one indicator, and a longest period of 1 to 800 days.","Écrivez un nom d'au moins deux lettres, choisissez au moins un indicateur et une période de 1 à 800 jours."],
  invalid_schedule:["Choose the report and how often it runs, and write the days it covers.","Choisissez le rapport et sa fréquence, puis écrivez les jours couverts."],
  run_required:["Choose the report. Only a report that was run can be exported.","Choisissez le rapport. Seul un rapport déjà lancé peut être exporté."],
  invalid_correction:["Choose the figure, and write the problem and who is asked. A record reference has no spaces.","Choisissez le chiffre, puis écrivez le problème et à qui on le demande. Une référence de dossier n'a pas d'espaces."],
  invalid_manual_entry:["Choose what was counted, the two days and the register, and write the figure.","Choisissez ce qui a été compté, les deux jours et le registre, puis écrivez le chiffre."],
  maker_checker_denied:["A different person must do this step.","Une autre personne doit faire cette étape."],
  another_person_must_sign:["Another person must sign this repair: you reported it or did the work.","Une autre personne doit signer cette réparation : vous l'avez signalée ou faite vous-même."],
  reviewer_must_be_independent:["A different person must do this step.","Une autre personne doit faire cette étape."],
  second_person_required:["A different person must do this step.","Une autre personne doit faire cette étape."],
 };
 const k=known[error],fr=lang==="fr";
 if(k)return k[fr?1:0];
 const meal=dictionaries[lang]["err."+error as Key]??operationsRefusal(error,lang);
 return meal??(fr?"L'étape a été refusée. Rien n'a été enregistré. Référence pour l'assistance : ":"The step was refused. Nothing was saved. Reference for support: ")+error;
}
/** The operations service answers 403 to every refusal, also to a missing detail. Only a refusal about rights, or one without words of its own, is told
 *  as "not your job" (maker_checker_denied is not: the job is right, the person is the same one); before, a location written "Ward A" sent the technician away as if the job did not allow it. */
const rightsRefusal=(error:string)=>error!=="maker_checker_denied"&&/denied|forbidden|grant|permission|authori[sz]ed/.test(error)||refusal(error,"en").includes("Reference for support");
export const fail=(r:{status:number;error:string}):ActResult=>({ok:false,status:r.status,error:r.status===403&&rightsRefusal(r.error)?"forbidden":r.error});

