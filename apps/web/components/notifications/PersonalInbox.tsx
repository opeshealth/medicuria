"use client";
/**
 * The messages of the signed-in person (M37), with a link to the screen where the work is done. The record itself is read on its own screen, with its own rights.
 */
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {Check,CheckCheck,ChevronDown,ExternalLink,RefreshCw} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {notificationHref} from "../../lib/notification-links";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {joinFirstPage} from "../../lib/app-shell/first-page.mjs";
import styles from "../../app/workforce/referrals/referrals.module.css";
import v24 from "./notification-actions.module.css";
import {noticeRef,ownWords} from "../../lib/app-shell/notice-words";
import {stateWord} from "../reliability/state-words";
import type {NotificationApi} from "./NotificationWorkbench";
export type InboxRow={item_id:string;title:string|null;body?:string|null;deep_link?:string|null;acknowledged?:boolean;/** One message with many readers: it keeps no note. */announcement?:boolean;noteRequired?:boolean;severity:string|null;reference:string|null;template_ref:string|null;channel:string;state:string;local_escalated_at?:string|null;ack_deadline_at:string|null;created_at:string};
type Row=InboxRow;

const PAGE=25;
/** The hospital can ask for a note on every critical message (CriticalNoteRule). This list has no note field, so it says where the note is written. */
const NOTE_NEEDED="acknowledgement_note_required";
const dict={
 en:{heading:"Messages to you",message:"Message",severity:"Priority",state:"State",received:"Received",deadline:"Acknowledge by",action:"Action",open:"Open laboratory record",openRecovery:"Open Recovery and handover",ack:"Acknowledge",ackSelected:"Acknowledge selected",selectAll:"Select all waiting",selectRow:"Select message",batchDone:"Acknowledged",batchPartial:"acknowledged, failed",more:"Show more",empty:"No messages are addressed to you.",ok:"The message is acknowledged.",refused:"Action refused: ",noteNeeded:"The hospital asks for a note on an urgent message. Open the message, write what you did, then acknowledge it.",failed:"Your messages could not be read: ",waiting:"Not delivered yet",raised:"Urgent: raised here because the outside delivery is not confirmed",refresh:"Refresh",note:"Acknowledging a message does not acknowledge a critical result. Do that on the laboratory record."},
 fr:{heading:"Messages pour vous",message:"Message",severity:"Priorité",state:"État",received:"Reçu",deadline:"À acquitter avant",action:"Action",open:"Ouvrir le dossier de laboratoire",openRecovery:"Ouvrir Réveil et transmission",ack:"Acquitter",ackSelected:"Acquitter la sélection",selectAll:"Tout sélectionner (en attente)",selectRow:"Sélectionner le message",batchDone:"Acquittés",batchPartial:"acquittés, échecs",more:"Charger la suite",empty:"Aucun message ne vous est adressé.",ok:"Le message est acquitté.",refused:"Action refusée : ",noteNeeded:"L’hôpital demande une note pour un message urgent. Ouvrez le message, écrivez ce que vous avez fait, puis acquittez-le.",failed:"Vos messages n'ont pas pu être lus : ",waiting:"Pas encore livré",raised:"Urgent : signalé ici car la livraison extérieure n'est pas confirmée",refresh:"Actualiser",note:"Acquitter un message n'acquitte pas un résultat critique. Faites-le dans le dossier de laboratoire."}
} as const;
/** The M11 screen that owns the referenced record. The record itself is read there, inside the reader's own care scope. */
/** The theatre handover message (title fixed in M14Service.HANDOVER_TITLE) opens Recovery and handover, where the receiver accepts. */
export const theatreTarget=(title:string|null|undefined)=>title?.startsWith("Patient to accept from theatre")?screenPath("M14-S06"):null;
export const laboratoryTarget=(reference:string|null)=>reference?.startsWith("m11:critical/")?screenPath("M11-S08"):reference?.startsWith("m11:order/")?screenPath("M11-S09"):null;
/** Messages the server addressed to the signed-in person. Shown only to a person whose role holds an inbox; the delivery queue below is a separate staff duty. */
export function PersonalInbox({api,lang,onAvailable}:{api:NotificationApi;lang:"en"|"fr";onAvailable:(v:boolean)=>void}){
 useFacilityProfile();
 const t=dict[lang];
 const [rows,setRows]=useState<Row[]|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[more,setMore]=useState(false);
 const [checkedIds,setCheckedIds]=useState<string[]>([]);
 const shown=useRef<Row[]|null>(null);shown.current=rows;
 const load=useCallback(async(before?:Row,quiet=false)=>{
  const q:Record<string,string|number>={limit:PAGE};
  if(before){q.beforeAt=new Date(before.created_at).toISOString();q.beforeId=before.item_id;}
  const r=await api<Row[]>("GET","connectors/M37/inbox",undefined,q);
  if(r.ok){
   const list=before?{rows:[...(shown.current??[]),...r.data],joined:false}:joinFirstPage(r.data,quiet?shown.current??[]:[],PAGE,(m:Row)=>m.item_id);
   setRows(list.rows);if(!list.joined)setMore(r.data.length===PAGE);setError("");onAvailable(true);if(!before)setCheckedIds([]);}
  else{const none=r.status===401||r.status===403;if(quiet&&!none)return;setRows(null);setError(none?"":r.error);onAvailable(!none);}
 },[api,onAvailable]);
 // The inbox keeps itself fresh; a timed read never drops ticked rows or pages already shown. It goes on after a failure, so it comes back with the service.
 useAutoRefresh(()=>load(undefined,true),(rows!==null||error!=="")&&!busy&&checkedIds.length===0);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{
  const changed=()=>{void load();};
  window.addEventListener("medicuria:inbox-updated",changed);
  return ()=>window.removeEventListener("medicuria:inbox-updated",changed);
 },[load]);
 const isAckable=(m:Row)=>m.acknowledged!==true&&(m.state==="DELIVERED"||m.state==="ESCALATED"||(Boolean(m.local_escalated_at)&&m.state!=="ACKNOWLEDGED"));
 const acknowledge=async(id:string)=>{
  if(busy)return;setBusy(true);setNotice("");
  try{const r=await api("POST","connectors/M37/"+id+"/acknowledge");setNotice(r.ok?t.ok:r.error===NOTE_NEEDED?t.noteNeeded:t.refused+stateWord(lang,r.error));if(r.ok)window.dispatchEvent(new Event("medicuria:inbox-updated"));}
  finally{setBusy(false);}
 };
 const ackSelected=async()=>{
  if(busy||!checkedIds.length)return;
  setBusy(true);setNotice("");
  try{
   const res=await Promise.allSettled(checkedIds.map(id=>api("POST","connectors/M37/"+id+"/acknowledge")));
   const okCount=res.filter(x=>x.status==="fulfilled"&&x.value.ok).length;
   const failCount=res.length-okCount;
   const note=res.some(x=>x.status==="fulfilled"&&!x.value.ok&&x.value.error===NOTE_NEEDED);
   setNotice(failCount===0?`${t.batchDone}: ${okCount}`:`${okCount} ${t.batchPartial}: ${failCount}${note?". "+t.noteNeeded:""}`);
   if(okCount>0)window.dispatchEvent(new Event("medicuria:inbox-updated"));
  }finally{setBusy(false);}
 };
 if(error)return <div className={styles.panel}><h2>{t.heading}</h2><StateMessage kind="error" lang={lang} message={t.failed+stateWord(lang,error)} onRetry={()=>void load()}/></div>;
 if(!rows)return null;
 const pendingIds=rows.filter(isAckable).map(m=>m.item_id);
 const allPendingSelected=pendingIds.length>0&&pendingIds.every(id=>checkedIds.includes(id));
 return <div className={styles.panel}>
  <div className={styles.head}><h2>{t.heading}</h2>
   <div className={styles.actions}>
    {pendingIds.length>0&&<button type="button" className={v24.secondary} disabled={busy} onClick={()=>setCheckedIds(allPendingSelected?[]:pendingIds)}><CheckCheck className="icon-md" aria-hidden="true"/>{t.selectAll} ({pendingIds.length})</button>}
    {checkedIds.length>0&&<button type="button" className={v24.primary} disabled={busy} onClick={()=>void ackSelected()}><Check className="icon-md" aria-hidden="true"/>{t.ackSelected} ({checkedIds.length})</button>}
    <button type="button" className={v24.secondary} disabled={busy} onClick={()=>void load()}><RefreshCw className="icon-md" aria-hidden="true"/>{t.refresh}</button>
   </div>
  </div>
  <p className={styles.muted}>{t.note}</p>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {!rows.length?<StateMessage kind="empty" message={t.empty}/>:<div className={styles.tableWrap}><table className={styles.table}>
   <thead><tr><th>{t.selectRow}</th><th>{t.message}</th><th>{t.severity}</th><th>{t.state}</th><th>{t.received}</th><th>{t.deadline}</th><th>{t.action}</th></tr></thead>
   <tbody>{rows.map(m=>{const href=laboratoryTarget(m.reference)??theatreTarget(m.title);const ackable=isAckable(m);const checked=checkedIds.includes(m.item_id);return <tr key={m.item_id}>
    <td><input type="checkbox" aria-label={`${t.selectRow}: ${(m.title&&ownWords(m.title,lang,noticeRef(m)))||m.template_ref||showTime(m.created_at)}`} disabled={!ackable||busy} checked={checked} onChange={e=>setCheckedIds(prev=>e.target.checked?[...prev,m.item_id]:prev.filter(x=>x!==m.item_id))}/></td>
    <td><Link href={notificationHref(m.item_id)}>{(m.title&&ownWords(m.title,lang,noticeRef(m)))||m.template_ref||t.message}</Link></td><td>{m.severity?stateWord(lang,m.severity):"—"}</td><td>{stateWord(lang,m.state)}{m.local_escalated_at&&m.state!=="ACKNOWLEDGED"&&<> · <strong>{t.raised}</strong></>}</td><td>{showTime(m.created_at)}</td>
    <td>{m.ack_deadline_at?showTime(m.ack_deadline_at):"—"}</td>
    <td>{href&&<Link href={href}><ExternalLink className="icon-sm" aria-hidden="true"/> {theatreTarget(m.title)?t.openRecovery:t.open}</Link>} {ackable?<button type="button" className={v24.primary} disabled={busy} onClick={()=>void acknowledge(m.item_id)}><Check className="icon-md" aria-hidden="true"/>{t.ack}</button>:m.state!=="ACKNOWLEDGED"&&<span className={styles.muted}>{t.waiting}</span>}</td></tr>;})}</tbody></table></div>}
  {more&&<div className={styles.actions}><button type="button" className={v24.secondary} disabled={busy} onClick={()=>void load(rows[rows.length-1])}><ChevronDown className="icon-md" aria-hidden="true"/>{t.more}</button></div>}
 </div>;
}
