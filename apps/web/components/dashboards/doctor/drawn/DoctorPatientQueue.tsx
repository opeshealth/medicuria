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
 * are DoctorTriageForms.tsx, wired to the M03 intake and triage commands the nurse screens use.
 */
import {useState} from "react";
import {BarChart3,ClipboardPlus,PieChart,TriangleAlert,User,Users} from "lucide-react";
import {ConsultationQueue,type QueueRead} from "../../../triage/ConsultationQueue";
import {queueAcuity} from "../../../../lib/dashboards/doctor.mjs";
import {patientLabel} from "../../../shared-pickers/pickers";
import {QUEUE_API,postQueueAction} from "../../../../lib/consultation/queue-client";
import {queueCommand,sendQueueCommand,type QueueCommand} from "../../../../lib/consultation/queue-commands.mjs";
import {parseQueue,type QueueTicket} from "../../../../lib/dashboards/doctor.mjs";
import {showTime} from "../../../../lib/facility-profile";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {usePatientIdentities} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {CONSULT_PRESS} from "../../../encounters/consult-press";
import {useJsonRead} from "../DrawnMore";
import {QueueTriageRecord} from "../../../triage/QueueTriageRecord";
import {GenericDrawn,type GenericScreen} from "./GenericDrawn";
import {EmergencyIntakeDrawn,TriageAssessmentDrawn,TriageReassessmentDrawn} from "./DoctorTriageForms";
import {sameNames} from "../../../../lib/registry/same-name";
import {SameNameNote} from "../../kit";
import {Acts,Btn,Drawer,Bars,Chart,Charts,Ic,Page,PatientWho,Pill,Ring,cx,matches,useLang,type Lang} from "./Kit";
import {ArrowRight,ClipboardList,MoreHorizontal,Stethoscope,UserRoundX,ArrowRightLeft} from "lucide-react";

const TEXT={
 en:{open:"Open",waitingW:"Waiting",calledW:"Called",withDoctor:"With doctor",active:"Admitted",planned:"Discharge planned",queueWhat:"the consultation queue",visitsWhat:"your visits",
  noService:"Not sent by the queue",charts:"Queue charts",minutes:"Waiting minutes by patient",acuity:"Acuity of those waiting",urgent:"Urgent",routine:"Routine",waiting:"waiting",more:"More",triageSummary:"View triage summary",handTo:"Hand over to a colleague",dna:"Mark as did not attend",
  triageNc:"Open the patient from the queue list to read the triage answers.",dnaNc:"Choose the patient in the Queue and handover list to mark them as not attended.",dnaReason:"Did not attend",dnaDone:"Recorded: the patient has left the queue as did not attend.",dnaStale:"The ticket changed. The list was read again; try once more.",dnaNo:"Not recorded. Only the clinician at this point or the queue manager can do this.",dnaLost:"No answer from the service. Press again to send the same request."},
 fr:{open:"Ouvrir",waitingW:"En attente",calledW:"Appelé",withDoctor:"Chez le médecin",active:"Hospitalisé",planned:"Sortie prévue",queueWhat:"la file de consultation",visitsWhat:"vos visites",
  noService:"Non envoyé par la file",charts:"Graphiques de la file",minutes:"Minutes d’attente par patient",acuity:"Priorité des patients en attente",urgent:"Urgent",routine:"Normal",waiting:"en attente",more:"Plus",triageSummary:"Voir le tri",handTo:"Transférer à un collègue",dna:"Marquer absent",
  triageNc:"Ouvrez le patient depuis la liste de la file pour lire les réponses du tri.",dnaNc:"Choisissez le patient dans la liste File et transmission pour le marquer absent.",dnaReason:"Absent à l’appel",dnaDone:"Enregistré : le patient a quitté la file comme absent.",dnaStale:"Le ticket a changé. La liste a été relue ; réessayez.",dnaNo:"Non enregistré. Seul le soignant de ce point ou le gestionnaire de la file peut le faire.",dnaLost:"Pas de réponse du service. Appuyez encore pour renvoyer la même demande."},
} as const;
/** G["Patient queue"] of the drawing, in the drawn order. */
export const PATIENT_QUEUE_SCREENS:readonly GenericScreen[]=[
 {en:"Triage queue",fr:"File de triage",lineEn:"Patients waiting after triage, most urgent first",lineFr:"Patients en attente après le triage, les plus urgents d’abord",icon:ClipboardPlus},
 {en:"Queue and handover",fr:"File et transmission",lineEn:"Move a patient to another clinician or service",lineFr:"Confier un patient à un autre soignant ou service",icon:User,list:{actionEn:"Open",actionFr:"Ouvrir",cols:[{en:"Patient",fr:"Patient"},{en:"With",fr:"Avec"},{en:"Service",fr:"Service"},{en:"State",fr:"État"}]}},
 {en:"Encounter worklist",fr:"Liste des consultations",lineEn:"Open visits you are responsible for",lineFr:"Les visites ouvertes dont vous êtes responsable",icon:User,list:{actionEn:"Open",actionFr:"Ouvrir",cols:[{en:"Patient",fr:"Patient"},{en:"Visit",fr:"Visite"},{en:"Started",fr:"Début"},{en:"State",fr:"État"}]}},
 {en:"Emergency intake",fr:"Admission en urgence",lineEn:"Register an arrival that cannot wait",lineFr:"Enregistrer une arrivée qui ne peut pas attendre",icon:TriangleAlert},
 {en:"Triage assessment",fr:"Évaluation de triage",lineEn:"Vital signs, questions asked and acuity",lineFr:"Constantes, questions posées et gravité",icon:ClipboardPlus},
 {en:"Triage reassessment",fr:"Réévaluation du triage",lineEn:"Repeat triage for a patient still waiting",lineFr:"Refaire le triage d’un patient qui attend encore",icon:ClipboardPlus},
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

export function DoctorPatientQueue({lang:asked,initialSub=0}:{lang?:Lang;initialSub?:number}){
 const lang=useLang(asked),t=TEXT[lang];
 const [sub,setSub]=useState(initialSub);
 const [read,setRead]=useState<QueueRead|null>(null);
 const waiting=(read?.state==="ready"?read.entries:[]).filter(e=>e.state==="WAITING"||e.state==="CALLED");
 const first=(id:string)=>{const n=read?.names[id]?.name;return n?n.split(/\s+/)[0]:patientLabel(undefined,lang);};
 const urgent=waiting.filter(e=>queueAcuity(e)==="urgent").length;
 const [again,setAgain]=useState(0);
 const queue=useJsonRead<QueueTicket[]>(sub===1?QUEUE_API:null,parseQueue,again);
 const visits=useJsonRead<Visit[]>(sub===2?"/api/beds/proxy/encounter-worklist-mine":null,parseVisits);
 const staff=useStaffDirectory();
 const who=usePatientIdentities([...(queue.data??[]).map(e=>e.patientId),...(visits.data??[]).map(v=>v.patientId)]);
 // HAZ-24: two people of the same name in one of these lists are both marked.
 const sameQueue=sameNames((queue.data??[]).map(e=>e.patientId),id=>who[id]),sameVisits=sameNames((visits.data??[]).map(v=>v.patientId),id=>who[id]);
 const [more,setMore]=useState<{patient:string;entryId?:string;encounterId?:string|null;entry?:QueueTicket}|null>(null);
 const [dna,setDna]=useState<{busy:boolean;said:string|null;kept:QueueCommand|null}>({busy:false,said:null,kept:null});
 /** Did not attend: the queue's REMOVE with the reason "Did not attend" (clinical-core ConsultationJdbc.act: audited, idempotent by command id). */
 const markDna=async()=>{
  const e=more?.entry;if(!e||dna.busy)return;
  const command=dna.kept&&dna.kept.entryId===e.entryId&&dna.kept.body.expectedRevision===e.revision?dna.kept:queueCommand(e,"REMOVE",crypto.randomUUID(),t.dnaReason);
  setDna({busy:true,said:null,kept:command});
  const out=await sendQueueCommand(command,body=>postQueueAction(command.entryId,body));
  setDna({busy:false,kept:out.kind==="unreachable"?command:null,said:out.kind==="done"?t.dnaDone:out.kind==="stale"?t.dnaStale:out.kind==="unreachable"?t.dnaLost:t.dnaNo});
  if(out.kind==="done"||out.kind==="stale"){setAgain(n=>n+1);if(out.kind==="done")setMore(m=>m?{...m,entry:undefined}:m);}
 };
 const [showTriage,setShowTriage]=useState(false);
 const open=(patient:string,encounter:string|null,entryId?:string,entry?:QueueTicket)=><span data-row-actions="">{entry?.state==="WAITING"||entry?.state==="CALLED"
   ?<PatientTaskLink query={CONSULT_PRESS} screen="M05-S01" patient={patient} encounter={encounter} className={cx.sm+" "+cx.p}><Ic icon={Stethoscope}/>{lang==="fr"?"Consulter":"Consult"}</PatientTaskLink>
   :<PatientTaskLink screen="M05-S01" patient={patient} encounter={encounter} className={cx.sm+" "+cx.p}><Ic icon={ArrowRight}/>{t.open}</PatientTaskLink>}
  <Btn icon={MoreHorizontal} onClick={()=>{setShowTriage(false);setDna({busy:false,said:null,kept:null});setMore({patient,entryId,encounterId:encounter,entry});}} label={t.more}>{t.more}</Btn></span>;
 const state=(x:string)=>x==="WAITING"?<Pill tone="warn">{t.waitingW}</Pill>:x==="CALLED"?<Pill tone="rou">{t.calledW}</Pill>:x==="IN_CONSULTATION"?<Pill tone="ok">{t.withDoctor}</Pill>
  :x==="ACTIVE"?<Pill tone="rou">{t.active}</Pill>:x==="DISCHARGE_PLANNED"?<Pill tone="warn">{t.planned}</Pill>:<span aria-hidden="true">—</span>;
 /** The same rows for paper: the patient with the record number, and the state in words. */
 const onPaper=(id:string)=>({text:patientLabel(who[id]?{...who[id],age:null}:undefined,lang),strong:true,note:who[id]?.number||null});
 const stateWord=(x:string)=>({WAITING:t.waitingW,CALLED:t.calledW,IN_CONSULTATION:t.withDoctor,ACTIVE:t.active,DISCHARGE_PLANNED:t.planned} as Record<string,string>)[x]??null;
 const wired={
  1:(q:string)=>({phase:queue.phase,what:t.queueWhat,
   paper:()=>({rows:(queue.data??[]).filter(e=>matches(q,who[e.patientId]?.name)).map(e=>[onPaper(e.patientId),e.startedBy?staff.find(e.startedBy)?.displayName??null:null,null,stateWord(e.state)])}),rows:(queue.data??[]).filter(e=>matches(q,who[e.patientId]?.name)).map(e=><tr key={e.entryId}>
   <td><PatientWho who={who[e.patientId]} lang={lang}/><SameNameNote is={sameQueue.get(e.patientId)} lang={lang}/></td><td>{e.startedBy?staff.find(e.startedBy)?.displayName??"—":"—"}</td>
   <td><span aria-hidden="true">—</span><span className={cx.why}>{t.noService}</span></td><td>{state(e.state)}</td><td>{open(e.patientId,e.encounterId,e.entryId,e)}</td></tr>)}),
  2:(q:string)=>({phase:visits.phase,what:t.visitsWhat,
   paper:()=>({rows:(visits.data??[]).filter(v=>matches(q,who[v.patientId]?.name)).map(v=>[onPaper(v.patientId),KIND[lang][v.kind.toUpperCase() as keyof typeof KIND.en]??null,v.startedAt?showTime(v.startedAt):null,stateWord(v.stage)])}),rows:(visits.data??[]).filter(v=>matches(q,who[v.patientId]?.name)).map(v=><tr key={v.encounterId}>
   <td><PatientWho who={who[v.patientId]} lang={lang}/><SameNameNote is={sameVisits.get(v.patientId)} lang={lang}/></td><td>{KIND[lang][v.kind.toUpperCase() as keyof typeof KIND.en]??"—"}</td><td>{v.startedAt?showTime(v.startedAt):"—"}</td><td>{state(v.stage)}</td><td>{open(v.patientId,v.encounterId)}</td></tr>)}),
 };
 return <Page data-drawn-doctor="patient-queue">
  <GenericDrawn item={{en:"Patient queue",fr:"File d’attente"}} icon={Users} screens={PATIENT_QUEUE_SCREENS} sub={sub} onSub={setSub} lang={lang} wired={wired}>
   {sub===3?<EmergencyIntakeDrawn lang={lang}/>:sub===4?<TriageAssessmentDrawn lang={lang}/>:sub===5?<TriageReassessmentDrawn lang={lang}/>:<ConsultationQueue lang={lang} variant="page" onRead={setRead}/>}
  </GenericDrawn>
  {sub===0&&read?.state==="ready"&&<Charts label={t.charts}>
   <Chart icon={BarChart3} title={t.minutes}><Bars label={t.minutes} empty={lang==="fr"?"Personne n’attend.":"Nobody is waiting."} rows={waiting.filter(e=>Number.isFinite(e.waitedMinutes)).map(e=>({key:e.entryId,label:first(e.patientId),value:Number(e.waitedMinutes),tone:"blue" as const}))}/></Chart>
   <Chart icon={PieChart} title={t.acuity}><Ring word={t.waiting} label={t.acuity} rows={[{key:"urgent",label:t.urgent,value:urgent,tone:"red"},{key:"routine",label:t.routine,value:waiting.length-urgent,tone:"blue"}]}/></Chart>
  </Charts>}
  {more&&<Drawer title={t.more} onClose={()=>setMore(null)} lang={lang}>
   <Acts>
    <Btn icon={ClipboardList} onClick={()=>setShowTriage(v=>!v)} why={more.entryId||more.encounterId?null:t.triageNc}>{t.triageSummary}</Btn>
    <PatientTaskLink screen="M10-S04" patient={more.patient} className={cx.sm}><Ic icon={ArrowRightLeft}/>{t.handTo}</PatientTaskLink>
    <Btn icon={UserRoundX} red onClick={markDna} busy={dna.busy} why={more.entry&&(more.entry.state==="WAITING"||more.entry.state==="CALLED")?null:t.dnaNc}>{t.dna}</Btn>
   </Acts>
   {dna.said&&<p role="status">{dna.said}</p>}
   {showTriage&&(more.entryId||more.encounterId)&&<QueueTriageRecord entryId={more.entryId} encounterId={more.entryId?undefined:more.encounterId??undefined} patientId={more.patient} lang={lang}/>}
  </Drawer>}
  <div className={cx.end}/>
 </Page>;
}
export default DoctorPatientQueue;
