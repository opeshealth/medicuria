"use client";
import {ArchiveRestore,Check,DatabaseBackup,Layers,Play,ShieldCheck} from "lucide-react";
import {useState} from "react";
import {ActionButton,ActionError,Badge,Empty,FailureView,Field,Loading,Notice,fmtTime,styles,toneFor,useLoad,useRl} from "./ui";
import {call} from "../../lib/reliability/client";
import type {Failure,Page} from "../../lib/reliability/client";
import {partWord} from "./state-words";
import {enumLabel} from "../../lib/reliability/i18n";

type Schedule={intervalHours:number;retentionDays:number;lastFullAt:string|null;nextDueAt:string;due:boolean;targets:string[];keyRef?:string|null};
type Rr={id:string;backupId:string;target:string;status:string;requestedBy:string;approvedBy:string|null;outcome:string|null;version:number;createdAt:string};
const REF=/^[a-z0-9][a-z0-9._-]{1,80}$/;

/** M40-S03 actions: take an encrypted backup of a configured database, verify it from its file, and run a two-person restore. The server enforces every permission and independence rule. */
export function BackupRuns({selected,onChanged}:{selected:{id:string;status:string}|null;onChanged:()=>void}){
 const {t,lang}=useRl();
 const [target,setTarget]=useState("");const [keyTyped,setKeyRef]=useState<string|null>(null);const [readiness,setReadiness]=useState("");const [reason,setReason]=useState("");
 const [fail,setFail]=useState<Failure|null>(null);const [msg,setMsg]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const sched=useLoad<Schedule>(s=>call("GET","backup-schedule",{signal:s}),[]);
 // The key the automatic backups use is filled in; another one can be typed over it.
 const keyRef=keyTyped??sched.data?.keyRef??"";
 const rrs=useLoad<Page<Rr>>(s=>call("GET","restore-requests",{query:{size:10},signal:s}),[]);
 const run=async(method:"POST",path:string,body:unknown,ok:(data:Record<string,unknown>)=>string)=>{
  setBusy(true);setFail(null);setMsg(null);
  const r=await call<Record<string,unknown>>(method,path,{body});
  setBusy(false);
  if(r.ok){setMsg(ok(r.data));sched.reload();rrs.reload();onChanged();}else setFail(r);
 };
 // One encrypted backup per configured database, one after another; each is its own audited command on the server.
 const backupAll=async(targets:string[])=>{
  setBusy(true);setFail(null);setMsg(null);let done=0;let last:Failure|null=null;
  for(const tg of targets){const r=await call("POST","backup-runs",{body:{target:tg,keyRef}});if(r.ok)done++;else last=r;}
  setBusy(false);setMsg(t("bd.backupAll",{n:done,t:targets.length}));if(last)setFail(last);
  sched.reload();onChanged();
 };
 const createWhy=!target||!REF.test(keyRef)?t("disabled.input"):null;
 const verifyWhy=!selected?t("disabled.select"):selected.status!=="RECORDED"?t("disabled.status",{status:enumLabel(lang,"bk",selected.status)}):readiness.trim().length<3?t("disabled.input"):null;
 const requestWhy=!selected?t("disabled.select"):selected.status!=="VERIFIED"?t("disabled.status",{status:enumLabel(lang,"bk",selected.status)}):reason.trim().length<5?t("disabled.input"):null;
 return <section className={styles.panel} aria-labelledby="br-h" aria-live="polite">
  <h2 id="br-h"><Play aria-hidden="true" size={20}/> {t("bk.runs")}</h2>
  {sched.phase==="loading"&&!sched.data?<Loading/>:sched.phase==="failed"||!sched.data?<FailureView failure={sched.failure!} onRetry={sched.reload}/>:<>
   <p>{t("bk.schedule",{h:sched.data.intervalHours,d:sched.data.retentionDays,next:fmtTime(lang,sched.data.nextDueAt)})}</p>
   {sched.data.due&&<Notice>{t("bk.due")}</Notice>}
   <div className={styles.formGrid}>
    <Field id="br-t" label={t("bk.targetDb")}><select id="br-t" className={styles.input} value={target} onChange={e=>setTarget(e.target.value)}><option value="">{t("common.none")}</option>{sched.data.targets.map(x=><option key={x} value={x}>{partWord(lang,x)}</option>)}</select></Field>
    <Field id="br-k" label={t("bk.keyRef")}><input id="br-k" className={`${styles.input} ${styles.mono}`} maxLength={81} value={keyRef} onChange={e=>setKeyRef(e.target.value.trim())}/></Field>
   </div>
   <div className={styles.actions}><ActionButton label={t("bk.createAction")} icon={DatabaseBackup} busy={busy} reason={createWhy} onClick={()=>void run("POST","backup-runs",{target,keyRef},()=>t("bk.created"))}/>
    <ActionButton label={t("bd.backupNow")} icon={Layers} tone="secondary" busy={busy} reason={!REF.test(keyRef)?t("disabled.input"):null} onClick={()=>void backupAll(sched.data!.targets)}/></div>
   <p className={styles.hint}>{t("bd.keyHint")}</p>
  </>}
  <div className={styles.formGrid}>
   <Field id="br-r" label={t("bk.readiness")}><input id="br-r" className={styles.input} maxLength={160} value={readiness} onChange={e=>setReadiness(e.target.value)}/></Field>
  </div>
  <div className={styles.actions}><ActionButton label={t("bk.artifactAction")} icon={ShieldCheck} tone="secondary" busy={busy} reason={verifyWhy} onClick={()=>selected&&void run("POST",`backups/${selected.id}/artifact-verification`,{restoreReadinessEvidence:readiness.trim()},()=>t("bk.verified"))}/></div>
  <div className={styles.formGrid}>
   <Field id="br-why" label={t("bk.restoreReason")} wide><input id="br-why" className={styles.input} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></Field>
  </div>
  <div className={styles.actions}><ActionButton label={t("bk.requestAction")} icon={ArchiveRestore} tone="danger" busy={busy} reason={requestWhy} onClick={()=>selected&&void run("POST",`backups/${selected.id}/restore-requests`,{reason:reason.trim()},()=>t("bk.requested"))}/></div>
  <h3><ArchiveRestore aria-hidden="true" size={18}/> {t("bk.restores")}</h3>
  {rrs.phase==="loading"&&!rrs.data?<Loading/>:rrs.phase==="failed"||!rrs.data?<FailureView failure={rrs.failure!} onRetry={rrs.reload}/>:rrs.data.items.length===0?<Empty message="bk.noRestores" hint={false}/>:
   <ul className={styles.list}>{rrs.data.items.map(r=><li key={r.id}>
    <Badge tone={toneFor(r.status)}>{enumLabel(lang,"rr",r.status)}</Badge> <span>{partWord(lang,r.target)}</span> {fmtTime(lang,r.createdAt)}
    {r.outcome&&<> · {t("bk.outcome")}: <span className={styles.mono}>{r.outcome}</span></>}
    {r.status==="REQUESTED"&&<ActionButton label={t("bk.approveAction")} icon={Check} tone="secondary" busy={busy} onClick={()=>void run("POST",`restore-requests/${r.id}/approval`,{expectedVersion:r.version},()=>t("enum.rr.APPROVED"))}/>}
    {r.status==="APPROVED"&&<ActionButton label={t("bk.runAction")} icon={Play} tone="danger" busy={busy} onClick={()=>void run("POST",`restore-requests/${r.id}/execution`,{expectedVersion:r.version},d=>t("bk.restoreDone",{outcome:String(d.outcome??"")}))}/>}
   </li>)}</ul>}
  <ActionError failure={fail} onReload={()=>{sched.reload();rrs.reload();}}/>
  {msg&&<Notice>{msg}</Notice>}
 </section>;
}
