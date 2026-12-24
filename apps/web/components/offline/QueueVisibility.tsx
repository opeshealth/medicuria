"use client";
/** The offline queue of this device: what waits, what failed, what clashes. Nothing is thrown away without a confirmation. */
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import Link from "next/link";
import {GitCompare,RotateCcw,Trash2} from "lucide-react";
import {useEffect,useState} from "react";
import {ConfirmDialog} from "../dashboards/kit";
import {ActionButton,Badge,Empty,fmtTime,styles,toneFor,useOf,humanize} from "./ui";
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
 const fail=(code:string)=>{const k=errorKey(code);setError(k==="err.generic"?t("err.generic",{code}):t(k));};
 const doConfirm=async()=>{
  const pending=confirm;if(!pending||!device)return;
  setBusy(true);setError(null);setNote(null);
  try{
   if(pending.kind==="retry"){
    const r=await device.engine.drain();
    // Say what actually happened: nothing sent when offline or waiting, otherwise the service's own counts (never a bare "finished").
    if(r.status==="SUSPENDED"&&r.reason)fail(r.reason);
    else if(r.status==="OFFLINE"||r.status==="RETRY_LATER")setError(t("qv.notSent"));
    else if(r.status==="LEADER_ELSEWHERE")setNote(t("qv.otherTab"));
    else setNote(t("qv.retriedCounts",{applied:r.applied+r.duplicate,pending:r.pendingDomain,conflicted:r.conflicted,denied:r.denied,expired:r.expired}));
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
   <li className={styles.card}><h4>{t("qv.failed")}</h4><strong className={styles.mono}>{c.failed}</strong>{server.rejected!==null&&<span className={styles.note}>{t("qv.server")}: {server.rejected}</span>}</li>
   <li className={styles.card}><h4>{t("qv.conflict")}</h4><strong className={styles.mono}>{c.conflict}</strong>{server.conflict!==null&&<span className={styles.note}>{t("qv.server")}: {server.conflict}</span>}</li>
  </ul>
  {c.failed>0&&<p className={styles.hint}>{t("qv.failedNote")}</p>}
  <div className={styles.actions}>
   <ActionButton label={t("qv.retry")} icon={RotateCcw} tone="secondary" busy={busy} reason={!device?t("dv.noDevice"):c.pending===0?t("qv.noRetry"):null} onClick={()=>setConfirm({kind:"retry"})}/>
  </div>
  {sorted.length===0?<Empty message="dv.empty" hint={false}/>:
   <ul className={`${styles.cards} ${styles.cardsKeep}`}>{sorted.map(e=><li key={e.seq} className={styles.card}>
    <strong className={styles.mono}>{humanize(e.operationType)}</strong> <Badge tone={tone(e.state)}>{enumLabel(lang,"local",e.state)}</Badge>
    <dl><dt>{t("qv.attempts")}</dt><dd>{e.attempts}</dd><dt>{t("q.expires")}</dt><dd>{fmtTime(lang,e.expiresAt)}</dd>
     {e.code&&<><dt>{t("q.outcome")}</dt><dd>{safetyLabel(lang,e.code)}</dd></>}</dl>
    {e.state==="SUBMITTED"&&<p className={styles.hint}>{t("qv.inflight")}</p>}
    {e.state==="CONFLICTED"&&<p className={styles.hint}>{t("qv.conflictHint")} <Link className={styles.link} href={screenPath("M38-S03")}><GitCompare className="icon-sm" aria-hidden="true"/>{t("nav.conflicts")}</Link></p>}
    <div className={styles.actions}>
     <button type="button" className="button-secondary" disabled={busy||!device||!canRetry(e)} title={canRetry(e)?undefined:t("qv.noRetry")} onClick={()=>setConfirm({kind:"retry"})}><RotateCcw className="icon-md" aria-hidden="true"/>{t("qv.retry")}</button>
     <button type="button" className="button-danger" disabled={busy||!device||!canDiscard(e)} title={canDiscard(e)?undefined:t("qv.noDiscard")} onClick={()=>setConfirm({kind:"discard",seq:e.seq})}><Trash2 className="icon-md" aria-hidden="true"/>{t("qv.discard")}</button>
    </div>
   </li>)}</ul>}
  <ConfirmDialog open={confirm!==null} lang={lang} busy={busy} tone={confirm?.kind==="discard"?"danger":undefined}
   title={confirm?.kind==="discard"?t("qv.confirmDiscardTitle"):t("qv.confirmRetryTitle")}
   message={confirm?.kind==="discard"?t("qv.confirmDiscard",{seq:confirm.seq}):t("qv.confirmRetry")}
   confirmLabel={t("qv.confirm")} cancelLabel={t("common.cancel")} onConfirm={()=>void doConfirm()} onCancel={()=>setConfirm(null)}/>
  <div aria-live="polite">{note&&<p className={`${styles.banner} ${styles.bannerOk}`} role="status">{note}</p>}{error&&<p className={`${styles.banner} ${styles.bannerDanger}`} role="alert">{error}</p>}</div>
 </section>;
}
