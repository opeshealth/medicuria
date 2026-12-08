"use client";
import {announceQueueChanged,onQueueChanged} from "../../lib/m19/queue-events";
import {Banknote,Eye,FileCheck,Printer} from "lucide-react";
import {useEffect,useMemo,useState} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {call} from "../../lib/m19/client";
import type {Failure,Result} from "../../lib/m19/client";
import {PrintPreview,type PrintedDoc} from "./PrintPreview";
import {Badge,Confirm,Empty,FailureView,Field,Loading,Money,styles,useBilling,useBillingFlow,useLoad,When} from "./ui";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type Filter = "ALL" | "UNCLEARED";

/** One in-flight action. The client keeps ONE idempotency key per intent (address and inputs): a retry reuses it, a new key only after success or a new choice. */
function useIntent(){
 const [busy,setBusy]=useState(false);
 const [failure,setFailure]=useState<Failure|null>(null);
 const [done,setDone]=useState("");
 async function run<T>(fn:()=>Promise<Result<T>>,ok:(d:T)=>void){
  if(busy)return;setBusy(true);setFailure(null);setDone("");
  const r=await fn();setBusy(false);
  if(!r.ok){setFailure(r);return;}
  ok(r.data);
 }
 const fresh=()=>{setFailure(null);setDone("");};
 return {busy,failure,done,setDone,run,fresh};
}

/**
 * Patient balances: every OPEN billing account with what is not yet on an invoice and what is still due on issued invoices.
 * Billing does not know admissions, wards, beds or advance deposits, so none are shown or invented here. Putting charges on an
 * invoice makes a DRAFT that a different person must issue (S03) before the patient pays at the cashier (S04).
 */
export function PatientFoliosScreen(){
 const {t,lang}=useBilling();
 const flow=useBillingFlow();
 const [filter,setFilter]=useState<Filter>("UNCLEARED");
 const [q,setQ]=useState("");
 const [selectedId,setSelectedId]=useState("");
 const [confirmDraft,setConfirmDraft]=useState(false);
 const [printed,setPrinted]=useState<PrintedDoc|null>(null);
 const draft=useIntent();const print=useIntent();

 const worklist=useLoad<{total?:number;items?:Row[]}>(s=>call("GET","worklists/patient-debt",{signal:s,query:{kind:filter,limit:200}}),[filter,draft.done]);
 const detail=useLoad<Row>(s=>selectedId?call("GET","accounts/"+selectedId,{signal:s}):Promise.resolve({ok:true as const,status:200,data:{}}),[selectedId,draft.done]);
 useAutoRefresh(()=>{worklist.reload();if(selectedId)detail.reload();},!draft.busy&&!print.busy&&!confirmDraft);
 useEffect(()=>{
  return onQueueChanged(()=>worklist.reload());
 },[worklist.reload]); // eslint-disable-line react-hooks/exhaustive-deps

 const items=useMemo(()=>worklist.data?.items??[],[worklist.data]);
 const names=usePatientNames(items.filter(i=>!i.patientName).map(i=>i.patientRef));
 const shown=(r:Row)=>r.patientName?String(r.patientName):names(r.patientRef);
 // A link from elsewhere may name the account to open (?accountId=...).
 useEffect(()=>{
  const aid=new URLSearchParams(window.location.search).get("accountId")?.trim()??"";
  if(aid)setSelectedId(aid);
 },[]);
 const filtered=useMemo(()=>{
  const term=q.trim().toLowerCase();
  return term?items.filter(i=>shown(i).toLowerCase().includes(term)):items;
 },[items,q]); // eslint-disable-line react-hooks/exhaustive-deps
 const selected=items.find(i=>String(i.accountId)===selectedId);
 const d=detail.data??{};

 return <div className={styles.stack}>
  <section className={styles.panel} aria-labelledby="folios-t">
   <div className={styles.toolbar}>
    <div><h2 id="folios-t">{t("folios.heading")}</h2><p className={styles.hint}>{t("folios.note")}</p></div>
   </div>
   <div className={styles.toolbar}>
    <div className={styles.queueTabs} role="group" aria-label={t("folios.heading")}>
     {(["UNCLEARED","ALL"] as const).map(f=><button key={f} type="button" className={styles.queueTab} aria-pressed={filter===f} onClick={()=>setFilter(f)}>{t(f==="ALL"?"folios.filterAll":"folios.filterUncleared")}</button>)}
    </div>
    <div className={styles.searchInput}><Field id="folios-q" label={t("s04.patient")}><input id="folios-q" type="search" className={styles.input} value={q} onChange={e=>setQ(e.target.value)} placeholder={t("common.search")}/></Field></div>
   </div>
   {worklist.loading&&!worklist.data?<Loading/>:worklist.failure?<FailureView failure={worklist.failure} onRetry={worklist.reload}/>:filtered.length===0?<Empty/>:
    <div className={styles.tableWrap}><table className={styles.table}><caption className={styles.hint}>{t("folios.heading")}</caption>
     <thead><tr><th scope="col">{t("common.patient")}</th><th scope="col">{t("s07.opened")}</th><th scope="col" className={styles.num}>{t("folios.wipShort")}</th><th scope="col" className={styles.num}>{t("folios.billedDue")}</th><th scope="col" className={styles.num}>{t("folios.outstandingDebt")}</th><th scope="col">{t("common.status")}</th><th scope="col">{t("common.actions")}</th></tr></thead>
     <tbody>{filtered.map(r=><tr key={r.accountId}>
      <td><strong>{shown(r)}</strong></td>
      <td><When value={r.openedAt}/></td>
      <td className={styles.num}><Money minor={r.unbilledWipMinor??0} currency={r.currency}/></td>
      <td className={styles.num}><Money minor={r.billedDueMinor??0} currency={r.currency}/></td>
      <td className={styles.num}><strong><Money minor={r.outstandingDebtMinor??0} currency={r.currency}/></strong></td>
      <td><span className={`${styles.badge} ${r.cleared?styles.ok:styles.warn}`}>{r.cleared?t("folios.nothingOwed"):t("folios.owes")}</span></td>
      <td><div className={styles.rowActions}>
       <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} aria-pressed={selectedId===String(r.accountId)} onClick={()=>{setSelectedId(String(r.accountId));setPrinted(null);draft.fresh();print.fresh();}}><Eye aria-hidden="true"/>{t("folios.inspect")}</button>
       {Number(r.billedDueMinor??0)>0&&<button type="button" className={styles.btn} onClick={()=>flow.go("S04")}><Banknote aria-hidden="true"/>{t("folios.collect")}</button>}
      </div></td>
     </tr>)}</tbody></table></div>}
  </section>
  {selectedId&&<section className={styles.panel} aria-labelledby="folios-d">
   <h2 id="folios-d">{t("folios.inspectorTitle")}{selected?` · ${shown(selected)}`:""}</h2>
   {detail.loading&&!d.accountId?<Loading/>:detail.failure?<FailureView failure={detail.failure} onRetry={detail.reload}/>:!d.accountId?<Empty/>:<>
    <p className={styles.hint}>{d.currency} · <Badge status={String(d.status??"")}/></p>
    <h3>{t("folios.itemization")}</h3>
    <div className={styles.tableWrap}><table className={styles.table}><caption className={styles.hint}>{t("folios.itemization")}</caption>
     <thead><tr><th scope="col">{t("wl.item")}</th><th scope="col">{t("common.status")}</th><th scope="col" className={styles.num}>{t("common.amount")}</th></tr></thead>
     <tbody>{((d.charges as Row[])??[]).map(c=><tr key={c.chargeId}><td>{c.description} × {c.quantity}</td><td><Badge status={c.status}/></td><td className={styles.num}><Money minor={Number(c.netMinor??0)+Number(c.taxMinor??0)} currency={c.currency}/></td></tr>)}</tbody></table></div>
    <h3>{t("s03.list")}</h3>
    <div className={styles.tableWrap}><table className={styles.table}><caption className={styles.hint}>{t("s03.list")}</caption>
     <thead><tr><th scope="col">{t("s03.number")}</th><th scope="col">{t("common.status")}</th><th scope="col" className={styles.num}>{t("common.total")}</th><th scope="col" className={styles.num}>{t("common.balance")}</th></tr></thead>
     <tbody>{((d.invoices as Row[])??[]).map(i=><tr key={i.invoiceId}><td>{i.invoiceNumber??"—"}</td><td><Badge status={i.status}/></td><td className={styles.num}><Money minor={i.totalMinor} currency={i.currency}/></td><td className={styles.num}><Money minor={i.patientDueMinor??0} currency={i.currency}/></td></tr>)}</tbody></table></div>
    <div className={styles.row}>
     <button type="button" className={styles.btn} disabled={d.status!=="OPEN"||draft.busy||Number(selected?.unbilledWipMinor??0)<=0} onClick={()=>setConfirmDraft(true)}><FileCheck aria-hidden="true"/>{t("folios.draftInvoice")}</button>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={print.busy} onClick={()=>void print.run(()=>call<PrintedDoc>("POST","print/statements",{body:{accountId:selectedId,locale:lang}}),doc=>setPrinted(doc))}><Printer aria-hidden="true"/>{t("s01.statement")}</button>
    </div>
    <div aria-live="polite">
     {draft.failure&&<FailureView failure={draft.failure}/>}{print.failure&&<FailureView failure={print.failure}/>}
     {draft.done&&<p role="status" className={styles.notice}>{draft.done}</p>}
    </div>
    <PrintPreview doc={printed} title={t("s01.statement")} onClose={()=>setPrinted(null)}/>
   </>}
  </section>}
  <Confirm open={confirmDraft} title={t("folios.draftInvoice")} body={t("folios.draftBody")} confirmLabel={t("folios.draftInvoice")} busy={draft.busy} onCancel={()=>setConfirmDraft(false)}
   onConfirm={()=>void draft.run(()=>call<Row>("POST","accounts/"+selectedId+"/invoices"),()=>{setConfirmDraft(false);draft.setDone(t("folios.draftDone"));flow.refreshQueue();announceQueueChanged();})}/>
 </div>;
}
