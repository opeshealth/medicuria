"use client";
/**
 * The laboratory drawing's Samples and Worklist pages and its side panels (6-laboratory.html: PAGES.Samples, PAGES.Worklist, step(), work(),
 * FORMS.register): drawn rows, chips with counts, the six-step flow, and one panel per step. Every list and every command is the
 * laboratory service's own (the same routes the older screens used); nothing is invented. A drawn control with no service behind it keeps its
 * place, cannot be pressed and says why. Safety the service enforces stays: two identity checks and the label read-back at collection, a
 * second person to validate (unless the hospital allows one person: setting lab.ownResultValidationAllowed) and to receive (setting lab.samePersonMayReceive), critical results told to the doctor and acknowledged with a read-back, verified results only
 * ever corrected by a new version.
 */
import {identityAge} from "../../../lib/consultation/queue-row-words.mjs";
import {PhoneInput} from "../../ui/PhoneInput";
import Link from "next/link";
import {DateInput} from "../../ui/DateInput";
import {useCallback,useEffect,useMemo,useRef,useState,type CSSProperties,type MouseEvent as ReactMouseEvent,type ReactNode} from "react";
import {AlertTriangle,Banknote,CalendarPlus,Check,CircleCheck,ClipboardCheck,Clock4,FileText,FlaskConical,IdCard,Info,NotebookPen,Pencil,Phone,PhoneMissed,Pill as PillIcon,Plus,Printer,QrCode,RefreshCw,ScanLine,Search,Send,Settings,UserRound,Users,X,type LucideIcon} from "lucide-react";
import {CriticalAlert,CriticalAlerts,SameNameNote} from "../../dashboards/kit";
import {sameNames,type SameName} from "../../../lib/registry/same-name";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {useActivePatient} from "../../../lib/patient-context/use-active-patient";
import {handOffActivePatient} from "../../../lib/patient-context/active-patient";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {LAB_RESULTS_CHANGED,labLabelPath,labPrintPath} from "../../../lib/lab/events";
import {RecordLink} from "../../record-detail/RecordDetail";
import {recordPath} from "../../record-detail/detail-routes.mjs";
import {DETAIL_TEXT} from "../../record-detail/record-detail-text";
import {EncounterPicker,usePatientIdentities,type PatientIdentity} from "../../shared-pickers/pickers";
import {LiveBox} from "../../shared-pickers/LiveBox";
import {LIVE_SEARCH_WAIT_MS,liveSearch} from "../../../lib/registry/live-search.ts";
import {usePatientAllergyStatus} from "../../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../../lib/allergies/allergy-reading.mjs";
import {recordNumber,sexLabel,sexShort} from "../../../lib/registry/patient-search";
import {showTime} from "../../../lib/facility-profile";
import {stateLabel} from "../../../lib/clinical/server-message";
import {bff,reason,uuid} from "../../../lib/clinical-bff";
import {useMayRead} from "../../../lib/app-shell/viewer-access";
import {classifyQuery,phoneSearchRequest,searchRequest} from "../../../lib/registry/patient-search";
import {call as billingCall} from "../../../lib/billing-and-cashier/client";
import {PAYMENT_REFUSALS,isPaymentWait,paymentFilterOf,paymentFilters,paymentKind,paymentWords} from "../../../lib/payment-state";
import {announceQueueChanged} from "../../../lib/billing-and-cashier/queue-events";
import {staffName,type StaffList} from "../../notes/use-staff-names";
import {useStaffNames} from "../lab-kit";
import {printDocument} from "../../print/PrintPreview";
import {inBoth,type Cell,type PrintDoc} from "../../print/print-doc";
import {useLab,useLabList,usePatientLabel,useTestNames,rows,s,when,words,type Row} from "../lab-kit";
import {populationText} from "../../../lib/lab/test-list";
import {canMarkCritical,criticalGap} from "../../../lib/lab/critical-check.mjs";
import {maySuggest} from "../../../lib/programmes/notifiable.mjs";
import {ReportDisease} from "../../consultation/ReportDisease";
import {CONTAINERS,asKeptCode,keptUnit,readNumber} from "../../../lib/lab/specimen-input.mjs";
import {awaitedSpecimens,benchStep,canCallPatient,emptyLineWord,isCriticalValue,labStepFor,linesLeftEmpty,mayAddLines,mayCloseSample,mayReleasePart,notReported,testsToFollow,rowStep,verifyAllPlan,type LabStep} from "../lab-workflow";
import {asCode,plainCode,type Lang} from "../lab-text";
import {printLabels} from "../print-specimen-label";
import {LAB_PAGE_ROUTES,LAB_PAGE_TEXT} from "../lab-pages-text";
import {useSteps} from "./LabDrawnFrame";
import {useLabRequestRight,useLabRights,useLabViewer,useMayOrderLab} from "./LabViewer";
import {LabHeadMore} from "./LabMore";
import {PrintWorklist} from "../LabWorklistPrint";
import {LabPrintTable} from "../LabPrintTable";
import {pages,f} from "../lab-classes";
import {EmptyLine,OlderHidden,ReadLine,StaleLine,fromLocal,nowLocal,readLabSettings,toLocal} from "../lab-drawn-bits";
import {PaperSheetLine} from "../../notes/PaperSheetLine";
import {MoreDetails} from "../MoreDetails";
import {orderReason,paperLine} from "../../../lib/clinical/paper-sheet";

const L=(lang:Lang)=>(en:string,fr:string)=>lang==="fr"?fr:en;
const cols=(c:string)=>({"--cols":c.replace(/(^| )1fr(?= |$)/g,"$1minmax(160px,1fr)")} as CSSProperties);// a free column is never squeezed to nothing
const RANK:Record<string,number>={STAT:0,ASAP:1,URGENT:2,ROUTINE:3};
const urgent=(a:Row,b:Row,k:string)=>(RANK[s(a.priority)]??4)-(RANK[s(b.priority)]??4)||s(a[k]).localeCompare(s(b[k]));
const ACCESSION=/^LAB[A-HJ-NP-Z2-9]{10}$/;
const IDENTITY=["NAME","BIRTH_DATE","HOSPITAL_NUMBER","NATIONAL_ID"] as const;
/** The drawn stage of an order: the step number on the six-step flow, the drawn word and tone. */
const STAGE:Record<string,[number,string,string,string]>={REQUESTED:[0,"Requested","Demandé","muted"],ACCEPTED:[1,"To collect","À prélever","warn"],RECOLLECT_REQUIRED:[1,"Rejected","Rejeté","bad"],
 COLLECTED:[2,"Collected","Prélevé","info"],RECEIVED:[3,"Received","Reçu","ok"],PROCESSED:[4,"Entered","Saisi","warn"],VERIFIED:[5,"Validated","Validé","ok"],RELEASED:[6,"Released","Libéré","ok"],CANCELLED:[6,"Cancelled","Annulé","muted"]};
/** "Released" is not a state of the order: the order stays VERIFIED and the list says when its first report was released. */
const stageOf=(r:Row)=>r.status==="VERIFIED"&&r.releasedAt?"RELEASED":s(r.status);
const NEXT:[string,string][]=[["Accept","Accepter"],["Collect","Prélever"],["Receive","Réceptionner"],["Enter result","Saisir le résultat"],["Validate","Valider"],["Release","Libérer"],["View report","Voir le compte rendu"]];
const FLOW:[string,string][]=[["1 Request","1 Demande"],["2 Collect","2 Prélever"],["3 Receive","3 Réceptionner"],["4 Enter result","4 Saisir le résultat"],["5 Validate","5 Valider"],["6 Release","6 Publier"]];
/** Verified or released values changed: the laboratory's own event, and the queues that bill and follow the work read again. */
function announceLabResults(){window.dispatchEvent(new Event(LAB_RESULTS_CHANGED));announceQueueChanged();}
const initials=(name:string)=>name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join("").toUpperCase()||"—";

export function Flow({now}:{now:number}){
 const {lang}=useLab();const say=L(lang);
 return <div className={f.steps} role="list" aria-label={say("Steps of a laboratory order","Étapes d’une demande de laboratoire")}>{FLOW.map(([en,fr],i)=><div key={en} role="listitem" className={i<now?f.done:i===now?f.now:undefined} aria-current={i===now?"step":undefined}>{say(en,fr)}{i<now&&<span className={f.srOnly}> ({say("done","fait")})</span>}</div>)}</div>;
}
function Pill({tone,children}:{tone:string;children:ReactNode}){return <span className={pages.pill+" "+(pages[tone]??"")}>{children}</span>;}
function Priority({code}:{code:unknown}){const {lang}=useLab();const c=s(code);return <Pill tone={c==="ROUTINE"?"info":"stat"}>{c==="STAT"?"STAT":stateLabel(c,lang)}</Pill>;}
function Stage({status}:{status:unknown}){const {lang}=useLab();const x=STAGE[s(status)];return x?<Pill tone={x[3]}>{L(lang)(x[1],x[2])}</Pill>:<Pill tone="muted">{plainCode(s(status),lang)}</Pill>;}
/** The name and the drawn second line of each listed patient: patient number, sex, age, from the patient registry. What is not recorded is left out. */
function usePeople(list:Row[]){
 const {lang}=useLab();
 const known=usePatientIdentities(list.map(r=>s(r.patientId).toLowerCase()).filter(id=>uuid.test(id)));
 const same=sameNames(list.map(r=>s(r.patientId).toLowerCase()),id=>known[id]);
 return (patientId:unknown)=>{const id=s(patientId).toLowerCase(),who=known[id];
  return {same:same.get(id),name:who?.name??(who?.loading?L(lang)("Loading name…","Chargement du nom…"):recordNumber(id)),
   sub:[recordNumber(id),[sexShort(who?.sex,lang),identityAge(who,lang)].filter(Boolean).join(", ")].filter(Boolean).join(" · ")};};
}
/** The drawn patient cell: round initials, name, second line. Pressing it opens the patient panel. */
export function Who({patientId,name,sub,same}:{patientId:unknown;name:string;sub:string;/** Set when another patient of the list has the same name. */same?:SameName}){
 const {openPatient}=useSteps(),{lang}=useLab();
 return <button type="button" className={f.who} onClick={()=>openPatient(s(patientId).toLowerCase())}><span className={f.av} aria-hidden="true">{initials(name)}</span><span><b>{name}</b><small>{sub}</small><SameNameNote is={same} lang={lang}/></span></button>;
}
const urgentPriority=(p:unknown)=>["STAT","ASAP","URGENT"].includes(s(p));
function Row5({c,cells,urgent}:{c:string;cells:ReactNode[];urgent?:boolean}){return <div className={urgent?pages.row+" "+pages.rowUrgent:pages.row} style={cols(c)}>{cells.map((x,i)=><div key={i}>{x}</div>)}</div>;}

/** A search in the list on screen, by patient, record number, test or specimen number. The drawing has none, so it opens from More. */
function useFind(){
 const {lang}=useLab();const [query,setQuery]=useState<string|null>(null);
 const needle=(query??"").trim().toLowerCase(),label=L(lang)("Search this list","Rechercher dans la liste");
 return {said:needle?[L(lang)("Search: ","Recherche : ")+query!.trim()]:[],finds:(...text:unknown[])=>!needle||text.map(s).join(" ").toLowerCase().includes(needle),
  item:{key:"find",icon:Search,label,onClick:()=>setQuery(q=>q===null?"":null)},
  field:query!==null&&<div className={pages.bar}><input type="search" className={pages.input} aria-label={label} placeholder={label} autoFocus autoComplete="off" spellCheck={false} value={query} onChange={e=>setQuery(e.target.value)}/></div>};
}
/** True when the hospital has no active reference range or no active critical limit. Unknown (unread) is not reported as missing. */
function RangesMissing(){
 const {lang,t,get}=useLab();const [missing,setMissing]=useState(false);
 useEffect(()=>{let live=true;
  void Promise.all(["REFERENCE_INTERVAL","CRITICAL_LIMIT"].map(kind=>get<{versions:Row[]}>("config/"+kind,true))).then(found=>{
   if(live)setMissing(found.every(Boolean)&&found.some(r=>!rows(r?.versions).some(v=>v.status==="ACTIVE")));});
  return()=>{live=false;};},[get]);
 return missing?<div className={pages.w+" "+f.wy}><Info aria-hidden="true"/><span>{t.rangesMissing}</span><Link className={pages.chip} href={LAB_PAGE_ROUTES.catalog}><Settings aria-hidden="true"/>{LAB_PAGE_TEXT[lang].title.catalog}</Link></div>:null;
}

// ---------------- Samples ----------------
type Chip={key:string;en:string;fr:string;match:(r:Row)=>boolean};
const SAMPLE_CHIPS:Chip[]=[{key:"all",en:"All",fr:"Tout",match:r=>["REQUESTED","ACCEPTED","RECOLLECT_REQUIRED","COLLECTED"].includes(s(r.status))},{key:"new",en:"New requests",fr:"Nouvelles demandes",match:r=>r.status==="REQUESTED"},
 {key:"collect",en:"To collect",fr:"À prélever",match:r=>r.status==="ACCEPTED"||r.status==="RECOLLECT_REQUIRED"},{key:"receive",en:"To receive",fr:"À réceptionner",match:r=>r.status==="COLLECTED"},
 {key:"received",en:"Received",fr:"Reçu",match:r=>["RECEIVED","PROCESSED","VERIFIED"].includes(s(r.status))}];
/** Not a drawn chip: cancelled orders are listed from More, and the chip then stands with the others. */
const CANCELLED_CHIP:Chip={key:"cancelled",en:"Cancelled",fr:"Annulées",match:r=>r.status==="CANCELLED"};
/** Whether the tests are paid, on a request whose sample is still awaited: green paid, amber to pay or to price, blue when the patient pays later. */
function PaymentPill({order}:{order:Row}){
 const {lang}=useLab(),k=paymentKind(order);
 return k?<span className={pages.pill+" "+(k==="paid"?pages.ok:k==="later"?pages.info:pages.warn)} data-payment={k}>{paymentWords(order,"lab",lang==="fr")}</span>:null;
}
export function Samples(){
 const {lang}=useLab();const say=L(lang);const {openOrder,openRegister,openScan,changed,toggleFollowUp}=useSteps();const {office}=useLabViewer();const mayRegister=useLabRequestRight();const find=useFind();
 const orders=useLabList("orders","orders");const testNames=useTestNames();
 const person=usePeople(orders.rows??[]);
 const [chip,setChip]=useState("all");
 useEffect(()=>{if(changed)void orders.load();},[changed]);// eslint-disable-line react-hooks/exhaustive-deps
 const payChips:Chip[]=paymentFilters("lab",false).map((c,i)=>({key:c.key,en:c.text,fr:paymentFilters("lab",true)[i].text,match:r=>paymentFilterOf(r)===c.key}));
 const chips=[...SAMPLE_CHIPS,...payChips,...(chip===CANCELLED_CHIP.key?[CANCELLED_CHIP]:[])];
 const list=(orders.rows??[]).filter(chips.find(c=>c.key===chip)!.match).filter(r=>{const p=person(r.patientId);return find.finds(p.name,p.sub,testNames(r.testCodes));}).sort((a,b)=>urgent(a,b,"requestedAt"));
 return <div className={pages.page}>
  <LabHeadMore items={[find.item,{key:"cancelled",icon:X,label:say("Cancelled orders","Demandes annulées"),onClick:()=>setChip(CANCELLED_CHIP.key)},
   ...(office?[{key:"awaited",icon:Clock4,label:LAB_PAGE_TEXT[lang].awaited,onClick:toggleFollowUp}]:[])]}/>
  {office&&<RangesMissing/>}
  <div className={pages.bar}>{chips.map(c=><button key={c.key} type="button" className={pages.chip} aria-pressed={chip===c.key} onClick={()=>setChip(c.key)}>{say(c.en,c.fr)} ({orders.rows?orders.rows.filter(c.match).length:"—"})</button>)}
   <span className={pages.spacer}/><button type="button" className={pages.chip} aria-haspopup="dialog" onClick={openScan}><QrCode aria-hidden="true"/>{say("Scan","Scanner")}</button>
   <LabPrintTable title={say("Laboratory requests","Demandes de laboratoire")} filters={[...chips.filter(c=>c.key===chip).map(c=>say(c.en,c.fr)),...find.said]}
    warning={!!orders.hidden&&say("Older requests are not in this list: ","Des demandes plus anciennes ne figurent pas dans cette liste : ")+orders.hidden}
    head={["Patient",say("Tests","Examens"),say("Requested","Demandé le"),say("Priority","Priorité"),say("State","État"),say("Payment","Paiement")]}
    rows={list.map(r=>{const p=person(r.patientId),x=STAGE[stageOf(r)],pay=paymentKind(r);return [{text:p.name,note:p.sub,strong:true},testNames(r.testCodes),when(r.requestedAt),
     {text:s(r.priority)==="STAT"?"STAT":stateLabel(s(r.priority),lang),alert:urgentPriority(r.priority)},{text:x?say(x[1],x[2]):plainCode(s(r.status),lang),alert:x?.[3]==="bad"},pay?paymentWords(r,"lab",lang==="fr"):"—"];})}/>
   {mayRegister&&<button type="button" className={pages.chip+" "+pages.chipPrimary} onClick={()=>openRegister()}><Plus aria-hidden="true"/>{office?say("New request","Nouvelle demande"):say("Register sample","Enregistrer un échantillon")}</button>}</div>
  {find.field}
  <Flow now={1}/>
  {!orders.rows?<ReadLine failed={orders.failed} reload={()=>void orders.load()}/>
   :list.length?list.map(r=>{const stage=stageOf(r),st=STAGE[stage]?.[0]??6,rej=r.status==="RECOLLECT_REQUIRED";return <Row5 key={s(r.orderId)} urgent={urgentPriority(r.priority)} c="250px 1fr 100px 120px 190px" cells={[
    <Who key="w" patientId={r.patientId} {...person(r.patientId)}/>,
    <><b>{testNames(r.testCodes)}</b><small>{say("requested","demandé")} {when(r.requestedAt)}</small><PaymentPill order={r}/></>,<Priority code={r.priority}/>,<Stage status={stage}/>,
    <div className={pages.bar} style={{margin:0}}><button type="button" className={pages.chip+" "+pages.chipPrimary} onClick={()=>openOrder(s(r.orderId))}>{rej?say("Collect again","Prélever à nouveau"):r.status==="CANCELLED"?say("Open","Ouvrir"):say(...NEXT[Math.min(st,6)])}</button>
     {r.status==="COLLECTED"&&<button type="button" className={pages.chip} onClick={()=>openOrder(s(r.orderId),{reject:true})}>{say("Reject","Rejeter")}</button>}</div>]}/>;})
   :<EmptyLine>{say("Nothing here.","Rien ici.")}</EmptyLine>}
  {!!orders.hidden&&<OlderHidden count={orders.hidden}/>}
  {orders.failed&&orders.rows&&<StaleLine reload={()=>void orders.load()}/>}
 </div>;
}

// ---------------- Worklist ----------------
/** The service lists the samples on the bench; every one of them is shown, also while another sample of its order is awaited. */
const BENCH_CHIPS:Chip[]=[{key:"all",en:"All",fr:"Tout",match:()=>true},{key:"enter",en:"To enter",fr:"À saisir",match:r=>rowStep(r)==="enter"},
 {key:"validate",en:"To validate",fr:"À valider",match:r=>rowStep(r)==="validate"},{key:"stat",en:"STAT and urgent",fr:"STAT et urgents",match:r=>s(r.priority)!=="ROUTINE"}];
export function Worklist(){
 const {lang}=useLab();const say=L(lang);const {openOrder,changed}=useSteps();const find=useFind();
 const bench=useLabList("worklist","specimens");const testNames=useTestNames();
 const person=usePeople(bench.rows??[]);
 const [chip,setChip]=useState("all");
 useEffect(()=>{if(changed)void bench.load();},[changed]);// eslint-disable-line react-hooks/exhaustive-deps
 const list=(bench.rows??[]).filter(BENCH_CHIPS.find(c=>c.key===chip)!.match).filter(r=>{const p=person(r.patientId);return find.finds(p.name,p.sub,testNames(r.testCodes),r.accessionNo);}).sort((a,b)=>urgent(a,b,"receivedAt"));
 return <div className={pages.page}>
  <LabHeadMore items={[find.item]}/>
  <div className={pages.bar}>{BENCH_CHIPS.map(c=><button key={c.key} type="button" className={pages.chip} style={c.key==="stat"&&chip!==c.key?{borderColor:"var(--danger)",color:"var(--danger)"}:undefined} aria-pressed={chip===c.key} onClick={()=>setChip(c.key)}>{say(c.en,c.fr)} ({bench.rows?bench.rows.filter(c.match).length:"—"})</button>)}
   <span className={pages.spacer}/><PrintWorklist list={bench} className={pages.chip}/></div>
  {find.field}
  <Flow now={3}/>
  {!bench.rows?<ReadLine failed={bench.failed} reload={()=>void bench.load()}/>
   :list.length?list.map(r=><Row5 key={s(r.specimenId)} urgent={urgentPriority(r.priority)} c="250px 1fr 100px 120px 190px" cells={[
    <Who key="w" patientId={r.patientId} {...person(r.patientId)}/>,
    <><b>{testNames(r.testCodes)}</b><small>{[plainCode(s(r.specimenTypeCode),lang),s(r.accessionNo)].filter(Boolean).join(" · ")||"—"} · {r.requestedAt?say("requested","demandé"):say("received","reçu")} {when(r.requestedAt??r.receivedAt)}</small></>,<Priority code={r.priority}/>,<Stage status={rowStep(r)==="validate"?"PROCESSED":"RECEIVED"}/>,
    <button key="n" type="button" className={pages.chip+" "+pages.chipPrimary} onClick={()=>openOrder(s(r.orderId),{bench:true})}>{rowStep(r)==="validate"?say("Validate","Valider"):say("Enter result","Saisir le résultat")}</button>]}/>)
   :<EmptyLine>{say("Nothing here.","Rien ici.")}</EmptyLine>}
  {bench.failed&&bench.rows&&<StaleLine reload={()=>void bench.load()}/>}
 </div>;
}

// ---------------- the side panels ----------------
function Ident({patientId,detail,priority}:{patientId:unknown;detail:string;priority?:unknown}){
 const name=usePatientLabel(patientId);
 return <div className={f.m+" "+f.f} style={{gap:10}}><span className={f.av} aria-hidden="true">{initials(name)}</span><div style={{flex:1}}><b>{name}</b><small>{recordNumber(s(patientId))} · {detail}</small></div>{priority!==undefined&&<Priority code={priority}/>}</div>;
}
function W({tone,icon,children}:{tone:"r"|"y"|"k"|"b";icon:ReactNode;children:ReactNode}){return <div className={pages.w+" "+(tone==="r"?f.wr:tone==="y"?f.wy:tone==="k"?f.wk:"")}>{icon}<span>{children}</span></div>;}
function Act({primary,onClick,off,children}:{primary?:boolean;onClick?:()=>void;off?:boolean;children:ReactNode}){
 const {busy}=useLab();return <button type="button" className={pages.chip+(primary?" "+pages.chipPrimary:"")} disabled={busy||off} onClick={onClick}>{children}</button>;
}
/** What went wrong. Waiting for the cashier is no fault: it is a notice. */
function Problem({text}:{text:string}){if(isPaymentWait(text))return <div role="status"><W tone="y" icon={<Banknote aria-hidden="true"/>}>{text}</W></div>;return text?<p className={f.err} role="alert">{text}</p>:null;}
/** The service refused because of the folded time (a computer clock that is wrong): the field is opened, so it can be corrected. */
const refusedFor=(problem:string,words:string|undefined)=>!!words&&problem.includes(words);
/** The sheet a request or a result is copied from after a power cut; it can be taken away again. */
function PaperKept({line,onClear}:{line:string;onClear:()=>void}){
 const {lang}=useLab();return <div className={f.m} role="status"><small>{line}</small><div className={f.acts}><Act onClick={onClear}><X aria-hidden="true"/>{L(lang)("Not from paper","Pas depuis le papier")}</Act></div></div>;
}
const ver=(x:Row|undefined)=>Number.isSafeInteger(x?.version)?{expectedVersion:x!.version as number}:{};

const NEXT_STEPS:[string,LucideIcon,"chart"|"prescribe"|"orderImaging"|"writeNote"|"schedule"][]=[["M05-S01",UserRound,"chart"],["M08-S03",PillIcon,"prescribe"],["M12-S02",ScanLine,"orderImaging"],["M05-S02",NotebookPen,"writeNote"],["M02-S02",CalendarPlus,"schedule"]];
/** The next clinical step for the same patient. The patient and visit go in memory, never in the address; the receiving page checks the right again. */
function NextSteps({patientId,encounterId}:{patientId:unknown;encounterId?:unknown}){
 const {t}=useLab();const {openRegister}=useSteps();const {office,next}=useLabViewer();const mayOrder=useMayOrderLab();
 const patient=s(patientId).toLowerCase(),visit=s(encounterId).toLowerCase(),who={patient,encounter:uuid.test(visit)?visit:null};
 if(!office||!uuid.test(patient))return null;
 const carry=(event:ReactMouseEvent,target:string)=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  handOffActivePatient({...who,target});
 };
 return <><b>{t.followUp}</b><div className={f.acts}>
  {mayOrder&&<Act onClick={()=>openRegister(who)}><FlaskConical aria-hidden="true"/>{t.orderLab}</Act>}
  {NEXT_STEPS.filter(([target])=>next.includes(target)).map(([target,Icon,word])=><Link key={target} className={pages.chip} href={screenPath(target)} onClick={e=>carry(e,target)}><Icon aria-hidden="true"/>{t[word]}</Link>)}</div></>;
}
/** The order's own record page: every step, person and report version. The laboratory reads the same order in this panel. */
function OrderRecord({id}:{id:unknown}){
 const {lang}=useLab();const {office}=useLabViewer();
 return office?<RecordLink href={recordPath("labOrder",s(id))} label={DETAIL_TEXT[lang].openRecord}/>:null;
}
/** Cancelling a request before its sample is taken. Collect has the drawn button of its own, so this one serves who does not get that form; a collected sample is rejected, not cancelled. */
function CancelOrder({order}:{order:Row}){
 const {lang,t,post,confirm}=useLab();const say=L(lang);const {toast,close}=useSteps();const testNames=useTestNames();const patient=usePatientLabel(order.patientId);
 const [asking,setAsking]=useState(false),[why,setWhy]=useState(""),[err,setErr]=useState("");
 const cancel=async()=>{
  const code=asCode(why);if(!reason.test(code))return setErr(t.needReason);
  setErr("");
  if(!await confirm({title:t.cancelOrder,message:patient+" · "+testNames(order.tests??order.testCodes)+" · "+why.trim(),confirmLabel:t.cancelOrder}))return;
  if(await post("orders/"+s(order.orderId)+"/cancel",{reasonCode:code,...ver(order)})){toast(say("Order cancelled with reason","Demande annulée avec motif"));close();}
 };
 return <>{asking&&<><label htmlFor="lo-why">{t.cancelReason}</label><input id="lo-why" className={f.in} maxLength={64} autoComplete="off" value={why} onChange={e=>setWhy(e.target.value)}/><Problem text={err}/></>}
  <div className={f.acts}><Act onClick={()=>asking?void cancel():setAsking(true)}><X aria-hidden="true"/>{t.cancelOrder}</Act></div></>;
}
/** What follows the step of an order: entry again while nobody has validated, and for the other roles the record, the hospital forms and the next step. */
function OrderFoot({order,reports,enter}:{order:Row;reports:Row[];enter?:()=>void}){
 const {lang,t}=useLab();const say=L(lang);const {office}=useLabViewer();const mayOrder=useMayOrderLab();const id=s(order.orderId);
 const label=rows(order.specimens).length?labLabelPath(id):"",report=reports.length?labPrintPath(id):"";
 if(!office&&!enter)return null;
 return <>{office&&mayOrder&&order.status==="REQUESTED"&&<CancelOrder order={order}/>}
  <div className={f.acts}>
   {enter&&<Act onClick={enter}><Pencil aria-hidden="true"/>{say("Enter or correct results","Saisir ou corriger les résultats")}</Act>}
   <OrderRecord id={id}/>
   {office&&label&&<a className={pages.chip} href={label} target="_blank" rel="noopener"><Printer aria-hidden="true"/>{t.labelForm}</a>}
   {office&&report&&<a className={pages.chip} href={report} target="_blank" rel="noopener"><Printer aria-hidden="true"/>{t.printReport}</a>}</div>
  <NextSteps patientId={order.patientId} encounterId={order.encounterId}/></>;
}

/** The opened step gets the focus: its first field where something is written or ticked, otherwise its title, so no saving button is pressed by accident. */
function FocusStep({fields}:{fields:boolean}){
 useEffect(()=>{
  const title=document.getElementById("lab-step-title");if(!title)return;
  const first=fields?title.parentElement?.querySelector<HTMLElement>("input:not(:disabled):not([readonly]),select:not(:disabled),textarea:not(:disabled)"):null;
  title.tabIndex=-1;(first??title).focus();
 },[fields]);
 return null;
}
/** One order, on its step. The panel reads the order, its results and its reports from the service each time it opens. */
export function OrderPanel({id,problem,reject,correct,bench}:{id:string;problem:string;reject?:boolean;correct?:boolean;bench?:boolean}){
 const {lang,get,t}=useLab();const say=L(lang);const staff=useCurrentStaff();const {office}=useLabViewer();const may=useLabRights(true);const mayOrder=useMayOrderLab();
 const [order,setOrder]=useState<Row|null>(null),[results,setResults]=useState<Row[]>([]),[reports,setReports]=useState<Row[]>([]),[failed,setFailed]=useState(false),[entering,setEntering]=useState(false),[rejecting,setRejecting]=useState(false),[atBench,setAtBench]=useState(!!bench),[sendPart,setSendPart]=useState(false);
 const load=useCallback(async()=>{
  const [o,r,p]=await Promise.all([get<Row>("orders/"+id),get<{results:Row[]}>("orders/"+id+"/results"),get<{reports:Row[]}>("orders/"+id+"/reports",true)]);
  if(!o||s(o.orderId).toLowerCase()!==id||!r){setFailed(true);return;}
  setOrder(o);setResults(rows(r.results));setReports(rows(p?.reports));
 },[get,id]);
 useEffect(()=>{void load();},[load]);
 if(failed)return <><h3 id="lab-step-title">{say("Laboratory order","Demande de laboratoire")}</h3><W tone="r" icon={<AlertTriangle aria-hidden="true"/>}>{say("This order could not be read. Nothing was changed.","Cette demande n’a pas pu être lue. Rien n’a été modifié.")}</W>
  <div className={f.acts}><button type="button" className={pages.chip} onClick={()=>{setFailed(false);void load();}}><RefreshCw aria-hidden="true"/>{t.retry}</button></div></>;
 if(!order)return <><h3 id="lab-step-title">{say("Laboratory order","Demande de laboratoire")}</h3><p className={pages.empty} role="status">{say("Loading…","Chargement…")}</p></>;
 // A correction of a released report leaves the order VERIFIED, so the step is read from its results: an entered value waits for a second person
 // first; then, when the latest report does not carry every current value, the corrected report is released; only then is the report shown.
 const latest=reports[reports.length-1],entered=results.filter(r=>r.status==="ENTERED"),inReport=new Set(words(latest?.resultIds));
 // Another sample of this order may still be awaited while one is on the bench: opened from the worklist, the panel is about the one that arrived.
 const arrived=benchStep(order,results,staff),onBench=atBench&&!!arrived;
 const step:LabStep|"report"|"releaseCorrection"=onBench?arrived!:(order.status==="PROCESSED"||order.status==="VERIFIED")&&entered.length?(entered.every(r=>mineToCheck(r,staff))?"awaitVerify":"verify")
  :order.status==="VERIFIED"&&latest?(results.some(r=>r.status==="VERIFIED"&&!inReport.has(s(r.resultId)))?"releaseCorrection":"report")
  :labStepFor(order,results,staff);
 const props={order,results,reports,problem};
 const benchReject=(order.status==="RECEIVED"||order.status==="PROCESSED"||onBench)&&rows(order.specimens).some(x=>x.status==="RECEIVED"&&!results.some(r=>s(r.specimenId)===s(x.specimenId)&&(r.status==="VERIFIED"||r.status==="AMENDED")));
 // The row button "Reject" opens the form at once, also for the person who collected the sample: rejecting needs no second person.
 if((reject&&(step==="receive"||step==="awaitReceipt"))||(rejecting&&benchReject))return <><Receive {...props} direct/><FocusStep fields/></>;
 // While a result waits for the second person, a value may still be corrected or a missing one entered. The service refuses who may not.
 // Where lines may stay empty, the first verified line already completes the order: the rest can still be entered until the release.
 const mayEnter=mayAddLines(order,!!latest,step)&&may("lab:result_enter")||onBench&&step!=="enter"&&may("lab:result_enter");
 const foot=<OrderFoot order={order} reports={reports} enter={mayEnter&&!entering?()=>setEntering(true):undefined}/>;
 if(mayEnter&&entering)return <><Enter {...props} onReject={benchReject?()=>setRejecting(true):undefined}/>{foot}<FocusStep fields/></>;
 // Doctors and nurses open the same panel: a form the service would refuse them is not offered, they read where the order stands.
 // Verified values do not wait for a sample that is missing: they can go to the doctor now, the rest follows as a new version of the report.
 const part=may("lab:release")&&mayReleasePart(order,results,latest);
 if(part&&sendPart)return <>{latest?<ReleaseCorrection {...props}/>:<Release {...props}/>}{foot}<FocusStep fields={false}/></>;
 const wait=(title:string,now:number,text:string)=><Waiting {...props} title={title} now={now} text={text}/>;
 const panel=()=>{switch(step){
  case "accept":return may("lab:specimen")?<Accept {...props}/>:wait(say("Accept request","Accepter la demande"),0,say("The laboratory still has to accept this request.","Le laboratoire doit encore accepter cette demande."));
  case "collect":return may("lab:specimen")?<Collect {...props}/>:<>{wait(say("Collect sample","Prélever l’échantillon"),1,say("The sample still has to be taken by a nurse or the laboratory.","L’échantillon doit encore être prélevé par un infirmier ou le laboratoire."))}{mayOrder&&<><CloseSample order={order}/><CancelOrder order={order}/></>}</>;
  case "awaitReceipt":return <Waiting {...props} title={say("Receive sample","Réceptionner l’échantillon")} now={2} text={say("You collected this sample, so another member of the laboratory team must receive it.","Vous avez prélevé cet échantillon : un autre membre du laboratoire doit le réceptionner.")}/>;
  case "receive":return may("lab:specimen")?<Receive {...props}/>:wait(say("Receive sample","Réceptionner l’échantillon"),2,say("The laboratory still has to receive the sample.","Le laboratoire doit encore réceptionner l’échantillon."));
  case "enter":return !may("lab:result_enter")?wait(say("Enter result","Saisir le résultat"),3,say("The sample is in the laboratory. The result is not entered yet.","L’échantillon est au laboratoire. Le résultat n’est pas encore saisi.")):<Enter {...props} onReject={benchReject?()=>setRejecting(true):undefined}/>;
  case "awaitVerify":return <Waiting {...props} title={say("Validate result","Valider le résultat")} now={4} text={say("You entered or accepted these results, so another qualified person must validate them.","Vous avez saisi ou accepté ces résultats : une autre personne qualifiée doit les valider.")}/>;
  case "verify":return may("lab:verify")?<Validate {...props}/>:<Waiting {...props} title={say("Validate result","Valider le résultat")} now={4} text={say("The laboratory still has to validate these results.","Le laboratoire doit encore valider ces résultats.")}/>;
  case "release":case "releaseCorrection":return !may("lab:release")?<Waiting {...props} title={say("Release result","Libérer le résultat")} now={5} text={say("The laboratory still has to release this report.","Le laboratoire doit encore libérer ce compte rendu.")}/>
   :step==="release"?<Release {...props}/>:<ReleaseCorrection {...props}/>;
  case "report":return <Report {...props} correct={correct&&may("lab:amend")}/>;
  default:return <><h3 id="lab-step-title">{say("Laboratory order","Demande de laboratoire")}</h3><Ident patientId={order.patientId} detail={stateLabel(order.status,lang)}/><p className={pages.empty}>{say("There is nothing more to do on this order.","Il n’y a plus rien à faire sur cette demande.")}</p></>;
 }};
 // A verified result that names a notifiable disease asks whoever may report it (the doctor on this page). The laboratory's own jobs hold no such right.
 const naming=office?results.filter(r=>r.status==="VERIFIED").map(r=>({resultId:s(r.resultId),testCode:s(r.testCode),analyteCode:s(r.analyteCode),value:s(r.valueText)})).filter(maySuggest):[];
 return <>{part&&<div className={f.acts} data-release-part=""><Act onClick={()=>setSendPart(true)}><Send aria-hidden="true"/>{say("Release what is validated","Libérer ce qui est validé")}</Act></div>}
  {!!arrived&&!onBench&&<div className={f.acts}><Act onClick={()=>setAtBench(true)}><FlaskConical aria-hidden="true"/>{say("Results of the sample that has arrived","Résultats de l’échantillon déjà arrivé")}</Act></div>}
  {naming.length>0&&<ReportDisease lang={lang} patientId={s(order.patientId)} encounterId={s(order.encounterId)||null} results={naming} promptOnly box={f.m}/>}{panel()}{foot}<FocusStep key={step} fields={["collect","receive","enter"].includes(step)}/></>;
}
/** A value the reader entered, or accepted from an analyser: somebody else must validate it. The laboratory service and the database refuse it too. */
const mineToCheck=(r:Row,staff:string|null|undefined)=>r.ownValidationAllowed!==true&&byMe(r,staff);
function byMe(r:Row,staff:string|null|undefined){const me=(staff??"").toLowerCase();return !!me&&(s(r.enteredBy).toLowerCase()===me||s(r.acceptedBy).toLowerCase()===me);}
type P={order:Row;results:Row[];reports:Row[];problem:string};
function Head({title,now,order}:{title:string;now?:number;order:Row}){
 const testNames=useTestNames();
 return <><h3 id="lab-step-title">{title}</h3>{now!==undefined&&<Flow now={now}/>}<Ident patientId={order.patientId} detail={testNames(order.tests??order.testCodes)} priority={order.priority}/></>;
}
/** The step belongs to somebody else. A refusal is still said: when the second of several values is refused, the first is saved and the panel stands here.
 * A critical value is shown at once, marked as not validated: the nurses and doctors who were alerted open this panel to read it. */
function Waiting({order,results,title,now,text,problem}:P&{title:string;now:number;text:string}){
 const {lang}=useLab();const testNames=useTestNames();const urgentValues=results.filter(r=>r.status==="ENTERED"&&isCriticalValue(r));
 return <><Head title={title} now={now} order={order}/>
  {urgentValues.map(r=><div key={s(r.resultId)} className={f.m} data-critical-waiting><b className={pages.red}>{resultLine(r,testNames,lang)}<Flag r={r}/></b><small>{L(lang)("Critical value, not yet validated","Valeur critique, pas encore validée")}</small></div>)}
  <W tone="y" icon={<Users aria-hidden="true"/>}>{text}</W><Problem text={problem}/></>;}

/** What the doctor asked for at the bedside (fasting, time of day): read before the sample is taken. */
function CollectionNote({order}:{order:Row}){const {t}=useLab();return s(order.collectionConstraints)?<W tone="y" icon={<Info aria-hidden="true"/>}><b>{t.constraints}:</b> {s(order.collectionConstraints)}</W>:null;}
/** Reasons a laboratory gives when it returns a request to the doctor (POST orders/{id}/return, V860). */
const RETURN_WHY:[string,string,string][]=[["INCOMPLETE_REQUEST","Request incomplete","Demande incomplète"],["TEST_NOT_OFFERED","Test not offered here","Examen non réalisé ici"],["DUPLICATE_REQUEST","Duplicate request","Demande en double"],["WRONG_PATIENT_OR_TEST","Wrong patient or test","Mauvais patient ou examen"]];
const NEVER_HELD:[string,string]=[". Urgent and STAT are never held for payment.",". Les urgences et les STAT ne sont jamais retenues pour paiement."];
/** Drawn "Payment: cleared": what the order itself says, in the words of the list and of the nurse's samples (the state that also decides whether the
 * sample waits). Billing is asked apart only for an order that carries no state. */
export function PaymentLine({order}:{order:Row}){
 const {lang}=useLab();const say=L(lang);
 return paymentKind(order)?<W tone="b" icon={<Info aria-hidden="true"/>}>{say("Payment: ","Paiement : ")}{paymentWords(order,"lab",lang==="fr")}{say(...NEVER_HELD)}</W>:<PaymentAsked order={order}/>;
}
/** The cashier's state of the ordered tests, read from billing. Information only; a failed read is said, never shown as unpaid. */
function PaymentAsked({order}:{order:Row}){
 const {lang}=useLab();const say=L(lang);
 const [state,setState]=useState("loading");
 const items=(Array.isArray(order.itemIds)?order.itemIds:[]).map(s).join(",");
 useEffect(()=>{let live=true;setState("loading");
  void Promise.all(items.split(",").filter(Boolean).map(item=>billingCall<{paymentState:string}>("GET","lab-payment",{query:{item}}))).then(all=>{
   if(!live)return;
   if(!all.length||all.some(r=>!r.ok)){setState(all.some(r=>!r.ok&&r.status===403)?"denied":"failed");return;}
   const states=all.map(r=>r.ok?s(r.data?.paymentState):"");
   const clear=states.filter(x=>["PAID","NOTHING_DUE","INSURED","EXEMPT"].includes(x)).length;
   setState(clear===states.length?"cleared":clear||states.includes("PART_PAID")?"part":states.includes("UNPAID")?"unpaid":"uncharged");
  });
  return()=>{live=false;};},[items]);
 const words:Record<string,[string,string]>={loading:["reading…","lecture…"],cleared:["cleared","réglé"],part:["part paid","réglé en partie"],unpaid:["not paid yet","pas encore réglé"],
  uncharged:["not charged yet","pas encore facturé"],denied:["your account may not see it","votre compte ne peut pas le voir"],failed:["could not be read","n’a pas pu être lu"]};
 return <W tone="b" icon={<Info aria-hidden="true"/>}>{say("Payment: ","Paiement : ")}{say(...words[state]!)}{say(...NEVER_HELD)}</W>;
}
/** Step 1: accept the request, or return it to the doctor with a coded reason. */
function Accept({order,problem}:P){
 const {lang,post}=useLab();const say=L(lang);const {toast,close}=useSteps();const people=useStaffNames();
 const [returning,setReturning]=useState(false),[why,setWhy]=useState(""),[note,setNote]=useState(""),[err,setErr]=useState("");
 const giveBack=async()=>{
  if(!why)return setErr(say("Choose why the request goes back.","Choisissez pourquoi la demande est renvoyée."));
  if(note.trim()&&note.trim().length<3)return setErr(say("The note is too short.","La note est trop courte."));
  setErr("");
  if(await post("orders/"+s(order.orderId)+"/return",{reasonCode:why,...(note.trim()?{note:note.trim()}:{}),...ver(order)})){toast(say("Request returned to the doctor","Demande renvoyée au médecin"));close();}
 };
 return <><Head title={say("Accept request","Accepter la demande")} now={0} order={order}/>
  <div className={f.m}><b>{say("Requested by","Demandé par")} {s(order.outsideDoctorName)?s(order.outsideDoctorName)+" · "+s(order.outsideDoctorPhone):s(order.requestedByName)||staffName(people,s(order.orderingClinicianId)||null,lang)}</b><small>{when(order.requestedAt)}{s(order.indication)?" · “"+s(order.indication)+"”":""}</small></div>
  <CollectionNote order={order}/>
  <PaymentLine order={order}/>
  {returning&&<><label htmlFor="lr-why">{say("Why it goes back","Motif du renvoi")}</label><select id="lr-why" className={f.in} value={why} onChange={e=>setWhy(e.target.value)}><option value="">—</option>{RETURN_WHY.map(o=><option key={o[0]} value={o[0]}>{lang==="fr"?o[2]:o[1]}</option>)}</select>
   <label htmlFor="lr-note">{say("Note for the doctor","Note pour le médecin")}</label><input id="lr-note" className={f.in} maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/></>}
  <Problem text={err||problem}/>
  <div className={f.acts}><Act primary onClick={()=>void post("orders/"+s(order.orderId)+"/accept",{...ver(order)}).then(ok=>ok&&toast(say("Request accepted","Demande acceptée")))}><Check aria-hidden="true"/>{say("Accept","Accepter")}</Act>
   <Act onClick={()=>returning?void giveBack():setReturning(true)}><RefreshCw aria-hidden="true"/>{say("Return to doctor","Renvoyer au médecin")}</Act></div></>;
}

/** Why an awaited sample is closed (POST specimens/{id}/close, V1510). */
const CLOSE_WHY:[string,string,string][]=[["NOT_BROUGHT","Sample not brought","Échantillon non apporté"],["PATIENT_REFUSED","The patient refuses it","Le patient le refuse"],["PATIENT_LEFT","The patient has left","Le patient est parti"],["NOT_NEEDED","No longer needed","Plus nécessaire"],["OTHER_REASON","Other, see the note","Autre, voir la note"]];
/** A button that asks for a reason from a short list and a note before it sends. */
function WithReason({id,label,icon,reasons,ask,send}:{id:string;label:string;icon:ReactNode;reasons:[string,string,string][];ask:string;send:(reasonCode:string,note:string)=>void}){
 const {lang}=useLab();const say=L(lang);const [open,setOpen]=useState(false),[why,setWhy]=useState(""),[note,setNote]=useState(""),[err,setErr]=useState("");
 const go=()=>{
  if(!why)return setErr(say("Choose the reason.","Choisissez le motif."));
  if(note.trim()?note.trim().length<3:why==="OTHER_REASON")return setErr(say("Write the reason in the note.","Écrivez le motif dans la note."));
  setErr("");send(why,note.trim());
 };
 return <>{open&&<><label htmlFor={id+"-why"}>{ask}</label><select id={id+"-why"} className={f.in} value={why} onChange={e=>setWhy(e.target.value)}><option value="">—</option>{reasons.map(o=><option key={o[0]} value={o[0]}>{lang==="fr"?o[2]:o[1]}</option>)}</select>
   <label htmlFor={id+"-note"}>{say("Note for the doctor","Note pour le médecin")}</label><input id={id+"-note"} className={f.in} maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/><Problem text={err}/></>}
  <div className={f.acts}><Act onClick={()=>open?go():setOpen(true)}>{icon}{label}</Act></div></>;
}
/** One sample of the order will not come: its tests are closed with a reason, and the results of the other samples are not held any longer. */
function CloseSample({order,specimen}:{order:Row;specimen?:Row}){
 const {lang,post}=useLab();const say=L(lang);const {toast}=useSteps();const chosen=specimen??awaitedSpecimens(order)[0];
 if(!chosen||!mayCloseSample(order))return null;
 return <WithReason key={s(chosen.specimenId)} id="lc-close" icon={<X aria-hidden="true"/>} label={say("Sample will not come","L’échantillon ne viendra pas")+" · "+plainCode(s(chosen.specimenTypeCode),lang)} reasons={CLOSE_WHY}
  ask={say("Why the sample is closed","Motif de la clôture de l’échantillon")}
  send={(reasonCode,note)=>void post("specimens/"+s(chosen.specimenId)+"/close",{reasonCode,...(note?{note}:{}),...ver(chosen)}).then(ok=>ok&&toast(say("Sample closed, the doctor is told","Échantillon clos, le médecin est prévenu")))}/>;
}
/** An accepted request goes back to the doctor while nothing was taken from the patient. */
function ReturnAccepted({order}:{order:Row}){
 const {lang,post}=useLab();const say=L(lang);const {toast,close}=useSteps();
 if(order.status!=="ACCEPTED"||rows(order.specimens).some(x=>x.status!=="AWAITING_COLLECTION"))return null;
 return <WithReason id="lc-return" icon={<RefreshCw aria-hidden="true"/>} label={say("Return to doctor","Renvoyer au médecin")} reasons={RETURN_WHY} ask={say("Why it goes back","Motif du renvoi")}
  send={(reasonCode,note)=>void post("orders/"+s(order.orderId)+"/return",{reasonCode,...(note?{note}:{}),...ver(order)}).then(ok=>{if(ok){toast(say("Request returned to the doctor","Demande renvoyée au médecin"));close();}})}/>;
}

/** Step 2: collect the sample. At least two identity checks and the number read from the label are required, so the sample belongs to the patient in
 * front of the collector. */
function Collect({order,problem}:P){
 const {lang,t,get,post,confirm}=useLab();const say=L(lang);const {toast,close}=useSteps();const testNames=useTestNames();const patient=usePatientLabel(order.patientId);
 const waiting=awaitedSpecimens(order) as Row[];
 const [pick,setPick]=useState(s(waiting[0]?.specimenId));const chosen=waiting.find(x=>s(x.specimenId)===pick)??waiting[0];
 const [checks,setChecks]=useState<string[]>([]),[container,setContainer]=useState(""),[usual,setUsual]=useState(""),[at,setAt]=useState(nowLocal),[readback,setReadback]=useState("");
 // Cancelling a request is the right of those who may order it (lab:order); laboratory staff return a request to the doctor instead.
 const mayOrder=useMayOrderLab();
 const [cancelWhy,setCancelWhy]=useState(""),[cancelling,setCancelling]=useState(false),[err,setErr]=useState(""),[unpaidWhy,setUnpaidWhy]=useState("");
 const typeName=plainCode(s(chosen?.specimenTypeCode),lang)||"—";
 // The container the hospital wrote in its test list for these tests and this sample type is shown beside the field. It is never filled in: the person says which one was really used.
 const ordered=words(order.tests??order.testCodes).join(","),typeCode=s(chosen?.specimenTypeCode);
 useEffect(()=>{let live=true;setUsual("");
  void get<{versions:Row[]}>("config/TEST",true).then(r=>{if(!live)return;
   const codes=ordered.split(","),found=new Set(rows(r?.versions).filter(v=>v.status==="ACTIVE"&&codes.includes(s(v.testCode))&&s(v.specimenTypeCode)===typeCode).map(v=>s(v.containerText)));
   if(found.size===1)setUsual([...found][0]!);});
  return()=>{live=false;};},[get,ordered,typeCode]);
 const call=(callOutcome:"CALLED"|"NO_ANSWER")=>void post("orders/"+s(order.orderId)+"/call",{callOutcome,...ver(order)}).then(ok=>ok&&toast(callOutcome==="CALLED"?say("Patient called to the collection room","Patient appelé en salle de prélèvement"):say("Recorded: no answer","Enregistré : pas de réponse")));
 const submit=()=>{
  if(!chosen)return setErr(say("No sample waits for collection on this order.","Aucun échantillon n’attend de prélèvement sur cette demande."));
  if(checks.length<2)return setErr(say("Tick at least two identity checks.","Cochez au moins deux vérifications d’identité."));
  if(!asKeptCode(container))return setErr(say("Say which container you used, for example EDTA tube.","Indiquez le contenant utilisé, par exemple tube EDTA."));
  if(!fromLocal(at))return setErr(say("Give the collection time.","Indiquez l’heure du prélèvement."));
  if(!ACCESSION.test(readback.trim().toUpperCase())||readback.trim().toUpperCase()!==s(chosen.accessionNo))return setErr(say("Type the specimen number exactly as read from the label.","Saisissez le numéro d’échantillon exactement comme lu sur l’étiquette."));
  setErr("");
  void post("specimens/"+s(chosen.specimenId)+"/collect",{...(unpaidWhy.trim()?{paymentOverrideReason:unpaidWhy.trim()}:{}),identifiersVerified:checks,labelReadback:readback.trim().toUpperCase(),containerCode:asKeptCode(container),collectedAt:fromLocal(at),...ver(chosen)}).then(ok=>ok&&toast(say("Sample collected","Échantillon prélevé")));
 };
 const cancel=async()=>{
  const code=asCode(cancelWhy);if(!reason.test(code))return setErr(say("Give the reason for cancelling.","Indiquez le motif de l’annulation."));
  if(!await confirm({title:say("Cancel order","Annuler la demande"),message:patient+" · "+testNames(order.tests??order.testCodes)+" · "+cancelWhy.trim(),confirmLabel:say("Cancel order","Annuler la demande")}))return;
  if(await post("orders/"+s(order.orderId)+"/cancel",{reasonCode:code,...ver(order)})){toast(say("Order cancelled with reason","Demande annulée avec motif"));close();}
 };
 const label=()=>{if(chosen)printLabels([{accession:s(chosen.accessionNo),patient,recordNo:recordNumber(s(order.patientId)),tests:testNames(order.tests??order.testCodes),type:typeName,collectedAt:showTime(fromLocal(at)||new Date().toISOString()),lang,recollect:!!chosen.replacesSpecimenId}]);};
 return <><Head title={say("Collect sample","Prélever l’échantillon")} now={1} order={order}/>
  {order.status==="RECOLLECT_REQUIRED"&&<W tone="r" icon={<RefreshCw aria-hidden="true"/>}>{say("The earlier sample was rejected. Collect again.","L’échantillon précédent a été rejeté. Prélevez à nouveau.")}</W>}
  <CollectionNote order={order}/>
  <PaymentLine order={order}/>
  {/* Payment before the sample (V1249): the service decides again at that moment, so a payment made meanwhile is seen. */}
  {order.paymentHolds===true&&<><W tone="y" icon={<Banknote aria-hidden="true"/>}>{say(...PAYMENT_REFUSALS[paymentKind(order)==="price"?"payment_price_missing":"payment_required"])}</W>
   <label htmlFor="lc-unpaid">{say("Take it unpaid: write the reason","Prélever sans paiement : écrivez le motif")}</label><input id="lc-unpaid" className={f.in} maxLength={500} value={unpaidWhy} onChange={e=>{setUnpaidWhy(e.target.value);setErr("");}}/></>}
  {s(order.indication)&&<p className={pages.hint}>{t.indication}: {s(order.indication)}</p>}
  {waiting.length>1&&<><label htmlFor="lc-pick">{say("Sample","Échantillon")}</label><select id="lc-pick" className={f.in} value={pick} onChange={e=>setPick(e.target.value)}>{waiting.map(x=><option key={s(x.specimenId)} value={s(x.specimenId)}>{s(x.accessionNo)} · {plainCode(s(x.specimenTypeCode),lang)}</option>)}</select></>}
  <W tone="y" icon={<IdCard aria-hidden="true"/>}>{say("Check identity with the patient. Tick at least two.","Vérifiez l’identité avec le patient. Cochez-en au moins deux.")}</W>
  {IDENTITY.map((c,i)=><label key={c} className={f.check}><input type="checkbox" checked={checks.includes(c)} onChange={e=>setChecks(x=>e.target.checked?[...x,c]:x.filter(y=>y!==c))}/>{say(...([["Full name","Nom complet"],["Date of birth","Date de naissance"],["Hospital number","Numéro d’hôpital"],["National identity number","Numéro d’identité nationale"]] as [string,string][])[i])}</label>)}
  {/* The order says the type: one possible answer is shown, not asked. */}
  <div className={f.m} data-sample-type><small>{say("Sample type","Type d’échantillon")}</small><b>{typeName}</b></div>
  <label htmlFor="lc-cont">{say("Container used","Contenant utilisé")}</label><input id="lc-cont" className={f.in} list="lc-conts" maxLength={64} autoComplete="off" value={container} onChange={e=>setContainer(e.target.value)}/>{usual&&<div className={f.m}><small>{say("Asked by the test list","Demandé par la liste des analyses")}</small><b>{usual}</b></div>}<datalist id="lc-conts">{CONTAINERS.map(c=><option key={c[0]} value={say(...c)}/>)}</datalist>
  {chosen&&<div className={f.m+" "+f.code}><b aria-hidden="true">||||| || |||| |||</b><small>{s(chosen.accessionNo)} · {patient} · {typeName}</small></div>}
  <label htmlFor="lc-read">{say("Specimen number read from the label","Numéro d’échantillon lu sur l’étiquette")}</label><input id="lc-read" className={f.in} value={readback} autoComplete="off" spellCheck={false} onChange={e=>setReadback(e.target.value)}/>
  <MoreDetails lang={lang} show={!!err&&!fromLocal(at)||refusedFor(problem,t.errors.invalid_collection_time)} label={say("Collection time: ","Heure du prélèvement : ")+(fromLocal(at)?showTime(fromLocal(at)):"—")}>
   <label htmlFor="lc-at">{say("Collection time","Heure du prélèvement")}</label><DateInput id="lc-at" type="datetime-local" className={f.in} value={at} onChange={e=>setAt(e.target.value)}/></MoreDetails>
  {cancelling&&<><label htmlFor="lc-why">{say("Reason for cancelling","Motif de l’annulation")}</label><input id="lc-why" className={f.in} value={cancelWhy} onChange={e=>setCancelWhy(e.target.value)}/></>}
  <Problem text={err||problem}/>
  <div className={f.acts}>
   <Act off={!canCallPatient(order)} onClick={()=>call("CALLED")}><Phone aria-hidden="true"/>{say("Call patient","Appeler le patient")}</Act>
   <Act off={!order.lastCalledAt} onClick={()=>call("NO_ANSWER")}><PhoneMissed aria-hidden="true"/>{say("No answer","Pas de réponse")}</Act>
   {mayOrder&&<Act onClick={()=>cancelling?void cancel():setCancelling(true)}><X aria-hidden="true"/>{say("Cancel order","Annuler la demande")}</Act>}
   <Act off={!chosen} onClick={label}><Printer aria-hidden="true"/>{say("Print label","Imprimer l’étiquette")}</Act>
   <Act primary onClick={submit}><Check aria-hidden="true"/>{say("Collected","Prélevé")}</Act></div>
  <CloseSample order={order} specimen={chosen}/><ReturnAccepted order={order}/></>;
}

/** Step 3: receive the sample at the bench, or reject it with a reason so that it is collected again. The label number must match. */
function Receive({order,problem,direct=false}:P&{direct?:boolean}){
 const {lang,t,post,get}=useLab();const say=L(lang);const {toast,close}=useSteps();
 // A sample found clotted or too small on the bench can still be rejected, until one of its values is validated.
 const collected=rows(order.specimens).filter(x=>x.status==="COLLECTED"&&(direct||order.mayReceiveOwn===true||x.collectedByMe!==true)||direct&&x.status==="RECEIVED");
 const [pick,setPick]=useState("");const chosen=collected.find(x=>s(x.specimenId)===pick)??collected[0];
 const [checks,setChecks]=useState([false,false,false]),[readback,setReadback]=useState(""),[rejecting,setRejecting]=useState(direct),[why,setWhy]=useState(""),[note,setNote]=useState(""),[err,setErr]=useState("");
 const [reasons,setReasons]=useState<Row[]|null>(null),[reasonsFailed,setReasonsFailed]=useState(false);
 // A list that could not be read is not "no reason is set": it says so and can be asked for again.
 useEffect(()=>{if(rejecting&&!reasons&&!reasonsFailed)void get<{versions:Row[]}>("config/REJECTION_REASON",true).then(r=>{if(r&&Array.isArray(r.versions))setReasons(rows(r.versions).filter(v=>v.status==="ACTIVE"));else setReasonsFailed(true);});},[rejecting,reasons,reasonsFailed,get]);
 const receive=()=>{
  if(!chosen)return;
  if(!checks.every(Boolean))return setErr(say("Tick each check, or reject the sample.","Cochez chaque vérification, ou rejetez l’échantillon."));
  if(readback.trim().toUpperCase()!==s(chosen.accessionNo))return setErr(say("Type the specimen number exactly as read from the label.","Saisissez le numéro d’échantillon exactement comme lu sur l’étiquette."));
  setErr("");void post("specimens/"+s(chosen.specimenId)+"/receive",{labelReadback:readback.trim().toUpperCase(),conditionAcceptable:true,...ver(chosen)}).then(ok=>ok&&toast(say("Sample received","Échantillon réceptionné")));
 };
 const reject=()=>{
  if(!chosen)return;if(!why)return setErr(say("Choose the reason.","Choisissez le motif."));
  setErr("");void post("specimens/"+s(chosen.specimenId)+"/reject",{reasonCode:why,...(note.trim()?{note:note.trim()}:{}),...ver(chosen)}).then(ok=>{if(ok){toast(say("Sample rejected, to be collected again","Échantillon rejeté, à prélever à nouveau"));if(direct)close();}});
 };
 return <><Head title={rejecting?say("Reject sample","Rejeter l’échantillon"):say("Receive sample","Réceptionner l’échantillon")} now={rejecting?undefined:2} order={order}/>
  {collected.length>1&&<><label htmlFor="lr-pick">{say("Sample","Échantillon")}</label><select id="lr-pick" className={f.in} value={s(chosen?.specimenId)} onChange={e=>setPick(e.target.value)}>{collected.map(x=><option key={s(x.specimenId)} value={s(x.specimenId)}>{s(x.accessionNo)} · {plainCode(s(x.specimenTypeCode),lang)}</option>)}</select></>}
  {chosen?<div className={f.m}><b>{s(chosen.accessionNo)} · {plainCode(s(chosen.specimenTypeCode),lang)}</b><small>{say("Collected by","Prélevé par")} {s(chosen.collectedByName)||"—"} · {when(chosen.collectedAt)}</small></div>:<p className={pages.empty}>{say("No sample waits for receipt here.","Aucun échantillon n’attend de réception ici.")}</p>}
  {!rejecting?<>
   {order.mayReceiveOwn!==true&&<W tone="y" icon={<Users aria-hidden="true"/>}>{say("A second person receives what someone else collected.","Une seconde personne réceptionne ce qu’une autre a prélevé.")}</W>}
   {([["Label matches the request","L’étiquette correspond à la demande"],["Enough volume","Volume suffisant"],["No clot or haemolysis","Ni caillot ni hémolyse"]] as [string,string][]).map(([en,fr],i)=><label key={en} className={f.check}><input type="checkbox" checked={checks[i]} onChange={e=>setChecks(x=>x.map((v,k)=>k===i?e.target.checked:v))}/>{say(en,fr)}</label>)}
   <label htmlFor="lr-read">{say("Specimen number read from the label","Numéro d’échantillon lu sur l’étiquette")}</label><input id="lr-read" className={f.in} value={readback} autoComplete="off" spellCheck={false} onChange={e=>setReadback(e.target.value)}/>
   <Problem text={err||problem}/>
   <div className={f.acts}><Act primary off={!chosen} onClick={receive}><Check aria-hidden="true"/>{say("Record receipt","Enregistrer la réception")}</Act><Act off={!chosen} onClick={()=>{setRejecting(true);setErr("");}}><X aria-hidden="true"/>{say("Reject sample","Rejeter l’échantillon")}</Act></div>
  </>:<>
   <label htmlFor="lr-why">{say("Reason","Motif")}</label><select id="lr-why" className={f.in} value={why} onChange={e=>setWhy(e.target.value)}><option value="">{reasons?say("Choose…","Choisir…"):reasonsFailed?t.listFailedTitle:say("Loading…","Chargement…")}</option>{(reasons??[]).map(r=><option key={s(r.reasonCode)} value={s(r.reasonCode)}>{s(r.display)||plainCode(s(r.reasonCode),lang)}</option>)}</select>
   {reasonsFailed&&<div className={f.acts}><p className={f.err} role="alert">{say("The rejection reasons could not be read.","Les motifs de rejet n’ont pas pu être lus.")}</p><button type="button" className={pages.chip} onClick={()=>setReasonsFailed(false)}><RefreshCw aria-hidden="true"/>{t.retry}</button></div>}
   {reasons&&!reasons.length&&<div className={f.acts}><p className={f.err}>{t.noReasons}</p><Link className={pages.chip} href={LAB_PAGE_ROUTES.catalog+"?tab=reasons"}><Settings aria-hidden="true"/>{LAB_PAGE_TEXT[lang].title.catalog}</Link></div>}
   <label htmlFor="lr-note">{say("Note","Note")}</label><input id="lr-note" className={f.in} value={note} onChange={e=>setNote(e.target.value)}/>
   <W tone="y" icon={<RefreshCw aria-hidden="true"/>}>{say("The sample goes back to “Collect again” and the doctor is told.","L’échantillon repasse à « Prélever à nouveau » et le médecin est prévenu.")}</W>
   <Problem text={err||problem}/>
   <div className={f.acts}><Act primary off={!!reasons&&!reasons.length} onClick={reject}><X aria-hidden="true"/>{say("Reject","Rejeter")}</Act></div>
  </>}</>;
}

type Line={key:string;test:string;analyte:string;current?:Row};
function useLines(order:Row,results:Row[],specimen:string){
 return rows(order.panels).flatMap(p=>words(p.requiredAnalytes).map((analyte):Line=>{const test=s(p.testCode);
  const mine=results.filter(r=>s(r.specimenId)===specimen&&s(r.testCode)===test&&s(r.analyteCode)===analyte);
  return {key:test+"|"+analyte,test,analyte,current:[...mine].reverse().find(r=>r.status==="ENTERED"||r.status==="VERIFIED")};}));
}
/** Step 4: enter the results of one received sample. A saved value is sent again only when it was changed here. */
function Enter({order,results,problem,onReject}:P&{onReject?:()=>void}){
 const {lang,t,post,get,lineProblem,reload,notSavedText}=useLab();const say=L(lang);const {toast}=useSteps();const testNames=useTestNames();
 // Several samples can be on the bench for one order: the values belong to the one chosen here.
 const received=rows(order.specimens).filter(x=>x.status==="RECEIVED"),[pick,setPick]=useState("");
 const specimen=s((received.find(x=>s(x.specimenId)===pick)??received[0])?.specimenId);
 const lines=useLines(order,results,specimen);
 const [vals,setVals]=useState<Record<string,{value:string;unit:string}>>({}),[kind,setKind]=useState("QUANTITY"),[method,setMethod]=useState(""),[at,setAt]=useState(nowLocal),[err,setErr]=useState("");
 // A panel is sent line by line. The lines the service saved in this form, and why it refused one: the form is NOT drawn anew between them, so every
 // typed value stays; a second press sends only the lines not saved yet (each line keeps its own command id in post, so none is saved twice).
 const [saved,setSaved]=useState<Record<string,true>>({}),[lineErr,setLineErr]=useState<Record<string,string>>({});
 const sending=useRef(false),partly=useRef(false);
 // Closed with some lines saved and one refused: the lists behind are read again.
 useEffect(()=>()=>{if(partly.current)reload();},[reload]);
 const [sheet,setSheet]=useState("");// number of the paper sheet the values are copied from; the real time then stands in "Measured at"
 const [ranges,setRanges]=useState<Record<string,Row>>({}),[byGroup,setByGroup]=useState<Record<string,Row>>({}),[limits,setLimits]=useState<Set<string>|null>(null);
 const [analyzers,setAnalyzers]=useState<Row[]|null>(null),[analyzersFailed,setAnalyzersFailed]=useState(false),[analyzer,setAnalyzer]=useState(""),[qcWhy,setQcWhy]=useState("");
 // lab.manualEntryWhenQcFailed: a value typed by hand (Manual) while the control of an analyser has failed. The service decides for each test whether
 // that analyser runs it and what the hospital asks (nothing, a reason, or no entry): the reason is offered here and a refusal names its line.
 const controlFailed=!analyzer&&(analyzers??[]).some(a=>a.qcFailed===true);
 useEffect(()=>{void get<{analyzers:Row[]}>("analyzers",true).then(r=>{setAnalyzers(r?rows(r.analyzers):[]);setAnalyzersFailed(!r);});},[get]);
 useEffect(()=>{void get<{versions:Row[]}>("config/REFERENCE_INTERVAL",true).then(r=>{const m:Record<string,Row>={};const some:Record<string,Row>={};for(const v of rows(r?.versions))if(v.status==="ACTIVE"){const k=s(v.testCode)+"|"+s(v.analyteCode);if(!populationText(v,"en"))m[k]=v;else some[k]??=v;}setRanges(m);setByGroup(some);});},[get]);
 // The lines with a critical limit in force. null: not read, so nothing is said about a missing limit.
 useEffect(()=>{void get<{versions:Row[]}>("config/CRITICAL_LIMIT",true).then(r=>setLimits(r?new Set(rows(r.versions).filter(v=>v.status==="ACTIVE").map(v=>s(v.testCode)+"|"+s(v.analyteCode))):null));},[get]);
 const val=(l:Line)=>vals[l.key]??{value:l.current&&l.current.status!=="VERIFIED"?rawValue(l.current):"",unit:s(l.current?.unit)||s((ranges[l.key]??byGroup[l.key])?.unit)};
 // What a line is sent with: the number with a decimal point and the unit without spaces; other kinds keep the words.
 const typed=(l:Line)=>{const v=val(l).value.trim(),n=kind==="QUANTITY"?readNumber(v):null;return n?.ok?n.value:v;};
 const submit=async()=>{
  // A value already saved is sent again only when the person changed it here: its text, its unit, or the type of a line they touched.
  const edited=(l:Line)=>!l.current||!!vals[l.key]&&(typed(l)!==rawValue(l.current)||kind!==s(l.current.valueKind)||kind==="QUANTITY"&&keptUnit(val(l).unit)!==s(l.current.unit));
  const todo=lines.filter(l=>l.current?.status!=="VERIFIED"&&!saved[l.key]&&val(l).value.trim()&&edited(l));
  const finish=()=>{partly.current=false;toast(say("Result saved, waiting for validation","Résultat enregistré, en attente de validation"));reload();};
  if(sending.current)return;
  if(!specimen)return setErr(say("No received sample on this order.","Aucun échantillon reçu sur cette demande."));
  // The refused line was emptied: what was saved before is all there is to save.
  if(!todo.length&&Object.keys(saved).length)return finish();
  if(!todo.length)return setErr(say("Type at least one result.","Saisissez au moins un résultat."));
  if(!fromLocal(at))return setErr(say("Give the time it was measured.","Indiquez l’heure de la mesure."));
  for(const l of kind==="QUANTITY"?todo:[]){const n=readNumber(val(l).value);if(n.ok)continue;
   const line=testNames(l.test)+" · "+plainCode(l.analyte,lang)+": ";
   return setErr(line+(n.why==="ambiguous"?say("“"+val(l).value.trim()+"” can be read in two ways. Write the thousands without a comma (1234), or the decimals with a point (1.234).","« "+val(l).value.trim()+" » peut se lire de deux façons. Écrivez les milliers sans virgule (1234), ou les décimales avec un point (1.234).")
    :say("write one number only, for example 5.4 or 5,4. For words, choose the result type Text.","écrivez un seul nombre, par exemple 5,4 ou 5.4. Pour des mots, choisissez le type de résultat Texte.")));}
  if(method.trim()&&!asKeptCode(method))return setErr(say("Write the method in a few words.","Écrivez la méthode en quelques mots."));
  if(kind==="QUANTITY"&&todo.some(l=>!keptUnit(val(l).unit)))return setErr(say("Give the unit of each number.","Indiquez l’unité de chaque nombre."));
  setErr("");setLineErr({});sending.current=true;const total=Object.keys(saved).length+todo.length;let done=total-todo.length;
  try{
  for(const l of todo){const v=val(l);
   const body={testCode:l.test,analyteCode:l.analyte,valueKind:kind,value:kind==="NOT_PERFORMED"?asCode(v.value):typed(l),observedAt:fromLocal(at),...(kind==="QUANTITY"?{unit:keptUnit(v.unit)}:{}),...(method.trim()?{methodCode:asKeptCode(method)}:{}),...(analyzer?{analyzerCode:analyzer}:{}),...(sheet?{paperSheet:sheet}:{}),...(controlFailed&&qcWhy.trim().length>=3?{manualQcReason:qcWhy.trim()}:{})};
   if(!await(l.current?post("results/"+s(l.current.resultId)+"/supersede",body,{line:true}):post("specimens/"+specimen+"/results",body,{line:true}))){
    // Refused: its words stand under this line, the saved lines are marked, and nothing typed is lost.
    setLineErr({[l.key]:lineProblem()||notSavedText()});partly.current=done>0;
    return setErr(done?say(`${done} of ${total} lines saved. One line was not saved: read the words under it, correct it and press again. Only the lines not saved yet are sent.`,`${done} lignes sur ${total} enregistrées. Une ligne n’a pas été enregistrée : lisez les mots sous cette ligne, corrigez-la et appuyez de nouveau. Seules les lignes non encore enregistrées sont envoyées.`)
     :say("Not saved: read the words under the marked line. What you typed is kept.","Non enregistré : lisez les mots sous la ligne marquée. Votre saisie est conservée."));
   }
   done++;setSaved(x=>({...x,[l.key]:true}));
  }
  }finally{sending.current=false;}
  finish();
 };
 const range=(l:Line)=>{const r=ranges[l.key];return r?s(r.lowerBound??"…")+"–"+s(r.upperBound??"…"):byGroup[l.key]?say("range by sex or age","intervalle selon le sexe ou l’âge"):say("range not set","intervalle non défini");};
 const noLimit=(l:Line)=>kind==="QUANTITY"&&limits!==null&&!limits.has(l.key);
 return <><Head title={say("Enter result","Saisir le résultat")} now={3} order={order}/>
  {received.length>1&&<><label htmlFor="le-pick">{say("Sample","Échantillon")}</label><select id="le-pick" className={f.in} value={specimen} onChange={e=>{setPick(e.target.value);setVals({});setSaved({});setLineErr({});}}>{received.map(x=><option key={s(x.specimenId)} value={s(x.specimenId)}>{s(x.accessionNo)} · {plainCode(s(x.specimenTypeCode),lang)}</option>)}</select></>}
  {lines.map(l=><div key={l.key}><label htmlFor={"le-"+l.key}>{testNames(l.test)} · {plainCode(l.analyte,lang)} {say("result","résultat")}{l.current&&<Flag r={l.current}/>}</label>
   <div className={f.f} style={{gap:8}}><input id={"le-"+l.key} className={f.in} value={val(l).value} disabled={l.current?.status==="VERIFIED"||saved[l.key]} aria-invalid={lineErr[l.key]?true:undefined} aria-describedby={lineErr[l.key]?"le-why-"+l.key:undefined} placeholder={kind==="QUANTITY"?range(l):""} onChange={e=>{setVals(x=>({...x,[l.key]:{...val(l),value:e.target.value}}));if(lineErr[l.key])setLineErr({});}}/>
    {kind==="QUANTITY"&&<input className={f.in} style={{width:120}} aria-label={say("Unit","Unité")} value={val(l).unit} disabled={l.current?.status==="VERIFIED"||saved[l.key]} onChange={e=>{setVals(x=>({...x,[l.key]:{...val(l),unit:e.target.value}}));if(lineErr[l.key])setLineErr({});}}/>}</div>
   {saved[l.key]&&<small role="status" data-line-saved=""><Check aria-hidden="true"/> {say("Saved, waiting for validation","Enregistré, en attente de validation")}</small>}
   {lineErr[l.key]&&<p id={"le-why-"+l.key} className={f.err} role="alert" data-line-refused="">{lineErr[l.key]}</p>}
   {noLimit(l)&&<small className={pages.red} data-no-critical-limit="">{say("No critical limit is set for this line: a dangerous value raises no alert.","Aucune limite critique n’est définie pour cette ligne : une valeur dangereuse ne déclenche aucune alerte.")}</small>}</div>)}
  {lines.some(noLimit)&&<div role="note"><W tone="r" icon={<AlertTriangle aria-hidden="true"/>}>{say("Lines marked in red have no critical limit. Medicuria will not warn about a dangerous value on them: tell the doctor yourself, and mark the result as critical when it is validated. The laboratory manager sets critical limits on the Test Catalog page.","Les lignes marquées en rouge n’ont pas de limite critique. Medicuria ne préviendra pas d’une valeur dangereuse sur ces lignes : prévenez le médecin vous-même, et marquez le résultat comme critique à la validation. Le responsable du laboratoire définit les limites critiques dans le Catalogue des analyses.")}</W></div>}
  {!lines.length&&<div className={f.acts}><p className={pages.empty}>{say("The tests of this order list no result line, so no result can be entered. Add the result lines to the test on the Test Catalog page; the laboratory manager approves them.","Les analyses de cette demande n’ont aucune ligne de résultat : aucun résultat ne peut être saisi. Ajoutez les lignes de résultat à l’analyse dans le Catalogue des analyses ; le responsable du laboratoire les approuve.")}</p><Link className={pages.chip} href={LAB_PAGE_ROUTES.catalog}><Settings aria-hidden="true"/>{LAB_PAGE_TEXT[lang].title.catalog}</Link></div>}
  <label htmlFor="le-an">{say("Analyser","Automate")}</label><select id="le-an" className={f.in} value={analyzer} disabled={analyzers===null} onChange={e=>setAnalyzer(e.target.value)}>
   <option value="">{analyzers===null?say("Loading…","Chargement…"):say("Manual","Manuel")}</option>
   {(analyzers??[]).map(a=><option key={s(a.analyzerId)||s(a.analyzerCode)} value={s(a.analyzerCode)}>{s(a.display)} ({s(a.analyzerCode)}){a.qcFailed===true?" · "+t.analyzerQcFailed:a.status==="OUT_OF_SERVICE"?" · "+t.analyzerOut:""}</option>)}</select>
  {analyzers!==null&&!analyzers.length&&<p className={pages.hint}>{analyzersFailed?say("The analysers could not be read. Choose Manual, or close and open this order again to choose one.","Les automates n’ont pas pu être lus. Choisissez Manuel, ou fermez puis rouvrez cette demande pour en choisir un."):say("No analyser is registered yet. Register one on the Equipment page, or choose Manual.","Aucun automate n’est encore enregistré. Enregistrez-en un sur la page Équipements, ou choisissez Manuel.")}</p>}
  {controlFailed&&<div data-manual-qc=""><label htmlFor="le-qc">{say("Why this is typed by hand although a control has failed","Pourquoi ce résultat est saisi à la main alors qu’un contrôle a échoué")}</label>
   <input id="le-qc" className={f.in} maxLength={300} autoComplete="off" value={qcWhy} onChange={e=>setQcWhy(e.target.value)} aria-describedby="le-qc-hint"/>
   <p id="le-qc-hint" className={pages.hint}>{say("The control of an analyser has failed. For a test that analyser runs, the hospital may ask for this reason (3 to 300 characters) and for another person to validate, or refuse the entry until a control passes. The validator reads the reason.","Le contrôle d’un automate a échoué. Pour une analyse réalisée par cet automate, l’hôpital peut demander ce motif (3 à 300 caractères) et une autre personne pour la validation, ou refuser la saisie jusqu’à ce qu’un contrôle réussisse. Le validateur lit le motif.")}</p></div>}
  <label htmlFor="le-kind">{say("Result type","Type de résultat")}</label><select id="le-kind" className={f.in} value={kind} onChange={e=>setKind(e.target.value)}><option value="QUANTITY">{say("Number","Nombre")}</option><option value="TEXT">{say("Text","Texte")}</option><option value="NOT_PERFORMED">{say("Not done (give reason)","Non réalisé (motif)")}</option></select>
  {/* The time is now, the method and the paper sheet are rarely needed: one press away. */}
  <MoreDetails lang={lang} show={!!err&&(!!method.trim()&&!asKeptCode(method)||!fromLocal(at))||refusedFor(problem,t.errors.invalid_observed_time)}>
  <label htmlFor="le-m">{say("Method","Méthode")}</label><input id="le-m" className={f.in} value={method} placeholder={say("optional","facultatif")} onChange={e=>setMethod(e.target.value)}/>
  <label htmlFor="le-at">{say("Measured at","Mesuré à")}</label><DateInput id="le-at" type="datetime-local" className={f.in} value={at} onChange={e=>setAt(e.target.value)}/>
  {sheet?<PaperKept line={paperLine(sheet,at,lang)} onClear={()=>setSheet("")}/>:<PaperSheetLine beside lang={lang} onAdd={(_line,real,no)=>{setSheet(no);setAt(toLocal(real));}}/>}
  </MoreDetails>
  <Problem text={err||problem}/>
  <div className={f.acts}><Act primary onClick={()=>void submit()}><Send aria-hidden="true"/>{say("Submit for verification","Envoyer pour vérification")}</Act>
   {onReject&&<Act onClick={onReject}><X aria-hidden="true"/>{say("Reject sample","Rejeter l’échantillon")}</Act>}</div></>;
}

/** The stored value: the results reads give valueNumeric or valueText by kind; the critical list gives one text, value. */
export function rawValue(r:Row){return s(r.value??(r.valueKind==="QUANTITY"?r.valueNumeric:r.valueText)??r.valueNumeric);}
/** The value as a person reads it, with its unit. A test that was not done shows its reason in words. */
export function valueWords(r:Row,lang:Lang){
 if(r.valueKind==="NOT_PERFORMED")return L(lang)("Not done","Non réalisé")+(rawValue(r)?" ("+plainCode(rawValue(r),lang)+")":"");
 return [rawValue(r),s(r.unit)].filter(Boolean).join(" ")||"—";
}
export function resultLine(r:Row,testNames:(c:unknown)=>string,lang:Lang){return [testNames(r.testCode),plainCode(s(r.analyteCode),lang)+":",valueWords(r,lang)].join(" ");}
const rangeText=(r:Row,lang:Lang)=>r.referenceLower!=null||r.referenceUpper!=null?[s(r.referenceLower??"…")+"–"+s(r.referenceUpper??"…"),populationText(r,lang,["referenceSex","referenceAgeFromDays","referenceAgeToDays"])].filter(Boolean).join(" · "):"";
/** The reason of a correction in the drawn words; any other stored code is read as words. */
const amendWhy=(code:unknown,lang:Lang)=>{const x=AMEND.find(([en])=>asCode(en)===s(code));return x?L(lang)(x[0],x[1]):plainCode(s(code),lang);};
/** The service's judgement beside a value: critical in red, outside the normal range always marked with its letter. A number without a normal range says so. */
function Flag({r}:{r:Row}){
 const {lang}=useLab();const v=s(r.interpretation);
 if(!v||v==="NOT_EVALUATED")return r.valueKind==="QUANTITY"?<span data-no-range=""> · {L(lang)("No normal range is set for this patient","Aucun intervalle normal défini pour ce patient")}</span>:null;
 if(v.startsWith("CRITICAL"))return <span className={pages.red}> · {stateLabel(v,lang)}</span>;
 const letter=flagLetters(r);
 return letter?<> <span className={pages.pill+" "+pages.warn} data-outside-range={letter}>{letter} · {stateLabel(v,lang)}</span></>:<span> · {stateLabel(v,lang)}</span>;
}
/** Said to the person who validates or releases: no critical limit was compared with this value, so no critical alert follows. In the laboratory every
 * such line is red, also "no critical limit is set": a dangerous value then reaches the doctor only when the laboratory marks it. */
function CriticalGap({r}:{r:Row}){const {lang}=useLab();const g=criticalGap(r,lang,true);return g&&<small className={pages.red} data-critical-gap="">{g.words}</small>;}
/** The laboratory marks a result critical itself, with the reason: a result in words is never compared with a limit. The doctor is told at once. */
function MarkCritical({r}:{r:Row}){
 const {lang,post}=useLab();const say=L(lang);const {toast}=useSteps();const id="lv-crit-"+s(r.resultId);
 const [open,setOpen]=useState(false),[why,setWhy]=useState(""),[done,setDone]=useState(false);
 if(done||!canMarkCritical(r))return null;
 if(!open)return <div className={f.acts}><Act onClick={()=>setOpen(true)}><AlertTriangle aria-hidden="true"/>{say("Mark as critical","Marquer comme critique")}</Act></div>;
 return <><label htmlFor={id}>{say("Why it is critical","Pourquoi il est critique")}</label><input id={id} className={f.in} value={why} maxLength={300} autoComplete="off" onChange={e=>setWhy(e.target.value)}/>
  <div className={f.acts}><Act primary off={why.trim().length<2} onClick={()=>void post("results/"+s(r.resultId)+"/critical",{reason:why.trim()}).then(ok=>{if(ok){setDone(true);announceLabResults();toast(say("Marked critical. The doctor is told.","Marqué critique. Le médecin est prévenu."));}})}><AlertTriangle aria-hidden="true"/>{say("Tell the doctor","Prévenir le médecin")}</Act>
   <Act onClick={()=>setOpen(false)}><X aria-hidden="true"/>{say("Cancel","Annuler")}</Act></div></>;
}
/** Step 5: validate results, or send them back to the bench. Results the reader may not validate (mineToCheck) and analyser values nobody accepted yet
 * are left out. */
/** Why this person may not validate or release under the hospital's own choices (lab.validatorJobs, lab.resultReleaseRoles, m08.manager.mayValidate); "" when they may or when it
 * is not known. The service refuses it in any case: the button only stops offering what would be refused. */
function useReleaseBar():string{
 const {lang}=useLab(),say=L(lang),[set,setSet]=useState<Row|null>(null);
 useEffect(()=>{let live=true;void readLabSettings().then(r=>{if(live)setSet(r);});return()=>{live=false;};},[]);
 if(!set)return "";
 // Once the hospital picked jobs, they take the place of the choice between the supervisor and the technicians.
 if(Array.isArray(set.validatorJobs)&&set.validatorJobs.length)return set.readerMayRelease===false?say("In this hospital only the jobs picked in the laboratory settings validate and release results. Your job is not one of them, or the hospital does not let the laboratory manager validate.","Dans cet hôpital, seuls les postes choisis dans les paramètres du laboratoire valident et libèrent les résultats. Votre poste n’en fait pas partie, ou l’hôpital n’autorise pas le responsable du laboratoire à valider."):"";
 if(set.resultReleaseRoles==="SUPERVISOR_ONLY"&&set.readerIsSupervisor===false)return say("In this hospital only the laboratory supervisor validates and releases results.","Dans cet hôpital, seul le superviseur du laboratoire valide et libère les résultats.");
 return set.readerMayRelease===false?say("This hospital does not allow the laboratory manager to validate or release results. Another qualified person does it.","Cet hôpital n’autorise pas le responsable du laboratoire à valider ou à libérer les résultats. Une autre personne qualifiée le fait."):"";
}
function Validate({order,results,problem}:P){
 const bar=useReleaseBar();
 const {lang,post,get}=useLab();const say=L(lang);const {toast}=useSteps();const testNames=useTestNames();const staff=useCurrentStaff();const names=useStaffNames();
 const entered=results.filter(r=>r.status==="ENTERED");
 // What this person may send back, and what they may validate: never their own value, never an analyser value nobody accepted yet.
 // Beside other values a critical one is not ticked beforehand: the person reads it and ticks it.
 const [ticked,setTicked]=useState<Record<string,boolean>>({}),[bulk,setBulk]=useState(false);
 const theirs=entered.filter(r=>!mineToCheck(r,staff)),included=(r:Row)=>ticked[s(r.resultId)]??(theirs.length===1||!isCriticalValue(r)),chosen=theirs.filter(included),ready=chosen.filter(r=>r.acceptanceRequired!==true);
 // A person's own value is corrected, never returned to themselves.
 const others=chosen.filter(r=>!byMe(r,staff)),own=theirs.some(r=>byMe(r,staff));
 const [returning,setReturning]=useState(false),[why,setWhy]=useState(""),[err,setErr]=useState("");
 const verify=async(list:Row[])=>await verifyResults(post,list)===list.length;
 const back=async()=>{if(!why.trim())return setErr(say("Say what must be entered again.","Indiquez ce qui doit être ressaisi."));
  for(const r of others)if(!await post("results/"+s(r.resultId)+"/verifications",{decision:"RETURNED",note:why.trim()}))return;toast(say("Sent back to the bench","Renvoyé à la paillasse"));};
 if(bulk)return <VerifyAll problem={problem} onBack={()=>setBulk(false)}/>;
 return <><Head title={say("Validate result","Valider le résultat")} now={4} order={order}/>
  {entered.map(r=>{const old=r.amendsResultId?results.find(x=>s(x.resultId)===s(r.amendsResultId)):undefined;
   const before={valueKind:r.valueKind,valueNumeric:r.previousValueNumeric,valueText:r.previousValueText,unit:r.previousUnit};
   return <div key={s(r.resultId)} className={f.m}><b>{resultLine(r,testNames,lang)}<Flag r={r}/></b><CriticalGap r={r}/><MarkCritical r={r}/>
    {!!r.amendsResultId&&<small>{say("Correction of","Correction de")} {old?valueWords(old,lang):"—"} · {amendWhy(r.amendmentReasonCode,lang)}</small>}
    <small>{rangeText(r,lang)?say("Range","Intervalle")+" "+rangeText(r,lang)+" · ":""}{say("previous","précédent")}: {r.previousObservedAt?valueWords(before,lang)+" ("+when(r.previousObservedAt)+")":say("none","aucun")}</small>
    <small>{r.source==="INBOUND_SUBMISSION"?say("From the analyser","De l’automate")+" "+s(r.sourceSystem)+(r.acceptedBy?" · "+say("accepted by","accepté par")+" "+staffName(names,s(r.acceptedBy),lang):"")
     :say("Entered by","Saisi par")+" "+staffName(names,s(r.enteredBy),lang)} · {when(r.observedAt)}</small>
    {s(r.paperSheet)&&<small>{say("Copied from paper sheet","Recopié de la feuille papier")} {s(r.paperSheet)} · {say("typed","saisi")} {when(r.enteredAt)}</small>}
    {s(r.manualQcRule)&&<small className={pages.red} data-manual-qc-reason="">{say("Typed by hand while the control of analyser","Saisi à la main alors que le contrôle de l’automate")} {s(r.manualQcAnalyzerCode)} {say("had failed.","avait échoué.")} {s(r.manualQcReason)?say("Reason given:","Motif donné :")+" "+s(r.manualQcReason):say("No reason was asked.","Aucun motif n’était demandé.")}{r.manualQcRule==="REASON_AND_SECOND_PERSON"?" "+say("Another person than the one who typed it validates.","Une autre personne que celle qui l’a saisi valide."):""}</small>}
    {s(r.criticalToldTo)&&<small>{say("Critical value told to","Valeur critique signalée à")} {s(r.criticalToldTo)}</small>}
    {s(r.acceptanceNote)&&<small>{say("Comment","Commentaire")}: {s(r.acceptanceNote)}</small>}
    {r.acceptanceRequired===true?<small>{say("Not accepted yet. Accept it on the Analyser results page; it is then validated here.","Pas encore accepté. Acceptez-le sur la page Résultats des automates ; il est ensuite validé ici.")}</small>
     :mineToCheck(r,staff)&&<small>{say("You entered or accepted this one: another person validates it.","Vous avez saisi ou accepté celui-ci : une autre personne le valide.")}</small>}
    {/* Several values: each can be left out, so one is validated or returned without the others. */}
    {theirs.length>1&&theirs.includes(r)&&<label className={f.check}><input type="checkbox" checked={included(r)} onChange={e=>setTicked(x=>({...x,[s(r.resultId)]:e.target.checked}))}/>{isCriticalValue(r)?say("Critical: I have read this result","Critique : j’ai lu ce résultat"):say("Include this result","Inclure ce résultat")}</label>}</div>;})}
  <W tone="y" icon={<Users aria-hidden="true"/>}>{own?say("You entered this result yourself. This hospital allows one person to validate it; the report will say so.","Vous avez saisi ce résultat vous-même. Cet hôpital permet à une seule personne de le valider ; le compte rendu l’indiquera."):say("A second person validates.","Une seconde personne valide.")}</W>
  {returning&&<><label htmlFor="lv-why">{say("What must be entered again","Ce qui doit être ressaisi")}</label><input id="lv-why" className={f.in} value={why} onChange={e=>setWhy(e.target.value)}/></>}
  {bar&&<W tone="y" icon={<Users aria-hidden="true"/>}>{bar}</W>}
  <Problem text={err||problem}/>
  <div className={f.acts}><Act primary off={!ready.length||!!bar} onClick={()=>void verify(ready).then(ok=>ok&&toast(say("Result verified","Résultat vérifié")))}><ClipboardCheck aria-hidden="true"/>{say("Verify","Vérifier")}</Act>
   <Act off={!!bar} onClick={()=>setBulk(true)}><CircleCheck aria-hidden="true"/>{say("Verify all entered results","Vérifier tous les résultats saisis")}</Act>
   <Act off={!others.length} onClick={()=>returning?void back():setReturning(true)}><RefreshCw aria-hidden="true"/>{say("Return for re-entry","Renvoyer pour ressaisie")}</Act></div></>;
}
/** Validates results one after the other and stops at the first refusal. Returns how many were validated. */
async function verifyResults(post:(route:string,body:Record<string,unknown>)=>Promise<boolean>,list:Row[]){
 let done=0;for(const r of list){if(!await post("results/"+s(r.resultId)+"/verifications",{decision:"VERIFIED"}))break;done++;}
 if(done)announceLabResults();return done;
}
/** "Verify all entered results": the values of every patient are shown and each patient is ticked. Critical values and corrections are opened one by one. */
function VerifyAll({problem,onBack}:{problem:string;onBack:()=>void}){
 const {lang,get,post}=useLab();const say=L(lang);const {toast,openOrder}=useSteps();const testNames=useTestNames();const staff=useCurrentStaff();
 const [found,setFound]=useState<Row[]|null>(null),[failed,setFailed]=useState(false),[ticks,setTicks]=useState<string[]>([]);
 useEffect(()=>{let live=true;void (async()=>{
  const waiting=await get<{results:Row[]}>("results/pending");if(!waiting)return live&&setFailed(true);
  const patients=new Map(rows(waiting.results).filter(r=>r.status==="ENTERED").map(r=>[s(r.orderId),s(r.patientId)])),all:Row[]=[];
  // The order's own reading says who may validate each value; one that cannot be read stops here, so nothing is left out unsaid.
  for(const [id,patientId] of patients){const r=await get<{results:Row[]}>("orders/"+id+"/results");if(!live)return;if(!r)return setFailed(true);all.push(...rows(r.results).map(x=>({...x,orderId:id,patientId})));}
  if(live)setFound(all);})();return()=>{live=false;};},[get]);
 const plan=verifyAllPlan(found??[],r=>mineToCheck(r,staff)),person=usePeople(found??[]);
 const chosen=plan.patients.filter(p=>ticks.includes(p.patientId)),list=chosen.flatMap(p=>p.results);
 const send=async()=>{const done=await verifyResults(post,list);toast(done+" / "+list.length+" "+say("results verified","résultats vérifiés"));};
 return <><h3 id="lab-step-title">{say("Verify all entered results","Vérifier tous les résultats saisis")}</h3>
  {failed?<p className={f.err} role="alert">{say("The results waiting for validation could not be read.","Les résultats à valider n’ont pas pu être lus.")}</p>
   :!found?<p className={pages.empty} role="status">{say("Loading…","Chargement…")}</p>:<>
   <p className={pages.hint}>{say("Read the values of each patient, then tick the patient.","Lisez les valeurs de chaque patient, puis cochez le patient.")}</p>
   {plan.patients.map(p=>{const who=person(p.patientId);return <div key={p.patientId} className={f.m}><label className={f.check}><input type="checkbox" checked={ticks.includes(p.patientId)} onChange={e=>setTicks(x=>e.target.checked?[...x,p.patientId]:x.filter(y=>y!==p.patientId))}/><b>{who.name}</b> {who.sub}</label>
    {p.results.map(r=><div key={s(r.resultId)}>{resultLine(r,testNames,lang)}<Flag r={r}/><CriticalGap r={r}/></div>)}</div>;})}
   {!plan.patients.length&&<p className={pages.empty}>{say("No result can be verified here.","Aucun résultat ne peut être vérifié ici.")}</p>}
   {plan.alone.length>0&&<><W tone="r" icon={<AlertTriangle aria-hidden="true"/>}>{say("Critical values and corrections are verified one by one.","Les valeurs critiques et les corrections se vérifient une par une.")}</W>
    {plan.alone.map(r=><div key={s(r.resultId)} className={f.m+" "+f.f} style={{gap:10}}><div style={{flex:1}}><b>{person(r.patientId).name}</b><small>{resultLine(r,testNames,lang)}<Flag r={r}/></small></div><Act onClick={()=>{onBack();openOrder(s(r.orderId),{bench:true});}}>{say("Open","Ouvrir")}</Act></div>)}</>}</>}
  <Problem text={problem}/>
  <div className={f.acts}><Act primary off={!chosen.length} onClick={()=>void send()}><ClipboardCheck aria-hidden="true"/>{say("Verify the ticked patients","Vérifier les patients cochés")} ({chosen.length})</Act>
   <Act onClick={onBack}><X aria-hidden="true"/>{say("Back","Retour")}</Act></div></>;
}

/** Who closed a test, when and why, in words. */
const closedWhy=(x:Row,lang:Lang)=>[(o=>o?(lang==="fr"?o[2]:o[1]):x.reasonCode?plainCode(s(x.reasonCode),lang):"")(CLOSE_WHY.find(o=>o[0]===x.reasonCode)),s(x.note),s(x.closedByName),x.closedAt?when(x.closedAt):""].filter(Boolean).join(" · ");
function Release({order,results,problem}:P){
 const bar=useReleaseBar();
 const {lang,post}=useLab();const say=L(lang);const {toast}=useSteps();const testNames=useTestNames();const names=useStaffNames();
 const verified=results.filter(r=>r.status==="VERIFIED"),later=testsToFollow(order,results),shut=new Set(rows(order.closedTests).map(x=>s(x.testCode)));
 // A test whose sample is still missing is not an empty line of this report: it follows. A closed one is not measured any more.
 const empty=linesLeftEmpty(order).filter(l=>!later.includes(l.testCode)&&!shut.has(l.testCode));const [fixing,setFixing]=useState(false);
 if(fixing)return <Report order={order} results={results} reports={[]} problem={problem} correct/>;
 return <><Head title={say("Release result","Libérer le résultat")} now={5} order={order}/>
  {verified.map(r=><div key={s(r.resultId)} className={f.m}><b>{resultLine(r,testNames,lang)}<Flag r={r}/></b><CriticalGap r={r}/><MarkCritical r={r}/><small>{say("Validated by","Validé par")} {staffName(names,s(r.verifiedBy),lang)}</small></div>)}
  {empty.map(l=><div key={"n"+l.testCode+"|"+l.analyteCode} className={f.m}><b>{testNames(l.testCode)} {plainCode(l.analyteCode,lang)}: {say("Not reported","Non rendu")}</b></div>)}
  {later.length>0&&<W tone="y" icon={<Clock4 aria-hidden="true"/>}>{say("To follow in a new version of the report: ","À suivre dans une nouvelle version du compte rendu : ")}{testNames(later)}</W>}
  {rows(order.closedTests).map(x=><div key={"c"+s(x.testCode)} className={f.m}><b>{testNames(x.testCode)}: {x.closureKind==="OUTSIDE_RESULT"?say("answered by an outside laboratory","rendu par un laboratoire extérieur"):say("closed","clos")}</b><small>{closedWhy(x,lang)}</small></div>)}
  {empty.length>0&&<W tone="y" icon={<AlertTriangle aria-hidden="true"/>}>{say("Lines without a value go out as “Not reported”. Enter them first if they were measured.","Les lignes sans valeur partent comme « Non rendu ». Saisissez-les d’abord si elles ont été mesurées.")}</W>}
  <W tone="b" icon={<Send aria-hidden="true"/>}>{say("The doctor sees it at once. The patient sees it when the hospital allows it.","Le médecin le voit aussitôt. Le patient le voit quand l’hôpital le permet.")}</W>
  {bar&&<W tone="y" icon={<Users aria-hidden="true"/>}>{bar}</W>}
  <Problem text={problem}/>
  <div className={f.acts}><Act primary off={!verified.length||!!bar} onClick={()=>void post("orders/"+s(order.orderId)+"/report",{}).then(ok=>{if(ok){announceLabResults();toast(say("Released to the doctor","Libéré au médecin"));}})}><Send aria-hidden="true"/>{say("Release to doctor","Libérer au médecin")}</Act>
   <Act off={!verified.length} onClick={()=>setFixing(true)}><FileText aria-hidden="true"/>{say("Correct or withdraw","Corriger ou retirer")}</Act></div></>;
}

/**
 * Second half of a correction (drawing: the first report is kept, the new one is marked "Corrected" and the doctor is told). A second person has
 * validated the corrected value; this releases it as a new report version (POST reports/{id}/amendments), which sends the doctor's message.
 */
function ReleaseCorrection({order,results,reports,problem}:P){
 const bar=useReleaseBar();
 const {lang,post}=useLab();const say=L(lang);const {toast}=useSteps();const testNames=useTestNames();const names=useStaffNames();
 const latest=reports[reports.length-1],inReport=new Set(words(latest?.resultIds));
 const changed=results.filter(r=>r.status==="VERIFIED"&&!inReport.has(s(r.resultId)));
 // A line that was empty at the release and measured later corrects no earlier value: the new version says so.
 const why=s(changed.find(r=>r.amendmentReasonCode)?.amendmentReasonCode)||(changed.length?"LATE_RESULT":""),[note,setNote]=useState("");
 const release=()=>void post("reports/"+s(latest?.reportId)+"/amendments",{reasonCode:why,...(note.trim()?{note:note.trim()}:{})}).then(ok=>{if(ok){announceLabResults();toast(say("Corrected report released to the doctor","Compte rendu corrigé libéré au médecin"));}});
 return <><Head title={say("Release the corrected report","Libérer le compte rendu corrigé")} now={5} order={order}/>
  {changed.map(r=>{const old=results.find(x=>s(x.resultId)===s(r.amendsResultId));return <div key={s(r.resultId)} className={f.m}><b>{resultLine(r,testNames,lang)}<Flag r={r}/></b><CriticalGap r={r}/>
   <small>{r.amendsResultId?<>{say("Correction of","Correction de")} {old?valueWords(old,lang):"—"} · {amendWhy(r.amendmentReasonCode,lang)}</>:say("Not reported before, added now","Non rendu auparavant, ajouté maintenant")}</small>
   <small>{say("Validated by","Validé par")} {staffName(names,s(r.verifiedBy),lang)} · {when(r.verifiedAt)}</small></div>;})}
  <W tone="y" icon={<RefreshCw aria-hidden="true"/>}>{say("The first report is kept. The new one is marked “Corrected” and the doctor is told.","Le premier compte rendu est conservé. Le nouveau est marqué « Corrigé » et le médecin est prévenu.")}</W>
  <label htmlFor="la-note">{say("Note for the doctor (optional)","Note pour le médecin (facultatif)")}</label><input id="la-note" className={f.in} maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/>
  {bar&&<W tone="y" icon={<Users aria-hidden="true"/>}>{bar}</W>}
  <Problem text={problem}/>
  <div className={f.acts}><Act primary off={!latest||!why||!!bar} onClick={release}><Send aria-hidden="true"/>{say("Release to doctor","Libérer au médecin")}</Act></div></>;
}

const AMEND:[string,string][]=[["Wrong value typed","Valeur mal saisie"],["Repeated analysis","Analyse répétée"],["Wrong patient sample","Échantillon du mauvais patient"]];
/** The drawn flag of a value: H above the range, L below it, HH and LL beyond a critical limit. Read from the service's own judgement, never decided here. */
export function flagLetters(r:Row){
 const v=s(r.interpretation);
 if(v==="CRITICAL_HIGH")return "HH";if(v==="CRITICAL_LOW")return "LL";
 if(v!=="OUTSIDE_REFERENCE")return v==="HIGH"?"H":v==="LOW"?"L":"";
 const n=Number(r.valueNumeric);
 return r.referenceUpper!=null&&n>Number(r.referenceUpper)?"H":r.referenceLower!=null&&n<Number(r.referenceLower)?"L":"!";
}
type Paper={order:Row;results:Row[];report:Row;critical:Row[]|null;tests:Record<string,Row>;/** The name of a staff member. */person:(id:unknown)=>string;who?:PatientIdentity};
/** The A4 result report of the drawing (report()) for the one print preview, in English, in French or in both: patient block, results by test, comment, signatures. */
export function resultReportDoc(x:Paper):PrintDoc{return inBoth(reportIn("en",x),reportIn("fr",x));}
function reportIn(lang:Lang,{order,results,report,critical,tests,person,who}:Paper):PrintDoc{
 const say=L(lang);
 const used=new Set(results.map(r=>s(r.specimenId))),specimens=rows(order.specimens).filter(x=>used.has(s(x.specimenId)));
 const of=(k:string,show:(v:unknown)=>string)=>[...new Set(specimens.map(x=>show(x[k])).filter(Boolean))].join(", ")||"—";
 const time=(v:unknown)=>v?when(v):"",version=s(report.reportVersion)||"1",number=of("accessionNo",s);
 const facts:[string,string][]=[["Patient",who?.name??"—"],[say("Hospital number","Numéro d’hôpital"),recordNumber(s(order.patientId))],
  [say("Sex, age","Sexe, âge"),[sexLabel(who?.sex,lang),identityAge(who,lang)].filter(Boolean).join(", ")],[say("Visit","Visite"),s(order.requestingUnit)||"—"],
  [say("Requested by","Demandé par"),s(order.outsideDoctorName)||person(order.orderingClinicianId)],[say("Priority","Priorité"),order.priority==="STAT"?"STAT":stateLabel(order.priority,lang)],
  [say("Specimen","Échantillon"),of("specimenTypeCode",v=>plainCode(s(v),lang))],[say("Specimen number","Numéro d’échantillon"),number],
  [say("Requested","Demandé"),when(order.requestedAt)],[say("Collected","Prélevé"),of("collectedAt",time)],[say("Received","Reçu"),of("receivedAt",time)],[say("Released","Libéré"),when(report.releasedAt)]];
 const byTest=new Map<string,Row[]>();for(const r of results)byTest.set(s(r.testCode),[...(byTest.get(s(r.testCode))??[]),r]);
 // What was done about each critical value, from the critical list; a missing record is said, never passed over.
 const comments=results.filter(r=>s(r.interpretation).startsWith("CRITICAL")).map(r=>{
  const n=critical?.find(x=>s(x.resultId)===s(r.resultId)),what=say("Critical value","Valeur critique")+" "+plainCode(s(r.analyteCode),lang);
  return !n?what+say(": no call record could be read"," : aucun relevé d’appel n’a pu être lu")
   :n.acknowledgedAt?what+say(" told to "," signalée à ")+(s(n.outsideDoctorName)&&s(n.toldStaffId)===s(n.recipientId)?s(n.outsideDoctorName)+(s(n.acknowledgedBy)===s(n.recipientId)?" "+say("by","par")+" "+person(n.acknowledgedBy)+say(", who entered the paper request",", qui a saisi la demande papier"):""):person(n.toldStaffId??n.acknowledgedBy))+", "+when(n.acknowledgedAt)+(n.readBackConfirmed===true?say(", read back",", relue"):"")
   :what+say(": the doctor has not confirmed it yet"," : le médecin ne l’a pas encore confirmée");});
 if(report.amendsReportId)comments.unshift(say("Corrected report, it replaces version ","Compte rendu corrigé, il remplace la version ")+String(Number(version)-1)+" ("+amendWhy(report.amendmentReasonCode,lang)+(s(report.amendmentNote)?", "+s(report.amendmentNote):"")+")");
 const people=(k:string)=>[...new Set(results.map(r=>s(r[k])).filter(Boolean))].map(person).join(", ")||"—";
 // The heading of a test says its sample in both languages once, so a paper in both does not say the whole heading twice.
 const sample=(code:string)=>[...new Set([plainCode(code,"fr"),plainCode(code,"en")])].filter(Boolean).join(" / ");
 const lines:Cell[][]=[],groups:{before:number;label:string}[]=[];
 for(const [code,list] of byTest){
  const test=tests[code];
  groups.push({before:lines.length,label:[s(test?.display)||plainCode(code,lang),s(test?.terminologyCode)?((/:/.test(s(test?.terminologySystem))?"":s(test?.terminologySystem))+" "+s(test?.terminologyCode)).trim():"",sample(s(test?.specimenTypeCode))].filter(Boolean).join(" · ")});
  for(const r of list){
   const critical=s(r.interpretation).startsWith("CRITICAL"),flag=flagLetters(r),value=r.valueKind==="NOT_PERFORMED"?valueWords(r,lang):rawValue(r)||"—";
   lines.push([plainCode(s(r.analyteCode),lang),{text:value,strong:true,...(critical?{tone:"critical" as const}:{alert:!!flag})},flag?{text:flag,...(critical?{tone:"critical" as const}:{alert:true})}:null,s(r.unit),rangeText(r,lang)]);
  }
  for(const l of notReported(report).filter(l=>l.testCode===code))lines.push([plainCode(l.analyteCode,lang),emptyLineWord(l,lang),null,null,null]);
 }
 // Tests this version has no value of at all are named, so that nobody takes a part for the whole.
 for(const code of new Set(notReported(report).filter(l=>!byTest.has(l.testCode)).map(l=>l.testCode)))
  lines.push([{text:s(tests[code]?.display)||plainCode(code,lang),strong:true},emptyLineWord(notReported(report).find(l=>l.testCode===code)!,lang),null,null,null]);
 const alone=results.filter(r=>r.validatedBySamePerson===true).map(r=>plainCode(s(r.analyteCode),lang)).join(", ");
 return {kind:"document",paper:"A4",title:say("LABORATORY RESULT REPORT","COMPTE RENDU D’ANALYSES"),number:number+" · version "+version,date:when(report.releasedAt),subject:facts,
  sections:[{type:"table",columns:["Analyte",say("Result","Résultat"),say("Flag","Signal"),say("Unit","Unité"),say("Reference range","Intervalle de référence")],rows:lines,groups,
    note:say("H: above range · L: below range · HH or LL: critical value · !: outside the range. Ranges are those approved by this hospital's laboratory; one without a sex or an age is the same for every patient.","H : au-dessus de l’intervalle · L : au-dessous · HH ou LL : valeur critique · ! : hors intervalle. Les intervalles sont ceux approuvés par le laboratoire de cet hôpital ; un intervalle sans sexe ni âge est le même pour tous les patients.")},
   {type:"text",title:say("Comment","Commentaire"),text:comments.join(". ")||"—"},
   ...(alone?[{type:"text" as const,text:say("Entered and validated by the same person: ","Saisi et validé par la même personne : ")+alone}]:[])],
  signs:[{label:say("Entered by","Saisi par"),name:people("enteredBy"),at:"Signature ________________"},
   {label:say("Verified by","Vérifié par"),name:people("verifiedBy"),at:say("Signature and stamp","Signature et cachet")},
   {label:say("Released by","Libéré par"),name:person(report.releasedBy),at:when(report.releasedAt)}],
  record:{kind:"LAB_RESULT_REPORT",ref:s(report.reportId),version:Number(report.reportVersion)||1,title:"Laboratory result report"}};
}
/**
 * The drawn result report panel: the reported results, "Correct report", "Doctor: sign off" and "Print A4", which opens the A4 paper in the one print
 * preview with its language choice; the paper carries its copy number, QR and check code when it is printed.
 */
function Report({order,results,reports,problem,correct}:P&{correct?:boolean}){
 const {lang,t,post,get}=useLab();const say=L(lang);const {toast}=useSteps();const testNames=useTestNames();const names=useStaffNames();const staff=useCurrentStaff();const {office}=useLabViewer();
 const patientId=s(order.patientId).toLowerCase(),who=usePatientIdentities(uuid.test(patientId)?[patientId]:[])[patientId];
 const latest=reports[reports.length-1],inReport=new Set(words(latest?.resultIds));
 const verified=results.filter(r=>r.status==="VERIFIED"),reported=results.filter(r=>inReport.has(s(r.resultId)));
 const [critical,setCritical]=useState<Row[]|null>(null),[tests,setTests]=useState<Record<string,Row>>({});
 // The paper is made at the press: before both reads have answered it would say that no call record could be read, and lack the names of the tests.
 const [paperRead,setPaperRead]=useState(false);
 const may=useLabRights();
 const [fixing,setFixing]=useState(correct===true&&verified.length>0),[which,setWhich]=useState(s(verified[0]?.resultId)),[value,setValue]=useState(""),[newUnit,setNewUnit]=useState<string|null>(null),[withdraw,setWithdraw]=useState(false),[qcWhy,setQcWhy]=useState(""),[why,setWhy]=useState(""),[otherWhy,setOtherWhy]=useState(""),[signNote,setSignNote]=useState(""),[err,setErr]=useState("");
 useEffect(()=>{let live=true;
  // An older service has no list by order: the hospital's own list serves.
  const calls=get<{notifications:Row[]}>("orders/"+s(order.orderId)+"/critical",true).then(r=>r??get<{notifications:Row[]}>("critical",true)).then(r=>{if(live&&r)setCritical(rows(r.notifications));});
  const named=get<{versions:Row[]}>("config/TEST",true).then(r=>{if(live&&r)setTests(Object.fromEntries(rows(r.versions).filter(v=>v.status==="ACTIVE").map(v=>[s(v.testCode),v])));});
  void Promise.allSettled([calls,named]).then(()=>{if(live)setPaperRead(true);});
  return()=>{live=false;};},[get]);
 // Reading and signing the report is the act of a clinician who orders tests, first of all the one who asked; laboratory staff cannot do it for
 // them. A colleague on duty may sign from their own workspace. The service checks the right (lab:order) again and keeps one signature.
 const signedAt=s(latest?.acknowledgedAt),mine=!!staff&&s(order.orderingClinicianId).toLowerCase()===staff.toLowerCase(),maySign=mine||office;
 const signOff=()=>void post("reports/"+s(latest?.reportId)+"/acknowledge",signNote.trim()?{note:signNote.trim()}:{}).then(ok=>ok&&toast(say("Report signed off","Compte rendu signé")));
 const r=verified.find(x=>s(x.resultId)===which),unit=(newUnit??s(r?.unit)).trim(),reasonCode=asCode(why==="OTHER"?otherWhy:why);
 // lab.manualEntryWhenQcFailed: a correction is typed by hand too. The field shows once the service has asked for the reason.
 const qcAsked=refusedFor(problem,t.errors.manual_entry_reason_required)||!!qcWhy,qcReason=qcWhy.trim().length>=3?{manualQcReason:qcWhy.trim()}:{};
 const send=()=>{
  if(!r)return;if(!withdraw&&!value.trim())return setErr(say("Type the new result.","Saisissez le nouveau résultat."));if(!why)return setErr(say("Choose the reason.","Choisissez le motif."));
  if(withdraw){
   if(!reason.test(reasonCode))return setErr(t.needReason);
   setErr("");void post("results/"+s(r.resultId)+"/amendments",{reasonCode,testCode:s(r.testCode),analyteCode:s(r.analyteCode),valueKind:"NOT_PERFORMED",value:reasonCode,observedAt:s(r.observedAt)||new Date().toISOString(),...qcReason})
    .then(ok=>ok&&toast(say("Result withdrawn. The doctor is told; the withdrawal waits for validation","Résultat retiré. Le médecin est prévenu ; le retrait attend la validation")));
   return;
  }
  if(r.valueKind==="QUANTITY"&&!unit)return setErr(say("Give the unit of the number.","Indiquez l’unité du nombre."));if(!reason.test(reasonCode))return setErr(t.needReason);
  // A number is read as on the entry form (readNumber): "5,4" is sent as 5.4, and a number that can be read in two ways is asked again.
  let sent=value.trim();
  if(r.valueKind==="QUANTITY"){const n=readNumber(sent);
   if(!n.ok)return setErr(n.why==="ambiguous"?say("“"+sent+"” can be read in two ways. Write the thousands without a comma (1234), or the decimals with a point (1.234).","« "+sent+" » peut se lire de deux façons. Écrivez les milliers sans virgule (1234), ou les décimales avec un point (1.234).")
    :say("Write one number only, for example 5.4 or 5,4.","Écrivez un seul nombre, par exemple 5,4 ou 5.4."));
   sent=n.value;}
  setErr("");void post("results/"+s(r.resultId)+"/amendments",{reasonCode,testCode:s(r.testCode),analyteCode:s(r.analyteCode),valueKind:s(r.valueKind),value:sent,observedAt:s(r.observedAt)||new Date().toISOString(),
   ...(r.methodCode?{methodCode:s(r.methodCode)}:{}),...(r.valueKind==="QUANTITY"?{unit}:{}),...qcReason}).then(ok=>ok&&toast(say("Correction waits for validation","La correction attend la validation")));
 };
 if(fixing)return <><Head title={say("Correct a released report","Corriger un compte rendu libéré")} now={6} order={order}/>
  {verified.length>1&&<><label htmlFor="la-which">{say("Result","Résultat")}</label><select id="la-which" className={f.in} value={which} onChange={e=>{setWhich(e.target.value);setNewUnit(null);}}>{verified.map(x=><option key={s(x.resultId)} value={s(x.resultId)}>{resultLine(x,testNames,lang)}</option>)}</select></>}
  <label className={f.check}><input type="checkbox" checked={withdraw} onChange={e=>setWithdraw(e.target.checked)}/>{say("Withdraw: this result is not valid and there is no new value","Retirer : ce résultat n’est pas valable et il n’y a pas de nouvelle valeur")}</label>
  {withdraw&&<W tone="r" icon={<AlertTriangle aria-hidden="true"/>}>{say("The doctor is told at once. The first value stays in the history. For a new sample, the doctor sends a new request.","Le médecin est prévenu aussitôt. La première valeur reste dans l’historique. Pour un nouvel échantillon, le médecin envoie une nouvelle demande.")}</W>}
  {!withdraw&&<><label htmlFor="la-new">{say("New result","Nouveau résultat")}</label><input id="la-new" className={f.in} value={value} onChange={e=>setValue(e.target.value)}/></>}
  {!withdraw&&r?.valueKind==="QUANTITY"&&<><label htmlFor="la-unit">{say("Unit","Unité")}</label><input id="la-unit" className={f.in} maxLength={64} autoComplete="off" spellCheck={false} value={newUnit??s(r.unit)} onChange={e=>setNewUnit(e.target.value)}/></>}
  <label htmlFor="la-why">{say("Reason","Motif")}</label><select id="la-why" className={f.in} value={why} onChange={e=>setWhy(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{AMEND.map(([en,fr])=><option key={en} value={en}>{say(en,fr)}</option>)}<option value="OTHER">{say("Another reason","Autre motif")}</option></select>
  {why==="OTHER"&&<><label htmlFor="la-other">{say("The reason in a few words","Le motif en quelques mots")}</label><input id="la-other" className={f.in} maxLength={64} autoComplete="off" value={otherWhy} onChange={e=>setOtherWhy(e.target.value)}/></>}
  {qcAsked&&<><label htmlFor="la-qc">{say("Why this is typed by hand although a control has failed","Pourquoi ce résultat est saisi à la main alors qu’un contrôle a échoué")}</label><input id="la-qc" className={f.in} maxLength={300} autoComplete="off" value={qcWhy} onChange={e=>setQcWhy(e.target.value)}/></>}
  <W tone="y" icon={<RefreshCw aria-hidden="true"/>}>{say("The first report is kept. The new one is marked “Corrected” and the doctor is told.","Le premier compte rendu est conservé. Le nouveau est marqué « Corrigé » et le médecin est prévenu.")}</W>
  <Problem text={err||problem}/>
  <div className={f.acts}><Act primary onClick={send}><Send aria-hidden="true"/>{say("Send for validation","Envoyer pour validation")}</Act></div></>;
 if(!latest)return <><h3 id="lab-step-title">{say("Result report","Compte rendu de résultats")}</h3><p className={pages.empty}>{say("No report is released for this order yet.","Aucun compte rendu n’est encore libéré pour cette demande.")}</p></>;
 const print=()=>printDocument(resultReportDoc({order,results:reported,report:latest,critical,tests,person:id=>staffName(names,s(id),lang),who}),lang);
 return <><h3 id="lab-step-title">{say("Result report","Compte rendu de résultats")}</h3>
  <div className={pages.bar} style={{margin:"10px 0"}}>
   <span className={pages.spacer}/>
   {may("lab:amend")&&<Act off={!verified.length} onClick={()=>setFixing(true)}><FileText aria-hidden="true"/>{say("Correct report","Corriger le compte rendu")}</Act>}
   <Act off={!!signedAt||!maySign} onClick={signOff}><ClipboardCheck aria-hidden="true"/>{say("Doctor: sign off","Médecin : signer")}</Act>
   <Act primary off={!!who?.loading||!paperRead} onClick={print}><Printer aria-hidden="true"/>{say("Print A4","Imprimer A4")}</Act></div>
  {signedAt?<W tone="k" icon={<Check aria-hidden="true"/>}>{say("Signed off by","Signé par")} {staffName(names,s(latest.acknowledgedBy),lang)} · {when(signedAt)}{s(latest.acknowledgementNote)?" · “"+s(latest.acknowledgementNote)+"”":""}</W>
   :maySign?<><label htmlFor="la-sign">{t.signOffNote}</label><input id="la-sign" className={f.in} maxLength={300} value={signNote} onChange={e=>setSignNote(e.target.value)}/></>
   :<p className={pages.hint}>{say("Not signed off yet. Only the requesting doctor can sign, here or on their Results page.","Pas encore signé. Seul le médecin demandeur peut signer, ici ou sur sa page Résultats.")}</p>}
  <Problem text={problem}/>
  {reported.map(r=><div key={s(r.resultId)} className={f.m}><b>{resultLine(r,testNames,lang)}<Flag r={r}/></b><CriticalGap r={r}/>
   <small>{[rangeText(r,lang),say("Validated by","Validé par")+" "+staffName(names,s(r.verifiedBy),lang)].filter(Boolean).join(" · ")}</small></div>)}
  {notReported(latest).map(l=><div key={"n"+l.testCode+"|"+l.analyteCode} className={f.m}><b>{testNames(l.testCode)} {plainCode(l.analyteCode,lang)}: {emptyLineWord(l,lang)}</b></div>)}</>;
}

/** Where a critical value stands: the alert is sent at the entry, before the validation, and stays the same alert afterwards. */
export function criticalState(r:Row,lang:Lang){const say=L(lang);
 return r.resultState==="NOT_VALIDATED"?say("not yet validated","pas encore validé"):r.resultState==="REPLACED"
  ?say("this value was replaced or withdrawn","cette valeur a été remplacée ou retirée")+(r.replacedByValue!=null?": "+valueWords({valueKind:r.replacedByKind,value:r.replacedByValue,unit:r.replacedByUnit},lang):"")
  :say("validated","validé");}
const METHODS=["PHONE","PAGER","IN_PERSON","SECURE_MESSAGE"] as const,OUTCOMES=["REACHED","NO_ANSWER","LEFT_MESSAGE","WRONG_CONTACT"] as const;
/** The drawn "Tell the doctor: critical result" panel. The warning is the platform's one CriticalAlert (AGENTS.md section 6). */
export function CriticalPanel({id,problem}:{id:string;problem:string}){
 const {lang,t,post}=useLab();const say=L(lang);const {toast,close}=useSteps();const testNames=useTestNames();
 const list=useLabList("critical/open","notifications");const row=list.rows?.find(r=>s(r.notificationId).toLowerCase()===id);
 const staff=useStaffNames();
 const [who,setWho]=useState(""),[how,setHow]=useState(""),[what,setWhat]=useState(""),[readBack,setReadBack]=useState(false),[note,setNote]=useState(""),[err,setErr]=useState("");
 if(!list.rows)return <><h3 id="lab-step-title">{say("Tell the doctor: critical result","Prévenir le médecin : résultat critique")}</h3><p className={pages.empty} role={list.failed?"alert":"status"}>{list.failed?t.listFailedTitle:t.loading}</p>{list.failed&&<div className={f.acts}><button type="button" className={pages.chip} onClick={()=>void list.load()}><RefreshCw aria-hidden="true"/>{t.retry}</button></div>}</>;
 if(!row)return <><h3 id="lab-step-title">{say("Tell the doctor: critical result","Prévenir le médecin : résultat critique")}</h3><p className={pages.empty}>{say("This critical result is no longer waiting.","Ce résultat critique n’est plus en attente.")}</p></>;
 const finding=resultLine(row,testNames,lang),log=rows(row.attemptLog),recipient=s(row.recipientId).toLowerCase();
 // The requesting doctor is proposed first, as drawn. The last recorded call that reached somebody also serves for the read-back.
 const reachedBefore=[...log].reverse().find(a=>a.outcomeCode==="REACHED"),person=(who||recipient).toLowerCase();
 // A paper request: the doctor to telephone does not work here. The call is kept against the person who entered the request. That person may
 // record it alone, unless the hospital asks for a second person (lab.paperRequestCallSecondPerson); the line of the call then names who did both.
 const outside=s(row.outsideDoctorName);
 const reached=(a:Row)=>!a.reachedStaffId?"":" ("+(outside&&s(a.reachedStaffId).toLowerCase()===recipient?outside+(s(a.attemptedBy).toLowerCase()===recipient?", "+say("request entered and call made by","demande saisie et appel passé par")+" "+staffName(staff,recipient,lang):""):staffName(staff,s(a.reachedStaffId),lang))+")";
 // The doctor acknowledges in their own name; the laboratory records what the doctor read back on the telephone. The service says which one applies.
 const own=row.canAcknowledge===true,byPhone=!own&&row.canRecordPhoneAcknowledgement===true;
 const attempt=()=>{if(!how||!what)return setErr(say("Say how you tried and what happened.","Indiquez comment vous avez essayé et ce qui s’est passé."));if(what==="REACHED"&&!uuid.test(person))return setErr(say("Name the clinician who was reached.","Nommez le clinicien joint."));
  setErr("");void post("critical/"+id+"/attempts",{methodCode:how,outcomeCode:what,...(what==="REACHED"?{reachedStaffId:person}:{})}).then(ok=>ok&&toast(say("Contact attempt recorded","Tentative de contact enregistrée")));};
 const ack=()=>{if(!readBack)return setErr(say("The clinician must read the result back.","Le clinicien doit relire le résultat."));
  let told:Record<string,string>={};
  if(byPhone){
   if(what==="REACHED"&&how&&uuid.test(person))told={methodCode:how,reachedStaffId:person};
   else if(!what&&!how&&reachedBefore)told={reachedStaffId:s(reachedBefore.reachedStaffId)};
   else return setErr(say("Say who was reached, how, and that the clinician was reached.","Indiquez qui a été joint, comment, et que le clinicien a été joint."));
  }
  setErr("");void post("critical/"+id+"/acknowledge",{readBackConfirmed:true,...told,...(note.trim()?{note:note.trim()}:{})}).then(ok=>{if(ok){toast(say("Critical result recorded","Résultat critique enregistré"));close();}});};
 return <><h3 id="lab-step-title">{say("Tell the doctor: critical result","Prévenir le médecin : résultat critique")}</h3>
  <Ident patientId={row.patientId} detail={testNames(row.testCode)}/>
  <CriticalAlerts label={say("Critical result","Résultat critique")}><CriticalAlert title={finding} detail={stateLabel(row.interpretation,lang)+" · "+criticalState(row,lang)}/></CriticalAlerts>
  <div className={f.m}><b>{say("Call back by","Rappeler avant")} {when(row.dueAt)}</b><small>{say("Contact attempts","Tentatives de contact")}: {s(row.attempts)||"0"}</small>
   {log.map((a,i)=><small key={i}>{when(a.attemptedAt)} {t.attemptMethods[s(a.methodCode)]??plainCode(s(a.methodCode),lang)}: {t.attemptOutcomes[s(a.outcomeCode)]??plainCode(s(a.outcomeCode),lang)}{reached(a)}</small>)}</div>
  {outside&&<W tone="b" icon={<Phone aria-hidden="true"/>}>{outside+" · "+s(row.outsideDoctorPhone)}<br/>{row.callNeedsColleague===true?say("Outside doctor. You entered this paper request: ask a colleague to record the call.","Médecin extérieur. Vous avez saisi cette demande papier : demandez à un collègue d’enregistrer l’appel."):say("Outside doctor. Telephone them, then record the call here.","Médecin extérieur. Téléphonez-lui, puis enregistrez l’appel ici.")}</W>}
  <label htmlFor="lk-who">{say("Who was reached","Personne jointe")}</label><select id="lk-who" className={f.in} value={person} onChange={e=>setWho(e.target.value)}>{!staff.people.some(p=>p.practitionerId.toLowerCase()===recipient)&&<option value={recipient}>{outside||staffName(staff,recipient,lang)}</option>}{staff.people.map(p=><option key={p.practitionerId} value={p.practitionerId.toLowerCase()}>{outside&&p.practitionerId.toLowerCase()===recipient?outside:p.displayName}{p.practitionerId.toLowerCase()===recipient?" ("+say("requesting doctor","médecin demandeur")+")":""}</option>)}</select>
  <label htmlFor="lk-how">{say("How you tried","Moyen utilisé")}</label><select id="lk-how" className={f.in} value={how} onChange={e=>setHow(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{METHODS.map(m=><option key={m} value={m}>{t.attemptMethods[m]}</option>)}</select>
  <label htmlFor="lk-what">{say("What happened","Ce qui s’est passé")}</label><select id="lk-what" className={f.in} value={what} onChange={e=>setWhat(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{OUTCOMES.map(m=><option key={m} value={m}>{t.attemptOutcomes[m]}</option>)}</select>
  <label className={f.check}><input type="checkbox" checked={readBack} onChange={e=>setReadBack(e.target.checked)}/>{say("The clinician read the result back correctly","Le clinicien a relu correctement le résultat")}</label>
  <label htmlFor="lk-n">{t.ackNote}</label><input id="lk-n" className={f.in} maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/>
  {!own&&!byPhone&&<W tone="y" icon={<Info aria-hidden="true"/>}>{say("The requesting doctor, a clinician caring for this patient, or a person allowed to record a telephone read-back can acknowledge this result.","Le médecin demandeur, un clinicien qui suit ce patient, ou une personne autorisée à enregistrer une relecture au téléphone peut accuser réception de ce résultat.")}</W>}
  <Problem text={err||problem}/>
  <div className={f.acts}><Act off={row.canRecordCall!==true} onClick={attempt}><Phone aria-hidden="true"/>{say("Record attempt","Noter la tentative")}</Act><Act primary off={!own&&!byPhone} onClick={ack}><Check aria-hidden="true"/>{say("Record acknowledgement","Enregistrer l’accusé")}</Act></div>
  <NextSteps patientId={row.patientId} encounterId={row.encounterId}/></>;
}

/** Critical results of this patient that still wait for a doctor, each opening its call panel. */
function PatientCritical({patient}:{patient:string}){
 const {lang}=useLab();const say=L(lang);const {openCritical}=useSteps();const testNames=useTestNames();
 const mine=(useLabList("critical/open","notifications").rows??[]).filter(r=>s(r.patientId).toLowerCase()===patient);
 return mine.length?<><b>{say("Critical results waiting","Résultats critiques en attente")}</b>{mine.map(r=><div key={s(r.notificationId)} className={f.m+" "+f.f} style={{gap:10}}><div style={{flex:1}}><b className={pages.red}>{resultLine(r,testNames,lang)}</b><small>{criticalState(r,lang)} · {say("Call back by","Rappeler avant")} {when(r.dueAt)}</small></div>
  <button type="button" className={pages.chip+" "+pages.chipPrimary} onClick={()=>openCritical(s(r.notificationId).toLowerCase())}><Phone aria-hidden="true"/>{say("Open","Ouvrir")}</button></div>)}</>:null;
}
/** The drawn patient panel: allergy, this patient's laboratory orders of today and before, each opening on its next step. It is also where a patient
 *  handed over from the chart or a list arrives, so nobody searches for the patient again. */
export function PatientPanel({id}:{id:string}){
 const {lang,t,get}=useLab();const say=L(lang);const {openOrder,openRegister}=useSteps();const testNames=useTestNames();const {office}=useLabViewer();const mayRegister=useLabRequestRight();
 const [earlier,setEarlier]=useState<Row[]|null>(null),[earlierFailed,setEarlierFailed]=useState(false),[asked,setAsked]=useState(0);
 useEffect(()=>{let live=true;
  void get<{orders:Row[]}>("patients/"+id+"/orders",true).then(r=>{
   if(!live)return;
   if(r&&Array.isArray(r.orders)){setEarlier(r.orders);setEarlierFailed(false);}else setEarlierFailed(true);
  });
  return()=>{live=false;};},[get,id,asked]);
 const orders=useLabList("orders","orders");const allergy=usePatientAllergyStatus(uuid.test(id)?id:null,lang);
 const mine=(orders.rows??[]).filter(r=>s(r.patientId).toLowerCase()===id).sort((a,b)=>s(b.requestedAt).localeCompare(s(a.requestedAt)));
 return <><h3 id="lab-step-title">{say("Patient","Patient")}</h3><Ident patientId={id} detail={say("Laboratory","Laboratoire")}/>
  {allergy.status==="present"?<W tone="r" icon={<AlertTriangle aria-hidden="true"/>}>{say("Allergy","Allergie")}: {allergy.summary}</W>:allergy.status==="none"?<W tone="k" icon={<Check aria-hidden="true"/>}>{say("No known allergy","Aucune allergie connue")}</W>:<W tone="y" icon={<AlertTriangle aria-hidden="true"/>}>{allergyGapWords(allergy.why,lang)}</W>}
  {office&&<PatientCritical patient={id}/>}
  <b>{say("Today","Aujourd’hui")}</b>
  {!orders.rows?<p className={pages.empty} role="status">{orders.failed?t.listFailedTitle:t.loading}</p>:mine.length?mine.map(r=><div key={s(r.orderId)} className={f.m+" "+f.f} style={{gap:10}}><div style={{flex:1}}><b>{testNames(r.testCodes)}</b><small>{when(r.requestedAt)}</small></div><Stage status={stageOf(r)}/><OrderRecord id={r.orderId}/>
   {r.status!=="CANCELLED"&&<button type="button" className={pages.chip+" "+pages.chipPrimary} onClick={()=>openOrder(s(r.orderId))}>{say("Open","Ouvrir")}</button>}</div>):<p className={pages.empty}>{say("No laboratory order.","Aucune demande de laboratoire.")}</p>}
  <b>{say("Earlier results","Résultats antérieurs")}</b>
  {earlierFailed?<div className={f.acts}><p className={pages.empty} role="alert">{t.listFailedTitle}</p><button type="button" className={pages.chip} onClick={()=>{setAsked(n=>n+1);if(orders.failed)void orders.load();}}><RefreshCw aria-hidden="true"/>{t.retry}</button></div>
   :earlier===null?<p className={pages.empty} role="status">{t.loading}</p>
   :(()=>{const mineIds=new Set(mine.map(r=>s(r.orderId)));
    const past=[...earlier].filter(r=>!mineIds.has(s(r.orderId))).sort((a,b)=>s(b.requestedAt).localeCompare(s(a.requestedAt)));
    return past.length?past.map(r=><div key={s(r.orderId)} className={f.m+" "+f.f} style={{gap:10}}><div style={{flex:1}}><b>{testNames(r.testCodes)}</b><small>{when(r.requestedAt)}</small></div><Stage status={stageOf(r)}/><OrderRecord id={r.orderId}/>
     {r.status!=="CANCELLED"&&<button type="button" className={pages.chip+" "+pages.chipPrimary} onClick={()=>openOrder(s(r.orderId))}>{say("Open","Ouvrir")}</button>}</div>)
    :<p className={pages.empty}>{say("No earlier laboratory order.","Aucune demande de laboratoire antérieure.")}</p>;})()}
  {/* The laboratory desk registers the paper request of the patient who is open, without a second search; the others have it under the next steps. */}
  {!office&&mayRegister&&uuid.test(id)&&<div className={f.acts}><Act onClick={()=>openRegister({patient:id,encounter:null})}><Plus aria-hidden="true"/>{say("Register sample","Enregistrer un échantillon")}</Act></div>}
  <NextSteps patientId={id}/></>;
}

/** The drawn "Register sample" panel: a walk-in or paper request, sent to the laboratory service. For a clinician it is the laboratory request itself:
 *  the same fields, sent in their own name after a confirmation, and no label to print. */
/** A person who may order gets the form; the laboratory desk gets it for the paper request of an outside doctor. The service would refuse the others. */
export function RegisterPanel({problem}:{problem:string}){
 const {lang}=useLab();const say=L(lang);const right=useLabRequestRight();
 if(right)return <RegisterForm problem={problem} paper={right==="paper"}/>;
 return <><h3 id="lab-step-title">{say("Register sample","Enregistrer un échantillon")}</h3><p className={pages.empty}>{right===null?say("Loading…","Chargement…"):say("Your role cannot create a laboratory request. A doctor or another authorised person records the paper request; it then appears here at once.","Votre rôle ne peut pas créer une demande de laboratoire. Un médecin ou une autre personne autorisée enregistre la demande papier ; elle apparaît alors ici aussitôt.")}</p></>;
}
function RegisterForm({problem,paper}:{problem:string;paper:boolean}){
 const maySearch=useMayRead("patientSearch"); // without it the search is only refused: the person is told whom to ask instead
 const {lang,t,get,post,confirm}=useLab();const say=L(lang);const {toast,close,lastId}=useSteps();const {office}=useLabViewer();const testNames=useTestNames();const active=useActivePatient();const patient=usePatientLabel(active.patient);
 const [catalog,setCatalog]=useState<Row[]|null>(null),[test,setTest]=useState(""),[more,setMore]=useState<string[]>([]),[indication,setIndication]=useState(""),[constraints,setConstraints]=useState(""),[visit,setVisit]=useState({patient:"",id:""}),[priority,setPriority]=useState("ROUTINE"),[err,setErr]=useState("");
 const [finding,setFinding]=useState(false),[query,setQuery]=useState(""),[hits,setHits]=useState<{patientId:string;name:string|null}[]|null>(null),[chosenPatient,setChosenPatient]=useState<{patientId:string;name:string|null}|null>(null),[searchErr,setSearchErr]=useState("");
 const patientId=(chosenPatient?.patientId??active.patient).toLowerCase();
 const encounterId=visit.patient===patientId?visit.id:patientId===active.patient.toLowerCase()?active.encounter.toLowerCase():"";
 const noSearch=say("Your job may not search the hospital's patients. Ask the administrator for the right “Find patients”.","Votre poste ne permet pas de rechercher les patients de l’hôpital. Demandez à l’administrateur le droit « Rechercher des patients ».");
 // Search while typing: the patients found show under the box after a short pause, from two letters; an answer to earlier words is dropped.
 const [searching,setSearching]=useState(false);
 const findWords=useRef({noSearch,unread:""});findWords.current={noSearch,unread:say("The patient list could not be read. Try again in a moment.","La liste des patients n’a pas pu être lue. Réessayez dans un instant.")};
 const finder=useMemo(()=>liveSearch(async(q:Exclude<ReturnType<typeof classifyQuery>,{kind:"empty"|"short"}>):Promise<{patientId:string;name:string|null}[]|"denied"|"unread">=>{
  if(q.kind==="reference"){
   const d=await bff<{patientId:string;legalName:string|null}>("registry","GET","read/"+q.patientId);
   return d.ok&&d.data.patientId===q.patientId?[{patientId:q.patientId,name:d.data.legalName}]:[];
  }
  const body=q.kind==="number"?{patientNumber:q.patientNumber}:q.kind==="phone"?phoneSearchRequest(q.phone,""):searchRequest(q.legalName,"");
  const r=await bff<{items:{patientId:string}[]}>("registry","POST","search",{body});
  if(!r.ok&&r.status===403)return "denied";
  if(!r.ok||!Array.isArray(r.data.items))return "unread";
  return Promise.all(r.data.items.slice(0,10).map(async h=>{
   const d=await bff<{patientId:string;legalName:string|null}>("registry","GET","read/"+h.patientId);
   return {patientId:h.patientId,name:d.ok?d.data.legalName:null};
  }));
 },{searching:setSearching,
  answer:found=>{if(found==="denied")setSearchErr(findWords.current.noSearch);else if(found==="unread")setSearchErr(findWords.current.unread);else setHits(found);},
  failed:()=>setSearchErr(findWords.current.unread)}),[]);
 useEffect(()=>()=>finder.cancel(),[finder]);
 /** asked: Enter or the Search button, which search at once and say when the words are too short; typing waits and stays quiet. */
 const runSearch=(raw:string,asked:boolean)=>{
  const q=classifyQuery(raw);
  setSearchErr("");setHits(null);
  if(q.kind==="empty"||q.kind==="short"){finder.type(null);if(asked)setSearchErr(say("Enter at least 2 letters of the name, the patient number, or a phone number of 6 digits or more.","Saisissez au moins 2 lettres du nom, le numéro du patient, ou un téléphone de 6 chiffres ou plus."));return;}
  finder.type(q,asked?0:LIVE_SEARCH_WAIT_MS);
 };
 // The test list is one field of the form: when it cannot be read the form stays open and says so, and it is never taken for "no test is set up".
 const [catalogFailed,setCatalogFailed]=useState(false),[catalogAsked,setCatalogAsked]=useState(0);
 useEffect(()=>{void get<{versions:Row[]}>("config/TEST",true).then(r=>{if(r&&Array.isArray(r.versions)){setCatalog(rows(r.versions).filter(v=>v.status==="ACTIVE"&&words(v.requiredAnalytes).length>0));setCatalogFailed(false);}else setCatalogFailed(true);});},[get,catalogAsked]);
 const chosen=catalog?.find(c=>s(c.testCode)===test),tests=[...new Set([...more,test])].filter(Boolean),testLabel=(code:string)=>{const c=catalog?.find(x=>s(x.testCode)===code);return s(c?.display)||plainCode(code,lang);};
 const [copied,setCopied]=useState("");// the line of the paper sheet the request is copied from
 const [unit,setUnit]=useState(""),[doctor,setDoctor]=useState(""),[phone,setPhone]=useState("");
 const submit=async()=>{
  if(!uuid.test(patientId))return setErr(t.needPatient);
  if(!paper&&!uuid.test(encounterId))return setErr(t.needEncounter);
  if(paper&&doctor.trim().length<2)return setErr(say("Write the name of the doctor who signed the request.","Écrivez le nom du médecin qui a signé la demande."));
  if(paper&&!/^\+?[0-9][0-9 ().-]{5,29}$/.test(phone.trim()))return setErr(say("Write the doctor’s telephone number.","Écrivez le numéro de téléphone du médecin."));
  if(!tests.length)return setErr(say("Choose the test.","Choisissez l’analyse."));
  const reasonText=orderReason(indication,copied,300);
  if(reasonText===null)return setErr(say("The clinical indication is too long together with the paper sheet. Shorten it.","L’indication clinique est trop longue avec la feuille papier. Raccourcissez-la."));
  setErr("");
  if(office&&!await confirm({title:t.send,message:t.sendConfirm+" "+(chosenPatient?.name??patient)+" · "+tests.map(testLabel).join(", ")+" · "+stateLabel(priority,lang),confirmLabel:t.send}))return;
  if(await post("orders",{patientId,...(paper?{outsideDoctorName:doctor.trim(),outsideDoctorPhone:phone.trim()}:{encounterId}),priority,tests,...(reasonText?{indication:reasonText}:{}),...(constraints.trim()?{collectionConstraints:constraints.trim()}:{}),...(unit.trim()?{requestingUnit:unit.trim().slice(0,120)}:{})})){
   announceQueueChanged();
   if(office){toast(say("Request sent to the laboratory","Demande envoyée au laboratoire"));close();return;}
   // Drawn "Register and print label": the service numbers the sample when it accepts the order, which it does at once unless the hospital
   // turned that setting off. The label leaves the collection time and the collector to be written by hand.
   const id=lastId(),made=uuid.test(id)?await get<Row>("orders/"+id,true):null,waiting=rows(made?.specimens).filter(x=>x.status==="AWAITING_COLLECTION");
   const printed=printLabels(waiting.map(x=>({accession:s(x.accessionNo),patient:chosenPatient?.name??patient,recordNo:recordNumber(patientId),tests:testNames(tests),type:plainCode(s(x.specimenTypeCode),lang)||"—",collectedAt:"________",lang})));
   toast(printed?say("Sample registered, its label is ready to print","Échantillon enregistré, son étiquette est prête à imprimer")
    :made?.status==="REQUESTED"?say("Sample registered. Accept the request, then print its label.","Échantillon enregistré. Acceptez la demande, puis imprimez son étiquette.")
    :say("Sample registered. Print its label from the Collect panel.","Échantillon enregistré. Imprimez son étiquette depuis le panneau Prélever."));
   close();}
 };
 return <><h3 id="lab-step-title">{office?say("New laboratory request","Nouvelle demande de laboratoire"):say("Register sample","Enregistrer un échantillon")}</h3><Flow now={1}/>
  <label htmlFor="rg-p">{say("Patient","Patient")}</label><input id="rg-p" className={f.in} readOnly value={chosenPatient?chosenPatient.name??recordNumber(chosenPatient.patientId):uuid.test(active.patient)?patient:""} placeholder={say("Search by name or number","Rechercher par nom ou numéro")}/>
  {uuid.test(patientId)&&!finding?<div className={f.acts}><Act onClick={()=>setFinding(true)}><Search aria-hidden="true"/>{say("Another patient","Un autre patient")}</Act></div>:<>
  {!maySearch?<p className={f.err} role="status">{noSearch}</p>:<>
  <label htmlFor="rg-q">{say("Find a patient","Trouver un patient")}</label>
  <div className={f.f} style={{gap:8}}><LiveBox id="rg-q" className={f.in} style={{flex:"1 1 0"}} value={query} busy={searching} listLabel={say("Patients","Patients")} describedBy="rg-q-status" placeholder={say("Name, phone or record number","Nom, téléphone ou numéro de dossier")}
   options={(hits??[]).map(h=>({v:h.patientId,l:h.name??recordNumber(h.patientId),sub:recordNumber(h.patientId)}))}
   onType={words=>{setQuery(words);runSearch(words,false);}} onAsk={()=>runSearch(query,true)}
   onPick={id=>{const h=hits?.find(x=>x.patientId===id);if(!h)return;finder.cancel();setChosenPatient(h);setHits(null);setQuery("");setFinding(false);}}/>
   <button type="button" className={pages.chip} disabled={!query.trim()} aria-busy={searching||undefined} onClick={()=>runSearch(query,true)}>{say("Search","Rechercher")}</button></div>
  <p id="rg-q-status" className={searching?pages.empty:"visually-hidden"} role="status" aria-live="polite">{searching?say("Searching…","Recherche en cours…"):hits?.length?(hits.length===1?say("1 patient in the list","1 patient dans la liste"):hits.length+say(" patients in the list"," patients dans la liste")):""}</p>
  {searchErr&&<p className={f.err} role="alert">{searchErr}</p>}
  {hits!==null&&!hits.length&&!searchErr&&!searching&&<p className={pages.empty}>{say("No patient matches this search.","Aucun patient ne correspond à cette recherche.")}</p>}</>}</>}
  {paper&&<><p className={pages.empty}>{say("A new patient is registered at the reception first.","Un nouveau patient est d’abord inscrit à l’accueil.")}</p>
   <label htmlFor="rg-dr">{say("Outside doctor","Médecin extérieur")}</label><input id="rg-dr" className={f.in} maxLength={120} autoComplete="off" value={doctor} onChange={e=>setDoctor(e.target.value)}/>
   <label htmlFor="rg-dp">{say("Doctor’s telephone","Téléphone du médecin")}</label><PhoneInput id="rg-dp" className={f.in} maxLength={30} value={phone} onValueChange={setPhone}/></>}
  {!paper&&uuid.test(patientId)&&<EncounterPicker key={patientId} id="rg-v" lang={lang} patient={patientId} value={encounterId} onChange={id=>setVisit({patient:patientId,id:id.toLowerCase()})}/>}
  <label htmlFor="rg-t">{say("Tests","Analyses")}</label><select id="rg-t" className={f.in} value={test} onChange={e=>setTest(e.target.value)}><option value="">{catalog?say("Choose…","Choisir…"):catalogFailed?t.listFailedTitle:say("Loading…","Chargement…")}</option>{(catalog??[]).map(c=><option key={s(c.testCode)} value={s(c.testCode)}>{s(c.display)||plainCode(s(c.testCode),lang)}</option>)}</select>
  {!catalog&&catalogFailed&&<div className={f.acts}><p className={f.err} role="alert">{say("The list of tests could not be read.","La liste des analyses n’a pas pu être lue.")}</p><button type="button" className={pages.chip} onClick={()=>{setCatalogFailed(false);setCatalogAsked(n=>n+1);}}><RefreshCw aria-hidden="true"/>{t.retry}</button></div>}
  {catalog&&!catalog.length&&<div className={f.acts}><p className={f.err}>{t.noCatalogue}</p>{paper&&<Link className={pages.chip} href={LAB_PAGE_ROUTES.catalog}><Settings aria-hidden="true"/>{LAB_PAGE_TEXT[lang].title.catalog}</Link>}</div>}
  <div className={f.acts}><Act off={!test} onClick={()=>{setMore(tests);setTest("");}}><Plus aria-hidden="true"/>{say("Add another test","Ajouter une analyse")}</Act>
   {more.map(code=><Act key={code} onClick={()=>setMore(x=>x.filter(y=>y!==code))}><X aria-hidden="true"/><span className={f.srOnly}>{say("Remove","Retirer")} </span>{testLabel(code)}</Act>)}</div>
  <label htmlFor="rg-pr">{say("Priority","Priorité")}</label><select id="rg-pr" className={f.in} value={priority} onChange={e=>setPriority(e.target.value)}>{["ROUTINE","URGENT","ASAP","STAT"].map(p=><option key={p} value={p}>{p==="STAT"?"STAT":stateLabel(p,lang)}</option>)}</select>
  <MoreDetails lang={lang} show={!!err&&orderReason(indication,copied,300)===null}>
  <label htmlFor="rg-u">{say("Where the request came from (optional)","Provenance de la demande (facultatif)")}</label><input id="rg-u" className={f.in} maxLength={120} value={unit} placeholder={say("Ward, clinic or outside doctor","Service, consultation ou médecin extérieur")} onChange={e=>setUnit(e.target.value)}/>
  <label htmlFor="rg-in">{t.indicationOptional}</label><input id="rg-in" className={f.in} maxLength={300} value={indication} onChange={e=>setIndication(e.target.value)}/>
  {copied?<PaperKept line={copied} onClear={()=>setCopied("")}/>:<PaperSheetLine beside lang={lang} onAdd={line=>setCopied(line)}/>}
  <label htmlFor="rg-co">{t.constraintsOptional}</label><input id="rg-co" className={f.in} maxLength={300} value={constraints} onChange={e=>setConstraints(e.target.value)}/>
  </MoreDetails>
  <label htmlFor="rg-st">{say("Sample type","Type d’échantillon")}</label><input id="rg-st" className={f.in} readOnly value={chosen?plainCode(s(chosen.specimenTypeCode),lang):""}/>
  <W tone="b" icon={<Info aria-hidden="true"/>}>{paper?say("For the paper request of a doctor who does not work here. The patient pays at the cashier before the sample is taken.","Pour la demande papier d’un médecin extérieur. Le patient paie à la caisse avant le prélèvement."):office?t.requester:say("Normally the doctor's request is already here. Use this only for a walk-in or paper request.","Normalement la demande du médecin est déjà là. Utilisez ceci seulement pour un patient sans rendez-vous ou une demande papier.")}</W>
  <Problem text={err||problem}/>
  <div className={f.acts}><Act primary onClick={()=>void submit()}>{office?<><Send aria-hidden="true"/>{t.send}</>:<><Printer aria-hidden="true"/>{say("Register and print label","Enregistrer et imprimer l’étiquette")}</>}</Act></div><FocusStep fields/></>;
}
