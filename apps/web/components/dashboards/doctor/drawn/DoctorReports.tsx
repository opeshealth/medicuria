"use client";
/**
 * My reports, as drawn (2-doctor.html, menu "Reports", last layer of 17 Dec 2026): Print and Export to spreadsheet; one bar with the period tabs
 * Today / This week / This month, the Date and the Report type; the views Report / Figures / Documents. Report is the printable sheet
 * (ReportSheet.tsx, fourteen sections) with "Other printouts" under it; Figures keeps the ten figures, the three charts and "Still to finish";
 * Documents lists every document the doctor's job prints, with chips by kind and a search.
 *
 * The reads are in report-data.ts; every figure is the doctor's own work, counted by the service that keeps it. A figure whose read is refused
 * or fails shows "—". Export writes the figures shown to a CSV file; the check code is the SHA-256 of that export, so a printed sheet can be
 * compared with a fresh export (19 Dec 2026). "Results reviewed on time" is a share against the hospital's own target (setting, V1177).
 */
import {DateInput} from "../../../ui/DateInput";
import {useEffect,useMemo,useRef,useState} from "react";
import qrcode from "qrcode-generator";
import {printDocument} from "../../../print/PrintPreview";
import {whenStill} from "../../../print/print-page";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {ArrowRight,BarChart3,BedDouble,CalendarDays,ChartColumn,ClipboardList,Download,FileText,FlaskConical,FolderOpen,Hash,Languages,ListChecks,MousePointerClick,PieChart,Pill as PillIcon,Printer,Stamp} from "lucide-react";
import {useSidebarRoutes} from "../../../app-shell/ShellControls";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {useModuleOn} from "../../../../lib/app-shell/viewer-access";
import {facilityToday,useFacilityProfile} from "../../../../lib/facility-profile";
import {Bars,Btn,Card,Chart,Charts,Cols,Head,Page,Panel,Ring,Table,Tabs,cx,dayWords,fill,matches,useLang,type ChartRow,type Lang} from "./Kit";
import {OtherPrintout,REPORT_TYPES,ReportSheet,printoutPaper,reportPaper,type Figure,type ReportType} from "./ReportSheet";
import {usePeriodBefore,useReportData,type Period} from "./report-data";
import {ReportTable} from "../../../reports/ReportParts";
import {changeWords,periodBefore,rangeWords} from "../../../reports/report-model";

type Section="report"|"figures"|"documents";
type Kind="report"|"orders"|"notes"|"results"|"letters"|"inpatient"|"appointments";
/** The documents of the drawing (its catalogue D), in its order. `screen` is the page where the real document is made or opened; the three of
 * the kind "report" are printed from here, because they are the doctor's own. */
const DOCUMENTS:readonly (readonly [string,string,string,Kind,string|null])[]=[
 ["rx","Prescription","Ordonnance médicale","orders","M08-S01"],["lab","Laboratory request","Demande d’examens de laboratoire","orders","M11-S01"],["img","Imaging request","Demande d’imagerie","orders","M12-S01"],
 ["blood","Blood product request","Demande de produits sanguins","orders","M15-S03"],
 ["note","Consultation note","Note de consultation","notes","M31-S04"],["visit","Encounter summary","Résumé de consultation","notes","M31-S04"],["round","Ward round record","Fiche de visite","notes","M04-S08"],
 ["labres","Laboratory result report","Compte rendu de laboratoire","results","M31-S04"],["imgres","Radiology report","Compte rendu de radiologie","results","M31-S04"],
 ["cert","Medical certificate (sick leave)","Certificat médical (arrêt de travail)","letters","M31-S04"],["ref","Referral letter","Lettre de transfert","letters","M16-S01"],
 ["death","Death documentation worksheet","Fiche de documentation du décès","letters","M04-S02"],
 ["adm","Admission assessment","Évaluation d’admission","inpatient","M04-S02"],["dis","Discharge summary","Résumé de sortie","inpatient","M31-S04"],["consent","Informed consent for a procedure","Consentement éclairé","inpatient","M14-S03"],
 ["appt","Appointment slip","Convocation","appointments","M02-S01"],
 ["own","My activity report","Mon rapport d’activité","report",null],["queue","Today’s patient list","Liste des patients du jour","report",null],["hand","Clinical handover sheet","Fiche de relève","report",null]];
const TEXT={
 en:{title:"My reports",line:"Your own clinical work. Money and other doctors' work are not shown.",print:"Print",export:"Export to spreadsheet",period:"Period",today:"Today",week:"This week",month:"This month",
  date:"Date",reportType:"Report",views:"Report views",viewReport:"Report",viewFigures:"Figures",viewDocuments:"Documents",figures:"Figures",seen:"Patients seen",signed:"Consultations signed",
  unsigned:"Notes not signed",waiting:"Average waiting",onTime:"Results reviewed on time",rx:"Prescriptions",lab:"Lab requests",imaging:"Imaging requests",referrals:"Referrals",admissions:"Admissions",min:"{n} min",
  charts:"Report charts",diagnoses:"Most common diagnoses (%)",byKind:"My work by kind",seenWeek:"Patients seen this week",finish:"Still to finish",work:"Work",number:"Number",action:"Action",open:"Open",
  results:"Results to review",missed:"Follow-ups missed",tasks:"Tasks for me",file:"my-reports.csv",report:"My activity report",
  noFigure:"This figure could not be read just now.",noChart:"Nothing to show for this period.",reading:"Reading your work…",other:"Other printouts",todayList:"Today's patient list",handSheet:"Handover sheet",
  how_seen:"Different patients whose consultation you started",how_signed:"Notes you signed",how_unsigned:"Notes you wrote that are not signed, today",how_wait:"Average minutes from joining the queue to your call",how_waitNow:"Average of the minutes the patients in the queue have waited now",
  how_noWait:"You called no patient from the queue in this period",how_onTime:"{a} of the {b} laboratory reports you acknowledged, within {t} minutes of their release",how_noReview:"You acknowledged no laboratory report in this period",
  how_rx:"Prescriptions you wrote (drafts not counted)",how_lab:"Laboratory orders you made",how_img:"Imaging requests you made",how_ref:"Referrals you wrote",how_adm:"Patients you placed in a bed",
  document:"Document",language:"French",kind:"Kind",docSearch:"Search a document",kinds:"Kinds of document",k_all:"All",k_report:"Reports",k_orders:"Prescriptions & orders",k_notes:"Notes",k_results:"Results",k_letters:"Certificates & letters",k_inpatient:"Inpatient",k_appointments:"Appointments",
  noPage:"Your account cannot open the page of this document.",checkLine:"The check code is the SHA-256 of the exported figures: export again and compare to check this sheet.",atLeast:"{n} or more",compared:"Compared with the period before",now:"This period",before:"Period before",change:"Change"},
 fr:{title:"Mes rapports",line:"Votre travail clinique seulement. L’argent et le travail des autres ne sont pas affichés.",print:"Imprimer",export:"Exporter",period:"Période",today:"Aujourd’hui",week:"Cette semaine",month:"Ce mois-ci",
  date:"Date",reportType:"Rapport",views:"Vues du rapport",viewReport:"Rapport",viewFigures:"Chiffres",viewDocuments:"Documents",figures:"Chiffres",seen:"Patients vus",signed:"Consultations signées",
  unsigned:"Notes non signées",waiting:"Attente moyenne",onTime:"Résultats examinés à temps",rx:"Ordonnances",lab:"Demandes de labo",imaging:"Demandes d’imagerie",referrals:"Orientations",admissions:"Admissions",min:"{n} min",
  charts:"Graphiques du rapport",diagnoses:"Diagnostics les plus fréquents (%)",byKind:"Mon travail par nature",seenWeek:"Patients vus cette semaine",finish:"Reste à terminer",work:"Travail",number:"Nombre",action:"Action",open:"Ouvrir",
  results:"Résultats à lire",missed:"Suivis manqués",tasks:"Mes tâches",file:"mes-rapports.csv",report:"Mon rapport d’activité",
  noFigure:"Ce chiffre n’a pas pu être lu pour le moment.",noChart:"Rien à afficher pour cette période.",reading:"Lecture de votre travail…",other:"Autres impressions",todayList:"Liste des patients du jour",handSheet:"Fiche de relève",
  how_seen:"Patients différents dont vous avez commencé la consultation",how_signed:"Notes que vous avez signées",how_unsigned:"Notes que vous avez écrites et non signées, aujourd’hui",how_wait:"Minutes moyennes entre l’entrée dans la file et votre appel",how_waitNow:"Moyenne des minutes d’attente des patients actuellement dans la file",
  how_noWait:"Vous n’avez appelé aucun patient de la file sur cette période",how_onTime:"{a} des {b} comptes rendus de laboratoire dont vous avez pris connaissance, dans les {t} minutes suivant leur diffusion",how_noReview:"Vous n’avez pris connaissance d’aucun compte rendu de laboratoire sur cette période",
  how_rx:"Ordonnances rédigées (brouillons non comptés)",how_lab:"Demandes de laboratoire faites",how_img:"Demandes d’imagerie faites",how_ref:"Orientations rédigées",how_adm:"Patients que vous avez placés dans un lit",
  document:"Document",language:"Anglais",kind:"Nature",docSearch:"Rechercher un document",kinds:"Natures de document",k_all:"Tout",k_report:"Rapports",k_orders:"Ordonnances et demandes",k_notes:"Notes",k_results:"Résultats",k_letters:"Certificats et lettres",k_inpatient:"Hospitalisation",k_appointments:"Rendez-vous",
  noPage:"Votre compte ne peut pas ouvrir la page de ce document.",checkLine:"Le code de vérification est le SHA-256 des chiffres exportés : exportez à nouveau et comparez pour vérifier cette feuille.",atLeast:"{n} ou plus",compared:"Comparaison avec la période précédente",now:"Cette période",before:"Période précédente",change:"Évolution"},
} as const;
const WEEKDAY={en:["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],fr:["dim.","lun.","mar.","mer.","jeu.","ven.","sam."]};
const KINDS:readonly Kind[]=["orders","notes","results","letters","inpatient","appointments","report"];
const KIND_ICON={orders:PillIcon,notes:FileText,results:FlaskConical,letters:Stamp,inpatient:BedDouble,appointments:CalendarDays,report:ChartColumn} as const;
/** The first day of the period that contains a hospital day: the day itself, its Monday, or the first of its month. */
const firstDay=(period:Period,day:string)=>{const [y,m,d]=day.split("-").map(Number),at=new Date(Date.UTC(y,m-1,d));
 return period==="today"?day:period==="month"?day.slice(0,8)+"01":new Date(at.getTime()-((at.getUTCDay()+6)%7)*86400000).toISOString().slice(0,10);};

export function DoctorReports({lang:asked}:{lang?:Lang}){
 const hospital=useFacilityProfile(),booking=useModuleOn("M02"),bloodOn=useModuleOn("M15");
 const lang=useLang(asked),t=TEXT[lang];
 const zone=hospital.timeZone??null,todayDay=facilityToday();
 const [rtype,setRtype]=useState<ReportType>("all"),[period,setPeriod]=useState<Period>("today"),[day,setDay]=useState(todayDay);
 const [section,setSection]=useState<Section>("report"),[preview,setPreview]=useState<null|"own"|"queue"|"hand">(null);
 const [docKind,setDocKind]=useState<"all"|Kind>("all"),[docQ,setDocQ]=useState("");
 const paper=useRef<HTMLDivElement>(null),routes=useSidebarRoutes();
 const data=useReportData(period,day,zone);
 const tot=data.totals.phase==="ready"?data.totals.data?.totals??null:null,rules=data.totals.data?.rules,onTime=data.totals.data?.reviewedOnTime??null;
 const num=(v:number|null|undefined)=>tot&&v!==null&&v!==undefined?String(v):null;
 const reviewed=tot?.resultsReviewed??null;
 const share=onTime===null||reviewed===null?null:reviewed===0?"—":Math.round(onTime*100/reviewed)+" %";
 // Today, before the first call of the day has made an average, the patients waiting now give one.
 const waitsNow=data.queue.rows.filter(e=>(e.state==="WAITING"||e.state==="CALLED")&&!!e.queuedAt).map(e=>Math.max(0,Math.floor((data.now.getTime()-Date.parse(e.queuedAt!))/60000)));
 const waitNow=period==="today"&&day===todayDay&&waitsNow.length?Math.round(waitsNow.reduce((a,b)=>a+b,0)/waitsNow.length):null;
 const wait=tot?.averageWaitMinutes??waitNow;
 const figures:Figure[]=[
  {key:"seen",label:t.seen,value:num(tot?.patientsSeen),how:t.how_seen},{key:"signed",label:t.signed,value:num(tot?.consultationsSigned),how:t.how_signed},
  {key:"unsigned",label:t.unsigned,value:data.drafts.ready?String(data.drafts.total):null,how:t.how_unsigned},
  // The totals were read and hold no average: no patient was called in this period. That is said as such, not as a failed read.
  {key:"waiting",label:t.waiting,value:wait===null?tot?"—":null:fill(t.min,{n:wait}),how:wait===null&&tot?t.how_noWait:tot?.averageWaitMinutes==null&&waitNow!==null?t.how_waitNow:t.how_wait},
  {key:"onTime",label:t.onTime,value:share,how:share===null?t.noFigure:reviewed===0?t.how_noReview:fill(t.how_onTime,{a:onTime??0,b:reviewed??0,t:rules?.reviewTargetMinutes??60})},
  {key:"rx",label:t.rx,value:num(tot?.prescriptions),how:t.how_rx},{key:"lab",label:t.lab,value:num(tot?.labRequests),how:t.how_lab},{key:"imaging",label:t.imaging,value:num(tot?.imagingRequests),how:t.how_img},
  {key:"referrals",label:t.referrals,value:data.referralsCount===null?null:String(data.referralsCount),how:t.how_ref},{key:"admissions",label:t.admissions,value:num(tot?.admissions),how:t.how_adm}];
 const count=(ready:boolean,complete:boolean,n:number)=>!ready?null:complete?String(n):fill(t.atLeast,{n});
 const finish:{key:string;work:string;n:string|null;screen:string}[]=[
  {key:"notes",work:t.unsigned,n:figures[2].value,screen:"M05-S04"},
  {key:"results",work:t.results,n:count(data.results.ready,data.results.complete,data.results.rows.length),screen:"M11-S08"},
  ...(booking?[{key:"missed",work:t.missed,n:data.follow.missed===null?null:count(true,data.follow.complete,data.follow.missed),screen:"M02-S04"}]:[]),
  {key:"tasks",work:t.tasks,n:count(data.tasks.ready,data.tasks.complete,data.tasks.rows.length),screen:"M10-S03"}];
 const first=firstDay(period,day),periodWords=first===day?dayWords(day,lang):dayWords(first,lang)+" – "+dayWords(day,lang);
 const csvText=useMemo(()=>{const q=(v:string)=>'"'+v.replace(/"/g,'""')+'"';
  return [[t.title,periodWords].map(q).join(","),...figures.map(f=>[f.label,f.value??"—"].map(q).join(",")),"",[t.work,t.number].map(q).join(","),...finish.map(f=>[f.work,f.n??"—"].map(q).join(","))].join("\r\n");
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[JSON.stringify(figures),JSON.stringify(finish.map(f=>f.n)),periodWords,lang]);
 const exportCsv=()=>{
  const url=URL.createObjectURL(new Blob(["\ufeff"+csvText],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=t.file;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 const [check,setCheck]=useState<string|null>(null);
 useEffect(()=>{let live=true;if(!globalThis.crypto?.subtle){setCheck(null);return;}
  void crypto.subtle.digest("SHA-256",new TextEncoder().encode("\ufeff"+csvText)).then(b=>{if(live)setCheck([...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join(""));});
  return()=>{live=false;};},[csvText]);
 const checkQr=useMemo(()=>{if(!check)return null;const c=qrcode(0,"M");c.addData(check);c.make();return c.createDataURL(2,0);},[check]);
 // The number of the sheet: its day and the start of its check code, so two sheets with different figures never carry the same number.
 const number="REP-"+day.replaceAll("-","")+(check?"-"+check.slice(0,6).toUpperCase():"");
 const NA=<p className={cx.empty}>{data.totals.phase==="ready"?t.noChart:t.noFigure}</p>;
 const dx=data.totals.data?.topDiagnoses??[],dxTotal=dx.reduce((n,r)=>n+r.count,0);
 // The name first, the code after it; a diagnosis recorded before names were kept has only its code.
 const dxRows:ChartRow[]=dx.map((d,i)=>{const name=data.totals.data?.names[d.codeSystem+d.code];return {key:d.codeSystem+d.code,label:name?name+" ("+d.code+")":d.code,value:dxTotal?Math.round(d.count*100/dxTotal):0,tone:(["navy","blue","green","amber","red"] as const)[i%5]};});
 const kindRows:ChartRow[]=tot?([[t.seen,tot.patientsSeen,"navy"],[t.rx,tot.prescriptions,"blue"],[t.lab,tot.labRequests,"green"],[t.imaging,tot.imagingRequests,"amber"],[t.admissions,tot.admissions,"red"]] as const)
  .map(([label,v,tone])=>({key:label,label,value:v??0,tone})):[];
 // A week is read by its days (Mon, Tue ...); a month by the day and its number.
 // The numbers of the charts as a table, beside the period before (yesterday, the same days of last week or last month).
 const range={from:first,to:day},before=periodBefore({preset:period,from:"",to:""},range),was=usePeriodBefore(before,zone);
 const compared=([["seen","patientsSeen"],["signed","consultationsSigned"],["rx","prescriptions"],["lab","labRequests"],["imaging","imagingRequests"],["admissions","admissions"]] as const).map(([k,key])=>{
  const n=tot?.[key]??null,b=was?.totals[key]??null;return [t[k],n===null?"—":String(n),b===null?"—":String(b),changeWords(n,b)?.words||"—"];});
 const weekRows:ChartRow[]=(data.totals.data?.seenByDay??[]).map(d=>{const [y,m,n]=d.date.split("-").map(Number),w=WEEKDAY[lang][new Date(Date.UTC(y,m-1,n)).getUTCDay()];
  return {key:d.date,label:period==="month"?w+" "+n:w,value:d.patientsSeen,tone:"navy"};});
 const input={data,type:rtype,figures,periodWords,check,number,checkQr};
 const sheet=()=>data.reading?<Card icon={FileText} title={t.report} id="rp-reading"><p className={cx.empty} role="status">{t.reading}</p></Card>:<><ReportSheet input={input} lang={lang}/><p className={cx.note}>{t.checkLine}</p></>;
 // A print is asked for: its sheet is drawn aside, and handed to the print preview when all its names are there.
 const me=useStaffDirectory().find(data.me),make=useRef<(node:HTMLElement,kind:"own"|"queue"|"hand")=>void>(()=>{});
 make.current=(node,kind)=>{
  const chart=(title:string,rows:ChartRow[],say?:(n:number)=>string)=>({title,points:rows.map(r=>({label:r.label,value:r.value,...(say?{said:say(r.value)}:{})}))});
  printDocument(kind==="own"?reportPaper(node,input,{checkLine:t.checkLine,compared:{title:t.compared,head:[t.work,t.now,t.before,t.change],rows:compared,note:before?t.before+(lang==="fr"?" : ":": ")+rangeWords(before,lang):undefined},
   charts:[chart(t.byKind,kindRows),chart(t.diagnoses,dxRows,n=>n+" %"),...(weekRows.length>1?[chart(period==="week"?t.seenWeek:t.seen,weekRows)]:[])]},me,lang):printoutPaper(node,kind,data.now,lang),lang,kind==="own"?{onExport:exportCsv}:{});
  setPreview(null);
 };
 useEffect(()=>{
  const node=paper.current;
  if(!preview||data.reading||!node)return;
  return whenStill(node,()=>make.current(node,preview));
 },[preview,data.reading]);
 const address=(id:string|null)=>{if(!id)return null;const p=screenPath(id);return routes.includes(p)?p:null;};
 const [name,other]=lang==="fr"?[2,1] as const:[1,2] as const;
 const found=DOCUMENTS.filter(x=>(bloodOn||x[0]!=="blood")&&matches(docQ,x[1],x[2]));
 const listed=found.filter(x=>docKind==="all"||x[3]===docKind);
 const documentsView=<Card icon={FileText} title={t.viewDocuments} id="rp-docs">
  <Tabs idPrefix="rpd" label={t.kinds} active={docKind} onChange={setDocKind} tabs={[{key:"all" as "all"|Kind,label:t.k_all,icon:FolderOpen,count:found.length},...KINDS.map(k=>({key:k as "all"|Kind,label:t[`k_${k}`],icon:KIND_ICON[k],count:found.filter(x=>x[3]===k).length}))]}/>
  <Panel idPrefix="rpd" active={docKind}>
   <div className={cx.bar}><input className={cx.in+" "+cx.search} type="search" value={docQ} maxLength={100} onChange={e=>setDocQ(e.target.value)} placeholder={t.docSearch} aria-label={t.docSearch}/></div>
   <Table lang={lang} caption={t.viewDocuments} empty={!listed.length} cols={[{icon:FileText,label:t.document},{icon:Languages,label:t.language},{icon:Hash,label:t.kind},{icon:MousePointerClick,label:t.action}]}>
    {listed.map(x=>{const to=address(x[4]);return <tr key={x[0]}><td><b>{x[name]}</b></td><td lang={lang==="fr"?"en":"fr"}>{x[other]}</td><td>{t[`k_${x[3]}`]}</td><td><span data-row-actions="">{x[3]==="report"
      ?<Btn primary icon={Printer} busy={!!preview} onClick={()=>setPreview(x[0] as "own"|"queue"|"hand")} label={t.print+": "+x[name]}>{t.print}</Btn>:<Btn icon={ArrowRight} href={to} why={to?null:t.noPage} label={t.open+": "+x[name]}>{t.open}</Btn>}</span></td></tr>;})}
   </Table></Panel>
 </Card>;
 return <Page data-drawn-doctor="reports">
  <Head icon={ChartColumn} title={t.title} line={t.line} id="rp-title" actions={<><Btn icon={Printer} busy={!!preview} onClick={()=>setPreview("own")}>{t.print}</Btn><Btn primary icon={Download} onClick={exportCsv}>{t.export}</Btn></>}/>
  <div className={cx.bar} data-report-bar="">
   <Tabs idPrefix="rpp" label={t.period} active={period} onChange={setPeriod} tabs={[{key:"today",label:day===todayDay?t.today:dayWords(day,lang),icon:CalendarDays},{key:"week",label:t.week,icon:CalendarDays},{key:"month",label:t.month,icon:CalendarDays}]}/>
   <label className={cx.f}><span className={cx.keep}>{t.date}</span> <DateInput type="date" className={cx.in} value={day} max={todayDay} onChange={e=>setDay(/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)&&e.target.value<=todayDay?e.target.value:todayDay)}/></label>
   <label className={cx.f}><span className={cx.keep}>{t.reportType}</span> <select className={cx.in} value={rtype} onChange={e=>setRtype(e.target.value as ReportType)} data-report-type="">{REPORT_TYPES.map(x=><option key={x[0]} value={x[0]}>{x[name]}</option>)}</select></label>
  </div>
  <Tabs variant="screens" idPrefix="rp" label={t.views} active={section} onChange={setSection} tabs={[
   {key:"report",label:t.viewReport,icon:FileText},{key:"figures",label:t.viewFigures,icon:ChartColumn},{key:"documents",label:t.viewDocuments,icon:ClipboardList}]}/>
  <Panel idPrefix="rp" active={section}>
   {section==="figures"?<>
    <ul className={cx.tiles} data-n="5" aria-label={t.figures}>{figures.map(f=><li key={f.key} className={cx.tile}><span><small>{f.label}</small><b>{f.value??"—"}</b>{f.value===null?<small>{t.noFigure}</small>:<span className={cx.why}>{f.how}</span>}</span></li>)}</ul>
    <Charts label={t.charts}>
     <Chart icon={BarChart3} title={t.diagnoses}>{dxRows.length?<Bars rows={dxRows} label={t.diagnoses}/>:NA}</Chart>
     <Chart icon={PieChart} title={t.byKind}>{kindRows.length?<Ring rows={kindRows} word={periodWords} label={t.byKind}/>:NA}</Chart>
     <Chart icon={BarChart3} title={period==="week"?t.seenWeek:t.seen}>{weekRows.length?<Cols rows={weekRows} label={t.seen}/>:NA}</Chart>
    </Charts>
    <div className={cx.gap10}/>
    <ReportTable lang={lang} detail={{title:t.compared,head:[t.work,t.now,t.before,t.change],numeric:[1,2,3],rows:compared,note:before?t.before+(lang==="fr"?" : ":": ")+rangeWords(before,lang):undefined}}/>
    <div className={cx.gap10}/>
    <Card icon={ListChecks} title={t.finish} id="rp-finish">
     <Table lang={lang} caption={t.finish} cols={[{icon:ClipboardList,label:t.work},{icon:Hash,label:t.number},{icon:MousePointerClick,label:t.action}]}>
      {finish.map((f,i)=><tr key={f.key}><td>{f.work}</td><td>{f.n??"—"}</td><td><span data-row-actions=""><Btn primary={i===0} icon={ArrowRight} href={screenPath(f.screen)}>{t.open}</Btn></span></td></tr>)}
     </Table>
    </Card></>
   :section==="report"?<>{sheet()}
    <Card icon={Printer} title={t.other} id="rp-other"><div className={cx.acts}><Btn icon={ListChecks} busy={!!preview} onClick={()=>setPreview("queue")}>{t.todayList}</Btn><Btn icon={ClipboardList} busy={!!preview} onClick={()=>setPreview("hand")}>{t.handSheet}</Btn></div></Card></>:documentsView}
  </Panel>
  <div className={cx.end}/>
  {preview&&!data.reading&&<div hidden>{preview==="own"?<ReportSheet innerRef={paper} input={input} lang={lang}/>:<OtherPrintout kind={preview} data={data} lang={lang} innerRef={paper}/>}</div>}
 </Page>;
}
export default DoctorReports;
