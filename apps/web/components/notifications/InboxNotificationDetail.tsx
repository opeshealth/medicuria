"use client";
/** One notice in full, with its acknowledgement. */

import Link from "next/link";
import {ArrowLeft,Check,ExternalLink,RefreshCw} from "lucide-react";
import {useCallback,useEffect,useId,useRef,useState} from "react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {noticeKind,noticeRef} from "../../lib/app-shell/notice-words";
import {readableAddress} from "../../lib/app-shell/public-page-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {own} from "./HomeUrgentAlerts";
import {api} from "./NotificationWorkbench";
import {laboratoryTarget,type InboxRow} from "./PersonalInbox";
import {stateWord} from "../reliability/state-words";
import styles from "../../app/workforce/referrals/referrals.module.css";
import buttons from "./notification-actions.module.css";

const copy={
 en:{inbox:"Back to inbox",heading:"Notification details",loading:"Loading notification…",missing:"This notification is unavailable in your inbox.",failed:"The notification could not be loaded.",retry:"Try again",status:"Delivery status",priority:"Priority",received:"Created",due:"Acknowledge by",channel:"Channel",source:"Open laboratory workspace",open:"Open",noteOptional:"Note (optional)",noteRequired:"What you did (required)",noteNeeded:"Write what you did before acknowledging this message.",ack:"Acknowledge message",done:"Message acknowledged.",refused:"Acknowledgement failed. You can retry.",note:"Clinical review takes place in the source record."},
 fr:{inbox:"Retour à la boîte de réception",heading:"Détail de la notification",loading:"Chargement de la notification…",missing:"Cette notification est indisponible dans votre boîte de réception.",failed:"La notification n’a pas pu être chargée.",retry:"Réessayer",status:"État de livraison",priority:"Priorité",received:"Création",due:"Acquitter avant",channel:"Canal",source:"Ouvrir l’espace du laboratoire",open:"Ouvrir",noteOptional:"Note (facultatif)",noteRequired:"Ce que vous avez fait (obligatoire)",noteNeeded:"Écrivez ce que vous avez fait avant d’acquitter ce message.",ack:"Acquitter le message",done:"Message acquitté.",refused:"Échec de l’acquittement. Vous pouvez réessayer.",note:"La revue clinique se fait dans le dossier source."}
} as const;

/** Reads one notice of the person's own inbox and records that it was seen. A notice of somebody else is answered as missing. */
export function InboxNotificationDetail({id}:{id:string}){
 useFacilityProfile();
 const [lang]=useShellLanguage(),t=copy[lang];
 const [item,setItem]=useState<InboxRow|null>(null);
 const [state,setState]=useState<"loading"|"ready"|"missing"|"failed">("loading");
 const [saving,setSaving]=useState(false);
 const [outcome,setOutcome]=useState<"done"|"refused"|null>(null);
 const [refusal,setRefusal]=useState("");
 const [note,setNote]=useState(""),[needNote,setNeedNote]=useState(false);
 const noteId=useId(),noteField=useRef<HTMLTextAreaElement>(null);
 const [revision,reload]=useState(0);
 const refresh=useCallback(()=>reload(value=>value+1),[]);
 useEffect(()=>{
  let active=true;
  setState("loading");
  setItem(null);
  void api<InboxRow[]>("GET","connectors/M37/inbox",undefined,{itemId:id,limit:1}).then(result=>{
   if(!active)return;
   if(!result.ok){setState([401,403,404].includes(result.status)?"missing":"failed");return;}
   const record=result.data.find(row=>row.item_id.toLowerCase()===id.toLowerCase());
   setItem(record??null);
   setState(record?"ready":"missing");
  });
  return ()=>{active=false;};
 },[id,revision]);

 const acknowledge=async()=>{
  if(saving||!item)return;
  const said=note.trim(),ask=()=>{setNeedNote(true);noteField.current?.focus();};
  if(item.noteRequired&&!said){ask();return;}
  setNeedNote(false);
  setSaving(true);
  setOutcome(null);
  try{
   const result=await api("POST","connectors/M37/"+id+"/acknowledge",said?{note:said}:{});
   // The hospital can ask for a note on a critical message: the service says so, and the field is shown again.
   if(!result.ok&&result.error==="acknowledgement_note_required"){ask();return;}
   setOutcome(result.ok?"done":"refused");
   setRefusal(result.ok?"":stateWord(lang,result.error));
   if(result.ok){
    window.dispatchEvent(new Event("medicuria:inbox-updated"));
    refresh();
   }
  }finally{setSaving(false);}
 };
 // The message names its own page; the laboratory's older messages name only their record. Only a page of this application is offered.
 const named=readableAddress(item?.deep_link??null),link=named&&/^\/workforce\/[A-Za-z0-9/_?=&.-]*$/.test(named)?named:null;
 const source=link?null:item?laboratoryTarget(item.reference):null;
 // acknowledged: also true when this reader answered an announcement, or the emergency it told of is over; its state stays DELIVERED for the others.
 const canAck=item&&item.acknowledged!==true&&item.state!=="ACKNOWLEDGED"&&(item.state==="DELIVERED"||item.state==="ESCALATED"||Boolean(item.local_escalated_at));
 return <section className={styles.root} lang={lang}>
  <Link href={screenPath("M37-S01")}><ArrowLeft className="icon-sm" aria-hidden="true"/> {t.inbox}</Link>
  <div className={styles.head}><h1 data-screen-id="M37-S02">{own(item?.title??"",lang==="fr",item&&noticeRef(item))||noticeKind(item?.template_ref,lang)||t.heading}</h1></div>
  {outcome&&<p className={styles.notice} role={outcome==="done"?"status":"alert"}>{t[outcome]}{outcome==="refused"&&refusal&&refusal!=="—"?" ("+refusal+")":""}</p>}
  {state==="loading"&&<p role="status">{t.loading}</p>}
  {state==="missing"&&<p role="status">{t.missing}</p>}
  {state==="failed"&&<div role="alert"><p>{t.failed}</p><button className={buttons.secondary} onClick={refresh}><RefreshCw className="icon-md" aria-hidden="true"/>{t.retry}</button></div>}
  {item&&<div className={styles.details}>{item.body&&<p style={{whiteSpace:"pre-line",overflowWrap:"anywhere"}}>{own(item.body,lang==="fr",noticeRef(item))}</p>}<dl>
   <div><dt>{t.status}</dt><dd>{stateWord(lang,item.state)}</dd></div>
   <div><dt>{t.channel}</dt><dd>{stateWord(lang,item.channel)}</dd></div>
   {item.severity&&<div><dt>{t.priority}</dt><dd>{stateWord(lang,item.severity)}</dd></div>}
   <div><dt>{t.received}</dt><dd>{showTime(item.created_at)}</dd></div>
   {item.ack_deadline_at&&<div><dt>{t.due}</dt><dd>{showTime(item.ack_deadline_at)}</dd></div>}
  </dl>
   {/* An announcement keeps no note, so none is asked. */}
   {canAck&&item.announcement!==true&&<div className={styles.field}><label htmlFor={noteId}>{item.noteRequired?t.noteRequired:t.noteOptional}</label>
    <textarea id={noteId} ref={noteField} rows={3} maxLength={500} value={note} onChange={e=>setNote(e.target.value)} aria-required={item.noteRequired||undefined} aria-invalid={needNote||undefined} aria-describedby={needNote?noteId+"-e":undefined}/>
    {needNote&&<p role="alert" id={noteId+"-e"}>{t.noteNeeded}</p>}</div>}
   <div className={styles.actions}>{link&&<Link href={link}><ExternalLink className="icon-sm" aria-hidden="true"/> {t.open}</Link>}{source&&<Link href={source}><ExternalLink className="icon-sm" aria-hidden="true"/> {t.source}</Link>}
    {canAck&&<button type="button" className={buttons.primary} disabled={saving} onClick={()=>void acknowledge()}><Check className="icon-md" aria-hidden="true"/>{t.ack}</button>}
   </div><p className={styles.muted}>{t.note}</p>
  </div>}
 </section>;
}
