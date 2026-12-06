"use client";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import Link from "next/link";
import {Check,GitCompare,RotateCcw,Trash2,X} from "lucide-react";
import {useEffect,useRef,useState} from "react";
import {ActionButton,Badge,Empty,fmtTime,styles,toneFor,useOf} from "./ui";
import {call} from "../../lib/offline/client";
import {canDiscard,canRetry,countQueue} from "../../lib/offline/queue-actions";
import {enumLabel,errorKey,safetyLabel} from "../../lib/offline/i18n";
import type {Device} from "../../lib/offline/device";
import type {QueueEntry} from "../../../../packages/offline-device-sdk/src/index.ts";

type Page={total:number};
type Pending={kind:"retry"}|{kind:"discard";seq:number}|null;
const tone=(s:string)=>toneFor(s==="CONFLICTED"?"CONFLICT":s==="DENIED"?"REJECTED":s);

/** Pending / failed / conflict counts, per-command status, and retry / discard behind an explicit confirmation. */
export default function QueueVisibility({device,entries,onChanged}:{device:Device|null;entries:QueueEntry[];onChanged:()=>Promise<void>|void}){
 const {t,lang}=useOf();
 const [confirm,setConfirm]=useState<Pending>(null);
 const [busy,setBusy]=useState(false);
 const [note,setNote]=useState<string|null>(null);
 const [error,setError]=useState<string|null>(null);
 const [server,setServer]=useState<{conflict:number|null;rejected:number|null}>({conflict:null,rejected:null});
 const cancelRef=useRef<HTMLButtonElement>(null);
 const c=countQueue(entries);
 useEffect(()=>{
  let live=true;
  (async()=>{
   const a=await call<Page>("GET","commands",{query:{status:"CONFLICT",size:1}});
   const b=await call<Page>("GET","commands",{query:{status:"REJECTED",size:1}});
   if(live)setServer({conflict:a.ok?a.data.total:null,rejected:b.ok?b.data.total:null});
  })();
  return()=>{live=false;};
 },[entries.length]);
 useEffect(()=>{if(confirm)cancelRef.current?.focus();},[confirm]);
 const fail=(code:string)=>{const k=errorKey(code);setError(k==="err.generic"?t("err.generic",{code}):t(k));};
 const doConfirm=async()=>{
  const pending=confirm;if(!pending||!device)return;
  setBusy(true);setError(null);setNote(null);
  try{
   if(pending.kind==="retry"){
    const r=await device.engine.drain();
    if(r.status==="SUSPENDED"&&r.reason)fail(r.reason);else setNote(t("qv.retried"));
   }else{
    const r=await device.discard(pending.seq);
    if(r.ok)setNote(t("qv.discarded"));else fail(r.code);
   }
   await onChanged();
  }catch(e){fail((e as Error).message);}
  finally{setBusy(false);setConfirm(null);}
 };
 const sorted=[...entries].sort((x,y)=>x.seq-y.seq);
 return <section aria-labelledby="qv-h">
  <h3 id="qv-h">{t("qv.title")}</h3>
  <ul className={styles.hub}>
   <li className={styles.card}><h4>{t("qv.pending")}</h4><strong className={styles.mono}>{c.pending}</strong></li>
   <li className={styles.card}><h4>{t("qv.failed")}</h4><strong className={styles.mono}>{c.failed}</strong>{server.rejected!==null&&<span className={styles.hint} style={{display:"block"}}>{t("qv.server")}: {server.rejected}</span>}</li>
   <li className={styles.card}><h4>{t("qv.conflict")}</h4><strong className={styles.mono}>{c.conflict}</strong>{server.conflict!==null&&<span className={styles.hint} style={{display:"block"}}>{t("qv.server")}: {server.conflict}</span>}</li>
  </ul>
  {c.failed>0&&<p className={styles.hint}>{t("qv.failedNote")}</p>}
  <div className={styles.actions}>
   <ActionButton label={t("qv.retry")} icon={RotateCcw} tone="secondary" busy={busy} reason={!device?t("dv.noDevice"):c.pending===0?t("qv.noRetry"):null} onClick={()=>setConfirm({kind:"retry"})}/>
  </div>
  {sorted.length===0?<Empty message="dv.empty" hint={false}/>:
   <ul className={`${styles.cards} ${styles.cardsKeep}`}>{sorted.map(e=><li key={e.seq} className={styles.card}>
    <strong className={styles.mono}>#{e.seq} {e.operationType}</strong> <Badge tone={tone(e.state)}>{enumLabel(lang,"local",e.state)}</Badge>
    <dl><dt>{t("qv.attempts")}</dt><dd>{e.attempts}</dd><dt>{t("q.expires")}</dt><dd>{fmtTime(lang,e.expiresAt)}</dd>
     {e.code&&<><dt>{t("q.outcome")}</dt><dd>{safetyLabel(lang,e.code)}</dd></>}</dl>
    {e.state==="SUBMITTED"&&<p className={styles.hint}>{t("qv.inflight")}</p>}
    {e.state==="CONFLICTED"&&<p className={styles.hint}>{t("qv.conflictHint")} <Link className={styles.link} href={screenPath("M38-S03")}><GitCompare className="icon-sm" aria-hidden="true"/>{t("nav.conflicts")}</Link></p>}
    <div className={styles.actions}>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={busy||!device||!canRetry(e)} title={canRetry(e)?undefined:t("qv.noRetry")} onClick={()=>setConfirm({kind:"retry"})}><RotateCcw className="icon-md" aria-hidden="true"/>{t("qv.retry")}</button>
     <button type="button" className={`${styles.btn} ${styles.btnDanger}`} disabled={busy||!device||!canDiscard(e)} title={canDiscard(e)?undefined:t("qv.noDiscard")} onClick={()=>setConfirm({kind:"discard",seq:e.seq})}><Trash2 className="icon-md" aria-hidden="true"/>{t("qv.discard")}</button>
    </div>
   </li>)}</ul>}
  {confirm&&<div className={`${styles.banner} ${confirm.kind==="discard"?styles.bannerDanger:styles.bannerWarn}`} role="alertdialog" aria-modal="false" aria-labelledby="qv-c-h" aria-describedby="qv-c-d">
   <strong id="qv-c-h">{confirm.kind==="discard"?t("qv.confirmDiscardTitle"):t("qv.confirmRetryTitle")}</strong>
   <p id="qv-c-d">{confirm.kind==="discard"?t("qv.confirmDiscard",{seq:confirm.seq}):t("qv.confirmRetry")}</p>
   <div className={styles.actions}>
    <button type="button" ref={cancelRef} className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>setConfirm(null)}><X className="icon-md" aria-hidden="true"/>{t("common.cancel")}</button>
    <button type="button" className={`${styles.btn} ${confirm.kind==="discard"?styles.btnDanger:""}`} disabled={busy} onClick={()=>void doConfirm()}><Check className="icon-md" aria-hidden="true"/>{t("qv.confirm")}</button>
   </div>
  </div>}
  <div aria-live="polite">{note&&<p className={`${styles.banner} ${styles.bannerOk}`} role="status">{note}</p>}{error&&<p className={`${styles.banner} ${styles.bannerDanger}`} role="alert">{error}</p>}</div>
 </section>;
}
