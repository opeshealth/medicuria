"use client";
import {useCallback,useEffect,useState} from "react";
import styles from "../app/workforce/operations/operations.module.css";

type Call=<T>(path:string,init?:{method?:"POST";body?:unknown})=>Promise<T>;
type Row=Record<string,string|number|boolean|null>;
const REASONS=["DAMAGED","WRONG_ITEM","EXCESS","QUALITY","OTHER"];
const DOC_KINDS=["REGISTRATION","TAX","QUALIFICATION","INSURANCE","CONTACT","OTHER"];
function message(error:unknown){return error instanceof Error?error.message.replaceAll("_"," "):"Request failed";}
function useRun(){
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const run=async(operation:()=>Promise<unknown>,done:string)=>{
  setBusy(true);setNotice("");
  try{await operation();setNotice(done);}catch(error){setNotice("Not completed / Non abouti: "+message(error));}
  finally{setBusy(false);}
 };
 return {notice,busy,run};
}
function Table({rows,label}:{rows:Row[];label:string}){
 if(rows.length===0)return <p className={styles.caption}>None recorded / Aucun enregistrement.</p>;
 const keys=Object.keys(rows[0]);
 return <div className={styles.opsTableWrap} role="region" aria-label={label}>
  <table className={styles.opsTable}><thead><tr>{keys.map(k=><th key={k} scope="col">{k.replaceAll("_"," ")}</th>)}</tr></thead>
   <tbody>{rows.map((r,i)=><tr key={i}>{keys.map(k=><td key={k}>{r[k]===null?"—":String(r[k])}</td>)}</tr>)}</tbody></table>
 </div>;
}

/** Quotations, conflict-of-interest declaration and returns for one requisition. Rules are enforced by the server. */
export function RequisitionExtPanel({call,itemId,status,screenId}:{call:Call;itemId:string;status:string;screenId:string}){
 const base="M21/procurement/"+itemId;
 const {notice,busy,run}=useRun();
 const [quotes,setQuotes]=useState<Row[]>([]);
 const [decl,setDecl]=useState<Row[]>([]);
 const [rets,setRets]=useState<Row[]>([]);
 const [q,setQ]=useState({supplierRef:"",quoteRef:"",amount:"0",currency:"XAF",validUntil:""});
 const [c,setC]=useState({conflict:false,note:""});
 const [r,setR]=useState({returnRef:"",lineNo:"1",quantity:"1",reason:"DAMAGED"});
 const load=useCallback(async()=>{
  try{
   setQuotes(await call<Row[]>(base+"/quotations"));
   setDecl(await call<Row[]>(base+"/conflict-declarations"));
   const x=await call<{returns:Row[]}>(base+"/returns");setRets(x.returns);
  }catch{/* panel stays empty when the caller lacks read access */}
 },[call,base]);
 useEffect(()=>{load();},[load,status]);
 const int=(v:string)=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<0)throw Error("invalid_number");return n;};
 const canQuote=["DRAFT","SUBMITTED","APPROVED"].includes(status);
 return <section className={styles.opsPanel} aria-labelledby="m21-ext-heading">
  <h4 id="m21-ext-heading">Quotations, conflicts and returns / Devis, conflits et retours</h4>
  <p role="status" aria-live="polite" className={styles.caption}>{notice}</p>
  <h5>Supplier quotations / Devis fournisseurs</h5>
  <Table rows={quotes} label="Supplier quotations"/>
  {screenId==="M21-S03"&&canQuote&&<form onSubmit={e=>{e.preventDefault();run(async()=>{
    await call(base+"/quotations",{method:"POST",body:{commandId:crypto.randomUUID(),supplierRef:q.supplierRef.trim(),
     quoteRef:q.quoteRef.trim(),amountMinor:int(q.amount),currency:q.currency,validUntil:q.validUntil}});await load();
   },"Quotation recorded / Devis enregistré.");}}>
   <div className={styles.opsFields}>
    <label className={styles.opsField}><span>Supplier UUID / UUID fournisseur</span>
     <input value={q.supplierRef} onChange={e=>setQ(o=>({...o,supplierRef:e.target.value}))} required/></label>
    <label className={styles.opsField}><span>Quotation reference / Réf. devis</span>
     <input value={q.quoteRef} onChange={e=>setQ(o=>({...o,quoteRef:e.target.value}))} required maxLength={160}/></label>
    <label className={styles.opsField}><span>Amount (minor units) / Montant</span>
     <input value={q.amount} inputMode="numeric" onChange={e=>setQ(o=>({...o,amount:e.target.value}))} required/></label>
    <label className={styles.opsField}><span>Currency / Devise</span>
     <input value={q.currency} maxLength={3} pattern="[A-Z]{3}" onChange={e=>setQ(o=>({...o,currency:e.target.value.toUpperCase()}))} required/></label>
    <label className={styles.opsField}><span>Valid until / Valide jusqu&apos;au</span>
     <input type="date" value={q.validUntil} onChange={e=>setQ(o=>({...o,validUntil:e.target.value}))} required/></label>
   </div>
   <button type="submit" disabled={busy||!q.supplierRef.trim()||!q.quoteRef.trim()}>Record quotation / Enregistrer</button>
  </form>}
  <h5>Conflict-of-interest declarations / Déclarations de conflit d&apos;intérêts</h5>
  <Table rows={decl} label="Conflict declarations"/>
  {screenId==="M21-S03"&&status==="SUBMITTED"&&<form onSubmit={e=>{e.preventDefault();run(async()=>{
    await call(base+"/conflict-declarations",{method:"POST",body:{commandId:crypto.randomUUID(),conflict:c.conflict,note:c.note}});await load();
   },"Declaration recorded / Déclaration enregistrée.");}}>
   <label className={styles.opsField}><span><input type="checkbox" checked={c.conflict} onChange={e=>setC(o=>({...o,conflict:e.target.checked}))}/>
    {" "}I have a conflict of interest / J&apos;ai un conflit d&apos;intérêts</span></label>
   <label className={styles.opsField}><span>Note (required if conflict) / Note</span>
    <input value={c.note} maxLength={500} onChange={e=>setC(o=>({...o,note:e.target.value}))} required={c.conflict}/></label>
   <button type="submit" disabled={busy}>Record declaration / Enregistrer la déclaration</button>
  </form>}
  <h5>Returns to supplier / Retours fournisseur</h5>
  <Table rows={rets} label="Returns to supplier"/>
  {screenId==="M21-S05"&&["RECEIVED","MATCHED","CLOSED"].includes(status)&&<form onSubmit={e=>{e.preventDefault();run(async()=>{
    await call(base+"/returns",{method:"POST",body:{commandId:crypto.randomUUID(),returnRef:r.returnRef.trim(),
     lineNo:int(r.lineNo),quantity:int(r.quantity),reason:r.reason}});await load();
   },"Return recorded / Retour enregistré.");}}>
   <div className={styles.opsFields}>
    <label className={styles.opsField}><span>Return reference / Réf. retour</span>
     <input value={r.returnRef} onChange={e=>setR(o=>({...o,returnRef:e.target.value}))} required maxLength={160}/></label>
    <label className={styles.opsField}><span>Line / Ligne</span>
     <input value={r.lineNo} inputMode="numeric" onChange={e=>setR(o=>({...o,lineNo:e.target.value}))} required/></label>
    <label className={styles.opsField}><span>Quantity / Quantité</span>
     <input value={r.quantity} inputMode="numeric" onChange={e=>setR(o=>({...o,quantity:e.target.value}))} required/></label>
    <label className={styles.opsField}><span>Reason / Motif</span>
     <select value={r.reason} onChange={e=>setR(o=>({...o,reason:e.target.value}))}>{REASONS.map(x=><option key={x}>{x}</option>)}</select></label>
   </div>
   <button type="submit" disabled={busy||!r.returnRef.trim()}>Record return / Enregistrer le retour</button>
   <p className={styles.caption}>Credit notes are not connected to an external finance system / Avoirs non connectés.</p>
  </form>}
 </section>;
}

/** Supplier qualification documents with expiry (screen M21-S06). */
export function SupplierDocumentsPanel({call,supplierId,screenId}:{call:Call;supplierId:string;screenId:string}){
 const base="M21/procurement/suppliers/"+supplierId+"/documents";
 const {notice,busy,run}=useRun();
 const [docs,setDocs]=useState<Row[]>([]);
 const [d,setD]=useState({kind:"QUALIFICATION",docRef:"",validUntil:""});
 const load=useCallback(async()=>{try{setDocs(await call<Row[]>(base));}catch{setDocs([]);}},[call,base]);
 useEffect(()=>{load();},[load]);
 return <section className={styles.opsPanel} aria-labelledby="m21-supplier-docs-heading">
  <h4 id="m21-supplier-docs-heading">Qualification documents / Documents de qualification</h4>
  <p role="status" aria-live="polite" className={styles.caption}>{notice}</p>
  <Table rows={docs} label="Supplier documents"/>
  {screenId==="M21-S06"&&<form onSubmit={e=>{e.preventDefault();run(async()=>{
    await call(base,{method:"POST",body:{commandId:crypto.randomUUID(),kind:d.kind,docRef:d.docRef.trim(),validUntil:d.validUntil}});await load();
   },"Document recorded / Document enregistré.");}}>
   <div className={styles.opsFields}>
    <label className={styles.opsField}><span>Kind / Type</span>
     <select value={d.kind} onChange={e=>setD(o=>({...o,kind:e.target.value}))}>{DOC_KINDS.map(x=><option key={x}>{x}</option>)}</select></label>
    <label className={styles.opsField}><span>Document reference / Réf. document</span>
     <input value={d.docRef} onChange={e=>setD(o=>({...o,docRef:e.target.value}))} required maxLength={160}/></label>
    <label className={styles.opsField}><span>Valid until / Valide jusqu&apos;au</span>
     <input type="date" value={d.validUntil} onChange={e=>setD(o=>({...o,validUntil:e.target.value}))} required/></label>
   </div>
   <button type="submit" disabled={busy||!d.docRef.trim()}>Record document / Enregistrer</button>
  </form>}
 </section>;
}

/** Read-only procurement report (screen M21-S01). */
export function ProcurementReportPanel({call}:{call:Call}){
 const [rep,setRep]=useState<Record<string,unknown>|null>(null);
 const [err,setErr]=useState("");
 const load=useCallback(async()=>{
  try{setErr("");setRep(await call<Record<string,unknown>>("M21/procurement/reports/summary"));}
  catch(e){setRep(null);setErr(message(e));}
 },[call]);
 return <section className={styles.opsPanel} aria-labelledby="m21-report-heading">
  <h4 id="m21-report-heading">Procurement report / Rapport achats</h4>
  <button type="button" onClick={load}>Load report / Charger le rapport</button>
  <p role="status" aria-live="polite" className={styles.caption}>{err&&"Unavailable / Indisponible: "+err}</p>
  {rep&&<>
   <h5>Orders by state / Commandes par état</h5><Table rows={rep.ordersByState as Row[]} label="Orders by state"/>
   <h5>Spend by supplier / Dépenses par fournisseur</h5><Table rows={rep.spendBySupplier as Row[]} label="Spend by supplier"/>
   <h5>Budgets</h5><Table rows={rep.budgets as Row[]} label="Budgets"/>
   <p className={styles.caption}>Returns {String(rep.returnsTotal)} · expired supplier documents {String(rep.supplierDocumentsExpired)} · external finance {String(rep.externalFinance).replaceAll("_"," ").toLowerCase()}</p>
  </>}
 </section>;
}
