"use client";
/**
 * My reports, exactly as drawn (2-doctor.html, menu "Reports", 13 Dec 2026): Print and Export to spreadsheet, the period tabs Today / This week /
 * This month, the section tabs Overview / Patients & waiting / Orders & results / Notes & referrals / Documents, the figures, the three charts
 * and "Still to finish" (Work, Number, Action: Open); Print opens "Preview before printing".
 *
 * Reads: notes to sign, results to review (lab critical, lab, imaging), the doctor's tasks and the consultation queue (average wait now). The
 * other figures and the period totals have no read: "—" with the reason. Export writes the figures shown to a CSV file.
 */
import {useMemo,useState} from "react";
import {ArrowRight,BarChart3,ChartColumn,ClipboardList,Download,FileText,FlaskConical,Hash,ListChecks,MousePointerClick,PieChart,Printer,Users} from "lucide-react";
import {SOURCES,resultsToReview,parseQueue,type QueueTicket,type Result} from "../../../../lib/dashboards/doctor.mjs";
import {QUEUE_API} from "../../../../lib/consultation/queue-client";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {useFacilityProfile,facilityToday} from "../../../../lib/facility-profile";
import {useJsonRead} from "../DrawnMore";
import {Btn,Card,Chart,Charts,Drawer,Head,Page,Panel,Table,Tabs,cx,dayWords,useLang,type Lang} from "./Kit";

const source=(id:string)=>{const s=SOURCES.find(x=>x.id===id);if(!s)throw new Error("Unknown doctor read "+id);return s;};
const NOTES=source("notes"),LAB_CRITICAL=source("labCritical"),LAB_RESULTS=source("labResults"),IMAGING=source("imagingResults");
const asList=(parse:(b:unknown)=>unknown[]|null)=>(body:unknown)=>parse(body);
const asResults=(parse:(b:unknown)=>unknown[]|null)=>(body:unknown)=>parse(body) as Result[]|null;
const pNotes=asList(NOTES.parse),pCrit=asResults(LAB_CRITICAL.parse),pLab=asResults(LAB_RESULTS.parse),pImg=asResults(IMAGING.parse);
const pTasks=(body:unknown)=>{const v=body&&typeof body==="object"?(body as {tasks?:unknown}).tasks:null;return Array.isArray(v)?v.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]:null;};
type Period="today"|"week"|"month";
type Section="overview"|"patients"|"orders"|"notes"|"documents";
const TEXT={
 en:{title:"My reports",line:"Your own clinical work. Money and other doctors' work are not shown.",print:"Print",export:"Export to spreadsheet",period:"Period",today:"Today",week:"This week",month:"This month",
  sections:"Report sections",overview:"Overview",patients:"Patients & waiting",orders:"Orders & results",notes:"Notes & referrals",documents:"Documents",figures:"Figures",seen:"Patients seen",signed:"Consultations signed",
  unsigned:"Notes not signed",waiting:"Average waiting",onTime:"Results reviewed on time",rx:"Prescriptions",lab:"Lab requests",imaging:"Imaging requests",referrals:"Referrals",admissions:"Admissions",min:"{n} min",
  charts:"Report charts",diagnoses:"Most common diagnoses (%)",byKind:"My work by kind",seenWeek:"Patients seen this week",finish:"Still to finish",work:"Work",number:"Number",action:"Action",open:"Open",
  results:"Results to review",missed:"Follow-ups missed",tasks:"Tasks for me",file:"my-reports.csv",preview:"Preview before printing",report:"My activity report",figure:"Figure",
  noFigure:"Not connected yet: this figure has no read for the doctor.",noPeriod:"Not connected yet: totals for a period have no read; the figures are today's.",noSection:"Not connected yet: this section has no read.",noChart:"Not connected yet: this chart has no read."},
 fr:{title:"Mes rapports",line:"Votre propre activité clinique. L’argent et le travail des autres médecins ne sont pas affichés.",print:"Imprimer",export:"Exporter vers un tableur",period:"Période",today:"Aujourd’hui",week:"Cette semaine",month:"Ce mois-ci",
  sections:"Sections du rapport",overview:"Vue d’ensemble",patients:"Patients et attente",orders:"Demandes et résultats",notes:"Notes et références",documents:"Documents",figures:"Chiffres",seen:"Patients vus",signed:"Consultations signées",
  unsigned:"Notes non signées",waiting:"Attente moyenne",onTime:"Résultats revus à temps",rx:"Prescriptions",lab:"Demandes de laboratoire",imaging:"Demandes d’imagerie",referrals:"Références",admissions:"Admissions",min:"{n} min",
  charts:"Graphiques du rapport",diagnoses:"Diagnostics les plus fréquents (%)",byKind:"Mon travail par type",seenWeek:"Patients vus cette semaine",finish:"Reste à terminer",work:"Travail",number:"Nombre",action:"Action",open:"Ouvrir",
  results:"Résultats à revoir",missed:"Suivis manqués",tasks:"Tâches pour moi",file:"mes-rapports.csv",preview:"Aperçu avant impression",report:"Mon rapport d’activité",figure:"Indicateur",
  noFigure:"Pas encore relié : ce chiffre n’a pas de lecture pour le médecin.",noPeriod:"Pas encore relié : les totaux d’une période n’ont pas de lecture ; les chiffres sont ceux du jour.",noSection:"Pas encore relié : cette section n’a pas de lecture.",noChart:"Pas encore relié : ce graphique n’a pas de lecture."},
} as const;

export function DoctorReports({lang:asked}:{lang?:Lang}){
 const hospital=useFacilityProfile();
 const lang=useLang(asked),t=TEXT[lang];
 const now=useMemo(()=>new Date(),[]);
 const notes=useJsonRead(NOTES.url(now),pNotes);
 const crit=useJsonRead<Result[]>(LAB_CRITICAL.url(now),pCrit),lab=useJsonRead<Result[]>(LAB_RESULTS.url(now),pLab),img=useJsonRead<Result[]>(IMAGING.url(now),pImg);
 const tasks=useJsonRead("/api/nursing/proxy/my-tasks?limit=100",pTasks);
 const queue=useJsonRead<QueueTicket[]>(QUEUE_API,parseQueue);
 const [period,setPeriod]=useState<Period>("today"),[section,setSection]=useState<Section>("overview"),[preview,setPreview]=useState(false);
 const resultsKnown=[crit.phase,lab.phase,img.phase].some(p=>p==="ready");
 const results=resultsToReview({labCritical:(crit.data??[]).filter(r=>r.status==="OPEN"||r.status===""),labResults:lab.data??[],imagingResults:img.data??[]});
 const openTasks=(tasks.data??[]).filter(x=>!["PERFORMED","REVIEWED","CHECKED","NOT_DONE","CANCELLED"].includes(String(x.status??"").toUpperCase()));
 const waits=(queue.data??[]).filter(e=>e.state==="WAITING"||e.state==="CALLED").map(e=>Date.parse(e.queuedAt??"")).filter(Number.isFinite).map(at=>Math.max(0,Math.floor((now.getTime()-at)/60000)));
 const avg=waits.length?Math.round(waits.reduce((a,b)=>a+b,0)/waits.length):null;
 const today=period==="today";
 const figures:[string,string|null][]=[
  [t.seen,null],[t.signed,null],[t.unsigned,today&&notes.phase==="ready"?String((notes.data??[]).length):null],
  [t.waiting,today&&queue.phase==="ready"&&avg!==null?t.min.replace("{n}",String(avg)):null],[t.onTime,null],[t.rx,null],[t.lab,null],[t.imaging,null],[t.referrals,null],[t.admissions,null]];
 const finish:{key:string;work:string;n:string|null;screen:string}[]=[
  {key:"notes",work:t.unsigned,n:notes.phase==="ready"?String((notes.data??[]).length):null,screen:"M05-S04"},
  {key:"results",work:t.results,n:resultsKnown?String(results.length):null,screen:"M11-S08"},
  {key:"missed",work:t.missed,n:null,screen:"M02-S04"},
  {key:"tasks",work:t.tasks,n:tasks.phase==="ready"?String(openTasks.length):null,screen:"M10-S03"}];
 const exportCsv=()=>{
  const q=(v:string)=>'"'+v.replace(/"/g,'""')+'"';
  const csv=[[t.title,t[period]].map(q).join(","),...figures.map(([a,b])=>[a,b??"—"].map(q).join(",")),"",[t.work,t.number].map(q).join(","),...finish.map(f=>[f.work,f.n??"—"].map(q).join(","))].join("\r\n");
  const url=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=t.file;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 const NA=<><span aria-hidden="true">—</span><span className={cx.why}>{t.noChart}</span></>;
 return <Page data-drawn-doctor="reports">
  <Head icon={ChartColumn} title={t.title} line={t.line} id="rp-title" actions={<><Btn icon={Printer} onClick={()=>setPreview(true)}>{t.print}</Btn><Btn primary icon={Download} onClick={exportCsv}>{t.export}</Btn></>}/>
  <Tabs idPrefix="rpp" label={t.period} active={period} onChange={setPeriod} tabs={[{key:"today",label:t.today,icon:ChartColumn},{key:"week",label:t.week,icon:ChartColumn},{key:"month",label:t.month,icon:ChartColumn}]}/>
  {!today&&<p className={cx.g}>{t.noPeriod}</p>}
  <Tabs idPrefix="rp" label={t.sections} active={section} onChange={setSection} tabs={[
   {key:"overview",label:t.overview,icon:ChartColumn},{key:"patients",label:t.patients,icon:Users},{key:"orders",label:t.orders,icon:FlaskConical},{key:"notes",label:t.notes,icon:ClipboardList},{key:"documents",label:t.documents,icon:FileText}]}/>
  <Panel idPrefix="rp" active={section}>
   {section==="overview"?<>
    <ul className={cx.tiles} data-n="5" aria-label={t.figures}>{figures.map(([label,value])=><li key={label} className={cx.tile}><span><small>{label}</small><b>{value??"—"}</b>{value===null&&<span className={cx.why}>{t.noFigure}</span>}</span></li>)}</ul>
    <Charts label={t.charts}>
     <Chart icon={BarChart3} title={t.diagnoses}>{NA}</Chart><Chart icon={PieChart} title={t.byKind}>{NA}</Chart><Chart icon={BarChart3} title={t.seenWeek}>{NA}</Chart>
    </Charts>
    <div className={cx.gap10}/>
    <Card icon={ListChecks} title={t.finish} id="rp-finish">
     <Table lang={lang} caption={t.finish} cols={[{icon:ClipboardList,label:t.work},{icon:Hash,label:t.number},{icon:MousePointerClick,label:t.action}]}>
      {finish.map(f=><tr key={f.key}><td>{f.work}</td><td>{f.n??"—"}</td><td><span data-row-actions=""><Btn primary icon={ArrowRight} href={screenPath(f.screen)}>{t.open}</Btn></span></td></tr>)}
     </Table>
    </Card></>
   :<p className={cx.empty}>{t.noSection}</p>}
  </Panel>
  <div className={cx.end}/>
  {preview&&<Drawer title={t.preview} onClose={()=>setPreview(false)} lang={lang} width={860}>
   <Btn primary icon={Printer} onClick={()=>window.print()}>{t.print}</Btn><div className={cx.gap10}/>
   <div className={cx.sheet}><b className={cx.sheetTitle}>{hospital.values.hospitalName??""}</b><b>{t.report}</b><small>{dayWords(facilityToday(),lang)}</small>
    <table className={cx.dl}><thead><tr><th scope="col">{t.figure}</th><th scope="col">{t[period]}</th></tr></thead>
     <tbody>{figures.map(([a,b])=><tr key={a}><th scope="row">{a}</th><td>{b??"—"}</td></tr>)}</tbody></table></div>
  </Drawer>}
 </Page>;
}
export default DoctorReports;
