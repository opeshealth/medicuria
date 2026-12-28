"use client";
/**
 * Rules of purchasing (M21): quotation policy, code lists, comparison of quotations and contracts. Everything goes through /api/operations/proxy; the
 * operations service checks who may draft and who may activate.
 */
import {DateInput} from "./ui/DateInput";
import {uuidV4} from "../lib/uuid";
import {stateLabel} from "../lib/clinical/server-message";
import {useCallback,useEffect,useState} from "react";
import styles from "../app/workforce/operations/operations.module.css";
import {useT} from "./OpsLang";
import {Outcome,PanelAction,Table,isWhole,message,useItems,useRead,useRun,whole,type Call,type Row} from "./ProcurementExtPanel";
import {Check,FilePlus,ListChecks,Send} from "lucide-react";
import actions from "./shared-pickers/actions.module.css";
import {CheckField,Field,FormActions,FormError,FormSection,RequiredNote} from "./dashboards/kit";
import {useIntentCall} from "../lib/operations/use-intent-call";

type CodeRow={code:string;version:number;label_en:string;label_fr:string};
type CodeSet={codeSet:string;field:string;configured:boolean;active:CodeRow[]};
type CodeSets={sets:CodeSet[];versions:Row[];audit:Row[];/** The hospital lets the person who proposed also put it in force. */ownDecisionAllowed?:boolean};
type Policy={minQuotes:number|null;activeVersion:number|null;versions:Row[];audit:Row[];ownDecisionAllowed?:boolean};
const CODE=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const SETS=["URGENCY","DEPARTMENT","DELIVERY_NEED","PAYMENT_TERMS"];
/** Names of the governed code lists in the screen language; a list added later is shown through the shared state names. */
const SET_NAMES:Record<string,[string,string]>={URGENCY:["Urgency","Urgence"],DEPARTMENT:["Department","Service"],DELIVERY_NEED:["Delivery need","Besoin de livraison"],PAYMENT_TERMS:["Payment terms","Conditions de paiement"]};
const setName=(s:string,lang:string)=>SET_NAMES[s]?.[lang==="fr"?1:0]??stateLabel(s,lang);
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

/** How many quotations a purchase needs. A change is drafted with a reason and counts only once it is activated. */
function PolicySection({call:rawCall}:{call:Call}){
 const call=useIntentCall(rawCall);
 const {t,lang}=useT();
 const state=useRun(),{notice,error,busy,run}=state;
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
  {/* The actions of this panel: in its head, above the lists; each form opens in front. */}
  <div className="button-row" data-head-actions="">
   <PanelAction label={t("m21g.propose")} title={t("m21g.policy")+" · "+t("m21g.propose")} icon={Send} state={state}>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();run(async()=>{
      const min=p.minQuotes.trim();
      await call(BASE+"policy",{method:"POST",body:{commandId:uuidV4(),reason:p.reason.trim(),minQuotes:min===""?null:whole(min)}});
      setP({minQuotes:"",reason:""});await load();
     },t(policy?.ownDecisionAllowed?"m21g.proposedAlone":"m21g.proposed"));}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t("m21g.propose")} columns={2}>
      <Field label={t("m21g.minQuotes")} lang={lang}><input value={p.minQuotes} type="number" min={1} max={20} step={1} inputMode="numeric" onChange={e=>setP(o=>({...o,minQuotes:e.target.value}))}/></Field>
      <Field label={t("m21g.reason")} lang={lang} required wide><input value={p.reason} maxLength={500} onChange={e=>setP(o=>({...o,reason:e.target.value}))}/></Field>
     </FormSection>
     <FormActions primary={t("m21g.propose")} icon={<Send size={20} aria-hidden="true"/>} busy={busy} disabled={!p.reason.trim()||(p.minQuotes.trim()!==""&&!(Number(p.minQuotes)>=1&&Number(p.minQuotes)<=20))}/>
    </form>
   </PanelAction>
   <PanelAction label={t("m21g.activate")} title={t("m21g.policy")+" · "+t("m21g.activate")} icon={Check} state={state}>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();run(async()=>{
      await call(BASE+"policy/"+whole(a.version)+"/activate",{method:"POST",body:{commandId:uuidV4(),reason:a.reason.trim()}});
      setA({version:"",reason:""});await load();
     },t("m21g.activated"));}}>
     <FormSection legend={t("m21g.activate")} columns={2}>
      <Field label={t("m21g.version")} lang={lang} required><select value={a.version} onChange={e=>setA(o=>({...o,version:e.target.value}))}>
       <option value="">{lang==="fr"?"Choisir une proposition en attente":"Select a pending proposal"}</option>
       {(policy?.versions??[]).filter(v=>!v.activated).map(v=><option key={String(v.version)} value={String(v.version)}>{String(v.version)+" · "+t("m21g.minQuotes")+": "+(v.min_quotes===null?t("m21g.notSet"):String(v.min_quotes))+" · "+String(v.reason??"")}</option>)}</select></Field>
      <Field label={t("m21g.reason")} lang={lang} required><input value={a.reason} maxLength={500} onChange={e=>setA(o=>({...o,reason:e.target.value}))}/></Field>
     </FormSection>
     <FormActions primary={t("m21g.activate")} icon={<Check size={20} aria-hidden="true"/>} busy={busy} disabled={!isWhole(a.version)||!a.reason.trim()}/>
    </form>
   </PanelAction>
  </div>
  <Outcome notice={notice} error={err?t("m21g.unavailable",{detail:err}):error}/>
  {policy&&<>
   <p className={styles.caption}>{t("m21g.policyState",{version:policy.activeVersion===null?t("m21g.notSet"):String(policy.activeVersion),min:policy.minQuotes===null?t("m21g.notSet"):String(policy.minQuotes)})}</p>
   <h6>{t("m21g.versions")}</h6><Table rows={policy.versions} label={t("m21g.versions")}/>
   <h6>{t("m21g.audit")}</h6><Table rows={policy.audit} label={t("m21g.audit")}/>
  </>}
 </section>;
}

/** The hospital's own code lists for purchasing. A new or retired code is a draft version until it is activated. */
function CodeSetSection({call:rawCall}:{call:Call}){
 const call=useIntentCall(rawCall);
 const {t,lang}=useT();
 const state=useRun(),{notice,error,busy,run}=state;
 const [view,setView]=useState<CodeSets|null>(null);
 const [err,setErr]=useState("");
 const empty={codeSet:SETS[0],code:"",labelEn:"",labelFr:"",reason:"",retire:false};
 const [p,setP]=useState(empty);
 const [a,setA]=useState({pick:"",reason:""});
 const load=useCallback(async()=>{
  try{setErr("");setView(await call<CodeSets>(BASE+"code-sets"));}
  catch(e){setView(null);setErr(message(e,t));}
 },[call]);
 useEffect(()=>{load();},[load]);
 const pending=(view?.versions??[]).filter(v=>!v.activated);
 const setOptions=SETS.map(s=><option key={s} value={s}>{setName(s,lang)}</option>);
 return <section aria-labelledby="m21-codes-heading">
  <h5 id="m21-codes-heading">{t("m21g.codeSets")}</h5>
  {/* The actions of this panel: in its head, above the lists; each form opens in front. */}
  <div className="button-row" data-head-actions="">
   <PanelAction label={t("m21g.propose")} title={t("m21g.codeSets")+" · "+t("m21g.propose")} icon={FilePlus} state={state}>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();run(async()=>{
      await call(BASE+"code-sets/"+p.codeSet+"/codes",{method:"POST",body:{commandId:uuidV4(),code:p.code.trim(),active:!p.retire,
       labelEn:p.labelEn.trim()||null,labelFr:p.labelFr.trim()||null,reason:p.reason.trim()}});
      setP(empty);await load();
     },t(view?.ownDecisionAllowed?"m21g.proposedAlone":"m21g.proposed"));}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t("m21g.propose")} columns={2}>
      <Field label={t("m21g.set")} lang={lang} required><select value={p.codeSet} onChange={e=>setP(o=>({...o,codeSet:e.target.value}))}>{setOptions}</select></Field>
      <Field label={t("m21g.code")} lang={lang} required error={p.code&&!CODE.test(p.code.trim())?(lang==="fr"?"Lettres, chiffres, point, tiret ou soulignement.":"Letters, digits, dot, dash or underscore."):null}>
       <input value={p.code} maxLength={64} onChange={e=>setP(o=>({...o,code:e.target.value}))}/></Field>
      <Field label={t("m21g.labelEn")} lang={lang} required={!p.retire}><input value={p.labelEn} maxLength={160} onChange={e=>setP(o=>({...o,labelEn:e.target.value}))}/></Field>
      <Field label={t("m21g.labelFr")} lang={lang} required={!p.retire}><input value={p.labelFr} maxLength={160} onChange={e=>setP(o=>({...o,labelFr:e.target.value}))}/></Field>
      <Field label={t("m21g.reason")} lang={lang} required wide><input value={p.reason} maxLength={500} onChange={e=>setP(o=>({...o,reason:e.target.value}))}/></Field>
      <CheckField label={t("m21g.retire")} lang={lang} checked={p.retire} onChange={v=>setP(o=>({...o,retire:v}))}/>
     </FormSection>
     <FormActions primary={t("m21g.propose")} icon={<FilePlus size={20} aria-hidden="true"/>} busy={busy}
      disabled={!CODE.test(p.code.trim())||!p.reason.trim()||(!p.retire&&(!p.labelEn.trim()||!p.labelFr.trim()))}/>
    </form>
   </PanelAction>
   <PanelAction label={t("m21g.activate")} title={t("m21g.codeSets")+" · "+t("m21g.activate")} icon={Check} state={state}>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();const v=a.pick===""?undefined:pending[Number(a.pick)];if(!v)return;run(async()=>{
      await call(BASE+"code-sets/"+String(v.code_set)+"/codes/"+encodeURIComponent(String(v.code))+"/versions/"+Number(v.version)+"/activate",
       {method:"POST",body:{commandId:uuidV4(),reason:a.reason.trim()}});
      setA({pick:"",reason:""});await load();
     },t("m21g.activated"));}}>
     <FormSection legend={t("m21g.activate")} columns={2}>
      <Field label={t("m21g.version")} lang={lang} required><select value={a.pick} onChange={e=>setA(o=>({...o,pick:e.target.value}))}>
       <option value="">{lang==="fr"?"Choisir une proposition en attente":"Select a pending proposal"}</option>
       {pending.map((v,i)=><option key={i} value={i}>{setName(String(v.code_set),lang)+" · "+String(v.code)+" · "+String(v.version)}</option>)}</select></Field>
      <Field label={t("m21g.reason")} lang={lang} required><input value={a.reason} maxLength={500} onChange={e=>setA(o=>({...o,reason:e.target.value}))}/></Field>
     </FormSection>
     <FormActions primary={t("m21g.activate")} icon={<Check size={20} aria-hidden="true"/>} busy={busy} disabled={a.pick===""||!pending[Number(a.pick)]||!a.reason.trim()}/>
    </form>
   </PanelAction>
  </div>
  <p className={styles.caption}>{t("m21g.emptyNote")}</p>
  <Outcome notice={notice} error={err?t("m21g.unavailable",{detail:err}):error}/>
  {view&&<>
   {view.sets.map(s=><div key={s.codeSet}><h6>{setName(s.codeSet,lang)}</h6>
    {s.active.length===0?<p className={styles.caption}>{t("m21g.noActive")}</p>:<Table rows={s.active} label={s.codeSet}/>}</div>)}
   <h6>{t("m21g.versions")}</h6><Table rows={view.versions} label={t("m21g.versions")}/>
   <h6>{t("m21g.audit")}</h6><Table rows={view.audit} label={t("m21g.audit")}/>
  </>}
 </section>;
}

/** Read-only reports and seam status. Figures are shown as recorded; nothing is scored or ranked here. */
function ReportsSection({call}:{call:Call}){
 const {t}=useT();
 const [budget,setBudget]=useState<{budgets:Row[];commitments:Row[]}|null>(null);
 const [perf,setPerf]=useState<Row[]|null>(null);
 const [seams,setSeams]=useState<Row[]|null>(null);
 const [err,setErr]=useState("");
 const {names}=useItems(call,"M21");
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
  <button type="button" className={actions.secondary} onClick={load}><ListChecks size={20} aria-hidden="true"/> {t("m21g.load")}</button>
  <FormError message={err?t("m21g.unavailable",{detail:err}):""}/>
  {budget&&<><Table rows={budget.budgets} label={t("m21g.budget")}/>
   <h6>{t("m21g.commitments")}</h6><Table names={names} rows={budget.commitments} label={t("m21g.commitments")}/></>}
  {perf&&<><h5>{t("m21g.performance")}</h5><p className={styles.caption}>{t("m21g.factsOnly")}</p>
   <Table names={names} rows={perf} label={t("m21g.performance")}/></>}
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
 const {names}=useItems(call,"M21");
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
   <Table names={names} rows={pick(view.quotations,COMPARISON_FACTS)} label={t("m21g.comparison")}/>
  </>}
 </section>;
}

/** Supplier contract register (screen M21-S06). Evidence only; it creates no ordering rule. */
export function ProcurementContractsPanel({call:rawCall,supplierId}:{call:Call;supplierId:string}){
 const call=useIntentCall(rawCall);
 const {t}=useT();
 const url=BASE+"suppliers/"+supplierId+"/contracts";
 const {lang}=useT();
 const {notice,error,busy,run}=useRun();
 const list=useRead(()=>call<Row[]>(url),[call,url]);
 const empty={contractRef:"",currency:"",ceiling:"",validFrom:"",validUntil:""};
 const [c,setC]=useState(empty);
 const ready=!!(c.contractRef.trim()&&/^[A-Z]{3}$/.test(c.currency)&&c.validFrom&&c.validUntil&&(c.ceiling.trim()===""||isWhole(c.ceiling)));
 return <section className={styles.opsPanel} aria-labelledby="m21-contracts-heading">
  <h4 id="m21-contracts-heading">{t("m21g.contracts")}</h4>
  <p className={styles.caption}>{t("m21g.contractNote")}</p>
  <Outcome notice={notice} error={error}/>
  <Table rows={list.data} failure={list.failure} reading={list.reading} label={t("m21g.contracts")}/>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ready)return;run(async()=>{
    const ceiling=c.ceiling.trim();
    await call(url,{method:"POST",body:{commandId:uuidV4(),contractRef:c.contractRef.trim(),currency:c.currency,
     ceilingMinor:ceiling===""?null:whole(ceiling),validFrom:c.validFrom,validUntil:c.validUntil}});
    setC(empty);await list.load();
   },t("m21g.contractRecorded"));}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t("m21g.recordContract")} columns={2}>
    <Field label={t("m21g.contractRef")} lang={lang} required wide><input value={c.contractRef} maxLength={160} onChange={e=>setC(o=>({...o,contractRef:e.target.value}))}/></Field>
    <Field label={t("m21g.validFrom")} lang={lang} required><DateInput type="date" value={c.validFrom} onChange={e=>setC(o=>({...o,validFrom:e.target.value}))}/></Field>
    <Field label={t("procx.validUntil")} lang={lang} required><DateInput type="date" value={c.validUntil} onChange={e=>setC(o=>({...o,validUntil:e.target.value}))}/></Field>
    <Field label={t("procx.currency")} lang={lang} required><input value={c.currency} maxLength={3} onChange={e=>setC(o=>({...o,currency:e.target.value.toUpperCase()}))}/></Field>
    <Field label={t("m21g.ceiling")} lang={lang}><input value={c.ceiling} inputMode="numeric" onChange={e=>setC(o=>({...o,ceiling:e.target.value}))}/></Field>
   </FormSection>
   <FormActions primary={t("m21g.recordContract")} icon={<FilePlus size={20} aria-hidden="true"/>} busy={busy} disabled={!ready}/>
  </form>
 </section>;
}
