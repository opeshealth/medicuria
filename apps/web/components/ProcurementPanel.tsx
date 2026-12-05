"use client";
import {useFacilityProfile} from "../lib/facility-profile";
import {useCallback,useEffect,useState} from "react";
import styles from "../app/workforce/operations/operations.module.css";
import {StructuredRecord} from "./StructuredRecord";
import {codeLabel,useT,type TFn} from "./OpsLang";
import type {Key,Lang} from "../lib/ops-lang/i18n";

type Call=<T>(path:string,init?:{method?:"POST";body?:unknown})=>Promise<T>;
type Line={lineNo:number;description:string;quantity:number;unitPriceMinor:number};
type Summary={itemId:string;status:string;lines:Line[];orderedMinor:string;acceptedMinor:string;
 receipts:{receipt_ref:string;line_no:number;quantity_received:number;quantity_accepted:number;condition_code:string}[];
 invoice:{invoice_ref:string;amount_minor:number;currency:string}|null;threeWayAgrees:boolean;
 match:{ordered_minor:number;accepted_minor:number;invoice_minor:number}|null;
 budget:{cost_centre:string;currency:string;limit_minor:number;committed_minor:number}|null;
 externalFinance:string};
type Props={call:Call;itemId:string;status:string;version:number;screenId:string;onChanged:()=>void};
const CONDITIONS=["GOOD","DAMAGED","SHORT","REJECTED"];
/**
 * Display only. The server keeps amounts as whole minor units. With a known ISO 4217 currency code (from the record, or the
 * hospital default currency in the facility settings) the amount is shown in that currency, using the number of decimals
 * the currency defines and the number format of the screen language. With no currency the number is shown as stored and
 * labelled as minor units: no currency is ever assumed.
 */
function money(minor:number|string,currency:string|null|undefined,lang:Lang,unit:string):string{
 const n=typeof minor==="number"?minor:Number(minor);
 if(String(minor).trim()===""||!Number.isSafeInteger(n))return String(minor)+" "+unit;
 if(currency&&/^[A-Z]{3}$/.test(currency)){
  try{
   const shown=new Intl.NumberFormat(lang,{style:"currency",currency,currencyDisplay:"code"});
   const decimals=shown.resolvedOptions().maximumFractionDigits??0;
   return shown.format(n/10**decimals);
  }catch{/* a code this browser does not know: fall through to the plain number */}
 }
 return new Intl.NumberFormat(lang).format(n)+" "+unit;
}
function message(error:unknown,t:TFn){return error instanceof Error?error.message.replaceAll("_"," "):t("common.requestFailed");}
/**
 * M21 procurement evidence for the existing canonical screens (S02 lines, S04 purchase order,
 * S05 goods receipt and invoice matching). All rules are enforced by the server; this panel only
 * submits and displays authoritative rows. The PO/GRN print models hold recorded data on an unapproved template.
 */
export function ProcurementPanel({call,itemId,status,version,screenId,onChanged}:Props){
 const {t,lang}=useT();
 const [summary,setSummary]=useState<Summary|null>(null);
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const [line,setLine]=useState({lineNo:"1",description:"",quantity:"1",unitPrice:"0"});
 const [grn,setGrn]=useState({receiptRef:"",lineNo:"1",received:"0",accepted:"0",condition:"GOOD"});
 const hospital=useFacilityProfile();
 const [invoice,setInvoice]=useState({invoiceRef:"",amount:"0",currency:null as string|null});
 const invoiceCurrency=invoice.currency??hospital.values.defaultCurrency??"";
 const [doc,setDoc]=useState<Record<string,unknown>|null>(null);
 // Lines and totals carry no currency of their own: they are shown in the hospital default currency from the facility settings.
 const unit=t("proc.minorUnits"),houseCurrency=hospital.values.defaultCurrency;
 const base="M21/procurement/"+itemId;
 const load=useCallback(async()=>{
  try{setSummary(await call<Summary>(base));}
  catch(error){setSummary(null);setNotice(t("proc.detailsUnavailable",{detail:message(error,t)}));}
 },[call,base]);
 useEffect(()=>{load();},[load,status,version]);
 const run=async(operation:()=>Promise<unknown>,done:string)=>{
  setBusy(true);setNotice("");
  try{await operation();await load();onChanged();setNotice(done);}
  catch(error){setNotice(t("common.notCompleted",{detail:message(error,t)}));}
  finally{setBusy(false);}
 };
 const int=(value:string)=>{const n=Number(value);if(!Number.isSafeInteger(n)||n<0)throw Error("invalid_number");return n;};
 return <section className={styles.opsPanel} aria-labelledby="m21-procurement-heading">
  <h4 id="m21-procurement-heading">{t("proc.evidence")}</h4>
  <p role="status" aria-live="polite" className={styles.caption}>{notice}</p>
  {!summary?<p className={styles.caption}>{t("proc.loading")}</p>:<>
   <p className={styles.caption}>{t("proc.summary",{ordered:money(summary.orderedMinor,houseCurrency,lang,unit),accepted:money(summary.acceptedMinor,houseCurrency,lang,unit),agree:summary.threeWayAgrees?t("common.yes"):t("common.no"),finance:summary.externalFinance.replaceAll("_"," ").toLowerCase()})}</p>
   {summary.budget?<p className={styles.caption}>{t("proc.budget",{centre:summary.budget.cost_centre,committed:money(summary.budget.committed_minor,summary.budget.currency,lang,unit),limit:money(summary.budget.limit_minor,summary.budget.currency,lang,unit)})}</p>
    :<p className={styles.caption}>{t("proc.noBudget")}</p>}
   <div className={styles.opsTableWrap} role="region" aria-label={t("proc.linesRegion")}>
    <table className={styles.opsTable}><thead><tr><th>{t("proc.line")}</th><th>{t("proc.description")}</th><th>{t("proc.quantity")}</th><th>{t("proc.unitPrice")}</th></tr></thead>
     <tbody>{summary.lines.map(l=><tr key={l.lineNo}><td>{l.lineNo}</td><td>{l.description}</td><td>{l.quantity}</td><td>{money(l.unitPriceMinor,houseCurrency,lang,unit)}</td></tr>)}</tbody></table>
   </div>
   {summary.receipts.length>0&&<div className={styles.opsTableWrap} role="region" aria-label={t("proc.grnRegion")}>
    <table className={styles.opsTable}><thead><tr><th>{t("proc.grn")}</th><th>{t("proc.line")}</th><th>{t("proc.received")}</th><th>{t("proc.accepted")}</th><th>{t("proc.condition")}</th></tr></thead>
     <tbody>{summary.receipts.map((r,i)=><tr key={i}><td>{r.receipt_ref}</td><td>{r.line_no}</td><td>{r.quantity_received}</td><td>{r.quantity_accepted}</td><td>{codeLabel(t,r.condition_code)}</td></tr>)}</tbody></table>
   </div>}
   {summary.invoice&&<p className={styles.caption}>{t("proc.invoice",{ref:summary.invoice.invoice_ref,amount:money(summary.invoice.amount_minor,summary.invoice.currency,lang,unit)})}</p>}
   {summary.match&&<p className={styles.caption}>{t("proc.match",{ordered:money(summary.match.ordered_minor,houseCurrency,lang,unit),accepted:money(summary.match.accepted_minor,houseCurrency,lang,unit),invoiced:money(summary.match.invoice_minor,summary.invoice?.currency??houseCurrency,lang,unit)})}</p>}
   {screenId==="M21-S02"&&status==="DRAFT"&&<form onSubmit={e=>{e.preventDefault();run(async()=>{
     await call(base+"/lines",{method:"POST",body:{commandId:crypto.randomUUID(),lines:[{lineNo:int(line.lineNo),
      description:line.description,quantity:int(line.quantity),unitPriceMinor:int(line.unitPrice)}]}});
    },t("proc.lineRecorded"));}}>
    <div className={styles.opsFields}>
     {([["lineNo",t("proc.lineNumber")],["description",t("proc.description")],["quantity",t("proc.quantity")],["unitPrice",t("proc.unitPriceMinor")]] as const).map(([k,label])=>
      <label className={styles.opsField} key={k}><span>{label}</span>
       <input value={line[k]} onChange={e=>setLine(old=>({...old,[k]:e.target.value}))} required maxLength={240}
        inputMode={k==="description"?undefined:"numeric"}/></label>)}
    </div>
    <button type="submit" disabled={busy||!line.description.trim()}>{t("proc.addLine")}</button>
   </form>}
   {screenId==="M21-S04"&&["ORDERED","RECEIVED","MATCHED","CLOSED"].includes(status)&&<>
    <button type="button" disabled={busy} onClick={()=>run(async()=>{setDoc(await call<Record<string,unknown>>(base+"/documents/purchase-order"));},t("proc.poLoaded"))}>
     {t("proc.showPo")}</button></>}
   {screenId==="M21-S05"&&status==="ORDERED"&&<form onSubmit={e=>{e.preventDefault();run(async()=>{
     await call(base+"/receipts",{method:"POST",body:{commandId:crypto.randomUUID(),receiptRef:grn.receiptRef,
      lines:[{lineNo:int(grn.lineNo),quantityReceived:int(grn.received),quantityAccepted:int(grn.accepted),condition:grn.condition}]}});
    },t("proc.grnRecorded"));}}>
    <div className={styles.opsFields}>
     <label className={styles.opsField}><span>{t("proc.receiptReference")}</span>
      <input value={grn.receiptRef} onChange={e=>setGrn(o=>({...o,receiptRef:e.target.value}))} required maxLength={160}/></label>
     {([["lineNo",t("proc.line")],["received",t("proc.qtyReceived")],["accepted",t("proc.qtyAccepted")]] as const).map(([k,label])=>
      <label className={styles.opsField} key={k}><span>{label}</span>
       <input value={grn[k]} inputMode="numeric" onChange={e=>setGrn(o=>({...o,[k]:e.target.value}))} required/></label>)}
     <label className={styles.opsField}><span>{t("proc.condition")}</span>
      <select value={grn.condition} onChange={e=>setGrn(o=>({...o,condition:e.target.value}))}>
       {CONDITIONS.map(c=><option key={c} value={c}>{codeLabel(t,c)}</option>)}</select></label>
    </div>
    <button type="submit" disabled={busy||!grn.receiptRef.trim()}>{t("proc.recordGrn")}</button>
   </form>}
   {screenId==="M21-S05"&&status==="RECEIVED"&&!summary.invoice&&<form onSubmit={e=>{e.preventDefault();run(async()=>{
     await call(base+"/invoice",{method:"POST",body:{commandId:crypto.randomUUID(),invoiceRef:invoice.invoiceRef,
      amountMinor:int(invoice.amount),currency:invoiceCurrency}});
    },t("proc.invRecorded"));}}>
    <div className={styles.opsFields}>
     <label className={styles.opsField}><span>{t("proc.invoiceReference")}</span>
      <input value={invoice.invoiceRef} onChange={e=>setInvoice(o=>({...o,invoiceRef:e.target.value}))} required maxLength={160}/></label>
     <label className={styles.opsField}><span>{t("proc.invoiceAmount")}</span>
      <input value={invoice.amount} inputMode="numeric" onChange={e=>setInvoice(o=>({...o,amount:e.target.value}))} required/></label>
     <label className={styles.opsField}><span>{t("proc.currency")}</span>
      <input value={invoiceCurrency} onChange={e=>setInvoice(o=>({...o,currency:e.target.value.toUpperCase()}))} required maxLength={3} pattern="[A-Z]{3}"/></label>
    </div>
    <button type="submit" disabled={busy||!invoice.invoiceRef.trim()}>{t("proc.recordInvoice")}</button>
   </form>}
   {screenId==="M21-S05"&&summary.receipts.length>0&&<div className={styles.opsActions}>
    {Array.from(new Set(summary.receipts.map(r=>r.receipt_ref))).map(ref=>
     <button type="button" key={ref} disabled={busy} onClick={()=>run(async()=>{setDoc(await call<Record<string,unknown>>(
      "M21/procurement/"+itemId+"/goods-receipt-document/"+encodeURIComponent(ref)));},t("proc.grnLoaded"))}>
      {t("proc.showGrn",{ref})}</button>)}
   </div>}
   {doc&&<div role="region" aria-label={t("proc.printModel")} className={styles.opsTableWrap}>
    <p className={styles.caption}>{t("proc.docCaption",{en:String(doc.titleEn),fr:String(doc.titleFr)})}</p>
    <StructuredRecord value={doc} lang={lang}/>
    <button type="button" onClick={()=>setDoc(null)}>{t("common.close")}</button>
   </div>}
  </>}
 </section>;
}
