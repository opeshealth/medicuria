"use client";
/** A person's own leave, for "My workday", the nurse home and the profile. Reads and asks through the HR service (/me/leave). It never shows or changes
 * anybody else's leave. */

import {DateInput} from "../ui/DateInput";
import {useEffect,useRef,useState} from "react";
import {leaveFigure} from "../../lib/hr/hire-date";
import {leaveWords} from "../../lib/hr/leave-words";
import {leaveNotice} from "../../lib/hr/leave-notice";
import {call,newKey,type Result} from "../../lib/hr/client";
import {enumLabel, type Lang} from "../../lib/hr/i18n";
import {unlessLost} from "../../lib/clinical/server-message";
import {CalendarClock,Send,Undo2,X} from "lucide-react";
import {Badge,Field,InFrontDisclosure,StateMessage} from "../dashboards/kit";
import {showTime} from "../../lib/facility-profile";
import styles from "./gate.module.css";

const day=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)?showTime(value+"T12:00:00Z",{utc:true}).split(" ")[0]:value;

type Own = {linked:boolean; noticeDays?:number; leaveTypes?:{id:string;code:string;paid:boolean}[]; balances?:{leaveType:string;paid:boolean;balance:string|null}[];
 requests?:{id:string;version:number;leaveType:string;fromDate:string;toDate:string;days:string|number;status:string;decisionNote?:string|null}[]};

const copy={
 en:{title:"My leave",type:"Leave type",from:"First day",to:"Last day",send:"Request leave",sent:"Leave request sent for approval.",
  none:"You have no leave requests.",balance:"Balance (days)",loading:"Loading your leave…",error:"Your leave could not be loaded.",
  unlinked:"Your account is not linked to a staff record yet. Ask HR to link it from your profile.",
  needs:"Choose a leave type and both dates.",noTypes:"No kind of leave is set up yet, so leave cannot be requested. Human Resources adds the leave types under Attendance and leave.",
  codes:{hire_date_to_confirm:"Your hire date is not known yet, so paid leave cannot be counted. Ask Human Resources to enter it.",insufficient_leave:"Your balance is too low for these days.",duplicate_record:"You already have a leave request covering these dates.",
   invalid_leave:"These dates cannot be requested. Check the dates and that they include a working day.",staff_record_not_linked:"Your account is not linked to a staff record yet.",
   invalid_transition:"Your staff record is not active, so leave cannot be requested."} as Record<string,string>,
  failed:"The leave request was not sent. Try again.",cancel:"Cancel request",why:"Why you cancel it",keep:"Keep it",cancelled:"Leave request cancelled.",
  notCancelled:"The request was not cancelled. It may have been decided already: read your leave again."},
 fr:{title:"Mes congés",type:"Type de congé",from:"Premier jour",to:"Dernier jour",send:"Demander un congé",sent:"Demande de congé envoyée pour approbation.",
  none:"Vous n’avez aucune demande de congé.",balance:"Solde (jours)",loading:"Chargement de vos congés…",error:"Vos congés n’ont pas pu être chargés.",
  unlinked:"Votre compte n’est pas encore associé à un dossier du personnel. Demandez aux RH de l’associer depuis votre profil.",
  needs:"Choisissez un type de congé et les deux dates.",noTypes:"Aucun type de congé n’est encore créé : une demande n’est pas possible. Les ressources humaines les ajoutent dans Présence et congés.",
  codes:{hire_date_to_confirm:"Votre date d’embauche n’est pas encore connue : les congés payés ne peuvent pas être calculés. Demandez aux Ressources humaines de la saisir.",insufficient_leave:"Votre solde est insuffisant pour ces jours.",duplicate_record:"Une demande de congé couvre déjà ces dates.",
   invalid_leave:"Ces dates ne peuvent pas être demandées. Vérifiez-les et qu’elles incluent un jour ouvré.",staff_record_not_linked:"Votre compte n’est pas encore associé à un dossier du personnel.",
   invalid_transition:"Votre dossier du personnel n’est pas actif : un congé ne peut pas être demandé."} as Record<string,string>,
  failed:"La demande de congé n’a pas été envoyée. Réessayez.",cancel:"Annuler la demande",why:"Pourquoi vous l’annulez",keep:"La garder",cancelled:"Demande de congé annulée.",
  notCancelled:"La demande n’a pas été annulée. Elle a peut-être déjà été décidée : relisez vos congés."}
};

function Body({lang}:{lang:Lang}){
 const t=copy[lang];
 const [result,setResult]=useState<Result<Own>|null>(null);
 const [attempt,setAttempt]=useState(0);
 const [form,setForm]=useState({type:"",from:"",to:""});
 const [busy,setBusy]=useState(false);
 const [note,setNote]=useState<{ok:boolean;text:string}|null>(null);
 const [cancelling,setCancelling]=useState<{id:string;why:string}|null>(null);
 const key=useRef(newKey()),cancelKey=useRef(newKey());
 useEffect(()=>{
  const controller=new AbortController();
  void call<Own>("GET","me/leave",{signal:controller.signal}).then(r=>{if(!controller.signal.aborted)setResult(r);});
  return ()=>controller.abort();
 },[attempt]);
 const data=result?.ok?result.data:null;
 const ready=!!form.type&&!!form.from&&!!form.to&&form.to>=form.from;
 async function send(){
  if(!ready){setNote({ok:false,text:t.needs});return;}
  setBusy(true);setNote(null);
  const r=await call("POST","me/leave-requests",{key:key.current,body:{leaveTypeId:form.type,fromDate:form.from,toDate:form.to}});
  setBusy(false);
  if(r.ok){key.current=newKey();setForm({type:"",from:"",to:""});setNote({ok:true,text:t.sent});setAttempt(n=>n+1);}
  else setNote({ok:false,text:unlessLost(r.code,lang,t.codes[r.code]??t.failed)});
 }
 /** Takes back a request nobody has decided yet; the service refuses any other. */
 async function cancel(id:string,version:number){
  const reason=cancelling?.why.trim();if(!reason)return;
  setBusy(true);setNote(null);
  const r=await call("POST",`me/leave-requests/${id}/withdraw`,{key:cancelKey.current,body:{expectedVersion:version,reason}});
  setBusy(false);
  setNote({ok:r.ok,text:r.ok?t.cancelled:unlessLost(r.code,lang,t.notCancelled)});
  if(r.ok){cancelKey.current=newKey();setCancelling(null);setAttempt(n=>n+1);}
 }
 if(!result)return <StateMessage kind="loading" message={t.loading}/>;
 if(!result.ok)return <StateMessage kind="error" lang={lang} message={t.error} onRetry={()=>{setResult(null);setAttempt(n=>n+1);}}/>;
 if(!data?.linked)return <StateMessage kind="unavailable" message={t.unlinked}/>;
 return <div className={styles.stack}>
  {(data.balances??[]).length>0&&<dl className={styles.kv}>{data.balances!.map(b=><div key={b.leaveType}><dt>{leaveWords(b.leaveType,lang)}</dt><dd>{b.paid?leaveFigure(b.balance,lang==="fr"):"—"}</dd></div>)}</dl>}
  <form className={styles.stack} onSubmit={e=>{e.preventDefault();void send();}} noValidate>
   {leaveNotice(data.noticeDays,lang==="fr")&&<p>{leaveNotice(data.noticeDays,lang==="fr")}</p>}
   <div className={styles.inline}>
    <Field label={t.type} lang={lang} required><select value={form.type} onChange={e=>{setForm({...form,type:e.target.value});key.current=newKey();}}>
     <option value="">—</option>{(data.leaveTypes??[]).map(x=><option key={x.id} value={x.id}>{leaveWords(x.code,lang)}</option>)}</select></Field>
    <Field label={t.from} lang={lang} required><DateInput type="date" value={form.from} onChange={e=>{setForm({...form,from:e.target.value});key.current=newKey();}}/></Field>
    <Field label={t.to} lang={lang} required><DateInput type="date" value={form.to} onChange={e=>{setForm({...form,to:e.target.value});key.current=newKey();}}/></Field>
   </div>
   {!(data.leaveTypes??[]).length&&<p role="note">{t.noTypes}</p>}
   {note&&<p className={note.ok?undefined:"field-error"} role={note.ok?"status":"alert"}>{note.text}</p>}
   <div className={styles.actions}><button type="submit" className="button-primary" disabled={busy}><Send aria-hidden="true"/>{t.send}</button></div>
  </form>
  {(data.requests??[]).length===0?<StateMessage kind="empty" message={t.none}/>:<ul className={styles.list}>{data.requests!.map(x=><li key={x.id}>
   <Badge tone={x.status==="APPROVED"?"good":x.status==="REJECTED"?"urgent":x.status==="SUBMITTED"?"warning":undefined}>{enumLabel(lang,"leave",x.status)}</Badge> {leaveWords(x.leaveType,lang)} · {day(x.fromDate)} – {day(x.toDate)} · {String(x.days)}{x.decisionNote?` · ${x.decisionNote}`:""}
   {x.status==="SUBMITTED"&&cancelling?.id!==x.id&&<> <button type="button" className="button-secondary" onClick={()=>{cancelKey.current=newKey();setCancelling({id:x.id,why:""});}}><X aria-hidden="true"/>{t.cancel}</button></>}
   {cancelling?.id===x.id&&<form className={styles.inline} onSubmit={e=>{e.preventDefault();void cancel(x.id,x.version);}}>
    <Field label={t.why} lang={lang} required><input value={cancelling.why} maxLength={300} onChange={e=>{cancelKey.current=newKey();setCancelling({id:x.id,why:e.target.value});}}/></Field>
    <button type="submit" className="button-primary" disabled={busy||!cancelling.why.trim()}><X aria-hidden="true"/>{t.cancel}</button>
    <button type="button" className="button-secondary" onClick={()=>setCancelling(null)}><Undo2 aria-hidden="true"/>{t.keep}</button></form>}</li>)}</ul>}
 </div>;
}

/** label: the words of the button that opens it, where a drawing names it ("Ask for leave or a swap" on the nurse's My workday). */
export function MyLeave({lang,label}:{lang:Lang;label?:string}){
 const [open,setOpen]=useState(false);
 return <InFrontDisclosure label={label??copy[lang].title} icon={CalendarClock} title={label??copy[lang].title} lang={lang} onOpenChange={setOpen}>
  {open&&<Body lang={lang}/>}
 </InFrontDisclosure>;
}
