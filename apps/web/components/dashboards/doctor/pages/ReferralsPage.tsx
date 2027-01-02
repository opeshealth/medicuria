"use client";
/**
 * Referrals as drawn (2-doctor.html, menu "Referrals", 13 Dec 2026): head card with "Refer a patient", the Sent / To answer / Declined / Closed
 * tabs, the list (Patient, Sent to, Reason, Date, Urgency, Where it is, Action) with the four steps Sent, Received, Accepted, Seen, and the two
 * charts "Sent and received" and "Urgency".
 *
 * Read: the referral service, page after page until its last cursor (/api/referrals/proxy/page), and the referrals other hospitals sent
 * here (/received). "Refer a patient", "Open" and "Answer" are panels of this page, as drawn; the full screens M16-S01 to S05 stay reachable
 * from them. A hospital that does not use Medicuria receives nothing by itself: the page says so, opens the letter after sending, and the doctor writes
 * the reply and closes the referral (V569). "Received" is the receiving hospital's own recorded step (V563). "Sent to" is the receiving facility as the service records it.
 * Rules kept: the doctor who wrote a referral sends it, unless the hospital asks for a second person (setting referral_second_person), and a referral is only accepted or refused on its issued receiving proof.
 */
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {api as referralApi,type Detail as ReferralDetail} from "../../../../lib/referrals/client";
import {browserReferralIntents} from "../../../../lib/referrals/intents";
import {EvidenceProofPicker} from "../../../referrals/EvidenceProofPicker";
import {readTwice} from "../../../../lib/read-again.mjs";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {serverMessage,stateLabel,refusedMessage} from "../../../../lib/clinical/server-message";
import {Ambulance,ArrowRight,BarChart3,Bell,CalendarDays,Check,CircleAlert,CircleHelp,FolderOpen,Inbox,ListChecks,MessageSquare,MousePointerClick,PieChart,Send,ArrowRightLeft,User,XCircle,Archive,Building2,MailOpen} from "lucide-react";
import {REFERRAL_REASONS,referralReasonLabel} from "../../../../lib/referrals/reason-codes";
import {everyPage} from "../../../../lib/clinical/vitals-line.mjs";
import {showTime} from "../../../../lib/facility-profile";
import {EncounterPicker,NotePicker,PatientPicker,patientLabel,usePatientIdentities} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {DrawnCard,DrawnHead,DrawnTabs,DrawnTools,ThIcon,drawn} from "../DrawnPage";
import {Dw2Page} from "../Dw2Page";
import {PageMore} from "../PageMore";
import {PrintRowsButton,searchedFor} from "../../../drawn-support/PrintRowsButton";
import {CountRing,CountRows,DrawnChart,DrawnCharts,drawnMore,steady,useJsonRead,type ReadPhase} from "../DrawnMore";
import {Pill,ReadLines,WhoCell,fill,pageKit as k,useOpenable,usePageLang,type Lang} from "./PageKit";
import {Acts,Btn,Drawer,Field,cx} from "../drawn/Kit";
import {DualPreview,type PreviewContent} from "../../../drawn-support/DualPreview";
import type {Section} from "../../../print/print-doc";
import {recordNumber} from "../../../../lib/registry/patient-search";
import {FacilityDateTimeInput} from "../../kit";
import {HospitalField,useHospitals} from "../../../referrals/ReceivingHospitals";
import {letterSections} from "../../../../lib/referrals/letter";
import {useMayRead,useModuleOn} from "../../../../lib/app-shell/viewer-access";
import {hospitalName,hospitalNameOf,type Hospital} from "../../../../lib/referrals/hospitals.mjs";
import {Printer,RefreshCw} from "lucide-react";
import {useAutoRefresh} from "../../../../lib/app-shell/auto-refresh";

type Ref={id:string;received?:boolean;patientId:string|null;to:string;reason:string;status:string;urgency:string|null;at:string|null;version:number;
 /** V563 notices: when the other hospital received it, asked something, what it answered, and an urgency raised after sending. */
 receivedAt:string|null;askedAt:string|null;answer:string|null;raised:string|null;
 /** A drawn "Referral preparation" form record (registers/rprep, 17-H9): its reason is the doctor's own words, and it opens on the drawn form. */
 form?:{summary:string;treatment:string}};
const str=(v:unknown)=>typeof v==="string"&&v?v:null;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function parseRefs(body:unknown):Ref[]|null{
 const items=Array.isArray(body)?body:body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null;
 if(!items)return null;
 return items.filter((r):r is Record<string,unknown>=>!!r&&typeof r==="object"&&typeof (r as Record<string,unknown>).id==="string").map(r=>({id:String(r.id),
  received:r.direction==="RECEIVED",patientId:typeof r.patient_ref==="string"&&UUID.test(r.patient_ref)?r.patient_ref.toLowerCase():null,to:typeof r.recipient_facility==="string"?r.recipient_facility:typeof r.from_facility==="string"?r.from_facility:"",
  reason:typeof r.reason_code==="string"?r.reason_code:"",status:String(r.status??""),urgency:typeof r.urgency==="string"?r.urgency:null,
  version:typeof r.version==="number"?r.version:0,
  receivedAt:str(r.received_at),askedAt:str(r.information_requested_at),answer:str(r.receiver_answer),raised:str(r.raised_urgency),
  at:typeof r.updated_at==="string"?r.updated_at:typeof r.created_at==="string"?r.created_at:null}));
}
/**
 * Drawn referral form records (registers/rprep): fields f1 "To", f2 "Reason". Their states map onto the referral words of this page:
 * NEW is a draft, PENDING is signed and waits to be sent, SENT is sent, REJECTED is the patient's refusal (listed under Declined).
 */
const FORM_STATE:Record<string,string>={NEW:"DRAFT",PENDING:"AUTHORIZED",SENT:"SENT",REJECTED:"REJECTED"};
function parseForms(body:unknown):Ref[]|null{
 if(!Array.isArray(body))return null;
 return body.filter((r):r is Record<string,unknown>=>!!r&&typeof r==="object"&&typeof (r as Record<string,unknown>).id==="string").flatMap(r=>{
  const status=FORM_STATE[String(r.status??"")];
  if(!status)return [];
  const f=r.fields&&typeof r.fields==="object"?r.fields as Record<string,unknown>:{};
  return [{id:String(r.id),form:{summary:str(f.f3)??"",treatment:str(f.f4)??""},patientId:typeof r.patient_ref==="string"&&UUID.test(r.patient_ref)?r.patient_ref.toLowerCase():null,
   to:typeof f.f1==="string"?f.f1:"",reason:typeof f.f2==="string"?f.f2:"",status,urgency:f.f5==="Emergency"?"EMERGENCY":null,
   version:typeof r.version==="number"?r.version:0,receivedAt:null,askedAt:null,answer:null,raised:null,
   at:typeof r.updated_at==="string"?r.updated_at:typeof r.created_at==="string"?r.created_at:null}];
 });
}
/** The reason as shown: a coded reason in the reader's language, or the words typed on a drawn form. */
const reasonText=(r:Ref,lang:Lang)=>r.form?r.reason:referralReasonLabel(r.reason,lang);
type Tab="sent"|"answer"|"declined"|"closed";
/** The drawn "Referral preparation" register page, where a form record is signed and sent (connect-referrals.ts, rprep). */
const FORM_HREF="/workforce/referrals/referral-preparation";
// A prepared referral (DRAFT, AUTHORIZED) is shown in Sent too, so it is never lost between "prepared" and "sent".
const PREPARED=["DRAFT","AUTHORIZED"],SENT=["SENT","ACCEPTED","TRANSFERRED","ATTENDED"],DECLINED=["REJECTED"],CLOSED=["CLOSED","CANCELLED","WITHDRAWN"];
const TEXT={
 en:{title:"Referrals",line:"Refer in one screen, then follow where it is",refer:"Refer a patient",tabs:"Referral lists",sent:"Sent",answer:"To answer",declined:"Declined",closed:"Closed",
  patient:"Patient",to:"Sent to",reason:"Reason",date:"Date",urgency:"Urgency",where:"Where it is",action:"Action",open:"Open",
  steps:["Sent","Received","Accepted","Seen"],urgent:"Urgent",emergency:"Emergency",routine:"Routine",search:"Search patient, MRN or service, then Enter",showing:"Showing {a}–{b} of {n}",readReply:"Read reply",
  none:"No referral in this list.",receivedW:"Received",forms:"referral forms",formsMore:"Only the newest {n} referral forms are shown.",
  letter:"Referral letter",readingLetter:"Reading the letter…",transport:"Ask for transport",charts:"Referral charts",sentReceived:"Sent and received",byUrgency:"Urgency",referrals:"referrals",src:"referrals",
  answerBtn:"Answer",proof:"Receiving proof",capacity:"What is available",refusal:"Reason for refusing",accept:"Record as accepted",decline:"Record as refused",
  deadline:"Reply expected by",acceptedOk:"Referral accepted.",rejectedOk:"Referral declined with its reason recorded.",refused:"Not recorded: ",needProof:"Choose the issued receiving proof first.",needCapacity:"Choose what is available first.",needRefusal:"Choose the reason for refusing first.",
  detailFailed:"This referral could not be opened. Try again.",choose:"Choose…",prepared:"Not sent yet",asked:"More information asked",
  more:"Only the newest {n} received referrals are shown.",cut:"The list is long: only the newest {n} referrals are shown.",
  sendTo:"Send to",sendToHint:"The patient’s recorded consent names the hospital. Choose it below.",consent:"Patient consent *",howUrgent:"How urgent",replyBy:"Reply needed by",visit:"Visit",summary:"Signed summary note *",
  summaryHint:"Only a signed note can be sent. It carries the summary, allergies and medicines.",signSend:"Sign and send referral",second:"Your hospital asks another person to authorise the referral before it leaves.",officeOnly:"In this hospital the referral office makes a referral urgent, answers it and closes it. Ask the referral office.",
  preparedOk:"Referral signed but not sent yet. It is in the Sent list as “Not sent yet”: open it there to send it, or another person sends it if your hospital asks for that.",needHospital:"Choose the hospital the patient is sent to.",hospital:"Hospital the patient is sent to",sentOk:"Referral signed and sent.",sentOutside:"Referral signed. {hospital} receives nothing by itself: print the letter and telephone the hospital{phone}.",thisHospital:"This hospital",
  outsideNote:"This hospital receives nothing by itself. Print the letter and telephone the hospital{phone}.",reply:"Reply of the hospital",replyHow:"What happened",replyText:"What the hospital said *",saveReply:"Save the reply",closeReply:"Save the reply and close the referral",replyOk:"Reply saved.",needReplyHow:"Choose what happened first.",needReplyText:"Write what the hospital said first.",madeUrgentOutside:"Marked urgent here. Telephone the hospital: it does not see this by itself.",waitsOk:"Referral prepared. Your hospital asks another person to authorise it before it leaves; it waits for them in the Sent list as “Not sent yet”.",
  signNoteSend:"Sign note and send referral",signsNote:"Your note of this visit is signed and sent as the summary. A signed note no longer changes.",noteUnsigned:"Your note was not signed, so nothing was sent. Try again, or sign it on the consultation page.",
  savedNotSent:"The referral is saved but not sent yet. Press again to send it: it is never written twice.",in1:"Tomorrow",inDays:"In {n} days",addConsent:"Add the patient’s consent",formReading:"Opening the referral form…",formFailed:"The referral form could not be opened, so nothing was sent. Try again.",sendNow:"Send now",
  needPatient:"Choose the patient first.",needConsent:"Choose the patient’s consent first.",needReason:"Choose the reason first.",needSummary:"Choose the visit and its signed summary note.",needReplyBy:"Give the date and time a reply is needed, in the future.",otherPatient:"This consent belongs to another patient.",
  from:"From",notes:"Messages",noNotes:"No message yet.",kinds:{RECEIVED:"Received",INFORMATION_REQUEST:"More information asked",ACCEPTED:"The receiver accepts",DECLINED:"The receiver declines",REMINDER:"Reminder",OUTSIDE_REPLY:"Reply of the hospital, written here",URGENT:"Marked urgent"} as Record<string,string>,appointment:"Appointment",
  remind:"Send a reminder",reminded:"Reminder recorded; the receiving hospital sees it on the referral.",makeUrgent:"Make it urgent",madeUrgent:"Marked urgent; the receiving hospital sees it on its list.",cancelReason:"Reason for cancelling",cancel:"Cancel referral",cancelled:"Referral cancelled.",
  record:"Record the receiver’s decision",recordNote:"Accepting or refusing needs the issued receiving proof.",closeRead:"Read and close referral",advice:"Reply note *",needAdvice:"Choose the visit and the reply note.",closedOk:"Referral closed.",
  again:"Correct and send again",againReason:"What was corrected",againOk:"The referral is open for correction. Open the full referral screen to finish it.",closeRef:"Close referral",closeReason:"Reason for closing",attended:"Patient attended",attendProof:"Proof of attendance",needAttendProof:"Choose the proof that the patient attended first.",attendedOk:"Attendance recorded.",attendLater:"The patient’s attendance is recorded here once the handover to the receiving hospital is confirmed.",
  notSigned:"This note is not signed yet, so nothing was sent. Sign it first, then come back to the referral.",openNote:"Open the note to sign it",notesReading:"Reading the notes of this visit…",record2:"Open patient record",fullScreen:"Full referral screen",print:"Print letter",
  apptDate:"Appointment date (if accepting)",acceptBook:"Accept and book",message:"Message (needed to decline or ask)",ask:"Ask for more information",declineBack:"Decline and send back",confirmReceipt:"Confirm it was received",
  receiptOk:"Receipt recorded.",answerOk:"Accepted. The referring hospital sees your answer and the date; it records the acceptance with the receiving proof.",askOk:"Question sent to the referring clinician.",declineOk:"Sent back with your reason.",needDate:"Give the appointment date and time, in the future.",needMessage:"Write a short message first.",
  answered:"This referral has been answered.",uncertain:"The answer did not arrive. Press the same button again: nothing is recorded twice.",pending:"An earlier attempt with other details is not settled yet. Send the same details again, or check it on the full referral screen."},
 fr:{title:"Orientations",line:"Orienter en un écran, puis suivre",refer:"Orienter un patient",tabs:"Listes d’orientations",sent:"Envoyées",answer:"À traiter",declined:"Refusées",closed:"Clôturées",
  patient:"Patient",to:"Envoyée à",reason:"Motif",date:"Date",urgency:"Urgence",where:"Où cela se trouve",action:"Action",open:"Ouvrir",
  steps:["Envoyée","Reçue","Acceptée","Vu"],urgent:"Urgent",emergency:"Urgence",routine:"Normal",search:"Chercher patient, n° de dossier ou service, puis Entrée",showing:"Affichage de {a} à {b} sur {n}",readReply:"Lire la réponse",
  none:"Aucune orientation dans cette liste.",receivedW:"Reçues",forms:"formulaires d’orientation",formsMore:"Seuls les {n} formulaires d’orientation les plus récents sont affichés.",
  letter:"Lettre d’orientation",readingLetter:"Lecture de la lettre…",transport:"Demander un transport",charts:"Graphiques des orientations",sentReceived:"Envoyées et reçues",byUrgency:"Urgence",referrals:"orientations",src:"orientations",
  answerBtn:"Répondre",proof:"Preuve de réception",capacity:"Ce qui est disponible",refusal:"Motif du refus",accept:"Enregistrer comme acceptée",decline:"Enregistrer comme refusée",
  deadline:"Réponse attendue avant le",acceptedOk:"Orientation acceptée.",rejectedOk:"Orientation refusée avec son motif enregistré.",refused:"Non enregistré : ",needProof:"Choisissez d’abord la preuve de réception émise.",needCapacity:"Choisissez d’abord ce qui est disponible.",needRefusal:"Choisissez d’abord le motif du refus.",
  detailFailed:"Cette orientation n’a pas pu être ouverte. Réessayez.",choose:"Choisir…",prepared:"Pas encore envoyée",asked:"Informations demandées",
  more:"Seules les {n} orientations reçues les plus récentes sont affichées.",cut:"La liste est longue : seules les {n} orientations les plus récentes sont affichées.",
  sendTo:"Envoyer à",sendToHint:"Le consentement enregistré du patient nomme l’hôpital. Choisissez-le ci-dessous.",consent:"Consentement du patient *",howUrgent:"Degré d’urgence",replyBy:"Réponse attendue avant le",visit:"Consultation",summary:"Note de résumé signée *",
  summaryHint:"Seule une note signée peut être envoyée. Elle porte le résumé, les allergies et les médicaments.",signSend:"Signer et envoyer l’orientation",second:"Votre hôpital demande qu’une autre personne autorise l’orientation avant son départ.",officeOnly:"Dans cet hôpital, c’est le bureau des orientations qui rend une orientation urgente, y répond et la clôture. Demandez-lui.",
  preparedOk:"Orientation signée mais pas encore envoyée. Elle figure dans Envoyées comme « Pas encore envoyée » : ouvrez-la pour l’envoyer, ou une autre personne l’envoie si votre hôpital le demande.",needHospital:"Choisissez l’hôpital où le patient est envoyé.",hospital:"Hôpital où le patient est envoyé",sentOk:"Orientation signée et envoyée.",sentOutside:"Orientation signée. {hospital} ne reçoit rien de lui-même : imprimez la lettre et téléphonez à l’hôpital{phone}.",thisHospital:"Cet hôpital",
  outsideNote:"Cet hôpital ne reçoit rien de lui-même. Imprimez la lettre et téléphonez à l’hôpital{phone}.",reply:"Réponse de l’hôpital",replyHow:"Ce qui s’est passé",replyText:"Ce que l’hôpital a dit *",saveReply:"Enregistrer la réponse",closeReply:"Enregistrer la réponse et clore l’orientation",replyOk:"Réponse enregistrée.",needReplyHow:"Choisissez d’abord ce qui s’est passé.",needReplyText:"Écrivez d’abord ce que l’hôpital a dit.",madeUrgentOutside:"Marquée urgente ici. Téléphonez à l’hôpital : il ne le voit pas de lui-même.",waitsOk:"Orientation préparée. Votre hôpital demande qu’une autre personne l’autorise avant son départ ; elle l’attend dans Envoyées comme « Pas encore envoyée ».",
  signNoteSend:"Signer la note et envoyer l’orientation",signsNote:"Votre note de cette consultation est signée et envoyée comme résumé. Une note signée ne change plus.",noteUnsigned:"Votre note n’a pas été signée : rien n’a été envoyé. Réessayez, ou signez-la sur la page de consultation.",
  savedNotSent:"L’orientation est enregistrée mais pas encore envoyée. Appuyez de nouveau pour l’envoyer : elle n’est jamais écrite deux fois.",in1:"Demain",inDays:"Dans {n} jours",addConsent:"Ajouter le consentement du patient",formReading:"Ouverture du formulaire d’orientation…",formFailed:"Le formulaire d’orientation n’a pas pu être ouvert : rien n’a été envoyé. Réessayez.",sendNow:"Envoyer maintenant",
  needPatient:"Choisissez d’abord le patient.",needConsent:"Choisissez d’abord le consentement du patient.",needReason:"Choisissez d’abord le motif.",needSummary:"Choisissez la consultation et sa note de résumé signée.",needReplyBy:"Indiquez la date et l’heure de réponse attendues, dans le futur.",otherPatient:"Ce consentement concerne un autre patient.",
  from:"De",notes:"Messages",noNotes:"Aucun message.",kinds:{RECEIVED:"Reçue",INFORMATION_REQUEST:"Informations demandées",ACCEPTED:"Le receveur accepte",DECLINED:"Le receveur refuse",REMINDER:"Rappel",OUTSIDE_REPLY:"Réponse de l’hôpital, écrite ici",URGENT:"Marquée urgente"} as Record<string,string>,appointment:"Rendez-vous",
  remind:"Envoyer un rappel",reminded:"Rappel enregistré ; l’hôpital receveur le voit sur l’orientation.",makeUrgent:"Rendre urgente",madeUrgent:"Marquée urgente ; l’hôpital receveur le voit dans sa liste.",cancelReason:"Motif d’annulation",cancel:"Annuler l’orientation",cancelled:"Orientation annulée.",
  record:"Enregistrer la décision du receveur",recordNote:"L’acceptation ou le refus exige la preuve de réception émise.",closeRead:"Lire et clore l’orientation",advice:"Note de réponse *",needAdvice:"Choisissez la consultation et la note de réponse.",closedOk:"Orientation close.",
  again:"Corriger et renvoyer",againReason:"Ce qui a été corrigé",againOk:"L’orientation est ouverte à la correction. Ouvrez l’écran complet pour la terminer.",closeRef:"Clore l’orientation",closeReason:"Motif de clôture",attended:"Patient présent",attendProof:"Preuve de présence",needAttendProof:"Choisissez d’abord la preuve que le patient s’est présenté.",attendedOk:"Présence enregistrée.",attendLater:"La présence du patient s’enregistre ici dès que le transfert vers l’hôpital receveur est confirmé.",
  notSigned:"Cette note n’est pas encore signée ; rien n’a été envoyé. Signez-la d’abord, puis revenez à l’orientation.",openNote:"Ouvrir la note à signer",notesReading:"Lecture des notes de cette visite…",record2:"Ouvrir le dossier du patient",fullScreen:"Écran complet des orientations",print:"Imprimer la lettre",
  apptDate:"Date du rendez-vous (si acceptée)",acceptBook:"Accepter et fixer la date",message:"Message (obligatoire pour refuser ou demander)",ask:"Demander des informations",declineBack:"Refuser et renvoyer",confirmReceipt:"Confirmer la réception",
  receiptOk:"Réception enregistrée.",answerOk:"Acceptée. L’hôpital référent voit votre réponse et la date ; il enregistre l’acceptation avec la preuve de réception.",askOk:"Question envoyée au clinicien référent.",declineOk:"Renvoyée avec votre motif.",needDate:"Indiquez la date et l’heure du rendez-vous, dans le futur.",needMessage:"Écrivez d’abord un court message.",
  answered:"Cette orientation a reçu une réponse.",uncertain:"La réponse n’est pas arrivée. Appuyez de nouveau sur le même bouton : rien n’est enregistré deux fois.",pending:"Une tentative antérieure avec d’autres informations n’est pas réglée. Renvoyez les mêmes informations, ou vérifiez-la sur l’écran complet des orientations."},
} as const;
/** How far a referral has got, on the drawn four steps. */
export function referralSteps(status:string):number{
 return status==="SENT"?1:status==="ACCEPTED"?3:status==="TRANSFERRED"||status==="ATTENDED"||status==="CLOSED"?4:0;
}
/** The drawn step of one row: a sent referral is "Received" once the other hospital recorded its receipt; on the receiving side its own acceptance is the third step. */
const stepOf=(r:Ref)=>r.status==="SENT"?(r.received&&r.answer==="ACCEPTED"?3:r.receivedAt?2:1):referralSteps(r.status);
type Level="routine"|"urgent"|"emergency";
/** The three drawn levels. An urgency raised after sending counts; STAT is the older word for an emergency. */
export function urgencyLevel(...codes:(string|null)[]):Level{
 return codes.some(u=>u==="EMERGENCY"||u==="STAT")?"emergency":codes.includes("URGENT")?"urgent":"routine";
}
const levelOf=(r:Ref)=>urgencyLevel(r.urgency,r.raised);
/** Words offered in place of the codes the service stores. */
type Choice={code:string;en:string;fr:string};
const CAPACITY:readonly Choice[]=[{code:"CLINIC_APPOINTMENT",en:"Clinic appointment",fr:"Rendez-vous en consultation"},{code:"BED_AVAILABLE",en:"Bed available",fr:"Lit disponible"},
 {code:"THEATRE_SLOT",en:"Theatre slot",fr:"Créneau au bloc opératoire"},{code:"EMERGENCY_RECEPTION",en:"Direct to emergency",fr:"Accueil direct aux urgences"}];
const REFUSAL:readonly Choice[]=[{code:"NO_CAPACITY",en:"No place at this time",fr:"Pas de place actuellement"},{code:"SERVICE_NOT_OFFERED",en:"Service not offered here",fr:"Service non proposé ici"},
 {code:"MORE_INFORMATION_NEEDED",en:"More information needed",fr:"Informations complémentaires nécessaires"},{code:"OTHER_FACILITY_BETTER_SUITED",en:"Another hospital is better suited",fr:"Un autre hôpital est mieux adapté"}];
/** What an outside hospital answered by telephone or on paper (V569). */
const OUTSIDE:readonly Choice[]=[{code:"PATIENT_SEEN",en:"The patient was seen there",fr:"Le patient y a été vu"},{code:"PATIENT_EXPECTED",en:"The patient is expected there",fr:"Le patient y est attendu"},
 {code:"NOT_TAKEN",en:"The hospital cannot take the patient",fr:"L’hôpital ne peut pas recevoir le patient"},{code:"PATIENT_DID_NOT_GO",en:"The patient did not go",fr:"Le patient n’y est pas allé"}];
const CANCELLING:readonly Choice[]=[{code:"PATIENT_DECLINED",en:"The patient does not want it",fr:"Le patient ne le souhaite pas"},{code:"NO_LONGER_NEEDED",en:"No longer needed",fr:"N’est plus nécessaire"},
 {code:"SENT_TO_ANOTHER_FACILITY",en:"Sent to another hospital",fr:"Orienté vers un autre hôpital"},{code:"ENTERED_IN_ERROR",en:"Entered by mistake",fr:"Saisie par erreur"}];
const CORRECTING:readonly Choice[]=[{code:"INFORMATION_ADDED",en:"Missing information added",fr:"Informations manquantes ajoutées"},{code:"SUMMARY_CORRECTED",en:"Summary corrected",fr:"Résumé corrigé"},
 {code:"REQUEST_UPDATED",en:"Request updated",fr:"Demande mise à jour"}];
function Choose({id,label,lang,options,value,onChange}:{id:string;label:string;lang:Lang;options:readonly Choice[];value:string;onChange:(v:string)=>void}){
 return <Field id={id} label={label}><select id={id} className={cx.in} value={value} onChange={e=>onChange(e.target.value)}><option value="">{TEXT[lang].choose}</option>
  {options.map(o=><option key={o.code} value={o.code}>{o[lang]}</option>)}</select></Field>;
}
/** The four drawn steps; one pill for a referral not sent yet or ended; and the other hospital's question or answer when one waits. */
function Where({r,lang}:{r:Ref;lang:Lang}){
 const t=TEXT[lang],step=stepOf(r);
 if(PREPARED.includes(r.status))return <Pill tone="warning">{t.prepared}</Pill>;
 if([...DECLINED,...CLOSED].includes(r.status))return <Pill tone={r.status==="REJECTED"?"urgent":"neutral"}>{stateLabel(r.status,lang)}</Pill>;
 return <><ol className={k.steps} aria-label={t.where}>{t.steps.map((s,i)=><li key={s} data-done={i<step||undefined}>{s}</li>)}</ol>
  {r.status==="SENT"&&!r.answer&&r.askedAt&&<Pill tone="warning">{t.asked}</Pill>}
  {r.status==="SENT"&&!r.received&&r.answer&&<Pill tone={r.answer==="ACCEPTED"?"good":"urgent"}>{t.kinds[r.answer]??r.answer}</Pill>}</>;
}
function Urgency({r,lang}:{r:Ref;lang:Lang}){const l=levelOf(r);return <Pill tone={l==="routine"?"info":"urgent"}>{TEXT[lang][l]}</Pill>;}

/** Every referral the person may see: the service's pages are followed to the end. PAGE_LIMIT only stops an endless answer, and the page says so. */
const PAGE_LIMIT=20;
/** Reads the referrals page by page up to a limit. `cut` says that more exist; one failed page fails the whole read, so a part is never shown as the
 * whole. */
function useAllReferrals(again:number,onScope:(s:string)=>void,silent:{current:boolean}):{phase:ReadPhase;data:Ref[]|null;cut:boolean}{
 const [state,setState]=useState<{phase:ReadPhase;data:Ref[]|null;cut:boolean}>({phase:"reading",data:null,cut:false});
 useEffect(()=>{let live=true;
  // A read by the timer changes nothing on the screen until its answer is there, and nothing at all when it fails.
  const quiet=silent.current;silent.current=false;
  const fail=(phase:ReadPhase)=>setState(p=>quiet&&p.data&&phase!=="login"&&phase!=="denied"?p:{phase,data:null,cut:false});
  if(!quiet)setState(p=>({...p,phase:"reading"}));
  void (async()=>{
   const rows:Ref[]=[];let after="";
   for(let i=0;i<PAGE_LIMIT;i++){
    const r=await readTwice(()=>referralApi<{items?:unknown;nextCursor?:unknown}>("GET","page",{query:after?{limit:100,after}:{limit:100}}),{stopped:()=>!live});
    if(!live)return;
    if(!r.ok){fail(r.status===401?"login":r.status===403||r.status===404?"denied":r.status===503?"off":"failed");return;}
    if(r.commandScope)onScope(r.commandScope);
    const part=parseRefs(r.data);
    if(!part){fail("failed");return;}
    rows.push(...part);after=str(r.data.nextCursor)??"";
    if(!after)break;
   }
   setState({phase:"ready",data:rows,cut:after!==""});
  })();
  return()=>{live=false;};},[again,onScope,silent]);
 return state;
}
/** Setting "Print letter on each row" (referral_letter_on_each_row, V563): off unless the hospital switched it on. */
function parseLetterSetting(body:unknown):{on:boolean}|null{
 const list=body&&typeof body==="object"?(body as {settings?:unknown}).settings:null;
 return Array.isArray(list)?{on:(list as {key?:unknown;value?:unknown}[]).some(x=>x?.key==="referral_letter_on_each_row"&&x.value===true)}:null;
}
/** Whether this hospital wants a second person to authorise a referral, and the patient's consent proof for it (both off by default); the service decides again on every step. */
/** "Answer wanted in": the three choices of the hospital in days, shortest first and each once (settings referral_reply_days_1 to _3). */
const REPLY_DAYS=[1,3,7];
function parseReferralRules(body:unknown):{second:boolean;consent:boolean;proofs:boolean;steps:boolean;reply:number[]}|null{
 const list=body&&typeof body==="object"?(body as {settings?:unknown}).settings:null;
 if(!Array.isArray(list))return null;
 const on=(key:string)=>(list as {key?:unknown;value?:unknown}[]).some(x=>x?.key===key&&x.value===true);
 const days=REPLY_DAYS.map((usual,i)=>{const v=(list as {key?:unknown;value?:unknown}[]).find(x=>x?.key==="referral_reply_days_"+(i+1))?.value;return typeof v==="number"&&Number.isInteger(v)&&v>=1&&v<=90?v:usual;});
 return {reply:[...new Set(days)].sort((a,b)=>a-b),second:on("referral_second_person"),consent:on("referral_consent_required"),
  // An older service does not say it: then the list is asked for, as before.
  proofs:(body as {mayReadProofs?:unknown}).mayReadProofs!==false,
  // Setting m16.doctor.mayEscalateAnswerClose, as it stands for this reader: a coordinator always may.
  steps:(body as {mayEscalateAnswerClose?:unknown}).mayEscalateAnswerClose!==false};
}
/** What the hospital's referral settings say to the open referral: may the reader make urgent, answer and close; is a second person asked for. */
function useReferralRules(){const r=useJsonRead("/api/referrals/proxy/register-settings",parseReferralRules).data;return {may:r?.steps!==false,second:r?.second===true};}
type Words=(typeof TEXT)[Lang];
/** The telephone number in a sentence: " (+237 …)", or nothing. */
const inWords=(phone:string|undefined)=>phone?" ("+phone+")":"";
/** What is said after sending. Only a hospital that is known to use Medicuria sees the referral by itself. */
const sentWords=(t:Words,place:Hospital|undefined)=>place?.onMedicuria?t.sentOk:fill(t.sentOutside,{hospital:place?hospitalName(place):t.thisHospital,phone:inWords(place?.phone)});
/** The referral as a letter; `clinical` is its part from the patient's record. */
function letterOf(r:Ref,name:string|null,lang:Lang,clinical:PreviewContent["sections"]=[]):PreviewContent{
 const t=TEXT[lang];
 // The hospital that receives the patient reads the patient and the reason first, then the clinical part. One written answer is text under its heading.
 const part=(s:NonNullable<PreviewContent["sections"]>[number]):Section=>s.rows.length===1?{type:"text",title:s.rows[0][0]===s.heading?s.heading:s.heading+" · "+s.rows[0][0],text:s.rows[0][1]||"—"}:{type:"facts",columns:1,title:s.heading,rows:s.rows};
 return {title:t.letter,doc:{kind:"document",title:t.letter,date:r.at?showTime(r.at,{part:"date"}):null,signs:"standard",record:{kind:"REFERRAL_LETTER",ref:r.id},
  subject:[[t.patient,name],...(r.patientId?[[lang==="fr"?"N° de dossier":"Hospital number",recordNumber(r.patientId)] as [string,string]]:[]),[r.received?t.from:t.to,r.to||null],[t.urgency,t[levelOf(r)]],[t.where,t.steps[stepOf(r)-1]??stateLabel(r.status,lang)]],
  sections:[{type:"text",title:t.reason,text:r.reason?reasonText(r,lang):"—"},...clinical.map(part)]}};
}
/** One command at a time, through the same intent ledger as the referral workbench: a retry after a lost reply reuses its key. True when recorded. */
function useReferralCommand(scope:()=>string,t:Words,lang:Lang){
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const sending=useRef(false);
 const run=useCallback(async(route:string,body:object,answer?:(data:unknown)=>void):Promise<boolean>=>{
  if(sending.current)return false;
  sending.current=true;setBusy(true);setError("");
  try{
   const ledger=browserReferralIntents(scope()),intent=await ledger.begin(route,body);
   const r=await referralApi<unknown>("POST",route,{body,command:{key:intent.key,scope:scope()}});
   // A definite refusal settles the attempt; an answer that never arrived keeps its key for the retry.
   if(r.ok||(r.status>=400&&r.status<500))await ledger.finish(intent.key);
   if(!r.ok)setError(r.error==="document_not_signed"?t.notSigned:r.status===0||r.status>=500?t.uncertain:refusedMessage(t.refused,r.error,lang));
   if(r.ok)answer?.(r.data);
   return r.ok;
  }catch(e){setError(e instanceof Error&&e.message==="referral_pending_changed"?t.pending:t.refused+serverMessage("request_failed",lang));return false;}
  finally{sending.current=false;setBusy(false);}
 },[scope,t,lang]);
 /** Authorises (when still a draft) and sends one of the reader's own referrals. The service refuses it when the hospital asks for a second person. */
 const sendOwn=useCallback(async(id:string,status:string,version:number,/** Told as soon as the authorisation is recorded, so that a later press sends only what is missing. */onAuthorised?:(version:number)=>void):Promise<boolean>=>{
  let v=version;
  if(status==="DRAFT"){if(!(await run("action/"+id+"/authorize",{expectedVersion:v,proofId:null})))return false;v+=1;onAuthorised?.(v);}
  return run("action/"+id+"/send",{expectedVersion:v,proofId:null});
 },[run]);
 return {busy,error,setError,run,sendOwn};
}

export function ReferralsPage({lang:asked}:{lang?:Lang}){
 const lang=usePageLang(asked),t=TEXT[lang],open=useOpenable();
 const [tick,setTick]=useState(0),[answering,setAnswering]=useState<Ref|null>(null),[opened,setOpened]=useState<Ref|null>(null),[referring,setReferring]=useState(false),[notice,setNotice]=useState("");
 const scopeRef=useRef(""),keepScope=useCallback((s:string)=>{scopeRef.current=s;},[]),scope=useCallback(()=>scopeRef.current,[]);
 const silent=useRef(false),read=useAllReferrals(tick,keepScope,silent);
 // Answers of other hospitals appear by themselves, not while a referral or a form is open.
 useAutoRefresh(()=>{silent.current=true;setTick(n=>n+1);},!answering&&!opened&&!referring&&read.phase!=="reading");
 const rowLetter=useJsonRead("/api/referrals/proxy/register-settings",parseLetterSetting).data?.on===true;
 // Referrals other facilities sent to this one (referrals-core V100): the "To answer" list and the received share of the chart.
 const inbound=useJsonRead<Ref[]>("/api/referrals/proxy/received?limit=100",parseRefs,tick);
 // Every hospital is shown by its name; one the list does not know keeps what the referral recorded.
 const hospitals=useHospitals(tick).data,named=useCallback((rows:Ref[])=>rows.map(r=>({...r,to:hospitalNameOf(hospitals,r.to)})),[hospitals]);
 const received=useMemo(()=>named(inbound.data??[]),[inbound.data,named]);
 // 17-H9: the drawn referral forms this hospital prepared are part of the doctor's own lists, beside the working records.
 // steady: a refresh by itself keeps the list as it is and does not say "Reading…" again.
 const forms=steady(useJsonRead<Ref[]>("/api/referrals/proxy/registers/rprep?limit=100",parseForms,tick));
 const all=useMemo(()=>named([...(forms.data??[]),...(read.data??[])]),[forms.data,read.data,named]);
 const who=usePatientIdentities([...all,...received].map(r=>r.patientId).filter((x):x is string=>!!x));
 const [tab,setTab]=useState<Tab>("sent"),[query,setQuery]=useState(""),[letter,setLetter]=useState<PreviewContent|null>(null);
 const ready=read.phase==="ready";
 const of=(s:readonly string[])=>all.filter(r=>s.includes(r.status));
 const lists:Record<Tab,Ref[]|null>={sent:of([...PREPARED,...SENT]),answer:inbound.phase==="ready"?received.filter(r=>["SENT","ACCEPTED","TRANSFERRED"].includes(r.status)&&r.answer!=="DECLINED"):null,declined:of(DECLINED),closed:of(CLOSED)};
 const list=lists[tab];
 const q=query.trim().toLocaleLowerCase();
 const shown=(list??[]).filter(r=>!q||[who[r.patientId??""]?.name??"",r.to,reasonText(r,lang)].some(x=>x.toLocaleLowerCase().includes(q)));
 const canPrepare=!!open("M16-S02");
 const done=(m:string)=>{setAnswering(null);setOpened(null);setReferring(false);setNotice(m);setTick(n=>n+1);};
 const nameOf=(r:Ref)=>r.patientId?patientLabel(who[r.patientId],lang):"—";
 // The letter opens once its clinical part was read, so it is never printed without it. Only the letter asked for last is shown.
 const letterTurn=useRef(0);
 /** said: a sentence that stays on the page beside the letter; name: the patient's name when the list does not hold it yet. */
 const openLetter=(r:Ref,said="",name?:string|null)=>{
  const turn=++letterTurn.current;setNotice((said+" "+t.readingLetter).trim());
  void letterSections({id:r.id,patientId:r.patientId,form:r.form},lang).then(clinical=>{if(turn===letterTurn.current){setNotice(said);setLetter(letterOf(r,name??(r.patientId?who[r.patientId]?.name??null:null),lang,clinical));}});
 };
 /** After sending the letter opens: for an outside hospital the paper is the referral. */
 const sentNow=(m:string,r:Ref,name?:string|null)=>{done(m);openLetter(r,m,name);};
 const sentAll=of([...PREPARED,...SENT,...DECLINED,...CLOSED]);
 const levels:Record<Level,number>={routine:0,urgent:0,emergency:0};
 for(const r of [...sentAll,...received])levels[levelOf(r)]++;
 return <Dw2Page data-drawn-referrals="">
  <DrawnHead icon={ArrowRightLeft} title={t.title} line={t.line} id="rf2-title" actions={<><button type="button" className={"button-primary "+drawn.headAction} onClick={()=>{setNotice("");setReferring(true);}}><Send aria-hidden="true"/>{t.refer}</button>
   <PrintRowsButton lang={lang} className={"button-secondary "+drawn.headMinor} disabled={!(tab==="answer"||ready)||!shown.length} make={()=>({title:t.title,filters:[{sent:t.sent,answer:t.answer,declined:t.declined,closed:t.closed}[tab],searchedFor(query,lang)],
    warnings:[tab!=="answer"&&forms.phase!=="ready"&&(lang==="fr"?"Non lu : ":"Not read: ")+t.forms,tab!=="answer"&&(forms.data?.length??0)>=100&&fill(t.formsMore,{n:forms.data!.length}),tab==="answer"&&received.length>=100&&fill(t.more,{n:received.length}),tab!=="answer"&&read.cut&&fill(t.cut,{n:all.length})],
    cols:[t.patient,tab==="answer"?t.from:t.to,t.reason,t.date,t.urgency,t.where],rows:shown.map(r=>{const level=levelOf(r);return [{text:nameOf(r),strong:true},r.to||null,r.reason?reasonText(r,lang):null,r.at?showTime(r.at,{part:"date"}):null,
     level==="routine"?t[level]:{text:t[level],tone:level==="emergency"?"critical" as const:"urgent" as const},t.steps[stepOf(r)-1]??stateLabel(r.status,lang)];})})}/>
   <PageMore screens={["M16-S02","M16-S03","M16-S04","M16-S05"]} lang={lang}/></>}/>
  <DrawnTabs idPrefix="rf2" label={t.tabs} active={tab} onChange={v=>{setTab(v);setQuery("");}} tabs={[
   {key:"sent",label:t.sent,icon:Send,count:ready?lists.sent!.length:undefined},{key:"answer",label:t.answer,icon:Inbox,count:inbound.phase==="ready"?lists.answer!.length:undefined},
   {key:"declined",label:t.declined,icon:XCircle,count:ready?lists.declined!.length:undefined},{key:"closed",label:t.closed,icon:Archive,count:ready?lists.closed!.length:undefined}]}/>
  <div id={"rf2-panel-"+tab} role="tabpanel" aria-labelledby={"rf2-tab-"+tab}>
   <DrawnCard icon={tab==="answer"?Inbox:Send} title={{sent:t.sent,answer:t.answer,declined:t.declined,closed:t.closed}[tab]} titleId="rf2-list-h">
    {list===null?<ReadLines reads={[[t.src,inbound.phase]]} lang={lang}/>:<>
     <ReadLines reads={tab==="answer"?[[t.src,inbound.phase]]:[[t.src,read.phase],[t.forms,forms.phase]]} lang={lang}/>
     {(tab==="answer"||ready)&&(list.length===0?<p className={drawnMore.none}>{t.none}</p>:<>
      <DrawnTools query={query} onQuery={setQuery} searchLabel={t.search} showing={fill(t.showing,{a:shown.length?1:0,b:shown.length,n:list.length})}/>
      <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
       <caption className="visually-hidden">{t.title}</caption>
       <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={Building2}/>{tab==="answer"?t.from:t.to}</th><th scope="col"><ThIcon icon={MessageSquare}/>{t.reason}</th>
        <th scope="col"><ThIcon icon={CalendarDays}/>{t.date}</th><th scope="col"><ThIcon icon={CircleAlert}/>{t.urgency}</th><th scope="col"><ThIcon icon={ListChecks}/>{t.where}</th>
        <th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
       <tbody>{shown.map(r=>{const waiting=!!r.received&&r.status==="SENT"&&!r.answer,reply=r.status==="ATTENDED"||(!r.received&&r.status==="SENT"&&!!r.answer);return <tr key={r.id}>
        <td data-primary="" data-label={t.patient}>{r.patientId?<WhoCell who={who[r.patientId]} lang={lang}/>:"—"}</td>
        <td data-label={t.to}>{r.to||"—"}</td>
        <td data-label={t.reason}>{r.reason?reasonText(r,lang):"—"}</td>
        <td data-label={t.date}>{r.at?showTime(r.at,{part:"date"}):"—"}</td>
        <td data-label={t.urgency}><Urgency r={r} lang={lang}/></td>
        <td data-label={t.where}><Where r={r} lang={lang}/></td>
        <td data-action="">{r.form?<a className={"button-secondary "+drawn.rowAction} href={FORM_HREF+"?record="+encodeURIComponent(r.id)/* this referral, not the list where it would be searched again */}><ArrowRight aria-hidden="true"/>{t.open}</a>:<button type="button" className={(waiting?"button-primary ":"button-secondary ")+drawn.rowAction} onClick={()=>{setNotice("");if(r.received)setAnswering(r);else setOpened(r);}}>
         {waiting||reply?<MailOpen aria-hidden="true"/>:<ArrowRight aria-hidden="true"/>}{waiting?t.answerBtn:reply?t.readReply:t.open}</button>}
         {rowLetter&&<button type="button" className="button-secondary" onClick={()=>openLetter(r)}><Printer aria-hidden="true"/>{t.print}</button>}</td>
       </tr>;})}</tbody>
      </table></div>
      {tab!=="answer"&&(forms.data?.length??0)>=100&&<p className={drawnMore.none}>{fill(t.formsMore,{n:forms.data!.length})}</p>}
      {tab==="answer"&&received.length>=100&&<p className={drawnMore.none}>{fill(t.more,{n:received.length})}</p>}
      {tab!=="answer"&&read.cut&&<p className={drawnMore.none}>{fill(t.cut,{n:all.length})}</p>}
     </>)}
    </>}
   </DrawnCard>
  </div>
  {notice&&<p role="status">{notice}</p>}
  <DualPreview content={letter} lang={lang} onClose={()=>setLetter(null)}/>
  {referring&&<ReferPanel hospitals={[...new Set([...(read.data??[]),...(inbound.data??[])].map(r=>r.to.toLowerCase()).filter(x=>UUID.test(x)))]} lang={lang} scope={scope} fullScreen={canPrepare} onClose={()=>setReferring(false)} onDone={done} onSent={sentNow}/>}
  {answering&&<AnswerPanel r={answering} name={nameOf(answering)} lang={lang} scope={scope} onClose={()=>setAnswering(null)} onDone={done} onPrint={()=>{openLetter(answering);setAnswering(null);}}/>}
  {opened&&<SentPanel r={opened} name={nameOf(opened)} lang={lang} scope={scope} fullScreen={canPrepare} onClose={()=>setOpened(null)} onDone={done} onSent={sentNow} onPrint={()=>{openLetter(opened);setOpened(null);}}/>}
  {ready&&<DrawnCharts label={t.charts}>
   <DrawnChart icon={PieChart} title={t.sentReceived} data-chart="sent-received">
    <CountRing label={t.sentReceived+" ("+(sentAll.length+received.length)+" "+t.referrals+")"} rows={[{key:"sent",label:t.sent,value:sentAll.length,tone:"navy"},
     ...(inbound.phase==="ready"?[{key:"received",label:t.receivedW,value:received.length,tone:"blue" as const}]:[])]}/>
   </DrawnChart>
   <DrawnChart icon={BarChart3} title={t.byUrgency} data-chart="urgency"><CountRows label={t.byUrgency} rows={[{key:"emergency",label:t.emergency,value:levels.emergency,tone:"red"},{key:"urgent",label:t.urgent,value:levels.urgent,tone:"red"},{key:"routine",label:t.routine,value:levels.routine,tone:"blue"}]}/></DrawnChart>
  </DrawnCharts>}
 </Dw2Page>;
}
type PanelProps={r:Ref;name:string;lang:Lang;scope:()=>string;onClose:()=>void;onDone:(m:string)=>void;onPrint:()=>void};
type Notice={id:string;kind:string;message:string|null;level:string|null;appointment_at:string|null;recorded_at:string;capacity_code:string|null;reason_code:string|null};
function parseNotices(body:unknown):Notice[]|null{
 return Array.isArray(body)?body.filter((x):x is Notice=>!!x&&typeof x==="object"&&typeof (x as Notice).id==="string"&&typeof (x as Notice).kind==="string"):null;
}
const choiceWord=(code:string|null,lang:Lang)=>code?[...CAPACITY,...REFUSAL,...OUTSIDE].find(c=>c.code===code)?.[lang]??null:null;
/** What the two hospitals told each other, newest first. A failed read is said, never shown as "no message". */
function Notices({id,lang}:{id:string;lang:Lang}){
 const t=TEXT[lang],read=useJsonRead<Notice[]>("/api/referrals/proxy/notices/"+id,parseNotices),rows=read.data??[];
 return <><h3 className={cx.chartTitle}>{t.notes}</h3><ReadLines reads={[[t.notes,read.phase]]} lang={lang}/>
  {read.phase==="ready"&&(rows.length===0?<p className={cx.note}>{t.noNotes}</p>:<ol className={cx.lines}>{rows.map(n=>{const word=choiceWord(n.capacity_code??n.reason_code,lang);return <li key={n.id}>
   <b>{showTime(n.recorded_at)} · {t.kinds[n.kind]??n.kind}{n.level==="EMERGENCY"?" ("+t.emergency+")":""}</b>
   {n.appointment_at&&<div>{t.appointment}: {showTime(n.appointment_at)}</div>}{word&&<div>{word}</div>}{n.message&&<p>{n.message}</p>}</li>;})}</ol>)}</>;
}
/** The right side of a panel: the referral in words, and its messages. */
function ReferralFacts({r,name,lang}:{r:Ref;name:string;lang:Lang}){
 const t=TEXT[lang];
 return <div><h3 className={cx.chartTitle}>{t.letter}</h3><dl>
  <div><dt>{t.patient}</dt><dd>{name}</dd></div><div><dt>{r.received?t.from:t.to}</dt><dd>{r.to||"—"}</dd></div>
  <div><dt>{t.urgency}</dt><dd><Urgency r={r} lang={lang}/></dd></div><div><dt>{t.reason}</dt><dd>{r.reason?referralReasonLabel(r.reason,lang):"—"}</dd></div>
  <div><dt>{t.date}</dt><dd>{r.at?showTime(r.at):"—"}</dd></div></dl><Notices id={r.id} lang={lang}/></div>;
}
const future=(v:string)=>{const at=Date.parse(v);return Number.isFinite(at)&&at>Date.now();};

/** "Refer a patient", as drawn: the form beside the letter. The consent names the hospital, the signed note is the summary (its fingerprint is
 *  computed by the server). It prepares the referral and sends it at once; where the hospital asks for a second person it stays "Not sent yet" for them. */
function ReferPanel({lang,scope,fullScreen,hospitals,onClose,onDone,onSent,start}:{/** Told instead of onDone when the referral was sent, with what its letter needs. */onSent:(m:string,r:Ref,name:string|null)=>void;/** The patient and visit the form was opened from; absent on the Referrals page. */start?:ReferStart;hospitals:string[];lang:Lang;scope:()=>string;fullScreen:boolean;onClose:()=>void;onDone:(m:string)=>void}){
 const t=TEXT[lang],{busy,error,setError,run,sendOwn}=useReferralCommand(scope,t,lang);
 const rules=useJsonRead("/api/referrals/proxy/register-settings",parseReferralRules).data,second=rules?.second===true,needConsent=rules?.consent===true;
 const [patient,setPatient]=useState(start?.patient??""),[consent,setConsent]=useState(""),[to,setTo]=useState(""),[toName,setToName]=useState(""),[fromProof,setFromProof]=useState(false),[urgency,setUrgency]=useState("ROUTINE"),[reason,setReason]=useState("");
 const [visit,setVisit]=useState(start?.encounter??""),[note,setNote]=useState(""),[replyBy,setReplyBy]=useState("");
 // Opened from the consultation: the visit's signed note is taken by itself. When only the doctor's own draft exists, the one press signs it first,
 // and the button says so. "unread" keeps the ordinary list of notes on the form.
 const signedNotes=useSignedNotes(start),mustSign=!!start?.signNote&&!note&&Array.isArray(signedNotes)&&signedNotes.length===0,[signing,setSigning]=useState(false);
 // Until the notes are read nobody can say which note goes with the referral, so the button waits instead of asking for a field the form does not show.
 const notesReading=!!start&&signedNotes==="reading";
 useEffect(()=>{if(Array.isArray(signedNotes)&&signedNotes.length===1)setNote(signedNotes[0]);},[signedNotes]);
 /** The referral already saved while a later step is missing: pressing again goes on from there and never writes a second one. */
 const kept=useRef<{id:string;status:string;version:number}|null>(null),[saved,setSaved]=useState(false);
 const who=usePatientIdentities(patient?[patient]:[]),places=useHospitals().data,[moreOpen,setMoreOpen]=useState(false);
 const send=async()=>{
  if(notesReading)return;
  const missing=!patient?t.needPatient:needConsent&&!consent?t.needConsent:!UUID.test(to)?t.needHospital:!reason?t.needReason:!visit||(!note&&!mustSign)?t.needSummary:!future(replyBy)&&!saved?t.needReplyBy:"";
  if(missing){setError(missing);return;}
  if(kept.current){await finish();return;}
  let summary=note;
  if(!summary&&start?.signNote){
   setSigning(true);summary=await start.signNote()??"";setSigning(false);
   if(!summary){setError(t.noteUnsigned);return;}
   setNote(summary);
  }
  let made="";
  if(await run("create",{patientRef:patient,recipientFacility:to,reasonCode:reason,consentProofId:consent||null,summary:{encounterId:visit,noteId:summary},urgency,
   responseDeadline:new Date(replyBy).toISOString(),documents:[]},d=>{const id=(d as {id?:unknown}|null)?.id;if(typeof id==="string"&&UUID.test(id))made=id;})){
   if(!made){onDone(t.preparedOk);return;}
   if(second){onDone(t.waitsOk);return;}
   kept.current={id:made,status:"DRAFT",version:1};setSaved(true);await finish();
  }
 };
 /** Authorises and sends the saved referral. When a step fails the form stays open, says why, and the same button goes on from that step. */
 const finish=async()=>{
  const k=kept.current;if(!k)return;
  if(await sendOwn(k.id,k.status,k.version,version=>{kept.current={...k,status:"AUTHORIZED",version};}))
   onSent(sentWords(t,places?.find(p=>p.id===to.toLowerCase())),{id:k.id,patientId:patient.toLowerCase(),to:toName||hospitalNameOf(places,to),reason,status:"SENT",urgency,at:new Date().toISOString(),version:3,
    receivedAt:null,askedAt:null,answer:null,raised:null},who[patient]?.name??null);
 };
 const close=()=>saved?onDone(t.preparedOk):onClose();
 const levels=[["ROUTINE",t.routine],["URGENT",t.urgent],["EMERGENCY",t.emergency]] as const;
 return <Drawer title={start?t.refer+" · "+start.name:t.refer} onClose={()=>{if(!busy&&!signing)close();}} lang={lang} width={900}><div className={cx.grid2}>
  <div>
   <fieldset className={k.plain} disabled={saved}>
   {!start&&<PatientPicker id="rp-patient" lang={lang} label={t.patient} value={patient} onChange={v=>{setPatient(v);setConsent("");setTo("");setToName("");setFromProof(false);setVisit("");setNote("");
    // Another patient: nothing written about the previous one stays.
    setUrgency("ROUTINE");setReason("");setReplyBy("");setError("");}}/>}
   {needConsent&&<p className={cx.note}>{t.sendToHint}</p>}
   {/* An optional consent does not stand in the way of the form: it is added with its own button. */}
   {(needConsent||moreOpen)&&<EvidenceProofPicker label={needConsent?t.consent:t.consent.replace(" *","")} lang={lang} kind="PATIENT_CONSENT" referralId={null} required={needConsent} value={consent} patient={patient||undefined} mayRead={rules?.proofs!==false}
    onChange={(id,proof)=>{
     // Wrong-patient check: a consent of another patient is never taken over.
     if(proof&&patient&&proof.patientRef.toLowerCase()!==patient.toLowerCase()){setError(t.otherPatient);return;}
     setConsent(id);if(proof){setTo(proof.recipientFacility);setToName("");setFromProof(true);}else if(fromProof){setTo("");setToName("");setFromProof(false);}if(proof&&!patient)setPatient(proof.patientRef.toLowerCase());setError("");}}/>}
   {/* A consent chosen from the list names the hospital. Otherwise, also with a reference entered by hand, the doctor names it; the service refuses a
       consent given for another hospital. */}
   {!fromProof&&(!needConsent||!!consent||rules?.proofs===false)&&<HospitalField id="rp-to" label={t.hospital+" *"} lang={lang} value={to} known={hospitals} onChange={(id,name)=>{setTo(id);setToName(name);setError("");}}/>}
   <div role="group" aria-label={t.howUrgent}><b>{t.howUrgent}</b><div className={cx.f}>{levels.map(([c,w])=>
    <button key={c} type="button" className={cx.sm+(urgency===c?" "+cx.p:"")} aria-pressed={urgency===c} onClick={()=>setUrgency(c)}>{w}</button>)}</div></div>
   <div className={cx.gap10}/>
   <Choose id="rp-reason" label={t.reason+" *"} lang={lang} options={REFERRAL_REASONS} value={reason} onChange={setReason}/>
   <Field id="rp-reply" label={t.replyBy+" *"}><FacilityDateTimeInput id="rp-reply" lang={lang} mode="iso" value={replyBy} onChange={setReplyBy}/></Field>
   {start&&<div role="group" aria-label={t.replyBy} className={cx.acts}>{(rules?.reply??REPLY_DAYS).map(days=>
    <button key={days} type="button" className={cx.sm} onClick={()=>setReplyBy(new Date(Date.now()+days*86400000).toISOString())}>{days===1?t.in1:t.inDays.replace("{n}",String(days))}</button>)}</div>}
   {!start&&<EncounterPicker id="rp-visit" lang={lang} label={t.visit} patient={patient} value={visit} onChange={v=>{setVisit(v);setNote("");}}/>}
   {mustSign?<p className={cx.note}>{t.signsNote}</p>:<><NotePicker id="rp-note" lang={lang} label={t.summary} patient={patient} encounter={visit} value={note} onChange={setNote}/>
   <p className={cx.note}>{t.summaryHint}</p></>}
   {!needConsent&&!moreOpen&&<Btn icon={FolderOpen} onClick={()=>setMoreOpen(true)}>{t.addConsent}</Btn>}
   </fieldset>
   {error&&<p role="alert">{error}</p>}
   {error===t.notSigned&&<NoteToSign patient={patient} encounter={visit} note={note} words={t.openNote} onNavigate={close}/>}
   {saved&&!busy&&<p className={cx.note} role="status">{t.savedNotSent}</p>}
   <Btn primary wide tall icon={Send} busy={busy||signing||notesReading} onClick={()=>void send()}>{notesReading?t.notesReading:mustSign?t.signNoteSend:t.signSend}</Btn>{second&&<p className={cx.note}>{t.second}</p>}
   {fullScreen&&(patient?<PatientTaskLink screen="M16-S02" patient={patient} className={start?cx.sm:"button-secondary"} encounter={start?.encounter}><ArrowRight aria-hidden="true"/>{t.fullScreen}</PatientTaskLink>
    :<Btn wide icon={ArrowRight} href={screenPath("M16-S02")}>{t.fullScreen}</Btn>)}
  </div>
  <div><h3 className={cx.chartTitle}>{t.letter}</h3><dl>
   <div><dt>{t.patient}</dt><dd>{patient?patientLabel(who[patient],lang):"—"}</dd></div><div><dt>{t.sendTo}</dt><dd>{toName||hospitalNameOf(places,to)||"—"}</dd></div>
   <div><dt>{t.urgency}</dt><dd>{levels.find(([c])=>c===urgency)?.[1]}</dd></div><div><dt>{t.reason}</dt><dd>{reason?referralReasonLabel(reason,lang):"—"}</dd></div>
   <div><dt>{t.replyBy}</dt><dd>{future(replyBy)?showTime(new Date(replyBy).toISOString()):"—"}</dd></div></dl><Pill tone="warning">{t.prepared}</Pill></div>
 </div></Drawer>;
}

/** The way to the note that stopped a referral: it opens on the signing page, where its author signs it. */
function NoteToSign({patient,encounter,note,words,onNavigate}:{patient:string;encounter:string;note:string;words:string;onNavigate?:()=>void}){
 return <PatientTaskLink screen="M05-S04" patient={patient} encounter={encounter} note={note} className="button-secondary" onNavigate={onNavigate}><FolderOpen aria-hidden="true"/>{words}</PatientTaskLink>;
}
/** A patient's visit the referral form was opened from. */
export type ReferStart={patient:string;encounter:string;name:string;/** Signs the doctor's own note of this visit and answers its id, null when it was not signed. Absent when there is no such note. */signNote?:()=>Promise<string|null>};
/** The signed notes of the visit that may be sent; a confidential note is never taken by itself. */
function useSignedNotes(start:ReferStart|undefined):string[]|"reading"|"unread"{
 const [found,setFound]=useState<string[]|"reading"|"unread">("reading"),patient=start?.patient.toLowerCase()??"",encounter=start?.encounter.toLowerCase()??"";
 useEffect(()=>{
  if(!patient||!encounter){setFound("unread");return;}
  let live=true;setFound("reading");
  // Every page of the visit's notes, so the note signed last is among them; one page that fails is "not read".
  // The button waits for this answer: after ten seconds in all without one the ordinary list of notes is offered.
  const limit=AbortSignal.timeout(10_000);
  void everyPage<{id:string;status:string;confidential:boolean}>("/api/clinical/longitudinal/"+patient+"/"+encounter+"/note-index",async address=>{
   const r=await fetch(address,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:limit});return r.status===200?await r.json():null;}).catch(()=>null)
   .then(rows=>{if(live)setFound(Array.isArray(rows)?rows.filter(n=>(n.status==="SIGNED"||n.status==="AMENDED")&&!n.confidential).map(n=>n.id):"unread");});
  return()=>{live=false;};
 },[patient,encounter]);
 return found;
}
/** "Refer" in the consultation: the same form over the patient's page, for this patient and this visit. It closes with one line saying what happened. */
export function ReferDrawer({start,lang,onClose}:{start:ReferStart;lang:Lang;onClose:()=>void}){
 const t=TEXT[lang],[ready,setReady]=useState<"reading"|"ready"|"failed">("reading"),[done,setDone]=useState(""),[turn,setTurn]=useState(0);
 const [paper,setPaper]=useState<PreviewContent|null>(null),[shown,setShown]=useState(false);
 // The letter opens by itself after sending and can be opened again.
 const sent=(m:string,r:Ref,name:string|null)=>{setDone(m);void letterSections({id:r.id,patientId:r.patientId},lang).then(clinical=>{setPaper(letterOf(r,name??start.name,lang,clinical));setShown(true);});};
 const scope=useRef(""),read=useCallback(()=>scope.current,[]);
 // The command scope belongs to the signed-in person; without it a repeated press could not be recognised, so nothing is sent before it is read.
 useEffect(()=>{let live=true;void readTwice(()=>referralApi("GET","page",{query:{limit:1}}),{stopped:()=>!live}).then(r=>{if(!live)return;if(r.ok)scope.current=r.commandScope??"";setReady(r.ok?"ready":"failed");});return()=>{live=false;};},[turn]);
 if(ready==="ready"&&!done)return <ReferPanel lang={lang} scope={read} fullScreen hospitals={[]} start={start} onClose={onClose} onDone={setDone} onSent={sent}/>;
 return <><Drawer title={t.refer+" · "+start.name} onClose={onClose} lang={lang}>
  <p role={ready==="failed"?"alert":"status"}>{done||(ready==="failed"?t.formFailed:t.formReading)}</p>
  {ready==="failed"&&<Acts><Btn icon={RefreshCw} onClick={()=>{setReady("reading");setTurn(n=>n+1);}}>{lang==="fr"?"Réessayer":"Try again"}</Btn><PatientTaskLink screen="M16-S02" patient={start.patient} encounter={start.encounter} className={cx.sm}><ArrowRight aria-hidden="true"/>{t.fullScreen}</PatientTaskLink></Acts>}
  {paper&&<Acts><Btn icon={Printer} onClick={()=>setShown(true)}>{t.print}</Btn></Acts>}
 </Drawer><DualPreview content={shown?paper:null} lang={lang} onClose={()=>setShown(false)}/></>;
}

/** "Open" on one of our own referrals: the drawn actions of its present step, and the receiver's decision recorded on its issued proof. */
function SentPanel({r,name,lang,scope,fullScreen,onClose,onDone,onSent,onPrint}:PanelProps&{fullScreen:boolean;onSent:(m:string,r:Ref)=>void}){
 const t=TEXT[lang],{busy,error,setError,run,sendOwn}=useReferralCommand(scope,t,lang);
 const mayAsk=useMayRead("transportRequests"),transportOn=useModuleOn("M25"),{may,second}=useReferralRules();
 const [detail,setDetail]=useState<ReferralDetail|null>(null),[failed,setFailed]=useState(false);
 const [why,setWhy]=useState(""),[again,setAgain]=useState(""),[visit,setVisit]=useState(""),[note,setNote]=useState("");
 const [proof,setProof]=useState(""),[capacity,setCapacity]=useState(""),[refusal,setRefusal]=useState("");
 useEffect(()=>{let live=true;void referralApi<ReferralDetail>("GET","detail/"+r.id).then(x=>{if(!live)return;
  if(x.ok&&x.data?.id===r.id)setDetail(x.data);else setFailed(true);});return()=>{live=false;};},[r.id]);
 // The version read with the detail is the one acted on: a referral changed meanwhile is refused by the service.
 const status=detail?.status??r.status,expectedVersion=detail?.version??r.version;
 // V569: a hospital without Medicuria receives nothing and answers nothing here. The service says it; the list gives the telephone number.
 const outside=detail?.recipientOutside===true,place=useHospitals().data?.find(p=>p.id===detail?.recipient_facility?.toLowerCase()),phone=inWords(place?.phone);
 const [happened,setHappened]=useState(""),[replied,setReplied]=useState(""),writtenReply=useRef("");
 /** Writes the reply of the outside hospital and, when asked, closes the referral on it. A reply that was saved before the closing failed is not written twice. */
 const reply=async(andClose:boolean)=>{
  const text=replied.trim();
  if(!happened){setError(t.needReplyHow);return;}
  if(!text){setError(t.needReplyText);return;}
  const said=happened+"|"+text;
  if(writtenReply.current!==said){if(!(await run("notice/"+r.id,{kind:"OUTSIDE_REPLY",message:text,reasonCode:happened})))return;writtenReply.current=said;}
  if(!andClose){onDone(t.replyOk);return;}
  await act("close-outside",{},t.closedOk);
 };
 /** One step of the referral, sent with the version read, so a referral answered meanwhile is not answered twice. */
 const act=async(kind:string,body:object,ok:string)=>{if(await run("action/"+r.id+"/"+kind,{expectedVersion,proofId:null,...body}))onDone(ok);};
 // A draft is cancelled; a referral already authorised, sent or refused is withdrawn. Both end it, each with its reason.
 const stop=()=>{if(!why){setError(t.needReason);return;}void act(status==="DRAFT"?"cancel":"withdraw",{reasonCode:why},t.cancelled);};
 const decide=(kind:"accept"|"reject")=>{
  if(!proof.trim()){setError(t.needProof);return;}
  if(kind==="accept"&&!capacity){setError(t.needCapacity);return;}
  if(kind==="reject"&&!refusal){setError(t.needRefusal);return;}
  void act(kind,kind==="accept"?{proofId:proof.trim(),capacityCode:capacity}:{proofId:proof.trim(),reasonCode:refusal,capacityCode:capacity||null},kind==="accept"?t.acceptedOk:t.rejectedOk);
 };
 return <Drawer title={t.letter+" · "+name} onClose={onClose} lang={lang} width={900}><div className={cx.grid2}>
  <div>
   <Where r={r} lang={lang}/><div className={cx.gap10}/>
   {failed&&<p role="alert">{t.detailFailed}</p>}
   {detail?.response_deadline&&status==="SENT"&&<p className={cx.note}>{t.deadline}: {showTime(detail.response_deadline)}</p>}
   {status==="SENT"&&outside&&<><p className={cx.note} role="note">{fill(t.outsideNote,{phone})}</p><Btn primary wide icon={Printer} onClick={onPrint}>{t.print}</Btn></>}
   {status==="SENT"&&(detail||failed)&&<>
    {!outside&&<Btn primary wide icon={Bell} busy={busy} onClick={()=>void run("notice/"+r.id,{kind:"REMINDER"}).then(ok=>{if(ok)onDone(t.reminded);})}>{t.remind}</Btn>}
    {may&&levelOf(r)==="routine"&&<Btn wide icon={CircleAlert} busy={busy} onClick={()=>void run("escalate/"+r.id,{level:"URGENT",reasonCode:"MADE_URGENT_BY_REFERRER"}).then(ok=>{if(ok)onDone(outside?t.madeUrgentOutside:t.madeUrgent);})}>{t.makeUrgent}</Btn>}
   </>}
   {["DRAFT","AUTHORIZED"].includes(status)&&detail&&<Btn primary wide icon={Send} busy={busy} onClick={()=>void sendOwn(r.id,status,expectedVersion).then(ok=>{if(ok)onSent(outside?sentWords(t,place):t.sentOk,{...r,status:"SENT"});})}>{t.sendNow}</Btn>}
   {status==="DRAFT"&&second&&<p className={cx.note}>{t.second}</p>}
   {!may&&(status==="SENT"||status==="ATTENDED")&&<p className={cx.note} role="note">{t.officeOnly}</p>}
   {status==="SENT"&&outside&&<fieldset className={k.plain} disabled={busy}><h3 className={cx.chartTitle}>{t.reply}</h3>
    <Choose id="rs-happened" label={t.replyHow+" *"} lang={lang} options={OUTSIDE} value={happened} onChange={setHappened}/>
    <Field id="rs-reply" label={t.replyText}><textarea id="rs-reply" className={cx.in} maxLength={1000} value={replied} onChange={e=>setReplied(e.target.value)}/></Field>
    {may&&<Btn wide icon={Check} busy={busy} onClick={()=>void reply(true)}>{t.closeReply}</Btn>}<Btn wide icon={MessageSquare} busy={busy} onClick={()=>void reply(false)}>{t.saveReply}</Btn></fieldset>}
   {["DRAFT","AUTHORIZED","SENT"].includes(status)&&<><div className={cx.gap10}/>
    <Choose id="rs-cancel" label={t.cancelReason} lang={lang} options={CANCELLING} value={why} onChange={setWhy}/>
    <Btn wide icon={XCircle} busy={busy} onClick={stop}>{t.cancel}</Btn></>}
   {status==="ACCEPTED"&&mayAsk&&transportOn&&<Btn wide icon={Ambulance} href="/workforce/transport/transport-requests">{t.transport}</Btn>}
   {status==="ACCEPTED"&&<p className={cx.note}>{t.attendLater}</p>}
   {/* Recorded here: for a doctor the addresses of the handover and attendance screens open Handover and Follow-ups, where it cannot be recorded. */}
   {status==="TRANSFERRED"&&<>
    <EvidenceProofPicker label={t.attendProof} lang={lang} kind="FOLLOWUP_VERIFICATION" referralId={r.id} required version={expectedVersion} value={proof} onChange={p=>setProof(p)}/>
    <Btn primary wide icon={Check} busy={busy} onClick={()=>{if(!proof.trim()){setError(t.needAttendProof);return;}void act("attend",{proofId:proof.trim()},t.attendedOk);}}>{t.attended}</Btn></>}
   {may&&status==="ATTENDED"&&r.patientId&&<>
    <EncounterPicker id="rs-visit" lang={lang} label={t.visit} patient={r.patientId} value={visit} onChange={v=>{setVisit(v);setNote("");}}/>
    <NotePicker id="rs-note" lang={lang} label={t.advice} patient={r.patientId} encounter={visit} value={note} onChange={setNote}/>
    <Btn primary wide icon={Check} busy={busy} onClick={()=>{if(!visit||!note){setError(t.needAdvice);return;}
     void act("close",{returnedAdvice:{patientRef:r.patientId,encounterId:visit,noteId:note}},t.closedOk);}}>{t.closeRead}</Btn></>}
   {status==="REJECTED"&&<>
    <Choose id="rs-again" label={t.againReason} lang={lang} options={CORRECTING} value={again} onChange={setAgain}/>
    <Btn primary wide icon={Send} busy={busy} onClick={()=>{if(!again){setError(t.needReason);return;}void act("reopen",{reasonCode:again},t.againOk);}}>{t.again}</Btn><div className={cx.gap10}/>
    <Choose id="rs-stop" label={t.closeReason} lang={lang} options={CANCELLING} value={why} onChange={setWhy}/>
    <Btn wide icon={XCircle} busy={busy} onClick={stop}>{t.closeRef}</Btn></>}
   {error&&<p role="alert">{error}</p>}
   {error===t.notSigned&&r.patientId&&<NoteToSign patient={r.patientId} encounter={visit} note={note} words={t.openNote}/>}
   {may&&status==="SENT"&&!outside&&<details open={!!r.answer}><summary>{t.record}</summary><p className={cx.note}>{t.recordNote}</p>
    <EvidenceProofPicker label={t.proof} lang={lang} kind="RECEIVING_DECISION" referralId={r.id} required version={expectedVersion} value={proof} onChange={p=>setProof(p)}/>
    <Choose id="rs-capacity" label={t.capacity} lang={lang} options={CAPACITY} value={capacity} onChange={setCapacity}/>
    <Choose id="rs-refusal" label={t.refusal} lang={lang} options={REFUSAL} value={refusal} onChange={setRefusal}/>
    <Acts><Btn red icon={XCircle} busy={busy} onClick={()=>decide("reject")}>{t.decline}</Btn><Btn primary icon={Check} busy={busy} onClick={()=>decide("accept")}>{t.accept}</Btn></Acts></details>}
   <div className={cx.gap10}/>{!(status==="SENT"&&outside)&&<Btn wide icon={Printer} onClick={onPrint}>{t.print}</Btn>}
   {r.patientId&&<PatientTaskLink screen="M01-S03" patient={r.patientId} className="button-secondary"><FolderOpen aria-hidden="true"/>{t.record2}</PatientTaskLink>}
   {fullScreen&&r.patientId&&<PatientTaskLink screen="M16-S02" patient={r.patientId} className="button-secondary"><ArrowRight aria-hidden="true"/>{t.fullScreen}</PatientTaskLink>}
  </div>
  <ReferralFacts r={r} name={name} lang={lang}/>
 </div></Drawer>;
}

/** "Answer" on a referral another hospital sent here: receipt, acceptance with its date, question, or refusal. The answer is recorded for the
 *  referring hospital (V563), which moves the referral itself on the issued receiving proof. */
function AnswerPanel({r,name,lang,scope,onClose,onDone,onPrint}:PanelProps){
 const t=TEXT[lang],{busy,error,setError,run}=useReferralCommand(scope,t,lang),{may}=useReferralRules();
 const [when,setWhen]=useState(""),[capacity,setCapacity]=useState(""),[refusal,setRefusal]=useState(""),[message,setMessage]=useState("");
 const say=async(body:object,ok:string)=>{if(await run("notice/"+r.id,body))onDone(ok);};
 const text=message.trim(),waiting=r.status==="SENT"&&!r.answer;
 return <Drawer title={t.letter+" · "+name} onClose={onClose} lang={lang} width={900}><div className={cx.grid2}>
  <div>
   <Where r={r} lang={lang}/><div className={cx.gap10}/>
   {!waiting&&<p className={cx.note}>{t.answered}</p>}
   {waiting&&!may&&<p className={cx.note} role="note">{t.officeOnly}</p>}
   {waiting&&may&&<>
    {!r.receivedAt&&<Btn wide icon={Inbox} busy={busy} onClick={()=>void say({kind:"RECEIVED"},t.receiptOk)}>{t.confirmReceipt}</Btn>}
    <Field id="ra-when" label={t.apptDate}><FacilityDateTimeInput id="ra-when" lang={lang} mode="iso" value={when} onChange={setWhen}/></Field>
    <Choose id="ra-capacity" label={t.capacity} lang={lang} options={CAPACITY} value={capacity} onChange={setCapacity}/>
    <Btn primary wide icon={Check} busy={busy} onClick={()=>{if(!future(when)){setError(t.needDate);return;}
     void say({kind:"ACCEPTED",appointmentAt:new Date(when).toISOString(),capacityCode:capacity||null,message:text||null},t.answerOk);}}>{t.acceptBook}</Btn>
    <div className={cx.gap10}/>
    <Field id="ra-message" label={t.message}><textarea id="ra-message" className={cx.in} maxLength={1000} value={message} onChange={e=>setMessage(e.target.value)}/></Field>
    <Btn wide icon={CircleHelp} busy={busy} onClick={()=>{if(!text){setError(t.needMessage);return;}void say({kind:"INFORMATION_REQUEST",message:text},t.askOk);}}>{t.ask}</Btn>
    <div className={cx.gap10}/>
    <Choose id="ra-refusal" label={t.refusal} lang={lang} options={REFUSAL} value={refusal} onChange={setRefusal}/>
    <Btn wide icon={XCircle} busy={busy} onClick={()=>{if(!text){setError(t.needMessage);return;}void say({kind:"DECLINED",message:text,reasonCode:refusal||null},t.declineOk);}}>{t.declineBack}</Btn></>}
   {error&&<p role="alert">{error}</p>}
   <div className={cx.gap10}/><Btn wide icon={Printer} onClick={onPrint}>{t.print}</Btn>
   {r.patientId&&<PatientTaskLink screen="M01-S03" patient={r.patientId} className="button-secondary"><FolderOpen aria-hidden="true"/>{t.record2}</PatientTaskLink>}
  </div>
  <ReferralFacts r={r} name={name} lang={lang}/>
 </div></Drawer>;
}
export default ReferralsPage;
