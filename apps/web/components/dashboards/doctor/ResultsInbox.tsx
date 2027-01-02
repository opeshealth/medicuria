"use client";
/**
 * Results inbox as drawn (2-doctor.html, menu "Results inbox", 13 Dec 2026): head card, To review / Critical / Waiting / Reviewed, the kind
 * buttons (All, Laboratory, Blood, X-ray & CT, Ultrasound, Heart), the numbered list (#, Patient, MRN, Result with its department under it,
 * Time, Flag, Open) and the two charts (a ring of what is to review by kind, and critical against others). Critical results come first.
 *
 * Reads: open critical laboratory values (/api/lab/proxy/critical/open), laboratory orders with a verified or outside result, finished or not (/api/lab/proxy/orders/status/WITH_RESULTS), verified
 * imaging reports (/api/imaging/proxy/worklists/results), blood bank results of the patients this doctor asked blood for, the laboratory's expected
 * results and this doctor's own imaging requests (Waiting), and the results this doctor reviewed (clinical-core V1172). Each read is gated by its
 * service; a refused or failed read is said in words, never shown as no results.
 * Open and View open the result drawer (drawn/ResultReviewDrawer), which acknowledges and then opens the next one. Where the three extra lists open
 * (Laboratory reports, Imaging requests, Imaging reports) is a hospital setting (doctorDesk.resultLists).
 */
import {useEffect,useMemo,useRef,useState} from "react";
import {useSearchParams} from "next/navigation";
import {AlertTriangle,BarChart3,Bell,Building2,Clock,Dot,Droplet,Eye,FileText,FlaskConical,HeartPulse,IdCard,Inbox,List,ListChecks,MousePointerClick,PieChart,Radiation,ScanLine,User,Waves} from "lucide-react";
import {ResultReviewDrawer} from "./drawn/DoctorOrderForms";
import {useToast,type Icon} from "./drawn/Kit";
import {REVIEWS_URL,askDepartment,deskUnreadWords,parseReviews,text,useDesk,type ResultItem,type Review,type Reviews} from "./desk";
import {PageMore} from "./PageMore";
import {recordNumber} from "../../../lib/registry/patient-search";
import {bff} from "../../../lib/clinical-bff";
import {readTwice} from "../../../lib/read-again.mjs";
import {intentIds} from "../../../lib/uuid";
import {refusedMessage} from "../../../lib/clinical/server-message";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {SOURCES,camelKeys,fullLists,imagingState,labUnreleased,labVersion,markCritical,openImagingAlerts,reportNote,resultsToReview,type Result} from "../../../lib/dashboards/doctor.mjs";
import {rowFacts} from "../../../lib/consultation/queue-row-words.mjs";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {patientLabel,usePatientIdentities} from "../../shared-pickers/pickers";
import {PatientTaskLink} from "../../encounters/PatientTaskLink";
import {StateMessage} from "../kit";
import {plainCode} from "../../../lib/dashboards/plain-code";
import {DrawnCard,DrawnHead,DrawnTabs,DrawnTools,ThIcon,drawn} from "./DrawnPage";
import {Dw2Page} from "./Dw2Page";
import {PrintRowsButton,searchedFor} from "../../drawn-support/PrintRowsButton";
import {CountRing,CountRows,DrawnChart,DrawnCharts,NotConnected,drawnMore,shownPhase,useJsonRead,type ReadPhase} from "./DrawnMore";
import {resultId,takeResult} from "../../../lib/dashboards/open-result";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";

type Lang="en"|"fr";
type Tab="review"|"critical"|"waiting"|"reviewed"|"labReports"|"imgRequests"|"imgReports";
type Kind="all"|"lab"|"blood"|"xray"|"us"|"heart";
const TEXT={
 en:{title:"Results inbox",line:"Laboratory, blood, imaging, ultrasound and heart results. Critical ones come first.",tabs:"Result lists",kinds:"Kind of result",
  review:"To review",critical:"Critical",waiting:"Waiting",reviewed:"Reviewed",all:"All",lab:"Laboratory",blood:"Blood",xray:"X-ray & CT",us:"Ultrasound",heart:"Heart",
  deptLab:"Laboratory",deptImaging:"Radiology",deptHeart:"Cardiology",toReview:"to review",
  list:"Results to review",criticalList:"Critical results",num:"#",patient:"Patient",mrn:"MRN",result:"Result",time:"Time",flag:"Flag",action:"Action",open:"Open",
  flagCritical:"Critical",flagNew:"New",notReleased:"Not released yet",labResult:"Laboratory result",imagingResult:"Imaging report",search:"Search this list",showing:"Showing {a}–{b} of {n}",
  none:"No result is waiting for your review.",reading:"Reading results…",notListed:"The result of this message is not in your lists. It may have been withdrawn, the patient may no longer be in your care, or the list may be full. Look in the patient’s record.",listFull:"These lists are full: {which}. More may be waiting than is shown here. Look in the patient’s record.",fullOf:{labResults:"laboratory results",labCritical:"critical laboratory values",imagingResults:"imaging reports",imagingCritical:"critical imaging findings",imagingRequests:"imaging requests",medication:"prescriptions",blood:"blood requests"},
  failed:"Some results could not be read. This does not mean there are none: {which}.",denied:"Your role cannot read: {which}.",
  srcLab:"laboratory",srcImaging:"imaging",
  waitingNotYet:"The results you are waiting for could not be read. This does not mean there are none.",waitingNone:"No laboratory result is awaited.",test:"Test",due:"Due",overdue:"Overdue",waitTitle:"Requested, not back yet",entered:"Entered, waiting for validation",request:"Request",sent:"Sent",department:"Department",remind:"Remind",reminded:"Reminder sent to the department.",remindFailed:"The reminder was not sent: ",remindTitle:"Result still awaited",chaseFailed:"The reminder was sent, but it could not be noted on the laboratory’s list.",waitPart:"Only the first {n} awaited laboratory results are shown.",
  reviewedPart:"Your reviewed results could not be read. Only critical laboratory results you acknowledged are listed.",reviewedNone:"You have not reviewed a result yet.",reviewedCut:"Only your 500 newest reviewed results are shown.",flagReviewed:"Reviewed",view:"View",doneOne:"{n} reviewed",bloodOthers:"{n} blood bank result(s) belong to patients you did not ask blood for; they are on the blood bank screens.",
  deptBlood:"Blood bank",bloodNotYet:"The blood bank’s results could not be read. This does not mean there are none.",grouping:"Blood group",crossmatch:"Crossmatch",
  labReports:"Laboratory reports",imgRequests:"Imaging requests",imgRequestsLine:"What was asked of radiology: the imaging requests the service lets you read, newest first",requested:"Requested",noImgRequests:"No imaging request.",openRequest:"Open request",imgReports:"Imaging reports",labReportsLine:"Verified reports and amendments",imgReportsLine:"Radiology reports and amendments",study:"Study",released:"Released",reported:"Reported",state:"State",verified:"Verified",openReport:"Open report",noLabReports:"No verified laboratory report.",noImgReports:"No verified imaging report.",charts:"Result charts",byKind:"To review, by kind",critVsOther:"Critical against others",other:"Other",imaging:"Imaging"},
 fr:{title:"Résultats",line:"Résultats de labo, sang, imagerie et cœur. Les critiques d’abord.",tabs:"Listes de résultats",kinds:"Type de résultat",
  review:"À examiner",critical:"Critiques",waiting:"En attente",reviewed:"Examinés",all:"Tous",lab:"Laboratoire",blood:"Sang",xray:"Radio et scanner",us:"Échographie",heart:"Cœur",
  deptLab:"Laboratoire",deptImaging:"Radiologie",deptHeart:"Cardiologie",toReview:"à examiner",
  list:"Résultats à lire",criticalList:"Résultats critiques",num:"N°",patient:"Patient",mrn:"N° de dossier",result:"Résultat",time:"Heure",flag:"Alerte",action:"Action",open:"Ouvrir",
  flagCritical:"Critique",flagNew:"Nouveau",notReleased:"Pas encore libéré",labResult:"Résultat de laboratoire",imagingResult:"Compte rendu d’imagerie",search:"Chercher dans la liste",showing:"Affichage de {a} à {b} sur {n}",
  none:"Aucun résultat n’attend votre examen.",reading:"Lecture des résultats…",notListed:"Le résultat de ce message n’est pas dans vos listes. Il a peut-être été retiré, vous ne suivez peut-être plus ce patient, ou la liste est pleine. Regardez dans le dossier du patient.",listFull:"Ces listes sont pleines : {which}. Il peut y en avoir plus que ce qui est affiché ici. Regardez dans le dossier du patient.",fullOf:{labResults:"résultats de laboratoire",labCritical:"valeurs critiques de laboratoire",imagingResults:"comptes rendus d’imagerie",imagingCritical:"résultats d’imagerie critiques",imagingRequests:"demandes d’imagerie",medication:"ordonnances",blood:"demandes de sang"},
  failed:"Certains résultats n’ont pas pu être lus. Cela ne signifie pas qu’il n’y en a aucun : {which}.",denied:"Votre rôle ne peut pas lire : {which}.",
  srcLab:"laboratoire",srcImaging:"imagerie",
  waitingNotYet:"Les résultats attendus n’ont pas pu être lus. Cela ne veut pas dire qu’il n’y en a aucun.",waitingNone:"Aucun résultat de laboratoire attendu.",test:"Examen",due:"Prévu",overdue:"En retard",waitTitle:"Demandés, pas encore rendus",entered:"Saisi, en attente de validation",request:"Demande",sent:"Envoyée",department:"Service",remind:"Relancer",reminded:"Rappel envoyé au service.",remindFailed:"Le rappel n’a pas été envoyé : ",remindTitle:"Résultat toujours attendu",chaseFailed:"Le rappel est envoyé, mais il n’a pas pu être noté sur la liste du laboratoire.",waitPart:"Seuls les {n} premiers résultats de laboratoire attendus sont affichés.",
  reviewedPart:"Vos résultats examinés n’ont pas pu être lus. Seuls les résultats critiques de laboratoire dont vous avez accusé réception figurent ici.",reviewedNone:"Vous n’avez encore examiné aucun résultat.",reviewedCut:"Seuls vos 500 derniers résultats examinés sont affichés.",flagReviewed:"Examiné",view:"Voir",doneOne:"{n} : examiné",bloodOthers:"{n} résultat(s) de la banque de sang concernent des patients pour qui vous n’avez pas demandé de sang ; ils sont sur les écrans de la banque de sang.",
  deptBlood:"Banque de sang",bloodNotYet:"Les résultats de la banque de sang n’ont pas pu être lus. Cela ne veut pas dire qu’il n’y en a aucun.",grouping:"Groupe sanguin",crossmatch:"Épreuve de compatibilité",
  labReports:"Comptes rendus de laboratoire",imgRequests:"Demandes d’imagerie",imgRequestsLine:"Ce qui a été demandé à la radiologie : les demandes que le service vous laisse lire, les plus récentes d’abord",requested:"Demandé",noImgRequests:"Aucune demande d’imagerie.",openRequest:"Ouvrir la demande",imgReports:"Comptes rendus d’imagerie",labReportsLine:"Comptes rendus validés et modifications",imgReportsLine:"Comptes rendus de radiologie et modifications",study:"Examen",released:"Publié",reported:"Rédigé",state:"État",verified:"Validé",openReport:"Ouvrir le compte rendu",noLabReports:"Aucun compte rendu de laboratoire validé.",noImgReports:"Aucun compte rendu d’imagerie validé.",charts:"Graphiques des résultats",byKind:"À examiner, par nature",critVsOther:"Critiques contre autres",other:"Autres",imaging:"Imagerie"},
} as const;
const source=(id:string)=>{const s=SOURCES.find(x=>x.id===id);if(!s)throw new Error("Unknown doctor read "+id);return s;};
const LAB_CRITICAL=source("labCritical"),LAB_RESULTS=source("labResults"),IMAGING=source("imagingResults"),IMAGING_CRITICAL=source("imagingCritical");
type Raw=Record<string,unknown>;
/** A row of the shared parsers with what the drawer and the reviews need besides. */
type Row=Result&{item:Pick<ResultItem,"source"|"ownId"|"sourceId"|"versionRef"|"value"|"mayAcknowledge"|"state"|"unreleased"|"notVerified"|"finding">;names:string|null;/** false: the service did not say which report version is the latest. */versionKnown:boolean};
type Added=Pick<Row,"item"|"names"|"versionKnown">;
const list=(b:unknown,k:string):Raw[]=>{const l=(b as Raw|null)?.[k];return Array.isArray(l)?l as Raw[]:[];};
const low=(v:unknown)=>text(v)?.toLowerCase()??null;
const words=(...xs:unknown[])=>(xs.find(x=>Array.isArray(x)&&x.length>0) as unknown[]|undefined)?.join(", ")??null;
/** The shared parsers check the rows; the same answer is read once more for the ids, versions and names this page adds. */
function withRaw(parse:(b:unknown)=>unknown[]|null,key:string,id:(r:Raw)=>unknown,add:(r:Raw,o:Result)=>Added){
 return (body:unknown):Row[]|null=>{
  const rows=parse(body) as Result[]|null;if(!rows)return null;
  const raw=new Map(list(body,key).filter(Boolean).map(x=>{const r=camelKeys(x) as Raw;return [id(r),r] as const;}));
  return rows.map(o=>({...o,...add(raw.get(o.id)??{},o)}));
 };
}
const parseLabCritical=withRaw(LAB_CRITICAL.parse,"notifications",r=>r.notificationId,(r,o)=>({names:text(r.testName)??text(r.testCode),versionKnown:true,
 item:{source:"LAB_CRITICAL",ownId:o.id.toLowerCase(),sourceId:low(r.orderId)??"",versionRef:o.id.toLowerCase(),mayAcknowledge:r.canAcknowledge!==false,
  value:r.value==null?null:[text(r.analyteName)??plainCode(r.analyteCode),String(r.value),text(r.unit)].filter(Boolean).join(" "),state:text(r.resultState)}}));
const parseLabResults=withRaw(LAB_RESULTS.parse,"orders",r=>r.orderId,(r,o)=>({names:words(r.testNames,r.testCodes),versionKnown:"latestReportId" in r,
 item:{source:"LAB",ownId:o.id.toLowerCase(),sourceId:o.id.toLowerCase(),versionRef:labVersion(r),value:null,mayAcknowledge:true,unreleased:labUnreleased(r)}}));
const parseImaging=withRaw(IMAGING.parse,"items",r=>r.versionId??r.requestId,(r,o)=>({names:null,versionKnown:true,
 item:{source:"IMAGING",ownId:o.id.toLowerCase(),sourceId:low(r.requestId)??o.id.toLowerCase(),versionRef:low(r.versionId),value:null,mayAcknowledge:true}}));
/** An open critical finding: its own row under the alert's number, so the verified report still comes to the list after the alert was acknowledged. */
const parseImagingCritical=withRaw(IMAGING_CRITICAL.parse,"items",r=>r.alertId,(r,o)=>({names:null,versionKnown:true,
 item:{source:"IMAGING",ownId:o.id.toLowerCase(),sourceId:o.sourceId??"",versionRef:o.versionRef??null,value:null,mayAcknowledge:r.canAcknowledge!==false,notVerified:o.notVerified===true,finding:o.finding}}));
/** Critical laboratory values already acknowledged, and by whom: what Reviewed shows for the days before the reviews were kept. */
type Acked={id:string;orderId:string;patientId:string;name:string|null;at:string;by:string|null;/** The value was corrected or withdrawn after the alert. */replaced:boolean};
const parseAcked=(b:unknown):Acked[]|null=>Array.isArray((b as Raw|null)?.notifications)?list(b,"notifications").filter(r=>r&&text(r.acknowledgedAt)&&text(r.notificationId)&&text(r.patientId)&&text(r.orderId))
 .map(r=>({id:low(r.notificationId)!,orderId:low(r.orderId)!,patientId:low(r.patientId)!,name:text(r.testName)??text(r.testCode),at:String(r.acknowledgedAt),by:low(r.acknowledgedBy),replaced:r.resultState==="REPLACED"})):null;
/** The laboratory orders the service lets this doctor read: the names and the time of the orders behind critical and awaited results. */
type OrderFact={/** test code to the hospital's own name of that test */test:Record<string,string>;at:string|null};
/** testNames comes in the order of testCodes; when it does not match, the codes stay. */
const testNames=(r:Raw):Record<string,string>=>{const c=Array.isArray(r.testCodes)?r.testCodes:[],n=Array.isArray(r.testNames)?r.testNames:[];return c.length===n.length?Object.fromEntries(c.map((x,i)=>[String(x),String(n[i])])):{};};
const parseOrderFacts=(b:unknown):Record<string,OrderFact>|null=>Array.isArray((b as Raw|null)?.orders)?Object.fromEntries(list(b,"orders").filter(r=>r&&text(r.orderId)).map(r=>[low(r.orderId)!,{test:testNames(r),at:text(r.requestedAt)}])):null;
/** The patients this doctor asked blood for. */
type Asked={patientId:string;by:string|null};
const parseAsked=(b:unknown):Asked[]|null=>Array.isArray(b)?(b as Raw[]).filter(r=>r&&text(r.patientRef)).map(r=>({patientId:low(r.patientRef)!,by:low(r.requestedBy)})):null;
/** Verified grouping and crossmatch results of the blood bank. */
type Blood={id:string;kind:string;patientId:string;value:string;at:string};
const parseBlood=(b:unknown):Blood[]|null=>Array.isArray(b)?(b as Raw[]).filter(x=>x&&x.status==="VERIFIED"&&typeof x.patientRef==="string")
 .map(x=>({id:String(x.resultId).toLowerCase(),kind:String(x.kind),patientId:String(x.patientRef).toLowerCase(),value:String((x.kind==="GROUPING"?x.groupCode:x.resultCode)??"—"),at:String(x.recordedAt??"")})):null;
/** The kind button a result belongs to: laboratory, or the imaging modality (DICOM codes). */
export function resultKind(r:Result):Exclude<Kind,"all"|"blood">{
 if(r.source!=="imaging")return "lab";
 const m=String(r.modality??"").toUpperCase();
 return m==="US"?"us":m==="ECG"||m==="EKG"||m==="ECHO"||m==="HD"?"heart":"xray";
}
const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k)=>String(v[k]??""));

type Waiting={itemId:string;orderId:string;patientId:string;testCode:string;dueAt:string|null;timing:string;revision:number|null;/** A value is entered and waits for the second person; the value itself is never sent. */entered:boolean};
const WUUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function parseWaiting(body:unknown):Waiting[]|null{
 const items=body&&typeof body==="object"?(body as {items?:unknown}).items:null;
 if(!Array.isArray(items))return null;
 return (items.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]).filter(x=>WUUID.test(String(x.itemId))&&WUUID.test(String(x.patientId))&&WUUID.test(String(x.orderId)))
  .map(x=>({itemId:String(x.itemId),orderId:String(x.orderId).toLowerCase(),patientId:String(x.patientId).toLowerCase(),testCode:String(x.testCode??""),dueAt:typeof x.dueAt==="string"?x.dueAt:null,timing:String(x.timing??""),revision:Number.isInteger(x.revision)?x.revision as number:null,entered:x.enteredWaiting===true}));
}
/** Imaging requests (M12 worklists/requests): the request, its procedure and lifecycle state. */
type ImgReq={id:string;patientId:string;study:string;at:string;state:string;by:string|null;cancelled:boolean};
const parseImgReq=(b:unknown):ImgReq[]|null=>{
 const l=Array.isArray(b)?b as Raw[]:Array.isArray((b as Raw|null)?.items)?list(b,"items"):null;
 return l?l.filter(Boolean).map(x=>camelKeys(x) as Raw).filter(x=>WUUID.test(String(x.requestId))&&WUUID.test(String(x.patientId))).map(x=>({id:String(x.requestId),patientId:String(x.patientId).toLowerCase(),study:String(x.procedureDisplay??x.procedureCode??"—"),
  at:String(x.createdAt??""),state:imagingState(x),by:low(x.requesterId),cancelled:!!x.cancelledAt})):null;
};
/** Every page of the laboratory's expected results (100 a page, the next one after the last item). `more` says the reading stopped at WAIT_PAGES pages. */
const WAIT_PAGES=10,WAIT_URL="/api/lab/proxy/expected-results";
type Expected={phase:ReadPhase;rows:Waiting[];more:boolean};
function useWaiting(again:number):Expected{
 const [state,setState]=useState<Expected>({phase:"reading",rows:[],more:false});
 useEffect(()=>{
  let live=true;
  const stop=(phase:ReadPhase)=>{if(live)setState({phase,rows:[],more:false});};
  void (async()=>{
   const rows:Waiting[]=[];
   try{
    for(let page=0,after="";page<WAIT_PAGES;page++){
     const r=await readTwice(()=>fetch(WAIT_URL+after,{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(10000)}).catch(()=>new Response(null,{status:504})),{stopped:()=>!live});
     if(!r.ok){stop(r.status===401?"login":r.status===403||r.status===404?"denied":r.status===503?"off":"failed");return;}
     const body=await r.json() as unknown,part=parseWaiting(body);
     if(!part){stop("failed");return;}
     rows.push(...part);
     const sent=list(body,"items"),last=text(sent[sent.length-1]?.itemId);
     if(sent.length<100||!last){if(live)setState({phase:"ready",rows,more:false});return;}
     after="/after/"+last.toLowerCase();
    }
    if(live)setState({phase:"ready",rows,more:true});
   }catch{stop("failed");}
  })();
  return()=>{live=false;};
 },[again]);
 return state;
}
/** The icon of each kind of result (TYPES). */
const KIND_ICON:Record<Kind,Icon>={all:List,lab:FlaskConical,blood:Droplet,xray:Radiation,us:Waves,heart:HeartPulse};
const reminders=intentIds();
export function ResultsInbox({lang:asked}:{lang?:Lang}){
 useFacilityProfile();
 const [shell]=useShellLanguage();
 const lang:Lang=asked??(shell==="fr"?"fr":"en"),t=TEXT[lang];
 const now=useMemo(()=>new Date(),[]);
 const [again,setAgain]=useState(0),desk=useDesk(),[toast,say,sayFailed]=useToast(),me=useCurrentStaff()?.toLowerCase()??null;
 const critical=useJsonRead<Row[]>(LAB_CRITICAL.url(now),parseLabCritical,again);
 const lab=useJsonRead<Row[]>(LAB_RESULTS.url(now),parseLabResults,again);
 const imaging=useJsonRead<Row[]>(IMAGING.url(now),parseImaging,again),imagingCritical=useJsonRead<Row[]>(IMAGING_CRITICAL.url(now),parseImagingCritical,again);
 const facts=useJsonRead<Record<string,OrderFact>>("/api/lab/proxy/orders",parseOrderFacts,again);
 // Reviewed: what this doctor reviewed, and the critical laboratory values they acknowledged before the reviews were kept.
 const reviews=useJsonRead<Reviews>(REVIEWS_URL,parseReviews,again),acked=useJsonRead<Acked[]>("/api/lab/proxy/critical",parseAcked,again);
 // A list that reads itself again keeps its rows on screen.
 const labPhase=shownPhase(lab),imagingPhase=shownPhase(imaging),reads:[string,ReadPhase][]=[[t.srcLab,shownPhase(critical)],[t.srcLab,labPhase],[t.srcImaging,imagingPhase],[t.srcImaging,shownPhase(imagingCritical)]];
 // Blood bank (M15) results of the patients this doctor asked blood for; refused when the viewer lacks m15:read, and then nothing is shown.
 const blood=useJsonRead<Blood[]>("/api/blood-bank/proxy/lab-results?limit=200",parseBlood,again),askedBlood=useJsonRead<Asked[]>("/api/blood-bank/proxy/requests?limit=200",parseAsked,again);
 const myBlood=useMemo(()=>{const mine=new Set((askedBlood.data??[]).filter(x=>!!me&&x.by===me).map(x=>x.patientId));return (blood.data??[]).filter(b=>mine.has(b.patientId));},[blood.data,askedBlood.data,me]);
 // A result leaves "To review" only when this doctor reviewed exactly that version, or its values before they were released unchanged: a corrected report comes back. `gone`: reviewed on this page just now.
 const [gone,setGone]=useState<ReadonlySet<string>>(new Set());
 const reviewed=useMemo(()=>new Set((reviews.data?.rows??[]).flatMap(v=>[v.versionRef??"",...(v.unchangedReportRef?[v.unchangedReportRef]:[])].map(version=>v.source+v.sourceId+version))),[reviews.data]);
 const keyOf=(r:Row)=>r.item.source+r.item.ownId+(r.item.versionRef??"");
 const all=useMemo(()=>{
  const left=(rows:Row[]|null)=>(rows??[]).filter(r=>!gone.has(r.item.source+r.item.ownId+(r.item.versionRef??""))&&!(r.versionKnown&&reviewed.has(r.item.source+r.item.sourceId+(r.item.versionRef??""))));
  const bloods=myBlood.map((b):Row=>({id:b.id,patientId:b.patientId,at:b.at||null,critical:false,source:"lab",names:null,versionKnown:true,item:{source:"BLOOD",ownId:b.id,sourceId:b.id,versionRef:null,value:b.value,mayAcknowledge:true}}));
  return markCritical(resultsToReview({labCritical:left(critical.data),labResults:[...left(lab.data),...left(bloods)],imagingResults:left(imaging.data),
   imagingCritical:left(openImagingAlerts(imagingCritical.data,imaging.data) as Row[])}) as Row[],acked.data);
 },[critical.data,lab.data,imaging.data,imagingCritical.data,acked.data,myBlood,gone,reviewed]);
 // Acknowledged critical values of this doctor that are not among the kept reviews, in the same shape.
 const done=useMemo<Review[]>(()=>{
  const kept=reviews.data?.rows??[],have=new Set(kept.filter(v=>v.source==="LAB_CRITICAL").map(v=>v.versionRef));
  const old=(acked.data??[]).filter(x=>!!me&&x.by===me&&!have.has(x.id)).map((x):Review=>({id:x.id,source:"LAB_CRITICAL",sourceId:x.orderId,versionRef:x.id,patientId:x.patientId,name:x.name??t.labResult,critical:true,action:null,at:x.at}));
  return [...kept,...old].sort((a,b)=>(Date.parse(b.at)||0)-(Date.parse(a.at)||0));
 },[reviews.data,acked.data,me,t.labResult]);
 const [opened,setOpened]=useState<{item:ResultItem;done:{action:string|null}|null}|null>(null),[tab,setTab]=useState<Tab>("review"),[kind,setKind]=useState<Kind>("all"),[query,setQuery]=useState("");
 // "Waiting", read when the page opens: the laboratory results this doctor expects (owner or offered), and their own imaging requests without a report.
 const imgReq=useJsonRead<ImgReq[]>("/api/imaging/proxy/worklists/requests",parseImgReq,again),expected=useWaiting(again);
 type Wait={key:string;patientId:string;request:string;sent:string|null;dept:string;late:boolean;lab:Waiting|null};
 const waits:Wait[]=[...expected.rows.map((w):Wait=>({key:w.itemId,patientId:w.patientId,request:facts.data?.[w.orderId]?.test[w.testCode]??plainCode(w.testCode,lang),sent:facts.data?.[w.orderId]?.at??null,dept:t.deptLab,late:w.timing==="OVERDUE",lab:w})),
  ...(imgReq.data??[]).filter(x=>!!me&&x.by===me&&!x.cancelled&&["REQUESTED","SCHEDULED","ACQUIRED","REPORTED"].includes(x.state)).map((x):Wait=>({key:x.id,patientId:x.patientId,request:x.study,sent:x.at||null,dept:t.deptImaging,late:false,lab:null}))]
  .sort((a,b)=>Number(b.late)-Number(a.late)||(Date.parse(a.sent??"")||0)-(Date.parse(b.sent??"")||0));
 const full=fullLists({labCritical:critical.data?.length??null,labResults:lab.data?.length??null,imagingResults:imaging.data?.length??null,imagingCritical:imagingCritical.data?.length??null,imagingRequests:imgReq.data?.length??null});
 useAutoRefresh(()=>setAgain(n=>n+1),!opened);
 const [sending,setSending]=useState("");
 /** Remind: an internal message to the department's role; for a laboratory result it is then noted on the laboratory's own list (chase). */
 const remind=async(w:Wait)=>{
  setSending(w.key);
  const sent=await askDepartment(desk.roles[w.lab?"lab":"img"],t.remindTitle+" · "+w.request,recordNumber(w.patientId)+" · "+w.request+(w.sent?" · "+showTime(w.sent):""),lang);
  if(!sent.ok)sayFailed(refusedMessage(t.remindFailed,sent.error,lang));
  else if(w.lab&&w.lab.revision!==null){
   const intent=w.key+"/"+w.lab.revision,commandId=reminders.id(intent),r=await bff<unknown>("lab","POST","expected-results/"+w.key+"/chase",{body:{commandId,revision:w.lab.revision,outcome:"CONTACTED_LAB"},idempotencyKey:commandId});
   reminders.settle(intent,r.status);
   if(r.ok)say(t.reminded);else sayFailed(t.chaseFailed);setAgain(n=>n+1);
  }else say(t.reminded);
  setSending("");
 };
 const who=usePatientIdentities([...(imgReq.data??[]).filter(x=>tab==="imgRequests"||(!!me&&x.by===me)).map(x=>x.patientId),...all.map(r=>r.patientId),...done.map(r=>r.patientId),...expected.rows.map(w=>w.patientId)]);
 const reading=reads.every(([,p])=>p==="reading");
 const failedSrc=[...new Set(reads.filter(([,p])=>p==="failed"||p==="login"||p==="off").map(([w])=>w))],/* "off" is a service that did not answer, not a right that is missing. */deniedSrc=[...new Set(reads.filter(([,p])=>p==="denied").map(([w])=>w))];
 const inTab=tab==="critical"?all.filter(r=>r.marked):all;
 const counts:Record<Kind,number>={all:inTab.length,lab:0,blood:0,xray:0,us:0,heart:0};
 const kindOf=(r:Row):Exclude<Kind,"all">=>r.item.source==="BLOOD"?"blood":resultKind(r);
 for(const r of inTab)counts[kindOf(r)]++;
 /** Validated, not released yet: said beside the result. A validated critical value takes it from the row of its order. */
 const heldOrders=new Set((lab.data??[]).filter(r=>r.item.unreleased).map(r=>r.item.sourceId));
 const unreleased=(r:Row)=>r.item.source==="LAB"?!!r.item.unreleased:r.item.source==="LAB_CRITICAL"&&r.item.state==="VALIDATED"&&heldOrders.has(r.item.sourceId);
 const bloodOf=(id:string)=>(blood.data??[]).find(b=>b.id===id);
 /** The hospital's own name of the test; a critical value names its test through its order. */
 const what=(r:Row)=>r.item.source==="BLOOD"?(bloodOf(r.id)?.kind==="GROUPING"?t.grouping:t.crossmatch):r.source==="imaging"?(r.procedure??t.imagingResult):(r.item.source==="LAB_CRITICAL"&&r.names?facts.data?.[r.item.sourceId]?.test[r.names]:null)??r.names??t.labResult;
 const kindWord=(r:Row)=>{const k=kindOf(r);return k==="lab"?t.deptLab:k==="blood"?t.deptBlood:k==="heart"?t.deptHeart:t.deptImaging;};
 const name=(id:string)=>patientLabel(who[id]?{...who[id],age:null}:undefined,lang);
 const shownAll=inTab.filter(r=>kind==="all"||kindOf(r)===kind);
 const q=query.trim().toLocaleLowerCase();
 const shown=shownAll.filter(r=>!q||[name(r.patientId),what(r),kindWord(r)].some(x=>x.toLocaleLowerCase().includes(q)));
 const withBlood=(id:string)=>{const b=bloodOf(id);return b?{blood:{kind:b.kind,value:b.value}}:{};};
 const toItem=(r:Row):ResultItem=>({...r.item,key:keyOf(r),patientId:r.patientId,name:what(r),dept:kindWord(r),at:r.at,critical:r.critical,unreleased:unreleased(r),...(r.item.source==="BLOOD"?withBlood(r.id):{})});
 /** A reviewed row as the drawer reads it. A blood result is shown from the blood bank's list. */
 const testName=(v:Review)=>v.source==="LAB_CRITICAL"?facts.data?.[v.sourceId]?.test[v.name]??v.name:v.name;
 const doneItem=(v:Review):ResultItem=>({key:"done"+v.id,source:v.source,ownId:v.versionRef??v.sourceId,sourceId:v.sourceId,versionRef:v.versionRef,patientId:v.patientId,name:testName(v),
  dept:v.source==="IMAGING"?t.deptImaging:v.source==="BLOOD"?t.deptBlood:t.deptLab,at:null,critical:v.critical,value:null,mayAcknowledge:false,...(v.source==="BLOOD"?withBlood(v.sourceId):{})});
 /** "…, then next": the reviewed one leaves the list and the next one of the same list opens. */
 const afterReview=(item:ResultItem)=>{
  const at=shown.findIndex(r=>keyOf(r)===item.key),rest=shown.filter(r=>keyOf(r)!==item.key),next=rest[Math.max(0,at)]??rest[0];
  setGone(g=>new Set(g).add(item.key));setAgain(n=>n+1);
  setOpened(next?{item:toItem(next),done:null}:null);
  say(fill(t.doneOne,{n:name(item.patientId)}));
 };
 // One result named by a message of the bell (?result=) or by a press on My work opens by itself, once. The number leaves the address at once.
 const inAddress=resultId(useSearchParams()?.get("result")),[wanted,setWanted]=useState<string|null>(null),[missing,setMissing]=useState(false),readSince=useRef(false);
 useEffect(()=>{
  const id=inAddress??takeResult();
  if(!id)return;
  readSince.current=false;setMissing(false);setWanted(id);setAgain(n=>n+1);
  if(inAddress)window.history.replaceState(window.history.state,"",window.location.pathname);
 },[inAddress]);
 useEffect(()=>{
  if(!wanted)return;
  // Answered from lists read after the press, never from those of half a minute ago: the message may be newer than they are.
  const reads=[critical,lab,imaging,imagingCritical,reviews];
  if(reads.some(r=>r.phase==="reading")){readSince.current=true;return;}
  if(!readSince.current)return;
  // What is still to review first (critical before the rest); then what this doctor reviewed; then a report a colleague has already read.
  const mine=all.find(r=>r.item.sourceId===wanted),past=mine?undefined:done.find(v=>v.sourceId===wanted);
  const other=mine||past?undefined:[...(lab.data??[]),...(imaging.data??[])].find(r=>r.item.sourceId===wanted);
  if(mine||other)setOpened({item:toItem((mine??other)!),done:null});
  else if(past)setOpened({item:doneItem(past),done:{action:past.action}});
  else setMissing(true);
  setWanted(null);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[wanted,all,done,critical.phase,lab.phase,imaging.phase,imagingCritical.phase,reviews.phase]);
 const doneShown=done.filter(v=>!q||[name(v.patientId),testName(v)].some(x=>x.toLocaleLowerCase().includes(q)));
 // The three extra lists: from More in the page head, or beside the four tabs when the hospital sets it (doctorDesk.resultLists). One that is open keeps its tab.
 const extraLists=[{key:"labReports" as const,label:t.labReports,icon:FlaskConical,count:labPhase==="ready"?(lab.data??[]).length:undefined},
  {key:"imgRequests" as const,label:t.imgRequests,icon:ScanLine,count:shownPhase(imgReq)==="ready"?(imgReq.data??[]).length:undefined},
  {key:"imgReports" as const,label:t.imgReports,icon:ScanLine,count:imagingPhase==="ready"?(imaging.data??[]).length:undefined}];
 // A critical imaging finding is acknowledged by the doctor on M12-S01; M12-S07 is the radiologist's verification queue.
 const screenOf=(r:Row)=>r.source==="imaging"?"M12-S01":r.critical?"M11-S08":"M11-S09";
 const anyReady=reads.some(([,p])=>p==="ready");
 return <Dw2Page data-drawn-results="">
  <DrawnHead icon={Inbox} title={t.title} line={t.line} id="results-title" actions={<>
   {(tab==="review"||tab==="critical"||tab==="waiting"||tab==="reviewed")&&<PrintRowsButton lang={lang} className={"button-secondary "+drawn.headMinor} disabled={!(tab==="waiting"?waits:tab==="reviewed"?doneShown:anyReady?shown:[]).length} make={()=>
    tab==="waiting"?{title:t.waitTitle,warnings:[expected.more&&fill(t.waitPart,{n:expected.rows.length})],cols:[t.patient,t.request,t.sent,t.department,t.flag],
     rows:waits.map(w=>[{text:name(w.patientId),strong:true},w.request,w.sent?showTime(w.sent):w.lab?.dueAt?t.due+" "+showTime(w.lab.dueAt):null,w.dept,w.late?{text:t.overdue,tone:"urgent" as const}:w.lab?.entered?t.entered:null])}
    :tab==="reviewed"?{title:t.reviewed,filters:[searchedFor(query,lang)],warnings:[reviews.data?.truncated&&t.reviewedCut,reviews.phase!=="ready"&&t.reviewedPart],cols:[t.patient,t.mrn,t.result,t.time,t.flag],
     rows:doneShown.map(v=>[{text:name(v.patientId),strong:true},recordNumber(v.patientId),testName(v),v.at?showTime(v.at):null,t.flagReviewed])}
    :{title:tab==="critical"?t.criticalList:t.list,filters:[kind!=="all"&&t[kind],searchedFor(query,lang)],warnings:[failedSrc.length>0&&fill(t.failed,{which:failedSrc.join(", ")}),deniedSrc.length>0&&fill(t.denied,{which:deniedSrc.join(", ")}),full.length>0&&fill(t.listFull,{which:full.map(k=>t.fullOf[k]).join(", ")})],
     cols:[t.patient,t.mrn,t.result,t.department,t.time,t.flag],rows:shown.map(r=>[{text:name(r.patientId),strong:true},recordNumber(r.patientId),what(r),kindWord(r),r.at?showTime(r.at):null,
      {text:[r.marked?t.flagCritical:t.flagNew,unreleased(r)&&t.notReleased].filter(Boolean).join(" · "),...(r.marked?{tone:"critical" as const}:{})}])}}/>}
   {(tab==="imgRequests"||tab==="labReports"||tab==="imgReports")&&(()=>{const img=tab==="imgReports",asked=(imgReq.data??[]).filter(x=>!q||[name(x.patientId),x.study].some(v=>v.toLocaleLowerCase().includes(q))),
     reports=((img?imaging.data:lab.data)??[]).filter(r=>!q||[name(r.patientId),what(r)].some(x=>x.toLocaleLowerCase().includes(q))),cut=(k:(typeof full)[number])=>full.includes(k)&&fill(t.listFull,{which:t.fullOf[k]});
    return <PrintRowsButton lang={lang} className={"button-secondary "+drawn.headMinor} disabled={tab==="imgRequests"?shownPhase(imgReq)!=="ready"||!asked.length:(img?imagingPhase:labPhase)!=="ready"||!reports.length} make={()=>
     tab==="imgRequests"?{title:t.imgRequests,filters:[searchedFor(query,lang)],warnings:[cut("imagingRequests")],cols:[t.patient,t.mrn,t.study,t.requested,t.state],
      rows:asked.map(x=>[{text:name(x.patientId),strong:true},recordNumber(x.patientId),x.study,x.at?showTime(x.at):null,plainCode(x.state,lang)])}
     :{title:img?t.imgReports:t.labReports,filters:[searchedFor(query,lang)],warnings:[cut(img?"imagingResults":"labResults")],cols:[t.patient,t.mrn,img?t.study:t.test,img?t.reported:t.released,t.state],
      rows:reports.map(r=>[{text:name(r.patientId),strong:true},recordNumber(r.patientId),what(r),r.at?showTime(r.at):null,r.critical?{text:t.flagCritical,tone:"critical" as const}:t.verified])}}/>;})()}
   <PageMore lang={lang} screens={["M11-S09","M12-S07"]}
   items={desk.resultLists==="TABS"?[]:extraLists.map(x=>({key:x.key,icon:x.icon,label:x.label+(x.count===undefined?"":" ("+x.count+")"),onClick:()=>{setTab(x.key);setQuery("");}}))}/></>}/>
  {toast}
  {desk.unread&&<NotConnected>{deskUnreadWords(lang)}</NotConnected>}
  {missing&&<StateMessage kind="empty" message={t.notListed}/>}
  {opened&&<ResultReviewDrawer key={opened.item.key} lang={lang} item={opened.item} who={who[opened.item.patientId]} desk={desk} done={opened.done} onClose={()=>setOpened(null)} onReviewed={afterReview}/>}
  <DrawnTabs idPrefix="res" label={t.tabs} active={tab} onChange={v=>{setTab(v);setKind("all");}} tabs={[
   {key:"review",label:t.review,icon:ListChecks,count:anyReady?all.length:undefined},
   {key:"critical",label:t.critical,icon:AlertTriangle,tone:"red",count:anyReady?all.filter(r=>r.marked).length:undefined},
   {key:"waiting",label:t.waiting,icon:Clock,count:expected.phase==="ready"||shownPhase(imgReq)==="ready"?waits.length:undefined},
   {key:"reviewed",label:t.reviewed,icon:FileText,count:shownPhase(reviews)==="ready"||shownPhase(acked)==="ready"?done.length:undefined},
   ...extraLists.filter(x=>desk.resultLists==="TABS"||x.key===tab),
  ]}/>
  {full.length>0&&<NotConnected>{fill(t.listFull,{which:full.map(k=>t.fullOf[k]).join(", ")})}</NotConnected>}
  <div id={"res-panel-"+tab} role="tabpanel" aria-labelledby={"res-tab-"+tab} className={drawnMore.page}>
   {(tab==="review"||tab==="critical")&&<>
    <ul className={drawnMore.chips} aria-label={t.kinds}>{(["all","lab","blood","xray","us","heart"] as Kind[]).map(k=>{const K=KIND_ICON[k];return <li key={k}>
     <button type="button" className={drawnMore.chip} aria-pressed={kind===k} onClick={()=>setKind(k)}><K aria-hidden="true" width={18} height={18}/>{t[k]} ({counts[k]})</button></li>;})}</ul>
    <DrawnCard icon={tab==="critical"?AlertTriangle:ListChecks} title={(tab==="critical"?t.criticalList:t.list)+(anyReady?" ("+inTab.length+")":"")} titleId="res-list-h">
     <div aria-live="polite">
      {reading&&<StateMessage kind="loading" message={t.reading}/>}
      {failedSrc.length>0&&<StateMessage kind="unavailable" message={fill(t.failed,{which:failedSrc.join(", ")})}/>}
      {deniedSrc.length>0&&<NotConnected>{fill(t.denied,{which:deniedSrc.join(", ")})}</NotConnected>}
     </div>
     {/* "Nothing waits" is only said when no list is missing. */}
     {anyReady&&(!shownAll.length?failedSrc.length===0&&<p className={drawnMore.none}>{t.none}</p>:<>
      <DrawnTools query={query} onQuery={setQuery} searchLabel={t.search} showing={fill(t.showing,{a:shown.length?1:0,b:shown.length,n:shownAll.length})}/>
      <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
       <caption className="visually-hidden">{t.list}</caption>
       <thead><tr><th scope="col"><ThIcon icon={Dot}/>{t.num}</th><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={IdCard}/>{t.mrn}</th>
        <th scope="col"><ThIcon icon={FlaskConical}/>{t.result}</th><th scope="col"><ThIcon icon={Clock}/>{t.time}</th><th scope="col"><ThIcon icon={Dot}/>{t.flag}</th>
        <th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
       <tbody>{shown.map((r,i)=>{const w=who[r.patientId];return <tr key={keyOf(r)}>
        <td data-label={t.num}>{i+1}</td>
        <td data-primary="" data-label={t.patient}><span className={drawnMore.who}><span>{name(r.patientId)}</span>{w&&!w.loading&&<small>{rowFacts({administrativeSex:w.sex??null,ageYears:w.age,ageMonths:w.ageMonths,ageEstimated:w.ageEstimated},lang)}</small>}</span></td>
        <td data-label={t.mrn}>{recordNumber(r.patientId)}</td>
        <td data-label={t.result}><span className={drawnMore.who}><span>{what(r)}</span><small>{kindWord(r)}</small></span></td>
        <td data-time="" data-label={t.time}>{r.at?showTime(r.at):"—"}</td>
        <td data-label={t.flag}><span className={drawn.pill} data-tone={r.marked?"urgent":"info"}>{r.marked?t.flagCritical:t.flagNew}</span>{unreleased(r)&&<>{" "}<span className={drawn.pill} data-tone="warning">{t.notReleased}</span></>}{reportNote(r,lang)&&<>{" "}<span className={drawn.pill} data-tone="warning">{reportNote(r,lang)}</span></>}</td>
        <td data-action=""><button type="button" className={"button-primary "+drawn.rowAction} aria-label={t.open+": "+what(r)+", "+name(r.patientId)} onClick={()=>setOpened({item:toItem(r),done:null})}><Eye aria-hidden="true"/>{t.open}</button></td>
       </tr>;})}</tbody>
      </table></div>
     </>)}
     {(shownPhase(blood)==="failed"||shownPhase(blood)==="login"||shownPhase(askedBlood)==="failed")&&<NotConnected>{t.bloodNotYet}</NotConnected>}
     {shownPhase(blood)==="ready"&&shownPhase(askedBlood)==="ready"&&(kind==="all"||kind==="blood")&&(blood.data??[]).length>myBlood.length&&<p className={drawnMore.none}>{fill(t.bloodOthers,{n:(blood.data??[]).length-myBlood.length})}</p>}
    </DrawnCard>
   </>}
   {tab==="waiting"&&<DrawnCard icon={Clock} title={t.waitTitle} titleId="res-wait-h">
    <div aria-live="polite">
     {expected.phase==="reading"&&<StateMessage kind="loading" message={t.reading}/>}
     {expected.phase!=="ready"&&expected.phase!=="reading"&&<StateMessage kind="unavailable" message={expected.phase==="denied"?fill(t.denied,{which:t.srcLab}):t.waitingNotYet}/>}
     {imgReq.phase!=="ready"&&imgReq.phase!=="reading"&&<StateMessage kind="unavailable" message={fill(shownPhase(imgReq)==="denied"?t.denied:t.failed,{which:t.srcImaging})}/>}
    </div>
    {waits.length===0?expected.phase==="ready"&&<p className={drawnMore.none}>{t.waitingNone}</p>:<div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
      <caption className="visually-hidden">{t.waitTitle}</caption>
      <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={FlaskConical}/>{t.request}</th><th scope="col"><ThIcon icon={Clock}/>{t.sent}</th><th scope="col"><ThIcon icon={Building2}/>{t.department}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
      <tbody>{waits.map(w=><tr key={w.key}><td data-primary="" data-label={t.patient}>{name(w.patientId)}</td>
       <td data-label={t.request}>{w.request} {w.late&&<span className={drawn.pill} data-tone="urgent">{t.overdue}</span>} {w.lab?.entered&&<span className={drawn.pill} data-tone="warning">{t.entered}</span>}</td>
       <td data-time="" data-label={t.sent}>{w.sent?showTime(w.sent):w.lab?.dueAt?t.due+" "+showTime(w.lab.dueAt):"—"}</td><td data-label={t.department}>{w.dept}</td>
       <td data-action=""><button type="button" className={"button-secondary "+drawn.rowAction} disabled={sending===w.key} aria-label={t.remind+": "+w.request+", "+name(w.patientId)} onClick={()=>void remind(w)}><Bell aria-hidden="true"/>{t.remind}</button>{" "}
        <PatientTaskLink screen={w.lab?"M11-S09":"M12-S02"} patient={w.patientId} order={w.lab?.orderId} className={"button-secondary "+drawn.rowAction} aria-label={t.open+": "+w.request+", "+name(w.patientId)}><ScanLine aria-hidden="true"/>{t.open}</PatientTaskLink></td></tr>)}</tbody>
     </table></div>}
    {expected.more&&<p className={drawnMore.none}>{fill(t.waitPart,{n:expected.rows.length})}</p>}
   </DrawnCard>}
   {tab==="reviewed"&&<DrawnCard icon={FileText} title={t.reviewed+(shownPhase(reviews)==="ready"?" ("+done.length+")":"")} titleId="res-done-h">
    {shownPhase(reviews)==="reading"&&<StateMessage kind="loading" message={t.reading}/>}
    {reviews.phase!=="ready"&&reviews.phase!=="reading"&&<NotConnected>{t.reviewedPart}</NotConnected>}
    {done.length===0?shownPhase(reviews)==="ready"&&<p className={drawnMore.none}>{t.reviewedNone}</p>:<>
     <DrawnTools query={query} onQuery={setQuery} searchLabel={t.search} showing={fill(t.showing,{a:doneShown.length?1:0,b:doneShown.length,n:done.length})}/>
     <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
      <caption className="visually-hidden">{t.reviewed}</caption>
      <thead><tr><th scope="col"><ThIcon icon={Dot}/>{t.num}</th><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={IdCard}/>{t.mrn}</th><th scope="col"><ThIcon icon={FlaskConical}/>{t.result}</th>
       <th scope="col"><ThIcon icon={Clock}/>{t.time}</th><th scope="col"><ThIcon icon={Dot}/>{t.flag}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
      <tbody>{doneShown.map((v,i)=><tr key={v.id}><td data-label={t.num}>{i+1}</td><td data-primary="" data-label={t.patient}>{name(v.patientId)}</td><td data-label={t.mrn}>{recordNumber(v.patientId)}</td>
       <td data-label={t.result}><span className={drawnMore.who}><span>{testName(v)}</span><small>{doneItem(v).dept}</small></span></td><td data-time="" data-label={t.time}>{v.at?showTime(v.at):"—"}</td>
       <td data-label={t.flag}><span className={drawn.pill} data-tone="good">{t.flagReviewed}</span></td>
       <td data-action=""><button type="button" className={"button-primary "+drawn.rowAction} aria-label={t.view+": "+testName(v)+", "+name(v.patientId)} onClick={()=>setOpened({item:doneItem(v),done:{action:v.action}})}><Eye aria-hidden="true"/>{t.view}</button></td></tr>)}</tbody>
     </table></div></>}
    {reviews.data?.truncated&&<p className={drawnMore.none}>{t.reviewedCut}</p>}
   </DrawnCard>}
   {tab==="imgRequests"&&<DrawnCard icon={ScanLine} title={t.imgRequests+(shownPhase(imgReq)==="ready"?" ("+(imgReq.data??[]).length+")":"")} titleId="res-imgreq-h">
    <p className={drawnMore.none}>{t.imgRequestsLine}</p>
    {shownPhase(imgReq)!=="ready"?<StateMessage kind={shownPhase(imgReq)==="reading"?"loading":"unavailable"} message={shownPhase(imgReq)==="reading"?t.reading:shownPhase(imgReq)==="denied"?fill(t.denied,{which:t.srcImaging}):fill(t.failed,{which:t.srcImaging})}/>
     :!(imgReq.data??[]).length?<p className={drawnMore.none}>{t.noImgRequests}</p>:<div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
      <caption className="visually-hidden">{t.imgRequests}</caption>
      <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={ScanLine}/>{t.study}</th><th scope="col"><ThIcon icon={Clock}/>{t.requested}</th><th scope="col"><ThIcon icon={Dot}/>{t.state}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
      <tbody>{(imgReq.data??[]).filter(x=>!q||[name(x.patientId),x.study].some(v=>v.toLocaleLowerCase().includes(q))).map(x=><tr key={x.id}><td data-primary="" data-label={t.patient}>{name(x.patientId)}</td><td data-label={t.study}>{x.study}</td>
       <td data-time="" data-label={t.requested}>{x.at?showTime(x.at):"—"}</td><td data-label={t.state}><span className={drawn.pill} data-tone={x.state==="DECLINED"?"urgent":x.state==="RETURNED"?"warning":"info"}>{plainCode(x.state,lang)}</span></td>
       <td data-action=""><PatientTaskLink screen="M12-S02" patient={x.patientId} className={"button-primary "+drawn.rowAction} aria-label={t.openRequest+": "+x.study+", "+name(x.patientId)}><ScanLine aria-hidden="true"/>{t.openRequest}</PatientTaskLink></td></tr>)}</tbody>
     </table></div>}
   </DrawnCard>}
   {(tab==="labReports"||tab==="imgReports")&&(()=>{const img=tab==="imgReports",rd={phase:img?imagingPhase:labPhase,data:img?imaging.data:lab.data},rows=(rd.data??[]).filter(r=>!q||[name(r.patientId),what(r)].some(x=>x.toLocaleLowerCase().includes(q)));
    return <DrawnCard icon={img?ScanLine:FlaskConical} title={(img?t.imgReports:t.labReports)+(rd.phase==="ready"?" ("+(rd.data??[]).length+")":"")} titleId="res-reports-h">
     <p className={drawnMore.none}>{img?t.imgReportsLine:t.labReportsLine}</p>
     {rd.phase!=="ready"?<StateMessage kind={rd.phase==="reading"?"loading":"unavailable"} message={rd.phase==="reading"?t.reading:rd.phase==="denied"?fill(t.denied,{which:img?t.srcImaging:t.srcLab}):fill(t.failed,{which:img?t.srcImaging:t.srcLab})}/>
      :!(rd.data??[]).length?<p className={drawnMore.none}>{img?t.noImgReports:t.noLabReports}</p>:<>
      <DrawnTools query={query} onQuery={setQuery} searchLabel={t.search} showing={fill(t.showing,{a:rows.length?1:0,b:rows.length,n:(rd.data??[]).length})}/>
      <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
       <caption className="visually-hidden">{img?t.imgReports:t.labReports}</caption>
       <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={img?ScanLine:FlaskConical}/>{img?t.study:t.test}</th>
        <th scope="col"><ThIcon icon={Clock}/>{img?t.reported:t.released}</th><th scope="col"><ThIcon icon={Dot}/>{t.state}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
       <tbody>{rows.map(r=><tr key={r.id}><td data-primary="" data-label={t.patient}>{name(r.patientId)}</td><td data-label={img?t.study:t.test}>{what(r)}</td>
        <td data-time="" data-label={img?t.reported:t.released}>{r.at?showTime(r.at):"—"}</td>
        <td data-label={t.state}><span className={drawn.pill} data-tone={r.critical?"critical":"good"}>{r.critical?t.flagCritical:t.verified}</span></td>
        <td data-action=""><PatientTaskLink screen={screenOf(r)} patient={r.patientId} order={!img&&!r.critical?r.id:undefined} className={"button-primary "+drawn.rowAction} aria-label={t.openReport+": "+what(r)+", "+name(r.patientId)}><ScanLine aria-hidden="true"/>{t.openReport}</PatientTaskLink></td></tr>)}</tbody>
      </table></div></>}
    </DrawnCard>;})()}
  </div>
  {anyReady&&<DrawnCharts label={t.charts}>
   <DrawnChart icon={BarChart3} title={t.byKind} data-chart="kind"><CountRing label={t.byKind+" ("+all.length+" "+t.toReview+")"} rows={[
    {key:"lab",label:t.lab,value:all.filter(r=>kindOf(r)==="lab").length,tone:"navy"},{key:"us",label:t.us,value:all.filter(r=>kindOf(r)==="us").length,tone:"blue"},
    {key:"xray",label:t.xray,value:all.filter(r=>kindOf(r)==="xray").length,tone:"green"},
    {key:"heart",label:t.heart,value:all.filter(r=>kindOf(r)==="heart").length,tone:"amber"},
    {key:"blood",label:t.blood,value:all.filter(r=>kindOf(r)==="blood").length,tone:"red"}]}/></DrawnChart>
   <DrawnChart icon={PieChart} title={t.critVsOther} data-chart="critical"><CountRows label={t.critVsOther} rows={[{key:"critical",label:t.critical,value:all.filter(r=>r.marked).length,tone:"red"},{key:"other",label:t.other,value:all.filter(r=>!r.marked).length,tone:"blue"}]}/></DrawnChart>
  </DrawnCharts>}
 </Dw2Page>;
}
export default ResultsInbox;
