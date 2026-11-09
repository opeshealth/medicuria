"use client";
import {useCallback,useEffect,useState} from "react";
import styles from "../app/workforce/operations/operations.module.css";
import {useT} from "./OpsLang";
import {Table,message,useRun,type Call,type Row} from "./ProcurementExtPanel";

type CodeRow={code:string;version:number;label_en:string;label_fr:string};
type CodeSet={codeSet:string;field:string;configured:boolean;active:CodeRow[]};
type CodeSets={sets:CodeSet[];versions:Row[];audit:Row[]};
type Policy={minQuotes:number|null;activeVersion:number|null;versions:Row[];audit:Row[]};
const SETS=["URGENCY","DEPARTMENT","DELIVERY_NEED","PAYMENT_TERMS"];
const BASE="M21/procurement/";
const SUPPLIER_FACTS=["supplier_ref","currency","orders","total_minor","quantity_received","quantity_accepted","quantity_returned"];
function pick(rows:Row[],keys:string[]):Row[]{return rows.map(r=>Object.fromEntries(keys.map(k=>[k,r[k]??null])));}

/** Active codes offered as suggestions on the requisition forms. The server still decides whether a code is active. */
export function ProcurementCodeDatalists({call}:{call:Call}){
 const [sets,setSets]=useState<CodeSet[]>([]);
 useEffect(()=>{let live=true;
  call<CodeSets>(BASE+"code-sets").then(v=>{if(live)setSets(v.sets);}).catch(()=>{if(live)setSets([]);});
  return ()=>{live=false;};
 },[call]);
 return <>{sets.map(s=><datalist key={s.field} id={"m21-codes-"+s.field}>
  {s.active.map(c=><option key={c.code} value={c.code}>{c.label_en+" / "+c.label_fr}</option>)}
 </datalist>)}</>;
}

function PolicySection({call}:{call:Call}){
 const {t}=useT();
 const {notice,busy,run}=useRun();
 const [policy,setPolicy]=useState<Policy|null>(null);
 const [err,setErr]=useState("");
 const [p,setP]=useState({minQuotes:"",reason:""});
 const [a,setA]=useState({version:"",reason:""});
 const load=useCallback(async()=>{
  try{setErr("");setPolicy(await call<Policy>(BASE+"policy"));}
  catch(e){setPolicy(null);setErr(message(e,t));}
 },[call]);
 useEffect(()=>{load();},[load]);
 return <section aria-labelledby="m21-policy-heading">
  <h5 id="m21-policy-heading">{t("m21g.policy")}</h5>
  <p role="status" aria-live="polite" className={styles.caption}>{err?t("m21g.unavailable",{detail:err}):notice}</p>
  {policy&&<>
   <p className={styles.caption}>{t("m21g.policyState",{version:policy.activeVersion===null?t("m21g.notSet"):String(policy.activeVersion),min:policy.minQuotes===null?t("m21g.notSet"):String(policy.minQuotes)})}</p>
   <h6>{t("m21g.versions")}</h6><Table rows={policy.versions} label={t("m21g.versions")}/>
   <h6>{t("m21g.audit")}</h6><Table rows={policy.audit} label={t("m21g.audit")}/>
  </>}
  <form onSubmit={e=>{e.preventDefault();run(async()=>{
    const min=p.minQuotes.trim();
    await call(BASE+"policy",{method:"POST",body:{commandId:crypto.randomUUID(),reason:p.reason.trim(),minQuotes:min===""?null:Number(min)}});
    setP({minQuotes:"",reason:""});await load();
   },t("m21g.proposed"));}}>
   <div className={styles.opsFields}>
    <label className={styles.opsField}><span>{t("m21g.minQuotes")}</span>
     <input value={p.minQuotes} type="number" min={1} max={20} onChange={e=>setP(o=>({...o,minQuotes:e.target.value}))}/></label>
    <label className={styles.opsField}><span>{t("m21g.reason")}</span>
     <input value={p.reason} maxLength={500} required onChange={e=>setP(o=>({...o,reason:e.target.value}))}/></label>
   </div>
   <button type="submit" disabled={busy||!p.reason.trim()}>{t("m21g.propose")}</button>
  </form>
  <form onSubmit={e=>{e.preventDefault();run(async()=>{
    await call(BASE+"policy/"+Number(a.version)+"/activate",{method:"POST",body:{commandId:crypto.randomUUID(),reason:a.reason.trim()}});
    setA({version:"",reason:""});await load();
   },t("m21g.activated"));}}>
   <div className={styles.opsFields}>
    <label className={styles.opsField}><span>{t("m21g.version")}</span>
     <input value={a.version} type="number" min={1} required onChange={e=>setA(o=>({...o,version:e.target.value}))}/></label>
    <label className={styles.opsField}><span>{t("m21g.reason")}</span>
     <input value={a.reason} maxLength={500} required onChange={e=>setA(o=>({...o,reason:e.target.value}))}/></label>
   </div>
   <button type="submit" disabled={busy||!(Number(a.version)>=1)||!a.reason.trim()}>{t("m21g.activate")}</button>
  </form>
 </section>;
}

function CodeSetSection({call}:{call:Call}){
 const {t}=useT();
 const {notice,busy,run}=useRun();
 const [view,setView]=useState<CodeSets|null>(null);
 const [err,setErr]=useState("");
 const empty={codeSet:SETS[0],code:"",labelEn:"",labelFr:"",reason:"",retire:false};
 const [p,setP]=useState(empty);
 const [a,setA]=useState({codeSet:SETS[0],code:"",version:"",reason:""});
 const load=useCallback(async()=>{
  try{setErr("");setView(await call<CodeSets>(BASE+"code-sets"));}
  catch(e){setView(null);setErr(message(e,t));}
 },[call]);
 useEffect(()=>{load();},[load]);
 const setOptions=SETS.map(s=><option key={s} value={s}>{s.replaceAll("_"," ")}</option>);
 return <section aria-labelledby="m21-codes-heading">
  <h5 id="m21-codes-heading">{t("m21g.codeSets")}</h5>
  <p className={styles.caption}>{t("m21g.emptyNote")}</p>
  <p role="status" aria-live="polite" className={styles.caption}>{err?t("m21g.unavailable",{detail:err}):notice}</p>
  {view&&<>
   {view.sets.map(s=><div key={s.codeSet}><h6>{s.codeSet.replaceAll("_"," ")}</h6>
    {s.active.length===0?<p className={styles.caption}>{t("m21g.noActive")}</p>:<Table rows={s.active} label={s.codeSet}/>}</div>)}
   <h6>{t("m21g.versions")}</h6><Table rows={view.versions} label={t("m21g.versions")}/>
   <h6>{t("m21g.audit")}</h6><Table rows={view.audit} label={t("m21g.audit")}/>
  </>}
  <form onSubmit={e=>{e.preventDefault();run(async()=>{
    await call(BASE+"code-sets/"+p.codeSet+"/codes",{method:"POST",body:{commandId:crypto.randomUUID(),code:p.code.trim(),active:!p.retire,
     labelEn:p.labelEn.trim()||null,labelFr:p.labelFr.trim()||null,reason:p.reason.trim()}});
    setP(empty);await load();
   },t("m21g.proposed"));}}>
   <div className={styles.opsFields}>
    <label className={styles.opsField}><span>{t("m21g.set")}</span>
     <select value={p.codeSet} onChange={e=>setP(o=>({...o,codeSet:e.target.value}))}>{setOptions}</select></label>
    <label className={styles.opsField}><span>{t("m21g.code")}</span>
     <input value={p.code} maxLength={64} pattern="[A-Za-z0-9][A-Za-z0-9_.\-]*" required onChange={e=>setP(o=>({...o,code:e.target.value}))}/></label>
    <label className={styles.opsField}><span>{t("m21g.labelEn")}</span>
     <input value={p.labelEn} maxLength={160} required={!p.retire} onChange={e=>setP(o=>({...o,labelEn:e.target.value}))}/></label>
    <label className={styles.opsField}><span>{t("m21g.labelFr")}</span>
     <input value={p.labelFr} maxLength={160} required={!p.retire} onChange={e=>setP(o=>({...o,labelFr:e.target.value}))}/></label>
    <label className={styles.opsField}><span>{t("m21g.reason")}</span>
     <input value={p.reason} maxLength={500} required onChange={e=>setP(o=>({...o,reason:e.target.value}))}/></label>
    <label className={styles.opsField}><span><input type="checkbox" checked={p.retire} onChange={e=>setP(o=>({...o,retire:e.target.checked}))}/>{" "}{t("m21g.retire")}</span></label>
   </div>
   <button type="submit" disabled={busy||!p.code.trim()||!p.reason.trim()}>{t("m21g.propose")}</button>
  </form>
  <form onSubmit={e=>{e.preventDefault();run(async()=>{
    await call(BASE+"code-sets/"+a.codeSet+"/codes/"+encodeURIComponent(a.code.trim())+"/versions/"+Number(a.version)+"/activate",
     {method:"POST",body:{commandId:crypto.randomUUID(),reason:a.reason.trim()}});
    setA({codeSet:SETS[0],code:"",version:"",reason:""});await load();
   },t("m21g.activated"));}}>
   <div className={styles.opsFields}>
    <label className={styles.opsField}><span>{t("m21g.set")}</span>
     <select value={a.codeSet} onChange={e=>setA(o=>({...o,codeSet:e.target.value}))}>{setOptions}</select></label>
    <label className={styles.opsField}><span>{t("m21g.code")}</span>
     <input value={a.code} maxLength={64} required onChange={e=>setA(o=>({...o,code:e.target.value}))}/></label>
    <label className={styles.opsField}><span>{t("m21g.version")}</span>
     <input value={a.version} type="number" min={1} required onChange={e=>setA(o=>({...o,version:e.target.value}))}/></label>
    <label className={styles.opsField}><span>{t("m21g.reason")}</span>
     <input value={a.reason} maxLength={500} required onChange={e=>setA(o=>({...o,reason:e.target.value}))}/></label>
   </div>
   <button type="submit" disabled={busy||!a.code.trim()||!(Number(a.version)>=1)||!a.reason.trim()}>{t("m21g.activate")}</button>
  </form>
 </section>;
}

/** Read-only reports and seam status. Figures are shown as recorded; nothing is scored or ranked here. */
function ReportsSection({call}:{call:Call}){
 const {t}=useT();
 const [budget,setBudget]=useState<{budgets:Row[];commitments:Row[]}|null>(null);
 const [perf,setPerf]=useState<Row[]|null>(null);
 const [seams,setSeams]=useState<Row[]|null>(null);
 const [err,setErr]=useState("");
 const load=async()=>{
  try{
   setErr("");
   setBudget(await call<{budgets:Row[];commitments:Row[]}>(BASE+"reports/budget-commitments"));
   const report=await call<{suppliers:Row[]}>(BASE+"reports/supplier-performance");
   setPerf(pick(report.suppliers,SUPPLIER_FACTS));
   const status=await call<Record<string,string>>(BASE+"integrations/status");
   setSeams(Object.entries(status).map(([seam,state])=>({seam,state})));
  }catch(e){setErr(message(e,t));}
 };
 return <section aria-labelledby="m21-reports-heading">
  <h5 id="m21-reports-heading">{t("m21g.budget")}</h5>
  <button type="button" onClick={load}>{t("m21g.load")}</button>
  <p role="status" aria-live="polite" className={styles.caption}>{err&&t("m21g.unavailable",{detail:err})}</p>
  {budget&&<><Table rows={budget.budgets} label={t("m21g.budget")}/>
   <h6>{t("m21g.commitments")}</h6><Table rows={budget.commitments} label={t("m21g.commitments")}/></>}
  {perf&&<><h5>{t("m21g.performance")}</h5><p className={styles.caption}>{t("m21g.factsOnly")}</p>
   <Table rows={perf} label={t("m21g.performance")}/></>}
  {seams&&<><h5>{t("m21g.seams")}</h5><p className={styles.caption}>{t("m21g.seamNote")}</p>
   <Table rows={seams} label={t("m21g.seams")}/></>}
 </section>;
}

export function ProcurementGovernancePanel({call}:{call:Call}){
 const {t}=useT();
 return <section className={styles.opsPanel} aria-labelledby="m21-governance-heading">
  <h4 id="m21-governance-heading">{t("m21g.heading")}</h4>
  <PolicySection call={call}/>
  <CodeSetSection call={call}/>
  <ReportsSection call={call}/>
 </section>;
}

const COMPARISON_FACTS=["supplierRef","quoteRef","amountMinor","currency","validUntil","expired","sameCurrencyAsRequisition","comparable"];
/** Recorded quotation facts for one requisition (screen M21-S03). Only the listed facts are displayed. */
export function QuotationComparisonPanel({call,itemId,status}:{call:Call;itemId:string;status:string}){
 const {t}=useT();
 const [view,setView]=useState<{quotations:Row[];comparableQuotationCount:number;policyMinQuotes:number|null}|null>(null);
 const [err,setErr]=useState("");
 useEffect(()=>{let live=true;
  call<{quotations:Row[];comparableQuotationCount:number;policyMinQuotes:number|null}>(BASE+itemId+"/quotation-comparison")
   .then(v=>{if(live){setErr("");setView(v);}}).catch(e=>{if(live){setView(null);setErr(message(e,t));}});
  return ()=>{live=false;};
 },[call,itemId,status]);
 return <section className={styles.opsPanel} aria-labelledby="m21-comparison-heading">
  <h4 id="m21-comparison-heading">{t("m21g.comparison")}</h4>
  <p className={styles.caption}>{t("m21g.awardNote")}</p>
  <p role="status" aria-live="polite" className={styles.caption}>{err&&t("m21g.unavailable",{detail:err})}</p>
  {view&&<>
   <p className={styles.caption}>{t("m21g.comparable",{count:String(view.comparableQuotationCount)})}
    {view.policyMinQuotes!==null?" · "+t("m21g.policyNeeded",{min:String(view.policyMinQuotes)}):""}</p>
   <Table rows={pick(view.quotations,COMPARISON_FACTS)} label={t("m21g.comparison")}/>
  </>}
 </section>;
}

/** Supplier contract register (screen M21-S06). Evidence only; it creates no ordering rule. */
export function ProcurementContractsPanel({call,supplierId}:{call:Call;supplierId:string}){
 const {t}=useT();
 const url=BASE+"suppliers/"+supplierId+"/contracts";
 const {notice,busy,run}=useRun();
 const [rows,setRows]=useState<Row[]>([]);
 const empty={contractRef:"",currency:"",ceiling:"",validFrom:"",validUntil:""};
 const [c,setC]=useState(empty);
 const load=useCallback(async()=>{try{setRows(await call<Row[]>(url));}catch{setRows([]);}},[call,url]);
 useEffect(()=>{load();},[load]);
 return <section className={styles.opsPanel} aria-labelledby="m21-contracts-heading">
  <h4 id="m21-contracts-heading">{t("m21g.contracts")}</h4>
  <p className={styles.caption}>{t("m21g.contractNote")}</p>
  <p role="status" aria-live="polite" className={styles.caption}>{notice}</p>
  <Table rows={rows} label={t("m21g.contracts")}/>
  <form onSubmit={e=>{e.preventDefault();run(async()=>{
    const ceiling=c.ceiling.trim();
    if(ceiling!==""&&!/^\d{1,13}$/.test(ceiling))throw Error("invalid_number");
    await call(url,{method:"POST",body:{commandId:crypto.randomUUID(),contractRef:c.contractRef.trim(),currency:c.currency,
     ceilingMinor:ceiling===""?null:Number(ceiling),validFrom:c.validFrom,validUntil:c.validUntil}});
    setC(empty);await load();
   },t("m21g.contractRecorded"));}}>
   <div className={styles.opsFields}>
    <label className={styles.opsField}><span>{t("m21g.contractRef")}</span>
     <input value={c.contractRef} maxLength={160} required onChange={e=>setC(o=>({...o,contractRef:e.target.value}))}/></label>
    <label className={styles.opsField}><span>{t("procx.currency")}</span>
     <input value={c.currency} maxLength={3} pattern="[A-Z]{3}" required onChange={e=>setC(o=>({...o,currency:e.target.value.toUpperCase()}))}/></label>
    <label className={styles.opsField}><span>{t("m21g.ceiling")}</span>
     <input value={c.ceiling} inputMode="numeric" onChange={e=>setC(o=>({...o,ceiling:e.target.value}))}/></label>
    <label className={styles.opsField}><span>{t("m21g.validFrom")}</span>
     <input type="date" value={c.validFrom} required onChange={e=>setC(o=>({...o,validFrom:e.target.value}))}/></label>
    <label className={styles.opsField}><span>{t("procx.validUntil")}</span>
     <input type="date" value={c.validUntil} required onChange={e=>setC(o=>({...o,validUntil:e.target.value}))}/></label>
   </div>
   <button type="submit" disabled={busy||!c.contractRef.trim()||!c.validFrom||!c.validUntil}>{t("m21g.recordContract")}</button>
  </form>
 </section>;
}
