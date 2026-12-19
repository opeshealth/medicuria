"use client";
/**
 * My reports as drawn (2-doctor.html, menu "Reports", 13 Dec 2026): the head card with Print and Export to spreadsheet, Today / This week /
 * This month, the Overview / Patients & waiting / Orders & results / Notes & referrals / Documents tabs, the ten figures, the three charts and
 * the "Still to finish" table (Work, Number, Action).
 *
 * Only the doctor's own work is shown; money and other doctors' work are not. Reads: notes waiting for the doctor's signature, the results to
 * review (the Results inbox reads), the tasks given to the doctor and the consultation queue. These are counts of what is open now, so they are
 * the same for every period. Counts over a period (patients seen, consultations signed, requests, referrals, admissions, diagnoses, the week)
 * are shown in the three charts from the doctor's own work read (my-work-totals); the figures keep their open-now counts. Export writes the figures shown, as they are shown, to a CSV file.
 */
import {useMemo,useState} from "react";
import Link from "next/link";
import {BarChart3,ChartColumn,ClipboardList,Download,FileText,FlaskConical,PieChart,Printer,Users,ListChecks,Hash,MousePointerClick,ArrowRight} from "lucide-react";
import {SOURCES,resultsToReview,parseQueue,type QueueTicket,type Result} from "../../../../lib/dashboards/doctor.mjs";
import {QUEUE_API} from "../../../../lib/consultation/queue-client";
import {DrawnCard,DrawnHead,DrawnTabs,ThIcon,drawn} from "../DrawnPage";
import {CountRows,DrawnChart,DrawnCharts,NotConnected,drawnMore,useJsonRead,type Count} from "../DrawnMore";
import {myWorkTotalsUrl,parseMyWorkTotals} from "../../../../lib/dashboards/my-work-totals";
import {facilityToday,useFacilityProfile} from "../../../../lib/facility-profile";
import {pageKit as k,useOpenable,usePageLang,type Lang} from "./PageKit";

const source=(id:string)=>{const s=SOURCES.find(x=>x.id===id);if(!s)throw new Error("Unknown doctor read "+id);return s;};
const NOTES=source("notes"),LAB_CRITICAL=source("labCritical"),LAB_RESULTS=source("labResults"),IMAGING=source("imagingResults");
const rows=(parse:(b:unknown)=>unknown[]|null)=>(body:unknown)=>parse(body);
const asResults=(parse:(b:unknown)=>unknown[]|null)=>(body:unknown)=>parse(body) as Result[]|null;
const pNotes=rows(NOTES.parse),pCrit=asResults(LAB_CRITICAL.parse),pLab=asResults(LAB_RESULTS.parse),pImg=asResults(IMAGING.parse);
const pTasks=(body:unknown)=>{const v=body&&typeof body==="object"?(body as {tasks?:unknown}).tasks:null;return Array.isArray(v)?v.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]:null;};
type Period="today"|"week"|"month";
type Section="overview"|"patients"|"orders"|"notes"|"documents";
const TEXT={
 en:{title:"My reports",line:"Your own clinical work. Money and other doctors' work are not shown.",print:"Print",export:"Export to spreadsheet",period:"Period",
  today:"Today",week:"This week",month:"This month",sections:"Report sections",overview:"Overview",patients:"Patients & waiting",orders:"Orders & results",notes:"Notes & referrals",documents:"Documents",
  seen:"Patients seen",signed:"Consultations signed",unsigned:"Notes not signed",waiting:"Average waiting",onTime:"Results reviewed on time",rx:"Prescriptions",lab:"Lab requests",
  imaging:"Imaging requests",referrals:"Referrals",admissions:"Admissions",min:"{n} min",figures:"Figures",
  periodNotYet:"Counts over a period (patients seen, consultations signed, requests, referrals, admissions) are not connected yet; the figures shown are what is open now.",
  charts:"Report charts",diagnoses:"Most common diagnoses (%)",byKind:"My work by kind",seenWeek:"Patients seen this week",chartNotYet:"Could not be read.",chartReading:"Reading…",chartEmpty:"Nothing recorded in this period.",chartNoZone:"The hospital time zone is not set, so the period cannot be read.",
  finish:"Still to finish",work:"Work",number:"Number",action:"Action",open:"Open",results:"Results to review",missed:"Follow-ups missed",tasks:"Tasks for me",
  file:"my-reports.csv",sectionNotYet:"This section has no read of its own yet: the figures above are the ones connected."},
 fr:{title:"Mes rapports",line:"Votre propre activité clinique. L’argent et le travail des autres médecins ne sont pas affichés.",print:"Imprimer",export:"Exporter vers un tableur",period:"Période",
  today:"Aujourd’hui",week:"Cette semaine",month:"Ce mois-ci",sections:"Sections du rapport",overview:"Vue d’ensemble",patients:"Patients et attente",orders:"Demandes et résultats",notes:"Notes et références",documents:"Documents",
  seen:"Patients vus",signed:"Consultations signées",unsigned:"Notes non signées",waiting:"Attente moyenne",onTime:"Résultats examinés à temps",rx:"Prescriptions",lab:"Demandes de laboratoire",
  imaging:"Demandes d’imagerie",referrals:"Références",admissions:"Admissions",min:"{n} min",figures:"Chiffres",
  periodNotYet:"Les décomptes sur une période (patients vus, consultations signées, demandes, références, admissions) ne sont pas encore reliés ; les chiffres affichés sont ce qui est ouvert maintenant.",
  charts:"Graphiques des rapports",diagnoses:"Diagnostics les plus fréquents (%)",byKind:"Mon travail par type",seenWeek:"Patients vus cette semaine",chartNotYet:"Lecture impossible.",chartReading:"Lecture…",chartEmpty:"Rien d’enregistré sur cette période.",chartNoZone:"Le fuseau horaire de l’hôpital n’est pas défini : la période ne peut pas être lue.",
  finish:"Encore à terminer",work:"Travail",number:"Nombre",action:"Action",open:"Ouvrir",results:"Résultats à examiner",missed:"Suivis manqués",tasks:"Tâches pour moi",
  file:"mes-rapports.csv",sectionNotYet:"Cette section n’a pas encore de lecture propre : les chiffres ci-dessus sont ceux qui sont reliés."},
} as const;

export function ReportsPage({lang:asked}:{lang?:Lang}){
 const lang=usePageLang(asked),t=TEXT[lang],open=useOpenable();
 const now=useMemo(()=>new Date(),[]);
 const notes=useJsonRead(NOTES.url(now),pNotes);
 const crit=useJsonRead<Result[]>(LAB_CRITICAL.url(now),pCrit),lab=useJsonRead<Result[]>(LAB_RESULTS.url(now),pLab),img=useJsonRead<Result[]>(IMAGING.url(now),pImg);
 const tasks=useJsonRead("/api/nursing/proxy/my-tasks?limit=100",pTasks);
 const queue=useJsonRead<QueueTicket[]>(QUEUE_API,parseQueue);
 const [period,setPeriod]=useState<Period>("today"),[section,setSection]=useState<Section>("overview");
 // 19 Dec (X029): the charts read the doctor's own work for the period (GET /api/nursing/proxy/my-work-totals, clinical-core MyWorkTotalsJdbc:
 // only the caller's own rows); "Patients seen this week" always reads the week.
 const hospital=useFacilityProfile(),zone=hospital.timeZone??null,todayDay=facilityToday();
 const mine=useJsonRead(myWorkTotalsUrl(period,todayDay,zone),parseMyWorkTotals);
 const week=useJsonRead(myWorkTotalsUrl("week",todayDay,zone),parseMyWorkTotals);
 const resultsKnown=[crit.phase,lab.phase,img.phase].some(p=>p==="ready");
 const results=resultsToReview({labCritical:(crit.data??[]).filter(r=>r.status==="OPEN"||r.status===""),labResults:lab.data??[],imagingResults:img.data??[]});
 const openTasks=(tasks.data??[]).filter(x=>!["PERFORMED","REVIEWED","CHECKED","NOT_DONE","CANCELLED"].includes(String(x.status??"").toUpperCase()));
 const waits=(queue.data??[]).filter(e=>e.state==="WAITING"||e.state==="CALLED").map(e=>Date.parse(e.queuedAt??"")).filter(Number.isFinite).map(at=>Math.max(0,Math.floor((now.getTime()-at)/60000)));
 const avg=waits.length?Math.round(waits.reduce((a,b)=>a+b,0)/waits.length):null;
 const none="—";
 const figures:[string,string][]=[
  [t.seen,none],[t.signed,none],[t.unsigned,notes.phase==="ready"?String((notes.data??[]).length):none],
  [t.waiting,queue.phase==="ready"&&avg!==null?t.min.replace("{n}",String(avg)):none],[t.onTime,none],
  [t.rx,none],[t.lab,none],[t.imaging,none],[t.referrals,none],[t.admissions,none]];
 const finish:{key:string;work:string;n:string;screen:string}[]=[
  {key:"notes",work:t.unsigned,n:notes.phase==="ready"?String((notes.data??[]).length):none,screen:"M05-S04"},
  {key:"results",work:t.results,n:resultsKnown?String(results.length):none,screen:"M11-S08"},
  {key:"missed",work:t.missed,n:none,screen:"M02-S04"},
  {key:"tasks",work:t.tasks,n:tasks.phase==="ready"?String(openTasks.length):none,screen:"M10-S03"}];
 const exportCsv=()=>{
  const q=(v:string)=>'"'+v.replace(/"/g,'""')+'"';
  const csv=[[t.title,t[period]].map(q).join(","),...figures.map(([a,b])=>[a,b].map(q).join(",")),"",[t.work,t.number].map(q).join(","),...finish.map(f=>[f.work,f.n].map(q).join(","))].join("\r\n");
  const url=URL.createObjectURL(new Blob(["﻿"+csv],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=t.file;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 const tones=["navy","blue","green","amber","red"] as const;
 const dx=mine.data?.topDiagnoses??[],dxTotal=dx.reduce((n,d)=>n+d.count,0);
 const dxPct:Count[]=dx.map((d,i)=>({key:d.codeSystem+d.code,label:d.code,value:dxTotal?Math.round(d.count*100/dxTotal):0,tone:tones[i%5]}));
 const tot=mine.data?.totals;
 const kindRows:Count[]=tot?([[t.seen,tot.patientsSeen],[t.rx,tot.prescriptions],[t.lab,tot.labRequests],[t.imaging,tot.imagingRequests],[t.admissions,tot.admissions]] as const)
  .map(([label,v],i)=>({key:label,label,value:v??0,tone:tones[i]})):[];
 const weekRows:Count[]=(week.data?.seenByDay??[]).map(d=>({key:d.date,label:d.date,value:d.patientsSeen,tone:"navy"}));
 const chart=(phase:string,rows:Count[],label:string)=>phase==="ready"?(rows.length?<CountRows rows={rows} label={label}/>:<NotConnected>{t.chartEmpty}</NotConnected>)
  :<NotConnected>{phase==="reading"?t.chartReading:phase==="off"?t.chartNoZone:t.chartNotYet}</NotConnected>;
 return <div className={drawnMore.page} data-drawn-reports="">
  <DrawnHead icon={ChartColumn} title={t.title} line={t.line} id="rp-title" actions={<>
   <button type="button" className="button-secondary" onClick={()=>window.print()}><Printer aria-hidden="true"/>{t.print}</button>
   <button type="button" className="button-primary" onClick={exportCsv}><Download aria-hidden="true"/>{t.export}</button></>}/>
  <DrawnTabs idPrefix="rp-period" label={t.period} active={period} onChange={setPeriod} tabs={[{key:"today",label:t.today},{key:"week",label:t.week},{key:"month",label:t.month}]}/>
  <DrawnTabs idPrefix="rp" label={t.sections} active={section} onChange={setSection} tabs={[
   {key:"overview",label:t.overview,icon:ChartColumn},{key:"patients",label:t.patients,icon:Users},{key:"orders",label:t.orders,icon:FlaskConical},{key:"notes",label:t.notes,icon:ClipboardList},{key:"documents",label:t.documents,icon:FileText}]}/>
  <div id={"rp-panel-"+section} role="tabpanel" aria-labelledby={"rp-tab-"+section} className={drawnMore.page}>
   <ul className={k.figures} aria-label={t.figures}>{figures.map(([label,value])=><li key={label}><small>{label}</small><b>{value}</b></li>)}</ul>
   <NotConnected>{section==="overview"?t.periodNotYet:t.sectionNotYet}</NotConnected>
   <DrawnCharts label={t.charts}>
    <DrawnChart icon={BarChart3} title={t.diagnoses} data-chart="diagnoses">{chart(mine.phase,dxPct,t.diagnoses)}</DrawnChart>
    <DrawnChart icon={PieChart} title={t.byKind} data-chart="kind">{chart(mine.phase,kindRows,t.byKind)}</DrawnChart>
    <DrawnChart icon={BarChart3} title={t.seenWeek} data-chart="week">{chart(week.phase,weekRows,t.seenWeek)}</DrawnChart>
   </DrawnCharts>
   <DrawnCard icon={ListChecks} title={t.finish} titleId="rp-finish-h">
    <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
     <caption className="visually-hidden">{t.finish}</caption>
     <thead><tr><th scope="col"><ThIcon icon={ClipboardList}/>{t.work}</th><th scope="col"><ThIcon icon={Hash}/>{t.number}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
     <tbody>{finish.map(f=>{const href=open(f.screen);return <tr key={f.key}><td data-label={t.work}>{f.work}</td><td data-label={t.number}>{f.n}</td>
      <td data-action="">{href?<Link href={href} prefetch={false} className={"button-primary "+drawn.rowAction}><ArrowRight aria-hidden="true"/>{t.open}</Link>:"—"}</td></tr>;})}</tbody>
    </table></div>
   </DrawnCard>
  </div>
 </div>;
}
export default ReportsPage;
