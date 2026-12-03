"use client";
import {useCallback,useEffect,useState} from "react";
import styles from "../app/workforce/operations/operations.module.css";
import {codeLabel,useT,type TFn} from "./OpsLang";
import {useFacilityProfile} from "../lib/facility-profile";
import {pickCode,useFacilityCodes} from "../lib/settings/use-facility-codes";

export type Call=<T>(path:string,init?:{method?:"POST";body?:unknown})=>Promise<T>;
export type Row=Record<string,string|number|boolean|null>;
const SETTINGS="/api/operations/proxy/M21/facility-settings";
const REASONS=["DAMAGED","WRONG_ITEM","EXCESS","QUALITY","OTHER"];
const DOC_KINDS=["REGISTRATION","TAX","QUALIFICATION","INSURANCE","CONTACT","OTHER"];
export function message(error:unknown,t:TFn){return error instanceof Error?error.message.replaceAll("_"," "):t("common.requestFailed");}
export function useRun(){
 const {t}=useT();
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const run=async(operation:()=>Promise<unknown>,done:string)=>{
  setBusy(true);setNotice("");
  try{await operation();setNotice(done);}catch(error){setNotice(t("common.notCompleted",{detail:message(error,t)}));}
  finally{setBusy(false);}
 };
 return {notice,busy,run};
}
export function Table({rows,label}:{rows:Row[];label:string}){
 const {t}=useT();
 if(rows.length===0)return <p className={styles.caption}>{t("procx.noneRecorded")}</p>;
 const keys=Object.keys(rows[0]);
 return <div className={styles.opsTableWrap} role="region" aria-label={label}>
  <table className={styles.opsTable}><thead><tr>{keys.map(k=><th key={k} scope="col">{k.replaceAll("_"," ")}</th>)}</tr></thead>
   <tbody>{rows.map((r,i)=><tr key={i}>{keys.map(k=><td key={k}>{r[k]===null?"—":String(r[k])}</td>)}</tr>)}</tbody></table>
 </div>;
}

/** Quotations, conflict-of-interest declaration and returns for one requisition. Rules are enforced by the server. */
export function RequisitionExtPanel({call,itemId,status,screenId}:{call:Call;itemId:string;status:string;screenId:string}){
 const {lang,t}=useT();
 const reasons=useFacilityCodes(SETTINGS,"return_reasons",REASONS,lang,c=>codeLabel(t,c));
 const base="M21/procurement/"+itemId;
 const {notice,busy,run}=useRun();
 const [quotes,setQuotes]=useState<Row[]>([]);
 const [decl,setDecl]=useState<Row[]>([]);
 const [rets,setRets]=useState<Row[]>([]);
 const hospital=useFacilityProfile();
 const [q,setQ]=useState({supplierRef:"",quoteRef:"",amount:"0",currency:null as string|null,validUntil:""});
 const quoteCurrency=q.currency??hospital.values.defaultCurrency??"";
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
  <h4 id="m21-ext-heading">{t("procx.quotationsConflictsAndReturns")}</h4>
  <p role="status" aria-live="polite" className={styles.caption}>{notice}</p>
  <h5>{t("procx.supplierQuotations")}</h5>
  <Table rows={quotes} label={t("procx.lblQuotes")}/>
  {screenId==="M21-S03"&&canQuote&&<form onSubmit={e=>{e.preventDefault();run(async()=>{
    await call(base+"/quotations",{method:"POST",body:{commandId:crypto.randomUUID(),supplierRef:q.supplierRef.trim(),
     quoteRef:q.quoteRef.trim(),amountMinor:int(q.amount),currency:quoteCurrency,validUntil:q.validUntil}});await load();
   },t("procx.quoteRecorded"));}}>
   <div className={styles.opsFields}>
    <label className={styles.opsField}><span>{t("procx.supplierUuid")}</span>
     <input value={q.supplierRef} onChange={e=>setQ(o=>({...o,supplierRef:e.target.value}))} required/></label>
    <label className={styles.opsField}><span>{t("procx.quoteRef")}</span>
     <input value={q.quoteRef} onChange={e=>setQ(o=>({...o,quoteRef:e.target.value}))} required maxLength={160}/></label>
    <label className={styles.opsField}><span>{t("procx.amountMinor")}</span>
     <input value={q.amount} inputMode="numeric" onChange={e=>setQ(o=>({...o,amount:e.target.value}))} required/></label>
    <label className={styles.opsField}><span>{t("procx.currency")}</span>
     <input value={quoteCurrency} maxLength={3} pattern="[A-Z]{3}" onChange={e=>setQ(o=>({...o,currency:e.target.value.toUpperCase()}))} required/></label>
    <label className={styles.opsField}><span>{t("procx.validUntil")}</span>
     <input type="date" value={q.validUntil} onChange={e=>setQ(o=>({...o,validUntil:e.target.value}))} required/></label>
   </div>
   <button type="submit" disabled={busy||!q.supplierRef.trim()||!q.quoteRef.trim()}>{t("procx.recordQuote")}</button>
  </form>}
  <h5>{t("procx.conflictOfInterestDeclarations")}</h5>
  <Table rows={decl} label={t("procx.lblDecl")}/>
  {screenId==="M21-S03"&&status==="SUBMITTED"&&<form onSubmit={e=>{e.preventDefault();run(async()=>{
    await call(base+"/conflict-declarations",{method:"POST",body:{commandId:crypto.randomUUID(),conflict:c.conflict,note:c.note}});await load();
   },t("procx.declRecorded"));}}>
   <label className={styles.opsField}><span><input type="checkbox" checked={c.conflict} onChange={e=>setC(o=>({...o,conflict:e.target.checked}))}/>
    {" "}{t("procx.haveConflict")}</span></label>
   <label className={styles.opsField}><span>{t("procx.noteRequired")}</span>
    <input value={c.note} maxLength={500} onChange={e=>setC(o=>({...o,note:e.target.value}))} required={c.conflict}/></label>
   <button type="submit" disabled={busy}>{t("procx.recordDecl")}</button>
  </form>}
  <h5>{t("procx.returnsToSupplier")}</h5>
  <Table rows={rets} label={t("procx.lblReturns")}/>
  {screenId==="M21-S05"&&["RECEIVED","MATCHED","CLOSED"].includes(status)&&<form onSubmit={e=>{e.preventDefault();run(async()=>{
    await call(base+"/returns",{method:"POST",body:{commandId:crypto.randomUUID(),returnRef:r.returnRef.trim(),
     lineNo:int(r.lineNo),quantity:int(r.quantity),reason:pickCode(reasons,r.reason)}});await load();
   },t("procx.returnRecorded"));}}>
   <div className={styles.opsFields}>
    <label className={styles.opsField}><span>{t("procx.returnRef")}</span>
     <input value={r.returnRef} onChange={e=>setR(o=>({...o,returnRef:e.target.value}))} required maxLength={160}/></label>
    <label className={styles.opsField}><span>{t("procx.line")}</span>
     <input value={r.lineNo} inputMode="numeric" onChange={e=>setR(o=>({...o,lineNo:e.target.value}))} required/></label>
    <label className={styles.opsField}><span>{t("procx.quantity")}</span>
     <input value={r.quantity} inputMode="numeric" onChange={e=>setR(o=>({...o,quantity:e.target.value}))} required/></label>
    <label className={styles.opsField}><span>{t("procx.reason")}</span>
     <select value={pickCode(reasons,r.reason)} onChange={e=>setR(o=>({...o,reason:e.target.value}))}>{reasons.map(x=><option key={x.code} value={x.code}>{x.label}</option>)}</select></label>
   </div>
   <button type="submit" disabled={busy||!r.returnRef.trim()}>{t("procx.recordReturn")}</button>
   <p className={styles.caption}>{t("procx.creditNotes")}</p>
  </form>}
 </section>;
}

/** Supplier qualification documents with expiry (screen M21-S06). */
export function SupplierDocumentsPanel({call,supplierId,screenId}:{call:Call;supplierId:string;screenId:string}){
 const {lang,t}=useT();
 const kinds=useFacilityCodes(SETTINGS,"supplier_document_kinds",DOC_KINDS,lang,c=>codeLabel(t,c));
 const base="M21/procurement/suppliers/"+supplierId+"/documents";
 const {notice,busy,run}=useRun();
 const [docs,setDocs]=useState<Row[]>([]);
 const [d,setD]=useState({kind:"QUALIFICATION",docRef:"",validUntil:""});
 const load=useCallback(async()=>{try{setDocs(await call<Row[]>(base));}catch{setDocs([]);}},[call,base]);
 useEffect(()=>{load();},[load]);
 return <section className={styles.opsPanel} aria-labelledby="m21-supplier-docs-heading">
  <h4 id="m21-supplier-docs-heading">{t("procx.qualificationDocuments")}</h4>
  <p role="status" aria-live="polite" className={styles.caption}>{notice}</p>
  <Table rows={docs} label={t("procx.lblDocs")}/>
  {screenId==="M21-S06"&&<form onSubmit={e=>{e.preventDefault();run(async()=>{
    await call(base,{method:"POST",body:{commandId:crypto.randomUUID(),kind:pickCode(kinds,d.kind),docRef:d.docRef.trim(),validUntil:d.validUntil}});await load();
   },t("procx.docRecorded"));}}>
   <div className={styles.opsFields}>
    <label className={styles.opsField}><span>{t("procx.kind")}</span>
     <select value={pickCode(kinds,d.kind)} onChange={e=>setD(o=>({...o,kind:e.target.value}))}>{kinds.map(x=><option key={x.code} value={x.code}>{x.label}</option>)}</select></label>
    <label className={styles.opsField}><span>{t("procx.docRef")}</span>
     <input value={d.docRef} onChange={e=>setD(o=>({...o,docRef:e.target.value}))} required maxLength={160}/></label>
    <label className={styles.opsField}><span>{t("procx.validUntil")}</span>
     <input type="date" value={d.validUntil} onChange={e=>setD(o=>({...o,validUntil:e.target.value}))} required/></label>
   </div>
   <button type="submit" disabled={busy||!d.docRef.trim()}>{t("procx.recordDoc")}</button>
  </form>}
 </section>;
}

/** Read-only procurement report (screen M21-S01). */
export function ProcurementReportPanel({call}:{call:Call}){
 const {t}=useT();
 const [rep,setRep]=useState<Record<string,unknown>|null>(null);
 const [err,setErr]=useState("");
 const load=useCallback(async()=>{
  try{setErr("");setRep(await call<Record<string,unknown>>("M21/procurement/reports/summary"));}
  catch(e){setRep(null);setErr(message(e,t));}
 },[call]);
 return <section className={styles.opsPanel} aria-labelledby="m21-report-heading">
  <h4 id="m21-report-heading">{t("procx.procurementReport")}</h4>
  <button type="button" onClick={load}>{t("procx.loadReport")}</button>
  <p role="status" aria-live="polite" className={styles.caption}>{err&&t("procx.unavailable",{detail:err})}</p>
  {rep&&<>
   <h5>{t("procx.ordersByState")}</h5><Table rows={rep.ordersByState as Row[]} label={t("procx.lblOrders")}/>
   <h5>{t("procx.spendBySupplier")}</h5><Table rows={rep.spendBySupplier as Row[]} label={t("procx.lblSpend")}/>
   <h5>{t("procx.budgets")}</h5><Table rows={rep.budgets as Row[]} label={t("procx.budgets")}/>
   <p className={styles.caption}>{t("procx.repSummary",{returns:String(rep.returnsTotal),expired:String(rep.supplierDocumentsExpired),finance:String(rep.externalFinance).replaceAll("_"," ").toLowerCase()})}</p>
  </>}
 </section>;
}
