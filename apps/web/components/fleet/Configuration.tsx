"use client";
/** Settings of an installation by version (hospital sites, module M39): propose, approve, refuse, go back to an earlier one. Calls the fleet service
 * through lib/fleet/client. Never put a password or key in a setting: the service refuses it. */
import {useState} from "react";
import {Check,History,Send,X} from "lucide-react";
import {ActionButton,ActionError,Badge,Empty,Field,FailureView,FlFrame,Loading,Notice,styles,toneFor,useFl,useLoad} from "./ui";
import {call} from "../../lib/fleet/client";
import type {Failure,Page} from "../../lib/fleet/client";
import {enumLabel} from "../../lib/fleet/i18n";
import {StructuredInspector} from "../dashboards/kit";

type Cell={id:string;cellKey:string;tenantName:string;state:string};
type Cfg={id:string;versionNo:number;config:Record<string,unknown>;configHash:string;basedOnVersion:number|null;reason:string;status:string;createdBy:string;version:number};
type Pending={kind:"approve"|"reject"|"rollback";cfg:Cfg}|null;

/** Mirrors the server's first checks only; the service remains the authority (secret-looking keys, depth, key shape). */
export function parseSettings(text:string):Record<string,unknown>|null{
 try{
  const v=JSON.parse(text);
  return v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length>0?v as Record<string,unknown>:null;
 }catch{return null;}
}

function Body(){
 const {t,lang}=useFl();
 const [cell,setCell]=useState("");
 const [text,setText]=useState('{\n  "log_level": "info"\n}');const [reason,setReason]=useState("");const [rejectReason,setRejectReason]=useState("");
 const [pending,setPending]=useState<Pending>(null);
 const [fail,setFail]=useState<Failure|null>(null);const [msg,setMsg]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const cells=useLoad<Page<Cell>>(s=>call("GET","cells",{query:{size:100},signal:s}),[]);
 const cfgs=useLoad<Cfg[]>(s=>cell?call<Cfg[]>("GET",`cells/${cell}/configs`,{signal:s}):Promise.resolve({ok:true as const,status:200,data:[]}),[cell]);
 const act=async(p:ReturnType<typeof call>,done:string)=>{
  setBusy(true);setFail(null);setMsg(null);
  const r=await p;setBusy(false);setPending(null);
  if(r.ok){setMsg(done);cfgs.reload();}else setFail(r);
 };
 const parsed=parseSettings(text);
 const proposeWhy=!cell?t("disabled.select"):!parsed?t("cf.badJson"):reason.trim().length<5?t("disabled.input"):null;
 const propose=()=>act(call("POST",`cells/${cell}/configs`,{body:{config:parsed,reason:reason.trim()}}),t("cf.proposed"));
 /** Sends the confirmed decision. Going back to an earlier version needs a reason, as a refusal does. */
 const confirm=()=>{
  if(!pending)return;const c=pending.cfg;
  if(pending.kind==="approve")return act(call("POST",`configs/${c.id}/decision`,{body:{expectedVersion:c.version,approve:true}}),t("cf.approved"));
  if(pending.kind==="reject")return act(call("POST",`configs/${c.id}/decision`,{body:{expectedVersion:c.version,approve:false,reason:rejectReason.trim()}}),t("cf.rejected"));
  return act(call("POST",`cells/${cell}/configs/rollback`,{body:{toVersionNo:c.versionNo,reason:reason.trim()}}),t("cf.rolledBack"));
 };
 const rollbackWhy=reason.trim().length<5?t("disabled.input"):null;
 const rejectWhy=rejectReason.trim().length<5?t("disabled.input"):null;
 return <>
  <section className={styles.panel} aria-labelledby="cf-h">
   <h2 id="cf-h">{t("cf.cell")}</h2>
   {cells.phase==="loading"&&!cells.data?<Loading/>:cells.phase==="failed"||!cells.data?<FailureView failure={cells.failure!} onRetry={cells.reload}/>:
    <Field id="cf-cell" label={t("cf.cell")}><select id="cf-cell" className={styles.input} value={cell} onChange={e=>{setCell(e.target.value);setPending(null);setMsg(null);setFail(null);}}>
     <option value="">{t("cf.pickCell")}</option>{cells.data.items.map(c=><option key={c.id} value={c.id}>{c.tenantName} · {c.cellKey} · {enumLabel(lang,"cell",c.state)}</option>)}</select></Field>}
  </section>
  {pending&&<section className={`${styles.banner} ${styles.bannerWarn}`} role="alertdialog" aria-labelledby="cf-cf">
   <strong id="cf-cf">{pending.kind==="approve"?t("cf.confirmApprove"):pending.kind==="reject"?t("cf.confirmReject"):t("cf.confirmRollback")}</strong>
   <p className={styles.mono}>#{pending.cfg.versionNo} · {pending.cfg.configHash.slice(0,12)}</p>
   {pending.kind==="reject"&&<Field required id="cf-rr" label={t("cf.rejectReason")}><input id="cf-rr" className={styles.input} maxLength={300} value={rejectReason} onChange={e=>setRejectReason(e.target.value)}/></Field>}
   <div className={styles.actions}>
    <ActionButton label={t("cf.confirmYes")} icon={Check} tone={pending.kind==="reject"?"danger":"primary"} busy={busy} reason={pending.kind==="reject"?rejectWhy:pending.kind==="rollback"?rollbackWhy:null} onClick={confirm}/>
    <ActionButton label={t("common.cancel")} icon={X} tone="secondary" onClick={()=>setPending(null)}/>
   </div>
  </section>}
  <ActionError failure={fail} onReload={cfgs.reload}/>
  {msg&&<Notice>{msg}</Notice>}
  <section className={styles.panel} aria-labelledby="cv-h" aria-live="polite">
   <h2 id="cv-h">{t("cf.versions")}</h2>
   {!cell?<p className={styles.hint}>{t("disabled.select")}</p>:cfgs.phase==="loading"&&!cfgs.data?<Loading/>:cfgs.phase==="failed"||!cfgs.data?<FailureView failure={cfgs.failure!} onRetry={cfgs.reload}/>:
    cfgs.data.length===0?<Empty message="cf.none" hint={false}/>:<>
    <ul className={styles.list}>{cfgs.data.map(c=><li key={c.id} className={styles.card}>
     <strong>{t("cf.versionNo")} {c.versionNo}</strong> <Badge tone={toneFor(c.status)}>{enumLabel(lang,"cfg",c.status)}</Badge>
     <dl className={styles.kv}>
      <dt>{t("cf.hash")}</dt><dd className={styles.mono}>{c.configHash.slice(0,16)}</dd>
      {c.basedOnVersion!==null&&<><dt>{t("cf.basedOn")}</dt><dd>{c.basedOnVersion}</dd></>}
      <dt>{t("common.reason")}</dt><dd>{c.reason}</dd>
     </dl>
     <StructuredInspector data={c.config} lang={lang} title={t("cf.content")}/>
     <div className={styles.actions}>
      {c.status==="DRAFT"&&<ActionButton label={t("cf.approve")} icon={Check} busy={busy} onClick={()=>setPending({kind:"approve",cfg:c})}/>}
      {c.status==="DRAFT"&&<ActionButton label={t("cf.reject")} icon={X} tone="danger" busy={busy} onClick={()=>setPending({kind:"reject",cfg:c})}/>}
      {(c.status==="APPROVED"||c.status==="SUPERSEDED")&&<ActionButton label={t("cf.rollback")} icon={History} tone="secondary" busy={busy} onClick={()=>setPending({kind:"rollback",cfg:c})}/>}
     </div>
    </li>)}</ul>
    <p className={styles.hint}>{t("cf.needSecond")}</p>
   </>}
  </section>
  <section className={styles.panel} aria-labelledby="cn-h">
   <h2 id="cn-h">{t("cf.propose")}</h2>
   <div className={styles.formGrid}>
    <Field required id="cf-json" label={t("cf.content")} hint={t("cf.contentHint")} wide><textarea id="cf-json" className={`${styles.input} ${styles.mono}`} rows={8} value={text} onChange={e=>setText(e.target.value)}/></Field>
    <Field required id="cf-reason" label={t("cf.reason")} wide><input id="cf-reason" className={styles.input} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></Field>
   </div>
   <div className={styles.actions}><ActionButton label={t("cf.propose")} icon={Send} busy={busy} reason={proposeWhy} onClick={propose}/></div>
  </section>
 </>;
}
export default function Configuration(){return <FlFrame active="configuration" intro="cf.intro"><Body/></FlFrame>;}
