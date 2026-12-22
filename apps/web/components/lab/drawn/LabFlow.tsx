"use client";
/**
 * The laboratory drawing's Samples and Worklist pages and its side panels (6-laboratory.html: PAGES.Samples, PAGES.Worklist, step(), work(),
 * FORMS.register): drawn rows, chips with counts, the six-step flow, and one panel per step. Every list and every command is the
 * laboratory service's own (the same routes the older screens used); nothing is invented. A drawn control with no service behind it keeps its
 * place, cannot be pressed and says why. Safety the service enforces stays: two identity checks and the label read-back at collection, a
 * second person to receive and to validate, critical results told to the doctor and acknowledged with a read-back, verified results only
 * ever corrected by a new version.
 */
import {DateInput} from "../../ui/DateInput";
import {Fragment,useCallback,useEffect,useState,useSyncExternalStore,type CSSProperties,type ReactNode} from "react";
import {createPortal} from "react-dom";
import {AlertTriangle,Check,CircleCheck,ClipboardCheck,FileText,IdCard,Info,Languages,Phone,PhoneMissed,Plus,Printer,QrCode,RefreshCw,Send,Users,X} from "lucide-react";
import {CriticalAlert,CriticalAlerts} from "../../dashboards/kit";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {useActivePatient} from "../../../lib/patient-context/use-active-patient";
import {usePatientIdentities,type PatientIdentity} from "../../shared-pickers/pickers";
import {usePatientAllergyStatus} from "../../../lib/allergies/use-patient-allergy";
import {recordNumber,sexLabel,sexShort} from "../../../lib/registry/patient-search";
import {showTime} from "../../../lib/facility-profile";
import {stateLabel} from "../../../lib/clinical/server-message";
import {bff,reason,uuid} from "../../../lib/clinical-bff";
import {classifyQuery,phoneSearchRequest,searchRequest} from "../../../lib/registry/patient-search";
import {call as billingCall} from "../../../lib/billing-and-cashier/client";
import {announceQueueChanged} from "../../../lib/billing-and-cashier/queue-events";
import {staffName,useStaffNames,type StaffList} from "../../notes/use-staff-names";
import {PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../../print/Letterhead";
import {currentPrintRelease,printWithRelease,subscribePrintRelease} from "../../print/print-release";
import {useLab,useLabList,usePatientLabel,useTestNames,rows,s,when,words,type Row} from "../lab-kit";
import {canCallPatient,labStepFor,type LabStep} from "../lab-workflow";
import {asCode,plainCode,type Lang} from "../lab-text";
import {printLabel} from "../specimen-label";
import {useSteps} from "./LabDrawnFrame";
import {PrintWorklist} from "../LabWorklistPrint";
import {pages,f} from "../lab-classes";

const L=(lang:Lang)=>(en:string,fr:string)=>lang==="fr"?fr:en;
const cols=(c:string)=>({"--cols":c} as CSSProperties);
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
const initials=(name:string)=>name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join("").toUpperCase()||"—";

export function Flow({now}:{now:number}){
 const {lang}=useLab();const say=L(lang);
 return <div className={f.steps} role="list" aria-label={say("Steps of a laboratory order","Étapes d’une demande de laboratoire")}>{FLOW.map(([en,fr],i)=><div key={en} role="listitem" className={i<now?f.done:i===now?f.now:undefined} aria-current={i===now?"step":undefined}>{say(en,fr)}{i<now&&<span className={f.srOnly}> ({say("done","fait")})</span>}</div>)}</div>;
}
function Pill({tone,children}:{tone:string;children:ReactNode}){return <span className={pages.pill+" "+(pages[tone]??"")}>{children}</span>;}
function Priority({code}:{code:unknown}){const {lang}=useLab();const c=s(code);return <Pill tone={c==="ROUTINE"?"info":"stat"}>{c==="STAT"?"STAT":stateLabel(c,lang)}</Pill>;}
function Stage({status}:{status:unknown}){const {lang}=useLab();const x=STAGE[s(status)];return x?<Pill tone={x[3]}>{L(lang)(x[1],x[2])}</Pill>:<Pill tone="muted">{plainCode(s(status),lang)}</Pill>;}
function NotYet({children,icon}:{children:ReactNode;icon:ReactNode}){
 const {lang}=useLab();const say=L(lang);
 return <button type="button" className={pages.chip} disabled aria-describedby="lab-not-yet">{icon}{children}<span className={f.new}>{say("Not available yet","Pas encore disponible")}</span></button>;
}
function NotYetReason(){const {lang}=useLab();return <span id="lab-not-yet" className={f.srOnly}>{L(lang)("The laboratory service does not offer this yet.","Le service de laboratoire ne le propose pas encore.")}</span>;}
/** The name and the drawn second line of each listed patient: patient number, sex, age, from the patient registry. What is not recorded is left out. */
function usePeople(list:Row[]){
 const {lang}=useLab();
 const known=usePatientIdentities(list.map(r=>s(r.patientId).toLowerCase()).filter(id=>uuid.test(id)));
 return (patientId:unknown)=>{const id=s(patientId).toLowerCase(),who=known[id];
  return {name:who?.name??(who?.loading?L(lang)("Loading name…","Chargement du nom…"):recordNumber(id)),
   sub:[recordNumber(id),[sexShort(who?.sex,lang),who?.age!=null?String(who.age):""].filter(Boolean).join(", ")].filter(Boolean).join(" · ")};};
}
/** The drawn patient cell: round initials, name, second line. Pressing it opens the patient panel. */
export function Who({patientId,name,sub}:{patientId:unknown;name:string;sub:string}){
 const {openPatient}=useSteps();
 return <button type="button" className={f.who} onClick={()=>openPatient(s(patientId).toLowerCase())}><span className={f.av} aria-hidden="true">{initials(name)}</span><span><b>{name}</b><small>{sub}</small></span></button>;
}
const urgentPriority=(p:unknown)=>["STAT","ASAP","URGENT"].includes(s(p));
function Row5({c,cells,urgent}:{c:string;cells:ReactNode[];urgent?:boolean}){return <div className={urgent?pages.row+" "+pages.rowUrgent:pages.row} style={cols(c)}>{cells.map((x,i)=><div key={i}>{x}</div>)}</div>;}

// ---------------- Samples ----------------
type Chip={key:string;en:string;fr:string;match:(r:Row)=>boolean};
const SAMPLE_CHIPS:Chip[]=[{key:"all",en:"All",fr:"Tout",match:r=>["REQUESTED","ACCEPTED","RECOLLECT_REQUIRED","COLLECTED"].includes(s(r.status))},{key:"new",en:"New requests",fr:"Nouvelles demandes",match:r=>r.status==="REQUESTED"},
 {key:"collect",en:"To collect",fr:"À prélever",match:r=>r.status==="ACCEPTED"||r.status==="RECOLLECT_REQUIRED"},{key:"receive",en:"To receive",fr:"À réceptionner",match:r=>r.status==="COLLECTED"},
 {key:"received",en:"Received",fr:"Reçu",match:r=>["RECEIVED","PROCESSED","VERIFIED"].includes(s(r.status))}];
export function Samples(){
 const {lang,t}=useLab();const say=L(lang);const {openOrder,openRegister,openScan,changed}=useSteps();
 const orders=useLabList("orders","orders");const testNames=useTestNames();
 const person=usePeople(orders.rows??[]);
 const [chip,setChip]=useState("all");
 useEffect(()=>{if(changed)void orders.load();},[changed]);// eslint-disable-line react-hooks/exhaustive-deps
 const list=(orders.rows??[]).filter(SAMPLE_CHIPS.find(c=>c.key===chip)!.match).sort((a,b)=>urgent(a,b,"requestedAt"));
 return <div className={pages.page}>
  <div className={pages.bar}>{SAMPLE_CHIPS.map(c=><button key={c.key} type="button" className={pages.chip} aria-pressed={chip===c.key} onClick={()=>setChip(c.key)}>{say(c.en,c.fr)} ({orders.rows?orders.rows.filter(c.match).length:"—"})</button>)}
   <span className={pages.spacer}/><button type="button" className={pages.chip} aria-haspopup="dialog" onClick={openScan}><QrCode aria-hidden="true"/>{say("Scan","Scanner")}</button>
   <button type="button" className={pages.chip+" "+pages.chipPrimary} onClick={openRegister}><Plus aria-hidden="true"/>{say("Register sample","Enregistrer un échantillon")}</button></div>
  <Flow now={1}/>
  {!orders.rows?<p className={pages.empty} role="status">{orders.failed?t.listFailedTitle:t.loading}</p>
   :list.length?list.map(r=>{const stage=stageOf(r),st=STAGE[stage]?.[0]??6,rej=r.status==="RECOLLECT_REQUIRED";return <Row5 key={s(r.orderId)} urgent={urgentPriority(r.priority)} c="250px 1fr 100px 120px 190px" cells={[
    <Who key="w" patientId={r.patientId} {...person(r.patientId)}/>,
    <><b>{testNames(r.testCodes)}</b><small>{say("requested","demandé")} {when(r.requestedAt)}</small></>,<Priority code={r.priority}/>,<Stage status={stage}/>,
    <div className={pages.bar} style={{margin:0}}><button type="button" className={pages.chip+" "+pages.chipPrimary} onClick={()=>openOrder(s(r.orderId))}>{rej?say("Collect again","Prélever à nouveau"):say(...NEXT[Math.min(st,6)])}</button>
     {r.status==="COLLECTED"&&<button type="button" className={pages.chip} onClick={()=>openOrder(s(r.orderId),true)}>{say("Reject","Rejeter")}</button>}</div>]}/>;})
   :<p className={pages.empty} role="status">{say("Nothing here.","Rien ici.")}</p>}
  {orders.failed&&orders.rows&&<p className={pages.empty}>{t.refreshFailed}</p>}
 </div>;
}

// ---------------- Worklist ----------------
const BENCH_CHIPS:Chip[]=[{key:"all",en:"All",fr:"Tout",match:r=>r.orderStatus==="RECEIVED"||r.orderStatus==="PROCESSED"},{key:"enter",en:"To enter",fr:"À saisir",match:r=>r.orderStatus==="RECEIVED"},
 {key:"validate",en:"To validate",fr:"À valider",match:r=>r.orderStatus==="PROCESSED"},{key:"stat",en:"STAT and urgent",fr:"STAT et urgents",match:r=>(r.orderStatus==="RECEIVED"||r.orderStatus==="PROCESSED")&&s(r.priority)!=="ROUTINE"}];
export function Worklist(){
 const {lang,t}=useLab();const say=L(lang);const {openOrder,changed}=useSteps();
 const bench=useLabList("worklist","specimens");const testNames=useTestNames();
 const person=usePeople(bench.rows??[]);
 const [chip,setChip]=useState("all");
 useEffect(()=>{if(changed)void bench.load();},[changed]);// eslint-disable-line react-hooks/exhaustive-deps
 const list=(bench.rows??[]).filter(BENCH_CHIPS.find(c=>c.key===chip)!.match).sort((a,b)=>urgent(a,b,"receivedAt"));
 return <div className={pages.page}>
  <div className={pages.bar}>{BENCH_CHIPS.map(c=><button key={c.key} type="button" className={pages.chip} style={c.key==="stat"&&chip!==c.key?{borderColor:"var(--danger)",color:"var(--danger)"}:undefined} aria-pressed={chip===c.key} onClick={()=>setChip(c.key)}>{say(c.en,c.fr)} ({bench.rows?bench.rows.filter(c.match).length:"—"})</button>)}
   <span className={pages.spacer}/><PrintWorklist list={bench} className={pages.chip}/></div>
  <Flow now={3}/>
  {!bench.rows?<p className={pages.empty} role="status">{bench.failed?t.listFailedTitle:t.loading}</p>
   :list.length?list.map(r=><Row5 key={s(r.specimenId)} urgent={urgentPriority(r.priority)} c="250px 1fr 100px 120px 190px" cells={[
    <Who key="w" patientId={r.patientId} {...person(r.patientId)}/>,
    <><b>{testNames(r.testCodes)}</b><small>{[plainCode(s(r.specimenTypeCode),lang),s(r.accessionNo)].filter(Boolean).join(" · ")||"—"} · {r.requestedAt?say("requested","demandé"):say("received","reçu")} {when(r.requestedAt??r.receivedAt)}</small></>,<Priority code={r.priority}/>,<Stage status={r.orderStatus}/>,
    <button key="n" type="button" className={pages.chip+" "+pages.chipPrimary} onClick={()=>openOrder(s(r.orderId))}>{r.orderStatus==="PROCESSED"?say("Validate","Valider"):say("Enter result","Saisir le résultat")}</button>]}/>)
   :<p className={pages.empty} role="status">{say("Nothing here.","Rien ici.")}</p>}
  {bench.failed&&bench.rows&&<p className={pages.empty}>{t.refreshFailed}</p>}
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
function Problem({text}:{text:string}){return text?<p className={f.err} role="alert">{text}</p>:null;}
const nowLocal=()=>{const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,16);};
const fromLocal=(v:string)=>{const d=new Date(v);return Number.isFinite(d.getTime())?d.toISOString():"";};
const ver=(x:Row|undefined)=>Number.isSafeInteger(x?.version)?{expectedVersion:x!.version as number}:{};

/** One order, on its step. The panel reads the order, its results and its reports from the service each time it opens. */
export function OrderPanel({id,problem,reject,correct}:{id:string;problem:string;reject?:boolean;correct?:boolean}){
 const {lang,get}=useLab();const say=L(lang);const staff=useCurrentStaff();
 const [order,setOrder]=useState<Row|null>(null),[results,setResults]=useState<Row[]>([]),[reports,setReports]=useState<Row[]>([]),[failed,setFailed]=useState(false);
 const load=useCallback(async()=>{
  const [o,r,p]=await Promise.all([get<Row>("orders/"+id),get<{results:Row[]}>("orders/"+id+"/results"),get<{reports:Row[]}>("orders/"+id+"/reports",true)]);
  if(!o||s(o.orderId).toLowerCase()!==id||!r){setFailed(true);return;}
  setOrder(o);setResults(rows(r.results));setReports(rows(p?.reports));
 },[get,id]);
 useEffect(()=>{void load();},[load]);
 if(failed)return <><h3 id="lab-step-title">{say("Laboratory order","Demande de laboratoire")}</h3><W tone="r" icon={<AlertTriangle aria-hidden="true"/>}>{say("This order could not be read. Nothing was changed.","Cette demande n’a pas pu être lue. Rien n’a été modifié.")}</W></>;
 if(!order)return <><h3 id="lab-step-title">{say("Laboratory order","Demande de laboratoire")}</h3><p className={pages.empty} role="status">{say("Loading…","Chargement…")}</p></>;
 // A correction of a released report leaves the order VERIFIED, so the step is read from its results: an entered value waits for a second person
 // first; then, when the latest report does not carry every current value, the corrected report is released; only then is the report shown.
 const latest=reports[reports.length-1],entered=results.filter(r=>r.status==="ENTERED"),inReport=new Set(words(latest?.resultIds));
 const step:LabStep|"report"|"releaseCorrection"=(order.status==="PROCESSED"||order.status==="VERIFIED")&&entered.length?(entered.every(r=>mineToCheck(r,staff))?"awaitVerify":"verify")
  :order.status==="VERIFIED"&&latest?(results.some(r=>r.status==="VERIFIED"&&!inReport.has(s(r.resultId)))?"releaseCorrection":"report")
  :labStepFor(order,results,staff);
 const props={order,results,reports,problem};
 // The row button "Reject" opens the form at once, also for the person who collected the sample: rejecting needs no second person.
 if(reject&&(step==="receive"||step==="awaitReceipt"))return <Receive {...props} direct/>;
 switch(step){
  case "accept":return <Accept {...props}/>;
  case "collect":return <Collect {...props}/>;
  case "awaitReceipt":return <Waiting {...props} title={say("Receive sample","Réceptionner l’échantillon")} now={2} text={say("You collected this sample, so another member of the laboratory team must receive it.","Vous avez prélevé cet échantillon : un autre membre du laboratoire doit le réceptionner.")}/>;
  case "receive":return <Receive {...props}/>;
  case "enter":return <Enter {...props}/>;
  case "awaitVerify":return <Waiting {...props} title={say("Validate result","Valider le résultat")} now={4} text={say("You entered or accepted these results, so another qualified person must validate them.","Vous avez saisi ou accepté ces résultats : une autre personne qualifiée doit les valider.")}/>;
  case "verify":return <Validate {...props}/>;
  case "release":return <Release {...props}/>;
  case "releaseCorrection":return <ReleaseCorrection {...props}/>;
  case "report":return <Report {...props} correct={correct}/>;
  default:return <><h3 id="lab-step-title">{say("Laboratory order","Demande de laboratoire")}</h3><Ident patientId={order.patientId} detail={stateLabel(order.status,lang)}/><p className={pages.empty}>{say("There is nothing more to do on this order.","Il n’y a plus rien à faire sur cette demande.")}</p></>;
 }
}
/** A value the reader entered, or accepted from an analyser: somebody else must validate it. The laboratory service and the database refuse it too. */
function mineToCheck(r:Row,staff:string|null|undefined){const me=(staff??"").toLowerCase();return !!me&&(s(r.enteredBy).toLowerCase()===me||s(r.acceptedBy).toLowerCase()===me);}
type P={order:Row;results:Row[];reports:Row[];problem:string};
function Head({title,now,order}:{title:string;now?:number;order:Row}){
 const testNames=useTestNames();
 return <><h3 id="lab-step-title">{title}</h3>{now!==undefined&&<Flow now={now}/>}<Ident patientId={order.patientId} detail={testNames(order.tests??order.testCodes)} priority={order.priority}/></>;
}
function Waiting({order,title,now,text}:P&{title:string;now:number;text:string}){return <><Head title={title} now={now} order={order}/><W tone="y" icon={<Users aria-hidden="true"/>}>{text}</W></>;}

/** Reasons a laboratory gives when it returns a request to the doctor (POST orders/{id}/return, V860). */
const RETURN_WHY:[string,string,string][]=[["INCOMPLETE_REQUEST","Request incomplete","Demande incomplète"],["TEST_NOT_OFFERED","Test not offered here","Examen non réalisé ici"],["DUPLICATE_REQUEST","Duplicate request","Demande en double"],["WRONG_PATIENT_OR_TEST","Wrong patient or test","Mauvais patient ou examen"]];
/** Drawn "Payment: cleared": the cashier's state of the ordered tests, read from billing. Information only; a failed read is said, never shown as unpaid. */
function PaymentLine({order}:{order:Row}){
 const {lang}=useLab();const say=L(lang);
 const [state,setState]=useState("loading");
 const items=(Array.isArray(order.itemIds)?order.itemIds:[]).map(s).join(",");
 useEffect(()=>{let live=true;setState("loading");
  void Promise.all(items.split(",").filter(Boolean).map(item=>billingCall<{paymentState:string}>("GET","lab-payment",{query:{item}}))).then(all=>{
   if(!live)return;
   if(!all.length||all.some(r=>!r.ok)){setState(all.some(r=>!r.ok&&r.status===403)?"denied":"failed");return;}
   const states=all.map(r=>r.ok?s(r.data?.paymentState):"");
   const clear=states.filter(x=>x==="PAID"||x==="NOTHING_DUE").length;
   setState(clear===states.length?"cleared":clear||states.includes("PART_PAID")?"part":states.includes("UNPAID")?"unpaid":"uncharged");
  });
  return()=>{live=false;};},[items]);
 const words:Record<string,[string,string]>={loading:["reading…","lecture…"],cleared:["cleared","réglé"],part:["part paid","réglé en partie"],unpaid:["not paid yet","pas encore réglé"],
  uncharged:["not charged yet","pas encore facturé"],denied:["your account may not see it","votre compte ne peut pas le voir"],failed:["could not be read","n’a pas pu être lu"]};
 return <W tone="b" icon={<Info aria-hidden="true"/>}>{say("Payment: ","Paiement : ")}{say(...words[state]!)}{say(". Urgent and STAT are never held for payment.",". Les urgences et les STAT ne sont jamais retenues pour paiement.")}</W>;
}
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
  <div className={f.m}><b>{say("Requested by","Demandé par")} {s(order.requestedByName)||staffName(people,s(order.orderingClinicianId)||null,lang)}</b><small>{when(order.requestedAt)}{s(order.indication)?" · “"+s(order.indication)+"”":""}</small></div>
  <PaymentLine order={order}/>
  {returning&&<><label htmlFor="lr-why">{say("Why it goes back","Motif du renvoi")}</label><select id="lr-why" className={f.in} value={why} onChange={e=>setWhy(e.target.value)}><option value="">—</option>{RETURN_WHY.map(o=><option key={o[0]} value={o[0]}>{lang==="fr"?o[2]:o[1]}</option>)}</select>
   <label htmlFor="lr-note">{say("Note for the doctor","Note pour le médecin")}</label><input id="lr-note" className={f.in} maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/></>}
  <Problem text={err||problem}/>
  <div className={f.acts}><Act primary onClick={()=>void post("orders/"+s(order.orderId)+"/accept",{...ver(order)}).then(ok=>ok&&toast(say("Request accepted","Demande acceptée")))}><Check aria-hidden="true"/>{say("Accept","Accepter")}</Act>
   <Act onClick={()=>returning?void giveBack():setReturning(true)}><RefreshCw aria-hidden="true"/>{say("Return to doctor","Renvoyer au médecin")}</Act></div></>;
}

function Collect({order,problem}:P){
 const {lang,post,confirm}=useLab();const say=L(lang);const {toast,close}=useSteps();const testNames=useTestNames();const patient=usePatientLabel(order.patientId);
 const waiting=rows(order.specimens).filter(x=>x.status==="AWAITING_COLLECTION");
 const [pick,setPick]=useState(s(waiting[0]?.specimenId));const chosen=waiting.find(x=>s(x.specimenId)===pick)??waiting[0];
 const [checks,setChecks]=useState<string[]>([]),[type,setType]=useState(""),[container,setContainer]=useState(""),[at,setAt]=useState(nowLocal),[readback,setReadback]=useState("");
 const [cancelWhy,setCancelWhy]=useState(""),[cancelling,setCancelling]=useState(false),[err,setErr]=useState("");
 const typeName=plainCode(s(chosen?.specimenTypeCode),lang)||"—";
 const call=(callOutcome:"CALLED"|"NO_ANSWER")=>void post("orders/"+s(order.orderId)+"/call",{callOutcome,...ver(order)}).then(ok=>ok&&toast(callOutcome==="CALLED"?say("Patient called to the collection room","Patient appelé en salle de prélèvement"):say("Recorded: no answer","Enregistré : pas de réponse")));
 const submit=()=>{
  if(!chosen)return setErr(say("No sample waits for collection on this order.","Aucun échantillon n’attend de prélèvement sur cette demande."));
  if(checks.length<2)return setErr(say("Tick at least two identity checks.","Cochez au moins deux vérifications d’identité."));
  if(!type)return setErr(say("Confirm the sample type.","Confirmez le type d’échantillon."));
  if(!container.trim())return setErr(say("Say which container you used.","Indiquez le contenant utilisé."));
  if(!fromLocal(at))return setErr(say("Give the collection time.","Indiquez l’heure du prélèvement."));
  if(!ACCESSION.test(readback.trim().toUpperCase())||readback.trim().toUpperCase()!==s(chosen.accessionNo))return setErr(say("Type the specimen number exactly as read from the label.","Saisissez le numéro d’échantillon exactement comme lu sur l’étiquette."));
  setErr("");
  void post("specimens/"+s(chosen.specimenId)+"/collect",{identifiersVerified:checks,labelReadback:readback.trim().toUpperCase(),containerCode:container.trim(),collectedAt:fromLocal(at),...ver(chosen)}).then(ok=>ok&&toast(say("Sample collected","Échantillon prélevé")));
 };
 const cancel=async()=>{
  const code=asCode(cancelWhy);if(!reason.test(code))return setErr(say("Give the reason for cancelling.","Indiquez le motif de l’annulation."));
  if(!await confirm({title:say("Cancel order","Annuler la demande"),message:patient+" · "+testNames(order.tests??order.testCodes)+" · "+cancelWhy.trim(),confirmLabel:say("Cancel order","Annuler la demande")}))return;
  if(await post("orders/"+s(order.orderId)+"/cancel",{reasonCode:code,...ver(order)})){toast(say("Order cancelled with reason","Demande annulée avec motif"));close();}
 };
 const label=()=>{if(chosen)printLabel({accession:s(chosen.accessionNo),patient,recordNo:recordNumber(s(order.patientId)),tests:testNames(order.tests??order.testCodes),type:typeName,collectedAt:showTime(fromLocal(at)||new Date().toISOString()),lang,recollect:!!chosen.replacesSpecimenId});};
 return <><Head title={say("Collect sample","Prélever l’échantillon")} now={1} order={order}/>
  {order.status==="RECOLLECT_REQUIRED"&&<W tone="r" icon={<RefreshCw aria-hidden="true"/>}>{say("The earlier sample was rejected. Collect again.","L’échantillon précédent a été rejeté. Prélevez à nouveau.")}</W>}
  {waiting.length>1&&<><label htmlFor="lc-pick">{say("Sample","Échantillon")}</label><select id="lc-pick" className={f.in} value={pick} onChange={e=>setPick(e.target.value)}>{waiting.map(x=><option key={s(x.specimenId)} value={s(x.specimenId)}>{s(x.accessionNo)} · {plainCode(s(x.specimenTypeCode),lang)}</option>)}</select></>}
  <W tone="y" icon={<IdCard aria-hidden="true"/>}>{say("Check identity with the patient. Tick at least two.","Vérifiez l’identité avec le patient. Cochez-en au moins deux.")}</W>
  {IDENTITY.map((c,i)=><label key={c} className={f.check}><input type="checkbox" checked={checks.includes(c)} onChange={e=>setChecks(x=>e.target.checked?[...x,c]:x.filter(y=>y!==c))}/>{say(...([["Full name","Nom complet"],["Date of birth","Date de naissance"],["Hospital number","Numéro d’hôpital"],["National identity number","Numéro d’identité nationale"]] as [string,string][])[i])}</label>)}
  <label htmlFor="lc-type">{say("Sample type","Type d’échantillon")}</label><select id="lc-type" className={f.in} value={type} onChange={e=>setType(e.target.value)}><option value="">{say("Confirm the type…","Confirmez le type…")}</option><option value="ok">{typeName}</option></select>
  <label htmlFor="lc-cont">{say("Container used","Contenant utilisé")}</label><input id="lc-cont" className={f.in} value={container} onChange={e=>setContainer(e.target.value)}/>
  <label htmlFor="lc-at">{say("Collection time","Heure du prélèvement")}</label><DateInput id="lc-at" type="datetime-local" className={f.in} value={at} onChange={e=>setAt(e.target.value)}/>
  {chosen&&<div className={f.m+" "+f.code}><b aria-hidden="true">||||| || |||| |||</b><small>{s(chosen.accessionNo)} · {patient} · {typeName}</small></div>}
  <label htmlFor="lc-read">{say("Specimen number read from the label","Numéro d’échantillon lu sur l’étiquette")}</label><input id="lc-read" className={f.in} value={readback} autoComplete="off" spellCheck={false} onChange={e=>setReadback(e.target.value)}/>
  {cancelling&&<><label htmlFor="lc-why">{say("Reason for cancelling","Motif de l’annulation")}</label><input id="lc-why" className={f.in} value={cancelWhy} onChange={e=>setCancelWhy(e.target.value)}/></>}
  <Problem text={err||problem}/>
  <div className={f.acts}>
   <Act off={!canCallPatient(order)} onClick={()=>call("CALLED")}><Phone aria-hidden="true"/>{say("Call patient","Appeler le patient")}</Act>
   <Act off={!order.lastCalledAt} onClick={()=>call("NO_ANSWER")}><PhoneMissed aria-hidden="true"/>{say("No answer","Pas de réponse")}</Act>
   <Act onClick={()=>cancelling?void cancel():setCancelling(true)}><X aria-hidden="true"/>{say("Cancel order","Annuler la demande")}</Act>
   <Act off={!chosen} onClick={label}><Printer aria-hidden="true"/>{say("Print label","Imprimer l’étiquette")}</Act>
   <Act primary onClick={submit}><Check aria-hidden="true"/>{say("Collected","Prélevé")}</Act></div></>;
}

function Receive({order,problem,direct=false}:P&{direct?:boolean}){
 const {lang,post,get}=useLab();const say=L(lang);const {toast,close}=useSteps();
 const collected=rows(order.specimens).filter(x=>x.status==="COLLECTED"&&(direct||x.collectedByMe!==true));
 const [pick,setPick]=useState("");const chosen=collected.find(x=>s(x.specimenId)===pick)??collected[0];
 const [checks,setChecks]=useState([false,false,false]),[readback,setReadback]=useState(""),[rejecting,setRejecting]=useState(direct),[why,setWhy]=useState(""),[note,setNote]=useState(""),[err,setErr]=useState("");
 const [reasons,setReasons]=useState<Row[]|null>(null);
 useEffect(()=>{if(rejecting&&!reasons)void get<{versions:Row[]}>("config/REJECTION_REASON",true).then(r=>setReasons(rows(r?.versions).filter(v=>v.status==="ACTIVE")));},[rejecting,reasons,get]);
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
   <W tone="y" icon={<Users aria-hidden="true"/>}>{say("A second person receives what someone else collected.","Une seconde personne réceptionne ce qu’une autre a prélevé.")}</W>
   {([["Label matches the request","L’étiquette correspond à la demande"],["Enough volume","Volume suffisant"],["No clot or haemolysis","Ni caillot ni hémolyse"]] as [string,string][]).map(([en,fr],i)=><label key={en} className={f.check}><input type="checkbox" checked={checks[i]} onChange={e=>setChecks(x=>x.map((v,k)=>k===i?e.target.checked:v))}/>{say(en,fr)}</label>)}
   <label htmlFor="lr-read">{say("Specimen number read from the label","Numéro d’échantillon lu sur l’étiquette")}</label><input id="lr-read" className={f.in} value={readback} autoComplete="off" spellCheck={false} onChange={e=>setReadback(e.target.value)}/>
   <Problem text={err||problem}/>
   <div className={f.acts}><Act primary off={!chosen} onClick={receive}><Check aria-hidden="true"/>{say("Record receipt","Enregistrer la réception")}</Act><Act off={!chosen} onClick={()=>{setRejecting(true);setErr("");}}><X aria-hidden="true"/>{say("Reject sample","Rejeter l’échantillon")}</Act></div>
  </>:<>
   <label htmlFor="lr-why">{say("Reason","Motif")}</label><select id="lr-why" className={f.in} value={why} onChange={e=>setWhy(e.target.value)}><option value="">{reasons?say("Choose…","Choisir…"):say("Loading…","Chargement…")}</option>{(reasons??[]).map(r=><option key={s(r.reasonCode)} value={s(r.reasonCode)}>{s(r.display)||plainCode(s(r.reasonCode),lang)}</option>)}</select>
   {reasons&&!reasons.length&&<p className={f.err}>{say("The hospital has no rejection reason set. An administrator adds them in the laboratory settings.","L’hôpital n’a aucun motif de rejet. Un administrateur les ajoute dans les paramètres du laboratoire.")}</p>}
   <label htmlFor="lr-note">{say("Note","Note")}</label><input id="lr-note" className={f.in} value={note} onChange={e=>setNote(e.target.value)}/>
   <W tone="y" icon={<RefreshCw aria-hidden="true"/>}>{say("The sample goes back to “Collect again” and the doctor is told.","L’échantillon repasse à « Prélever à nouveau » et le médecin est prévenu.")}</W>
   <Problem text={err||problem}/>
   <div className={f.acts}><Act primary onClick={reject}><X aria-hidden="true"/>{say("Reject","Rejeter")}</Act></div>
  </>}</>;
}

type Line={key:string;test:string;analyte:string;current?:Row};
function useLines(order:Row,results:Row[],specimen:string){
 return rows(order.panels).flatMap(p=>words(p.requiredAnalytes).map((analyte):Line=>{const test=s(p.testCode);
  const mine=results.filter(r=>s(r.specimenId)===specimen&&s(r.testCode)===test&&s(r.analyteCode)===analyte);
  return {key:test+"|"+analyte,test,analyte,current:[...mine].reverse().find(r=>r.status==="ENTERED"||r.status==="VERIFIED")};}));
}
function Enter({order,results,problem}:P){
 const {lang,post,get}=useLab();const say=L(lang);const {toast}=useSteps();const testNames=useTestNames();
 const specimen=s(rows(order.specimens).find(x=>x.status==="RECEIVED")?.specimenId);
 const lines=useLines(order,results,specimen);
 const [vals,setVals]=useState<Record<string,{value:string;unit:string}>>({}),[kind,setKind]=useState("QUANTITY"),[method,setMethod]=useState(""),[at,setAt]=useState(nowLocal),[err,setErr]=useState("");
 const [ranges,setRanges]=useState<Record<string,Row>>({});
 const [analyzers,setAnalyzers]=useState<Row[]|null>(null),[analyzer,setAnalyzer]=useState("");
 useEffect(()=>{void get<{analyzers:Row[]}>("analyzers",true).then(r=>setAnalyzers(r?rows(r.analyzers):[]));},[get]);
 useEffect(()=>{void get<{versions:Row[]}>("config/REFERENCE_INTERVAL",true).then(r=>{const m:Record<string,Row>={};for(const v of rows(r?.versions))if(v.status==="ACTIVE")m[s(v.testCode)+"|"+s(v.analyteCode)]=v;setRanges(m);});},[get]);
 const val=(l:Line)=>vals[l.key]??{value:l.current&&l.current.status!=="VERIFIED"?rawValue(l.current):"",unit:s(l.current?.unit)||s(ranges[l.key]?.unit)};
 const submit=async()=>{
  const todo=lines.filter(l=>l.current?.status!=="VERIFIED"&&val(l).value.trim()&&(!l.current||val(l).value.trim()!==rawValue(l.current)||val(l).unit.trim()!==s(l.current.unit)));
  if(!specimen)return setErr(say("No received sample on this order.","Aucun échantillon reçu sur cette demande."));
  if(!todo.length)return setErr(say("Type at least one result.","Saisissez au moins un résultat."));
  if(!fromLocal(at))return setErr(say("Give the time it was measured.","Indiquez l’heure de la mesure."));
  if(kind==="QUANTITY"&&todo.some(l=>!val(l).unit.trim()))return setErr(say("Give the unit of each number.","Indiquez l’unité de chaque nombre."));
  setErr("");
  for(const l of todo){const v=val(l);
   const body={testCode:l.test,analyteCode:l.analyte,valueKind:kind,value:kind==="NOT_PERFORMED"?asCode(v.value):v.value.trim(),observedAt:fromLocal(at),...(kind==="QUANTITY"?{unit:v.unit.trim()}:{}),...(method.trim()?{methodCode:method.trim()}:{}),...(analyzer?{analyzerCode:analyzer}:{})};
   if(!await(l.current?post("results/"+s(l.current.resultId)+"/supersede",body):post("specimens/"+specimen+"/results",body)))return;
  }
  toast(say("Result saved, waiting for a second person","Résultat enregistré, en attente d’une seconde personne"));
 };
 const range=(l:Line)=>{const r=ranges[l.key];return r?s(r.lowerBound??"…")+"–"+s(r.upperBound??"…"):say("range not set","intervalle non défini");};
 return <><Head title={say("Enter result","Saisir le résultat")} now={3} order={order}/>
  {lines.map(l=><div key={l.key}><label htmlFor={"le-"+l.key}>{testNames(l.test)} · {plainCode(l.analyte,lang)} {say("result","résultat")}</label>
   <div className={f.f} style={{gap:8}}><input id={"le-"+l.key} className={f.in} value={val(l).value} disabled={l.current?.status==="VERIFIED"} placeholder={kind==="QUANTITY"?range(l):""} onChange={e=>setVals(x=>({...x,[l.key]:{...val(l),value:e.target.value}}))}/>
    {kind==="QUANTITY"&&<input className={f.in} style={{width:120}} aria-label={say("Unit","Unité")} value={val(l).unit} disabled={l.current?.status==="VERIFIED"} onChange={e=>setVals(x=>({...x,[l.key]:{...val(l),unit:e.target.value}}))}/>}</div></div>)}
  {!lines.length&&<p className={pages.empty}>{say("The tests of this order list no result line.","Les analyses de cette demande n’ont aucune ligne de résultat.")}</p>}
  <label htmlFor="le-an">{say("Analyzer","Automate")}</label><select id="le-an" className={f.in} value={analyzer} disabled={analyzers===null} onChange={e=>setAnalyzer(e.target.value)}>
   <option value="">{analyzers===null?say("Loading…","Chargement…"):say("Manual","Manuel")}</option>
   {(analyzers??[]).map(a=><option key={s(a.analyzerId)||s(a.analyzerCode)} value={s(a.analyzerCode)}>{s(a.display)} ({s(a.analyzerCode)})</option>)}</select>
  {analyzers!==null&&!analyzers.length&&<p className={pages.hint}>{say("No analyzer is registered yet. Register one on the Equipment page, or choose Manual.","Aucun automate n’est encore enregistré. Enregistrez-en un sur la page Équipements, ou choisissez Manuel.")}</p>}
  <label htmlFor="le-kind">{say("Result type","Type de résultat")}</label><select id="le-kind" className={f.in} value={kind} onChange={e=>setKind(e.target.value)}><option value="QUANTITY">{say("Number","Nombre")}</option><option value="TEXT">{say("Text","Texte")}</option><option value="NOT_PERFORMED">{say("Not done (give reason)","Non réalisé (motif)")}</option></select>
  <label htmlFor="le-m">{say("Method","Méthode")}</label><input id="le-m" className={f.in} value={method} placeholder={say("optional","facultatif")} onChange={e=>setMethod(e.target.value)}/>
  <label htmlFor="le-at">{say("Measured at","Mesuré à")}</label><DateInput id="le-at" type="datetime-local" className={f.in} value={at} onChange={e=>setAt(e.target.value)}/>
  <Problem text={err||problem}/>
  <div className={f.acts}><Act primary onClick={()=>void submit()}><Send aria-hidden="true"/>{say("Submit for verification","Envoyer pour vérification")}</Act></div></>;
}

/** The stored value: the results reads give valueNumeric or valueText by kind; the critical list gives one text, value. */
export function rawValue(r:Row){return s(r.value??(r.valueKind==="QUANTITY"?r.valueNumeric:r.valueText)??r.valueNumeric);}
/** The value as a person reads it, with its unit. A test that was not done shows its reason in words. */
export function valueWords(r:Row,lang:Lang){
 if(r.valueKind==="NOT_PERFORMED")return L(lang)("Not done","Non réalisé")+(rawValue(r)?" ("+plainCode(rawValue(r),lang)+")":"");
 return [rawValue(r),s(r.unit)].filter(Boolean).join(" ")||"—";
}
export function resultLine(r:Row,testNames:(c:unknown)=>string,lang:Lang){return [testNames(r.testCode),plainCode(s(r.analyteCode),lang)+":",valueWords(r,lang)].join(" ");}
const rangeText=(r:Row)=>r.referenceLower!=null||r.referenceUpper!=null?s(r.referenceLower??"…")+"–"+s(r.referenceUpper??"…"):"";
/** The reason of a correction in the drawn words; any other stored code is read as words. */
const amendWhy=(code:unknown,lang:Lang)=>{const x=AMEND.find(([en])=>asCode(en)===s(code));return x?L(lang)(x[0],x[1]):plainCode(s(code),lang);};
function Flag({r}:{r:Row}){const {lang}=useLab();const v=s(r.interpretation);if(!v||v==="NOT_EVALUATED")return null;return <span className={v.startsWith("CRITICAL")?pages.red:undefined}> · {stateLabel(v,lang)}</span>;}
function Validate({order,results,problem}:P){
 const {lang,post,get}=useLab();const say=L(lang);const {toast}=useSteps();const testNames=useTestNames();const staff=useCurrentStaff();const names=useStaffNames();
 const entered=results.filter(r=>r.status==="ENTERED");
 // What this person may send back, and what they may validate: never their own value, never an analyser value nobody accepted yet.
 const others=entered.filter(r=>!mineToCheck(r,staff)),ready=others.filter(r=>r.acceptanceRequired!==true);
 const [returning,setReturning]=useState(false),[why,setWhy]=useState(""),[err,setErr]=useState("");
 const verify=async(list:Row[])=>{for(const r of list)if(!await post("results/"+s(r.resultId)+"/verifications",{decision:"VERIFIED"}))return false;return true;};
 const all=async()=>{
  const open=await get<{orders:Row[]}>("orders/status/PROCESSED");if(!open)return setErr(say("The orders waiting for validation could not be read.","Les demandes à valider n’ont pas pu être lues."));
  let n=0;
  for(const o of rows(open.orders)){const r=await get<{results:Row[]}>("orders/"+s(o.orderId)+"/results");const mine=rows(r?.results).filter(x=>x.status==="ENTERED"&&!mineToCheck(x,staff)&&x.acceptanceRequired!==true);
   if(!await verify(mine))break;n+=mine.length;}
  toast(n+" "+say("results verified","résultats vérifiés"));
 };
 const back=async()=>{if(!why.trim())return setErr(say("Say what must be entered again.","Indiquez ce qui doit être ressaisi."));
  for(const r of others)if(!await post("results/"+s(r.resultId)+"/verifications",{decision:"RETURNED",note:why.trim()}))return;toast(say("Sent back to the bench","Renvoyé à la paillasse"));};
 return <><Head title={say("Validate result","Valider le résultat")} now={4} order={order}/>
  {entered.map(r=>{const old=r.amendsResultId?results.find(x=>s(x.resultId)===s(r.amendsResultId)):undefined;
   const before={valueKind:r.valueKind,valueNumeric:r.previousValueNumeric,valueText:r.previousValueText,unit:r.previousUnit};
   return <div key={s(r.resultId)} className={f.m}><b>{resultLine(r,testNames,lang)}<Flag r={r}/></b>
    {!!r.amendsResultId&&<small>{say("Correction of","Correction de")} {old?valueWords(old,lang):"—"} · {amendWhy(r.amendmentReasonCode,lang)}</small>}
    <small>{rangeText(r)?say("Range","Intervalle")+" "+rangeText(r)+" · ":""}{say("previous","précédent")}: {r.previousObservedAt?valueWords(before,lang)+" ("+when(r.previousObservedAt)+")":say("none","aucun")}</small>
    <small>{r.source==="INBOUND_SUBMISSION"?say("From the analyser","De l’automate")+" "+s(r.sourceSystem)+(r.acceptedBy?" · "+say("accepted by","accepté par")+" "+staffName(names,s(r.acceptedBy),lang):"")
     :say("Entered by","Saisi par")+" "+staffName(names,s(r.enteredBy),lang)} · {when(r.observedAt)}</small>
    {s(r.criticalToldTo)&&<small>{say("Critical value told to","Valeur critique signalée à")} {s(r.criticalToldTo)}</small>}
    {s(r.acceptanceNote)&&<small>{say("Comment","Commentaire")}: {s(r.acceptanceNote)}</small>}
    {r.acceptanceRequired===true?<small>{say("Not accepted yet. Accept it on the Analyser results page; another person then validates it here.","Pas encore accepté. Acceptez-le sur la page Résultats des automates ; une autre personne le valide ensuite ici.")}</small>
     :mineToCheck(r,staff)&&<small>{say("You entered or accepted this one: another person validates it.","Vous avez saisi ou accepté celui-ci : une autre personne le valide.")}</small>}</div>;})}
  <W tone="y" icon={<Users aria-hidden="true"/>}>{say("A second person validates.","Une seconde personne valide.")}</W>
  {returning&&<><label htmlFor="lv-why">{say("What must be entered again","Ce qui doit être ressaisi")}</label><input id="lv-why" className={f.in} value={why} onChange={e=>setWhy(e.target.value)}/></>}
  <Problem text={err||problem}/>
  <div className={f.acts}><Act primary off={!ready.length} onClick={()=>void verify(ready).then(ok=>ok&&toast(say("Result verified","Résultat vérifié")))}><ClipboardCheck aria-hidden="true"/>{say("Verify","Vérifier")}</Act>
   <Act onClick={()=>void all()}><CircleCheck aria-hidden="true"/>{say("Verify all entered results","Vérifier tous les résultats saisis")}</Act>
   <Act off={!others.length} onClick={()=>returning?void back():setReturning(true)}><RefreshCw aria-hidden="true"/>{say("Return for re-entry","Renvoyer pour ressaisie")}</Act></div></>;
}

function Release({order,results,problem}:P){
 const {lang,post}=useLab();const say=L(lang);const {toast}=useSteps();const testNames=useTestNames();const names=useStaffNames();
 const verified=results.filter(r=>r.status==="VERIFIED");
 return <><Head title={say("Release result","Libérer le résultat")} now={5} order={order}/>
  {verified.map(r=><div key={s(r.resultId)} className={f.m}><b>{resultLine(r,testNames,lang)}<Flag r={r}/></b><small>{say("Validated by","Validé par")} {staffName(names,s(r.verifiedBy),lang)}</small></div>)}
  <W tone="b" icon={<Send aria-hidden="true"/>}>{say("The doctor sees it at once. The patient sees it when the hospital allows it.","Le médecin le voit aussitôt. Le patient le voit quand l’hôpital le permet.")}</W>
  <Problem text={problem}/>
  <div className={f.acts}><Act primary onClick={()=>void post("orders/"+s(order.orderId)+"/report",{}).then(ok=>{if(ok){announceQueueChanged();toast(say("Released to the doctor","Libéré au médecin"));}})}><Send aria-hidden="true"/>{say("Release to doctor","Libérer au médecin")}</Act></div></>;
}

/**
 * Second half of a correction (drawing: the first report is kept, the new one is marked "Corrected" and the doctor is told). A second person has
 * validated the corrected value; this releases it as a new report version (POST reports/{id}/amendments), which sends the doctor's message.
 */
function ReleaseCorrection({order,results,reports,problem}:P){
 const {lang,post}=useLab();const say=L(lang);const {toast}=useSteps();const testNames=useTestNames();const names=useStaffNames();
 const latest=reports[reports.length-1],inReport=new Set(words(latest?.resultIds));
 const changed=results.filter(r=>r.status==="VERIFIED"&&!inReport.has(s(r.resultId)));
 const why=s(changed.find(r=>r.amendmentReasonCode)?.amendmentReasonCode);
 const release=()=>void post("reports/"+s(latest?.reportId)+"/amendments",{reasonCode:why}).then(ok=>{if(ok){announceQueueChanged();toast(say("Corrected report released to the doctor","Compte rendu corrigé libéré au médecin"));}});
 return <><Head title={say("Release the corrected report","Libérer le compte rendu corrigé")} now={5} order={order}/>
  {changed.map(r=>{const old=results.find(x=>s(x.resultId)===s(r.amendsResultId));return <div key={s(r.resultId)} className={f.m}><b>{resultLine(r,testNames,lang)}<Flag r={r}/></b>
   <small>{say("Correction of","Correction de")} {old?valueWords(old,lang):"—"} · {amendWhy(r.amendmentReasonCode,lang)}</small>
   <small>{say("Validated by","Validé par")} {staffName(names,s(r.verifiedBy),lang)} · {when(r.verifiedAt)}</small></div>;})}
  <W tone="y" icon={<RefreshCw aria-hidden="true"/>}>{say("The first report is kept. The new one is marked “Corrected” and the doctor is told.","Le premier compte rendu est conservé. Le nouveau est marqué « Corrigé » et le médecin est prévenu.")}</W>
  <Problem text={problem}/>
  <div className={f.acts}><Act primary off={!latest||!why} onClick={release}><Send aria-hidden="true"/>{say("Release to doctor","Libérer au médecin")}</Act></div></>;
}

const AMEND:[string,string][]=[["Wrong value typed","Valeur mal saisie"],["Repeated analysis","Analyse répétée"],["Wrong patient sample","Échantillon du mauvais patient"]];
/** The drawn flag of a value: H above the range, L below it, HH and LL beyond a critical limit. Read from the service's own judgement, never decided here. */
function flagLetters(r:Row){
 const v=s(r.interpretation);
 if(v==="CRITICAL_HIGH")return "HH";if(v==="CRITICAL_LOW")return "LL";
 if(v!=="OUTSIDE_REFERENCE")return v==="HIGH"?"H":v==="LOW"?"L":"";
 const n=Number(r.valueNumeric);
 return r.referenceUpper!=null&&n>Number(r.referenceUpper)?"H":r.referenceLower!=null&&n<Number(r.referenceLower)?"L":"!";
}
type Paper={order:Row;results:Row[];report:Row;critical:Row[]|null;tests:Record<string,Row>;names:StaffList;who?:PatientIdentity;model:ReturnType<typeof usePrintLetterhead>;lang:Lang;printedAt:string;printedBy:string};
/** The A4 paper of the drawing (report()): letterhead, patient block, results by test, comment, signatures, check code. It reads nothing itself, so the printed copy is complete at once. */
function ReportPaper({order,results,report,critical,tests,names,who,model,lang,printedAt,printedBy}:Paper){
 const say=L(lang);
 // The release service gives the check code when the paper is printed; before that there is none, and none is made up.
 const release=useSyncExternalStore(subscribePrintRelease,currentPrintRelease,()=>null);
 const used=new Set(results.map(r=>s(r.specimenId))),specimens=rows(order.specimens).filter(x=>used.has(s(x.specimenId)));
 const of=(k:string,show:(v:unknown)=>string)=>[...new Set(specimens.map(x=>show(x[k])).filter(Boolean))].join(", ")||"—";
 const time=(v:unknown)=>v?when(v):"",version=s(report.reportVersion)||"1",number=of("accessionNo",s);
 const facts:[string,string][]=[["Patient",who?.name??"—"],[say("Hospital number","Numéro d’hôpital"),recordNumber(s(order.patientId))],
  [say("Sex, age","Sexe, âge"),[sexLabel(who?.sex,lang),who?.age!=null?String(who.age):""].filter(Boolean).join(", ")],[say("Visit","Visite"),s(order.requestingUnit)||"—"],
  [say("Requested by","Demandé par"),staffName(names,s(order.orderingClinicianId),lang)],[say("Priority","Priorité"),order.priority==="STAT"?"STAT":stateLabel(order.priority,lang)],
  [say("Specimen","Échantillon"),of("specimenTypeCode",v=>plainCode(s(v),lang))],[say("Specimen number","Numéro d’échantillon"),number],
  [say("Requested","Demandé"),when(order.requestedAt)],[say("Collected","Prélevé"),of("collectedAt",time)],[say("Received","Reçu"),of("receivedAt",time)],[say("Released","Libéré"),when(report.releasedAt)]];
 const byTest=new Map<string,Row[]>();for(const r of results)byTest.set(s(r.testCode),[...(byTest.get(s(r.testCode))??[]),r]);
 // What was done about each critical value, from the critical list; a missing record is said, never passed over.
 const comments=results.filter(r=>s(r.interpretation).startsWith("CRITICAL")).map(r=>{
  const n=critical?.find(x=>s(x.resultId)===s(r.resultId)),what=say("Critical value","Valeur critique")+" "+plainCode(s(r.analyteCode),lang);
  return !n?what+say(": no call record could be read"," : aucun relevé d’appel n’a pu être lu")
   :n.acknowledgedAt?what+say(" told to "," signalée à ")+staffName(names,s(n.toldStaffId??n.acknowledgedBy),lang)+", "+when(n.acknowledgedAt)+(n.readBackConfirmed===true?say(", read back",", relue"):"")
   :what+say(": the doctor has not confirmed it yet"," : le médecin ne l’a pas encore confirmée");});
 if(report.amendsReportId)comments.unshift(say("Corrected report, it replaces version ","Compte rendu corrigé, il remplace la version ")+String(Number(version)-1)+" ("+amendWhy(report.amendmentReasonCode,lang)+(s(report.amendmentNote)?", "+s(report.amendmentNote):"")+")");
 const people=(k:string)=>[...new Set(results.map(r=>s(r[k])).filter(Boolean))].map(x=>staffName(names,x,lang)).join(", ")||"—";
 const grey={color:"var(--print-muted)"} as const,cell={border:0,borderBottom:"1px solid var(--border)",padding:"5px 6px"} as const;
 const head={border:0,padding:6,background:"var(--navy)",color:"var(--paper)",textAlign:"left",printColorAdjust:"exact",WebkitPrintColorAdjust:"exact"} as const;
 return <>
  <PrintWatermark model={model}/><PrintLetterhead model={model} lang={lang}/>
  <PrintTitle title={say("LABORATORY RESULT REPORT","COMPTE RENDU D’ANALYSES")} lang={lang} number={number+" · version "+version} date={when(report.releasedAt)}/>
  <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10,borderBottom:"1px solid var(--border)",padding:"12px 0"}}>{facts.map(([k,v])=><div key={k}><span style={grey}>{k}</span><br/><b>{v}</b></div>)}</div>
  <table style={{width:"100%",borderCollapse:"collapse",marginTop:14,fontSize:12}}><thead><tr>{["Analyte",say("Result","Résultat"),say("Flag","Signal"),say("Unit","Unité"),say("Reference range","Intervalle de référence")].map(h=><th key={h} scope="col" style={head}>{h}</th>)}</tr></thead>
   <tbody>{[...byTest].map(([code,list])=>{const test=tests[code];return <Fragment key={code}>
    <tr><td colSpan={5} style={{border:0,padding:"9px 6px 3px"}}><b>{s(test?.display)||plainCode(code,lang)}</b> <span style={grey}>{[s(test?.terminologyCode)?(s(test?.terminologySystem)+" "+s(test?.terminologyCode)).trim():"",plainCode(s(test?.specimenTypeCode),lang)].filter(Boolean).join(" · ")}</span></td></tr>
    {list.map(r=>{const flag=flagLetters(r);return <tr key={s(r.resultId)}><td style={cell}>{plainCode(s(r.analyteCode),lang)}</td><td style={{...cell,fontWeight:flag?700:500,color:flag?"var(--danger)":"inherit"}}>{r.valueKind==="NOT_PERFORMED"?valueWords(r,lang):rawValue(r)||"—"}</td>
     <td style={{...cell,color:"var(--danger)",fontWeight:700}}>{flag}</td><td style={cell}>{s(r.unit)}</td><td style={cell}>{rangeText(r)||"—"}</td></tr>;})}</Fragment>;})}</tbody></table>
  <p style={{...grey,marginTop:12}}>{say("H: above range · L: below range · HH or LL: critical value · !: outside the range. Ranges are those approved by this hospital's laboratory.","H : au-dessus de l’intervalle · L : au-dessous · HH ou LL : valeur critique · ! : hors intervalle. Les intervalles sont ceux approuvés par le laboratoire de cet hôpital.")}</p>
  <p style={{marginTop:8}}><b>{say("Comment:","Commentaire :")}</b> {comments.join(". ")||"—"}</p>
  <div style={{flex:1}}/>
  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 130px",gap:18,alignItems:"end",borderTop:"1px solid var(--border)",paddingTop:14,marginTop:18,breakInside:"avoid"}}>
   <div>{say("Entered by","Saisi par")}<br/><b>{people("enteredBy")}</b><br/><br/>{say("Signature:","Signature :")} ________________</div>
   <div>{say("Verified by","Vérifié par")} <b>{people("verifiedBy")}</b><br/>{say("Released by","Libéré par")} <b>{staffName(names,s(report.releasedBy),lang)}</b><br/><br/>{say("Signature and stamp:","Signature et cachet :")} ________________</div>
   <div style={{textAlign:"center"}}>{release?<>{say("Check code","Code de vérification")}<br/><b>{release.verificationCode}</b></>:<span style={grey}>{say("The check code is given when the report is printed","Le code de vérification est donné à l’impression")}</span>}</div></div>
  <PrintFooter model={model} lang={lang} printedAt={printedAt?when(printedAt):undefined} printedBy={printedBy||undefined}/>
 </>;
}
/**
 * The drawn result report panel: the A4 paper with its language switch, "Correct report", "Doctor: sign off" and "Print A4". Printing records the
 * release first, so the paper carries its copy number, QR and check code. While printing, the page holds only the copy kept directly under <body>.
 */
function Report({order,results,reports,problem,correct}:P&{correct?:boolean}){
 const {lang,post,get}=useLab();const say=L(lang);const {toast,setWide}=useSteps();const testNames=useTestNames();const names=useStaffNames();const staff=useCurrentStaff();
 const patientId=s(order.patientId).toLowerCase(),who=usePatientIdentities(uuid.test(patientId)?[patientId]:[])[patientId];
 const latest=reports[reports.length-1],inReport=new Set(words(latest?.resultIds));
 const verified=results.filter(r=>r.status==="VERIFIED"),reported=results.filter(r=>inReport.has(s(r.resultId)));
 const [paperLang,setPaperLang]=useState<Lang>(lang),[printedAt,setPrintedAt]=useState("");
 const model=usePrintLetterhead(paperLang);
 const [critical,setCritical]=useState<Row[]|null>(null),[tests,setTests]=useState<Record<string,Row>>({});
 const [fixing,setFixing]=useState(correct===true&&verified.length>0),[which,setWhich]=useState(s(verified[0]?.resultId)),[value,setValue]=useState(""),[why,setWhy]=useState(""),[err,setErr]=useState("");
 useEffect(()=>{setWide(!fixing);return()=>setWide(false);},[fixing,setWide]);
 useEffect(()=>{let live=true;
  void get<{notifications:Row[]}>("critical",true).then(r=>{if(live&&r)setCritical(rows(r.notifications));});
  void get<{versions:Row[]}>("config/TEST",true).then(r=>{if(live&&r)setTests(Object.fromEntries(rows(r.versions).filter(v=>v.status==="ACTIVE").map(v=>[s(v.testCode),v])));});
  return()=>{live=false;};},[get]);
 useEffect(()=>{
  if(!printedAt||!latest)return;
  document.body.dataset.labPrint="report";
  const done=()=>{delete document.body.dataset.labPrint;setPrintedAt("");};
  window.addEventListener("afterprint",done,{once:true});
  const frame=window.requestAnimationFrame(()=>void printWithRelease({documentKind:"LAB_RESULT_REPORT",documentRef:s(latest.reportId),documentVersion:Number(latest.reportVersion)||1,documentTitle:"Laboratory result report",language:paperLang,paper:"A4"}));
  return()=>{window.cancelAnimationFrame(frame);window.removeEventListener("afterprint",done);delete document.body.dataset.labPrint;};
 },[printedAt]);// eslint-disable-line react-hooks/exhaustive-deps
 // Reading and signing the report is the requesting doctor's own act; laboratory staff cannot do it for them. The service checks the right again.
 const signedAt=s(latest?.acknowledgedAt),mine=!!staff&&s(order.orderingClinicianId).toLowerCase()===staff.toLowerCase();
 const signOff=()=>void post("reports/"+s(latest?.reportId)+"/acknowledge",{}).then(ok=>ok&&toast(say("Report signed off","Compte rendu signé")));
 const r=verified.find(x=>s(x.resultId)===which);
 const send=()=>{
  if(!r)return;if(!value.trim())return setErr(say("Type the new result.","Saisissez le nouveau résultat."));if(!why)return setErr(say("Choose the reason.","Choisissez le motif."));
  setErr("");void post("results/"+s(r.resultId)+"/amendments",{reasonCode:asCode(why),testCode:s(r.testCode),analyteCode:s(r.analyteCode),valueKind:s(r.valueKind),value:value.trim(),observedAt:s(r.observedAt)||new Date().toISOString(),
   ...(r.methodCode?{methodCode:s(r.methodCode)}:{}),...(r.valueKind==="QUANTITY"?{unit:s(r.unit)}:{})}).then(ok=>ok&&toast(say("Correction waits for validation","La correction attend la validation")));
 };
 if(fixing)return <><Head title={say("Correct a released report","Corriger un compte rendu libéré")} now={6} order={order}/>
  {verified.length>1&&<><label htmlFor="la-which">{say("Result","Résultat")}</label><select id="la-which" className={f.in} value={which} onChange={e=>setWhich(e.target.value)}>{verified.map(x=><option key={s(x.resultId)} value={s(x.resultId)}>{resultLine(x,testNames,lang)}</option>)}</select></>}
  <label htmlFor="la-new">{say("New result","Nouveau résultat")}</label><input id="la-new" className={f.in} value={value} onChange={e=>setValue(e.target.value)}/>
  <label htmlFor="la-why">{say("Reason","Motif")}</label><select id="la-why" className={f.in} value={why} onChange={e=>setWhy(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{AMEND.map(([en,fr])=><option key={en} value={en}>{say(en,fr)}</option>)}</select>
  <W tone="y" icon={<RefreshCw aria-hidden="true"/>}>{say("The first report is kept. The new one is marked “Corrected” and the doctor is told.","Le premier compte rendu est conservé. Le nouveau est marqué « Corrigé » et le médecin est prévenu.")}</W>
  <Problem text={err||problem}/>
  <div className={f.acts}><Act primary onClick={send}><Send aria-hidden="true"/>{say("Send for validation","Envoyer pour validation")}</Act></div></>;
 if(!latest)return <><h3 id="lab-step-title">{say("Result report","Compte rendu de résultats")}</h3><p className={pages.empty}>{say("No report is released for this order yet.","Aucun compte rendu n’est encore libéré pour cette demande.")}</p></>;
 const paper=<ReportPaper order={order} results={reported} report={latest} critical={critical} tests={tests} names={names} who={who} model={model} lang={paperLang} printedAt={printedAt} printedBy={staff?staffName(names,staff,paperLang):""}/>;
 return <><h3 id="lab-step-title">{say("Print preview","Aperçu avant impression")}</h3>
  <div className={pages.bar} style={{margin:"10px 0"}}>
   <span role="group" aria-label={say("Language of the paper","Langue du document")} style={{display:"inline-flex",gap:8}}>{(["en","fr"] as const).map(x=><button key={x} type="button" className={pages.chip} aria-pressed={paperLang===x} onClick={()=>setPaperLang(x)}><Languages aria-hidden="true"/>{x==="en"?"English":"Français"}</button>)}</span>
   <span className={pages.spacer}/>
   <Act off={!verified.length} onClick={()=>setFixing(true)}><FileText aria-hidden="true"/>{say("Correct report","Corriger le compte rendu")}</Act>
   <Act off={!!signedAt||!mine} onClick={signOff}><ClipboardCheck aria-hidden="true"/>{say("Doctor: sign off","Médecin : signer")}</Act>
   <Act primary off={!!printedAt||!!who?.loading} onClick={()=>setPrintedAt(new Date().toISOString())}><Printer aria-hidden="true"/>{say("Print A4","Imprimer A4")}</Act></div>
  {signedAt?<W tone="k" icon={<Check aria-hidden="true"/>}>{say("Signed off by","Signé par")} {staffName(names,s(latest.acknowledgedBy),lang)} · {when(signedAt)}</W>
   :!mine&&<p className={pages.hint}>{say("Not signed off yet. Only the requesting doctor can sign, here or on their Results page.","Pas encore signé. Seul le médecin demandeur peut signer, ici ou sur sa page Résultats.")}</p>}
  <Problem text={problem}/>
  <div style={{overflow:"auto",marginTop:10}}><article className="mc-lh-paper" lang={paperLang} style={{width:794,minHeight:1123,background:"var(--paper)",color:"var(--print-ink)",border:"1px solid var(--border-strong)",padding:"40px 44px",fontSize:12,lineHeight:1.45,margin:"0 auto",display:"flex",flexDirection:"column"}}>{paper}</article></div>
  {printedAt&&createPortal(<div className="lab-print-root" lang={paperLang} aria-hidden="true">
   {/* lab-print.css prints the bench list on a landscape page; the report is A4 upright. */}
   <style>{"@page lab-report{size:A4;margin:12mm 14mm}@media print{body[data-lab-print=report]>.lab-print-root{page:lab-report}}"}</style>
   <article className="lab-print-sheet mc-lh-paper">{paper}</article></div>,document.body)}</>;
}

const METHODS=["PHONE","PAGER","IN_PERSON","SECURE_MESSAGE"] as const,OUTCOMES=["REACHED","NO_ANSWER","LEFT_MESSAGE","WRONG_CONTACT"] as const;
/** The drawn "Tell the doctor: critical result" panel. The warning is the platform's one CriticalAlert (AGENTS.md section 6). */
export function CriticalPanel({id,problem}:{id:string;problem:string}){
 const {lang,t,post}=useLab();const say=L(lang);const {toast,close}=useSteps();const testNames=useTestNames();
 const list=useLabList("critical/open","notifications");const row=list.rows?.find(r=>s(r.notificationId).toLowerCase()===id);
 const staff=useStaffNames();
 const [who,setWho]=useState(""),[how,setHow]=useState(""),[what,setWhat]=useState(""),[readBack,setReadBack]=useState(false),[err,setErr]=useState("");
 if(!list.rows)return <><h3 id="lab-step-title">{say("Tell the doctor: critical result","Prévenir le médecin : résultat critique")}</h3><p className={pages.empty} role="status">{list.failed?t.listFailedTitle:t.loading}</p></>;
 if(!row)return <><h3 id="lab-step-title">{say("Tell the doctor: critical result","Prévenir le médecin : résultat critique")}</h3><p className={pages.empty}>{say("This critical result is no longer waiting.","Ce résultat critique n’est plus en attente.")}</p></>;
 const finding=resultLine(row,testNames,lang),log=rows(row.attemptLog),recipient=s(row.recipientId).toLowerCase();
 // The requesting doctor is proposed first, as drawn. The last recorded call that reached somebody also serves for the read-back.
 const reachedBefore=[...log].reverse().find(a=>a.outcomeCode==="REACHED"),person=(who||recipient).toLowerCase();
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
   if(!row.escalatedAt&&told.reachedStaffId!.toLowerCase()!==recipient)return setErr(say("The requesting doctor must be told. Another clinician can take the result only after it has escalated. You can still record this attempt.","Le médecin demandeur doit être prévenu. Un autre clinicien ne peut prendre le résultat qu’après l’escalade. Vous pouvez quand même enregistrer cette tentative."));
  }
  setErr("");void post("critical/"+id+"/acknowledge",{readBackConfirmed:true,...told}).then(ok=>{if(ok){toast(say("Critical result recorded","Résultat critique enregistré"));close();}});};
 return <><h3 id="lab-step-title">{say("Tell the doctor: critical result","Prévenir le médecin : résultat critique")}</h3>
  <Ident patientId={row.patientId} detail={testNames(row.testCode)}/>
  <CriticalAlerts label={say("Critical result","Résultat critique")}><CriticalAlert title={finding} detail={stateLabel(row.interpretation,lang)}/></CriticalAlerts>
  <div className={f.m}><b>{say("Call back by","Rappeler avant")} {when(row.dueAt)}</b><small>{say("Contact attempts","Tentatives de contact")}: {s(row.attempts)||"0"}</small>
   {log.map((a,i)=><small key={i}>{when(a.attemptedAt)} {t.attemptMethods[s(a.methodCode)]??plainCode(s(a.methodCode),lang)}: {t.attemptOutcomes[s(a.outcomeCode)]??plainCode(s(a.outcomeCode),lang)}{a.reachedStaffId?" ("+staffName(staff,s(a.reachedStaffId),lang)+")":""}</small>)}</div>
  <label htmlFor="lk-who">{say("Who was reached","Personne jointe")}</label><select id="lk-who" className={f.in} value={person} onChange={e=>setWho(e.target.value)}>{!staff.people.some(p=>p.practitionerId.toLowerCase()===recipient)&&<option value={recipient}>{staffName(staff,recipient,lang)}</option>}{staff.people.map(p=><option key={p.practitionerId} value={p.practitionerId.toLowerCase()}>{p.displayName}{p.practitionerId.toLowerCase()===recipient?" ("+say("requesting doctor","médecin demandeur")+")":""}</option>)}</select>
  <label htmlFor="lk-how">{say("How you tried","Moyen utilisé")}</label><select id="lk-how" className={f.in} value={how} onChange={e=>setHow(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{METHODS.map(m=><option key={m} value={m}>{t.attemptMethods[m]}</option>)}</select>
  <label htmlFor="lk-what">{say("What happened","Ce qui s’est passé")}</label><select id="lk-what" className={f.in} value={what} onChange={e=>setWhat(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{OUTCOMES.map(m=><option key={m} value={m}>{t.attemptOutcomes[m]}</option>)}</select>
  <label className={f.check}><input type="checkbox" checked={readBack} onChange={e=>setReadBack(e.target.checked)}/>{say("The clinician read the result back correctly","Le clinicien a relu correctement le résultat")}</label>
  {!own&&!byPhone&&<W tone="y" icon={<Info aria-hidden="true"/>}>{say("Only the requesting doctor, or a person allowed to record the doctor’s telephone read-back, can acknowledge this result.","Seul le médecin demandeur, ou une personne autorisée à enregistrer sa relecture au téléphone, peut accuser réception de ce résultat.")}</W>}
  <Problem text={err||problem}/>
  <div className={f.acts}><Act off={row.canRecordCall!==true} onClick={attempt}><Phone aria-hidden="true"/>{say("Record attempt","Noter la tentative")}</Act><Act primary off={!own&&!byPhone} onClick={ack}><Check aria-hidden="true"/>{say("Record acknowledgement","Enregistrer l’accusé")}</Act></div></>;
}

/** The drawn patient panel: allergy, today's laboratory orders of this patient with their step. Earlier results have no read here yet. */
export function PatientPanel({id}:{id:string}){
 const {lang,t,get}=useLab();const say=L(lang);const {openOrder}=useSteps();const testNames=useTestNames();
 const [earlier,setEarlier]=useState<Row[]|null>(null),[earlierFailed,setEarlierFailed]=useState(false);
 useEffect(()=>{let live=true;
  void get<{orders:Row[]}>("patients/"+id+"/orders",true).then(r=>{
   if(!live)return;
   if(r&&Array.isArray(r.orders)){setEarlier(r.orders);setEarlierFailed(false);}else setEarlierFailed(true);
  });
  return()=>{live=false;};},[get,id]);
 const orders=useLabList("orders","orders");const allergy=usePatientAllergyStatus(uuid.test(id)?id:null,lang);
 const mine=(orders.rows??[]).filter(r=>s(r.patientId).toLowerCase()===id).sort((a,b)=>s(b.requestedAt).localeCompare(s(a.requestedAt)));
 return <><h3 id="lab-step-title">{say("Patient","Patient")}</h3><Ident patientId={id} detail={say("Laboratory","Laboratoire")}/>
  {allergy.status==="present"?<W tone="r" icon={<AlertTriangle aria-hidden="true"/>}>{say("Allergy","Allergie")}: {allergy.summary}</W>:allergy.status==="none"?<W tone="k" icon={<Check aria-hidden="true"/>}>{say("No known allergy","Aucune allergie connue")}</W>:<W tone="y" icon={<AlertTriangle aria-hidden="true"/>}>{say("Allergies not recorded","Allergies non renseignées")}</W>}
  <b>{say("Today","Aujourd’hui")}</b>
  {!orders.rows?<p className={pages.empty} role="status">{orders.failed?t.listFailedTitle:t.loading}</p>:mine.length?mine.map(r=><div key={s(r.orderId)} className={f.m+" "+f.f} style={{gap:10}}><div style={{flex:1}}><b>{testNames(r.testCodes)}</b><small>{when(r.requestedAt)}</small></div><Stage status={stageOf(r)}/>
   {r.status!=="CANCELLED"&&<button type="button" className={pages.chip+" "+pages.chipPrimary} onClick={()=>openOrder(s(r.orderId))}>{say("Open","Ouvrir")}</button>}</div>):<p className={pages.empty}>{say("No laboratory order.","Aucune demande de laboratoire.")}</p>}
  <b>{say("Earlier results","Résultats antérieurs")}</b>
  {earlierFailed?<p className={pages.empty} role="alert">{t.listFailedTitle}</p>
   :earlier===null?<p className={pages.empty} role="status">{t.loading}</p>
   :(()=>{const mineIds=new Set(mine.map(r=>s(r.orderId)));
    const past=[...earlier].filter(r=>!mineIds.has(s(r.orderId))).sort((a,b)=>s(b.requestedAt).localeCompare(s(a.requestedAt)));
    return past.length?past.map(r=><div key={s(r.orderId)} className={f.m+" "+f.f} style={{gap:10}}><div style={{flex:1}}><b>{testNames(r.testCodes)}</b><small>{when(r.requestedAt)}</small></div><Stage status={stageOf(r)}/>
     {r.status!=="CANCELLED"&&<button type="button" className={pages.chip+" "+pages.chipPrimary} onClick={()=>openOrder(s(r.orderId))}>{say("Open","Ouvrir")}</button>}</div>)
    :<p className={pages.empty}>{say("No earlier laboratory order.","Aucune demande de laboratoire antérieure.")}</p>;})()}</>;
}

/** The drawn "Register sample" panel: a walk-in or paper request for the patient open in the workspace, sent to the laboratory service. */
export function RegisterPanel({problem}:{problem:string}){
 const {lang,get,post}=useLab();const say=L(lang);const {toast,close,lastId}=useSteps();const testNames=useTestNames();const active=useActivePatient();const patient=usePatientLabel(active.patient);
 const [catalog,setCatalog]=useState<Row[]|null>(null),[test,setTest]=useState(""),[priority,setPriority]=useState("ROUTINE"),[err,setErr]=useState("");
 const [query,setQuery]=useState(""),[hits,setHits]=useState<{patientId:string;name:string|null}[]|null>(null),[chosenPatient,setChosenPatient]=useState<{patientId:string;name:string|null}|null>(null),[searchErr,setSearchErr]=useState("");
 const patientId=(chosenPatient?.patientId??active.patient).toLowerCase();
 const encounterId=chosenPatient&&chosenPatient.patientId.toLowerCase()!==active.patient.toLowerCase()?"":active.encounter.toLowerCase();
 const runSearch=async()=>{
  const q=classifyQuery(query);
  if(q.kind==="empty"||q.kind==="short"){setSearchErr(say("Enter at least 2 letters of the name, or a phone number of 6 digits or more.","Saisissez au moins 2 lettres du nom, ou un téléphone de 6 chiffres ou plus."));return;}
  setSearchErr("");setHits(null);
  try{
   if(q.kind==="reference"){
    const d=await bff<{patientId:string;legalName:string|null}>("registry","GET","read/"+q.patientId);
    setHits(d.ok&&d.data.patientId===q.patientId?[{patientId:q.patientId,name:d.data.legalName}]:[]);
    return;
   }
   const body=q.kind==="phone"?phoneSearchRequest(q.phone,""):searchRequest(q.legalName,"");
   const r=await bff<{items:{patientId:string}[]}>("registry","POST","search",{body});
   if(!r.ok||!Array.isArray(r.data.items)){setSearchErr(say("The patient list could not be read. Try again in a moment.","La liste des patients n’a pas pu être lue. Réessayez dans un instant."));return;}
   const reads=await Promise.all(r.data.items.slice(0,10).map(async h=>{
    const d=await bff<{patientId:string;legalName:string|null}>("registry","GET","read/"+h.patientId);
    return {patientId:h.patientId,name:d.ok?d.data.legalName:null};
   }));
   setHits(reads);
  }catch{setSearchErr(say("The patient list could not be read. Try again in a moment.","La liste des patients n’a pas pu être lue. Réessayez dans un instant."));}
 };
 useEffect(()=>{void get<{versions:Row[]}>("config/TEST").then(r=>setCatalog(rows(r?.versions).filter(v=>v.status==="ACTIVE"&&words(v.requiredAnalytes).length>0)));},[get]);
 const chosen=catalog?.find(c=>s(c.testCode)===test);
 const [unit,setUnit]=useState("");
 const submit=async()=>{
  if(!uuid.test(patientId)||!uuid.test(encounterId))return setErr(chosen
   ?say("Open this patient's visit first, from the search at the top, then register the sample.","Ouvrez d’abord la consultation de ce patient, depuis la recherche en haut, puis enregistrez l’échantillon.")
   :say("Open the patient and the visit first, from the search at the top.","Ouvrez d’abord le patient et la visite, depuis la recherche en haut."));
  if(!chosen)return setErr(say("Choose the test.","Choisissez l’analyse."));
  setErr("");
  if(await post("orders",{patientId,encounterId,priority,tests:[test],...(unit.trim()?{requestingUnit:unit.trim().slice(0,120)}:{})})){
   announceQueueChanged();
   // Drawn "Register and print label": the service numbers the sample when it accepts the order, which it does at once unless the hospital
   // turned that setting off. The label leaves the collection time and the collector to be written by hand.
   const id=lastId(),made=uuid.test(id)?await get<Row>("orders/"+id,true):null,waiting=rows(made?.specimens).filter(x=>x.status==="AWAITING_COLLECTION");
   const printed=waiting.map(x=>printLabel({accession:s(x.accessionNo),patient:chosenPatient?.name??patient,recordNo:recordNumber(patientId),tests:testNames([test]),type:plainCode(s(x.specimenTypeCode),lang)||"—",collectedAt:"________",lang}));
   toast(printed.length&&printed.every(Boolean)?say("Sample registered, label sent to the printer","Échantillon enregistré, étiquette envoyée à l’imprimante")
    :made?.status==="REQUESTED"?say("Sample registered. Accept the request, then print its label.","Échantillon enregistré. Acceptez la demande, puis imprimez son étiquette.")
    :say("Sample registered. Print its label from the Collect panel.","Échantillon enregistré. Imprimez son étiquette depuis le panneau Prélever."));
   close();}
 };
 return <><h3 id="lab-step-title">{say("Register sample","Enregistrer un échantillon")}</h3><Flow now={1}/>
  <label htmlFor="rg-p">{say("Patient","Patient")}</label><input id="rg-p" className={f.in} readOnly value={chosenPatient?chosenPatient.name??recordNumber(chosenPatient.patientId):uuid.test(active.patient)?patient:""} placeholder={say("Search by name or number","Rechercher par nom ou numéro")}/>
  <label htmlFor="rg-q">{say("Find a patient","Trouver un patient")}</label>
  <div className={f.f} style={{gap:8}}><input id="rg-q" className={f.in} value={query} autoComplete="off" spellCheck={false} placeholder={say("Name, phone or record number","Nom, téléphone ou numéro de dossier")} onChange={e=>setQuery(e.target.value)}
   onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();void runSearch();}}}/>
   <button type="button" className={pages.chip} disabled={!query.trim()} onClick={()=>void runSearch()}>{say("Search","Rechercher")}</button></div>
  {searchErr&&<p className={f.err} role="alert">{searchErr}</p>}
  {hits!==null&&!hits.length&&!searchErr&&<p className={pages.empty}>{say("No patient matches this search.","Aucun patient ne correspond à cette recherche.")}</p>}
  {hits?.map(h=><button key={h.patientId} type="button" className={pages.chip} style={{margin:"4px 4px 0 0"}} onClick={()=>setChosenPatient(h)}>{h.name??recordNumber(h.patientId)} · {recordNumber(h.patientId)}</button>)}
  <label htmlFor="rg-t">{say("Tests","Analyses")}</label><select id="rg-t" className={f.in} value={test} onChange={e=>setTest(e.target.value)}><option value="">{catalog?say("Choose…","Choisir…"):say("Loading…","Chargement…")}</option>{(catalog??[]).map(c=><option key={s(c.testCode)} value={s(c.testCode)}>{s(c.display)||plainCode(s(c.testCode),lang)}</option>)}</select>
  <label htmlFor="rg-pr">{say("Priority","Priorité")}</label><select id="rg-pr" className={f.in} value={priority} onChange={e=>setPriority(e.target.value)}>{["ROUTINE","URGENT","STAT"].map(p=><option key={p} value={p}>{p==="STAT"?"STAT":stateLabel(p,lang)}</option>)}</select>
  <label htmlFor="rg-u">{say("Where the request came from (optional)","Provenance de la demande (facultatif)")}</label><input id="rg-u" className={f.in} maxLength={120} value={unit} placeholder={say("Ward, clinic or outside doctor","Service, consultation ou médecin extérieur")} onChange={e=>setUnit(e.target.value)}/>
  <label htmlFor="rg-st">{say("Sample type","Type d’échantillon")}</label><input id="rg-st" className={f.in} readOnly value={chosen?plainCode(s(chosen.specimenTypeCode),lang):""}/>
  <W tone="b" icon={<Info aria-hidden="true"/>}>{say("Normally the doctor's request is already here. Use this only for a walk-in or paper request.","Normalement la demande du médecin est déjà là. Utilisez ceci seulement pour un patient sans rendez-vous ou une demande papier.")}</W>
  <Problem text={err||problem}/>
  <div className={f.acts}><Act primary onClick={()=>void submit()}><Printer aria-hidden="true"/>{say("Register and print label","Enregistrer et imprimer l’étiquette")}</Act></div></>;
}
