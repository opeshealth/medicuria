"use client";
/**
 * Results inbox as drawn (2-doctor.html, menu "Results inbox", 13 Dec 2026): head card, To review / Critical / Waiting / Reviewed, the kind
 * buttons (All, Laboratory, Blood, X-ray & CT, Ultrasound, Heart), the numbered list (#, Patient, MRN, Result with its department under it,
 * Time, Flag, Open) and the two charts (a ring of what is to review by kind, and critical against others). Critical results come first.
 *
 * Reads, the same as the doctor's home: open critical laboratory values (/api/lab/proxy/critical/open), verified laboratory orders
 * (/api/lab/proxy/orders/status/VERIFIED) and verified imaging reports (/api/imaging/proxy/worklists/results). Each read is gated by its
 * service; a refused or failed read is said in words, never shown as no results. Blood results, results still being processed, results
 * already reviewed and the record number have no read for this list yet: their drawn place says so.
 */
import {useMemo,useState} from "react";
import {AlertTriangle,BarChart3,Clock,FlaskConical,Inbox,ListChecks,MousePointerClick,PieChart,ScanLine,User,FileText,ClipboardCheck,Dot,IdCard} from "lucide-react";
import {ResultReviewDrawer} from "./drawn/DoctorOrderForms";
import {SOURCES,camelKeys,imagingState,resultsToReview,type Result} from "../../../lib/dashboards/doctor.mjs";
import {rowFacts} from "../../../lib/consultation/queue-row-words.mjs";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {patientLabel,usePatientIdentities} from "../../shared-pickers/pickers";
import {PatientTaskLink} from "../../encounters/PatientTaskLink";
import {StateMessage} from "../kit";
import {plainCode} from "../../../lib/dashboards/plain-code";
import {DrawnCard,DrawnHead,DrawnTabs,DrawnTools,ThIcon,drawn} from "./DrawnPage";
import {Dw2Page} from "./Dw2Page";
import {CountRing,CountRows,DrawnChart,DrawnCharts,NotConnected,OtherScreens,drawnMore,useJsonRead,type ReadPhase} from "./DrawnMore";

type Lang="en"|"fr";
type Tab="review"|"critical"|"waiting"|"reviewed"|"labReports"|"imgRequests"|"imgReports";
type Kind="all"|"lab"|"blood"|"xray"|"us"|"heart";
const TEXT={
 en:{title:"Results inbox",line:"Laboratory, blood, imaging, ultrasound and heart results. Critical ones come first.",tabs:"Result lists",kinds:"Kind of result",
  review:"To review",critical:"Critical",waiting:"Waiting",reviewed:"Reviewed",all:"All",lab:"Laboratory",blood:"Blood",xray:"X-ray & CT",us:"Ultrasound",heart:"Heart",
  deptLab:"Laboratory",deptImaging:"Radiology",deptHeart:"Cardiology",toReview:"to review",
  list:"Results to review",criticalList:"Critical results",num:"#",patient:"Patient",mrn:"MRN",result:"Result",time:"Time",flag:"Flag",action:"Action",open:"Open",
  flagCritical:"Critical",flagNew:"New",labResult:"Laboratory result",imagingResult:"Imaging report",search:"Search this list",showing:"Showing {a}–{b} of {n}",
  none:"No result is waiting for your review.",reading:"Reading results…",
  failed:"Some results could not be read. This does not mean there are none: {which}.",denied:"Your role cannot read: {which}.",
  srcLab:"laboratory",srcImaging:"imaging",
  waitingNotYet:"The results you are waiting for could not be read. This does not mean there are none.",waitingNone:"No laboratory result is awaited.",test:"Test",due:"Due",overdue:"Overdue",expected:"Expected",reviewedNotYet:"Only critical laboratory results you have acknowledged are listed here; other reviewed results are not connected to this list yet.",reviewedNone:"No acknowledged critical result.",
  bloodNotYet:"Blood bank results are not connected to this list yet.",bloodTitle:"Blood bank results (verified)",bloodNone:"No verified blood bank result.",grouping:"Blood group",crossmatch:"Crossmatch",mrnNotYet:"No medical record number scheme is configured, so the MRN column stays empty.",
  labReports:"Laboratory reports",imgRequests:"Imaging requests",imgRequestsLine:"What was asked of radiology: the imaging requests the service lets you read, newest first",requested:"Requested",noImgRequests:"No imaging request.",openRequest:"Open request",imgReports:"Imaging reports",labReportsLine:"Verified reports and amendments",imgReportsLine:"Radiology reports and amendments",study:"Study",released:"Released",reported:"Reported",state:"State",verified:"Verified",openReport:"Open report",noLabReports:"No verified laboratory report.",noImgReports:"No verified imaging report.",charts:"Result charts",byKind:"To review, by kind",critVsOther:"Critical against others",other:"Other",imaging:"Imaging"},
 fr:{title:"Boîte des résultats",line:"Résultats de laboratoire, de sang, d’imagerie, d’échographie et cardiaques. Les critiques d’abord.",tabs:"Listes de résultats",kinds:"Type de résultat",
  review:"À examiner",critical:"Critiques",waiting:"En attente",reviewed:"Examinés",all:"Tous",lab:"Laboratoire",blood:"Sang",xray:"Radio et scanner",us:"Échographie",heart:"Cœur",
  deptLab:"Laboratoire",deptImaging:"Radiologie",deptHeart:"Cardiologie",toReview:"à examiner",
  list:"Résultats à examiner",criticalList:"Résultats critiques",num:"N°",patient:"Patient",mrn:"N° de dossier",result:"Résultat",time:"Heure",flag:"Signal",action:"Action",open:"Ouvrir",
  flagCritical:"Critique",flagNew:"Nouveau",labResult:"Résultat de laboratoire",imagingResult:"Compte rendu d’imagerie",search:"Rechercher dans cette liste",showing:"Affichage de {a} à {b} sur {n}",
  none:"Aucun résultat n’attend votre examen.",reading:"Lecture des résultats…",
  failed:"Certains résultats n’ont pas pu être lus. Cela ne signifie pas qu’il n’y en a aucun : {which}.",denied:"Votre rôle ne peut pas lire : {which}.",
  srcLab:"laboratoire",srcImaging:"imagerie",
  waitingNotYet:"Les résultats attendus n’ont pas pu être lus. Cela ne veut pas dire qu’il n’y en a aucun.",waitingNone:"Aucun résultat de laboratoire attendu.",test:"Examen",due:"Prévu",overdue:"En retard",expected:"Attendu",reviewedNotYet:"Seuls les résultats critiques de laboratoire déjà accusés figurent ici ; les autres résultats revus ne sont pas encore reliés à cette liste.",reviewedNone:"Aucun résultat critique accusé.",
  bloodNotYet:"Les résultats de la banque de sang ne sont pas encore reliés à cette liste.",bloodTitle:"Résultats de la banque de sang (vérifiés)",bloodNone:"Aucun résultat vérifié de la banque de sang.",grouping:"Groupe sanguin",crossmatch:"Épreuve de compatibilité",mrnNotYet:"Aucun schéma de numéro de dossier n’est configuré : la colonne reste vide.",
  labReports:"Comptes rendus de laboratoire",imgRequests:"Demandes d’imagerie",imgRequestsLine:"Ce qui a été demandé à la radiologie : les demandes que le service vous laisse lire, les plus récentes d’abord",requested:"Demandé",noImgRequests:"Aucune demande d’imagerie.",openRequest:"Ouvrir la demande",imgReports:"Comptes rendus d’imagerie",labReportsLine:"Comptes rendus validés et modifications",imgReportsLine:"Comptes rendus de radiologie et modifications",study:"Examen",released:"Publié",reported:"Rédigé",state:"État",verified:"Validé",openReport:"Ouvrir le compte rendu",noLabReports:"Aucun compte rendu de laboratoire validé.",noImgReports:"Aucun compte rendu d’imagerie validé.",charts:"Graphiques des résultats",byKind:"À examiner, par type",critVsOther:"Critiques et autres",other:"Autres",imaging:"Imagerie"},
} as const;
const source=(id:string)=>{const s=SOURCES.find(x=>x.id===id);if(!s)throw new Error("Unknown doctor read "+id);return s;};
const LAB_CRITICAL=source("labCritical"),LAB_RESULTS=source("labResults"),IMAGING=source("imagingResults");
const asResults=(parse:(b:unknown)=>unknown[]|null)=>(body:unknown)=>parse(body) as Result[]|null;
const parseLabCritical=asResults(LAB_CRITICAL.parse),parseLabResults=asResults(LAB_RESULTS.parse),parseImaging=asResults(IMAGING.parse);
/** The kind button a result belongs to: laboratory, or the imaging modality (DICOM codes). */
export function resultKind(r:Result):Exclude<Kind,"all"|"blood">{
 if(r.source!=="imaging")return "lab";
 const m=String(r.modality??"").toUpperCase();
 return m==="US"?"us":m==="ECG"||m==="EKG"||m==="ECHO"||m==="HD"?"heart":"xray";
}
const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k)=>String(v[k]??""));

type Waiting={itemId:string;orderId:string;patientId:string;testCode:string;dueAt:string|null;timing:string};
const WUUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function parseWaiting(body:unknown):Waiting[]|null{
 const items=body&&typeof body==="object"?(body as {items?:unknown}).items:null;
 if(!Array.isArray(items))return null;
 return (items.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]).filter(x=>WUUID.test(String(x.itemId))&&WUUID.test(String(x.patientId))&&WUUID.test(String(x.orderId)))
  .map(x=>({itemId:String(x.itemId),orderId:String(x.orderId).toLowerCase(),patientId:String(x.patientId).toLowerCase(),testCode:String(x.testCode??""),dueAt:typeof x.dueAt==="string"?x.dueAt:null,timing:String(x.timing??"")}));
}
export function ResultsInbox({lang:asked}:{lang?:Lang}){
 useFacilityProfile();
 const [shell]=useShellLanguage();
 const lang:Lang=asked??(shell==="fr"?"fr":"en"),t=TEXT[lang];
 const now=useMemo(()=>new Date(),[]);
 const critical=useJsonRead<Result[]>(LAB_CRITICAL.url(now),parseLabCritical);
 const lab=useJsonRead<Result[]>(LAB_RESULTS.url(now),parseLabResults);
 const imaging=useJsonRead<Result[]>(IMAGING.url(now),parseImaging);
 const reads:[string,ReadPhase][]=[[t.srcLab,critical.phase],[t.srcLab,lab.phase],[t.srcImaging,imaging.phase]];
 const all=useMemo(()=>resultsToReview({labCritical:(critical.data??[]).filter(r=>r.status==="OPEN"||r.status===""),labResults:lab.data??[],imagingResults:imaging.data??[]}),[critical.data,lab.data,imaging.data]);
 // Reviewed: critical laboratory notifications already acknowledged (same /critical read, any status but OPEN).
 const done=useMemo(()=>(critical.data??[]).filter(r=>r.status!=="OPEN"&&r.status!==""),[critical.data]);
 // Blood bank (M15) grouping and crossmatch results through the blood-bank proxy; refused when the viewer lacks m15:read, and then nothing is shown.
 type Blood={id:string;kind:string;patientId:string;value:string;at:string};
 const blood=useJsonRead<Blood[]>("/api/blood-bank/proxy/lab-results?limit=200",b=>Array.isArray(b)?(b as Record<string,unknown>[]).filter(x=>x&&x.status==="VERIFIED"&&typeof x.patientRef==="string")
  .map(x=>({id:String(x.resultId),kind:String(x.kind),patientId:String(x.patientRef).toLowerCase(),value:String((x.kind==="GROUPING"?x.groupCode:x.resultCode)??"—"),at:String(x.recordedAt??"")})):null);
 const [review,setReview]=useState<{p:string;w:string}|null>(null),[tab,setTab]=useState<Tab>("review"),[kind,setKind]=useState<Kind>("all"),[query,setQuery]=useState("");
 // "Waiting": laboratory results this doctor expects (owner or offered), from the lab's expected-results list (lab:order).
 // Imaging requests (M12 worklists/requests): the request, its procedure and lifecycle state; read only when the tab is open.
 type ImgReq={id:string;patientId:string;study:string;at:string;state:string};
 const imgReq=useJsonRead<ImgReq[]>(tab==="imgRequests"?"/api/imaging/proxy/worklists/requests":null,b=>{const l=Array.isArray(b)?b:b&&typeof b==="object"&&Array.isArray((b as {items?:unknown}).items)?(b as {items:unknown[]}).items:null;
  return l?(l as Record<string,unknown>[]).map(x=>camelKeys(x) as Record<string,unknown>).filter(x=>x&&WUUID.test(String(x.requestId))&&WUUID.test(String(x.patientId))).map(x=>({id:String(x.requestId),patientId:String(x.patientId).toLowerCase(),study:String(x.procedureDisplay??x.procedureCode??"—"),at:String(x.createdAt??""),state:imagingState(x)})):null;});
 const waiting=useJsonRead<Waiting[]>(tab==="waiting"?"/api/lab/proxy/expected-results":null,parseWaiting);
 const who=usePatientIdentities([...(imgReq.data??[]).map(x=>x.patientId),...all.map(r=>r.patientId),...(blood.data??[]).map(b=>b.patientId),...done.map(r=>r.patientId),...(waiting.data??[]).map(w=>w.patientId)]);
 const reading=reads.every(([,p])=>p==="reading");
 const failedSrc=[...new Set(reads.filter(([,p])=>p==="failed"||p==="login").map(([w])=>w))],deniedSrc=[...new Set(reads.filter(([,p])=>p==="denied"||p==="off").map(([w])=>w))];
 const inTab=tab==="critical"?all.filter(r=>r.critical):all;
 const counts:Record<Kind,number>={all:inTab.length,lab:0,blood:0,xray:0,us:0,heart:0};
 for(const r of inTab)counts[resultKind(r)]++;
 const what=(r:Result)=>r.source==="imaging"?(r.procedure??t.imagingResult):t.labResult;
 const kindWord=(r:Result)=>{const k=resultKind(r);return k==="lab"?t.deptLab:k==="heart"?t.deptHeart:t.deptImaging;};
 const name=(id:string)=>patientLabel(who[id]?{...who[id],age:null}:undefined,lang);
 const shownAll=inTab.filter(r=>kind==="all"||resultKind(r)===kind);
 const q=query.trim().toLocaleLowerCase();
 const shown=shownAll.filter(r=>!q||[name(r.patientId),what(r),kindWord(r)].some(x=>x.toLocaleLowerCase().includes(q)));
 // A critical imaging finding is acknowledged by the doctor on M12-S01; M12-S07 is the radiologist's verification queue.
 const screenOf=(r:Result)=>r.source==="imaging"?"M12-S01":r.critical?"M11-S08":"M11-S09";
 const anyReady=reads.some(([,p])=>p==="ready");
 return <Dw2Page data-drawn-results="">
  <DrawnHead icon={Inbox} title={t.title} line={t.line} id="results-title"/>
  <DrawnTabs idPrefix="res" label={t.tabs} active={tab} onChange={v=>{setTab(v);setKind("all");}} tabs={[
   {key:"review",label:t.review,icon:ListChecks,count:anyReady?all.length:undefined},
   {key:"critical",label:t.critical,icon:AlertTriangle,tone:"red",count:anyReady?all.filter(r=>r.critical).length:undefined},
   {key:"waiting",label:t.waiting,icon:Clock},
   {key:"reviewed",label:t.reviewed,icon:FileText},
   {key:"labReports",label:t.labReports,icon:FlaskConical,count:lab.phase==="ready"?(lab.data??[]).length:undefined},
   {key:"imgRequests",label:t.imgRequests,icon:ScanLine,count:imgReq.phase==="ready"?(imgReq.data??[]).length:undefined},
   {key:"imgReports",label:t.imgReports,icon:ScanLine,count:imaging.phase==="ready"?(imaging.data??[]).length:undefined},
  ]}/>
  <div id={"res-panel-"+tab} role="tabpanel" aria-labelledby={"res-tab-"+tab} className={drawnMore.page}>
   {(tab==="review"||tab==="critical")&&<>
    <ul className={drawnMore.chips} aria-label={t.kinds}>{(["all","lab","blood","xray","us","heart"] as Kind[]).map(k=><li key={k}>
     <button type="button" className={drawnMore.chip} aria-pressed={kind===k} onClick={()=>setKind(k)}>{t[k]} ({counts[k]})</button></li>)}</ul>
    <DrawnCard icon={tab==="critical"?AlertTriangle:ListChecks} title={(tab==="critical"?t.criticalList:t.list)+(anyReady?" ("+inTab.length+")":"")} titleId="res-list-h">
     <div aria-live="polite">
      {reading&&<StateMessage kind="loading" message={t.reading}/>}
      {failedSrc.length>0&&<StateMessage kind="unavailable" message={fill(t.failed,{which:failedSrc.join(", ")})}/>}
      {deniedSrc.length>0&&<NotConnected>{fill(t.denied,{which:deniedSrc.join(", ")})}</NotConnected>}
     </div>
     {anyReady&&(kind==="blood"?null:!shownAll.length?<p className={drawnMore.none}>{t.none}</p>:<>
      <DrawnTools query={query} onQuery={setQuery} searchLabel={t.search} showing={fill(t.showing,{a:shown.length?1:0,b:shown.length,n:shownAll.length})}/>
      <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
       <caption className="visually-hidden">{t.list}</caption>
       <thead><tr><th scope="col"><ThIcon icon={Dot}/>{t.num}</th><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={IdCard}/>{t.mrn}</th>
        <th scope="col"><ThIcon icon={FlaskConical}/>{t.result}</th><th scope="col"><ThIcon icon={Clock}/>{t.time}</th><th scope="col"><ThIcon icon={Dot}/>{t.flag}</th>
        <th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
       <tbody>{shown.map((r,i)=>{const w=who[r.patientId];return <tr key={(r.source??"")+r.id}>
        <td data-label={t.num}>{i+1}</td>
        <td data-primary="" data-label={t.patient}><span className={drawnMore.who}><span>{name(r.patientId)}</span>{w&&!w.loading&&<small>{rowFacts({administrativeSex:w.sex??null,ageYears:w.age},lang)}</small>}</span></td>
        <td data-label={t.mrn}>—</td>
        <td data-label={t.result}><span className={drawnMore.who}><span>{what(r)}</span><small>{kindWord(r)}</small></span></td>
        <td data-time="" data-label={t.time}>{r.at?showTime(r.at):"—"}</td>
        <td data-label={t.flag}><span className={drawn.pill} data-tone={r.critical?"urgent":"info"}>{r.critical?t.flagCritical:t.flagNew}</span></td>
        <td data-action=""><PatientTaskLink screen={screenOf(r)} patient={r.patientId} order={r.source==="lab"&&!r.critical?r.id:undefined}
         className={"button-primary "+drawn.rowAction} aria-label={t.open+": "+what(r)+", "+name(r.patientId)}><ScanLine aria-hidden="true"/>{t.open}</PatientTaskLink> <button type="button" className={drawn.rowAction} onClick={()=>setReview({p:r.patientId,w:what(r)})}><ClipboardCheck aria-hidden="true"/>{lang==="fr"?"Revoir":"Review"}</button></td>
       </tr>;})}</tbody>
      </table></div>
      {review&&<ResultReviewDrawer lang={lang} patientId={review.p} what={review.w} onClose={()=>setReview(null)}/>}
      <NotConnected>{t.mrnNotYet}</NotConnected>
     </>)}
     {blood.phase==="ready"?<section aria-label={t.bloodTitle}><h3>{t.bloodTitle}</h3>{(blood.data??[]).length===0?<p>{t.bloodNone}</p>:
      <ul>{(blood.data??[]).slice(0,20).map(b=><li key={b.id}>{b.at?showTime(b.at)+" · ":""}{name(b.patientId)} · {b.kind==="GROUPING"?t.grouping:t.crossmatch}: {b.value}</li>)}</ul>}</section>
     :blood.phase==="reading"||blood.phase==="denied"||blood.phase==="off"?null:<NotConnected>{t.bloodNotYet}</NotConnected>}
    </DrawnCard>
   </>}
   {tab==="waiting"&&<DrawnCard icon={Clock} title={t.waiting} titleId="res-wait-h">
    {waiting.phase!=="ready"?<StateMessage kind={waiting.phase==="reading"?"loading":"error"} message={waiting.phase==="reading"?t.reading:waiting.phase==="denied"?fill(t.denied,{which:t.srcLab}):t.waitingNotYet}/>
     :waiting.data!.length===0?<p className={drawnMore.none}>{t.waitingNone}</p>:<div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
      <caption className="visually-hidden">{t.waiting}</caption>
      <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={FlaskConical}/>{t.test}</th><th scope="col"><ThIcon icon={Clock}/>{t.due}</th><th scope="col"><ThIcon icon={AlertTriangle}/>{t.flag}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
      <tbody>{waiting.data!.map(w=><tr key={w.itemId}><td data-primary="" data-label={t.patient}>{name(w.patientId)}</td><td data-label={t.test}>{plainCode(w.testCode,lang)}</td>
       <td data-time="" data-label={t.due}>{w.dueAt?showTime(w.dueAt):"—"}</td>
       <td data-label={t.flag}><span className={drawn.pill} data-tone={w.timing==="OVERDUE"?"urgent":"info"}>{w.timing==="OVERDUE"?t.overdue:t.expected}</span></td>
       <td data-action=""><PatientTaskLink screen="M11-S09" patient={w.patientId} order={w.orderId} className={"button-primary "+drawn.rowAction}><ScanLine aria-hidden="true"/>{t.open}</PatientTaskLink></td></tr>)}</tbody>
     </table></div>}
   </DrawnCard>}
   {tab==="reviewed"&&<DrawnCard icon={FileText} title={t.reviewed} titleId="res-done-h">{done.length===0?<p>{t.reviewedNone}</p>:
    <ul>{done.map(r=><li key={r.id}>{r.at?showTime(r.at)+" · ":""}{name(r.patientId)} · {r.interpretation??t.reviewed}</li>)}</ul>}<NotConnected>{t.reviewedNotYet}</NotConnected></DrawnCard>}
   {tab==="imgRequests"&&<DrawnCard icon={ScanLine} title={t.imgRequests+(imgReq.phase==="ready"?" ("+(imgReq.data??[]).length+")":"")} titleId="res-imgreq-h">
    <p className={drawnMore.none}>{t.imgRequestsLine}</p>
    {imgReq.phase!=="ready"?<StateMessage kind={imgReq.phase==="reading"?"loading":"error"} message={imgReq.phase==="reading"?t.reading:imgReq.phase==="denied"||imgReq.phase==="off"?fill(t.denied,{which:t.srcImaging}):fill(t.failed,{which:t.srcImaging})}/>
     :!(imgReq.data??[]).length?<p className={drawnMore.none}>{t.noImgRequests}</p>:<div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
      <caption className="visually-hidden">{t.imgRequests}</caption>
      <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={ScanLine}/>{t.study}</th><th scope="col"><ThIcon icon={Clock}/>{t.requested}</th><th scope="col"><ThIcon icon={Dot}/>{t.state}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
      <tbody>{(imgReq.data??[]).filter(x=>!q||[name(x.patientId),x.study].some(v=>v.toLocaleLowerCase().includes(q))).map(x=><tr key={x.id}><td data-primary="" data-label={t.patient}>{name(x.patientId)}</td><td data-label={t.study}>{x.study}</td>
       <td data-time="" data-label={t.requested}>{x.at?showTime(x.at):"—"}</td><td data-label={t.state}><span className={drawn.pill} data-tone={x.state==="DECLINED"?"urgent":x.state==="RETURNED"?"warning":"info"}>{plainCode(x.state,lang)}</span></td>
       <td data-action=""><PatientTaskLink screen="M12-S02" patient={x.patientId} className={"button-primary "+drawn.rowAction} aria-label={t.openRequest+": "+x.study+", "+name(x.patientId)}><ScanLine aria-hidden="true"/>{t.openRequest}</PatientTaskLink></td></tr>)}</tbody>
     </table></div>}
   </DrawnCard>}
   {(tab==="labReports"||tab==="imgReports")&&(()=>{const img=tab==="imgReports",rd=img?imaging:lab,rows=(rd.data??[]).filter(r=>!q||[name(r.patientId),what(r)].some(x=>x.toLocaleLowerCase().includes(q)));
    return <DrawnCard icon={img?ScanLine:FlaskConical} title={(img?t.imgReports:t.labReports)+(rd.phase==="ready"?" ("+(rd.data??[]).length+")":"")} titleId="res-reports-h">
     <p className={drawnMore.none}>{img?t.imgReportsLine:t.labReportsLine}</p>
     {rd.phase!=="ready"?<StateMessage kind={rd.phase==="reading"?"loading":"error"} message={rd.phase==="reading"?t.reading:rd.phase==="denied"||rd.phase==="off"?fill(t.denied,{which:img?t.srcImaging:t.srcLab}):fill(t.failed,{which:img?t.srcImaging:t.srcLab})}/>
      :!(rd.data??[]).length?<p className={drawnMore.none}>{img?t.noImgReports:t.noLabReports}</p>:<>
      <DrawnTools query={query} onQuery={setQuery} searchLabel={t.search} showing={fill(t.showing,{a:rows.length?1:0,b:rows.length,n:(rd.data??[]).length})}/>
      <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
       <caption className="visually-hidden">{img?t.imgReports:t.labReports}</caption>
       <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={img?ScanLine:FlaskConical}/>{img?t.study:t.test}</th>
        <th scope="col"><ThIcon icon={Clock}/>{img?t.reported:t.released}</th><th scope="col"><ThIcon icon={Dot}/>{t.state}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
       <tbody>{rows.map(r=><tr key={r.id}><td data-primary="" data-label={t.patient}>{name(r.patientId)}</td><td data-label={img?t.study:t.test}>{what(r)}</td>
        <td data-time="" data-label={img?t.reported:t.released}>{r.at?showTime(r.at):"—"}</td>
        <td data-label={t.state}><span className={drawn.pill} data-tone={r.critical?"urgent":"good"}>{r.critical?t.flagCritical:t.verified}</span></td>
        <td data-action=""><PatientTaskLink screen={screenOf(r)} patient={r.patientId} order={!img&&!r.critical?r.id:undefined} className={"button-primary "+drawn.rowAction} aria-label={t.openReport+": "+what(r)+", "+name(r.patientId)}><ScanLine aria-hidden="true"/>{t.openReport}</PatientTaskLink></td></tr>)}</tbody>
      </table></div></>}
    </DrawnCard>;})()}
  </div>
  {anyReady&&<DrawnCharts label={t.charts}>
   <DrawnChart icon={BarChart3} title={t.byKind} data-chart="kind"><CountRing label={t.byKind+" ("+all.length+" "+t.toReview+")"} rows={[
    {key:"lab",label:t.lab,value:all.filter(r=>resultKind(r)==="lab").length,tone:"navy"},{key:"us",label:t.us,value:all.filter(r=>resultKind(r)==="us").length,tone:"blue"},
    {key:"xray",label:t.xray,value:all.filter(r=>resultKind(r)==="xray").length,tone:"green"},
    {key:"heart",label:t.heart,value:all.filter(r=>resultKind(r)==="heart").length,tone:"amber"}]}/>{blood.phase!=="ready"&&<NotConnected>{t.bloodNotYet}</NotConnected>}</DrawnChart>
   <DrawnChart icon={PieChart} title={t.critVsOther} data-chart="critical"><CountRows label={t.critVsOther} rows={[{key:"critical",label:t.critical,value:all.filter(r=>r.critical).length,tone:"red"},{key:"other",label:t.other,value:all.filter(r=>!r.critical).length,tone:"blue"}]}/></DrawnChart>
  </DrawnCharts>}
  <OtherScreens label={lang==="fr"?"Autres écrans":"Other screens"} ids={["M11-S09","M12-S07"]} lang={lang}/>
 </Dw2Page>;
}
export default ResultsInbox;
