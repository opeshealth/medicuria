"use client";
import {useMemo,useRef,useState} from "react";
import {AlertTriangle,Banknote,Check,Info,RefreshCw,X} from "lucide-react";
import drawn from "./drawn.module.css";
import {call,newKey} from "../../lib/billing-and-cashier/client";
import type {Failure} from "../../lib/billing-and-cashier/client";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {AmountField,FailureView,Field,Loading,Money,When,styles,useAmount,useBilling,useLoad,useOptionLabel} from "./ui";
import {DetailPanel} from "../ui/DetailPanel";

/**
 * Consultation fee before triage (owner patient-arrival flow): the cashier sees the patients who have just arrived and still owe the fee,
 * takes it, and the payment releases the patient to the triage queue. The amount and currency come only from the hospital's tariff (served
 * by M19); nothing is typed or assumed here. A fee that is not set up is shown with the administrator's next step, never skipped.
 */
type Row={visitRef:string;patientRef:string;patientName:string|null;arrivedAt:string;state:string;reason:string|null;currency:string|null;amountDueMinor:number|null;collectable:boolean};
type List={total:number;windowHours:number|null;notConfigured:number;items:Row[]};
/** A row of the hospital's tender list (config/tender-types), as stored. */
type Tender={code:string;kind?:string;requires_gateway?:boolean;status?:string};

export function ConsultationFeeQueue(){
 const {t,lang}=useBilling();const opt=useOptionLabel();
 const list=useLoad<List>(s=>call("GET","worklists/consultation-fees",{signal:s,query:{view:"PENDING",limit:100}}),[]);
 const tenders=useLoad<Tender[]>(s=>call("GET","config/tender-types",{signal:s}),[]);
 const [open,setOpen]=useState<string|null>(null);
 const [tender,setTender]=useState("");const [received,setReceived]=useState("");const [ref,setRef]=useState("");
 const [busy,setBusy]=useState(false);const [failure,setFailure]=useState<Failure|null>(null);const [done,setDone]=useState("");
 // One business key per cashier intent (this visit, this method): a retry after a lost answer reuses it, so the fee is never taken twice.
 const intent=useRef<{id:string;key:string}>({id:"",key:newKey()});
 useAutoRefresh(list.reload,!busy&&open===null);
 const active=useMemo(()=>(tenders.data??[]).filter(x=>x.status==="ACTIVE"),[tenders.data]);
 const row=list.data?.items.find(r=>r.visitRef===open)??null;
 const chosen=active.find(x=>x.code===tender);
 const cash=chosen?.kind==="CASH";
 // The cash received is read with the decimal places of the hospital's currency list only (never assumed).
 const amount=useAmount(received,row?.currency??"");
 const receivedMinor=cash?amount.minor:null;
 const short=cash&&receivedMinor!==null&&row?.amountDueMinor!=null&&receivedMinor<row.amountDueMinor;
 const ready=!!row&&row.amountDueMinor!=null&&!!chosen&&(cash?receivedMinor!==null&&!short:!!ref.trim()||!!chosen.requires_gateway);
 function start(r:Row){setOpen(r.visitRef);setTender("");setReceived("");setRef("");setFailure(null);setDone("");}
 function close(){setOpen(null);setFailure(null);}
 async function take(){
  if(!row||!ready||busy)return;
  const id=row.visitRef+"|"+tender;
  if(intent.current.id!==id)intent.current={id,key:newKey()};
  const body:Record<string,unknown>={tenderCode:tender,amountMinor:row.amountDueMinor,businessKey:intent.current.key};
  if(cash)body.receivedMinor=receivedMinor;else if(ref.trim())body.externalRef=ref.trim();
  setBusy(true);setFailure(null);
  const r=await call("POST",`consultation-fees/${row.visitRef}/collect`,{body});
  setBusy(false);
  if(!r.ok){setFailure(r);return;}
  intent.current={id:"",key:newKey()};
  setOpen(null);setDone(t("fee.paid"));list.reload();
 }
 const name=(r:Row)=>r.patientName??t("fee.unnamed");
 return <section className={styles.panel} aria-labelledby="fee-title" data-consultation-fee-queue="">
  <div className={styles.toolbar}>
   <h2 id="fee-title" className={styles.queueHeading}>{t("fee.title")}</h2>
   <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={list.reload}><RefreshCw aria-hidden="true"/>{t("state.retry")}</button>
  </div>
  <p className={drawn.note}><Info aria-hidden="true"/><span>{t("fee.intro")}</span></p>
  {typeof list.data?.windowHours==="number"&&<p className={styles.hint}>{t("fee.window",{h:list.data.windowHours})}</p>}
  {list.data&&list.data.notConfigured>0&&<div role="alert" className={`${styles.notice} ${styles.noticeWarn}`}><AlertTriangle aria-hidden="true"/>{t("fee.notConfigured",{n:list.data.notConfigured})}</div>}
  <p role="status" aria-live="polite" className={styles.statusLine}>{done}</p>
  {list.loading&&!list.data?<Loading/>:list.failure?<FailureView failure={list.failure} onRetry={list.reload}/>:list.data&&list.data.items.length===0?<p className={styles.hint}>{t("fee.empty")}</p>:list.data&&
   <div className="list-rows-wrap"><table className="list-rows">
    <caption className="visually-hidden">{t("fee.title")}</caption>
    <thead><tr><th scope="col">{t("fee.patient")}</th><th scope="col">{t("fee.arrived")}</th><th scope="col">{t("fee.state")}</th><th scope="col" className={styles.num}>{t("fee.amount")}</th><th scope="col">{t("common.actions")}</th></tr></thead>
    <tbody>{list.data.items.map(r=><tr key={r.visitRef}>
     <td data-label={t("fee.patient")} data-primary="">{name(r)}</td>
     <td data-label={t("fee.arrived")} data-time=""><When value={r.arrivedAt}/></td>
     <td data-label={t("fee.state")}><span className={`${drawn.pill} ${r.state==="PAID"?drawn.ok:""}`}>{t("fee.state."+r.state)}</span>{r.reason&&r.state!=="PAID"?<span className={styles.refSub}>{t("fee.reason",{code:r.reason})}</span>:null}</td>
     <td data-label={t("fee.amount")} className={styles.num}>{r.amountDueMinor!=null&&r.currency?<Money minor={r.amountDueMinor} currency={r.currency}/>:"—"}</td>
     <td data-label={t("common.actions")} data-action="">{r.collectable&&<button type="button" className={styles.btn} onClick={()=>start(r)} aria-label={t("fee.take")+" · "+name(r)}><Banknote aria-hidden="true"/>{t("fee.take")}</button>}</td>
    </tr>)}</tbody>
   </table></div>}
  {/* Taking the fee opens in front of the list, not below it. */}
  <DetailPanel open={!!row} onClose={close} title={row?t("fee.take")+" · "+name(row):t("fee.take")} closeLabel={lang==="fr"?"Fermer":"Close"}>
  {row&&<div role="group" aria-label={t("fee.take")+" · "+name(row)}>
   {row.amountDueMinor!=null&&row.currency&&<p>{t("fee.amount")}: <Money minor={row.amountDueMinor} currency={row.currency}/></p>}
   {tenders.failure?<FailureView failure={tenders.failure} onRetry={tenders.reload}/>:active.length===0&&!tenders.loading?<p className={`${styles.notice} ${styles.noticeWarn}`}>{t("fee.noTenders")}</p>:
    <Field id="fee-tender" label={t("fee.tender")}><select className={styles.input} value={tender} onChange={e=>setTender(e.target.value)} required>
     <option value="">{t("fee.chooseTender")}</option>{active.map(x=><option key={x.code} value={x.code}>{opt(x.code)}</option>)}</select></Field>}
   {chosen&&cash&&<AmountField id="fee-received" label={t("fee.received")} value={received} onChange={setReceived} amount={amount} error={short?t("fee.receivedShort"):null}/>}
   {chosen&&!cash&&!chosen.requires_gateway&&<Field id="fee-ref" label={t("fee.reference")}><input className={styles.input} autoComplete="off" maxLength={120} value={ref} onChange={e=>setRef(e.target.value)} required/></Field>}
   {failure&&<FailureView failure={failure}/>}
   <div className={styles.row}>
    <button type="button" className={styles.btn} disabled={!ready||busy} onClick={()=>void take()}><Check aria-hidden="true"/>{busy?t("common.working"):t("fee.confirm")}</button>
    <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={close}><X aria-hidden="true"/>{t("common.cancel")}</button>
   </div>
  </div>}
  </DetailPanel>
 </section>;
}
