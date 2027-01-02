"use client";
/**
 * The nurse's "Doctor's orders: carry out", exactly as drawn in 3-nurse.html (13 Dec 2026, "<NFL>" PAGES["Doctor's orders"] and the
 * drawn kit around it): the head ("Carry out, then sign. Medicines are recorded in the medication round."), the "Why not?" card that opens
 * above the list from "Cannot do" (the order and patient, Why not?, Details, Cancel and Tell the doctor), the list card (search, "n of t",
 * the chips All / Due / Repeats hourly, the columns Patient, Order, Ordered by, State, Action with Give dose or Mark done, and Cannot do),
 * "Ward orders", and the charts "Orders" and "Orders by doctor".
 *
 * Where the orders come from (no new backend):
 *  - Orders a doctor gave the nurse: the M10 directed tasks given to me (GET my-tasks through /api/nursing/proxy) whose giver is a doctor
 *    in the staff directory. Mark done is the task's own perform command (accept first when the task was not accepted yet); Cannot do is
 *    the task's not-done command with the reason and the details, which the giver sees on the task (the drawing's "Tell the doctor").
 *  - Medicine orders: the authorised prescriptions of the M08 worklist (/api/medication/proxy). "Give dose" opens the Medication round
 *    for that patient, where the dose is checked and recorded (allergy, dose and witness checks stay there, unchanged).
 * One command id per intent (lib/nursing/task-direction commandIds): a retry after a lost answer is a replay, never a second record.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {SavedNotice,useSavedNotice} from "../ui/SavedNotice";
import {BedMark} from "../ui/BedMark";
import {PrintRowsButton,searchedFor} from "../drawn-support/PrintRowsButton";
import "../drawn/Dw3";
import {DOCTOR_REPORT_TEXT,tellTheDoctor} from "./nurse-doctor-report";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useRouter} from "next/navigation";
import {ArrowLeft,Bed,Check,CircleHelp,ClipboardList,MousePointerClick,NotebookText,Pill,Send,X} from "lucide-react";
import {WordIcon} from "../ui/WordIcon";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {facilityDay} from "../../lib/facility-format";
import {facilityToday,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {serverMessage,refusedWith} from "../../lib/clinical/server-message";
import {uuidV4} from "../../lib/uuid";
import {nursingCall} from "../../lib/nursing/client";
import {medicationCall} from "../../lib/medication/client";
import {commandIds,isId,nurseActions,refusal} from "../../lib/nursing/task-direction";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {useWardStaff} from "./use-ward-staff";
import {colleague} from "../notes/use-staff-names";
import {handOffActivePatient} from "../../lib/patient-context/active-patient";
import {handOff as handOffDose} from "../../lib/dose-administration/task-context";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {patientRef} from "../../lib/dashboards/nurse.mjs";
import {WHY_NOT} from "../../lib/nursing/carry-out.mjs";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {Bars,Ring,type ChartRow} from "../dashboards/nurse/NurseCharts";
import {SOURCES,boardUrl,hasRows,parserFor,readPhase,validId,type Read} from "../../lib/dashboards/nurse.mjs";
import {readWardChecks,ordersOf,WARD_ROUND_TEXT,type NursingCall,type Plan} from "./ward-round.mjs";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {ChartCard,ChartGrid,DrawnHead,ListFoot,ListTools,SortHead,kit,listClass,matches,usePages} from "./NurseKit";
import {Dw3Page} from "./Dw3Page";
import s from "./nurse-triage.module.css";
import c from "./nurse-carry-out.module.css";

type Lang="en"|"fr";
type Json=Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:"";
/** Staff directory positions that give doctor's orders. The directory's position is the hospital's own wording (English or French). */
export const DOCTOR_POSITION=/doctor|physician|m[ée]decin|surgeon|chirurgien|medical officer|clinical officer|consultant|resident|interne|specialist|sp[ée]cialiste/i;
/** The drawn "Why not?" reasons and their M10 task reason codes: lib/nursing/carry-out WHY_NOT. */
export {WHY_NOT};

export const ORDERS_TEXT={
 en:{title:"Doctor's orders",sub:"Carry out, then sign. Medicines are recorded in the medication round.",patient:"Patient",order:"Order",by:"Ordered by",state:"State",action:"Action",
  all:"All",due:"Due",repeats:"Repeats hourly",done:"Done",notDone:"Not done",giveDose:"Give dose",markDone:"Mark done",cannot:"Cannot do",
  whyNot:"Why not?",chooseReason:"Choose a reason",details:"Details",cancel:"Cancel",tell:"Tell the doctor",saving:"Saving…",
  wardOrders:"Ward orders",notConnected:"No list connected yet",goBedside:"Go to bedside",orders:"Orders",today:"Today",ordersWord:"orders",open:"Open",byDoctor:"Orders by doctor",
  none:"No orders.",loading:"Loading…",tasksFailed:"The orders given to you could not be loaded. This does not mean there are none.",medsFailed:"The medicine orders could not be loaded.",
  staffFailed:"The staff list could not be read, so the orders from doctors cannot be told apart. Try again later.",retry:"Try again",
  eReason:"Choose a reason",doneOk:"Saved. The order is recorded as done.",notDoneOk:"Saved. The doctor sees that the order was not done.",refused:"Not saved: ",
  medCannot:"A dose that is not given is recorded in the medication round, with its reason.",repeatsNot:"Repeating orders are the ward round's orders, due again on the round. Record each round there.",recordRound:"Record round",wardNone:"No ward order is listed for this ward.",wardUnread:"A patient's ward orders could not be read.",bed:"Bed",
  wardNot:"Checks added on the ward round are done from Ward round.",me:"Me",someone:"Not named",wardLevel:"Whole ward",search:"Search patient or order"},
 fr:{title:"Prescriptions médicales",sub:"Exécuter puis signer. Les médicaments sont notés dans la tournée.",patient:"Patient",order:"Prescription",by:"Prescrit par",state:"État",action:"Action",
  all:"Tous",due:"À faire",repeats:"Chaque heure",done:"Fait",notDone:"Non fait",giveDose:"Donner la dose",markDone:"Marquer fait",cannot:"Impossible",
  whyNot:"Pourquoi ?",chooseReason:"Choisir un motif",details:"Détails",cancel:"Annuler",tell:"Prévenir le médecin",saving:"Enregistrement…",
  wardOrders:"Prescriptions du service",notConnected:"Aucune liste connectée",goBedside:"Aller au lit",orders:"Prescriptions",today:"Aujourd’hui",ordersWord:"prescriptions",open:"Ouvertes",byDoctor:"Prescriptions par médecin",
  none:"Aucune prescription.",loading:"Chargement…",tasksFailed:"Les prescriptions qui vous sont confiées n’ont pas pu être chargées. Cela ne veut pas dire qu’il n’y en a pas.",medsFailed:"Les prescriptions de médicaments n’ont pas pu être chargées.",
  staffFailed:"La liste du personnel n’a pas pu être lue : les prescriptions des médecins ne peuvent pas être distinguées. Réessayez plus tard.",retry:"Réessayer",
  eReason:"Choisissez un motif",doneOk:"Enregistré. La prescription est notée comme faite.",notDoneOk:"Enregistré. Le médecin voit que la prescription n’a pas été faite.",refused:"Non enregistré : ",
  medCannot:"Une dose non donnée se note dans la tournée des médicaments, avec son motif.",repeatsNot:"Les prescriptions répétées sont celles du tour de salle, dues à nouveau à chaque tournée. Notez chaque tournée là-bas.",
  recordRound:"Saisir le passage",wardNone:"Aucune prescription de service n’est listée pour ce service.",wardUnread:"Les prescriptions d’un patient n’ont pas pu être lues.",bed:"Lit",wardNot:"Les contrôles ajoutés pendant la tournée se font depuis Tour de salle.",me:"Moi",someone:"Non nommé",wardLevel:"Tout le service",search:"Chercher un patient ou une prescription"},
} as const;

type Row={key:string;kind:"task"|"med";patientId:string;order:string;by:string;at:string;state:"due"|"done"|"notDone";note:string;raw:Json};
type OrdersRead={rows:Json[]|null;failed:boolean};

/** Doctor's orders of the ward as tasks. "Carried out" accepts the task and then records it as performed; "cannot do" needs a reason. */
export function NurseDoctorOrders(){
 const zone=useFacilityProfile().timeZone;
 const router=useRouter();
 const [lang]=useShellLanguage();const L:Lang=lang==="fr"?"fr":"en";const t=ORDERS_TEXT[L];
 const staff=useStaffDirectory();
 const cmds=useRef(commandIds(uuidV4)).current;
 const [tick,setTick]=useState(0),[wardTick,setWardTick]=useState(0);
 const [tasks,setTasks]=useState<OrdersRead>({rows:null,failed:false}),[meds,setMeds]=useState<OrdersRead>({rows:null,failed:false});
 const [finished,setFinished]=useState<Row[]>([]);
 /** The doctor's tasks this nurse finished today, also after the page was closed. */
 const [doneToday,setDoneToday]=useState<Json[]>([]);
 const [wardOrders,setWardOrders]=useState<{patientId:string;encounterId:string;bed:string;kind:string;reason:string|null;dueAt:string|null}[]>([]);
 const [wardUnread,setWardUnread]=useState(false);
 useEffect(()=>{let live=true;
  void (async()=>{
   const get=async(url:string,key:string):Promise<Read<any>>=>{try{const r=await fetch(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin"});let body:unknown=null;try{body=await r.json();}catch{body=null;}return readPhase(r.status,body,parserFor(key));}catch{return {phase:"unavailable"};}};
   const occ=await get(SOURCES.occupancy.url,"occupancy");if(!live)return;
   if(!hasRows(occ)){setWardUnread(true);return;} // what is shown stays
   const rows=(occ.rows??[]) as {wardId:string;occupied?:number}[];
   let saved="";try{saved=window.localStorage.getItem("medicuria.nurse.ward")??"";}catch{/* no storage */}
   const ward=rows.find(x=>x.wardId===saved.toLowerCase())??rows.find(x=>(x.occupied??0)>0)??rows[0];
   if(!ward){setWardOrders([]);return;}
   const url=boardUrl(ward.wardId);if(!url){setWardOrders([]);return;}
   const board=await get(url,"board");if(!live)return;
   if(!hasRows(board)){setWardUnread(true);return;}
   const beds=((board.rows??[]) as {bed:string;patientId:string|null;encounterId:string|null}[]).filter(b=>validId(b.patientId)&&validId(b.encounterId));
   const queue=[...beds],found:typeof wardOrders=[];
   const missed=new Set<string>();
   const worker=async()=>{for(let b=queue.shift();b;b=queue.shift()){const p:Plan=await readWardChecks(nursingCall as unknown as NursingCall,b.encounterId as string);if(!live)return;
    if(p.phase!=="ready"){missed.add(b.encounterId as string);continue;}
    for(const o of ordersOf(p))found.push({patientId:b.patientId as string,encounterId:b.encounterId as string,bed:b.bed,kind:o.kind,reason:o.reason,dueAt:o.dueAt});}};
   await Promise.all(Array.from({length:Math.min(4,queue.length)},worker));
   if(live){setWardOrders(o=>[...found,...o.filter(x=>missed.has(x.encounterId))]);setWardUnread(missed.size>0);}
  })();
  return()=>{live=false;};},[wardTick]);
 const [query,setQuery]=useState(""),[chip,setChip]=useState("all"),[sort,setSort]=useState<{col:keyof Row;dir:1|-1}>({col:"at",dir:1});
 const [why,setWhy]=useState<{row:Row;reason:string;details:string}|null>(null),[bad,setBad]=useState(""),[busy,setBusy]=useState("");
 useEffect(()=>{let live=true;
  void nursingCall("GET","my-tasks",undefined,"limit=100").then(r=>{if(!live)return;const v=r.ok?r.data.tasks:null;setTasks(o=>Array.isArray(v)?{rows:v.filter((x):x is Json=>!!x&&typeof x==="object"),failed:false}:{rows:o.rows,failed:true});});
  void nursingCall("GET","my-completed-tasks",undefined,"limit=100").then(r=>{if(live&&r.ok&&Array.isArray(r.data.tasks))setDoneToday(r.data.tasks.filter((x):x is Json=>!!x&&typeof x==="object"));});
  void medicationCall<{items:Json[]}>("GET","worklist").then(r=>{if(!live)return;setMeds(o=>r.ok&&Array.isArray(r.data.items)?{rows:r.data.items,failed:false}:{rows:o.rows,failed:true});});
  return()=>{live=false;};},[tick]);
 // A new order appears by itself; nothing is read while a reason is written or a save runs.
 useAutoRefresh(()=>setTick(n=>n+1),!why&&!busy);
 useAutoRefresh(()=>setWardTick(n=>n+1),!why&&!busy,120_000);
 // setToast: what was refused or must be corrected (stays until closed); say: what was saved.
 const notice=useSavedNotice(),setToast=notice.fail,say=notice.say;
 const doctor=useCallback((ref:unknown)=>{const e=staff.find(str(ref));return !!e&&DOCTOR_POSITION.test(e.role);},[staff]);
 // The prescriber may be known to the practitioner register or the names of the staff and not to the directory: every source is asked.
 const known=useWardStaff();
 const name=(ref:unknown)=>staff.find(str(ref))?.displayName??colleague(known,str(ref))?.displayName??(staff.phase==="loading"||known.state==="loading"?"…":t.someone);
 const rows:Row[]=useMemo(()=>{
  const fromTasks=(tasks.rows??[]).filter(x=>str(x.status)==="ASSIGNED"&&doctor(x.assignedBy)).map(x=>({key:"t"+str(x.taskId),kind:"task" as const,patientId:str(x.patientId),
   order:str(x.description)||str(x.categoryDisplay),by:str(x.assignedBy),at:str(x.assignedAt)||str(x.createdAt)||str(x.dueAt),state:"due" as const,note:"",raw:x}));
  const fromMeds=(meds.rows??[]).filter(x=>str(x.status)==="AUTHORIZED"&&x.stayEnded!==true).map(x=>({key:"m"+str(x.orderId),kind:"med" as const,patientId:str(x.patientId),
   order:str(x.medication),by:str(x.prescriberId),at:str(x.updatedAt),state:"due" as const,note:"",raw:x}));
  const gone=new Set(finished.map(f=>f.key));
  const today=facilityToday(),earlier=doneToday.filter(x=>doctor(x.assignedBy)&&!gone.has("t"+str(x.taskId))&&!!today&&facilityDay(str(x.outcomeAt),zone)===today).map(x=>({key:"t"+str(x.taskId),kind:"task" as const,patientId:str(x.patientId),
   order:str(x.description)||str(x.categoryDisplay),by:str(x.assignedBy),at:str(x.assignedAt)||str(x.createdAt)||str(x.dueAt),state:"done" as const,note:str(x.outcomeAt),raw:x}));
  return [...fromMeds,...fromTasks.filter(r=>!gone.has(r.key)),...earlier,...finished];
 },[tasks.rows,meds.rows,finished,doneToday,doctor,zone]);
 const who=usePatientIdentities(rows.map(r=>r.patientId).filter(isId));
 const pname=(id:string)=>isId(id)?(who[id.toLowerCase()]?.name??(who[id.toLowerCase()]?.loading?"…":t.someone)):t.wardLevel;
 const shown=rows.filter(r=>chip==="all"||(chip==="due"&&r.state==="due")).filter(r=>matches(query,pname(r.patientId),r.order,name(r.by)))
  .sort((a,b)=>{const k=sort.col;const x=k==="patientId"?pname(a.patientId):k==="by"?name(a.by):String(a[k]),y=k==="patientId"?pname(b.patientId):k==="by"?name(b.by):String(b[k]);return x.localeCompare(y,L)*sort.dir;});
 const paged=usePages(shown,chip+"|"+query);
 async function markDone(r:Row){
  const x=r.raw,id=str(x.taskId).toLowerCase();setBusy(r.key);setToast("");
  try{
   const can=nurseActions(x,null);
   if(can.accept){const inputs={task:id,version:x.version,k:"accept"};
    const a=await nursingCall("POST","tasks/"+id+"/accept",{commandId:cmds.id("accept",inputs),expectedVersion:Number(x.version)});
    if(!a.ok){setToast(refusedWith(t.refused,a.error,refusal(a.error,L,serverMessage)));if(a.error==="version_conflict")setTick(n=>n+1);return;}
    cmds.done("accept",inputs);x.version=typeof a.data.version==="number"?a.data.version:Number(x.version)+1;x.acceptedBy=a.data.acceptedBy??x.acceptedBy;}
   const inputs={task:id,version:x.version};
   const p=await nursingCall("POST","tasks/"+id+"/perform",{commandId:cmds.id("perform",inputs),expectedVersion:Number(x.version)});
   if(!p.ok){setToast(refusedWith(t.refused,p.error,refusal(p.error,L,serverMessage)));if(p.error==="version_conflict")setTick(n=>n+1);return;}
   cmds.done("perform",inputs);setFinished(f=>[...f,{...r,state:"done",note:new Date().toISOString()}]);say(t.doneOk);setTick(n=>n+1);
  }finally{setBusy("");}
 }
 async function tell(){
  if(!why)return;
  if(!why.reason){setBad("rs");setToast(t.eReason);requestAnimationFrame(()=>document.getElementById("no-rs")?.focus());return;}
  // "Cannot do" on a medicine order: the doctor is told with the reason (V1165). The order itself stays as it is, so the row stays due;
  // a dose that is not given is still recorded on the medication round, and only there.
  if(why.row.kind==="med"){
   const r=why.row,order=str(r.raw.orderId).toLowerCase(),note=why.details.trim(),inputs={order,reason:why.reason,note};
   setBusy(r.key);setToast("");
   try{
    const sent=await tellTheDoctor(cmds.id("cannot-med",inputs),{kind:"ORDER_NOT_DONE",patientId:r.patientId,orderId:order,reasonCode:why.reason,subject:r.order||undefined,note:note||undefined});
    if(sent==="delivered"||sent==="kept"){cmds.done("cannot-med",inputs);setWhy(null);setBad("");}
    if(sent==="delivered")say(DOCTOR_REPORT_TEXT[L][sent]+" "+t.medCannot);else setToast(DOCTOR_REPORT_TEXT[L][sent]);
   }finally{setBusy("");}
   return;
  }
  const r=why.row,x=r.raw,id=str(x.taskId).toLowerCase(),details=why.details.trim().slice(0,500),inputs={task:id,version:x.version,reason:why.reason,details};
  setBusy(r.key);setToast("");
  try{
   const n=await nursingCall("POST","tasks/"+id+"/not-done",{commandId:cmds.id("not-done",inputs),expectedVersion:Number(x.version),reasonCode:why.reason,...(details?{note:details}:{})});
   if(!n.ok){setToast(refusedWith(t.refused,n.error,refusal(n.error,L,serverMessage)));if(n.error==="version_conflict")setTick(k=>k+1);return;}
   cmds.done("not-done",inputs);const label=WHY_NOT.find(w=>w.code===why.reason)?.[L]??why.reason;
   setFinished(f=>[...f,{...r,state:"notDone",note:label}]);setWhy(null);setBad("");say(t.notDoneOk);setTick(k=>k+1);
  }finally{setBusy("");}
 }
 function giveDose(r:Row){
  // The patient is handed over in memory (never in the address); the Medication round opens on that patient.
  handOffActivePatient({patient:r.patientId,target:"M09-S01"});handOffDose({patient:r.patientId});
  router.push(screenPath("M09-S01"));
 }
 const head=(col:keyof Row,label:string)=><SortHead key={label} label={label} on={sort.col===col} dir={sort.dir===1?"asc":"desc"} onSort={()=>setSort(p=>({col,dir:p.col===col?(-p.dir as 1|-1):1}))}/>;
 const loading=tasks.rows===null&&!tasks.failed||meds.rows===null&&!meds.failed;
 const openRows=rows.filter(r=>r.state==="due");
 const byDoctor=[...rows.reduce((m,r)=>m.set(name(r.by),(m.get(name(r.by))??0)+1),new Map<string,number>())].sort((a,b)=>b[1]-a[1]) as ChartRow[];
 return <Dw3Page className={kit.page+" "+s.page} data-real-screen-id="M08-S05" data-nurse-orders="">
  <DrawnHead icon={ClipboardList} title={t.title} sub={t.sub}>
   {chip!=="repeats"&&<PrintRowsButton lang={L} disabled={!shown.length} make={()=>({title:t.title,filters:[chip==="due"&&t.due,searchedFor(query,L)],warnings:[tasks.failed&&t.tasksFailed,meds.failed&&t.medsFailed],cols:[t.patient,t.order,t.by,t.state],
    rows:shown.map(r=>[{text:pname(r.patientId),strong:true,note:isId(r.patientId)?patientRef(r.patientId)||null:null},r.order||null,{text:isId(r.by)?name(r.by):null,note:r.at?showTime(r.at):null},
     r.state==="done"?{text:t.done,note:showTime(r.note)}:r.state==="notDone"?{text:t.notDone,tone:"urgent" as const,note:r.note||null}:t.due])})}/>}</DrawnHead>
  {why?<section className={s.card} aria-labelledby="no-why-title" data-nurse-orders-why="">
   <b id="no-why-title" className={c.b}>{why.row.order} · {pname(why.row.patientId)}</b>
   <div className={s.row}>
    <div className={s.field}><label className={s.label} htmlFor="no-rs"><CircleHelp aria-hidden="true"/>{t.whyNot}</label>
     <select className={s.in} id="no-rs" value={why.reason} aria-invalid={bad==="rs"||undefined} aria-describedby={bad==="rs"?"no-said":undefined} onChange={e=>{setBad("");setWhy(w=>w&&{...w,reason:e.target.value});}}>
      <option value="">{t.chooseReason}</option>{WHY_NOT.map(w=><option key={w.code} value={w.code}>{w[L]}</option>)}</select></div>
    <div className={s.field}><label className={s.label} htmlFor="no-dt"><NotebookText aria-hidden="true"/>{t.details}</label>
     <input className={s.in} id="no-dt" autoComplete="off" maxLength={500} value={why.details} onChange={e=>setWhy(w=>w&&{...w,details:e.target.value})}/></div>
   </div>
   <div className={s.end}>
    <button type="button" className={"button-secondary "+s.btn} onClick={()=>{setWhy(null);setBad("");}}><ArrowLeft aria-hidden="true"/>{t.cancel}</button>
    <button type="button" className={"button-primary "+s.btn} disabled={!!busy} aria-busy={busy===why.row.key||undefined} onClick={()=>void tell()} data-nurse-orders-tell=""><Send aria-hidden="true"/>{busy===why.row.key?t.saving:t.tell}</button>
   </div>
  </section>:null}
  <section className={kit.listCard} aria-label={t.title} data-nurse-orders-list="">
   <ListTools lang={L} query={query} onQuery={setQuery} shown={shown.length} total={rows.length} label={t.search} chip={chip} onChip={setChip}
    chips={[{id:"all",label:t.all,count:rows.length},{id:"due",label:t.due,count:openRows.length},{id:"repeats",label:t.repeats,count:wardOrders.length}]}/>
   <span className={c.sr} id="no-repeats-why">{t.repeatsNot}</span>
   {staff.phase==="failed"?<p className={c.alert} role="alert">{t.staffFailed}</p>:null}
   {tasks.failed?<p className={c.alert} role="alert">{t.tasksFailed} <button type="button" className="button-secondary" onClick={()=>setTick(n=>n+1)}>{t.retry}</button></p>:null}
   {meds.failed?<p className={c.quiet} role="status">{t.medsFailed}</p>:null}
   {chip==="repeats"?<div data-nurse-orders-repeats="">{wardUnread?<p className={c.alert} role="alert">{t.wardUnread}</p>:null}{wardOrders.length?<table className={listClass}><thead><tr><th scope="col"><WordIcon words={t.patient}/>{t.patient}</th><th scope="col"><WordIcon words={t.order}/>{t.order}</th><th scope="col"><WordIcon words={t.due}/>{t.due}</th><th scope="col"><WordIcon words={t.action}/>{t.action}</th></tr></thead><tbody>{wardOrders.map((o,i)=><tr key={i}><td data-label={t.patient}><b className={s.n}>{pname(o.patientId)}</b><small className={s.small}><BedMark/>{t.bed} {o.bed}</small></td><td data-label={t.order}>{o.reason??(WARD_ROUND_TEXT[L] as Record<string,string>)["check_"+o.kind]??o.kind}</td><td data-label={t.due}>{o.dueAt?showTime(o.dueAt):"—"}</td><td data-label={t.action}><PatientTaskLink screen="M04-S08" patient={o.patientId} encounter={o.encounterId} className={"button-primary "+s.btn}><Check aria-hidden="true"/>{t.recordRound}</PatientTaskLink></td></tr>)}</tbody></table>:<p className={s.g} role="status">{t.wardNone}</p>}<span className={c.sr}>{t.repeatsNot}</span></div>
   :loading&&!rows.length?<p className={s.g} role="status">{t.loading}</p>:!shown.length?<p className={s.g} role="status">{t.none}</p>
   :<table className={listClass}><thead><tr>{head("patientId",t.patient)}{head("order",t.order)}{head("by",t.by)}{head("state",t.state)}<th scope="col"><MousePointerClick aria-hidden="true" className={s.thIcon}/>{t.action}</th></tr></thead>
    <tbody>{paged.part.map(r=><tr key={r.key} data-order-kind={r.kind} data-order-state={r.state}>
     <td data-label={t.patient}><b className={s.n}>{pname(r.patientId)}</b><small className={s.small}>{isId(r.patientId)?patientRef(r.patientId):""}</small></td>
     <td data-label={t.order}>{r.order||"—"}</td>
     <td data-label={t.by}>{isId(r.by)?name(r.by):"—"}{r.at?<> · <time dateTime={r.at}>{showTime(r.at)}</time></>:null}</td>
     <td data-label={t.state}>{r.state==="done"?<><span className={s.pill} data-tone="ok">{t.done}</span><small className={s.small}>{showTime(r.note)}</small></>
      :r.state==="notDone"?<><span className={s.pill} data-tone="urg">{t.notDone}</span><small className={s.small}>{r.note}</small></>
      :<span className={s.pill} data-tone="warn">{t.due}</span>}</td>
     <td data-label={t.action}>{r.state!=="due"?<span className={s.dash}>—</span>:<div className={c.rowActs}>
      {r.kind==="med"?<button type="button" className={"button-primary "+s.btn} onClick={()=>giveDose(r)} data-nurse-orders-dose=""><Pill aria-hidden="true"/>{t.giveDose}</button>
       :<button type="button" className={"button-primary "+s.btn} disabled={!!busy} aria-busy={busy===r.key||undefined} onClick={()=>void markDone(r)} data-nurse-orders-done=""><Check aria-hidden="true"/>{busy===r.key?t.saving:t.markDone}</button>}
      <button type="button" className={"button-secondary "+s.btn} disabled={!!busy} onClick={()=>{setWhy({row:r,reason:"",details:""});setBad("");window.scrollTo(0,0);}} data-nurse-orders-cannot=""><X aria-hidden="true"/>{t.cannot}</button>
     </div>}</td>
    </tr>)}</tbody></table>}
   {chip==="repeats"?<ListFoot/>:<ListFoot lang={L} paging={paged.foot}/>}
  </section>
  <section className={s.card} aria-labelledby="no-ward-title" data-nurse-ward-orders="">
   <h2 id="no-ward-title" className={s.h2}><Bed aria-hidden="true"/>{t.wardOrders}</h2>
   {wardUnread?<p className={c.alert} role="alert">{t.wardUnread}</p>:null}{wardOrders.length?<div className="list-rows-wrap"><table className={listClass}><thead><tr><th scope="col"><WordIcon words={t.patient}/>{t.patient}</th><th scope="col"><WordIcon words={t.order}/>{t.order}</th><th scope="col"><WordIcon words={t.due}/>{t.due}</th><th scope="col"><WordIcon words={t.action}/>{t.action}</th></tr></thead><tbody>{wardOrders.map((o,i)=><tr key={i}><td data-label={t.patient}><b className={s.n}>{pname(o.patientId)}</b><small className={s.small}><BedMark/>{t.bed} {o.bed}</small></td><td data-label={t.order}>{o.reason??(WARD_ROUND_TEXT[L] as Record<string,string>)["check_"+o.kind]??o.kind}</td><td data-label={t.due}>{o.dueAt?showTime(o.dueAt):"—"}</td><td data-label={t.action}><PatientTaskLink screen="M04-S08" patient={o.patientId} encounter={o.encounterId} className={"button-primary "+s.btn}><Check aria-hidden="true"/>{t.recordRound}</PatientTaskLink></td></tr>)}</tbody></table></div>:<p className={c.quiet}>{t.wardNone}<span className={c.sr}> {t.wardNot}</span></p>}
  </section>
  <ChartGrid data-nurse-orders-charts="">
   <ChartCard title={t.orders} sub={t.today}><Ring label={t.ordersWord} empty={t.none} rows={[[t.open,openRows.length],[t.done,rows.filter(r=>r.state==="done").length],[t.notDone,rows.filter(r=>r.state==="notDone").length]]}/></ChartCard>
   <ChartCard title={t.byDoctor}><Bars rows={byDoctor} empty={t.none}/></ChartCard>
  </ChartGrid>
  <SavedNotice notice={notice} textId="no-said" className={s.toast} data={{"data-nurse-orders-toast":""}}/>
 </Dw3Page>;
}
export default NurseDoctorOrders;
