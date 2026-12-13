"use client";
/**
 * Patient queue as drawn (2-doctor.html, menu "Patient queue", 13 Dec 2026): the head card "Patient queue" with "Triage queue · Patients
 * waiting after triage, most urgent first" and the day chip; the six tabs (Triage queue, Queue and handover, Encounter worklist, Emergency
 * intake, Triage assessment, Triage reassessment); the "Triage queue (n)" list with its search and Attend; and the three charts.
 *
 * Read: the doctor's consultation queue (the same read and the same commands as the home's queue: Attend is the queue's START). The charts
 * count the rows that read returned; a patient whose sex or wait the server did not send is not counted in that chart.
 */
import {useState} from "react";
import {BarChart3,ClipboardList,PieChart,Users,UserRound,ListChecks,Siren,ClipboardCheck,ClipboardPen} from "lucide-react";
import {ConsultationQueue,type QueueRead} from "../../../triage/ConsultationQueue";
import {queueAcuity} from "../../../../lib/dashboards/doctor.mjs";
import {patientLabel} from "../../../shared-pickers/pickers";
import {DrawnHead} from "../DrawnPage";
import {CountRing,CountRows,DrawnChart,DrawnCharts,drawnMore} from "../DrawnMore";
import {GroupTabs,TodayChip,sexKey,usePageLang,type Lang} from "./PageKit";

const TEXT={
 en:{title:"Patient queue",line:"Triage queue · Patients waiting after triage, most urgent first",tabs:"Patient queue pages",charts:"Queue charts",
  minutes:"Waiting minutes by patient",acuity:"Acuity of those waiting",sex:"Waiting by sex",urgent:"Urgent",routine:"Routine",female:"Female",male:"Male",
  notRecorded:"Not recorded",waiting:"waiting"},
 fr:{title:"File des patients",line:"File de triage · Patients en attente après le triage, les plus urgents d’abord",tabs:"Pages de la file des patients",charts:"Graphiques de la file",
  minutes:"Minutes d’attente par patient",acuity:"Gravité des patients en attente",sex:"Patients en attente par sexe",urgent:"Urgent",routine:"Routine",female:"Femme",male:"Homme",
  notRecorded:"Non renseigné",waiting:"en attente"},
} as const;
/** The drawn tabs, in the drawn order: the Patient queue menu item's pages. */
export const PATIENT_QUEUE_TABS=[
 {id:"M03-S01",icon:ClipboardList,label:{en:"Triage queue",fr:"File de triage"}},
 {id:"M03-S05",icon:UserRound,label:{en:"Queue and handover",fr:"File et transmission"}},
 {id:"M04-S01",icon:UserRound,label:{en:"Encounter worklist",fr:"Liste des séjours"}},
 {id:"M03-S02",icon:Siren,label:{en:"Emergency intake",fr:"Accueil des urgences"}},
 {id:"M03-S03",icon:ClipboardCheck,label:{en:"Triage assessment",fr:"Évaluation de triage"}},
 {id:"M03-S04",icon:ClipboardPen,label:{en:"Triage reassessment",fr:"Réévaluation de triage"}},
] as const;

export function PatientQueuePage({lang:asked}:{lang?:Lang}){
 const lang=usePageLang(asked),t=TEXT[lang];
 const [read,setRead]=useState<QueueRead|null>(null);
 const waiting=(read?.state==="ready"?read.entries:[]).filter(e=>e.state==="WAITING"||e.state==="CALLED");
 const first=(id:string)=>{const n=read?.names[id]?.name;return n?n.split(/\s+/)[0]:patientLabel(undefined,lang);};
 const urgent=waiting.filter(e=>queueAcuity(e)==="urgent").length;
 const bySex={female:0,male:0,none:0};for(const e of waiting)bySex[sexKey(e.administrativeSex)??"none"]++;
 return <div className={drawnMore.page} data-drawn-patient-queue="">
  <DrawnHead icon={Users} title={t.title} line={t.line} id="pq-title" actions={<TodayChip lang={lang}/>}/>
  <GroupTabs tabs={PATIENT_QUEUE_TABS} current="M03-S01" lang={lang} label={t.tabs}/>
  <ConsultationQueue lang={lang} variant="page" onRead={setRead}/>
  {read?.state==="ready"&&<DrawnCharts label={t.charts}>
   <DrawnChart icon={BarChart3} title={t.minutes} data-chart="minutes">
    <CountRows label={t.minutes} rows={waiting.filter(e=>Number.isFinite(e.waitedMinutes)).map(e=>({key:e.entryId,label:first(e.patientId),value:Number(e.waitedMinutes),tone:"blue" as const}))}/>
   </DrawnChart>
   <DrawnChart icon={PieChart} title={t.acuity} data-chart="acuity">
    <CountRing label={t.acuity+" ("+waiting.length+" "+t.waiting+")"} rows={[{key:"urgent",label:t.urgent,value:urgent,tone:"red"},{key:"routine",label:t.routine,value:waiting.length-urgent,tone:"blue"}]}/>
   </DrawnChart>
   <DrawnChart icon={ListChecks} title={t.sex} data-chart="sex">
    <CountRing label={t.sex} rows={[{key:"female",label:t.female,value:bySex.female,tone:"navy"},{key:"male",label:t.male,value:bySex.male,tone:"blue"},
     ...(bySex.none?[{key:"none",label:t.notRecorded,value:bySex.none,tone:"grey" as const}]:[])]}/>
   </DrawnChart>
  </DrawnCharts>}
 </div>;
}
export default PatientQueuePage;
