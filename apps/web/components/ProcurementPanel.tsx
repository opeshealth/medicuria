"use client";
import {useCallback,useEffect,useState} from "react";
import styles from "../app/workforce/operations/operations.module.css";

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
function message(error:unknown){return error instanceof Error?error.message.replaceAll("_"," "):"Request failed";}
/**
 * M21 procurement evidence for the existing canonical screens (S02 lines, S04 purchase order,
 * S05 goods receipt and invoice matching). All rules are enforced by the server; this panel only
 * submits and displays authoritative rows. The PO/GRN print models are unapproved specimens.
 */
export function ProcurementPanel({call,itemId,status,version,screenId,onChanged}:Props){
 const [summary,setSummary]=useState<Summary|null>(null);
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const [line,setLine]=useState({lineNo:"1",description:"",quantity:"1",unitPrice:"0"});
 const [grn,setGrn]=useState({receiptRef:"",lineNo:"1",received:"0",accepted:"0",condition:"GOOD"});
 const [invoice,setInvoice]=useState({invoiceRef:"",amount:"0",currency:"XAF"});
 const [doc,setDoc]=useState<Record<string,unknown>|null>(null);
 const base="M21/procurement/"+itemId;
 const load=useCallback(async()=>{
  try{setSummary(await call<Summary>(base));}
  catch(error){setSummary(null);setNotice("Procurement details unavailable: "+message(error));}
 },[call,base]);
 useEffect(()=>{load();},[load,status,version]);
 const run=async(operation:()=>Promise<unknown>,done:string)=>{
  setBusy(true);setNotice("");
  try{await operation();await load();onChanged();setNotice(done);}
  catch(error){setNotice("Not completed: "+message(error));}
  finally{setBusy(false);}
 };
 const int=(value:string)=>{const n=Number(value);if(!Number.isSafeInteger(n)||n<0)throw Error("invalid_number");return n;};
 return <section className={styles.opsPanel} aria-labelledby="m21-procurement-heading">
  <h4 id="m21-procurement-heading">Procurement evidence / Preuves d&apos;achat</h4>
  <p role="status" aria-live="polite" className={styles.caption}>{notice}</p>
  {!summary?<p className={styles.caption}>Loading authorized procurement records…</p>:<>
   <p className={styles.caption}>Ordered {summary.orderedMinor} · accepted {summary.acceptedMinor} (minor units).
    Three-way agreement: {summary.threeWayAgrees?"yes":"no"}. External finance/ERP: {summary.externalFinance.replaceAll("_"," ").toLowerCase()}.</p>
   {summary.budget?<p className={styles.caption}>Budget {summary.budget.cost_centre} ({summary.budget.currency}): committed {summary.budget.committed_minor} of {summary.budget.limit_minor}.</p>
    :<p className={styles.caption}>No budget is provisioned for this cost centre; ordering is denied until finance provisions it.</p>}
   <div className={styles.opsTableWrap} role="region" aria-label="Requisition and order lines">
    <table className={styles.opsTable}><thead><tr><th>Line / Ligne</th><th>Description</th><th>Quantity</th><th>Unit price</th></tr></thead>
     <tbody>{summary.lines.map(l=><tr key={l.lineNo}><td>{l.lineNo}</td><td>{l.description}</td><td>{l.quantity}</td><td>{l.unitPriceMinor}</td></tr>)}</tbody></table>
   </div>
   {summary.receipts.length>0&&<div className={styles.opsTableWrap} role="region" aria-label="Goods receipts">
    <table className={styles.opsTable}><thead><tr><th>GRN</th><th>Line</th><th>Received</th><th>Accepted</th><th>Condition</th></tr></thead>
     <tbody>{summary.receipts.map((r,i)=><tr key={i}><td>{r.receipt_ref}</td><td>{r.line_no}</td><td>{r.quantity_received}</td><td>{r.quantity_accepted}</td><td>{r.condition_code}</td></tr>)}</tbody></table>
   </div>}
   {summary.invoice&&<p className={styles.caption}>Supplier invoice {summary.invoice.invoice_ref}: {summary.invoice.amount_minor} {summary.invoice.currency}.</p>}
   {summary.match&&<p className={styles.caption}>Recorded match: ordered {summary.match.ordered_minor}, accepted {summary.match.accepted_minor}, invoiced {summary.match.invoice_minor}.</p>}
   {screenId==="M21-S02"&&status==="DRAFT"&&<form onSubmit={e=>{e.preventDefault();run(async()=>{
     await call(base+"/lines",{method:"POST",body:{commandId:crypto.randomUUID(),lines:[{lineNo:int(line.lineNo),
      description:line.description,quantity:int(line.quantity),unitPriceMinor:int(line.unitPrice)}]}});
    },"Line recorded.");}}>
    <div className={styles.opsFields}>
     {([["lineNo","Line number / No de ligne"],["description","Description"],["quantity","Quantity / Quantité"],["unitPrice","Unit price (minor units)"]] as const).map(([k,label])=>
      <label className={styles.opsField} key={k}><span>{label}</span>
       <input value={line[k]} onChange={e=>setLine(old=>({...old,[k]:e.target.value}))} required maxLength={240}
        inputMode={k==="description"?undefined:"numeric"}/></label>)}
    </div>
    <button type="submit" disabled={busy||!line.description.trim()}>Add line</button>
   </form>}
   {screenId==="M21-S04"&&["ORDERED","RECEIVED","MATCHED","CLOSED"].includes(status)&&<>
    <button type="button" disabled={busy} onClick={()=>run(async()=>{setDoc(await call<Record<string,unknown>>(base+"/documents/purchase-order"));},"Purchase order data model loaded.")}>
     Show purchase order (P15 specimen)</button></>}
   {screenId==="M21-S05"&&status==="ORDERED"&&<form onSubmit={e=>{e.preventDefault();run(async()=>{
     await call(base+"/receipts",{method:"POST",body:{commandId:crypto.randomUUID(),receiptRef:grn.receiptRef,
      lines:[{lineNo:int(grn.lineNo),quantityReceived:int(grn.received),quantityAccepted:int(grn.accepted),condition:grn.condition}]}});
    },"Goods receipt recorded.");}}>
    <div className={styles.opsFields}>
     <label className={styles.opsField}><span>Receipt reference / Réf. réception</span>
      <input value={grn.receiptRef} onChange={e=>setGrn(o=>({...o,receiptRef:e.target.value}))} required maxLength={160}/></label>
     {([["lineNo","Line"],["received","Quantity received"],["accepted","Quantity accepted"]] as const).map(([k,label])=>
      <label className={styles.opsField} key={k}><span>{label}</span>
       <input value={grn[k]} inputMode="numeric" onChange={e=>setGrn(o=>({...o,[k]:e.target.value}))} required/></label>)}
     <label className={styles.opsField}><span>Condition</span>
      <select value={grn.condition} onChange={e=>setGrn(o=>({...o,condition:e.target.value}))}>
       {CONDITIONS.map(c=><option key={c}>{c}</option>)}</select></label>
    </div>
    <button type="submit" disabled={busy||!grn.receiptRef.trim()}>Record goods receipt</button>
   </form>}
   {screenId==="M21-S05"&&status==="RECEIVED"&&!summary.invoice&&<form onSubmit={e=>{e.preventDefault();run(async()=>{
     await call(base+"/invoice",{method:"POST",body:{commandId:crypto.randomUUID(),invoiceRef:invoice.invoiceRef,
      amountMinor:int(invoice.amount),currency:invoice.currency}});
    },"Supplier invoice recorded.");}}>
    <div className={styles.opsFields}>
     <label className={styles.opsField}><span>Invoice reference / Réf. facture</span>
      <input value={invoice.invoiceRef} onChange={e=>setInvoice(o=>({...o,invoiceRef:e.target.value}))} required maxLength={160}/></label>
     <label className={styles.opsField}><span>Invoice amount (minor units)</span>
      <input value={invoice.amount} inputMode="numeric" onChange={e=>setInvoice(o=>({...o,amount:e.target.value}))} required/></label>
     <label className={styles.opsField}><span>Currency</span>
      <input value={invoice.currency} onChange={e=>setInvoice(o=>({...o,currency:e.target.value.toUpperCase()}))} required maxLength={3} pattern="[A-Z]{3}"/></label>
    </div>
    <button type="submit" disabled={busy||!invoice.invoiceRef.trim()}>Record supplier invoice</button>
   </form>}
   {screenId==="M21-S05"&&summary.receipts.length>0&&<div className={styles.opsActions}>
    {Array.from(new Set(summary.receipts.map(r=>r.receipt_ref))).map(ref=>
     <button type="button" key={ref} disabled={busy} onClick={()=>run(async()=>{setDoc(await call<Record<string,unknown>>(
      "M21/procurement/"+itemId+"/goods-receipt-document/"+encodeURIComponent(ref)));},"Goods receipt data model loaded.")}>
      Show GRN {ref} (P16 specimen)</button>)}
   </div>}
   {doc&&<div role="region" aria-label="Printable data model" className={styles.opsTableWrap}>
    <p className={styles.caption}>{String(doc.titleEn)} / {String(doc.titleFr)} — {String(doc.templateStatus).replaceAll("_"," ")}; not approved for release.</p>
    <pre>{JSON.stringify(doc,null,1)}</pre>
    <button type="button" onClick={()=>setDoc(null)}>Close</button>
   </div>}
  </>}
 </section>;
}
