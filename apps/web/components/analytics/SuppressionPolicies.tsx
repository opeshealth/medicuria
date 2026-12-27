"use client";
/** Smallest group a statistic may show, so that no patient can be recognised in a small count. Shown inside the Exports page; calls the analytics
 * service through lib/analytics/client. One person proposes a threshold, another decides it. */
import {Check,Send,X} from "lucide-react";
import {useState} from "react";
import {ActionButton,ActionError,Badge,Empty,Field,FailureView,Loading,Notice,Pager,styles,toneFor,useAn,useLoad} from "./ui";
import {call} from "../../lib/analytics/client";
import type {Failure,Page} from "../../lib/analytics/client";
import {enumLabel} from "../../lib/analytics/i18n";

type Pol={id:string;domain:string;versionNo:number;minCellFloor:number;minFacilities:number;governanceRef:string;status:string;createdBy:string;approvedBy:string|null;version:number};
type Pending={kind:"approve"|"reject";policy:Pol}|null;
const DOMAINS=["OPERATIONS","CLINICAL","FINANCIAL"];
const intIn=(v:string,min:number,max:number)=>/^[0-9]{1,4}$/.test(v)&&Number(v)>=min&&Number(v)<=max;

/** Maker-checker administration of small-group suppression thresholds. No value is pre-filled or suggested: the facility's governance body supplies it. */
export default function SuppressionPolicies({onSaved}:{onSaved?:()=>void}={}){
 const {t,lang}=useAn();
 const [page,setPage]=useState(0);
 const [domain,setDomain]=useState("");const [cellFloor,setCellFloor]=useState("");const [facilities,setFacilities]=useState("");const [gov,setGov]=useState("");
 const [reason,setReason]=useState("");
 const [pending,setPending]=useState<Pending>(null);
 const [fail,setFail]=useState<Failure|null>(null);const [msg,setMsg]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const list=useLoad<Page<Pol>>(s=>call("GET","suppression-policies",{query:{page,size:10},signal:s}),[page]);
 const act=async(p:ReturnType<typeof call>,done:string)=>{
  setBusy(true);setFail(null);setMsg(null);
  const r=await p;setBusy(false);setPending(null);
  if(r.ok){setMsg(done);list.reload();onSaved?.();}else setFail(r);
 };
 const createWhy=!domain?t("disabled.input"):!intIn(cellFloor,1,1000)||!intIn(facilities,2,1000)?t("sp.bounds"):gov.trim().length<3?t("disabled.input"):null;
 const create=()=>act(call("POST","suppression-policies",{body:{domain,minCellFloor:Number(cellFloor),minFacilities:Number(facilities),governanceRef:gov.trim()}}),t("sp.proposed"));
 const rejectWhy=reason.trim().length<3?t("disabled.input"):null;
 /** Approves or refuses the pending threshold; a refusal carries its reason. The version read is sent, so a proposal changed since is refused. */
 const confirm=()=>{
  if(!pending)return;const p=pending.policy;
  if(pending.kind==="approve")return act(call("POST",`suppression-policies/${p.id}/decision`,{body:{expectedVersion:p.version,approve:true}}),t("sp.approved"));
  return act(call("POST",`suppression-policies/${p.id}/decision`,{body:{expectedVersion:p.version,approve:false,note:reason.trim()}}),t("sp.rejected"));
 };
 return <section className={styles.panel} aria-labelledby="sp-h">
  <h2 id="sp-h">{t("sp.title")}</h2>
  <p className={styles.hint}>{t("sp.intro")}</p>
  {pending&&<div className={`${styles.banner} ${styles.bannerWarn}`} role="alertdialog" aria-labelledby="sp-cf">
   <strong id="sp-cf">{pending.kind==="approve"?t("sp.confirmApprove"):t("sp.confirmReject")}</strong>
   <p>{enumLabel(lang,"domain",pending.policy.domain)} · {t("sp.versionNo")} {pending.policy.versionNo} · {pending.policy.minCellFloor} / {pending.policy.minFacilities}</p>
   {pending.kind==="reject"&&<Field id="sp-rr" label={t("sp.rejectReason")}><input id="sp-rr" className={styles.input} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></Field>}
   <div className={styles.actions}>
    <ActionButton icon={Check} label={t("sp.confirmYes")} tone={pending.kind==="reject"?"danger":"primary"} busy={busy} reason={pending.kind==="reject"?rejectWhy:null} onClick={confirm}/>
    <ActionButton icon={X} label={t("common.cancel")} tone="secondary" onClick={()=>setPending(null)}/>
   </div>
  </div>}
  <ActionError failure={fail} onReload={list.reload}/>
  {msg&&<Notice>{msg}</Notice>}
  {list.phase==="loading"&&!list.data?<Loading/>:list.phase==="failed"||!list.data?<FailureView failure={list.failure!} onRetry={list.reload}/>:
   list.data.items.length===0?<Empty message="sp.none" hint={false}/>:<>
   <div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t("sp.domain")}</th><th>{t("sp.versionNo")}</th><th>{t("sp.minCell")}</th><th>{t("sp.minFac")}</th><th>{t("sp.governance")}</th><th>{t("common.status")}</th><th>{t("common.actions")}</th></tr></thead>
    <tbody>{list.data.items.map(x=><tr key={x.id}>
     <td>{enumLabel(lang,"domain",x.domain)}</td><td>{x.versionNo}</td><td>{x.minCellFloor}</td><td>{x.minFacilities}</td><td>{x.governanceRef}</td>
     <td><Badge tone={toneFor(x.status)}>{enumLabel(lang,"report",x.status)}</Badge></td>
     <td>{x.status==="DRAFT"&&<span className={styles.actions}>
      <ActionButton icon={Check} label={t("sp.approve")} busy={busy} onClick={()=>setPending({kind:"approve",policy:x})}/>
      <ActionButton icon={X} label={t("sp.reject")} tone="danger" busy={busy} onClick={()=>setPending({kind:"reject",policy:x})}/></span>}</td>
    </tr>)}</tbody>
   </table></div>
   <p className={styles.hint}>{t("sp.needSecond")}</p>
   <Pager page={page} size={10} total={list.data.total} onPage={setPage}/>
  </>}
  <h3>{t("sp.propose")}</h3>
  <div className={styles.formGrid}>
   <Field id="sp-dom" label={t("sp.domain")}><select id="sp-dom" className={styles.input} value={domain} onChange={e=>setDomain(e.target.value)}>
    <option value="">{t("common.none")}</option>{DOMAINS.map(d=><option key={d} value={d}>{enumLabel(lang,"domain",d)}</option>)}</select></Field>
   <Field id="sp-cell" label={t("sp.minCell")} hint={t("sp.bounds")}><input id="sp-cell" inputMode="numeric" className={styles.input} value={cellFloor} onChange={e=>setCellFloor(e.target.value)}/></Field>
   <Field id="sp-fac" label={t("sp.minFac")}><input id="sp-fac" inputMode="numeric" className={styles.input} value={facilities} onChange={e=>setFacilities(e.target.value)}/></Field>
   <Field id="sp-gov" label={t("sp.governance")} hint={t("sp.governanceHint")} wide><input id="sp-gov" className={styles.input} maxLength={200} value={gov} onChange={e=>setGov(e.target.value)}/></Field>
  </div>
  <div className={styles.actions}><ActionButton icon={Send} label={t("sp.propose")} busy={busy} reason={createWhy} onClick={create}/></div>
 </section>;
}
