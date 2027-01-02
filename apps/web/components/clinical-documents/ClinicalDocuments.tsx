"use client";
/**
 * Clinical documents of one patient, newest first, from the existing allow-listed reads only (the server decides what the role sees):
 * visit notes, discharges, laboratory reports, referral letters and prescriptions. Imaging reports have no patient-scoped read yet.
 * A document opens in the shared DetailPanel; it prints on its own, and the bound hospital form opens where one exists.
 * The patient travels in memory, never in an address.
 * Before a patient is chosen the doctor sees the documents they wrote over all patients (MyDocuments). Notes carry the document number the
 * hospital's database gave them (DOC-n, V1177); the other kinds keep the number of their own form.
 */
import {identityAge} from "../../lib/consultation/queue-row-words.mjs";
import {inChart} from "../../lib/patients/chart-of.mjs";
import {PaperSheetLine} from "../notes/PaperSheetLine";
import {withPaperLine} from "../../lib/clinical/paper-sheet";
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {CalendarDays,ChartPie,ClipboardList,FileBadge,Files,FileSignature,FileText,FlaskConical,Hash,ListTree,LogOut,Lock,Check,MousePointerClick,PenLine,Pill,Printer,RefreshCw,ScanLine,Send,TriangleAlert,UserSearch,X,type LucideIcon} from "lucide-react";
import Link from "next/link";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {stateLabel} from "../../lib/clinical/server-message";
import {bff,csrfHeader,uuid} from "../../lib/clinical-bff";
import {uuidV4} from "../../lib/uuid";
import {facilityToday,showDate,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {DateInput} from "../ui/DateInput";
import {labPrintPath} from "../../lib/lab/events";
import {imagingPrintPath} from "../../lib/imaging/print";
import {dischargeSummaryPrintPath,referralLetterPrintPath} from "../../lib/print-bound/source-links";
import {combineSources,dischargeDoc,documentDetail,documentRows,failureState,filterByType,labOrders,labReportDoc,mergeVisitReads,prescriptionDocs,referralDocs,
 sectionLabel,typeCounts,visitsToRead,MAX_LAB_ORDERS,MAX_REFERRAL_PAGES,MAX_VISITS,REFERRAL_PAGE,TYPES} from "../../lib/clinical-documents/clinical-documents.mjs";
import {Badge,StateMessage,type StateProps,type Tone} from "../dashboards/kit";
import type {MoreItem} from "../dashboards/doctor/PageMore";
import {DrawnCard,DrawnHead,DrawnTabs,DrawnTools,ThIcon,drawn} from "../dashboards/doctor/DrawnPage";
import {DetailPanel} from "../ui/DetailPanel";
import type {EncounterRow} from "../shared-pickers/pickers";
import {PatientContextBar,takeHandedPatient} from "../encounters/PatientContext";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {SignOwnDraft} from "./SignOwnDraft";
import {colleague,staffName,useStaffNames} from "../notes/use-staff-names";
import {useActorNames} from "../audit/use-actor-names";
import {MyDocuments} from "./MyDocuments";
import {documentNo,useDocumentNumbers} from "../../lib/clinical-documents/own-documents";
import {noteTitle} from "../../lib/clinical-documents/note-title";
import styles from "./clinical-documents.module.css";
import more from "../dashboards/doctor/drawn-more.module.css";
import {Dw2Page} from "../dashboards/doctor/Dw2Page";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {Ring} from "../dashboards/nurse/NurseCharts";
import nursingTemplates from "../../app/ui/printables/catalog-nur.json";
import {printDocument} from "../print/PrintPreview";
import {sectionsOf} from "../print/print-page";
import {recordNumber} from "../../lib/registry/patient-search";
import {afterStep,draftFor,type Draft} from "./draft-steps";
import {NurseDocumentCreate,type NurseDocumentKind} from "./NurseDocumentCreate";
import {NurseCarePlanRoute} from "../nursing/NurseCarePlanForm";
import {tooLong} from "../../lib/clinical/kept-text.mjs";

type Lang="en"|"fr";
type DocType="note"|"lab"|"imaging"|"referral"|"discharge"|"prescription";
type Filter="all"|DocType;
type SourceState="loading"|"ready"|"partial"|"limited"|"failed"|"denied"|"login"|"unavailable";
type LabResult={id:string;testCode:string;analyteCode:string;value:string;unit:string;interpretation:string;status:string;referenceLower:unknown;referenceUpper:unknown;observedAt:string|null;verifiedAt:string|null;verifiedBy:string};
/** patientId is set on a document opened from the list over all patients and on a note of a merged record; the others belong to the patient of the page. */
type Doc={key:string;type:DocType;id:string;encounterId:string|null;patientId?:string;title:string;status:string;at:string|null;
 confidential?:boolean;parent?:string|null;visitAt?:string|null;visitStage?:string;data?:Record<string,unknown>};
type Note={id:string;status:string;author:string;title:string;body:string;confidential:boolean;signer:string|null;signedAt:string|null;cosignPending:boolean;sections:Record<string,string>};
type Source={type:DocType;state:SourceState;docs:Doc[]};
type Opened={doc:Doc;phase:"loading"|"ready"|"denied"|"failed";note:Note|null};

const READ_TIMEOUT_MS=20000;
const ICON:Record<DocType,LucideIcon>={note:FileText,lab:FlaskConical,imaging:ScanLine,referral:Send,discharge:LogOut,prescription:Pill};
const TEXT={
 en:{intro:"Certificates, summaries and letters. A signed document cannot be changed, only amended.",onePatient:"One patient’s documents",pickFirst:"Choose the patient of this document first.",
  list:"Documents",types:"Document type",all:"All",note:"Notes",lab:"Lab reports",imaging:"Imaging reports",referral:"Referral letters",discharge:"Discharge summaries",prescription:"Prescriptions",
  one_note:"Clinical note",one_lab:"Laboratory report",one_imaging:"Imaging report",one_referral:"Referral letter",one_discharge:"Discharge summary",one_prescription:"Prescription",
  title:"Document",date:"Date",status:"Status",open:"Open",untitled:"Untitled note",confidential:"Confidential",amendment:"Amendment",
  loading:"Reading the patient's documents.",empty:"No clinical document has been recorded for this patient yet.",emptyType:"No document of this type for this patient.",
  retry:"Try again",close:"Close",print:"Print",printForm:"Print hospital form",signing:"Signature and amendments",editor:"Open in the note editor",previewSign:"Preview and sign",showFr:"Show in French",showFrNc:"Not connected: a document is kept in the language it was written in; no translation service is connected.",sendPt:"Send to patient",sendHow:"How",sendPortal:"Patient portal",sendSms:"SMS link",sendPaper:"Printed copy handed over",sendConfirm:"I confirmed the patient's contact details",send:"Send",sendNc:"Not connected: no service sends a signed document to the patient yet. Print it and hand it over.",
  src_partial:"Some records could not be read; part of the list is missing.",src_limited:"Only the most recent records were searched; older ones may be missing.",
  src_failed:"Could not be read. Try again.",src_denied:"Not available to your role.",src_login:"Your session has ended. Sign in again.",
  src_imaging:"Imaging reports cannot be listed per patient yet. Open them from the imaging screens.",
  older:"Only the {n} most recent visits are searched for notes and discharges.",
  author:"Written by",signer:"Signed by",signedAt:"Signed on",notSigned:"Not signed yet",cosign:"Co-signature",cosignPending:"Waiting for co-signature",
  body:"Note",sections:"Sections",noBody:"No text recorded.",readLoading:"Opening the document.",readDenied:"You cannot open this document.",readFailed:"The document could not be opened. Try again.",
  visit:"Visit",visitOn:"Visit of",notStarted:"Visit not started",
  outcome:"Outcome",reason:"Reason",proposed:"Proposed on",proposedBy:"Proposed by",confirmed:"Confirmed on",confirmedBy:"Confirmed by",
  requested:"Requested on",orderedBy:"Ordered by",priority:"Priority",indication:"Indication",tests:"Tests",results:"Results",
  test:"Test",value:"Result",range:"Reference range",interpretation:"Interpretation",verified:"Verified on",verifiedBy:"Verified by",
  recipient:"Receiving facility",urgency:"Urgency",created:"Created on",updated:"Last change",deadline:"Reply expected by",
  medication:"Medicine",prescriber:"Prescriber",review:"Needs review",stop:"Release stopped",yes:"Yes",
  newActions:"New document",notYet:"Not available yet",newSick:"New sick certificate",newDischarge:"New discharge summary",newReferral:"New referral letter",newReport:"New medical report",newNursingNote:"New nursing note",newCarePlan:"New care plan",newTransferNote:"New transfer note",newDischargeInstructions:"New discharge instructions",notBuilt:"Not available yet",nurseNotYet:"Not available yet: nursing notes, transfer notes and discharge instructions have no service to write them to.",
  search:"Search this list",showing:"Showing {a}–{b} of {n}",
  sickDays:"Days of sick leave *",sickFrom:"From *",sickTo:"To (last day)",eFrom:"Choose the first day of sick leave",sickReason:"Reason (optional)",sickReasonNote:"The employer reads this paper. Leave the reason empty unless the patient wants it printed.",sickOffer:"Off work",docTitle:"Title",docBody:"Text *",saveDraftDoc:"Save draft",signDoc:"Sign",/* The title on the paper, not the words of the button "New …". */sickName:"Sick certificate",reportName:"Medical report",signedDoc:"Signed. Open it in the list below to print it.",savingDoc:"Saving…",savedDraftDoc:"Draft saved. Open it in the note editor to review and sign.",eDays:"Enter the days of sick leave (whole number)",eReasonDoc:"Write the reason",eBodyDoc:"Write the text",docRefused:"Not saved: the note service did not accept it. Check the text and try again.",docLost:"The answer did not arrive. Press Save draft again: nothing is written twice.",docConflict:"The visit changed while writing. Press Save draft again.",docNoVisits:"This patient has no visit to write on yet.",docLoadFailed:"The visits of this patient could not be read. Try again.",docSession:"Your session has ended. Sign in again.",docDenied:"Your role cannot write this document for this patient.",cancelDoc:"Cancel",closeDoc:"Close",visitDoc:"Visit",chooseVisitDoc:"Choose the visit",
  charts:"Document charts",chartState:"Signed and draft",chartKind:"By kind",signed:"Signed",draft:"Draft",other:"Other",chartEmpty:"No document read yet.",
  ofN:"{a} of {b}",nurseIntro:"Certificates, summaries and letters. A signed document cannot be changed, only amended.",number:"Number",patient:"Patient",state:"State",action:"Action",
  oneDraft:"Draft",oneSigned:"Signed",stateTabs:"Document state",stateChips:"Show",noNumber:"This kind of document is numbered on its own form",
  jobPrints:"Documents this job prints",documents:"documents",platformTemplate:"Platform template",toBeBuilt:"To be built",notCounted:"not counted yet",
  male:"Male",female:"Female",years:"{n} years"},
 fr:{intro:"Certificats, résumés et lettres. Un document signé ne se modifie plus, il se rectifie.",onePatient:"Documents d’un patient",pickFirst:"Choisissez d’abord le patient de ce document.",
  list:"Documents",types:"Type de document",all:"Tous",note:"Notes",lab:"Comptes rendus de laboratoire",imaging:"Comptes rendus d'imagerie",referral:"Lettres d'orientation",discharge:"Résumés de sortie",prescription:"Ordonnances",
  one_note:"Note clinique",one_lab:"Compte rendu de laboratoire",one_imaging:"Compte rendu d'imagerie",one_referral:"Lettre d'orientation",one_discharge:"Résumé de sortie",one_prescription:"Ordonnance",
  title:"Document",date:"Date",status:"État",open:"Ouvrir",untitled:"Note sans titre",confidential:"Confidentiel",amendment:"Modification",
  loading:"Lecture des documents du patient.",empty:"Aucun document clinique n'a encore été enregistré pour ce patient.",emptyType:"Aucun document de ce type pour ce patient.",
  retry:"Réessayer",close:"Fermer",print:"Imprimer",printForm:"Imprimer le formulaire de l'hôpital",signing:"Signature et modifications",editor:"Ouvrir dans l'éditeur de notes",previewSign:"Aperçu et signature",showFr:"Afficher en français",showFrNc:"Pas encore relié : un document reste dans la langue où il a été écrit ; aucun service de traduction n'est relié.",sendPt:"Envoyer au patient",sendHow:"Comment",sendPortal:"Portail patient",sendSms:"Lien par SMS",sendPaper:"Copie imprimée remise",sendConfirm:"J'ai vérifié les coordonnées du patient",send:"Envoyer",sendNc:"Pas encore relié : aucun service n'envoie encore un document signé au patient. Imprimez-le et remettez-le.",
  src_partial:"Certains dossiers n'ont pas pu être lus ; une partie de la liste manque.",src_limited:"Seuls les dossiers les plus récents ont été consultés ; les plus anciens peuvent manquer.",
  src_failed:"Lecture impossible. Réessayez.",src_denied:"Non accessible à votre rôle.",src_login:"Votre session est terminée. Reconnectez-vous.",
  src_imaging:"Les comptes rendus d'imagerie ne peuvent pas encore être listés par patient. Ouvrez-les depuis les écrans d'imagerie.",
  older:"Seules les {n} consultations les plus récentes sont consultées pour les notes et les sorties.",
  author:"Rédigé par",signer:"Signé par",signedAt:"Signé le",notSigned:"Pas encore signé",cosign:"Contre-signature",cosignPending:"En attente de contre-signature",
  body:"Note",sections:"Sections",noBody:"Aucun texte enregistré.",readLoading:"Ouverture du document.",readDenied:"Vous ne pouvez pas ouvrir ce document.",readFailed:"Le document n'a pas pu être ouvert. Réessayez.",
  visit:"Consultation",visitOn:"Consultation du",notStarted:"Consultation non commencée",
  outcome:"Issue",reason:"Motif",proposed:"Proposée le",proposedBy:"Proposée par",confirmed:"Confirmée le",confirmedBy:"Confirmée par",
  requested:"Demandé le",orderedBy:"Prescrit par",priority:"Priorité",indication:"Indication",tests:"Examens",results:"Résultats",
  test:"Examen",value:"Résultat",range:"Valeurs de référence",interpretation:"Interprétation",verified:"Validé le",verifiedBy:"Validé par",
  recipient:"Établissement destinataire",urgency:"Urgence",created:"Créée le",updated:"Dernière modification",deadline:"Réponse attendue le",
  medication:"Médicament",prescriber:"Prescripteur",review:"À réévaluer",stop:"Délivrance bloquée",yes:"Oui",
  newActions:"Nouveau document",notYet:"Pas encore disponible",newSick:"Nouveau certificat d'arrêt de travail",newDischarge:"Nouveau résumé de sortie",newReferral:"Nouvelle lettre d'orientation",newReport:"Nouveau rapport médical",newNursingNote:"Nouvelle note infirmière",newCarePlan:"Nouveau plan de soins",newTransferNote:"Nouvelle note de transfert",newDischargeInstructions:"Nouvelles consignes de sortie",notBuilt:"Pas encore disponible",nurseNotYet:"Pas encore disponible : aucun service n'enregistre encore les notes infirmières, les notes de transfert et les consignes de sortie.",
  search:"Chercher dans la liste",showing:"Affichage {a}–{b} sur {n}",
  sickDays:"Jours d’arrêt de travail *",sickFrom:"Du *",sickTo:"Au (dernier jour)",eFrom:"Choisissez le premier jour d’arrêt",sickReason:"Motif (facultatif)",sickReasonNote:"L’employeur lit ce document. Laissez le motif vide, sauf si le patient souhaite qu’il soit imprimé.",sickOffer:"Arrêt de travail",docTitle:"Titre",docBody:"Texte *",saveDraftDoc:"Enregistrer le brouillon",signDoc:"Signer",sickName:"Certificat d’arrêt de travail",reportName:"Rapport médical",signedDoc:"Signé. Ouvrez-le dans la liste ci-dessous pour l’imprimer.",savingDoc:"Enregistrement…",savedDraftDoc:"Brouillon enregistré. Ouvrez-le dans l’éditeur de notes pour relire et signer.",eDays:"Indiquez le nombre de jours d’arrêt (nombre entier)",eReasonDoc:"Écrivez le motif",eBodyDoc:"Écrivez le texte",docRefused:"Non enregistré : le service des notes l’a refusé. Vérifiez le texte et réessayez.",docLost:"La réponse n’est pas arrivée. Appuyez de nouveau sur Enregistrer le brouillon : rien n’est écrit deux fois.",docConflict:"La consultation a changé pendant l’écriture. Appuyez de nouveau sur Enregistrer le brouillon.",docNoVisits:"Ce patient n’a pas encore de consultation où écrire.",docLoadFailed:"Les consultations de ce patient n’ont pas pu être lues. Réessayez.",docSession:"Votre session a pris fin. Reconnectez-vous.",docDenied:"Votre rôle ne permet pas d’écrire ce document pour ce patient.",cancelDoc:"Annuler",closeDoc:"Fermer",visitDoc:"Consultation",chooseVisitDoc:"Choisir la consultation",
  charts:"Graphiques des documents",chartState:"Signés et brouillons",chartKind:"Par nature",signed:"Signés",draft:"Brouillons",other:"Autres",chartEmpty:"Aucun document lu pour l'instant.",
  ofN:"{a} sur {b}",nurseIntro:"Certificats, résumés et lettres. Un document signé ne se modifie pas, il s’amende.",number:"Numéro",patient:"Patient",state:"État",action:"Action",
  oneDraft:"Brouillon",oneSigned:"Signé",stateTabs:"État du document",stateChips:"Afficher",noNumber:"Ce type de document porte le numéro de son propre formulaire",
  jobPrints:"Documents imprimés par ce poste",documents:"documents",platformTemplate:"Modèle de la plateforme",toBeBuilt:"À construire",notCounted:"pas encore compté",
  male:"Masculin",female:"Féminin",years:"{n} ans"}
} as const;
/** Which stored states the "Signed and draft" chart counts as signed or as draft; every other state is counted as other. */
const SIGNED_STATES=new Set(["SIGNED","AMENDED","VERIFIED"]),DRAFT_STATES=new Set(["DRAFT","REVIEW","READY"]);
/** Drawn bar colours of the "By kind" chart, one per document type. */
const KIND_COLOUR:Record<DocType,string>={note:"var(--navy)",lab:"var(--chart-blue)",imaging:"var(--chart-green)",referral:"var(--chart-amber)",discharge:"var(--link-strong)",prescription:"var(--muted)"};
const TAB_ICON:Record<Filter,LucideIcon>={all:FileText,note:FileText,lab:FlaskConical,imaging:ScanLine,referral:Send,discharge:LogOut,prescription:Pill};
const TONE:Record<string,Tone|undefined>={SIGNED:"good",AMENDED:"info",VERIFIED:"good",ENTERED_IN_ERROR:"urgent",READY:"warning",REVIEW:"warning",DISCHARGED:"good",
 AUTHORIZED:"good",HELD:"warning",SENT:"info",ACCEPTED:"good",ATTENDED:"good",CLOSED:undefined};

/** Drawn ring of the "Signed and draft" chart: draft navy, signed blue, the rest grey (r 15.9, so the circumference is 100). */
function StateRing({signed,draft,total}:{signed:number;draft:number;total:number}){
 const pct=(n:number)=>total?100*n/total:0,d=pct(draft),s=pct(signed);
 return <svg className={styles.ring} viewBox="0 0 42 42" aria-hidden="true">
  <circle className={styles.ringTrack} cx="21" cy="21" r="15.9" fill="none" strokeWidth="6"/>
  {d>0&&<circle cx="21" cy="21" r="15.9" fill="none" stroke="var(--navy)" strokeWidth="6" strokeDasharray={d+" "+(100-d)} strokeDashoffset="25"/>}
  {s>0&&<circle cx="21" cy="21" r="15.9" fill="none" stroke="var(--chart-blue)" strokeWidth="6" strokeDasharray={s+" "+(100-s)} strokeDashoffset={String(25-d)}/>}
 </svg>;
}

async function getJson(url:string,signal:AbortSignal):Promise<{status:number;body:unknown}>{
 const limit=new AbortController(),timer=setTimeout(()=>limit.abort(),READ_TIMEOUT_MS),stop=()=>limit.abort();
 signal.addEventListener("abort",stop,{once:true});
 try{
  const r=await fetch(url,{method:"GET",headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:limit.signal});
  let body:unknown=null;try{body=await r.json();}catch{body=null;}
  return {status:r.status,body};
 }catch{return {status:0,body:null};}
 finally{clearTimeout(timer);signal.removeEventListener("abort",stop);}
}
const failedSource=(type:DocType,status:number):Source=>({type,state:failureState(status) as SourceState,docs:[]});

/** Visit notes and discharges: both are read per visit. */
async function readVisits(patient:string,visits:EncounterRow[],signal:AbortSignal):Promise<[Source,Source]>{
 const [notes,outcomes]=await Promise.all([
  Promise.all(visits.map(async visit=>{
   const r=await getJson("/api/clinical/longitudinal/"+visit.patientId+"/"+visit.encounterId+"/note-index?limit=100",signal);
   if(r.status!==200)return {kind:"failed" as const,status:r.status};
   const found=documentRows(r.body,visit.patientId,visit) as Doc[]|null;
   // A note of a record that was merged into this one is opened under the record it was written on.
   return found?{kind:"ok" as const,rows:inChart({patientId:visit.patientId},patient)?found:found.map(d=>({...d,patientId:visit.patientId.toLowerCase()}))}:{kind:"failed" as const,status:502};
  })),
  Promise.all(visits.map(async visit=>{
   const r=await getJson("/api/beds/proxy/outcome/"+visit.encounterId,signal);
   // No outcome recorded for a visit is the ordinary case, not a failure.
   if(r.status===404)return {kind:"ok" as const,rows:[] as Doc[]};
   if(r.status!==200)return {kind:"failed" as const,status:r.status};
   const doc=dischargeDoc(r.body,visit.patientId,visit) as Doc|null;
   return {kind:"ok" as const,rows:doc?[doc]:[]};
  }))
 ]);
 const n=mergeVisitReads(notes) as {rows:Doc[];state:SourceState},o=mergeVisitReads(outcomes) as {rows:Doc[];state:SourceState};
 return [{type:"note",state:n.state,docs:n.rows},{type:"discharge",state:o.state,docs:o.rows}];
}
async function readLab(patient:string,signal:AbortSignal):Promise<Source>{
 const r=await getJson("/api/lab/proxy/patients/"+patient+"/orders",signal);
 if(r.status!==200)return failedSource("lab",r.status);
 const orders=labOrders(r.body,patient) as {orderId:string}[]|null;
 if(!orders)return failedSource("lab",502);
 const reads=await Promise.all(orders.slice(0,MAX_LAB_ORDERS).map(async (order:{orderId:string})=>{
  const rr=await getJson("/api/lab/proxy/orders/"+order.orderId+"/results",signal);
  return rr.status===200?labReportDoc(order,rr.body) as Doc|null|undefined:undefined;
 }));
 const docs=reads.filter((d):d is Doc=>!!d),failed=reads.some(d=>d===undefined);
 return {type:"lab",state:failed?(docs.length||reads.some(d=>d===null)?"partial":"failed"):orders.length>MAX_LAB_ORDERS?"limited":"ready",docs};
}
async function readReferrals(patient:string,signal:AbortSignal):Promise<Source>{
 const docs:Doc[]=[];let after="";
 for(let page=0;page<MAX_REFERRAL_PAGES;page++){
  const r=await getJson("/api/referrals/proxy/page?patient="+patient.toLowerCase()+"&limit="+REFERRAL_PAGE+(after?"&after="+encodeURIComponent(after):""),signal);
  if(r.status!==200)return page===0?failedSource("referral",r.status):{type:"referral",state:"partial",docs};
  const found=referralDocs(r.body,patient) as Doc[]|null;
  if(!found)return page===0?failedSource("referral",502):{type:"referral",state:"partial",docs};
  docs.push(...found);
  const next=(r.body as {nextCursor?:unknown}).nextCursor;
  if(typeof next!=="string"||!next)return {type:"referral",state:"ready",docs};
  after=next;
 }
 return {type:"referral",state:"limited",docs};
}
/** This patient's imaging requests, read by patient on the server: each row carries the procedure and lifecycle state and is the document. */
async function readImaging(patient:string,signal:AbortSignal):Promise<Source>{
 const r=await getJson("/api/imaging/proxy/patients/"+patient.toLowerCase()+"/requests",signal);
 if(r.status!==200)return failedSource("imaging",r.status);
 const items=r.body&&typeof r.body==="object"&&Array.isArray((r.body as {items?:unknown}).items)?(r.body as {items:Record<string,unknown>[]}).items:null;
 if(!items)return failedSource("imaging",502);
 const docs:Doc[]=items.filter(x=>inChart(x,patient)&&typeof x.requestId==="string")
  .map(x=>({key:"imaging:"+String(x.requestId),type:"imaging" as const,id:String(x.requestId),encounterId:typeof x.encounterId==="string"?x.encounterId:null,
   title:typeof x.procedureDisplay==="string"?x.procedureDisplay:typeof x.modalityCode==="string"?x.modalityCode:"",
   status:typeof x.lifecycleState==="string"?x.lifecycleState:"",at:typeof x.requestedAt==="string"?x.requestedAt:typeof x.createdAt==="string"?x.createdAt:null,data:{}}));
 return {type:"imaging",state:"ready",docs};
}
async function readPrescriptions(patient:string,signal:AbortSignal):Promise<Source>{
 const r=await getJson("/api/medication/proxy/patientOrders/"+patient,signal);
 if(r.status!==200)return failedSource("prescription",r.status);
 const docs=prescriptionDocs(r.body,patient) as Doc[]|null;
 return docs?{type:"prescription",state:"ready",docs}:failedSource("prescription",502);
}

/** role "nurse": the nurse drawing (3-nurse.html, Clinical documents) has its own four "New" buttons; every other role keeps the doctor set. */
/** `pageMore`: the page's own More button (the doctor's page); with it, the patient chooser stands behind More or a New button, as the drawing has none. */
export default function ClinicalDocuments({role,pageMore}:{role?:"nurse";pageMore?:(byPatient:MoreItem)=>ReactNode}={}){
 const [byPatient,setByPatient]=useState(false);
 useFacilityProfile();
 const [lang]=useShellLanguage();
 const t=TEXT[lang as Lang];
 const staff=useStaffNames();
 const [patient,setPatient]=useState(""),[seeded,setSeeded]=useState(false);
 const [sources,setSources]=useState<Source[]|null>(null),[capped,setCapped]=useState(false);
 const [filter,setFilter]=useState<Filter>("all"),[reload,setReload]=useState(0),[query,setQuery]=useState("");
 const [opened,setOpened]=useState<Opened|null>(null);
 const [sending,setSending]=useState(false),[sendOk,setSendOk]=useState(false);
 const [createKind,setCreateKind]=useState<NurseDocumentKind|null>(null);
 const [doctorKind,setDoctorKind]=useState<"sick"|"report"|null>(null);
 const [carePlanOpen,setCarePlanOpen]=useState(false);
 const printable=useRef<HTMLDivElement>(null);
 // Nurse drawing (3-nurse.html): the list is split by state (All, Draft, Signed), with the same three chips over the rows.
 const nurse=role==="nurse";
 const [stateTab,setStateTab]=useState<"all"|"draft"|"signed">("all");
 const ident=usePatientIdentities(nurse&&uuid.test(patient)?[patient]:[]);
 const numbers=useDocumentNumbers(uuid.test(patient)?patient:null,reload);
 const [openedNo,setOpenedNo]=useState<number|null>(null);
 /** The document number of a note; the other kinds are numbered on their own forms. */
 const numberOf=(x:Doc)=>x.type==="note"?documentNo(numbers[x.id.toLowerCase()]):"—";

 useEffect(()=>{const handed=takeHandedPatient();if(handed)setPatient(handed.patient);setSeeded(true);},[]);

 useEffect(()=>{
  setSources(null);setCapped(false);setFilter("all");setStateTab("all");
  if(!uuid.test(patient))return;
  const controller=new AbortController(),signal=controller.signal;
  void (async()=>{
   const visitRead=(async():Promise<Source[]>=>{
    const list=await bff<{items:EncounterRow[]}>("beds","GET","encounter-worklist-chart/"+patient);
    if(!list.ok)return [failedSource("note",list.status),failedSource("discharge",list.status)];
    const all=Array.isArray(list.data?.items)?list.data.items:null;
    if(!all)return [failedSource("note",502),failedSource("discharge",502)];
    if(!signal.aborted)setCapped(all.length>MAX_VISITS);
    const visits=visitsToRead(all,patient) as EncounterRow[];
    return visits.length?readVisits(patient,visits,signal):[{type:"note",state:"ready",docs:[]},{type:"discharge",state:"ready",docs:[]}];
   })();
   const read=await Promise.all([visitRead,readLab(patient,signal),readReferrals(patient,signal),readPrescriptions(patient,signal),readImaging(patient,signal)]);
   if(signal.aborted)return;
   setSources([...read[0],read[1],read[2],read[3],read[4]]);
  })();
  return()=>controller.abort();
 },[patient,reload]);

 const openDoc=useCallback(async(doc:Doc)=>{
  if(doc.type!=="note"||!doc.encounterId){setOpened({doc,phase:"ready",note:null});return;}
  setOpened({doc,phase:"loading",note:null});
  const owner=doc.patientId??patient;
  const [r,visits]=await Promise.all([getJson("/api/clinical/longitudinal/"+owner+"/"+doc.encounterId+"/notes/"+doc.id,new AbortController().signal),
   doc.visitAt===undefined?bff<{items:EncounterRow[]}>("beds","GET","encounter-worklist-chart/"+owner):null]);
  const visit=visits?.ok&&Array.isArray(visits.data?.items)?visits.data.items.find(x=>x.encounterId?.toLowerCase()===doc.encounterId?.toLowerCase()):null;
  if(visit)doc={...doc,visitAt:visit.startedAt??visit.updatedAt??null};
  const note=r.status===200?documentDetail(r.body,owner,doc.encounterId,doc.id) as Note|null:null;
  setOpened(prev=>prev?.doc.key!==doc.key?prev:note?{doc,phase:"ready",note}:{doc,phase:r.status===401||r.status===403||r.status===404?"denied":"failed",note:null});
 },[patient]);

 const merged=useMemo(()=>sources?combineSources(sources) as {docs:Doc[];problems:{type:DocType;state:SourceState}[]}:null,[sources]);
 const docs=merged?.docs??[];
 const counts=useMemo(()=>typeCounts(docs) as Record<Filter,number>,[docs]);
 const typed=useMemo(()=>filterByType(docs,filter) as Doc[],[docs,filter]);
 const when=(v:unknown)=>typeof v==="string"&&v?showTime(v):"—";
 // "Not started" is said only of a visit that was read and has no date. A document opened from "my documents" brings no visit: its date is read on opening.
 const visitWords=(d:Doc)=>d.visitAt?t.visitOn+" "+when(d.visitAt):d.visitAt===null&&!SIGNED_STATES.has(d.status)?t.notStarted:"—";
 // Who wrote and who signed: the practitioner register and the names of the staff first; for an account neither knows, the name the audit service
 // gives this reader (lib/audit/actor-names). The short reference is written only when nobody can name the person.
 const actors=useActorNames([opened?.note?.author,opened?.note?.signer]);
 const who=(v:unknown)=>{const ref=typeof v==="string"&&v?v:null;
  return (ref&&!colleague(staff,ref)&&actors?.get(ref.toLowerCase())?.name)||staffName(staff,ref,lang as Lang);};
 const word=(v:unknown)=>typeof v==="string"&&v?stateLabel(v,lang):"—";
 const kind=(type:DocType)=>t[("one_"+type) as `one_${DocType}`];
 const titleOf=(d:Doc,note?:Note|null):string=>d.type==="note"?noteTitle(note?.title??d.title,lang==="fr"?"fr":"en"):d.type==="prescription"&&d.title?d.title:d.type==="lab"&&d.title?kind("lab")+" · "+d.title:kind(d.type);
 // "Search this list" narrows what is on screen by the words shown; it changes no read.
 const needle=query.trim().toLocaleLowerCase(lang);
 const byState=(r:Doc)=>stateTab==="all"||(stateTab==="signed"?SIGNED_STATES.has(r.status):DRAFT_STATES.has(r.status));
 const listed=nurse?docs.filter(byState):typed;
 const shown=nurse?(needle?listed.filter(r=>(titleOf(r)+" "+kind(r.type)+" "+word(r.status)+" "+(r.at?when(r.at):"")).toLocaleLowerCase(lang).includes(needle)):listed):needle?typed.filter(r=>(titleOf(r)+" "+kind(r.type)+" "+word(r.status)+" "+(r.at?when(r.at):"")).toLocaleLowerCase(lang).includes(needle)):typed;
 const stateCounts={signed:docs.filter(r=>SIGNED_STATES.has(r.status)).length,draft:docs.filter(r=>DRAFT_STATES.has(r.status)).length};
 const printForm=(d:Doc)=>d.type==="lab"?labPrintPath(d.id):d.type==="discharge"&&d.encounterId?dischargeSummaryPrintPath(d.encounterId,"CONFIRMED",String(d.data?.outcome??"")):d.type==="referral"?referralLetterPrintPath(d.id,d.status):d.type==="imaging"&&d.status==="VERIFIED"?imagingPrintPath(d.id):"";
 const retry=<button type="button" className="button-secondary" onClick={()=>setReload(n=>n+1)}><RefreshCw className="icon-md" aria-hidden="true"/>{t.retry}</button>;
 const problemText=(p:{type:DocType;state:SourceState})=>p.type==="imaging"&&p.state==="unavailable"?t.src_imaging:t[("src_"+(p.state==="unavailable"?"failed":p.state)) as "src_partial"|"src_limited"|"src_failed"|"src_denied"|"src_login"];
 // A part this job has no right to read (403) is left out without a word: it is not a fault and "Try again" cannot change it.
 // Every other failure (a failed read, an ended session, a partial list) is said, with Try again.
 const problems=(merged?.problems??[]).filter(p=>p.state!=="denied"&&(filter==="all"||p.type===filter));
 // Every source that can be read failed: one error message, never "no documents".
 const allFailed=!!sources&&!docs.length&&sources.every(x=>x.type==="imaging"||x.state==="failed"||x.state==="login"||x.state==="denied");
 const state:StateProps|null=!merged?{kind:"loading",message:t.loading}
  :allFailed?{kind:merged.problems.some(p=>p.state==="login")?"login":"unavailable",message:merged.problems.some(p=>p.state==="login")?t.src_login:t.src_failed,action:retry}
  :!docs.length?{kind:"empty",message:t.empty}:null;

 // The patient of the open document: its own when it was opened from the list over all patients.
 const openPatient=opened?.doc.patientId??patient;
 const printed=usePatientIdentities(opened&&uuid.test(openPatient)?[openPatient]:[]);
 // A note of a merged record is read and printed here; it is not taken further from the chart of the record in use.
 const ofMerged=uuid.test(patient)&&openPatient.toLowerCase()!==patient.toLowerCase();
 const openNumber=opened?.doc.type==="note"?documentNo(numbers[opened.doc.id.toLowerCase()]??openedNo):"—";
 const d=opened?.doc,note=opened?.note,data=d?.data??{};
 const fact=(label:string,value:ReactNode,show=true)=>show?<div key={label}><dt>{label}</dt><dd>{value}</dd></div>:null;
 const results=Array.isArray(data.results)?data.results as LabResult[]:[];
 // 18 Dec: inside drawing 2's wrapper (Dw2Page), so the head, tabs, cards and list tools take the drawing's own classes.
 // The opened document on the hospital's paper, with its patient; what is not signed or is confidential is said first.
 const print=(d:Doc)=>{
  if(!printable.current)return;
  const warnings:string[]=[...(note?.confidential?[t.confidential]:[]),...(d.type==="note"&&!["SIGNED","AMENDED"].includes(note?.status??d.status)?[word(note?.status??d.status)]:[])],sections=sectionsOf(printable.current,warnings),owner=printed[openPatient];
  printDocument({kind:"document",title:titleOf(d,note),number:openNumber==="—"?null:openNumber,date:note?.signedAt?when(note.signedAt):null,warnings,sections,record:{kind:"CLINICAL_DOCUMENT",ref:d.id},
   subject:[["Patient",owner?.name??"—"],[lang==="fr"?"N° de dossier":"Hospital number",recordNumber(openPatient)],...(owner?.dob?[[lang==="fr"?"Date de naissance":"Date of birth",showDate(owner.dob,lang as Lang,"UTC")] as [string,string]]:[])],
   signs:note?.signer?[{label:t.signer,name:who(note.signer),at:when(note.signedAt)}]:undefined},lang as Lang);
 };
 return <Dw2Page data-documents-drawn=""><section className={styles.root} lang={lang} data-clinical-documents="">
  <DrawnHead icon={FileText} title={screenLabel("M31-S04",lang)} line={nurse?t.nurseIntro:t.intro} actions={pageMore?.({key:"one-patient",icon:UserSearch,label:t.onePatient,onClick:()=>setByPatient(true)})}/>
  {role==="nurse"?<div className={styles.newRow} role="group" aria-label={t.newActions} data-documents-new="nurse">
   <button type="button" className={styles.newButton} aria-expanded={createKind==="nursing"} onClick={()=>setCreateKind(k=>k==="nursing"?null:"nursing")} data-nurse-new-note="nursing"><PenLine aria-hidden="true"/><span className={styles.newText}>{t.newNursingNote}</span></button>
   <button type="button" className={styles.newButton} aria-expanded={carePlanOpen} onClick={()=>setCarePlanOpen(v=>!v)} data-nurse-new-note="careplan"><ClipboardList aria-hidden="true"/><span className={styles.newText}>{t.newCarePlan}</span></button>
   <button type="button" className={styles.newButton} aria-expanded={createKind==="transfer"} onClick={()=>setCreateKind(k=>k==="transfer"?null:"transfer")} data-nurse-new-note="transfer"><Send aria-hidden="true"/><span className={styles.newText}>{t.newTransferNote}</span></button>
   <button type="button" className={styles.newButton} aria-expanded={createKind==="discharge"} onClick={()=>setCreateKind(k=>k==="discharge"?null:"discharge")} data-nurse-new-note="discharge"><LogOut aria-hidden="true"/><span className={styles.newText}>{t.newDischargeInstructions}</span></button>
  </div>
  :<div className={styles.newRow} role="group" aria-label={t.newActions} data-documents-new="">
   <button type="button" className={styles.newButton} aria-expanded={doctorKind==="sick"} onClick={()=>setDoctorKind(k=>k==="sick"?null:"sick")} data-doctor-new-note="sick"><FileBadge aria-hidden="true"/><span className={styles.newText}>{t.newSick}</span></button>
   {/* The patient chosen here goes on to the form: nobody is asked for the same patient twice. */}
   {uuid.test(patient)?<><PatientTaskLink screen="M04-S07" patient={patient} className={styles.newButton}><LogOut aria-hidden="true"/>{t.newDischarge}</PatientTaskLink>
    <PatientTaskLink screen="M16-S02" patient={patient} className={styles.newButton}><Send aria-hidden="true"/>{t.newReferral}</PatientTaskLink></>
   :<><Link className={styles.newButton} href={screenPath("M04-S07")}><LogOut aria-hidden="true"/>{t.newDischarge}</Link>
    <Link className={styles.newButton} href={screenPath("M16-S01")}><Send aria-hidden="true"/>{t.newReferral}</Link></>}
   <button type="button" className={styles.newButton} aria-expanded={doctorKind==="report"} onClick={()=>setDoctorKind(k=>k==="report"?null:"report")} data-doctor-new-note="report"><ClipboardList aria-hidden="true"/><span className={styles.newText}>{t.newReport}</span></button>
  </div>}
  {role==="nurse"&&createKind&&uuid.test(patient)&&<NurseDocumentCreate key={createKind+patient} patientId={patient} kind={createKind} onClose={()=>setCreateKind(null)} onSaved={()=>setReload(n=>n+1)}/>}
  {role==="nurse"&&carePlanOpen&&<NurseCarePlanRoute/>}
  {!nurse&&doctorKind&&uuid.test(patient)&&<DoctorDocumentCreate key={doctorKind+patient} patientId={patient} kind={doctorKind} lang={lang as Lang} onClose={()=>setDoctorKind(null)} onSaved={()=>setReload(n=>n+1)}/>}
  {!nurse&&doctorKind&&!uuid.test(patient)&&<StateMessage kind="empty" message={t.pickFirst}/>}
  {seeded&&(!pageMore||byPatient||!!doctorKind||uuid.test(patient))&&<PatientContextBar idPrefix="cd" lang={lang as Lang} patient={patient} encounter="" visitRequired={false} onChange={next=>{setOpened(null);setCreateKind(null);setPatient(next.patient);}}/>}
  {nurse&&uuid.test(patient)&&merged&&<DrawnTabs idPrefix="cd" label={t.stateTabs} active={stateTab} onChange={setStateTab}
   tabs={[{key:"all",label:t.all,icon:Files,count:docs.length},{key:"draft",label:t.oneDraft,icon:PenLine,count:stateCounts.draft},{key:"signed",label:t.oneSigned,icon:FileSignature,count:stateCounts.signed}]}/>}
  {!nurse&&uuid.test(patient)&&merged&&<DrawnTabs idPrefix="cd" label={t.types} active={filter} onChange={setFilter}
   tabs={(["all",...TYPES] as Filter[]).map(key=>({key,label:t[key],icon:TAB_ICON[key],count:counts[key]}))}/>}
  {/* Before a patient is chosen: the doctor's own documents, over all patients. */}
  {!nurse&&seeded&&!uuid.test(patient)&&<MyDocuments lang={lang as Lang} again={reload} onOpen={(x,title,confidential)=>{setOpenedNo(x.documentNumber);
   void openDoc({key:"note:"+x.noteId,type:"note",id:x.noteId,encounterId:x.encounterId,patientId:x.patientId.toLowerCase(),title,status:x.status??"",at:x.writtenAt,confidential});}}/>}
  {uuid.test(patient)&&<DrawnCard icon={FileText} title={t.list} titleId="cd-list-h" className={styles.list}>
   <div aria-live="polite" className={styles.notices}>
    {state&&<StateMessage {...state} lang={lang as Lang}/>}
    {!state&&problems.length>0&&<ul className={styles.warn} role="status">{problems.map(p=>{const I=ICON[p.type];return <li key={p.type}>
     {p.type==="imaging"?<I className="icon-md" aria-hidden="true"/>:<TriangleAlert className="icon-md" aria-hidden="true"/>}<span><strong>{t[p.type]}:</strong> {problemText(p)}</span></li>;})}
     {problems.some(p=>p.state!=="limited"&&p.type!=="imaging")&&<li>{retry}</li>}</ul>}
    {!state&&capped&&(filter==="all"||filter==="note"||filter==="discharge")&&<p className="text-helper">{t.older.replace("{n}",String(MAX_VISITS))}</p>}
   </div>
   {!state&&typed.length>0&&!nurse&&<DrawnTools query={query} onQuery={setQuery} searchLabel={t.search}
    showing={t.showing.replace("{a}",shown.length?"1":"0").replace("{b}",String(shown.length)).replace("{n}",String(typed.length))}/>}
   {!state&&nurse&&docs.length>0&&<DrawnTools query={query} onQuery={setQuery} searchLabel={t.search} showing={t.ofN.replace("{a}",String(shown.length)).replace("{b}",String(listed.length))}>
    <div className={more.chips} role="group" aria-label={t.stateChips}>{([["all",t.all,docs.length],["draft",t.oneDraft,stateCounts.draft],["signed",t.oneSigned,stateCounts.signed]] as const).map(([k,label,n])=>
     <button key={k} type="button" className={more.chip} aria-pressed={stateTab===k} onClick={()=>setStateTab(k)}>{label}<em>{n}</em></button>)}</div>
   </DrawnTools>}
   {!state&&nurse&&shown.length>0&&<div className="list-rows-wrap" id={"cd-panel-"+stateTab} role="tabpanel" aria-labelledby={"cd-tab-"+stateTab}><table className={"list-rows "+drawn.list} data-documents-nurse="">
     <caption className="visually-hidden">{t.list}</caption>
     <thead><tr><th scope="col">{t.number}</th><th scope="col">{t.title}</th><th scope="col">{t.patient}</th><th scope="col">{t.date}</th><th scope="col">{t.state}</th><th scope="col">{t.action}</th></tr></thead>
     <tbody>{shown.map(r=>{const I=r.confidential?Lock:ICON[r.type],p=ident[patient.toLowerCase()];return <tr key={r.key}>
      <td data-label={t.number} className="tabular">{numberOf(r)==="—"?<span title={t.noNumber}>—</span>:numberOf(r)}</td>
      <td data-primary="" data-label={t.title}><span className={styles.docTitle}><I className="icon-md" aria-label={r.confidential?t.confidential:undefined} aria-hidden={r.confidential?undefined:true}/>
       <span className={styles.docText}><span>{titleOf(r)}</span><span className="text-helper">{kind(r.type)}</span></span>{r.parent&&<span className={drawn.pill} data-tone="info">{t.amendment}</span>}</span></td>
      <td data-label={t.patient}><span className={styles.docText}><b>{p?.loading?"…":p?.name??"—"}</b><span className="text-helper">{[p?.sex==="male"?t.male:p?.sex==="female"?t.female:"",identityAge(p,lang)].filter(Boolean).join(" · ")||"—"}</span></span></td>
      <td data-time="" data-label={t.date}>{r.at?when(r.at):t.notStarted}</td>
      <td data-label={t.state}><span className={drawn.pill} data-tone={TONE[r.status]??"neutral"}>{word(r.status)}</span></td>
      <td data-action=""><button type="button" className={"button-open "+styles.rowOpen} aria-haspopup="dialog" aria-label={t.open+": "+titleOf(r)} onClick={()=>void openDoc(r)}><FileText aria-hidden="true"/>{t.open}</button></td>
     </tr>;})}</tbody></table></div>}
   {!state&&!nurse&&(!shown.length?(filter==="imaging"||typed.length>0?null:<StateMessage kind="empty" message={t.emptyType} lang={lang as Lang}/>):
    <div className="list-rows-wrap" id={"cd-panel-"+filter} role="tabpanel" aria-labelledby={"cd-tab-"+filter}><table className={"list-rows "+drawn.list}>
     <caption className="visually-hidden">{t.list}</caption>
     <thead><tr><th scope="col"><ThIcon icon={Hash}/>{t.number}</th><th scope="col"><ThIcon icon={FileText}/>{t.title}</th><th scope="col"><ThIcon icon={CalendarDays}/>{t.date}</th><th scope="col"><ThIcon icon={ListTree}/>{t.status}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.open}</th></tr></thead>
     <tbody>{shown.map(r=>{const I=r.confidential?Lock:ICON[r.type];return <tr key={r.key}>
      <td data-label={t.number} className="tabular">{numberOf(r)==="—"?<span title={t.noNumber}>—</span>:numberOf(r)}</td>
      <td data-primary="" data-label={t.title}><span className={styles.docTitle}>
       <I className="icon-md" aria-label={r.confidential?t.confidential:undefined} aria-hidden={r.confidential?undefined:true}/>
       <span className={styles.docText}><span>{titleOf(r)}</span><span className="text-helper">{kind(r.type)}</span></span>
       {r.parent&&<span className={drawn.pill} data-tone="info">{t.amendment}</span>}</span></td>
      <td data-time="" data-label={t.date}><span className={styles.visit}><CalendarDays className="icon-md" aria-hidden="true"/>{r.at?when(r.at):t.notStarted}</span></td>
      <td data-label={t.status}><span className={drawn.pill} data-tone={TONE[r.status]??"neutral"}>{word(r.status)}</span></td>
      <td data-action=""><button type="button" className={"button-open "+styles.rowOpen} aria-haspopup="dialog" aria-label={t.open+": "+titleOf(r)} onClick={()=>void openDoc(r)}><FileText aria-hidden="true"/>{t.open}</button></td>
     </tr>;})}</tbody>
    </table></div>)}
  </DrawnCard>}
  {/* Nurse drawing: one chart, "Documents this job prints": the blank nursing templates of the printable library (catalogue NUR); the ones still to build are not counted anywhere yet. */}
  {nurse&&<section className={styles.charts} aria-label={t.charts} data-documents-charts="nurse">
   <div className={styles.chart}><h3 className={styles.chartTitle}><ChartPie aria-hidden="true"/>{t.jobPrints}</h3>
    <Ring rows={[[t.platformTemplate,(nursingTemplates as unknown[]).length]]} label={t.documents} empty={t.chartEmpty}
     missing={[{label:t.toBeBuilt,words:<><span aria-hidden="true">—</span><span className="visually-hidden">{t.notCounted}</span></>}]}/></div>
  </section>}
  {!nurse&&uuid.test(patient)&&merged&&<section className={styles.charts} aria-label={t.charts} data-documents-charts="">
   <div className={styles.chart}><h3 className={styles.chartTitle}><FileText aria-hidden="true"/>{t.chartState}</h3>
    {docs.length?<div className={styles.ringRow}><StateRing signed={stateCounts.signed} draft={stateCounts.draft} total={docs.length}/>
     <dl className={styles.legend}>
      <div><dt><span className={styles.swatch} data-swatch="draft"/>{t.draft}</dt><dd>{stateCounts.draft}</dd></div>
      <div><dt><span className={styles.swatch} data-swatch="signed"/>{t.signed}</dt><dd>{stateCounts.signed}</dd></div>
      {docs.length-stateCounts.signed-stateCounts.draft>0&&<div><dt><span className={styles.swatch} data-swatch="other"/>{t.other}</dt><dd>{docs.length-stateCounts.signed-stateCounts.draft}</dd></div>}
     </dl></div>:<p className={styles.chartEmpty}>{t.chartEmpty}</p>}</div>
   <div className={styles.chart}><h3 className={styles.chartTitle}><Files aria-hidden="true"/>{t.chartKind}</h3>
    {docs.length?<dl className={styles.bars}>{TYPES.filter(k=>k!=="imaging"&&counts[k as Filter]>0).map(k=><div key={k} className={styles.bar}><dt>{kind(k as DocType)}</dt>
     <dd className={styles.barTrack}><span className={styles.barFill} style={{width:Math.round(100*counts[k as Filter]/Math.max(1,...TYPES.map(x=>counts[x as Filter]??0)))+"%",background:KIND_COLOUR[k as DocType]}}/></dd>
     <dd className={styles.barValue}>{counts[k as Filter]}</dd></div>)}</dl>:<p className={styles.chartEmpty}>{t.chartEmpty}</p>}</div>
  </section>}
  <DetailPanel open={opened!==null} onClose={()=>setOpened(null)} closeLabel={t.close} wide
   title={d?titleOf(d,note):""}
   actions={d&&opened?.phase==="ready"&&<>
    {/* Never a paper without the name while the name is still on its way. */}
    <button type="button" className="button-primary" disabled={printed[openPatient]?.loading} onClick={()=>print(d)}><Printer className="icon-md" aria-hidden="true"/>{t.print}</button>
    {printForm(d)&&<a className="button-secondary" href={printForm(d)} target="_blank" rel="noopener"><FileSignature className="icon-md" aria-hidden="true"/>{t.printForm}</a>}
    {d.type==="note"&&d.encounterId&&!ofMerged&&(d.status==="SIGNED"||d.status==="AMENDED"||d.status==="ENTERED_IN_ERROR")&&<PatientTaskLink screen="M05-S05" patient={openPatient} encounter={d.encounterId} note={d.id} className="button-secondary"><FileSignature className="icon-md" aria-hidden="true"/>{t.signing}</PatientTaskLink>}
    {/* The nurse has no note editor page: her draft is signed here (launch test NW1). */}
    {nurse&&d.type==="note"&&d.encounterId&&!ofMerged&&d.status==="DRAFT"&&<SignOwnDraft key={d.id} patientId={openPatient} encounterId={d.encounterId} noteId={d.id} lang={lang==="fr"?"fr":"en"} onSigned={()=>{setOpened(null);setReload(n=>n+1);}}/>}
    {!nurse&&d.type==="note"&&d.encounterId&&!ofMerged&&["DRAFT","REVIEW","READY"].includes(d.status)&&<PatientTaskLink screen={d.status==="DRAFT"?"M05-S02":"M05-S04"} patient={openPatient} encounter={d.encounterId} note={d.id} className="button-secondary"><PenLine className="icon-md" aria-hidden="true"/>{d.status==="DRAFT"?t.editor:t.previewSign}</PatientTaskLink>}
    <button type="button" className="button-secondary" disabled title={t.showFrNc} aria-label={t.showFr+". "+t.showFrNc}><ListTree className="icon-md" aria-hidden="true"/>{t.showFr}</button>
    {d.type==="note"&&(d.status==="SIGNED"||d.status==="AMENDED")&&<button type="button" className="button-secondary" onClick={()=>setSending(true)}><Send className="icon-md" aria-hidden="true"/>{t.sendPt}</button>}
   </>}>
   {opened?.phase==="loading"&&<StateMessage kind="loading" message={t.readLoading} lang={lang as Lang}/>}
   {opened?.phase==="denied"&&<StateMessage kind="denied" message={t.readDenied} lang={lang as Lang}/>}
   {opened?.phase==="failed"&&d&&<StateMessage kind="unavailable" message={t.readFailed} lang={lang as Lang} action={<button type="button" className="button-secondary" onClick={()=>void openDoc(d)}><RefreshCw className="icon-md" aria-hidden="true"/>{t.retry}</button>}/>}
   {d&&opened?.phase==="ready"&&<div ref={printable} className={styles.doc} data-clinical-document={d.type}>
    {d.type==="note"&&note&&<>
     <dl className={styles.facts}>
      {fact(t.number,openNumber,openNumber!=="—")}
      {fact(t.status,<><Badge tone={TONE[note.status]}>{word(note.status)}</Badge>{note.confidential&&<Badge tone="warning" icon={Lock}>{t.confidential}</Badge>}</>)}
      {fact(t.visit,visitWords(d))}
      {fact(t.author,who(note.author))}
      {fact(t.signer,note.signer?who(note.signer):t.notSigned)}
      {fact(t.signedAt,when(note.signedAt),!!note.signedAt)}
      {fact(t.cosign,t.cosignPending,note.cosignPending)}
     </dl>
     {/* A note written in its parts has no text of its own: "No text recorded" above the parts would be wrong. */}
     {(note.body.trim()||!Object.values(note.sections).some(v=>v.trim()))&&<><h3 className={styles.h3}>{t.body}</h3>
      <p className={styles.text}>{note.body.trim()||t.noBody}</p></>}
     {Object.keys(note.sections).length>0&&<><h3 className={styles.h3}>{t.sections}</h3>
      <dl className={styles.sections} data-as-written="">{Object.entries(note.sections).map(([k,v])=><div key={k}><dt>{sectionLabel(k,lang)}</dt><dd className={styles.text}>{v}</dd></div>)}</dl></>}
    </>}
    {d.type==="discharge"&&<dl className={styles.facts}>
     {fact(t.outcome,<Badge tone={TONE[d.status]}>{word(data.outcome)}</Badge>)}
     {fact(t.visit,visitWords(d))}
     {fact(t.reason,word(data.reason))}
     {fact(t.proposed,when(data.proposedAt))}{fact(t.proposedBy,who(data.proposedBy),!!data.proposedBy)}
     {fact(t.confirmed,when(data.confirmedAt))}{fact(t.confirmedBy,who(data.confirmedBy),!!data.confirmedBy)}
    </dl>}
    {d.type==="imaging"&&<dl className={styles.facts}>
     {fact(t.status,<Badge tone={TONE[d.status]}>{word(d.status)}</Badge>)}
     {fact(t.tests,d.title||"—")}
     {fact(t.visit,visitWords(d))}
    </dl>}
    {d.type==="lab"&&<>
     <dl className={styles.facts}>
      {fact(t.status,<Badge tone={TONE[d.status]}>{word(d.status)}</Badge>)}
      {fact(t.tests,d.title||"—")}
      {fact(t.requested,when(data.requestedAt))}
      {fact(t.orderedBy,who(data.orderedBy),!!data.orderedBy)}
      {fact(t.priority,word(data.priority),!!data.priority)}
      {fact(t.indication,String(data.indication??""),!!data.indication)}
     </dl>
     <h3 className={styles.h3}>{t.results}</h3>
     <div className="list-rows-wrap"><table className="list-rows">
      <thead><tr><th scope="col">{t.test}</th><th scope="col">{t.value}</th><th scope="col">{t.range}</th><th scope="col">{t.interpretation}</th><th scope="col">{t.verified}</th></tr></thead>
      <tbody>{results.map((x,i)=><tr key={x.id||i}>
       <td data-primary="" data-label={t.test}>{[x.testCode,x.analyteCode].filter(Boolean).join(" · ")||"—"}</td>
       <td data-label={t.value}>{[x.value,x.unit].filter(Boolean).join(" ")||"—"}{x.status==="AMENDED"&&<> <Badge tone="info">{word("AMENDED")}</Badge></>}</td>
       <td data-label={t.range}>{x.referenceLower!=null||x.referenceUpper!=null?[x.referenceLower??"",x.referenceUpper??""].join(" – ")+(x.unit?" "+x.unit:""):"—"}</td>
       <td data-label={t.interpretation}>{word(x.interpretation)}</td>
       <td data-time="" data-label={t.verified}>{when(x.verifiedAt)}{x.verifiedBy&&<span className="text-helper"> · {who(x.verifiedBy)}</span>}</td>
      </tr>)}</tbody>
     </table></div>
    </>}
    {d.type==="referral"&&<dl className={styles.facts}>
     {fact(t.status,<Badge tone={TONE[d.status]}>{word(d.status)}</Badge>)}
     {fact(t.reason,word(data.reasonCode))}
     {fact(t.urgency,word(data.urgency),!!data.urgency)}
     {fact(t.recipient,String(data.recipientFacility||"—"))}
     {fact(t.created,when(data.createdAt))}{fact(t.updated,when(data.updatedAt))}
     {fact(t.deadline,when(data.responseDeadline),!!data.responseDeadline)}
    </dl>}
    {d.type==="prescription"&&<dl className={styles.facts}>
     {fact(t.medication,d.title||"—")}
     {fact(t.status,<Badge tone={TONE[d.status]}>{word(d.status)}</Badge>)}
     {fact(t.priority,word(data.priority),!!data.priority)}
     {fact(t.prescriber,who(data.prescriberId),!!data.prescriberId)}
     {fact(t.updated,when(data.updatedAt))}
     {fact(t.review,t.yes,data.reviewRequired===true)}
     {fact(t.stop,t.yes,data.openStop===true)}
    </dl>}
   </div>}
   {sending&&d&&<section className={styles.doc} aria-label={t.sendPt} data-send-to-patient="">
    <h3>{t.sendPt}</h3>
    <label>{t.sendHow} <select className="input"><option>{t.sendPortal}</option><option>{t.sendSms}</option><option>{t.sendPaper}</option></select></label>
    <label><input type="checkbox" checked={sendOk} onChange={e=>setSendOk(e.target.checked)}/> {t.sendConfirm}</label>
    <p role="note">{t.sendNc}</p>
    <div><button type="button" className="button-secondary" onClick={()=>{setSending(false);setSendOk(false);}}><X className="icon-md" aria-hidden="true"/>{t.close}</button>
     <button type="button" className="button-primary" disabled title={t.sendNc}><Send className="icon-md" aria-hidden="true"/>{t.send}</button></div>
   </section>}
  </DetailPanel>
 </section></Dw2Page>;
}

/** New sick certificate / medical report (doctor kinds), as drawn: written through the visit note service the note editor
 *  already uses (create_draft, title, body — the same commands NurseDocumentCreate sends), saved as a draft note of the visit
 *  with its kind in the title; review and signing stay in the note editor. Sick-leave days and reason are folded into the text
 *  under their own words, like the nurse kinds. One command id per step per intent. */
function DoctorDocumentCreate({patientId,kind,lang,onClose,onSaved}:{patientId:string;kind:"sick"|"report";lang:Lang;onClose:()=>void;onSaved?:()=>void}){
 const t=TEXT[lang];
 const [visits,setVisits]=useState<{phase:"loading"|"ready"|"failed";rows:{encounterId:string;stage:string;startedAt:string|null}[]}>({phase:"loading",rows:[]});
 const [encounter,setEncounter]=useState(""),[title,setTitle]=useState<string>(kind==="sick"?t.sickName:t.reportName),[days,setDays]=useState(""),[reason,setReason]=useState(""),[body,setBody]=useState(""),[from,setFrom]=useState(()=>facilityToday());
 // The last day follows from the first day and the number of days, the first day included.
 const lastDay=/^\d{4}-\d{2}-\d{2}$/.test(from)&&/^\d{1,3}$/.test(days.trim())&&Number(days)>0?new Date(Date.parse(from+"T00:00:00Z")+(Number(days)-1)*86400000).toISOString().slice(0,10):"";
 const [busy,setBusy]=useState(false),[toast,setToast]=useState(""),[bad,setBad]=useState(""),[savedNote,setSavedNote]=useState<string|null>(null),[signed,setSigned]=useState(false);
 const intent=useRef<Draft|null>(null);
 const alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{let live=true;setVisits({phase:"loading",rows:[]});
  void bff<{items?:Array<Record<string,unknown>>}>("beds","GET","encounter-worklist-patient/"+patientId.toLowerCase()).then(r=>{
   if(!live)return;
   const rows=r.ok&&Array.isArray(r.data.items)?r.data.items.filter(x=>typeof x.encounterId==="string").map(x=>({encounterId:x.encounterId as string,stage:typeof x.stage==="string"?x.stage:"",startedAt:typeof x.startedAt==="string"?x.startedAt:null})):[];
   if(!r.ok){setVisits({phase:"failed",rows:[]});return;}
   setVisits({phase:"ready",rows});
   const active=rows.find(x=>x.stage==="ACTIVE")??rows.find(x=>x.stage==="DISCHARGE_PLANNED")??[...rows].sort((a,b)=>String(b.startedAt??"").localeCompare(String(a.startedAt??"")))[0];
   if(active)setEncounter(active.encounterId);});
  return()=>{live=false;};},[patientId]);
 /** One step of saving a note: create, title or body. Each step carries its own command id and the revision it was read at; `cmd.next` moves on only
  * after a confirmed answer, so a retry continues at the step that failed. */
 const runStep=async(op:string,inputs:Record<string,string>,cmd:Draft,base:string):Promise<number|null>=>{
  const r=await fetch(base+"/commands",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
   headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
   body:JSON.stringify({commandId:cmd.ids[cmd.next],expectedRevision:cmd.revision,operation:op,inputs})});
  afterStep(cmd,r.status,uuidV4);
  if(r.status===401){if(alive.current)setToast(t.docSession);return null;}
  if(r.status===403||r.status===404){if(alive.current)setToast(t.docDenied);return null;}
  if(r.status===409){if(alive.current)setToast(t.docConflict);return null;}
  if(r.status!==200){if(alive.current)setToast(r.status>=500?t.docLost:t.docRefused);return null;}
  const j=await r.json() as {revision?:number};
  if(!Number.isSafeInteger(j.revision)||j.revision!==cmd.revision!+1){if(alive.current)setToast(t.docLost);return null;}
  cmd.revision=j.revision as number;cmd.next+=1;return j.revision as number;};
 /** Writes the document; with `sign` the doctor signs it in the same press. A signature that did not go through leaves the draft, and the next press goes on from there. */
 const save=async(sign:boolean)=>{
  if(busy)return;
  if(!encounter){setBad("visit");setToast(t.chooseVisitDoc);document.getElementById("ddc-visit")?.focus();return;}
  if(kind==="sick"){
   if(!/^\d{1,3}$/.test(days.trim())||Number(days)<1){setBad("days");setToast(t.eDays);document.getElementById("ddc-days")?.focus();return;}
   if(!lastDay){setBad("from");setToast(t.eFrom);document.getElementById("ddc-from")?.focus();return;}
  }
  if(!body.trim()){setBad("body");setToast(t.eBodyDoc);document.getElementById("ddc-body")?.focus();return;}
  const text=[kind==="sick"?t.sickDays.replace(" *","")+": "+days.trim():null,kind==="sick"?t.sickOffer+": "+showDate(from,lang)+" - "+showDate(lastDay,lang):null,kind==="sick"&&reason.trim()?t.sickReason.replace(/ \(.*\)$/,"")+": "+reason.trim():null,body.trim()].filter(Boolean).join("\n");
  const long=tooLong(lang,t.docBody,text,8000);if(long){setBad("body");setToast(long);document.getElementById("ddc-body")?.focus();return;}
  // The note service refuses an empty title: a cleared one falls back to the kind of document.
  const named=(title.trim()||(kind==="sick"?t.sickName:t.reportName)).slice(0,160);
  const cmd=intent.current=draftFor(intent.current,JSON.stringify([patientId,encounter,kind]),JSON.stringify([named,text]),uuidV4);
  const base="/api/clinical/longitudinal/"+encodeURIComponent(patientId.toLowerCase())+"/"+encodeURIComponent(encounter.toLowerCase());
  setBusy(true);setToast("");setBad("");
  try{
   if(cmd.revision===null){
    const r=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
    if(r.status===401){setToast(t.docSession);return;}
    if(r.status===403||r.status===404){setToast(t.docDenied);return;}
    const j=r.status===200?await r.json() as {patientId?:string;encounterId?:string;data?:{revision?:number}}:null;
    if(!j||j.patientId?.toLowerCase()!==patientId.toLowerCase()||j.encounterId?.toLowerCase()!==encounter.toLowerCase()||!Number.isSafeInteger(j.data?.revision)){setToast(t.docLoadFailed);return;}
    cmd.revision=j.data!.revision as number;
   }
   const steps:[string,Record<string,string>][]=[["note.create_draft",{noteId:cmd.noteId}],["note.title_draft",{noteId:cmd.noteId,title:named}],["note.write_draft",{noteId:cmd.noteId,body:text}],...(sign?[["note.sign",{noteId:cmd.noteId}] as [string,Record<string,string>]]:[])];
   for(let i=cmd.next;i<steps.length;i++){
    if(await runStep(steps[i][0],steps[i][1],cmd,base)===null)return;
   }
   setSavedNote(cmd.noteId);setSigned(sign);intent.current=null;onSaved?.();
  }catch{setToast(t.docLost);}
  finally{if(alive.current)setBusy(false);}
 };
 return <form className={styles.createForm} noValidate onSubmit={e=>{e.preventDefault();void save(true);}} data-doctor-document-create={kind}>
  <h3><FileBadge aria-hidden="true"/>{kind==="sick"?t.newSick:t.newReport}</h3>
  {visits.phase==="failed"?<p role="alert">{t.docLoadFailed}</p>:visits.phase==="ready"&&!visits.rows.length?<p role="status">{t.docNoVisits}</p>:null}
  <div className={styles.field}><label htmlFor="ddc-visit">{t.visitDoc}</label>
   <select id="ddc-visit" value={encounter} aria-invalid={bad==="visit"||undefined} aria-describedby={bad==="visit"?"ddc-said":undefined} disabled={visits.phase!=="ready"} onChange={e=>{intent.current=null;setEncounter(e.target.value);}}>
    <option value="">{t.chooseVisitDoc}</option>
    {visits.rows.map(v=><option key={v.encounterId} value={v.encounterId}>{[v.stage?stateLabel(v.stage,lang):"",v.startedAt?showTime(v.startedAt):""].filter(Boolean).join(" · ")}</option>)}
   </select></div>
  <div className={styles.field}><label htmlFor="ddc-title">{t.docTitle}</label>
   <input id="ddc-title" maxLength={160} value={title} onChange={e=>setTitle(e.target.value)}/></div>
  {kind==="sick"&&<>
   <div className={styles.field}><label htmlFor="ddc-days">{t.sickDays}</label>
    <input id="ddc-days" inputMode="numeric" maxLength={3} value={days} aria-invalid={bad==="days"||undefined} aria-describedby={bad==="days"?"ddc-said":undefined} aria-required="true" onChange={e=>setDays(e.target.value)}/></div>
   <div className={styles.field}><label htmlFor="ddc-from">{t.sickFrom}</label>
    <DateInput id="ddc-from" type="date" value={from} aria-invalid={bad==="from"||undefined} aria-describedby={bad==="from"?"ddc-said":undefined} aria-required="true" onChange={e=>setFrom(e.target.value)}/>
    {lastDay&&<span role="status">{t.sickTo+": "+showDate(lastDay,lang)}</span>}</div>
   <div className={styles.field}><label htmlFor="ddc-reason">{t.sickReason}</label>
    <input id="ddc-reason" maxLength={500} value={reason} aria-describedby="ddc-reason-note" onChange={e=>setReason(e.target.value)}/><span id="ddc-reason-note">{t.sickReasonNote}</span></div>
  </>}
  <PaperSheetLine lang={lang==="fr"?"fr":"en"} onAdd={line=>setBody(v=>withPaperLine(v,line))}/>
  <div className={styles.field}><label htmlFor="ddc-body">{t.docBody}</label>
   <textarea id="ddc-body" rows={6} maxLength={8000} value={body} aria-invalid={bad==="body"||undefined} aria-describedby={bad==="body"?"ddc-said":undefined} aria-required="true" onChange={e=>setBody(e.target.value)}/></div>
  {savedNote&&signed?<p role="status">{t.signedDoc}</p>:savedNote?<p role="status">{t.savedDraftDoc} <PatientTaskLink screen="M05-S02" patient={patientId} encounter={encounter} note={savedNote} className="button-secondary"><Check aria-hidden="true"/>{t.editor}</PatientTaskLink></p>:null}
  <p id="ddc-said" role="status" aria-live="polite">{toast}</p>
  <div className={styles.createActs}>
   <button type="button" className="button-secondary" onClick={onClose} disabled={busy}><X aria-hidden="true"/>{savedNote?t.closeDoc:t.cancelDoc}</button>
   {!savedNote&&<><button type="button" className="button-secondary" disabled={busy} onClick={()=>void save(false)}><Check aria-hidden="true"/>{t.saveDraftDoc}</button>
    {/* Busy is not disabled: the button keeps its colour and a word while it works; save() ignores a second press. */}<button type="submit" className="button-primary" aria-busy={busy||undefined} data-sign-busy={busy?"":undefined}><FileSignature aria-hidden="true"/>{busy?t.savingDoc:t.signDoc}</button></>}
  </div>
 </form>;
}
