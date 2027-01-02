"use client";
/** Changes made offline that clash with the hospital's record. A person chooses; nothing is overwritten silently. */
import {useFacilityCodes} from "../../lib/settings/use-facility-codes";
import {useState} from "react";
import {Check,Eye,RefreshCw} from "lucide-react";
import {ActionButton,ActionError,Badge,Empty,Field,FailureView,Loading,Notice,OfFrame,Pager,fmtTime,styles,toneFor,useLoad,useOf,humanize} from "./ui";
import {call} from "../../lib/offline/client";
import type {Failure,Page} from "../../lib/offline/client";
import {enumLabel} from "../../lib/offline/i18n";
import {StructuredInspector} from "../dashboards/kit";

type Row={id:string;kind:string;status:string;localBaseVersion:number;authoritativeVersion:number;authoritativeEpoch:number;differingFields:string[];resolution:string|null;reasonCode:string|null;
 resolvedBy:string|null;resolvedAt:string|null;resultingVersion:number|null;version:number;createdAt:string;operationType:string;recordType:string;recordKey:string;authorId:string;
 currentHeadVersion:number;currentEpoch:number;localPayload?:Record<string,unknown>};
const REASONS=["CLINICAL_REVIEW","DUPLICATE_ENTRY","SUPERSEDED_BY_NEWER","DATA_ERROR","OTHER"];

/**
 * Offline entries that clash with a newer record: compare both, then decide with a reason. The decision carries the version that was seen, so a
 * record changed meanwhile is not overwritten.
 */
function Body(){
 const {t,lang,who}=useOf();
 const reasons=useFacilityCodes("/api/offline/proxy/facility-settings","conflict_reasons",REASONS,lang,x=>enumLabel(lang,"reason",x));
 /** The hospital's own words for a reason; the built-in ones only for a code that is no longer on its list. */
 const reasonWord=(code:string|null)=>reasons.find(x=>x.code===code)?.label??enumLabel(lang,"reason",code);
 const [status,setStatus]=useState("OPEN");
 const [page,setPage]=useState(0);
 const [open,setOpen]=useState("");
 const [resolution,setResolution]=useState("KEEP_AUTHORITATIVE");
 const [reasonCode,setReasonCode]=useState("");
 const [note,setNote]=useState("");
 const [fail,setFail]=useState<Failure|null>(null);
 const [msg,setMsg]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const list=useLoad<Page<Row>>(s=>call("GET","conflicts",{query:{status,page,size:10},signal:s}),[status,page]);
 const d=useLoad<Row|null>(s=>open?call<Row>("GET",`conflicts/${open}`,{signal:s}):Promise.resolve({ok:true as const,status:200,data:null}),[open]);
 const c=d.data;
 const why=!c?t("disabled.select"):c.status!=="OPEN"?t("disabled.status",{status:enumLabel(lang,"conflict",c.status)}):!reasonCode?t("disabled.input"):
  reasonCode==="OTHER"&&note.trim().length<5?t("disabled.input"):null;
 const resolve=async()=>{
  if(!c)return;setBusy(true);setFail(null);setMsg(null);
  const r=await call("POST",`conflicts/${c.id}/resolution`,{body:{expectedVersion:c.version,resolution,reasonCode,note:note.trim()||null,expectedHeadVersion:c.currentHeadVersion}});
  setBusy(false);
  if(r.ok){setMsg(t("cf.resolved"));setReasonCode("");setNote("");list.reload();d.reload();}else setFail(r);
 };
 return <>
  <section className={styles.panel} aria-labelledby="cl-h">
   <h2 id="cl-h">{t("cf.list")}</h2>
   <div className={styles.filters}>
    <Field id="cf-status" label={t("common.status")}>
     <select id="cf-status" className={styles.input} value={status} onChange={e=>{setStatus(e.target.value);setPage(0);}}>
      <option value="">{t("common.any")}</option><option value="OPEN">{enumLabel(lang,"conflict","OPEN")}</option><option value="RESOLVED">{enumLabel(lang,"conflict","RESOLVED")}</option>
     </select>
    </Field>
    <button type="button" className="button-secondary" onClick={list.reload}><RefreshCw className="icon-md" aria-hidden="true"/>{t("common.refresh")}</button>
   </div>
   {list.phase==="loading"&&!list.data?<Loading/>:list.phase==="failed"||!list.data?<FailureView failure={list.failure!} onRetry={list.reload}/>:
    list.data.items.length===0?<Empty message="cf.none" hint={false}/>:<>
    <ul className={styles.list}>{list.data.items.map(x=><li key={x.id} className={styles.card}>
     <strong>{humanize(x.recordType)}</strong> <Badge tone={toneFor(x.status)}>{enumLabel(lang,"conflict",x.status)}</Badge>
     <p className={styles.hint}>{enumLabel(lang,"kind",x.kind)} · {fmtTime(lang,x.createdAt)}</p>
     <button type="button" className="button-secondary" data-record-id={x.id} aria-pressed={open===x.id} onClick={()=>{setOpen(x.id);setMsg(null);setFail(null);}}><Eye className="icon-md" aria-hidden="true"/>{t("common.details")}</button>
    </li>)}</ul>
    <Pager page={page} size={10} total={list.data.total} onPage={setPage}/>
   </>}
  </section>
  <section className={styles.panel} data-record-panel="" aria-labelledby="cd-h" aria-live="polite">
   <h2 id="cd-h">{t("nav.conflicts")}</h2>
   {!open?<p className={styles.hint}>{t("cf.pick")}</p>:d.phase==="loading"&&!c?<Loading/>:d.phase==="failed"?<FailureView failure={d.failure!} onRetry={d.reload}/>:!c?<Empty/>:<>
    <p><Badge tone="warn">{enumLabel(lang,"kind",c.kind)}</Badge></p>
    <div className={styles.cols}>
     <div className={styles.card}>
      <h3>{t("cf.local")}</h3>
      <dl className={styles.kv}><dt>{t("common.operation")}</dt><dd>{humanize(c.operationType)}</dd>
       <dt>{t("cf.baseSeen")}</dt><dd>v{c.localBaseVersion}</dd><dt>{t("cf.author")}</dt><dd>{who(c.authorId)}</dd></dl>
      <StructuredInspector data={c.localPayload??{}} lang={lang} title={t("cf.local")}/>
     </div>
     <div className={styles.card}>
      <h3>{t("cf.authoritative")}</h3>
      <dl className={styles.kv}><dt>{t("cf.headNow")}</dt><dd>v{c.currentHeadVersion}</dd><dt>{t("cf.epoch")}</dt><dd>{c.currentEpoch}{c.currentEpoch!==c.authoritativeEpoch&&<> <Badge tone="warn">{`e${c.authoritativeEpoch}`}</Badge></>}</dd>
       <dt>{t("cf.differing")}</dt><dd>{c.differingFields.length?c.differingFields.join(", "):"—"}</dd></dl>
     </div>
    </div>
    {c.status==="RESOLVED"?<Notice>{enumLabel(lang,"res",c.resolution)} · {reasonWord(c.reasonCode)} · {t("cf.decidedBy")} {who(c.resolvedBy)} · {t("cf.finalVersion")}: {c.resultingVersion===null?"—":`v${c.resultingVersion}`}</Notice>:
    <div className={styles.formGrid}>
     <Field id="cf-res" label={t("cf.resolution")}>
      <select id="cf-res" className={styles.input} value={resolution} onChange={e=>setResolution(e.target.value)}>
       <option value="KEEP_AUTHORITATIVE">{enumLabel(lang,"res","KEEP_AUTHORITATIVE")}</option><option value="ACCEPT_LOCAL">{enumLabel(lang,"res","ACCEPT_LOCAL")}</option>
      </select>
     </Field>
     <Field id="cf-reason" label={t("cf.reasonCode")}>
      <select id="cf-reason" className={styles.input} value={reasonCode} onChange={e=>setReasonCode(e.target.value)}>
       <option value="">{t("common.none")}</option>{reasons.map(x=><option key={x.code} value={x.code}>{x.label}</option>)}
      </select>
     </Field>
     <Field id="cf-note" label={t("cf.note")} wide><input id="cf-note" className={styles.input} maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></Field>
    </div>}
    {c.status==="OPEN"&&resolution==="ACCEPT_LOCAL"&&<p className={styles.hint}>{t("cf.acceptWarn",{v:c.currentHeadVersion})}</p>}
    {c.status==="OPEN"&&<div className={styles.actions}><ActionButton label={t("cf.resolve")} icon={Check} busy={busy} reason={why} onClick={resolve}/></div>}
    <ActionError failure={fail} onReload={()=>{list.reload();d.reload();}}/>
    {msg&&<Notice>{msg}</Notice>}
   </>}
  </section>
 </>;
}
export default function Conflicts(){return <OfFrame active="conflicts" intro="cf.intro"><Body/></OfFrame>;}
