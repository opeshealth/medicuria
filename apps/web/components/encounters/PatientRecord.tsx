"use client";
/**
 * One record per patient (2-doctor.html, 17 Dec 2026): thirteen tabs (Summary, Timeline, Triage, Consultations, Vitals, Results, Orders & prescriptions,
 * Problems & allergies, Notes, Visits, Documents & referrals, Admission, Bills & payments) and "Print summary", the complete record.
 * Read only, on endpoints that exist: the patient's visits, the latest visit's diagnoses, notes, vitals and bed, allergies, prescriptions,
 * laboratory and imaging, referrals. The consultations' screens that only make sense for one patient (notes, diagnoses, vital signs, allergies,
 * specialty assessments; formerly under "More screens" on the Consultations page, moved by the owner's decision of 18 Dec 2026) open from the
 * Summary tab's "More for this patient" list with this patient and visit handed over; each is listed only when the signed-in menu can open it. A tab with no service behind it says "Not connected" and why. "View" on a consultation opens its detail page.
 * 21 Dec 2026: the drawn header (allergy pill, urgent pill, patient QR code, Consult, Prescribe / order, Issue document, Refer, Admit), the values of the
 * laboratory results, the dose of each medicine, the date and author of each note, a Preview that can be printed, and every stored code in words.
 */
import {Fragment,useEffect,useMemo,useRef,useState,type ComponentType,type ReactNode,type SVGProps} from "react";
import {BedMark} from "../ui/BedMark";
import {Activity,Archive,BedDouble,CalendarDays,CircleDashed,ClipboardList,FileText,FlaskConical,HeartPulse,History,LayoutDashboard,Pill,Printer,ReceiptText as Receipt,ShieldAlert,Stethoscope,StickyNote,Eye,ArrowRightLeft,ClipboardCheck,Plus,Send,FilePen,FileBadge,ScanLine,Droplet,AlertTriangle,ShieldCheck} from "lucide-react";
import qrcode from "qrcode-generator";
import {Dw2} from "../drawn/Dw2";
import {Acts,Btn,Detail,Drawer,Pill as Tag,cx} from "../dashboards/doctor/drawn/Kit";
import {ResultPreview,valueLine} from "../dashboards/doctor/drawn/ResultReport";
import {TransfusionRequestDrawer} from "../dashboards/doctor/drawn/TransfusionRequestForm";
import {patientQrPayload,recordNumber} from "../../lib/consultation/patient-card.mjs";
import {activeProblems} from "../../lib/consultation/active-problems.mjs";
import {NOT_RELEASED,queueAcuity} from "../../lib/dashboards/doctor.mjs";
import {plainCode} from "../../lib/dashboards/plain-code";
import {criticalGap} from "../../lib/lab/critical-check.mjs";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import {allergyCall} from "../../lib/allergies/client";
import {allergyGapWords,allergyName,readAllergySummary,type AllergyReadingResult} from "../../lib/allergies/allergy-reading.mjs";
import {showDate,showTime} from "../../lib/facility-profile";
import {rowFacts} from "../../lib/consultation/queue-row-words.mjs";
import {printDocument} from "../print/PrintPreview";
import {sectionsOf} from "../print/print-page";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {PatientTaskLink} from "./PatientTaskLink";
import {ConsultationRecord} from "./ConsultationRecord";
import {FormerPatientRecords,useFormerCounts} from "../former-records/FormerPatientRecords";
import {FormerPayments} from "../former-records/FormerPayments";
import {RecordTimeline} from "./RecordTimeline";
import {
 UUID,codeWords,listOf,moreNotes,parseDiagnoses,parseDosage,parseImaging,parseLabOrders,parseLabResults,parseMeds,parseNote,parseNoteIndex,parseVisits,str,timeOf,useParsed,useReads,VISIT_VITALS,vitalRows,type NoteRef,type Row
} from "./record-data";
import {useMayRead,useModuleOn} from "../../lib/app-shell/viewer-access";
import {ChildHealth} from "../wards-maternity/ChildHealth";
import {FollowUpRefused,PatientFollowUp} from "../programmes/LongFollowUp";
import {packageName} from "../../lib/specialty/package-screens";
import r from "./record.module.css";
import m from "../dashboards/doctor/drawn-more.module.css";
import {ChevronRight} from "lucide-react";
import {OWN_DOCUMENTS_API,documentNo,parseOwnDocuments,useDocumentTitles} from "../../lib/clinical-documents/own-documents";
import {noteTitle} from "../../lib/clinical-documents/note-title";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useSidebarRoutes} from "../app-shell/ShellControls";
import {CONSULTATION_GROUPS} from "./ConsultationsPage";

type Lang="en"|"fr";
type Icon=ComponentType<SVGProps<SVGSVGElement>>;
type TabKey="summary"|"timeline"|"triage"|"consultations"|"vitals"|"results"|"orders"|"problems"|"notes"|"visits"|"documents"|"admission"|"bills"|"former";
const TABS:{key:TabKey;icon:Icon}[]=[
 {key:"summary",icon:LayoutDashboard},{key:"timeline",icon:History},{key:"triage",icon:ClipboardList},{key:"consultations",icon:Stethoscope},{key:"vitals",icon:HeartPulse},{key:"results",icon:FlaskConical},
 {key:"orders",icon:Pill},{key:"problems",icon:ShieldAlert},{key:"notes",icon:StickyNote},{key:"visits",icon:CalendarDays},{key:"documents",icon:FileText},{key:"admission",icon:BedDouble},{key:"bills",icon:Receipt},
];
/** Only for a patient the hospital's former system knew (clinical-core V1697). */
const FORMER_TAB:{key:TabKey;icon:Icon}={key:"former",icon:Archive};
const T={
 en:{tabs:{summary:"Summary",timeline:"Timeline",triage:"Triage",consultations:"Consultations",vitals:"Vitals",results:"Results",orders:"Orders & prescriptions",problems:"Problems & allergies",notes:"Notes",
   visits:"Visits",documents:"Documents & referrals",admission:"Admission",bills:"Bills & payments",former:"Former system"},
  visitStarted:"Visit started",record:"Patient record",tablist:"Patient record sections",print:"Print summary",view:"View",consult:"Consult",wardRound:"Ward round",transfer:"Transfer",
  reading:"Reading…",denied:"Your role cannot read this.",failed:"Could not be read. This does not mean there is nothing.",none:"Nothing recorded.",nc:"Not connected: {r}",
  date:"Date",stage:"State",time:"Time",temp:"Temp °C",bp:"Blood pressure",pulse:"Pulse",spo2:"SpO₂",weight:"Weight",test:"Test",status:"State",requested:"Requested",study:"Study",
  medicine:"Medicine",prescribedAt:"Ordered",problem:"Problem",allergy:"Allergy",reaction:"Reaction",title:"Title",urgency:"Urgency",side:"Side",updated:"Updated",ward:"Ward",bed:"Bed",
  summaryFacts:"Allergies, active problems and the latest visit are shown here; the other tabs hold the rest.",allergies:"Allergies",noKnown:"No known allergy recorded.",activeDx:"Active problems",
  latest:"Latest visit",noVisit:"This patient has no visit on record.",triageWhy:"your role cannot read this visit's triage record",
  billsWhy:"no read lists a patient's bills and payments for the doctor's role",number:"Number",docsTitle:"Written documents",referralsTitle:"Referrals",docsHidden:"{n} more not shown: confidential, or not read.",
  notAdmitted:"Not admitted: this visit has no bed.",
  actions:"Record actions",vitalsAct:"Record vitals",lab:"Order lab",img:"Order imaging",rx:"Prescribe",refer:"Refer",follow:"Follow-up",admit:"Admit",
  more:"More for this patient",completeRecord:"Patient record",sheetScope:"Vital signs and notes are those of the visit of {d}. The other sections cover every visit.",oneVisit:"this visit",knownSince:"Known since",lastVisitOf:"Last recorded",consultationsTitle:"Consultations",visitsOf:"Visit",noPlacement:"The bed service could not be read.",
  triageAnswers:"Triage answers",qReason:"Why did you come today?",qAssessment:"Triage assessment",qAddendum:"Added later",question:"Question asked at triage",answer:"Answer",addDx:"Add diagnosis",addAllergy:"Add allergy",signSend:"Sign and send to pharmacy",addAmend:"Add amendment",
  result:"Result",preview:"Preview",dose:"Dose",howOften:"How often",route:"Route",orderedBy:"Ordered by",verifiedBy:"Verified by",verifiedAt:"Verified",patient:"Patient",note:"Note",author:"Author",signedBy:"Signed by",
  order:"Order",labTest:"Laboratory test",imaging:"Imaging",blood:"Blood",rxOrder:"Prescribe / order",issueDoc:"Issue document",allergyPill:"Allergy",urgent:"Urgent",qr:"Patient QR code (wristband and card)",
  allergyUnnamed:"Allergies recorded: open the allergy record",critical:"Critical finding",reportReady:"Report ready",openReport:"Open report",openResult:"Open result",
  valueUnread:"Not read",readMore:"Read {n} more",moreNotes:"This visit has more notes than are listed here. Open the notes to see them all.",noteHidden:"This note could not be read, or your role cannot read it.",noResult:"No result yet",mrn:"MRN {m}",printOne:"Print",flag:"Flag",text:"Text"},
 fr:{tabs:{summary:"Résumé",timeline:"Chronologie",triage:"Triage",consultations:"Consultations",vitals:"Constantes",results:"Résultats",orders:"Demandes et ordonnances",problems:"Problèmes et allergies",notes:"Notes",
   visits:"Visites",documents:"Documents et orientations",admission:"Admission",bills:"Factures et paiements",former:"Ancien système"},
  visitStarted:"Début de la visite",record:"Dossier du patient",tablist:"Sections du dossier du patient",print:"Imprimer le dossier",view:"Voir",consult:"Consulter",wardRound:"Tour de salle",transfer:"Transfert",
  reading:"Lecture…",denied:"Votre rôle ne peut pas lire ceci.",failed:"Lecture impossible. Cela ne signifie pas qu’il n’y a rien.",none:"Rien d’enregistré.",nc:"Pas encore relié : {r}",
  date:"Date",stage:"État",time:"Heure",temp:"Temp °C",bp:"Tension artérielle",pulse:"Pouls",spo2:"SpO₂",weight:"Poids",test:"Analyse",status:"État",requested:"Demandé",study:"Examen",
  medicine:"Médicament",prescribedAt:"Prescrit",problem:"Problème",allergy:"Allergie",reaction:"Réaction",title:"Titre",urgency:"Urgence",side:"Sens",updated:"Mis à jour",ward:"Service",bed:"Lit",
  summaryFacts:"Les allergies, les problèmes actifs et la dernière visite sont ici ; les autres onglets contiennent le reste.",allergies:"Allergies",noKnown:"Aucune allergie connue enregistrée.",activeDx:"Problèmes actifs",
  latest:"Dernière visite",noVisit:"Ce patient n’a aucune visite enregistrée.",triageWhy:"votre rôle ne peut pas lire le dossier de triage de cette visite",
  billsWhy:"aucune lecture ne liste les factures et paiements d’un patient pour le rôle du médecin",number:"Numéro",docsTitle:"Documents rédigés",referralsTitle:"Orientations",docsHidden:"{n} de plus non affichés : confidentiels, ou non lus.",
  notAdmitted:"Non hospitalisé : cette visite n’a pas de lit.",
  actions:"Actions du dossier",vitalsAct:"Enregistrer les constantes",lab:"Demander une analyse",img:"Demander une imagerie",rx:"Prescrire",refer:"Orienter",follow:"Suivi",admit:"Admettre",
  more:"Plus pour ce patient",completeRecord:"Dossier du patient",sheetScope:"Les constantes et les notes sont celles de la visite du {d}. Les autres sections couvrent toutes les visites.",oneVisit:"cette visite",knownSince:"Connu depuis",lastVisitOf:"Dernière mention",consultationsTitle:"Consultations",visitsOf:"Visite",noPlacement:"Le service des lits n’a pas pu être lu.",
  triageAnswers:"Réponses du triage",qReason:"Pourquoi venez-vous aujourd’hui ?",qAssessment:"Évaluation de triage",qAddendum:"Ajout ultérieur",question:"Question posée au triage",answer:"Réponse",addDx:"Ajouter un diagnostic",addAllergy:"Ajouter une allergie",signSend:"Signer et envoyer à la pharmacie",addAmend:"Ajouter un amendement",
  result:"Résultat",preview:"Aperçu",dose:"Dose",howOften:"Fréquence",route:"Voie",orderedBy:"Prescrit par",verifiedBy:"Validé par",verifiedAt:"Validé",patient:"Patient",note:"Note",author:"Auteur",signedBy:"Signée par",
  order:"Demande",labTest:"Analyse de laboratoire",imaging:"Imagerie",blood:"Sang",rxOrder:"Prescrire / demander",issueDoc:"Délivrer un document",allergyPill:"Allergie",urgent:"Urgent",qr:"Code QR du patient (bracelet et carte)",
  allergyUnnamed:"Allergies enregistrées : ouvrir le dossier des allergies",critical:"Résultat critique",reportReady:"Compte rendu disponible",openReport:"Ouvrir le compte rendu",openResult:"Ouvrir le résultat",
  valueUnread:"Non lu",readMore:"Lire {n} de plus",moreNotes:"Cette visite a plus de notes que cette liste. Ouvrez les notes pour les voir toutes.",noteHidden:"Cette note n’a pas pu être lue, ou votre rôle ne peut pas la lire.",noResult:"Pas encore de résultat",mrn:"N° de dossier {m}",printOne:"Imprimer",flag:"Alerte",text:"Texte"},
} as const;

/** The drawn names of the "More for this patient" screens (2-doctor.html G.Consultations), where they differ from the catalog. */
const DRAWN_LABEL:Record<string,{en:string;fr:string}>={
 "M05-S05":{en:"Signed notes and amendments",fr:"Notes signées et amendements"},
 "M17-S01":{en:"Specialty worklist",fr:"Liste de la spécialité"},
 "M17-S02":{en:"Specialty enrolment",fr:"Inscription à la spécialité"},
 "M17-S03":{en:"Specialty overview",fr:"Vue de la spécialité"},
};

type Allergy={substance:string;reaction:string;status:string};
/** What a Preview shows: the rows of one result, medicine or note, and the screen that opens the original. */
type Shown={title:string;rows:[string,ReactNode][];open?:{screen:string;order?:string;label:string}}|{title:string;note:NoteRef;/** The visit the note belongs to, when it is not the visit of the page. */visit?:string}
 /** A laboratory order or an imaging request: the whole result is read, not one line of it. */
 |{title:string;result:{kind:"lab"|"imaging";id:string};open:{screen:string;order?:string;label:string}};
const NO_DOCUMENTS:never[]=[];
/** How many orders have their values or doses read at once; the rest are listed too, with a button that reads them. */
const READ_STEP=20;
/** Laboratory states in which a verified value can exist: also while another sample of the same order is still awaited. */
const LAB_WITH_VALUES=new Set(["ACCEPTED","COLLECTED","RECOLLECT_REQUIRED","RECEIVED","PROCESSED","VERIFIED"]);

export function PatientRecord({patientId,encounterId,lang,initialTab="summary"}:{patientId:string;encounterId?:string|null;lang:Lang;initialTab?:TabKey}){
 const t=T[lang],p=patientId.toLowerCase();
 const [tab,setTab]=useState<TabKey>(initialTab);
 const [detail,setDetail]=useState<string|null>(null);
 const former=useFormerCounts(patientId),tabs=former?[...TABS,FORMER_TAB]:TABS;
 const identity=usePatientIdentities([patientId])[patientId];
 const VIS=`/api/beds/proxy/encounter-worklist-chart/${p}`,MED=`/api/medication/proxy/patientOrders/${p}`,LAB=`/api/lab/proxy/patients/${p}/orders`,REF=`/api/referrals/proxy/page?limit=100&patient=${p}`,PDX=`/api/diagnoses/proxy/patient/${p}`;
 const IR=`/api/imaging/proxy/patients/${p}/requests`,IS=`/api/imaging/proxy/patients/${p}/results`;
 // The specialty clinics this patient is followed in (obstetrics, heart, dental ...), for staff who may read them.
 const SPE=useMayRead("specialty")?`/api/specialty/proxy/list?limit=100&patient=${p}`:null;
 // The documents written for this patient, over every visit: numbers and states here, the titles only once the tab is opened.
 const DOC=`${OWN_DOCUMENTS_API}?scope=numbers&patient=${p}&page=0&size=100`;
 const mayChild=useMayRead("maternity"),mayBills=useMayRead("billing");
 const mayFollowUp=useMayRead("programmeFollowUp"),mayRestricted=useMayRead("restrictedSpecialty");
 const base1=useReads([VIS,MED,LAB,REF,IR,IS,PDX,SPE,DOC]);
 const clinics=useParsed(base1,SPE,b=>Array.isArray(b)?(b as Row[]).filter(x=>str(x.patient_ref).toLowerCase()===p):null);
 const visits=useParsed(base1,VIS,b=>parseVisits(b,p));
 const e=(encounterId&&UUID.test(encounterId)?encounterId.toLowerCase():(visits.data?.find(v=>v.patientId===p)??visits.data?.[0])?.encounterId)??null;
 // REG-01: the visits of a record merged into this one are read under that record's id. New work never goes to such a visit: it takes one of this record.
 const ownerOf=(id:string|null)=>visits.data?.find(v=>v.encounterId===id)?.patientId??p;
 const owner=ownerOf(e),workVisit=owner===p?e:visits.data?.find(v=>v.patientId===p)?.encounterId??null;
 const base=e?`/api/clinical/longitudinal/${owner}/${e}/`:null;
 const NI=base&&base+"note-index?limit=50",PL=workVisit&&`/api/beds/proxy/placement/${workVisit}`;
 const obsUrls=base?VISIT_VITALS.map(([code])=>`${base}observations?code=${code}&limit=100`):[];
 const TR=e?`/api/clinical/triage/consultation/queue/encounter/${e}/triage`:null;
 const visit=useReads([NI||null,PL||null,TR,...obsUrls]);
 // The triage record of this visit (same per-visit read as QueueTriageRecord): why the patient came, the assessment and addenda as question and answer.
 const triage=useParsed(visit,TR,b=>{const v=b as {patientId?:unknown;arrivalReason?:unknown;narrative?:unknown;addenda?:unknown}|null;
  if(!v||typeof v!=="object")return null;
  if(typeof v.patientId==="string"&&v.patientId.toLowerCase()!==owner)return null;
  const rows:[string,string][]=[];
  if(typeof v.arrivalReason==="string"&&v.arrivalReason)rows.push([t.qReason,v.arrivalReason]);
  if(typeof v.narrative==="string"&&v.narrative)rows.push([t.qAssessment,v.narrative]);
  if(Array.isArray(v.addenda))v.addenda.filter((a):a is string=>typeof a==="string"&&!!a).forEach(a=>rows.push([t.qAddendum,a]));
  return rows;});
 // The drawn "Urgent" pill: the priority the nurse gave at triage of this visit.
 const urgent=useParsed(visit,TR,b=>{const v=b as {patientId?:unknown;priorityCode?:unknown}|null;
  return v&&typeof v==="object"&&(typeof v.patientId!=="string"||v.patientId.toLowerCase()===owner)?{yes:typeof v.priorityCode==="string"&&queueAcuity({priorityCode:v.priorityCode})==="urgent"}:null;}).data?.yes===true;
 const meds=useParsed(base1,MED,parseMeds),labs=useParsed(base1,LAB,parseLabOrders),notes=useParsed(visit,NI||null,parseNoteIndex),dx=useParsed(base1,PDX,parseDiagnoses);
 const imaging=(()=>{const a=base1[IR],b=base1[IS];return a?.phase==="ready"||b?.phase==="ready"?parseImaging(a?.body,b?.body,p):null;})();
 // Values and doses are read order by order from the services that own them; newest orders first, READ_STEP at a time.
 const [labUpTo,setLabUpTo]=useState(READ_STEP),[medUpTo,setMedUpTo]=useState(READ_STEP);
 const labRows=useMemo(()=>[...(labs.data??[])].sort((a,b)=>(Date.parse(b.at??"")||0)-(Date.parse(a.at??"")||0)),[labs.data]);
 const labValued=labRows.filter(o=>LAB_WITH_VALUES.has(o.status.toUpperCase()));
 const medRows=meds.data??[];
 const values=useReads([...labValued.slice(0,labUpTo).map(o=>`/api/lab/proxy/orders/${o.orderId}/results`),...medRows.slice(0,medUpTo).map(o=>`/api/medication/proxy/detail/${o.orderId}`)]);
 const staff=useStaffNames();
 const [shown,setShown]=useState<Shown|null>(null),[bloodForm,setBloodForm]=useState(false),blood=useModuleOn("M15");
 const referrals=useParsed(base1,REF,b=>{const l=listOf(b,["items","referrals"]);return l?l.filter(x=>(str(x.patient_ref)||str(x.patientRef)||str(x.patientId)).toLowerCase()===p):null;});
 const documents=useParsed(base1,DOC,parseOwnDocuments),docRows=(documents.data?.items??[]).filter(d=>d.patientId.toLowerCase()===p);
 const docTitles=useDocumentTitles(tab==="documents"?docRows:NO_DOCUMENTS);
 const place=useParsed(visit,PL||null,b=>b&&typeof b==="object"?b as Row:null);
 // "No known allergy" only when the service says a complete assessment found none (allergy-reading.mjs); the answer is kept with its patient.
 const [allergyRead,setAllergyRead]=useState<{of:string;value:AllergyReadingResult}|null>(null);
 useEffect(()=>{let live=true;setAllergyRead(null);void allergyCall<unknown>("GET","summary/"+p).then(res=>{if(!live)return;
  setAllergyRead({of:p,value:res.ok?readAllergySummary(res.data,p):{status:"unknown",why:res.status===403?"denied":"unread",active:[]}});});
  return()=>{live=false;};},[p]);
 const allergies:AllergyReadingResult=allergyRead?.of===p?allergyRead.value:{status:"unknown",why:"reading",active:[]};
 const vitals=vitalRows(visit,obsUrls);
 const vitalsPhase=obsUrls.length===0?"ready":obsUrls.some(u=>visit[u]?.phase==="reading"||!visit[u])?"reading":obsUrls.every(u=>visit[u]?.phase==="denied")?"denied":obsUrls.some(u=>visit[u]?.phase==="ready")?"ready":"failed";
 const sheet=useRef<HTMLDivElement>(null);
 const sidebar=useSidebarRoutes();
 const canOpen=(id:string)=>{try{return sidebar.includes(screenPath(id));}catch{return false;}};
 const moreCols=CONSULTATION_GROUPS.map(g=>({g,ids:g.ids.filter(canOpen)})).filter(c=>c.ids.length);
 const moreCount=moreCols.reduce((n,c)=>n+c.ids.length,0);

 const ph=(x:string)=>x==="reading"?t.reading:x==="denied"?t.denied:t.failed;
 const nc=(why:string)=><p className={r.notConnected}><CircleDashed aria-hidden="true"/>{t.nc.replace("{r}",why)}</p>;
 const table=(head:string[],body:ReactNode,empty:boolean)=>empty?<p className={r.state}>{t.none}</p>:<div className={r.tw}><table className="tb list-rows"><thead><tr>{head.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{body}</tbody></table></div>;
 const guard=(phase:string,ok:()=>ReactNode)=>phase==="ready"?ok():phase==="off"?<p className={r.state}>{t.noVisit}</p>:<p className={r.state}>{ph(phase)}</p>;
 const when=(at:string|null)=>at?showTime(at):"—";
 const name=patientLabel(identity,lang),facts=identity&&!identity.loading?rowFacts({administrativeSex:identity.sex??null,ageYears:identity.age,ageMonths:identity.ageMonths,ageEstimated:identity.ageEstimated},lang):"";
 // The problems of the patient over every visit, one line per illness with its dates; a ruled-out diagnosis is not a problem.
 const activeDx=activeProblems(dx.data??[]);
 const visitsList=visits.data??[];
 const words=(code:string)=>codeWords(code,lang);
 const preview=(s:Shown,what:string)=><button type="button" className="sm" aria-label={t.preview+": "+what} onClick={()=>setShown(s)}><Eye size={14} aria-hidden="true"/>{t.preview}</button>;
 /** One order's verified values: null while they are not read (yet), "failed" when the read was refused or failed. */
 const labValues=(id:string)=>{const s=values[`/api/lab/proxy/orders/${id}/results`];return !s||s.phase==="reading"?null:s.phase==="ready"?parseLabResults(s.body)??"failed" as const:"failed" as const;};
 const dosage=(id:string)=>{const s=values[`/api/medication/proxy/detail/${id}`];return !s||s.phase==="reading"?null:s.phase==="ready"?parseDosage(s.body)??"failed" as const:"failed" as const;};
 const readMore=(left:number,more:()=>void)=>left>0?<div className={r.acts}><button type="button" className="sm" onClick={more}><Plus size={14} aria-hidden="true"/>{t.readMore.replace("{n}",String(Math.min(left,READ_STEP)))}</button></div>:null;
 const allergyRows:Allergy[]=allergies.active.map(x=>({substance:allergyName(x)||"—",reaction:str(x.reactionText)||str(x.reaction),status:str(x.criticality)}));
 /** The state in words when no substance is listed: only an explicit, complete assessment may say "no known allergy". */
 const allergySaid=allergies.status==="none"?t.noKnown:allergies.status==="present"?t.allergyUnnamed:allergyGapWords(allergies.why,lang);
 const go=(screen:string)=>({screen,patient:patientId,encounter:workVisit});

 const visitsTable=(withView:boolean)=>guard(visits.phase,()=>table([t.date,t.stage,...(withView?[""]:[])],visitsList.map(v=><tr key={v.encounterId}><td>{when(v.startedAt)}</td><td>{v.stage?words(v.stage):"—"}</td>
  {withView&&<td><button type="button" className="sm" onClick={()=>setDetail(v.encounterId)}><Eye size={14} aria-hidden="true"/>{t.view}</button></td>}</tr>),!visitsList.length));
 // Signed notes newest first, then the ones not signed yet; a confidential note is never listed here.
 const noteRows=(notes.data??[]).filter(n=>!n.confidential).sort((a,b)=>(Date.parse(b.signedAt??"")||0)-(Date.parse(a.signedAt??"")||0));
 const content:Record<TabKey,()=>ReactNode>={
  summary:()=><>
   <p className={r.state}>{t.summaryFacts}</p>
   <dl className={r.dl}>
    <dt>{t.allergies}</dt><dd>{allergyRows.length?allergyRows.map(a=>a.substance).join("; "):allergies.status==="none"?allergySaid:<Tag tone={allergies.status==="present"?"urg":"warn"} icon={AlertTriangle}>{allergySaid}</Tag>}</dd>
    <dt>{t.activeDx}</dt><dd>{dx.phase==="ready"?activeDx.map(d=>d.display+(d.last?" ("+when(d.last)+")":"")).join("; ")||t.none:ph(dx.phase)}</dd>
    <dt>{t.latest}</dt><dd>{visits.phase==="ready"?(visitsList[0]?when(visitsList[0].startedAt)+" · "+(visitsList[0].stage?words(visitsList[0].stage):"—"):t.noVisit):ph(visits.phase)}</dd>
   </dl>

   <div className={r.acts} role="group" aria-label={t.actions}>
    <PatientTaskLink {...go("M05-S01")} className="sm p"><Stethoscope size={14} aria-hidden="true"/>{t.consult}</PatientTaskLink>
    <PatientTaskLink {...go("M06-S01")} className="sm"><HeartPulse size={14} aria-hidden="true"/>{t.vitalsAct}</PatientTaskLink>
    <PatientTaskLink {...go("M11-S02")} className="sm"><FlaskConical size={14} aria-hidden="true"/>{t.lab}</PatientTaskLink>
    <PatientTaskLink {...go("M12-S02")} className="sm"><Activity size={14} aria-hidden="true"/>{t.img}</PatientTaskLink>
    <PatientTaskLink {...go("M08-S03")} className="sm"><Pill size={14} aria-hidden="true"/>{t.rx}</PatientTaskLink>
    <PatientTaskLink {...go("M31-S04")} className="sm"><FileBadge size={14} aria-hidden="true"/>{t.issueDoc}</PatientTaskLink>
    <PatientTaskLink {...go("M16-S02")} className="sm"><ArrowRightLeft size={14} aria-hidden="true"/>{t.refer}</PatientTaskLink>
    <PatientTaskLink {...go("M02-S04")} query={{view:"book"}} className="sm"><ClipboardCheck size={14} aria-hidden="true"/>{t.follow}</PatientTaskLink>
    <PatientTaskLink {...go("M04-S03")} className="sm"><BedDouble size={14} aria-hidden="true"/>{t.admit}</PatientTaskLink>
   </div>
   {moreCount>0&&<details className={m.more} data-patient-more="">
    <summary>{t.more+" ("+moreCount+")"}</summary>
    <div className={m.moreGrid}>{moreCols.map(({g,ids})=><div key={g.en}><h3>{lang==="fr"?g.fr:g.en}</h3>
     <ul>{ids.map(id=><li key={id}><PatientTaskLink {...go(id)} className={m.otherLink}><ChevronRight aria-hidden="true"/>{DRAWN_LABEL[id]?.[lang]??screenLabel(id,lang)}</PatientTaskLink></li>)}</ul></div>)}</div>
   </details>}</>,
  // What the record has read already; the doses, the nursing care and the transfusions are read by the tab itself.
  timeline:()=><RecordTimeline patientId={p} lang={lang} visits={visitsList.map(v=>v.encounterId)} known={[
   {name:t.tabs.visits,phase:visits.phase,entries:visitsList.map(v=>({key:v.encounterId,at:v.startedAt,what:t.visitStarted,state:v.stage?words(v.stage):undefined}))},
   {name:t.activeDx,phase:dx.phase,entries:(dx.data??[]).map(d=>({key:d.id,at:d.recordedAt,what:(d.code?d.code+" ":"")+d.display,state:[d.status,d.certainty].filter(Boolean).map(words).join(" · "),by:d.recordedBy}))},
   {name:t.medicine,phase:meds.phase,entries:medRows.map(o=>({key:o.orderId,at:o.at,what:o.medication,state:o.status?words(o.status):undefined,by:o.prescriber}))},
   {name:t.labTest,phase:labs.phase,entries:labRows.map(o=>({key:o.orderId,at:o.at,what:o.tests,state:o.status?words(o.status):undefined,by:o.by}))},
   {name:t.imaging,phase:base1[IR]?.phase??"reading",entries:(imaging??[]).map(i=>({key:i.requestId,at:i.at??i.requestedAt,what:i.study,state:i.state?words(i.state):undefined,by:i.by??i.requestedBy}))},
   {name:t.tabs.notes,phase:e?notes.phase:"ready",entries:noteRows.map(n=>({key:n.id,at:n.signedAt,what:n.title||t.note,state:words(n.status),by:n.author}))}]}/>,
  triage:()=><><h2>{t.triageAnswers}</h2><div className={r.tw}><table className="tb list-rows"><thead><tr><th>{t.question}</th><th>{t.answer}</th></tr></thead><tbody>{triage.phase==="ready"&&triage.data?.length?triage.data.map(([q,a],i)=><tr key={i}><td>{q}</td><td>{a}</td></tr>):<tr><td colSpan={2}>—</td></tr>}</tbody></table></div>{triage.phase==="ready"?(triage.data?.length?null:<p className={r.state}>{t.none}</p>):triage.phase==="off"?<p className={r.state}>{t.noVisit}</p>:triage.phase==="denied"?nc(t.triageWhy):<p className={r.state}>{ph(triage.phase)}</p>}</>,
  consultations:()=>visitsTable(true),
  vitals:()=>e?guard(vitalsPhase,()=><>{table([t.time,t.temp,t.bp,t.pulse,t.spo2,t.weight],vitals.map((v:Record<string,string>)=><tr key={v.at}><td>{showTime(v.at)}</td><td>{v.temp||"—"}</td>
   <td>{v.sys||v.dia?(v.sys||"—")+"/"+(v.dia||"—"):"—"}</td><td>{v.pulse||"—"}</td><td>{v.spo2||"—"}</td><td>{v.weight||"—"}</td></tr>),!vitals.length&&obsUrls.every(u=>visit[u]?.phase==="ready"))}{obsUrls.some(u=>visit[u]?.phase!=="ready")&&<p className={r.state}>{t.failed}</p>}</>):<p className={r.state}>{t.noVisit}</p>,
  results:()=><>
   {guard(labs.phase,()=><>{table([t.test,t.result,t.date,t.status,""],labRows.flatMap(o=>{
     // One line per verified value; an order without one keeps its own line and says why there is no value.
     const v=LAB_WITH_VALUES.has(o.status.toUpperCase())?labValues(o.orderId):[],state=o.status?words(o.status):"—";
     const open={screen:"M11-S09",order:o.orderId,label:t.openResult};
     if(Array.isArray(v)&&v.length)return v.map((x,i)=>{const flag=/^CRITICAL/.test(x.interpretation),gap=criticalGap(x.raw,lang),said=x.raw.analyteCode?valueLine(x.raw,lang):{test:x.test,value:x.value,note:""};
      return <tr key={o.orderId+i} data-state={flag?"critical":undefined}><td>{said.test}</td><td data-critical={flag?"":undefined}>{flag?<Tag tone="crit" icon={AlertTriangle}>{said.value}</Tag>:said.value}{said.note&&<small><br/>{said.note}</small>}{gap&&<small><br/>{gap.words}</small>}</td><td>{when(x.at??o.at)}</td><td>{x.status?words(x.status):state}{o.unreleased&&<small data-not-released=""><br/>{NOT_RELEASED[lang]}</small>}</td>
       <td>{preview({title:o.tests,result:{kind:"lab",id:o.orderId},open},said.test+" "+said.value)}</td></tr>;});
     const said=v===null?(values[`/api/lab/proxy/orders/${o.orderId}/results`]?t.reading:t.valueUnread):v==="failed"?t.valueUnread:t.noResult;
     return [<tr key={o.orderId}><td>{o.tests}</td><td>{said}</td><td>{when(o.at)}</td><td>{state}</td>
      <td>{preview(LAB_WITH_VALUES.has(o.status.toUpperCase())?{title:o.tests,result:{kind:"lab",id:o.orderId},open}:{title:o.tests,rows:[[t.patient,name],[t.test,o.tests],[t.result,said],[t.status,state],[t.requested,when(o.at)],[t.orderedBy,o.by?staffName(staff,o.by,lang):"—"]],open},o.tests)}</td></tr>];}),!labRows.length)}
     {readMore(labValued.length-labUpTo,()=>setLabUpTo(n=>n+READ_STEP))}</>)}
   {base1[IR]&&base1[IS]&&(imaging?table([t.study,t.result,t.date,t.status,""],imaging.map(i=>{const state=i.state?words(i.state):"—",res=i.critical?t.critical:i.at?t.reportReady:t.noResult;
     return <tr key={i.requestId} data-state={i.critical?"critical":undefined}><td>{i.study}</td><td data-critical={i.critical?"":undefined}>{i.critical?<Tag tone="crit" icon={AlertTriangle}>{res}</Tag>:res}</td><td>{when(i.at??i.requestedAt)}</td><td>{state}</td>
      <td>{preview(i.at?{title:i.study,result:{kind:"imaging",id:i.requestId},open:{screen:"M12-S01",label:t.openReport}}:{title:i.study,rows:[[t.patient,name],[t.study,i.study],[t.result,res],[t.status,state],[t.requested,when(i.requestedAt)],[t.orderedBy,i.requestedBy?staffName(staff,i.requestedBy,lang):"—"],[t.verifiedAt,when(i.at)]],open:{screen:"M12-S01",label:t.openReport}},i.study)}</td></tr>;}),!imaging.length):<p className={r.state}>{ph(base1[IR].phase==="reading"?"reading":"failed")}</p>)}</>,
  orders:()=><>{guard(meds.phase,()=><>{table([t.medicine,t.dose,t.status,t.prescribedAt,""],medRows.map(o=>{const d=dosage(o.orderId),state=o.status?words(o.status):"—";
     const said=d===null?(values[`/api/medication/proxy/detail/${o.orderId}`]?t.reading:t.valueUnread):d==="failed"?t.valueUnread:[d.dose,d.frequency].filter(Boolean).join(" · ")||"—";
     return <tr key={o.orderId}><td>{o.medication}</td><td>{said}</td><td>{state}</td><td>{when(o.at)}</td>
      <td>{preview({title:o.medication,rows:[[t.patient,name],[t.medicine,o.medication],[t.dose,d&&d!=="failed"?d.dose||"—":said],[t.howOften,d&&d!=="failed"?d.frequency||"—":said],[t.route,d&&d!=="failed"?d.route||"—":said],[t.status,state],[t.prescribedAt,when(o.at)],[t.orderedBy,o.prescriber?staffName(staff,o.prescriber,lang):"—"]]},o.medication)}</td></tr>;}),!medRows.length)}
     {readMore(medRows.length-medUpTo,()=>setMedUpTo(n=>n+READ_STEP))}</>)}
   <h2>{t.order}</h2>
   <div className={r.acts} role="group" aria-label={t.order}>
    <PatientTaskLink {...go("M11-S02")} className="sm"><FlaskConical size={14} aria-hidden="true"/>{t.labTest}</PatientTaskLink>
    <PatientTaskLink {...go("M12-S02")} className="sm"><ScanLine size={14} aria-hidden="true"/>{t.imaging}</PatientTaskLink>
    {blood&&<button type="button" className="sm" onClick={()=>setBloodForm(true)}><Droplet size={14} aria-hidden="true"/>{t.blood}</button>}
   </div>
   <div className={r.acts}><PatientTaskLink {...go("M08-S03")} className="sm p"><Send size={14} aria-hidden="true"/>{t.signSend}</PatientTaskLink></div></>,
  problems:()=><>
   <h2>{t.allergies}</h2>
   {!allergyRows.length?(allergies.status==="none"?<p className={r.state}>{allergySaid}</p>:<Tag tone={allergies.status==="present"?"urg":"warn"} icon={AlertTriangle}>{allergySaid}</Tag>):table([t.allergy,t.reaction],allergyRows.map((a,i)=><tr key={i}><td>{a.substance}</td><td>{a.reaction||"—"}</td></tr>),false)}
   <h2>{t.activeDx}</h2>
   {guard(dx.phase,()=>table([t.problem,t.knownSince,t.lastVisitOf,t.status],activeDx.map(d=><tr key={d.id}><td>{(d.code?d.code+" ":"")+d.display}</td><td>{when(d.since)}</td><td>{when(d.last)}</td><td>{[d.status,d.certainty].filter(Boolean).map(words).join(" · ")}</td></tr>),!activeDx.length))}
   <div className={r.acts}>
    <PatientTaskLink {...go("M05-S03")} className="sm"><Plus size={14} aria-hidden="true"/>{t.addDx}</PatientTaskLink>
    <PatientTaskLink {...go("M07-S02")} className="sm"><Plus size={14} aria-hidden="true"/>{t.addAllergy}</PatientTaskLink>
   </div></>,
  notes:()=><>{e?guard(notes.phase,()=><>{table([t.date,t.note,t.author,t.status,""],noteRows.map(n=><tr key={n.id}><td>{when(n.signedAt)}</td><td>{n.title||"—"}</td><td>{n.author?staffName(staff,n.author,lang):"—"}</td><td>{words(n.status)}</td>
     <td>{preview({title:n.title||t.note,note:n},n.title||t.note)}</td></tr>),!noteRows.length)}{NI&&moreNotes(visit[NI]?.body)&&<p className={r.state}>{t.moreNotes}</p>}</>):<p className={r.state}>{t.noVisit}</p>}
   <div className={r.acts}><PatientTaskLink {...go("M05-S05")} className="sm"><FilePen size={14} aria-hidden="true"/>{t.addAmend}</PatientTaskLink></div></>,
  visits:()=><>{visitsTable(false)}
   {SPE&&<><h2>{lang==="fr"?"Suivi en spécialité":"Specialty follow-up"}</h2>
    {guard(clinics.phase,()=>table([lang==="fr"?"Spécialité":"Specialty",t.status,t.date,lang==="fr"?"Dernière entrée":"Last entry",lang==="fr"?"Prochain contrôle":"Next follow-up"],(clinics.data??[]).map(x=><tr key={str(x.id)}><td>{packageName(str(x.package_code),lang)}</td><td>{words(str(x.status))}</td><td>{str(x.episode_start)?showDate(Date.parse(str(x.episode_start)),lang):"—"}</td>
     <td>{str(x.last_entry_at)?showDate(Date.parse(str(x.last_entry_at)),lang)+(str(x.last_entry_kind)?" · "+words(str(x.last_entry_kind)):""):"—"}</td><td>{str(x.next_followup_due)||"—"}</td></tr>),!(clinics.data??[]).length))}</>}
   {/* The same words for every patient: they say what the reader may not see, never that something exists. */}
   {SPE&&!mayRestricted&&<p className={r.state}>{lang==="fr"?"Les spécialités que l’hôpital garde à part (la santé mentale, par défaut) ne sont pas affichées : votre poste n’a pas le droit de les lire (m17:restricted_specialty). Un administrateur peut donner ce droit à un poste, dans les profils de rôle de l’hôpital."
     :"The specialties the hospital keeps apart (mental health, by default) are not shown: your job does not have the right to read them (m17:restricted_specialty). An administrator can give this right to a job, in the role profiles of the hospital."}</p>}
   {mayFollowUp?<PatientFollowUp patientId={p} lang={lang}/>:<FollowUpRefused lang={lang}/>}</>,
  documents:()=><>
   <h2>{t.docsTitle}</h2>
   {/* A confidential document is never listed here; one whose title was not read is counted, never shown as if it were open to all. */}
   {guard(documents.phase,()=>{const seen=docRows.filter(d=>docTitles[d.noteId.toLowerCase()]?.confidential===false),left=(documents.data?.total??0)-seen.length;return <>
    {(seen.length>0||left<=0)&&table([t.number,t.title,t.date,t.status,""],seen.map(d=>{const title=noteTitle(docTitles[d.noteId.toLowerCase()].title,lang);return <tr key={d.noteId}><td className="tabular">{documentNo(d.documentNumber)}</td><td>{title}</td><td>{when(d.signedAt??d.writtenAt)}</td><td>{d.status?words(d.status):"—"}</td>
     <td>{preview({title,visit:d.encounterId.toLowerCase(),note:{id:d.noteId,status:d.status??"",title,confidential:false,author:null,signedAt:d.signedAt}},documentNo(d.documentNumber)+" "+title)}</td></tr>;}),!seen.length)}
    {left>0&&<p className={r.state}>{t.docsHidden.replace("{n}",String(left))}</p>}</>;})}
   <h2>{t.referralsTitle}</h2>
   {guard(referrals.phase,()=>table([t.urgency,t.side,t.status,t.updated],(referrals.data??[]).map((x,i)=><tr key={i}><td>{str(x.urgency)?plainCode(str(x.urgency).toUpperCase(),lang):"—"}</td><td>{(str(x.owner_side)||str(x.ownerSide))?words(str(x.owner_side)||str(x.ownerSide)):"—"}</td><td>{str(x.status)?words(str(x.status)):"—"}</td>
    <td>{when(timeOf(x,["updated_at","updatedAt","created_at","createdAt"]))}</td></tr>),!(referrals.data??[]).length))}</>,
  admission:()=><>
   {!workVisit?<p className={r.state}>{t.noVisit}</p>:place.phase==="ready"&&place.data&&(str(place.data.ward)||str(place.data.bed))?<dl className={r.dl}><dt>{t.ward}</dt><dd>{str(place.data.ward)||"—"}</dd><dt>{t.bed}</dt><dd>{str(place.data.bed)?<BedMark/>:null}{str(place.data.bed)||"—"}</dd></dl>
    :place.phase==="failed"?<p className={r.state}>{t.noPlacement}</p>:place.phase==="reading"?<p className={r.state}>{t.reading}</p>:<p className={r.state}>{t.notAdmitted}</p>}
   <div className={r.acts}>
    <PatientTaskLink {...go("M04-S08")} className="sm"><BedDouble size={14} aria-hidden="true"/>{t.wardRound}</PatientTaskLink>
    <PatientTaskLink {...go("M04-S03")} className="sm"><ArrowRightLeft size={14} aria-hidden="true"/>{t.transfer}</PatientTaskLink>
   </div></>,
  bills:()=>nc(t.billsWhy),
  former:()=>former?<FormerPatientRecords patientId={patientId} counts={former} lang={lang}/>:<p className={r.state}>{t.reading}</p>,
 };
 const move=(i:number)=>{const k=tabs[(i+tabs.length)%tabs.length].key;setTab(k);document.getElementById("pr-tab-"+k)?.focus();};

 // The same code as the wristband and the patient card: an identifier only, never a name.
 const qr=useMemo(()=>{const payload=patientQrPayload(patientId);if(!payload)return null;const c=qrcode(0,"M");c.addData(payload);c.make();return c.createDataURL(3,0);},[patientId]);
 const allergyPill=allergyRows.length?<Tag tone="urg" icon={AlertTriangle}>{t.allergyPill+": "+allergyRows.map(a=>a.substance+(a.reaction?" — "+a.reaction:"")).join("; ")}</Tag>
  :allergies.status==="none"?<Tag tone="ok" icon={ShieldCheck}>{allergySaid}</Tag>:<Tag tone={allergies.status==="present"?"urg":"warn"} icon={AlertTriangle}>{allergySaid}</Tag>;

 if(detail)return <ConsultationRecord patientId={ownerOf(detail)} encounterId={detail} lang={lang} onBack={()=>setDetail(null)}/>;
 const print=()=>{if(!sheet.current)return;const warnings:string[]=[],sections=sectionsOf(sheet.current,warnings);
  printDocument({kind:"document",title:t.completeRecord,date:showDate(Date.now(),lang),sections,warnings,record:{kind:"PATIENT_RECORD",ref:p},
   subject:[[t.patient,name],[t.mrn.replace("{m}","").replace(/[\s:]+$/,""),recordNumber(patientId)??"—"],...(facts?[[lang==="fr"?"Sexe, âge":"Sex, age",facts] as [string,string]]:[]),[t.allergies,{text:allergyRows.length?allergyRows.map(a=>a.substance+(a.reaction?" — "+a.reaction:"")).join("; "):allergySaid,alert:allergies.status!=="none"}]]},lang);};
 return <Dw2 className={cx.root}><div className={r.mv} data-patient-record="">
  <div className={r.box+" "+r.top}>
   <div><h1>{name}</h1><div className="g">{[facts,t.mrn.replace("{m}",recordNumber(patientId)??"—"),t.record].filter(Boolean).join(" · ")}</div></div>
   {allergyPill}{urgent&&<Tag tone="urg">{t.urgent}</Tag>}
   {/* eslint-disable-next-line @next/next/no-img-element -- a generated data URL, nothing to optimise */}
   {qr&&<img className={r.qr} src={qr} alt={t.qr} title={t.qr} width={56} height={56}/>}
   <div className={r.acts} role="group" aria-label={t.actions}>
    <PatientTaskLink {...go("M05-S01")} className={"sm p "+cx.consult}><Stethoscope size={16} aria-hidden="true"/>{t.consult}</PatientTaskLink>
    <button type="button" className="sm" onClick={()=>setTab("orders")}><Pill size={16} aria-hidden="true"/>{t.rxOrder}</button>
    <PatientTaskLink {...go("M31-S04")} className="sm"><FileBadge size={16} aria-hidden="true"/>{t.issueDoc}</PatientTaskLink>
    <PatientTaskLink {...go("M16-S02")} className="sm"><ArrowRightLeft size={16} aria-hidden="true"/>{t.refer}</PatientTaskLink>
    <PatientTaskLink {...go("M04-S03")} className="sm"><BedDouble size={16} aria-hidden="true"/>{t.admit}</PatientTaskLink>
    <button type="button" className="sm" onClick={print}><Printer size={16} aria-hidden="true"/>{t.print}</button></div>
  </div>
  <div role="tablist" aria-label={t.tablist} className={r.tabs}>{tabs.map(({key,icon:I},i)=><button key={key} id={"pr-tab-"+key} type="button" role="tab" aria-selected={tab===key} aria-controls="pr-panel"
   tabIndex={tab===key?0:-1} className={r.tab} onClick={()=>setTab(key)} onKeyDown={ev=>{if(ev.key==="ArrowRight"){ev.preventDefault();move(i+1);}else if(ev.key==="ArrowLeft"){ev.preventDefault();move(i-1);}}}><I aria-hidden="true"/>{t.tabs[key]}</button>)}</div>
  <section id="pr-panel" role="tabpanel" aria-labelledby={"pr-tab-"+tab} className={r.box}>{content[tab]()}
   {/* Vaccines and growth of a child, with the right of the maternity records; on the screen only, it has its own printout. */}
   {tab==="bills"&&mayBills&&former&&<FormerPayments patientId={p} lang={lang}/>}
   {tab==="vitals"&&mayChild&&<details className={m.more}><summary>{lang==="fr"?"Vaccins et croissance de l’enfant":"Child vaccines and growth"}</summary><ChildHealth patientId={p} lang={lang}/></details>}</section>
  <div ref={sheet} className={r.sheet+" "+r.off} aria-hidden="true">
   <h2 data-no-print="">{t.completeRecord}</h2><p data-no-print="">{name}{facts?" · "+facts:""} · {showDate(Date.now(),lang)}</p>
   {/* Problems, orders, results, visits and referrals are the patient's; vital signs and notes are those of one visit, and the paper says which. */}
   <p>{!e?t.noVisit:t.sheetScope.replace("{d}",(()=>{const v=visitsList.find(x=>x.encounterId===e);return v?.startedAt?showDate(v.startedAt,lang):"—";})())}</p>
   {(["problems","vitals","orders","results","notes","visits","documents","bills"] as TabKey[]).map(k=><Fragment key={k}><h3>{t.tabs[k]}{e&&(k==="vitals"||k==="notes")?" ("+t.oneVisit+")":""}</h3>{content[k]()}</Fragment>)}
  </div>
 </div>
 {shown&&"result" in shown&&<ResultPreview key={shown.result.id} lang={lang} kind={shown.result.kind} id={shown.result.id} name={shown.title} who={identity} patientId={patientId} onClose={()=>setShown(null)}
  open={<PatientTaskLink {...go(shown.open.screen)} order={shown.open.order} className="sm"><Eye size={16} aria-hidden="true"/>{shown.open.label}</PatientTaskLink>}/>}
 {shown&&!("result" in shown)&&<PreviewDrawer key={shown.title} shown={shown} base={"visit" in shown&&shown.visit?`/api/clinical/longitudinal/${p}/${shown.visit}/`:base} readOnly={!("visit" in shown&&shown.visit)&&owner!==p} name={name} lang={lang} t={t} staff={staff} go={"visit" in shown&&shown.visit?s=>({...go(s),encounter:shown.visit??workVisit}):go} onClose={()=>setShown(null)}/>}
 {/* The same blood request form as Orders & prescriptions, for this patient only. */}
 {bloodForm&&<TransfusionRequestDrawer lang={lang} onClose={()=>setBloodForm(false)} patients={[{id:p,label:name}]}/>}
 </Dw2>;
}

/** The drawn Preview: what the record holds about one result, medicine or note, with Print and the way to the original. A note's text is read only when it is previewed. */
function PreviewDrawer({shown,base,readOnly,name,lang,t,staff,go,onClose}:{shown:Exclude<Shown,{result:unknown}>;base:string|null;/** The visit belongs to a record that was merged into this one: its notes are read here, not opened in the editor. */readOnly:boolean;name:string;lang:Lang;t:(typeof T)[Lang];staff:ReturnType<typeof useStaffNames>;
 go:(screen:string)=>{screen:string;patient:string;encounter:string|null};onClose:()=>void}){
 const url="note" in shown&&base?`${base}notes/${shown.note.id}`:null;
 const reads=useReads([url]),note=useParsed(reads,url,parseNote);
 const body=note.phase==="ready"?note.data:null;
 // What was written stands under its own heading on the paper.
 const written:[string,ReactNode][]=body?Object.keys(body.sections).length?Object.entries(body.sections).map(([k,v])=>[k.replace(/[_-]+/g," ").replace(/^./,c=>c.toUpperCase()),v] as [string,ReactNode]):[[t.text,body.body||"—"] as [string,ReactNode]]:[];
 const rows:[string,ReactNode][]="note" in shown?[[t.patient,name],[t.note,shown.note.title||"—"],[t.author,shown.note.author??body?.author?staffName(staff,shown.note.author??body?.author,lang):"—"],
   ...(body?.signer?[[t.signedBy,staffName(staff,body.signer,lang)] as [string,ReactNode]]:[]),[t.date,(body?.signedAt??shown.note.signedAt)?showTime((body?.signedAt??shown.note.signedAt)!):"—"],[t.status,codeWords(shown.note.status,lang)],...written]:shown.rows;
 const ready=!("note" in shown)||note.phase==="ready",open="note" in shown?readOnly?undefined:{screen:"M05-S05",order:undefined,label:t.view}:shown.open;
 const print=()=>{const n="note" in shown?shown.note:null,said=(v:ReactNode)=>typeof v==="string"||typeof v==="number"?String(v):"—",plain=rows.filter(x=>!written.includes(x)&&x[0]!==t.patient);
  printDocument({kind:"document",title:shown.title,subject:[[t.patient,name]],record:{kind:n?"CLINICAL_DOCUMENT":"RECORD_PREVIEW",ref:n?.id??null,title:shown.title},warnings:n?.confidential?[lang==="fr"?"Confidentiel":"Confidential"]:undefined,
   sections:[{type:"facts",rows:plain.map(([k,v]):[string,string]=>[k,said(v)])},...written.map(([title,v])=>({type:"text" as const,title,text:said(v)}))]},lang);};
 return <Drawer title={t.preview+" · "+shown.title} onClose={onClose} width={560} lang={lang}>
  <h3>{shown.title}</h3><Detail rows={rows} lang={lang}/>
  {!ready&&<p role="status" className={r.state}>{note.phase==="reading"?t.reading:t.noteHidden}</p>}
  <Acts>
   <Btn primary icon={Printer} busy={!ready} onClick={print}>{t.printOne}</Btn>
   {open&&<PatientTaskLink {...go(open.screen)} order={open.order} note={"note" in shown?shown.note.id:undefined} className="sm"><Eye size={16} aria-hidden="true"/>{open.label}</PatientTaskLink>}
  </Acts>
 </Drawer>;
}
export default PatientRecord;
