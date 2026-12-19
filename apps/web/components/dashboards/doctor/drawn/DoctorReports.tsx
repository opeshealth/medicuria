"use client";
/**
 * My reports, exactly as drawn (2-doctor.html, menu "Reports", 13 Dec 2026): Print and Export to spreadsheet, the period tabs Today / This week /
 * This month, the section tabs Overview / Patients & waiting / Orders & results / Notes & referrals / Documents, the figures, the three charts
 * and "Still to finish" (Work, Number, Action: Open); Print opens "Preview before printing".
 *
 * Reads: notes to sign, results to review (lab critical, lab, imaging), the doctor's tasks, the consultation queue (average wait now) and, for the
 * chosen period, the doctor's own work totals (GET /api/nursing/proxy/my-work-totals, clinical-core MyWorkTotalsJdbc: patients seen, consultations
 * signed, prescriptions, lab and imaging requests, admissions, results reviewed, average wait, patients seen per day, top diagnoses) and own
 * referrals (GET /api/referrals/proxy/my-totals). A figure whose read is refused or fails shows "—". Export writes the figures shown to a CSV file;
 * the check code is the SHA-256 of that export, so a printed sheet can be compared with a fresh export (19 Dec 2026).
 */
import qr from "../../../encounters/qr-placeholder.module.css";
import {useEffect,useMemo,useRef,useState} from "react";
import qrcode from "qrcode-generator";
import {myWorkTotalsUrl,parseMyWorkTotals,periodBounds} from "../../../../lib/dashboards/my-work-totals";
import {printElement} from "../../../consultation/print-document";
import {ArrowRight,BarChart3,ChartColumn,ClipboardList,Download,FileText,Hash,ListChecks,MousePointerClick,PieChart,Printer} from "lucide-react";
import {SOURCES,resultsToReview,parseQueue,type QueueTicket,type Result} from "../../../../lib/dashboards/doctor.mjs";
import {QUEUE_API} from "../../../../lib/consultation/queue-client";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {useFacilityProfile,facilityToday} from "../../../../lib/facility-profile";
import {useJsonRead} from "../DrawnMore";
import {Bars,Btn,Card,Chart,Charts,Cols,Drawer,Head,Page,Panel,Ring,Table,Tabs,cx,dayWords,useLang,type ChartRow,type Lang} from "./Kit";

const source=(id:string)=>{const s=SOURCES.find(x=>x.id===id);if(!s)throw new Error("Unknown doctor read "+id);return s;};
const NOTES=source("notes"),LAB_CRITICAL=source("labCritical"),LAB_RESULTS=source("labResults"),IMAGING=source("imagingResults");
const asList=(parse:(b:unknown)=>unknown[]|null)=>(body:unknown)=>parse(body);
const asResults=(parse:(b:unknown)=>unknown[]|null)=>(body:unknown)=>parse(body) as Result[]|null;
const pNotes=asList(NOTES.parse),pCrit=asResults(LAB_CRITICAL.parse),pLab=asResults(LAB_RESULTS.parse),pImg=asResults(IMAGING.parse);
const pTasks=(body:unknown)=>{const v=body&&typeof body==="object"?(body as {tasks?:unknown}).tasks:null;return Array.isArray(v)?v.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]:null;};
type Period="today"|"week"|"month";
type Section="report"|"figures"|"documents";
/** The drawing's report types (TYPES in 2-doctor.html, 17 Dec 2026), in its order. "all" and "gen" are the full sheet; each other type keeps its own figures. */
const REPORT_TYPES=[["all","Consolidated report (everything)","Rapport consolidé (tout)"],["gen","General report","Rapport général"],["cons","Consultations","Consultations"],
 ["rx","Prescriptions","Prescriptions"],["lab","Laboratory orders and results","Examens de laboratoire et résultats"],["img","Imaging","Imagerie"],["blood","Blood requests","Demandes de sang"],
 ["ward","Inpatients","Patients hospitalisés"],["ref","Referrals and follow-ups","Références et suivis"],["safe","Safety and matters needing action","Sécurité et points à traiter"],["doc","Documents","Documents"]] as const;
type ReportType=typeof REPORT_TYPES[number][0];
const TEXT={
 en:{title:"My reports",line:"Your own clinical work. Money and other doctors' work are not shown.",print:"Print",export:"Export to spreadsheet",period:"Period",today:"Today",week:"This week",month:"This month",
  sections:"Report sections",overview:"Overview",patients:"Patients & waiting",orders:"Orders & results",notes:"Notes & referrals",documents:"Documents",figures:"Figures",seen:"Patients seen",signed:"Consultations signed",
  unsigned:"Notes not signed",waiting:"Average waiting",onTime:"Results reviewed",rx:"Prescriptions",lab:"Lab requests",imaging:"Imaging requests",referrals:"Referrals",admissions:"Admissions",min:"{n} min",
  charts:"Report charts",diagnoses:"Most common diagnoses (%)",byKind:"My work by kind",seenWeek:"Patients seen this week",finish:"Still to finish",work:"Work",number:"Number",action:"Action",open:"Open",
  results:"Results to review",missed:"Follow-ups missed",tasks:"Tasks for me",file:"my-reports.csv",preview:"Preview before printing",exportCopy:"Export a copy",report:"My activity report",figure:"Figure",
  noFigure:"This figure could not be read just now.",noChart:"Nothing to show for this period.",
  how_seen:"Different patients whose consultation you started",how_signed:"Notes you signed",how_rx:"Prescriptions you wrote (drafts not counted)",how_lab:"Laboratory orders you made",
  how_img:"Imaging requests you made",how_ref:"Referrals you wrote",how_adm:"Patients you placed in a bed",how_rev:"Laboratory reports you acknowledged",how_wait_p:"Average minutes from joining the queue to your call",
  checkLine:"SHA-256 of the exported figures: export again and compare to check this sheet.",bloodLine:"Blood requests are kept by the blood bank; open Blood bank to see yours.",
   views:"Report views",viewReport:"Report",viewFigures:"Figures",viewDocuments:"Documents",summary:"Summary",matters:"Matters needing action",owner:"Owner",you:"You",
   howCounted:"How it is counted",limits:"Limits of this report",noMatters:"Nothing needs action in what could be read.",
   sumLine:"{period}: {known} of {all} figures could be read. {act}",actLine:"Needing action: {list}.",
   limitsLine:"Could not be read: {list}. Patients are shown by record number, sex and age only.",
   signDoctor:"Doctor",signDirector:"Medical Director",docKind:"Kind",docReport:"Activity report",docName:"My activity report",
   how_unsigned:"Notes awaiting your signature, today",how_waiting:"Average of the minutes patients in the queue have waited now",how_open:"Items still open, today"},
 fr:{title:"Mes rapports",line:"Votre propre activité clinique. L’argent et le travail des autres médecins ne sont pas affichés.",print:"Imprimer",export:"Exporter vers un tableur",period:"Période",today:"Aujourd’hui",week:"Cette semaine",month:"Ce mois-ci",
  sections:"Sections du rapport",overview:"Vue d’ensemble",patients:"Patients et attente",orders:"Demandes et résultats",notes:"Notes et références",documents:"Documents",figures:"Chiffres",seen:"Patients vus",signed:"Consultations signées",
  unsigned:"Notes non signées",waiting:"Attente moyenne",onTime:"Résultats revus",rx:"Prescriptions",lab:"Demandes de laboratoire",imaging:"Demandes d’imagerie",referrals:"Références",admissions:"Admissions",min:"{n} min",
  charts:"Graphiques du rapport",diagnoses:"Diagnostics les plus fréquents (%)",byKind:"Mon travail par type",seenWeek:"Patients vus cette semaine",finish:"Reste à terminer",work:"Travail",number:"Nombre",action:"Action",open:"Ouvrir",
  results:"Résultats à revoir",missed:"Suivis manqués",tasks:"Tâches pour moi",file:"mes-rapports.csv",preview:"Aperçu avant impression",exportCopy:"Exporter une copie",report:"Mon rapport d’activité",figure:"Indicateur",
  noFigure:"Ce chiffre n’a pas pu être lu pour le moment.",noChart:"Rien à afficher pour cette période.",
  how_seen:"Patients différents dont vous avez commencé la consultation",how_signed:"Notes que vous avez signées",how_rx:"Ordonnances rédigées (brouillons non comptés)",how_lab:"Demandes de laboratoire faites",
  how_img:"Demandes d’imagerie faites",how_ref:"Références rédigées",how_adm:"Patients que vous avez placés dans un lit",how_rev:"Comptes rendus de laboratoire dont vous avez pris connaissance",how_wait_p:"Minutes moyennes entre l’entrée dans la file et votre appel",
  checkLine:"SHA-256 des chiffres exportés : exportez à nouveau et comparez pour vérifier cette feuille.",bloodLine:"Les demandes de sang sont tenues par la banque de sang ; ouvrez Banque de sang pour voir les vôtres.",
   views:"Vues du rapport",viewReport:"Rapport",viewFigures:"Chiffres",viewDocuments:"Documents",summary:"Résumé",matters:"Points à traiter",owner:"Responsable",you:"Vous",
   howCounted:"Comment c’est compté",limits:"Limites de ce rapport",noMatters:"Rien à traiter dans ce qui a pu être lu.",
   sumLine:"{period} : {known} chiffres sur {all} ont pu être lus. {act}",actLine:"À traiter : {list}.",
   limitsLine:"N’a pas pu être lu : {list}. Les patients sont désignés par numéro de dossier, sexe et âge seulement.",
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
 // 19 Dec: the doctor's own totals for the period, in hospital time (the server counts only the caller's own work)
 const zone=hospital.timeZone??null,todayDay=facilityToday();
 const mine=useJsonRead(myWorkTotalsUrl(period,todayDay,zone),parseMyWorkTotals);
 const bounds=zone?periodBounds(period,todayDay,zone):null;
 const refs=useJsonRead(bounds?"/api/referrals/proxy/my-totals?"+new URLSearchParams(bounds).toString():null,
  (b:unknown)=>{const v=b&&typeof b==="object"?(b as {referralsCreated?:unknown}).referralsCreated:null;return typeof v==="number"&&v>=0?v:null;});
 const [docCat,setDocCat]=useState("all"),[docQ,setDocQ]=useState("");
 const resultsKnown=[crit.phase,lab.phase,img.phase].some(p=>p==="ready");
 const results=resultsToReview({labCritical:(crit.data??[]).filter(r=>r.status==="OPEN"||r.status===""),labResults:lab.data??[],imagingResults:img.data??[]});
 const openTasks=(tasks.data??[]).filter(x=>!["PERFORMED","REVIEWED","CHECKED","NOT_DONE","CANCELLED"].includes(String(x.status??"").toUpperCase()));
 const waits=(queue.data??[]).filter(e=>e.state==="WAITING"||e.state==="CALLED").map(e=>Date.parse(e.queuedAt??"")).filter(Number.isFinite).map(at=>Math.max(0,Math.floor((now.getTime()-at)/60000)));
 const avg=waits.length?Math.round(waits.reduce((a,b)=>a+b,0)/waits.length):null;
 const today=period==="today";
 const tot=mine.phase==="ready"?mine.data?.totals??null:null;
 const num=(v:number|null|undefined)=>tot&&v!==null&&v!==undefined?String(v):null;
 const periodWait=tot?.averageWaitMinutes;
 const figures:[string,string|null][]=[
  [t.seen,num(tot?.patientsSeen)],[t.signed,num(tot?.consultationsSigned)],[t.unsigned,notes.phase==="ready"?String((notes.data??[]).length):null],
  [t.waiting,periodWait!==null&&periodWait!==undefined?t.min.replace("{n}",String(periodWait)):today&&queue.phase==="ready"&&avg!==null?t.min.replace("{n}",String(avg)):null],
  [t.onTime,num(tot?.resultsReviewed)],[t.rx,num(tot?.prescriptions)],[t.lab,num(tot?.labRequests)],[t.imaging,num(tot?.imagingRequests)],
  [t.referrals,refs.phase==="ready"&&refs.data!==null?String(refs.data):null],[t.admissions,num(tot?.admissions)]];
 /** The figures each report type keeps (TYPES in the drawing); "all" and "gen" keep every figure. */
 const TYPE_FIGURES:Partial<Record<ReportType,string[]>>={cons:[t.seen,t.signed,t.unsigned,t.waiting],rx:[t.rx],lab:[t.lab,t.onTime],img:[t.imaging],ward:[t.admissions],ref:[t.referrals],safe:[t.unsigned,t.onTime],doc:[t.signed,t.unsigned]};
 const shown=fullSheet?figures:figures.filter(f=>(TYPE_FIGURES[rtype]??[]).includes(f[0]));
 const finish:{key:string;work:string;n:string|null;screen:string}[]=[
  {key:"notes",work:t.unsigned,n:notes.phase==="ready"?String((notes.data??[]).length):null,screen:"M05-S04"},
  {key:"results",work:t.results,n:resultsKnown?String(results.length):null,screen:"M11-S08"},
  {key:"missed",work:t.missed,n:null,screen:"M02-S04"},
  {key:"tasks",work:t.tasks,n:tasks.phase==="ready"?String(openTasks.length):null,screen:"M10-S03"}];
 const exportCsv=()=>{
  const url=URL.createObjectURL(new Blob(["\ufeff"+csvText],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=t.file;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 const NA=<><span aria-hidden="true">—</span><span className={cx.why}>{t.noChart}</span></>;
 const dxRows:ChartRow[]=(mine.data?.topDiagnoses??[]).map((d,i)=>({key:d.codeSystem+d.code,label:d.code,value:d.count,tone:(["navy","blue","green","amber","red"] as const)[i%5]}));
 const dxTotal=dxRows.reduce((n,r)=>n+r.value,0);
 const dxPct:ChartRow[]=dxRows.map(r=>({...r,value:dxTotal?Math.round(r.value*100/dxTotal):0}));
 const kindRows:ChartRow[]=tot?([[t.seen,tot.patientsSeen,"navy"],[t.rx,tot.prescriptions,"blue"],[t.lab,tot.labRequests,"green"],[t.imaging,tot.imagingRequests,"amber"],[t.admissions,tot.admissions,"red"]] as const)
  .map(([label,v,tone])=>({key:label,label,value:v??0,tone})):[];
 const weekRows:ChartRow[]=(mine.data?.seenByDay??[]).map(d=>({key:d.date,label:d.date.slice(8),value:d.patientsSeen,tone:"navy"}));
 // 17 Dec: My reports opens on the printable report, written for the Medical Director and inspectors: the summary in a sentence, what needs
 // action and who owns it, each figure with how it is counted, the limits, and two signature lines. Only what was read is stated.
 const known=figures.filter(f=>f[1]!==null).length,pending=finish.filter(f=>f.n!==null&&f.n!=="0");
 const sentence=t.sumLine.replace("{period}",t[period]).replace("{known}",String(known)).replace("{all}",String(figures.length))
  .replace("{act}",pending.length?t.actLine.replace("{list}",pending.map(f=>f.work+" ("+f.n+")").join(", ")):"").trim();
 const missing=figures.filter(f=>f[1]===null).map(f=>f[0]);
 const HOW:Record<string,string>={[t.seen]:t.how_seen,[t.signed]:t.how_signed,[t.unsigned]:t.how_unsigned,[t.waiting]:tot?.averageWaitMinutes!=null?t.how_wait_p:t.how_waiting,[t.onTime]:t.how_rev,
  [t.rx]:t.how_rx,[t.lab]:t.how_lab,[t.imaging]:t.how_img,[t.referrals]:t.how_ref,[t.admissions]:t.how_adm};
 const how=(label:string)=>HOW[label]??"—";
 const csvText=useMemo(()=>{const q=(v:string)=>'"'+v.replace(/"/g,'""')+'"';
  return [[t.title,t[period]].map(q).join(","),...figures.map(([a,b])=>[a,b??"—"].map(q).join(",")),"",[t.work,t.number].map(q).join(","),...finish.map(f=>[f.work,f.n??"—"].map(q).join(","))].join("\r\n");
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[JSON.stringify(figures),JSON.stringify(finish.map(f=>f.n)),period,lang]);
 const [check,setCheck]=useState<string|null>(null);
 useEffect(()=>{let live=true;if(!globalThis.crypto?.subtle){setCheck(null);return;}
  void crypto.subtle.digest("SHA-256",new TextEncoder().encode("\ufeff"+csvText)).then(b=>{if(live)setCheck([...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join(""));});
  return()=>{live=false;};},[csvText]);
 const checkQr=useMemo(()=>{if(!check)return null;const c=qrcode(0,"M");c.addData(check);c.make();return c.createDataURL(2,0);},[check]);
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
  </>:rtype==="blood"?<p>{t.bloodLine}</p>:<><h4>{t.figures}</h4>
  <table className={cx.dl}><thead><tr><th scope="col">{t.figure}</th><th scope="col">{t[period]}</th><th scope="col">{t.howCounted}</th></tr></thead>
   <tbody>{shown.map(([a,b])=><tr key={a}><th scope="row">{a}</th><td>{b??"—"}</td><td>{how(a)}</td></tr>)}</tbody></table></>}
  <h4>{t.limits}</h4><p>{t.limitsLine.replace("{list}",missing.join(", ")||"—")}</p>
  <div className={cx.signs}><span>{t.signDoctor}</span><span>{t.signDirector}</span></div>
  <div className={qr.qrRow} data-report-check="">
   <span className={qr.qrCell}>{checkQr?<img src={checkQr} alt={(lang==="fr"?"Code QR du code de vérification ":"QR code of the check code ")+check} className={qr.qrBox}/>:<span aria-hidden="true" className={qr.qrBox}/>}<br/>
    <span className={"g "+qr.qrLine}>{lang==="fr"?"Code de vérification":"Check code"}: {check?check.slice(0,16):"—"} <span className={cx.why}>{t.checkLine}</span></span></span>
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
  <Tabs variant="screens" idPrefix="rp" label={t.views} active={section} onChange={setSection} tabs={[
   {key:"report",label:t.viewReport,icon:FileText},{key:"figures",label:t.viewFigures,icon:ChartColumn},{key:"documents",label:t.viewDocuments,icon:ClipboardList}]}/>
  <Panel idPrefix="rp" active={section}>
   {section==="figures"?<>
    <ul className={cx.tiles} data-n="5" aria-label={t.figures}>{figures.map(([label,value])=><li key={label} className={cx.tile}><span><small>{label}</small><b>{value??"—"}</b>{value===null&&<span className={cx.why}>{t.noFigure}</span>}</span></li>)}</ul>
    <Charts label={t.charts}>
     <Chart icon={BarChart3} title={t.diagnoses}>{dxPct.length?<Bars rows={dxPct} label={t.diagnoses}/>:NA}</Chart>
     <Chart icon={PieChart} title={t.byKind}>{kindRows.length?<Ring rows={kindRows} word={t[period]} label={t.byKind}/>:NA}</Chart>
     <Chart icon={BarChart3} title={t.seenWeek}>{weekRows.length?<Cols rows={weekRows} label={t.seenWeek}/>:NA}</Chart>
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
