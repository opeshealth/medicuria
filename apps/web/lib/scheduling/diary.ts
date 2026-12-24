/**
 * The doctor's clinic diary and follow-up words: the shapes scheduling-core answers (GET appointments/diary, V568; follow-ups, V569),
 * the drawn words for them in English and French, and the hospital-day windows the pages ask for. No reads here, only parsing and words.
 */
import {facilityDay} from "../facility-format.ts";
import {facilityInstant,facilityToday} from "../facility-profile.ts";
import {serverMessage} from "../clinical/server-message.ts";

type Lang="en"|"fr";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const str=(v:unknown):string|null=>typeof v==="string"&&v?v:null;
const id=(v:unknown):string|null=>typeof v==="string"&&UUID.test(v)?v.toLowerCase():null;

/** What a visit is for, as drawn. The service keeps the same four codes. */
export const VISIT_TYPES=[
 {code:"CONSULTATION",en:"Consultation",fr:"Consultation"},
 {code:"FOLLOW_UP",en:"Follow-up",fr:"Suivi"},
 {code:"RESULTS_REVIEW",en:"Review results",fr:"Examiner les résultats"},
 {code:"PROCEDURE",en:"Procedure",fr:"Acte"},
] as const;
export type VisitType=(typeof VISIT_TYPES)[number]["code"];
export const visitWord=(code:string|null|undefined,lang:Lang):string=>VISIT_TYPES.find(v=>v.code===code)?.[lang]??(lang==="fr"?"Non renseigné":"Not recorded");

/** What happened on a call to the patient, as drawn. "Not called" is the empty choice: nothing is recorded for it. */
export const CALL_OUTCOMES=[
 {code:"PATIENT_COMING",en:"Patient is coming",fr:"Le patient vient"},
 {code:"NO_ANSWER",en:"No answer",fr:"Pas de réponse"},
 {code:"PATIENT_BETTER",en:"Patient is better",fr:"Le patient va mieux"},
 {code:"SENT_ELSEWHERE",en:"Sent to another hospital",fr:"Adressé à un autre hôpital"},
] as const;
export const callWord=(code:string|null|undefined,lang:Lang):string=>CALL_OUTCOMES.find(v=>v.code===code)?.[lang]??(lang==="fr"?"Pas appelé":"Not called");

export type DiaryItem={id:string;patientId:string|null;status:string;version:number;slotId:string;startsAt:string;endsAt:string|null;startedAt:string|null;
 resourceId:string|null;resource_code:string|null;name_en:string|null;name_fr:string|null;location:string|null;reason:string|null;visitType:string|null;practitionerId:string|null};
export type FreeSlot={slotId:string;startsAt:string;endsAt:string|null;resourceId:string|null};
/** The names use the client's own keys, so serviceName() reads them. */
export type DiaryClinic={id:string;resource_code:string|null;name_en:string|null;name_fr:string|null;location:string|null};
export type Diary={scope:"OWN"|"RESOURCE"|"FACILITY";clinics:DiaryClinic[];items:DiaryItem[];free:FreeSlot[];truncated:boolean;may:string[]};

const rows=(v:unknown):Record<string,unknown>[]=>Array.isArray(v)?v.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object"):[];
const time=(v:unknown):string|null=>typeof v==="string"&&Number.isFinite(Date.parse(v))?v:null;
/** Null when the answer is not a diary, so the page says it could not be read instead of showing an empty day. */
export function parseDiary(body:unknown):Diary|null{
 const b=body as Record<string,unknown>|null;
 if(!b||typeof b!=="object"||!Array.isArray(b.items)||!Array.isArray(b.free))return null;
 const items:DiaryItem[]=[];
 for(const r of rows(b.items)){
  const key=id(r.appointmentId),at=time(r.startsAt);
  if(!key||!at)continue;
  items.push({id:key,patientId:id(r.patientRef),status:String(r.status??"").toUpperCase(),version:Number(r.version),slotId:id(r.slotId)??"",startsAt:at,endsAt:time(r.endsAt),startedAt:time(r.consultationStartedAt),
   resourceId:id(r.resourceId),resource_code:str(r.resourceCode),name_en:str(r.resourceNameEn),name_fr:str(r.resourceNameFr),location:str(r.location),reason:str(r.reason),visitType:str(r.visitType),practitionerId:str(r.practitionerId)});
 }
 const free:FreeSlot[]=[];
 for(const r of rows(b.free)){const key=id(r.slotId),at=time(r.startsAt);if(key&&at)free.push({slotId:key,startsAt:at,endsAt:time(r.endsAt),resourceId:id(r.resourceId)});}
 const clinics:DiaryClinic[]=[];
 for(const r of rows(b.resources)){const key=id(r.resourceId);if(key)clinics.push({id:key,resource_code:str(r.resourceCode),name_en:str(r.resourceNameEn),name_fr:str(r.resourceNameFr),location:str(r.location)});}
 return {scope:b.scope==="OWN"||b.scope==="RESOURCE"?b.scope:"FACILITY",clinics,items,free,truncated:b.truncated===true,may:Array.isArray(b.viewerMay)?b.viewerMay.filter((x):x is string=>typeof x==="string"):[]};
}
/** The drawn step of an appointment: 0 Booked, 1 Arrived, 2 With doctor, 3 Completed; -1 when it was cancelled or the patient did not come. */
export function stepOf(a:{status:string;startedAt:string|null}):number{
 if(a.status==="CANCELLED"||a.status==="NO_SHOW")return -1;
 return a.status==="FULFILLED"?3:a.status==="ARRIVED"?(a.startedAt?2:1):0;
}

/** A calendar day some days later (YYYY-MM-DD, no clock involved). */
export function addDays(day:string,n:number):string{
 const [y,m,d]=day.split("-").map(Number);
 return new Date(Date.UTC(y,m-1,d+n)).toISOString().slice(0,10);
}
/** Midnight at the start of a hospital day; on this device's clock while the hospital time zone is not known. */
export function dayBegins(day:string):string{return facilityInstant(day,"00:00")??new Date(day+"T00:00:00").toISOString();}
/** The diary address for some hospital days from `first`; one clinic when `resourceId` is given. */
export function diaryUrl(first:string,days:number,resourceId?:string|null):string{
 return "/api/scheduling/proxy/appointments/diary?from="+encodeURIComponent(dayBegins(first))+"&to="+encodeURIComponent(dayBegins(addDays(first,days)))+(resourceId?"&resourceId="+encodeURIComponent(resourceId):"");
}
/** The clinic diary of today only: the follow-up form uses it to know the doctor's own clinic. */
export const todayDiaryUrl=():string=>diaryUrl(facilityToday(),1);
export const sameDay=(iso:string,day:string,zone:string|null):boolean=>facilityDay(iso,zone)===day;

const REFUSED:Record<string,{en:string;fr:string}>={
 slot_not_open:{en:"This time is no longer free. Choose another one.",fr:"Ce créneau n’est plus libre. Choisissez-en un autre."},
 roster_unavailable:{en:"Nobody is on duty for this time. Choose another one.",fr:"Personne n’est de service à cette heure. Choisissez un autre créneau."},
 resource_not_active:{en:"This clinic is closed. Choose another one.",fr:"Cette consultation est fermée. Choisissez-en une autre."},
 evidence_unavailable:{en:"The identity check of this patient is no longer valid. Check the identity again.",fr:"Le contrôle d’identité de ce patient n’est plus valable. Contrôlez de nouveau l’identité."},
 invalid_transition:{en:"This was already changed by someone else. The page was read again.",fr:"Quelqu’un l’a déjà modifié. La page a été relue."},
 stale_version:{en:"This was already changed by someone else. The page was read again.",fr:"Quelqu’un l’a déjà modifié. La page a été relue."},
 follow_up_booked:{en:"This follow-up has an appointment. Reschedule it on Appointments.",fr:"Ce suivi a un rendez-vous. Reportez-le dans Rendez-vous."},
 follow_up_offer_open:{en:"Reception has offered this patient a time. Wait for the answer, or ask Reception to withdraw the offer.",fr:"L’accueil a proposé un créneau à ce patient. Attendez la réponse, ou demandez à l’accueil de retirer la proposition."},
 // The hospital switched m02.doctor.mayManageAppointments OFF (V570): reception confirms, cancels and closes appointments instead.
 doctor_appointments_off:{en:"This hospital has switched off appointment changes by doctors. Ask Reception to do it.",fr:"Cet hôpital a désactivé la modification des rendez-vous par les médecins. Demandez à l’accueil de le faire."},
 invalid_follow_up:{en:"Check the date and the reason. A new date must be today or later, and different.",fr:"Vérifiez la date et le motif. La nouvelle date doit être aujourd’hui ou plus tard, et différente."},
};
REFUSED.booking_conflict=REFUSED.database_conflict=REFUSED.slot_not_open;
REFUSED.identity_proof_expired=REFUSED.evidence_unavailable;
/** One plain sentence for a refusal of the scheduling service. */
export const refusalWords=(code:string,lang:Lang):string=>Object.hasOwn(REFUSED,code)?REFUSED[code][lang]:serverMessage(code,lang);
