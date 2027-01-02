/** Same-origin client (pass one commandId per user intent so a retry after a lost reply is not a second record) for the maternity BFF (/api/maternity/proxy). Never builds scope; the server derives it from the session. */
import {csrfHeader,newIntentKey,type Result} from "../clinical-bff";
import {answerCode,LOST_CODE,sameCommand} from "../answer-lost";
import {answerLostText} from "../clinical/server-message";
import {PAYMENT_REFUSALS} from "../payment-state";
import {invalidateRequests} from "../request-cache.mjs";

export type Pregnancy={pregnancyId:string;patientId:string;gravida:number;para:number;dueDate:string|null;bloodGroup:string|null;registeredAt:string;hivStatus:string|null;risk:string|null;backgroundVersion:number;/** Her latest antenatal visit was outside the hospital's limits. */lastVisitAlert?:boolean|null;/** A birth of this pregnancy is recorded. */delivered?:boolean;/** Set when somebody closed the pregnancy without a birth here. */closeReason?:string|null;closeNote?:string|null;closedAt?:string|null};
export type Visit={visitId:string;visitedAt:string;gestationWeeks:number|null;bloodPressure:string;weightKg:number;fundalHeightCm:number|null;fetalHeartRate:number|null;note:string|null;nextVisitOn:string;alert?:boolean;
 /** V1631, the antenatal card: each is empty when it was not tested, not given or not felt. */
 urineProtein?:string|null;haemoglobinGdl?:number|null;malariaPreventionDose?:number|null;tetanusDose?:number|null;ironFolateGiven?:boolean|null;presentation?:string|null;
 /** V1702, judged by the service against the hospital's limits; empty when not tested. */
 lowHaemoglobin?:boolean|null;proteinFound?:boolean|null};
export type Labour={labourId:string;pregnancyId:string;patientId:string;bed:string;membranes:string;startedAt:string;state:"ACTIVE"|"DELIVERED"|"CLOSED";lastDilationCm:number|null;lastFetalHeartRate:number|null;lastAlert:boolean|null;theatreCalledAt?:string|null;theatreIndication?:string|null;theatreToldAt?:string|null;babies?:number;lastBloodPressure?:string|null;closeReason?:string|null;closeNote?:string|null};
export type Reading={readingId:string;recordedAt:string;dilationCm:number;fetalHeartRate:number;contractionsPer10Min:number;bloodPressure:string;note:string|null;alert:boolean};
export type Birth={birthId:string;labourId:string;motherPatientId:string;bornAt:string;mode:string;outcome:string;babySex:"F"|"M";weightGrams:number;newbornId:string|null;babyRecordNo:string|null;notified:boolean;apgar1?:number;apgar5?:number;bloodLossMl?:number;placentaComplete?:boolean;perineum?:string|null;notifiedAt?:string|null;motherAlert?:boolean|null;bloodLossAlertMl?:number|null;babyNumber?:number;lastBaby?:boolean;writtenAt?:string;babyPatientId?:string|null;babyPatientNumber?:string|null;babyName?:string|null;correctedAt?:string|null;correctionReason?:string|null;lastCheckAt?:string|null;lastCheckAlert?:boolean|null};
export type Newborn={newbornId:string;birthId:string;babyRecordNo:string;bornAt:string;sex:"F"|"M";weightGrams:number;motherPatientId:string;registeredBy:string;tagCheckedAt:string|null;motherChecked:boolean|null;tagApplied:boolean|null;tagCheckedBy?:string|null;confirmedAt?:string|null;confirmedBy?:string|null;corrected?:boolean|null;babyName?:string|null;confirmedBornAt?:string|null;confirmedSex?:"F"|"M"|null;confirmedWeightGrams?:number|null;babyNumber?:number;babyPatientId?:string|null;babyPatientNumber?:string|null};
/** V1396: a visit or a planned birth that is paid first; the payment facts are there while it waits. */
export type PlannedCare={planId:string;kind:"ANTENATAL"|"BIRTH";pregnancyId:string;patientId:string;birthMode:string|null;plannedAt:string;state:"WAITING"|"STARTED";paymentState?:string;paysLater?:boolean;paymentHolds?:boolean};
export type PlannedCareList={visitPaidFirst:boolean;birthPaidFirst:boolean;items:PlannedCare[]};
/** A list page: truncated says that older rows exist beyond it; mayWrite is false for a job that only reads. */
export type Page<T>={items:T[];truncated?:boolean;mayWrite?:boolean};

/** V1300: a dose given to a child, a line of the hospital's vaccine calendar, a measurement. errorReason: the line was entered in error. */
export type ChildVaccine={recordId:string;patientId:string;vaccine:string;doseNumber:number;lot:string|null;givenOn:string;nextDueOn:string|null;givenElsewhere:boolean;note:string|null;reaction:string|null;errorReason:string|null};
export type CalendarDose={vaccine:string;doseNumber:number;dueAgeDays:number};
export type ChildVaccines={items:ChildVaccine[];atBirth:{care:string;doneAt:string}[];calendar:CalendarDose[]};
export type ChildMeasurement={recordId:string;measuredOn:string;weightKg:number|null;heightCm:number|null;headCm:number|null;note:string|null;errorReason:string|null};
export type PostnatalCheck={checkId:string;birthId:string|null;pregnancyId?:string|null;bloodLossMl?:number|null;bloodPressure?:string|null;pulse?:number|null;temperatureC?:number|null;alert?:boolean;mother:string;baby:string;checkedBy:string;checkedAt:string};
export type NewbornCareItem="VITAMIN_K"|"EYE_CARE"|"BREASTFEEDING"|"BCG"|"POLIO_0"|"HEPATITIS_B";
/** care: a standard step or the code of one the hospital added (V1621). */
export type NewbornCare={careId:string;birthId:string;care:string;doneBy:string;doneAt:string};
export async function maternity<T>(method:"GET"|"POST",path:string,opts?:{body?:Record<string,unknown>;query?:Record<string,string>;commandId?:string}):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const qs=new URLSearchParams(opts?.query??{});
 const headers:Record<string,string>={"Accept":"application/json"};
 // A save whose answer was lost comes back as maternity_answer_lost, and the same step pressed again is the same command (answer-lost.ts).
 const sent=method==="POST"?sameCommand("maternity",method,path,{commandId:opts?.commandId??newIntentKey(),...(opts?.body??{})},""):null;
 let body:string|undefined;
 if(sent){headers["Content-Type"]="application/json";Object.assign(headers,csrfHeader());body=JSON.stringify(sent.command.body);}
 const refused=(code:string,status:number)=>{const error=answerCode("maternity",method,path,code);sent?.settle(error);return {ok:false as const,error,status};};
 try{
  const res=await fetch("/api/maternity/proxy/"+path+(qs.size?"?"+qs.toString():""),{method,headers,body,cache:"no-store",credentials:"same-origin"});
  let value:unknown;
  try{value=await res.json();}catch{return refused("invalid_response",503);}
  if(res.ok){sent?.settle(null);if(method==="POST")invalidateRequests();return {ok:true,data:value as T,status:res.status};}
  const e=value as {error?:unknown;code?:unknown;title?:unknown};
  return refused(typeof e?.code==="string"?e.code:typeof e?.error==="string"?e.error:typeof e?.title==="string"?e.title:"request_failed",res.status);
 }catch{return refused("maternity_unavailable",0);}
}
/** One plain sentence for a refusal, English or French. */
export function refusal(l:"en"|"fr",r:{error:string;status:number}):string{
 const m:Record<string,[string,string]>={...PAYMENT_REFUSALS,
  payment_first_off:["This hospital does not ask for the payment first. Record the visit or the birth directly.","Cet hôpital ne demande pas le paiement d'abord. Notez directement la visite ou la naissance."],
  already_planned:["This is already on the bill for this woman.","C'est déjà sur la facture de cette patiente."],
  already_started:["This has already started.","C'est déjà commencé."],
  plan_ended:["This is already recorded or cancelled.","C'est déjà noté ou annulé."],
  module_not_authorized:["Maternity records are not switched on at this hospital.","Les dossiers de maternité ne sont pas activés dans cet hôpital."],
  permission_denied:["You do not have permission to do this.","Vous n'avez pas l'autorisation de faire ceci."],
  patient_not_female:["This patient is recorded as male: a pregnancy cannot be registered.","Ce patient est enregistré comme homme : aucune grossesse ne peut être enregistrée."],
  labour_closed:["This labour is already closed. For one more baby, tick \"One more baby of a finished delivery\".","Ce travail est déjà clos. Pour un bébé de plus, cochez « Un bébé de plus après un accouchement terminé »."],
  labour_has_birth:["A baby is already recorded in this labour: record the last baby to close it.","Un bébé est déjà noté dans ce travail : notez le dernier bébé pour le clore."],
  pregnancy_closed:["This pregnancy is closed. If the woman is pregnant again, register the new pregnancy.","Cette grossesse est close. Si la patiente est de nouveau enceinte, enregistrez la nouvelle grossesse."],
  pregnancy_has_birth:["A birth is recorded for this pregnancy: it is already finished.","Une naissance est notée pour cette grossesse : elle est déjà terminée."],
  labour_open:["She is still in labour here: close the labour first.","Elle est encore en travail ici : clôturez d’abord le travail."],
  // MA7: the bed chosen for a woman admitted in labour cannot be given. Nothing was saved, so another bed is chosen and the form is saved again.
  bed_occupied:["This bed was taken meanwhile. Nothing was saved: choose another bed.","Ce lit a été pris entre-temps. Rien n'a été enregistré : choisissez un autre lit."],
  bed_reserved:["This bed is kept for another patient. Nothing was saved: choose another bed.","Ce lit est réservé pour un autre patient. Rien n'a été enregistré : choisissez un autre lit."],
  bed_not_clean:["This bed is not cleaned yet. Nothing was saved: choose another bed.","Ce lit n'est pas encore nettoyé. Rien n'a été enregistré : choisissez un autre lit."],
  bed_out_of_service:["This bed is out of service. Nothing was saved: choose another bed.","Ce lit est hors service. Rien n'a été enregistré : choisissez un autre lit."],
  ward_closed:["This ward is closed. Nothing was saved: choose a bed of another ward.","Ce service est fermé. Rien n'a été enregistré : choisissez un lit d'un autre service."],
  patient_deceased:["This patient is recorded as deceased: she cannot be admitted. Nothing was saved.","Cette patiente est enregistrée comme décédée : elle ne peut pas être admise. Rien n'a été enregistré."],
  visit_unavailable:["Her visit could not be opened for the admission. Nothing was saved. Try again; if it stays, tell the admissions desk.","Sa visite n'a pas pu être ouverte pour l'admission. Rien n'a été enregistré. Réessayez ; si cela persiste, prévenez les admissions."],
  no_caesarean_call:["No caesarean call is waiting for this woman.","Aucune demande de césarienne n'est en attente pour cette patiente."],
  // Each refused value is named, so the midwife knows which box to look at. The limits are those of MaternityRules.java.
  invalid_blood_pressure:["Blood pressure: write the high number, a slash and the low number, for example 120/80. Nothing was saved.","Tension : écrivez le chiffre haut, une barre et le chiffre bas, par exemple 120/80. Rien n'a été enregistré."],
  invalid_dilation:["Dilation goes from 0 to 10 cm, with one decimal at most. Nothing was saved.","La dilatation va de 0 à 10 cm, avec une décimale au plus. Rien n'a été enregistré."],
  invalid_reading:["Check the fetal heart rate (0 to 260) and the contractions in 10 minutes (0 to 15). Nothing was saved.","Vérifiez le cœur fœtal (0 à 260) et les contractions en 10 minutes (0 à 15). Rien n'a été enregistré."],
  invalid_pregnancy:["Check the pregnancies (1 to 30) and the births, which cannot be more than the pregnancies. Nothing was saved.","Vérifiez les grossesses (1 à 30) et les accouchements, qui ne peuvent pas dépasser les grossesses. Rien n'a été enregistré."],
  invalid_visit:["Check the weight (20 to 300 kg), the fundal height (0 to 60 cm), the fetal heart (0 to 260), the haemoglobin (2 to 25 g/dL) and the next visit, which cannot be before today. Nothing was saved.","Vérifiez le poids (20 à 300 kg), la hauteur utérine (0 à 60 cm), le cœur fœtal (0 à 260), l'hémoglobine (2 à 25 g/dL) et la prochaine visite, qui ne peut pas être avant aujourd'hui. Rien n'a été enregistré."],
  invalid_birth:["Check the baby's weight (200 to 7000 g), the two Apgar scores (0 to 10) and the blood loss (0 to 10000 mL). Nothing was saved.","Vérifiez le poids du bébé (200 à 7000 g), les deux scores d'Apgar (0 à 10) et la perte de sang (0 à 10000 mL). Rien n'a été enregistré."],
  invalid_check:["Check the blood loss (0 to 10000 mL), the pulse (20 to 250) and the temperature (30 to 45 °C). Nothing was saved.","Vérifiez la perte de sang (0 à 10000 mL), le pouls (20 à 250) et la température (30 à 45 °C). Rien n'a été enregistré."],
  invalid_time:["The date and time cannot be in the future.","La date et l'heure ne peuvent pas être dans le futur."],
  already_recorded:["This care is already recorded for this baby.","Ce soin est déjà noté pour ce bébé."],
  lot_required:["Write the batch number of a dose given here.","Notez le numéro de lot d'une dose donnée ici."],
  nothing_measured:["Enter the weight, the height or the head size.","Saisissez le poids, la taille ou le périmètre crânien."],
  not_live_birth:["Newborn care is recorded only after a live birth.","Les soins du nouveau-né ne sont notés qu'après une naissance vivante."],
  second_person_required:["Another person must confirm: you checked the mother and the tag.","Une autre personne doit confirmer : vous avez vérifié la mère et le bracelet."],
  tag_not_checked:["Check the mother and the tag first.","Vérifiez d'abord la mère et le bracelet."],
  already_notified:["This birth was already notified.","Cette naissance a déjà été déclarée."],
  version_conflict:["Someone changed this record meanwhile. Reload and try again.","Quelqu'un a modifié ce dossier entre-temps. Rechargez et réessayez."],
  csrf_denied:["The page was open too long. Reload it and try again. Nothing was saved.","La page est restée ouverte trop longtemps. Rechargez-la et réessayez. Rien n'a été enregistré."],
  not_found:["This record is no longer in the list. Reload the page.","Ce dossier n'est plus dans la liste. Rechargez la page."],
  cell_not_integrated:["The maternity service is not connected on this system. An administrator must connect it.","Le service de maternité n'est pas relié sur ce système. Un administrateur doit le relier."],
  offline:["You are offline. Nothing was saved.","Vous êtes hors ligne. Rien n'a été enregistré."]};
 const x=m[r.error];if(x)return l==="fr"?x[1]:x[0];
 if(LOST_CODE.test(r.error))return answerLostText(l);
 if(r.status===401)return l==="fr"?"Connectez-vous pour continuer.":"Sign in to continue.";
 if(r.status===403)return l==="fr"?m.permission_denied[1]:m.permission_denied[0];
 if(r.status===400||r.status===422)return l==="fr"?"Vérifiez les valeurs saisies. Rien n'a été enregistré.":"Check the values entered. Nothing was saved.";
 return l==="fr"?"Le service n'a pas répondu. Rien n'a été enregistré.":"The service did not answer. Nothing was saved.";
}
/** The same for a list that could not be read: nothing was being saved, so nothing is said about saving. */
export function readRefusal(l:"en"|"fr",r:{error:string;status:number}):string{
 if(r.error==="offline")return l==="fr"?"Vous êtes hors ligne. Cette liste n'a pas pu être lue.":"You are offline. This list could not be read.";
 if(["module_not_authorized","cell_not_integrated"].includes(r.error)||r.status===401)return refusal(l,r);
 if(r.status===403)return l==="fr"?"Votre poste ne peut pas lire cette liste.":"Your job may not read this list.";
 return l==="fr"?"Cette liste n'a pas pu être lue. Cela ne signifie pas qu'elle est vide. Réessayez.":"This list could not be read. This does not mean it is empty. Try again.";
}
