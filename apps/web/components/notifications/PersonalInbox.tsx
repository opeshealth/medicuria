"use client";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {Check,CheckCheck,ChevronDown,ExternalLink,Eye,RefreshCw,X} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import styles from "../../app/workforce/referrals/referrals.module.css";
import v24 from "./v24.module.css";
import {stateWord} from "../reliability/state-words";
import type {NotificationApi} from "./NotificationWorkbench";
type Row={item_id:string;title:string|null;severity:string|null;reference:string|null;template_ref:string|null;channel:string;state:string;local_escalated_at?:string|null;ack_deadline_at:string|null;created_at:string};
const PAGE=25;
const dict={
 en:{heading:"Messages to you",message:"Message",severity:"Priority",state:"State",received:"Received",deadline:"Acknowledge by",action:"Action",open:"Open laboratory record",details:"View details",close:"Close",channel:"Channel",reference:"Linked record",ack:"Acknowledge",ackSelected:"Acknowledge selected",selectAll:"Select all waiting",selectRow:"Select message",batchDone:"Acknowledged",batchPartial:"acknowledged, failed",more:"Show more",empty:"No messages are addressed to you.",ok:"The message is acknowledged.",refused:"Action refused: ",failed:"Your messages could not be read: ",waiting:"Not delivered yet",raised:"Urgent: raised here because the outside delivery is not confirmed",refresh:"Refresh",note:"Acknowledging a message does not acknowledge a critical result. Do that on the laboratory record."},
 fr:{heading:"Messages pour vous",message:"Message",severity:"Priorité",state:"État",received:"Reçu",deadline:"À acquitter avant",action:"Action",open:"Ouvrir le dossier de laboratoire",details:"Voir les détails",close:"Fermer",channel:"Canal",reference:"Dossier lié",ack:"Acquitter",ackSelected:"Acquitter la sélection",selectAll:"Tout sélectionner (en attente)",selectRow:"Sélectionner le message",batchDone:"Acquittés",batchPartial:"acquittés, échecs",more:"Charger la suite",empty:"Aucun message ne vous est adressé.",ok:"Le message est acquitté.",refused:"Action refusée : ",failed:"Vos messages n'ont pas pu être lus : ",waiting:"Pas encore livré",raised:"Urgent : signalé ici car la livraison extérieure n'est pas confirmée",refresh:"Actualiser",note:"Acquitter un message n'acquitte pas un résultat critique. Faites-le dans le dossier de laboratoire."}
} as const;
/** The M11 screen that owns the referenced record. The record itself is read there, inside the reader's own care scope. */
const target=(reference:string|null)=>reference?.startsWith("m11:critical/")?screenPath("M11-S08"):reference?.startsWith("m11:order/")?screenPath("M11-S09"):null;
/** Messages the server addressed to the signed-in person. Shown only to a person whose role holds an inbox; the delivery queue below is a separate staff duty. */
export function PersonalInbox({api,lang,onAvailable}:{api:NotificationApi;lang:"en"|"fr";onAvailable:(v:boolean)=>void}){
 useFacilityProfile();
 const t=dict[lang];
 const [rows,setRows]=useState<Row[]|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[more,setMore]=useState(false);
 const [checkedIds,setCheckedIds]=useState<string[]>([]),[selected,setSelected]=useState<Row|null>(null);
 const load=useCallback(async(before?:Row,quiet=false)=>{
  const q:Record<string,string|number>={limit:PAGE};
  if(before){q.beforeAt=new Date(before.created_at).toISOString();q.beforeId=before.item_id;}
  const r=await api<Row[]>("GET","connectors/M37/inbox",undefined,q);
  if(r.ok){
   setRows(p=>before&&p?[...p,...r.data]:r.data);
   setMore(r.data.length===PAGE);setError("");onAvailable(true);
   if(!before){setCheckedIds([]);setSelected(prev=>prev?r.data.find(x=>x.item_id===prev.item_id)??null:null);}
  }
  else{const none=r.status===401||r.status===403;if(quiet&&!none)return;setRows(null);setError(none?"":r.error);onAvailable(!none);}
 },[api,onAvailable]);
 // The inbox keeps itself fresh; a timed read never drops ticked rows or pages already shown.
 useAutoRefresh(()=>load(undefined,true),rows!==null&&!busy&&checkedIds.length===0&&rows.length<=PAGE);
 useEffect(()=>{void load();},[load]);
 const isAckable=(m:Row)=>m.state==="DELIVERED"||m.state==="ESCALATED"||(Boolean(m.local_escalated_at)&&m.state!=="ACKNOWLEDGED");
 const acknowledge=async(id:string)=>{
  if(busy)return;setBusy(true);setNotice("");
  try{const r=await api("POST","connectors/M37/"+id+"/acknowledge");setNotice(r.ok?t.ok:t.refused+stateWord(lang,r.error));if(r.ok)await load();}
  finally{setBusy(false);}
 };
 const ackSelected=async()=>{
  if(busy||!checkedIds.length)return;
  setBusy(true);setNotice("");
  try{
   const res=await Promise.allSettled(checkedIds.map(id=>api("POST","connectors/M37/"+id+"/acknowledge")));
   const okCount=res.filter(x=>x.status==="fulfilled"&&x.value.ok).length;
   const failCount=res.length-okCount;
   setNotice(failCount===0?`${t.batchDone}: ${okCount}`:`${okCount} ${t.batchPartial}: ${failCount}`);
   if(okCount>0)await load();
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
   <tbody>{rows.map(m=>{const href=target(m.reference);const ackable=isAckable(m);const checked=checkedIds.includes(m.item_id);return <tr key={m.item_id}>
    <td><input type="checkbox" aria-label={`${t.selectRow}: ${m.title||m.template_ref||showTime(m.created_at)}`} disabled={!ackable||busy} checked={checked} onChange={e=>setCheckedIds(prev=>e.target.checked?[...prev,m.item_id]:prev.filter(x=>x!==m.item_id))}/></td>
    <td><button type="button" className={v24.secondary} aria-pressed={selected?.item_id===m.item_id} onClick={()=>setSelected(m)}><Eye className="icon-sm" aria-hidden="true"/>{m.title||m.template_ref||"—"}</button></td><td>{m.severity?stateWord(lang,m.severity):"—"}</td><td>{stateWord(lang,m.state)}{m.local_escalated_at&&m.state!=="ACKNOWLEDGED"&&<> · <strong>{t.raised}</strong></>}</td><td>{showTime(m.created_at)}</td>
    <td>{m.ack_deadline_at?showTime(m.ack_deadline_at):"—"}</td>
    <td>{href&&<Link href={href}><ExternalLink className="icon-sm" aria-hidden="true"/> {t.open}</Link>} {ackable?<button type="button" className={v24.primary} disabled={busy} onClick={()=>void acknowledge(m.item_id)}><Check className="icon-md" aria-hidden="true"/>{t.ack}</button>:m.state!=="ACKNOWLEDGED"&&<span className={styles.muted}>{t.waiting}</span>}</td></tr>;})}</tbody></table></div>}
  {selected&&<div className={styles.details} data-inbox-detail="true">
   <div className={styles.head}>
    <h3>{selected.title||selected.template_ref||t.message}</h3>
    <button type="button" className={v24.secondary} onClick={()=>setSelected(null)}><X className="icon-sm" aria-hidden="true"/>{t.close}</button>
   </div>
   <dl>
    <div><dt>{t.severity}</dt><dd>{selected.severity?stateWord(lang,selected.severity):"—"}</dd></div>
    <div><dt>{t.state}</dt><dd>{stateWord(lang,selected.state)}</dd></div>
    <div><dt>{t.channel}</dt><dd>{stateWord(lang,selected.channel)}</dd></div>
    <div><dt>{t.received}</dt><dd>{showTime(selected.created_at)}</dd></div>
    {selected.ack_deadline_at&&<div><dt>{t.deadline}</dt><dd>{showTime(selected.ack_deadline_at)}</dd></div>}
    {selected.reference&&<div><dt>{t.reference}</dt><dd>{selected.reference}</dd></div>}
   </dl>
   <div className={styles.actions}>
    {target(selected.reference)&&<Link className={v24.secondary} href={target(selected.reference)!}><ExternalLink className="icon-sm" aria-hidden="true"/>{t.open}</Link>}
    {isAckable(selected)&&<button type="button" className={v24.primary} disabled={busy} onClick={()=>void acknowledge(selected.item_id)}><Check className="icon-md" aria-hidden="true"/>{t.ack}</button>}
   </div>
  </div>}
  {more&&<div className={styles.actions}><button type="button" className={v24.secondary} disabled={busy} onClick={()=>void load(rows[rows.length-1])}><ChevronDown className="icon-md" aria-hidden="true"/>{t.more}</button></div>}
 </div>;
}
