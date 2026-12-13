"use client";
/**
 * Patient queue, exactly as drawn (2-doctor.html, menu "Patient queue", generic page with the g4 head, 13 Dec 2026): the head "Patient queue"
 * with "Triage queue · Patients waiting after triage, most urgent first" and the day chip; the six screen tabs; the "Triage queue (n)" list
 * (Patient, Reason for visit, Waiting, Acuity, Action: Attend) and the three charts.
 *
 * The list is the doctor's consultation queue (ConsultationQueue, variant "page": the same read and the same queue commands as the home,
 * Attend is the queue's START with its command id). The five other screens are the drawing's generic screens (GenericDrawn): Queue and handover
 * lists the same queue read (Patient, With: who started the visit, Service, State); Encounter worklist lists the visits the doctor is
 * responsible for (/api/beds/proxy/encounter-worklist-mine); Open hands the patient to the consultation. The three intake and triage forms
 * are drawn, their commands not wired (listed in FILES.md).
 */
import {useState} from "react";
import {BarChart3,ClipboardPlus,ListChecks,PieChart,TriangleAlert,User,Users} from "lucide-react";
import {ConsultationQueue,type QueueRead} from "../../../triage/ConsultationQueue";
import {queueAcuity} from "../../../../lib/dashboards/doctor.mjs";
import {patientLabel} from "../../../shared-pickers/pickers";
import {QUEUE_API} from "../../../../lib/consultation/queue-client";
import {parseQueue,type QueueTicket} from "../../../../lib/dashboards/doctor.mjs";
import {showTime} from "../../../../lib/facility-profile";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {usePatientIdentities} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {useJsonRead} from "../DrawnMore";
import {GenericDrawn,type GenericScreen} from "./GenericDrawn";
import {Bars,Chart,Charts,Ic,Page,PatientWho,Pill,Ring,cx,matches,useLang,type Lang} from "./Kit";
import {ArrowRight} from "lucide-react";

const TEXT={
 en:{open:"Open",waitingW:"Waiting",calledW:"Called",withDoctor:"With doctor",active:"Admitted",planned:"Discharge planned",queueWhat:"the consultation queue",visitsWhat:"your visits",
  noService:"Not sent by the queue",charts:"Queue charts",minutes:"Waiting minutes by patient",acuity:"Acuity of those waiting",sex:"Waiting by sex",urgent:"Urgent",routine:"Routine",female:"Female",male:"Male",notRecorded:"Not recorded",waiting:"waiting"},
 fr:{open:"Ouvrir",waitingW:"En attente",calledW:"Appelé",withDoctor:"Avec le médecin",active:"Hospitalisé",planned:"Sortie prévue",queueWhat:"la file de consultation",visitsWhat:"vos visites",
  noService:"Non envoyé par la file",charts:"Graphiques de la file",minutes:"Minutes d’attente par patient",acuity:"Gravité des patients en attente",sex:"Patients en attente par sexe",urgent:"Urgent",routine:"Routine",female:"Femme",male:"Homme",notRecorded:"Non renseigné",waiting:"en attente"},
} as const;
/** G["Patient queue"] of the drawing, in the drawn order. */
export const PATIENT_QUEUE_SCREENS:readonly GenericScreen[]=[
 {en:"Triage queue",fr:"File de triage",lineEn:"Patients waiting after triage, most urgent first",lineFr:"Patients en attente après le triage, les plus urgents d’abord",icon:ClipboardPlus},
 {en:"Queue and handover",fr:"File et transmission",lineEn:"Move a patient to another clinician or service",lineFr:"Confier un patient à un autre soignant ou service",icon:User,list:{actionEn:"Open",actionFr:"Ouvrir",cols:[{en:"Patient",fr:"Patient"},{en:"With",fr:"Avec"},{en:"Service",fr:"Service"},{en:"State",fr:"État"}]}},
 {en:"Encounter worklist",fr:"Liste des séjours",lineEn:"Open visits you are responsible for",lineFr:"Les visites ouvertes dont vous êtes responsable",icon:User,list:{actionEn:"Open",actionFr:"Ouvrir",cols:[{en:"Patient",fr:"Patient"},{en:"Visit",fr:"Visite"},{en:"Started",fr:"Début"},{en:"State",fr:"État"}]}},
 {en:"Emergency intake",fr:"Accueil des urgences",lineEn:"Register an arrival that cannot wait",lineFr:"Enregistrer une arrivée qui ne peut pas attendre",icon:TriangleAlert,form:{submitEn:"Register arrival",submitFr:"Enregistrer l’arrivée",fields:[
  {en:"Patient name or MRN",fr:"Nom du patient ou n° de dossier"},{en:"Arrival mode",fr:"Mode d’arrivée",options:["Walk-in","Ambulance","Referred"]},{en:"Main complaint",fr:"Plainte principale",area:true},{en:"Immediate danger signs",fr:"Signes de danger immédiat",area:true},{en:"Priority",fr:"Priorité",options:["Urgent","STAT"]}]}},
 {en:"Triage assessment",fr:"Évaluation de triage",lineEn:"Vital signs, questions asked and acuity",lineFr:"Constantes, questions posées et gravité",icon:ClipboardPlus,form:{submitEn:"Save triage",submitFr:"Enregistrer le triage",fields:[
  {en:"Patient",fr:"Patient"},{en:"Main complaint",fr:"Plainte principale"},{en:"Temperature (°C)",fr:"Température (°C)"},{en:"Blood pressure",fr:"Tension artérielle"},{en:"Pulse",fr:"Pouls"},{en:"Respiratory rate",fr:"Fréquence respiratoire"},
  {en:"SpO₂ (%)",fr:"SpO₂ (%)"},{en:"Pain (0–10)",fr:"Douleur (0–10)"},{en:"Triage notes and answers",fr:"Notes et réponses du triage",area:true},{en:"Acuity",fr:"Gravité",options:["Routine","Urgent","STAT"]}]}},
 {en:"Triage reassessment",fr:"Réévaluation de triage",lineEn:"Repeat triage for a patient still waiting",lineFr:"Refaire le triage d’un patient qui attend encore",icon:ClipboardPlus,form:{submitEn:"Save reassessment",submitFr:"Enregistrer la réévaluation",fields:[
  {en:"Patient",fr:"Patient"},{en:"What changed",fr:"Ce qui a changé",area:true},{en:"Temperature (°C)",fr:"Température (°C)"},{en:"Blood pressure",fr:"Tension artérielle"},{en:"Pulse",fr:"Pouls"},{en:"New acuity",fr:"Nouvelle gravité",options:["Routine","Urgent","STAT"]}]}},
];
type Visit={encounterId:string;patientId:string;stage:string;kind:string;startedAt:string|null};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function parseVisits(body:unknown):Visit[]|null{
 const items=body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null;
 if(!items)return null;
 return (items.filter(r=>!!r&&typeof r==="object") as Record<string,unknown>[]).filter(r=>UUID.test(String(r.encounterId))&&UUID.test(String(r.patientId)))
  .map(r=>({encounterId:String(r.encounterId).toLowerCase(),patientId:String(r.patientId).toLowerCase(),stage:String(r.stage??""),kind:typeof r.kind==="string"?r.kind:"",startedAt:typeof r.startedAt==="string"?r.startedAt:null}));
}
const KIND={en:{OUTPATIENT:"Outpatient",INPATIENT:"Inpatient",EMERGENCY:"Emergency"},fr:{OUTPATIENT:"Consultation externe",INPATIENT:"Hospitalisation",EMERGENCY:"Urgence"}} as const;
const sexOf=(v:string|null|undefined)=>{const x=(v??"").toLowerCase();return x==="female"||x==="f"?"female":x==="male"||x==="m"?"male":null;};

export function DoctorPatientQueue({lang:asked,initialSub=0}:{lang?:Lang;initialSub?:number}){
 const lang=useLang(asked),t=TEXT[lang];
 const [sub,setSub]=useState(initialSub);
 const [read,setRead]=useState<QueueRead|null>(null);
 const waiting=(read?.state==="ready"?read.entries:[]).filter(e=>e.state==="WAITING"||e.state==="CALLED");
 const first=(id:string)=>{const n=read?.names[id]?.name;return n?n.split(/\s+/)[0]:patientLabel(undefined,lang);};
 const urgent=waiting.filter(e=>queueAcuity(e)==="urgent").length;
 const bySex={female:0,male:0,none:0};for(const e of waiting)bySex[sexOf(e.administrativeSex)??"none"]++;
 const queue=useJsonRead<QueueTicket[]>(sub===1?QUEUE_API:null,parseQueue);
 const visits=useJsonRead<Visit[]>(sub===2?"/api/beds/proxy/encounter-worklist-mine":null,parseVisits);
 const staff=useStaffDirectory();
 const who=usePatientIdentities([...(queue.data??[]).map(e=>e.patientId),...(visits.data??[]).map(v=>v.patientId)]);
 const open=(patient:string,encounter:string|null)=><span data-row-actions=""><PatientTaskLink screen="M05-S01" patient={patient} encounter={encounter} className={cx.sm+" "+cx.p}><Ic icon={ArrowRight}/>{t.open}</PatientTaskLink></span>;
 const state=(x:string)=>x==="WAITING"?<Pill tone="warn">{t.waitingW}</Pill>:x==="CALLED"?<Pill tone="rou">{t.calledW}</Pill>:x==="IN_CONSULTATION"?<Pill tone="ok">{t.withDoctor}</Pill>
  :x==="ACTIVE"?<Pill tone="rou">{t.active}</Pill>:x==="DISCHARGE_PLANNED"?<Pill tone="warn">{t.planned}</Pill>:<span aria-hidden="true">—</span>;
 const wired={
  1:(q:string)=>({phase:queue.phase,what:t.queueWhat,rows:(queue.data??[]).filter(e=>matches(q,who[e.patientId]?.name)).map(e=><tr key={e.entryId}>
   <td><PatientWho who={who[e.patientId]} lang={lang}/></td><td>{e.startedBy?staff.find(e.startedBy)?.displayName??"—":"—"}</td>
   <td><span aria-hidden="true">—</span><span className={cx.why}>{t.noService}</span></td><td>{state(e.state)}</td><td>{open(e.patientId,e.encounterId)}</td></tr>)}),
  2:(q:string)=>({phase:visits.phase,what:t.visitsWhat,rows:(visits.data??[]).filter(v=>matches(q,who[v.patientId]?.name)).map(v=><tr key={v.encounterId}>
   <td><PatientWho who={who[v.patientId]} lang={lang}/></td><td>{KIND[lang][v.kind.toUpperCase() as keyof typeof KIND.en]??"—"}</td><td>{v.startedAt?showTime(v.startedAt):"—"}</td><td>{state(v.stage)}</td><td>{open(v.patientId,v.encounterId)}</td></tr>)}),
 };
 return <Page data-drawn-doctor="patient-queue">
  <GenericDrawn item={{en:"Patient queue",fr:"File des patients"}} icon={Users} screens={PATIENT_QUEUE_SCREENS} sub={sub} onSub={setSub} lang={lang} wired={wired}>
   <ConsultationQueue lang={lang} variant="page" onRead={setRead}/>
  </GenericDrawn>
  {sub===0&&read?.state==="ready"&&<Charts label={t.charts}>
   <Chart icon={BarChart3} title={t.minutes}><Bars label={t.minutes} rows={waiting.filter(e=>Number.isFinite(e.waitedMinutes)).map(e=>({key:e.entryId,label:first(e.patientId),value:Number(e.waitedMinutes),tone:"blue" as const}))}/></Chart>
   <Chart icon={PieChart} title={t.acuity}><Ring word={t.waiting} label={t.acuity} rows={[{key:"urgent",label:t.urgent,value:urgent,tone:"red"},{key:"routine",label:t.routine,value:waiting.length-urgent,tone:"blue"}]}/></Chart>
   <Chart icon={ListChecks} title={t.sex}><Ring word={t.waiting} label={t.sex} rows={[{key:"female",label:t.female,value:bySex.female,tone:"navy"},{key:"male",label:t.male,value:bySex.male,tone:"blue"},
    ...(bySex.none?[{key:"none",label:t.notRecorded,value:bySex.none,tone:"amber" as const}]:[])]}/></Chart>
  </Charts>}
  <div className={cx.end}/>
 </Page>;
}
export default DoctorPatientQueue;
