"use client";
/**
 * My reports, exactly as drawn (2-doctor.html, menu "Reports", 13 Dec 2026): Print and Export to spreadsheet, the period tabs Today / This week /
 * This month, the section tabs Overview / Patients & waiting / Orders & results / Notes & referrals / Documents, the figures, the three charts
 * and "Still to finish" (Work, Number, Action: Open); Print opens "Preview before printing".
 *
 * Reads: notes to sign, results to review (lab critical, lab, imaging), the doctor's tasks and the consultation queue (average wait now). The
 * other figures and the period totals have no read: "—" with the reason. Export writes the figures shown to a CSV file.
 */
import qr from "../../../encounters/qr-placeholder.module.css";
import {useMemo,useRef,useState} from "react";
import {printElement} from "../../../consultation/print-document";
import {ArrowRight,BarChart3,ChartColumn,ClipboardList,Download,FileText,Hash,ListChecks,MousePointerClick,PieChart,Printer} from "lucide-react";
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
type Section="report"|"figures"|"documents";
/** The drawing's report types (TYPES in 2-doctor.html, 17 Dec 2026), in its order. "all" and "gen" are the full sheet; the others have no read yet. */
const REPORT_TYPES=[["all","Consolidated report (everything)","Rapport consolidé (tout)"],["gen","General report","Rapport général"],["cons","Consultations","Consultations"],
 ["rx","Prescriptions","Prescriptions"],["lab","Laboratory orders and results","Examens de laboratoire et résultats"],["img","Imaging","Imagerie"],["blood","Blood requests","Demandes de sang"],
 ["ward","Inpatients","Patients hospitalisés"],["ref","Referrals and follow-ups","Références et suivis"],["safe","Safety and matters needing action","Sécurité et points à traiter"],["doc","Documents","Documents"]] as const;
type ReportType=typeof REPORT_TYPES[number][0];
const TEXT={
 en:{title:"My reports",line:"Your own clinical work. Money and other doctors' work are not shown.",print:"Print",export:"Export to spreadsheet",period:"Period",today:"Today",week:"This week",month:"This month",
  sections:"Report sections",overview:"Overview",patients:"Patients & waiting",orders:"Orders & results",notes:"Notes & referrals",documents:"Documents",figures:"Figures",seen:"Patients seen",signed:"Consultations signed",
  unsigned:"Notes not signed",waiting:"Average waiting",onTime:"Results reviewed on time",rx:"Prescriptions",lab:"Lab requests",imaging:"Imaging requests",referrals:"Referrals",admissions:"Admissions",min:"{n} min",
  charts:"Report charts",diagnoses:"Most common diagnoses (%)",byKind:"My work by kind",seenWeek:"Patients seen this week",finish:"Still to finish",work:"Work",number:"Number",action:"Action",open:"Open",
  results:"Results to review",missed:"Follow-ups missed",tasks:"Tasks for me",file:"my-reports.csv",preview:"Preview before printing",exportCopy:"Export a copy",report:"My activity report",figure:"Figure",
  noFigure:"Not connected yet: this figure has no read for the doctor.",noPeriod:"Not connected yet: totals for a period have no read; the figures are today's.",noSection:"Not connected yet: this section has no read.",noChart:"Not connected yet: this chart has no read.",
   views:"Report views",viewReport:"Report",viewFigures:"Figures",viewDocuments:"Documents",summary:"Summary",matters:"Matters needing action",owner:"Owner",you:"You",
   howCounted:"How it is counted",limits:"Limits of this report",noMatters:"Nothing needs action in what could be read.",
   sumLine:"{period}: {known} of {all} figures could be read. {act}",actLine:"Needing action: {list}.",
   limitsLine:"Not available (no read yet): {list}. Patients are shown by record number, sex and age only.",
   signDoctor:"Doctor",signDirector:"Medical Director",docKind:"Kind",docReport:"Activity report",docName:"My activity report",
   how_unsigned:"Notes awaiting your signature, today",how_waiting:"Average of the minutes patients in the queue have waited now",how_open:"Items still open, today"},
 fr:{title:"Mes rapports",line:"Votre propre activité clinique. L’argent et le travail des autres médecins ne sont pas affichés.",print:"Imprimer",export:"Exporter vers un tableur",period:"Période",today:"Aujourd’hui",week:"Cette semaine",month:"Ce mois-ci",
  sections:"Sections du rapport",overview:"Vue d’ensemble",patients:"Patients et attente",orders:"Demandes et résultats",notes:"Notes et références",documents:"Documents",figures:"Chiffres",seen:"Patients vus",signed:"Consultations signées",
  unsigned:"Notes non signées",waiting:"Attente moyenne",onTime:"Résultats revus à temps",rx:"Prescriptions",lab:"Demandes de laboratoire",imaging:"Demandes d’imagerie",referrals:"Références",admissions:"Admissions",min:"{n} min",
  charts:"Graphiques du rapport",diagnoses:"Diagnostics les plus fréquents (%)",byKind:"Mon travail par type",seenWeek:"Patients vus cette semaine",finish:"Reste à terminer",work:"Travail",number:"Nombre",action:"Action",open:"Ouvrir",
  results:"Résultats à revoir",missed:"Suivis manqués",tasks:"Tâches pour moi",file:"mes-rapports.csv",preview:"Aperçu avant impression",exportCopy:"Exporter une copie",report:"Mon rapport d’activité",figure:"Indicateur",
  noFigure:"Pas encore relié : ce chiffre n’a pas de lecture pour le médecin.",noPeriod:"Pas encore relié : les totaux d’une période n’ont pas de lecture ; les chiffres sont ceux du jour.",noSection:"Pas encore relié : cette section n’a pas de lecture.",noChart:"Pas encore relié : ce graphique n’a pas de lecture.",
   views:"Vues du rapport",viewReport:"Rapport",viewFigures:"Chiffres",viewDocuments:"Documents",summary:"Résumé",matters:"Points à traiter",owner:"Responsable",you:"Vous",
   howCounted:"Comment c’est compté",limits:"Limites de ce rapport",noMatters:"Rien à traiter dans ce qui a pu être lu.",
   sumLine:"{period} : {known} chiffres sur {all} ont pu être lus. {act}",actLine:"À traiter : {list}.",
   limitsLine:"Non disponible (pas encore de lecture) : {list}. Les patients sont désignés par numéro de dossier, sexe et âge seulement.",
   signDoctor:"Médecin",signDirector:"Directeur médical",docKind:"Type",docReport:"Rapport d’activité",docName:"Mon rapport d’activité",
   how_unsigned:"Notes en attente de votre signature, aujourd’hui",how_waiting:"Moyenne des minutes d’attente des patients actuellement dans la file",how_open:"Éléments encore ouverts, aujourd’hui"},
} as const;

export function DoctorReports({lang:asked}:{lang?:Lang}){
 const hospital=useFacilityProfile();
 const lang=useLang(asked),t=TEXT[lang];
 const now=useMemo(()=>new Date(),[]);
 const notes=useJsonRead(NOTES.url(now),pNotes);
 const crit=useJsonRead<Result[]>(LAB_CRITICAL.url(now),pCrit),lab=useJsonRead<Result[]>(LAB_RESULTS.url(now),pLab),img=useJsonRead<Result[]>(IMAGING.url(now),pImg);
 const tasks=useJsonRead("/api/nursing/proxy/my-tasks?limit=100",pTasks);
 const queue=useJsonRead<QueueTicket[]>(QUEUE_API,parseQueue);
 const sheetRef=useRef<HTMLDivElement>(null);
 const [rtype,setRtype]=useState<ReportType>("all");
 const typeName=(k:ReportType)=>{const x=REPORT_TYPES.find(r=>r[0]===k)!;return lang==="fr"?x[2]:x[1];};
 const fullSheet=rtype==="all"||rtype==="gen";
 const [period,setPeriod]=useState<Period>("today"),[section,setSection]=useState<Section>("report"),[preview,setPreview]=useState(false);
 const [docCat,setDocCat]=useState("all"),[docQ,setDocQ]=useState("");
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
 // 17 Dec: My reports opens on the printable report, written for the Medical Director and inspectors: the summary in a sentence, what needs
 // action and who owns it, each figure with how it is counted, the limits, and two signature lines. Only what was read is stated.
 const known=figures.filter(f=>f[1]!==null).length,pending=finish.filter(f=>f.n!==null&&f.n!=="0");
 const sentence=t.sumLine.replace("{period}",t[period]).replace("{known}",String(known)).replace("{all}",String(figures.length))
  .replace("{act}",pending.length?t.actLine.replace("{list}",pending.map(f=>f.work+" ("+f.n+")").join(", ")):"").trim();
 const missing=figures.filter(f=>f[1]===null).map(f=>f[0]);
 const how=(label:string)=>label===t.unsigned?t.how_unsigned:label===t.waiting?t.how_waiting:"—";
 const sheet=<div ref={sheetRef} className={cx.sheet} data-report-sheet="">
  <h2 className={cx.sheetTitle}>{hospital.values.hospitalName??""}</h2>
  <h3>{t.report} · {t[period]} · {dayWords(facilityToday(),lang)}</h3>
  <h4>{typeName(rtype)}</h4>
  {fullSheet?<><h4>{t.summary}</h4><p>{sentence}</p>
  <h4>{t.matters}</h4>
  {pending.length?<table className={cx.dl}><thead><tr><th scope="col">{t.work}</th><th scope="col">{t.number}</th><th scope="col">{t.owner}</th></tr></thead>
   <tbody>{pending.map(f=><tr key={f.key}><td>{f.work}</td><td>{f.n}</td><td>{t.you}</td></tr>)}</tbody></table>:<p>{t.noMatters}</p>}
  <h4>{t.figures}</h4>
  <table className={cx.dl}><thead><tr><th scope="col">{t.figure}</th><th scope="col">{t[period]}</th><th scope="col">{t.howCounted}</th></tr></thead>
   <tbody>{figures.map(([a,b])=><tr key={a}><th scope="row">{a}</th><td>{b??"—"}</td><td>{how(a)}</td></tr>)}</tbody></table>
  </>:<p><span className={cx.why}>{lang==="fr"?"Non connecté : ce type de rapport n’a pas encore de lecture.":"Not connected: this report type has no read yet."}</span><span aria-hidden="true">—</span></p>}
  <h4>{t.limits}</h4><p>{t.limitsLine.replace("{list}",missing.join(", ")||"—")}{!today?" "+t.noPeriod:""}</p>
  <div className={cx.signs}><span>{t.signDoctor}</span><span>{t.signDirector}</span></div>
  <div className={qr.qrRow} data-report-check="">
   <span className={qr.qrCell}><span role="img" aria-label={lang==="fr"?"Code QR : non connecté":"QR code: not connected"} className={qr.qrBox}/><br/>
    <span className={"g "+qr.qrLine}>{lang==="fr"?"Code de vérification":"Check code"}: — <span className={cx.why}>{lang==="fr"?"Non connecté : aucun service ne délivre encore de code de vérification de rapport.":"Not connected: no service issues a report check code yet."}</span></span></span>
  </div>
 </div>;
 const fr=lang==="fr",cats:[string,string][]=[["all",fr?"Tout":"All"],["report",t.docReport],["rx",fr?"Ordonnances et demandes":"Prescriptions & orders"],["cert",fr?"Certificats et lettres":"Certificates & letters"]];
 const showOwn=(docCat==="all"||docCat==="report")&&(t.docName+" "+t.docReport).toLowerCase().includes(docQ.trim().toLowerCase());
 const documentsView=<Card icon={FileText} title={t.viewDocuments} id="rp-docs">
  <div role="group" aria-label={t.docKind} className={cx.chips}>{cats.map(([k,l])=><button key={k} type="button" className="tab" aria-pressed={docCat===k} onClick={()=>setDocCat(k)}>{l} ({k==="all"||k==="report"?1:0})</button>)}</div>
  <input className="in" type="search" value={docQ} maxLength={100} onChange={e=>setDocQ(e.target.value)} placeholder={fr?"Rechercher un document":"Search a document"} aria-label={fr?"Rechercher un document":"Search a document"}/>
  <Table lang={lang} caption={t.viewDocuments} empty={!showOwn} cols={[{icon:FileText,label:t.viewDocuments},{icon:Hash,label:t.docKind},{icon:MousePointerClick,label:t.action}]}>
   {showOwn&&<tr><td>{t.docName}</td><td>{t.docReport}</td><td><span data-row-actions=""><Btn primary icon={Printer} onClick={()=>setPreview(true)}>{t.print}</Btn></span></td></tr>}
  </Table>
  {(docCat==="rx"||docCat==="cert")&&<p className={cx.note}>{fr?"Les ordonnances, demandes, certificats et lettres de chaque patient sont dans Documents cliniques.":"Each patient's prescriptions, orders, certificates and letters are in Clinical documents."}</p>}
 </Card>;
 return <Page data-drawn-doctor="reports">
  <Head icon={ChartColumn} title={t.title} line={t.line} id="rp-title" actions={<><Btn icon={Printer} onClick={()=>setPreview(true)}>{t.print}</Btn><Btn primary icon={Download} onClick={exportCsv}>{t.export}</Btn></>}/>
  <Tabs idPrefix="rpp" label={t.period} active={period} onChange={setPeriod} tabs={[{key:"today",label:t.today,icon:ChartColumn},{key:"week",label:t.week,icon:ChartColumn},{key:"month",label:t.month,icon:ChartColumn}]}/>
  <label className={"f "+cx.fieldGap}>{lang==="fr"?"Type de rapport":"Report type"}
   <select className="in" value={rtype} onChange={e=>setRtype(e.target.value as ReportType)} data-report-type="">{REPORT_TYPES.map(x=><option key={x[0]} value={x[0]}>{lang==="fr"?x[2]:x[1]}</option>)}</select></label>
  {!today&&<p className={cx.g}>{t.noPeriod}</p>}
  <Tabs variant="screens" idPrefix="rp" label={t.views} active={section} onChange={setSection} tabs={[
   {key:"report",label:t.viewReport,icon:FileText},{key:"figures",label:t.viewFigures,icon:ChartColumn},{key:"documents",label:t.viewDocuments,icon:ClipboardList}]}/>
  <Panel idPrefix="rp" active={section}>
   {section==="figures"?<>
    <ul className={cx.tiles} data-n="5" aria-label={t.figures}>{figures.map(([label,value])=><li key={label} className={cx.tile}><span><small>{label}</small><b>{value??"—"}</b>{value===null&&<span className={cx.why}>{t.noFigure}</span>}</span></li>)}</ul>
    <Charts label={t.charts}>
     <Chart icon={BarChart3} title={t.diagnoses}>{NA}</Chart><Chart icon={PieChart} title={t.byKind}>{NA}</Chart><Chart icon={BarChart3} title={t.seenWeek}>{NA}</Chart>
    </Charts>
    <div className={cx.gap10}/>
    <Card icon={ListChecks} title={t.finish} id="rp-finish">
     <Table lang={lang} caption={t.finish} cols={[{icon:ClipboardList,label:t.work},{icon:Hash,label:t.number},{icon:MousePointerClick,label:t.action}]}>
      {finish.map((f,i)=><tr key={f.key}><td>{f.work}</td><td>{f.n??"—"}</td><td><span data-row-actions=""><Btn primary={i===0} icon={ArrowRight} href={screenPath(f.screen)}>{t.open}</Btn></span></td></tr>)}
     </Table>
    </Card></>
   :section==="report"?sheet:documentsView}
  </Panel>
  <div className={cx.end}/>
  {preview&&<Drawer title={t.preview} onClose={()=>setPreview(false)} lang={lang} width={860}>
   <Btn primary icon={Printer} onClick={()=>{if(sheetRef.current)printElement(sheetRef.current,t.report,lang);}}>{t.print}</Btn> <Btn icon={Download} onClick={exportCsv}>{t.exportCopy}</Btn><div className={cx.gap10}/>
   {sheet}
    
     
  </Drawer>}
 </Page>;
}
export default DoctorReports;
