"use client";
/**
 * Procurement parts shared by the buying screens (M21), and the panels for supplier documents, goods returns and matching. The service decides every
 * step; the reads and lists here also serve ProcurementPanel and ProcurementGovernancePanel.
 */
import {DateInput} from "./ui/DateInput";
import {uuidV4} from "../lib/uuid";
import {serverMessage,stateLabel,unlessLost} from "../lib/clinical/server-message";
import {useCallback,useEffect,useState,type ReactNode} from "react";
import {FileCheck,FilePlus,ListChecks,Scale,Undo2,type LucideIcon} from "lucide-react";
import styles from "../app/workforce/operations/operations.module.css";
import actions from "./shared-pickers/actions.module.css";
import {CheckField,Field,FormActions,FormError,FormSection,InFrontDisclosure,RequiredNote} from "./dashboards/kit";
import {UnreadList,type ReadFailure} from "./app-shell/ListRead";
import {codeLabel,columnLabel,langOf,useT,type TFn} from "./OpsLang";
import {showTime,useFacilityProfile} from "../lib/facility-profile";
import {pickCode,useFacilityCodes} from "../lib/settings/use-facility-codes";
import {useIntentCall} from "../lib/operations/use-intent-call";

export type Call=<T>(path:string,init?:{method?:"POST";body?:unknown})=>Promise<T>;
export type Row=Record<string,string|number|boolean|null>;
const SETTINGS="/api/operations/proxy/M21/facility-settings";
const REASONS=["DAMAGED","WRONG_ITEM","EXCESS","QUALITY","OTHER"];
const DOC_KINDS=["REGISTRATION","TAX","QUALIFICATION","INSURANCE","CONTACT","OTHER"];
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE_KEYS=/^(state|status|condition_?code|reason_?code|doc_kind|direction|outcome|event|code_set)$/i;
export function message(error:unknown,t:TFn){return error instanceof Error?serverMessage(error.message,langOf(t)):t("common.requestFailed");}
const failureOf=(error:unknown):ReadFailure=>({status:(error as {status?:number}).status,code:error instanceof Error?error.message:""});

/** A read that remembers why it failed, so a refused or broken read is never shown as an empty list. */
export function useRead<T>(read:()=>Promise<T>,deps:unknown[]){
 const [state,setState]=useState<{data:T|null;failure:ReadFailure|null;reading:boolean}>({data:null,failure:null,reading:true});
 const load=useCallback(async()=>{
  // Resolves true only when the read succeeded, so a caller never announces "refreshed" after a failed read.
  try{const data=await read();setState({data,failure:null,reading:false});return true;}
  catch(error){setState({data:null,failure:failureOf(error),reading:false});return false;}
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },deps);
 useEffect(()=>{load();},[load]);
 return {...state,load};
}
export type Named={id:string;recordType:string;status:string;fields:Record<string,unknown>};
/** Records of one module, used for pick lists and to show names instead of identifiers. */
export function useItems(call:Call,moduleId:"M21"|"M22"){
 const read=useRead(()=>call<Named[]>(moduleId+"/items"),[call,moduleId]);
 const items=Array.isArray(read.data)?read.data:[];
 const names:Record<string,string>={};
 for(const item of items)if(item.fields?.title)names[item.id]=String(item.fields.title);
 return {...read,items,names};
}
/** Runs one command at a time and keeps its result: a notice when it worked, the refusal in words when it did not. */
export function useRun(){
 const {t}=useT();
 const [notice,setNotice]=useState("");
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 /** Counts the saves the service confirmed: a form opened in front closes on the next one. */
 const [saved,setSaved]=useState(0);
 const run=async(operation:()=>Promise<unknown>,done:string)=>{
  setBusy(true);setNotice("");setError("");
  try{await operation();setNotice(done);setSaved(n=>n+1);}catch(e){setError(unlessLost((e as Error)?.message,langOf(t),t("common.notCompleted",{detail:message(e,t)})));}
  finally{setBusy(false);}
 };
 return {notice,error,busy,run,saved};
}
/** An action of a panel (Propose, Activate, Record ...): its button stands in the head of the panel, above the lists, never under them.
 * The form opens in front; it closes when the service confirmed the save, and a refusal is shown inside it. */
export function PanelAction({label,title,icon,tone="secondary",state,children}:{label:string;title?:string;icon:LucideIcon;tone?:"primary"|"secondary";
 state:{busy:boolean;error:string;saved:number};children:ReactNode}){
 const {lang}=useT();
 return <InFrontDisclosure label={label} title={title??label} icon={icon} variant={tone} lang={lang} busy={state.busy} closeSignal={state.saved}>
  <FormError message={state.error}/>{children}
 </InFrontDisclosure>;
}
/** Success is announced politely; a refusal stays visible as an error. */
export function Outcome({notice,error}:{notice:string;error:string}){
 return <><p role="status" aria-live="polite" className={styles.caption}>{notice}</p><FormError message={error}/></>;
}
/**
 * Rows of a successful read. rows===null means not read: the failure is stated. Identifiers are replaced by names where
 * known; columns holding identifiers that cannot be named are left out.
 */
export function Table({rows,label,failure,reading,names={},hide=[],action}:{rows:Row[]|null;label:string;failure?:ReadFailure|null;
 reading?:boolean;names?:Record<string,string>;hide?:string[];action?:(row:Row)=>ReactNode}){
 const {t}=useT();
 if(rows===null)return <UnreadList failure={failure??null} reading={reading??false}/>;
 if(rows.length===0)return <p className={styles.caption}>{t("procx.noneRecorded")}</p>;
 const isId=(v:unknown)=>typeof v==="string"&&UUID.test(v);
 const keys=Object.keys(rows[0]).filter(k=>!hide.includes(k)&&!rows.some(r=>isId(r[k])&&!names[String(r[k])]));
 const show=(k:string,v:Row[string]|undefined)=>{
  if(v===null||v===undefined||v==="")return "—";
  if(typeof v==="boolean")return t(v?"common.yes":"common.no");
  if(isId(v))return names[String(v)];
  if(typeof v==="string"&&/^\d{4}-\d{2}-\d{2}[T ]\d{2}:/.test(v)&&!Number.isNaN(Date.parse(v)))return showTime(v);
  if(CODE_KEYS.test(k))return codeLabel(t,String(v));
  return String(v);
 };
 return <div className={styles.opsTableWrap} role="region" aria-label={label} tabIndex={0}>
  <table className={styles.opsTable}><thead><tr>{keys.map(k=><th key={k} scope="col">{columnLabel(t,k)}</th>)}{action&&<th scope="col">Action</th>}</tr></thead>
   <tbody>{rows.map((r,i)=><tr key={i}>{keys.map(k=><td key={k}>{show(k,r[k])}</td>)}{action&&<td>{action(r)}</td>}</tr>)}</tbody></table>
 </div>;
}
export const isWhole=(v:string)=>/^\d{1,13}$/.test(v.trim());
export const whole=(v:string)=>{if(!isWhole(v))throw Error("invalid_number");return Number(v);};

const COPY={
 en:{supplier:"Supplier",choose:"Select",noSuppliers:"No supplier is registered yet.",suppliersFailed:"The supplier list could not be read.",linesFailed:"The order lines could not be read.",line:"Order line",declaration:"Declaration",quotation:"Quotation"},
 fr:{supplier:"Fournisseur",choose:"Choisir",noSuppliers:"Aucun fournisseur n’est encore enregistré.",suppliersFailed:"La liste des fournisseurs n’a pas pu être lue.",linesFailed:"Les lignes de commande n’ont pas pu être lues.",line:"Ligne de commande",declaration:"Déclaration",quotation:"Devis"},
} as const;

/** Quotations, conflict-of-interest declaration and returns for one requisition. Rules are enforced by the server. */
export function RequisitionExtPanel({call:rawCall,itemId,status,screenId}:{call:Call;itemId:string;status:string;screenId:string}){
 const call=useIntentCall(rawCall);
 const {lang,t}=useT();
 const L=COPY[lang];
 const reasons=useFacilityCodes(SETTINGS,"return_reasons",REASONS,lang,c=>codeLabel(t,c));
 const base="M21/procurement/"+itemId;
 const {notice,error,busy,run}=useRun();
 const quotes=useRead(()=>call<Row[]>(base+"/quotations"),[call,base,status]);
 const decl=useRead(()=>call<Row[]>(base+"/conflict-declarations"),[call,base,status]);
 const rets=useRead(async()=>(await call<{returns:Row[]}>(base+"/returns")).returns,[call,base,status]);
 const order=useRead(async()=>(await call<{lines:{lineNo:number;description:string}[]}>(base)).lines,[call,base,status]);
 const {items,names,failure:itemsFailure,reading:itemsReading}=useItems(call,"M21");
 const suppliers=items.filter(i=>i.recordType==="SUPPLIER");
 const hospital=useFacilityProfile();
 const [q,setQ]=useState({supplierRef:"",quoteRef:"",amount:"",currency:null as string|null,validUntil:""});
 const quoteCurrency=q.currency??hospital.values.defaultCurrency??"";
 const [c,setC]=useState({conflict:false,note:""});
 const [r,setR]=useState({returnRef:"",lineNo:"",quantity:"1",reason:""});
 const canQuote=["DRAFT","SUBMITTED","APPROVED"].includes(status);
 const quoteReady=!!(q.supplierRef&&q.quoteRef.trim()&&isWhole(q.amount)&&/^[A-Z]{3}$/.test(quoteCurrency)&&q.validUntil);
 return <section className={styles.opsPanel} aria-labelledby="m21-ext-heading">
  <h4 id="m21-ext-heading">{t("procx.quotationsConflictsAndReturns")}</h4>
  <Outcome notice={notice} error={error}/>
  <h5>{t("procx.supplierQuotations")}</h5>
  <Table rows={quotes.data} failure={quotes.failure} reading={quotes.reading} names={names} label={t("procx.lblQuotes")}/>
  {screenId==="M21-S03"&&canQuote&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!quoteReady)return;run(async()=>{
    await call(base+"/quotations",{method:"POST",body:{commandId:uuidV4(),supplierRef:q.supplierRef,
     quoteRef:q.quoteRef.trim(),amountMinor:whole(q.amount),currency:quoteCurrency,validUntil:q.validUntil}});await quotes.load();
   },t("procx.quoteRecorded"));}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={L.quotation} columns={2}>
    <Field label={L.supplier} lang={lang} required wide error={itemsFailure?L.suppliersFailed:null} hint={!itemsFailure&&!itemsReading&&suppliers.length===0?L.noSuppliers:undefined}>
     <select value={q.supplierRef} onChange={e=>setQ(o=>({...o,supplierRef:e.target.value}))}>
      <option value="">{L.choose}</option>
      {suppliers.map(s=><option key={s.id} value={s.id}>{String(s.fields.title??"")} · {codeLabel(t,s.status)}</option>)}</select></Field>
    <Field label={t("procx.quoteRef")} lang={lang} required><input value={q.quoteRef} onChange={e=>setQ(o=>({...o,quoteRef:e.target.value}))} maxLength={160}/></Field>
    <Field label={t("procx.validUntil")} lang={lang} required><DateInput type="date" value={q.validUntil} onChange={e=>setQ(o=>({...o,validUntil:e.target.value}))}/></Field>
    <Field label={t("procx.amountMinor")} lang={lang} required><input value={q.amount} inputMode="numeric" onChange={e=>setQ(o=>({...o,amount:e.target.value}))}/></Field>
    <Field label={t("procx.currency")} lang={lang} required><input value={quoteCurrency} maxLength={3} onChange={e=>setQ(o=>({...o,currency:e.target.value.toUpperCase()}))}/></Field>
   </FormSection>
   <FormActions primary={t("procx.recordQuote")} icon={<FilePlus size={20} aria-hidden="true"/>} busy={busy} disabled={!quoteReady}/>
  </form>}
  <h5>{t("procx.conflictOfInterestDeclarations")}</h5>
  <Table rows={decl.data} failure={decl.failure} reading={decl.reading} label={t("procx.lblDecl")}/>
  {screenId==="M21-S03"&&status==="SUBMITTED"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(c.conflict&&!c.note.trim())return;run(async()=>{
    await call(base+"/conflict-declarations",{method:"POST",body:{commandId:uuidV4(),conflict:c.conflict,note:c.note}});await decl.load();
   },t("procx.declRecorded"));}}>
   <FormSection legend={L.declaration}>
    <CheckField label={t("procx.haveConflict")} lang={lang} checked={c.conflict} onChange={v=>setC(o=>({...o,conflict:v}))}/>
    <Field label={t("procx.noteRequired")} lang={lang} required={c.conflict}>
     <textarea rows={3} value={c.note} maxLength={500} onChange={e=>setC(o=>({...o,note:e.target.value.replace(/[\r\n\t]+/g," ")}))}/></Field>
   </FormSection>
   <FormActions primary={t("procx.recordDecl")} icon={<Scale size={20} aria-hidden="true"/>} busy={busy} disabled={c.conflict&&!c.note.trim()}/>
  </form>}
  <h5>{t("procx.returnsToSupplier")}</h5>
  <Table rows={rets.data} failure={rets.failure} reading={rets.reading} label={t("procx.lblReturns")}/>
  {screenId==="M21-S05"&&["RECEIVED","MATCHED","CLOSED"].includes(status)&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();run(async()=>{
    await call(base+"/returns",{method:"POST",body:{commandId:uuidV4(),returnRef:r.returnRef.trim(),
     lineNo:whole(r.lineNo),quantity:whole(r.quantity),reason:pickCode(reasons,r.reason)}});await rets.load();
   },t("procx.returnRecorded"));}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t("procx.returnsToSupplier")} columns={2} note={t("procx.creditNotes")}>
    <Field label={t("procx.returnRef")} lang={lang} required><input value={r.returnRef} onChange={e=>setR(o=>({...o,returnRef:e.target.value}))} maxLength={160}/></Field>
    <Field label={L.line} lang={lang} required error={order.failure?L.linesFailed:null}>
     <select value={r.lineNo} onChange={e=>setR(o=>({...o,lineNo:e.target.value}))}><option value="">{L.choose}</option>
      {(order.data??[]).map(l=><option key={l.lineNo} value={l.lineNo}>{l.lineNo} · {l.description}</option>)}</select></Field>
    <Field label={t("procx.quantity")} lang={lang} required><input value={r.quantity} inputMode="numeric" onChange={e=>setR(o=>({...o,quantity:e.target.value}))}/></Field>
    <Field label={t("procx.reason")} lang={lang} required>
     <select value={pickCode(reasons,r.reason)} onChange={e=>setR(o=>({...o,reason:e.target.value}))}>{reasons.map(x=><option key={x.code} value={x.code}>{x.label}</option>)}</select></Field>
   </FormSection>
   <FormActions primary={t("procx.recordReturn")} icon={<Undo2 size={20} aria-hidden="true"/>} busy={busy} disabled={!r.returnRef.trim()||!r.lineNo||!isWhole(r.quantity)}/>
  </form>}
 </section>;
}

/** Supplier qualification documents with expiry (screen M21-S06). */
export function SupplierDocumentsPanel({call:rawCall,supplierId,screenId}:{call:Call;supplierId:string;screenId:string}){
 const call=useIntentCall(rawCall);
 const {lang,t}=useT();
 const kinds=useFacilityCodes(SETTINGS,"supplier_document_kinds",DOC_KINDS,lang,c=>codeLabel(t,c));
 const base="M21/procurement/suppliers/"+supplierId+"/documents";
 const {notice,error,busy,run}=useRun();
 const docs=useRead(()=>call<Row[]>(base),[call,base]);
 const [d,setD]=useState({kind:"QUALIFICATION",docRef:"",validUntil:""});
 return <section className={styles.opsPanel} aria-labelledby="m21-supplier-docs-heading">
  <h4 id="m21-supplier-docs-heading">{t("procx.qualificationDocuments")}</h4>
  <Outcome notice={notice} error={error}/>
  <Table rows={docs.data} failure={docs.failure} reading={docs.reading} label={t("procx.lblDocs")}/>
  {screenId==="M21-S06"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();run(async()=>{
    await call(base,{method:"POST",body:{commandId:uuidV4(),kind:pickCode(kinds,d.kind),docRef:d.docRef.trim(),validUntil:d.validUntil}});await docs.load();
   },t("procx.docRecorded"));}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t("procx.qualificationDocuments")} columns={2}>
    <Field label={t("procx.kind")} lang={lang} required>
     <select value={pickCode(kinds,d.kind)} onChange={e=>setD(o=>({...o,kind:e.target.value}))}>{kinds.map(x=><option key={x.code} value={x.code}>{x.label}</option>)}</select></Field>
    <Field label={t("procx.docRef")} lang={lang} required><input value={d.docRef} onChange={e=>setD(o=>({...o,docRef:e.target.value}))} maxLength={160}/></Field>
    <Field label={t("procx.validUntil")} lang={lang} required><DateInput type="date" value={d.validUntil} onChange={e=>setD(o=>({...o,validUntil:e.target.value}))}/></Field>
   </FormSection>
   <FormActions primary={t("procx.recordDoc")} icon={<FileCheck size={20} aria-hidden="true"/>} busy={busy} disabled={!d.docRef.trim()||!d.validUntil}/>
  </form>}
 </section>;
}

/** Read-only procurement report (screen M21-S01). */
export function ProcurementReportPanel({call}:{call:Call}){
 const {t}=useT();
 const [rep,setRep]=useState<Record<string,unknown>|null>(null);
 const [err,setErr]=useState("");
 const {names}=useItems(call,"M21");
 const load=useCallback(async()=>{
  try{setErr("");setRep(await call<Record<string,unknown>>("M21/procurement/reports/summary"));}
  catch(e){setRep(null);setErr(message(e,t));}
 },[call]);
 return <section className={styles.opsPanel} aria-labelledby="m21-report-heading">
  <h4 id="m21-report-heading">{t("procx.procurementReport")}</h4>
  <button type="button" className={actions.secondary} onClick={load}><ListChecks size={20} aria-hidden="true"/> {t("procx.loadReport")}</button>
  <FormError message={err?t("procx.unavailable",{detail:err}):""}/>
  {rep&&<>
   <h5>{t("procx.ordersByState")}</h5><Table rows={rep.ordersByState as Row[]} label={t("procx.lblOrders")}/>
   <h5>{t("procx.spendBySupplier")}</h5><Table rows={rep.spendBySupplier as Row[]} names={names} label={t("procx.lblSpend")}/>
   <h5>{t("procx.budgets")}</h5><Table rows={rep.budgets as Row[]} label={t("procx.budgets")}/>
   <p className={styles.caption}>{t("procx.repSummary",{returns:String(rep.returnsTotal),expired:String(rep.supplierDocumentsExpired),finance:stateLabel(String(rep.externalFinance),langOf(t)).toLowerCase()})}</p>
  </>}
 </section>;
}
