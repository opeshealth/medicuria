"use client";
/**
 * The purchasing part (M21) of one request or order: quotations, order, receipt and invoice, through /api/operations/proxy. Amounts are whole minor
 * units and are only formatted here.
 */
import {uuidV4} from "../lib/uuid";
import {serverMessage,stateLabel,unlessLost} from "../lib/clinical/server-message";
import {useFacilityProfile} from "../lib/facility-profile";
import {amountText,useCurrencyNames} from "../lib/currency-names";
import {useCallback,useEffect,useState} from "react";
import styles from "../app/workforce/operations/operations.module.css";
import {StructuredRecord} from "./StructuredRecord";
import {FilePlus,FileText,PackageCheck,ReceiptText as Receipt,X} from "lucide-react";
import actions from "./shared-pickers/actions.module.css";
import {Field,FormActions,FormError,FormSection,RequiredNote} from "./dashboards/kit";
import {UnreadList,type ReadFailure} from "./app-shell/ListRead";
import {isWhole,useItems,whole} from "./ProcurementExtPanel";
import {codeLabel,langOf,useT,type TFn} from "./OpsLang";
import type {Lang} from "../lib/ops-lang/i18n";
import {useIntentCall} from "../lib/operations/use-intent-call";

type Call=<T>(path:string,init?:{method?:"POST";body?:unknown})=>Promise<T>;
type Line={lineNo:number;description:string;quantity:number;unitPriceMinor:number};
type Summary={itemId:string;status:string;lines:Line[];orderedMinor:string;acceptedMinor:string;
 receipts:{receipt_ref:string;line_no:number;quantity_received:number;quantity_accepted:number;condition_code:string}[];
 invoice:{invoice_ref:string;amount_minor:number;currency:string}|null;threeWayAgrees:boolean;/** Within match_tolerance_percent: the match is then accepted. */withinTolerance?:boolean;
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
  return amountText(n,currency,lang);
 }
 return new Intl.NumberFormat(lang).format(n)+" "+unit;
}
/** Identifiers in the printable model are shown as the record name where it is known, and left out otherwise. */
function named(value:Record<string,unknown>,names:Record<string,string>):Record<string,unknown>{
 const id=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 return Object.fromEntries(Object.entries(value).flatMap(([k,v])=>typeof v==="string"&&id.test(v)?(names[v]?[[k,names[v]]]:[]):[[k,v]]));
}
function message(error:unknown,t:TFn){return error instanceof Error?serverMessage(error.message,langOf(t)):t("common.requestFailed");}
/**
 * M21 procurement evidence for the existing canonical screens (S02 lines, S04 purchase order,
 * S05 goods receipt and invoice matching). All rules are enforced by the server; this panel only
 * submits and displays authoritative rows. The PO/GRN print models hold recorded data on an unapproved template.
 */
export function ProcurementPanel({call:rawCall,itemId,status,version,screenId,onChanged}:Props){
 const call=useIntentCall(rawCall);
 useCurrencyNames();
 const {t,lang}=useT();
 const [summary,setSummary]=useState<Summary|null>(null);
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [failure,setFailure]=useState<ReadFailure|null>(null);
 const [line,setLine]=useState({lineNo:"",description:"",quantity:"1",unitPrice:""});
 const [receiptRef,setReceiptRef]=useState("");
 const [grn,setGrn]=useState<Record<number,{received:string;accepted:string;condition:string}>>({});
 const {names}=useItems(call,"M21");
 const hospital=useFacilityProfile();
 const [invoice,setInvoice]=useState({invoiceRef:"",amount:"",currency:null as string|null});
 const invoiceCurrency=invoice.currency??hospital.values.defaultCurrency??"";
 const [doc,setDoc]=useState<Record<string,unknown>|null>(null);
 // Lines and totals carry no currency of their own: they are shown in the hospital default currency from the facility settings.
 const unit=t("proc.minorUnits"),houseCurrency=hospital.values.defaultCurrency;
 const base="M21/procurement/"+itemId;
 const load=useCallback(async()=>{
  try{setSummary(await call<Summary>(base));setFailure(null);}
  catch(e){setSummary(null);setFailure({status:(e as {status?:number}).status,code:e instanceof Error?e.message:""});setError(t("proc.detailsUnavailable",{detail:message(e,t)}));}
 },[call,base]);
 useEffect(()=>{load();},[load,status,version]);
 const run=async(operation:()=>Promise<unknown>,done:string)=>{
  setBusy(true);setNotice("");setError("");
  try{await operation();await load();onChanged();setNotice(done);}
  catch(e){setError(unlessLost((e as Error)?.message,langOf(t),t("common.notCompleted",{detail:message(e,t)})));}
  finally{setBusy(false);}
 };
 const L=lang==="fr"?{newLine:"Nouvelle ligne",receipt:"Réception",invoice:"Facture fournisseur",ordered:"commandé"}:{newLine:"New line",receipt:"Receipt",invoice:"Supplier invoice",ordered:"ordered"};
 const lineNo=line.lineNo||String(1+Math.max(0,...(summary?.lines??[]).map(l=>l.lineNo)));
 const lineReady=!!line.description.trim()&&isWhole(line.quantity)&&isWhole(line.unitPrice)&&isWhole(lineNo);
 const blank={received:"",accepted:"",condition:"GOOD"};
 const grnRow=(n:number)=>grn[n]??blank;
 const setRow=(n:number,patch:Partial<typeof blank>)=>setGrn(o=>({...o,[n]:{...(o[n]??blank),...patch}}));
 const filled=(summary?.lines??[]).filter(l=>grnRow(l.lineNo).received.trim()!=="");
 const grnReady=!!receiptRef.trim()&&filled.length>0&&filled.every(l=>isWhole(grnRow(l.lineNo).received)&&isWhole(grnRow(l.lineNo).accepted));
 return <section className={styles.opsPanel} aria-labelledby="m21-procurement-heading">
  <h4 id="m21-procurement-heading">{t("proc.evidence")}</h4>
  <p role="status" aria-live="polite" className={styles.caption}>{notice}</p>
  <FormError message={error}/>
  {!summary?(failure?<UnreadList failure={failure} reading={false}/>:<p className={styles.caption}>{t("proc.loading")}</p>):<>
   <p className={styles.caption}>{t("proc.summary",{ordered:money(summary.orderedMinor,houseCurrency,lang,unit),accepted:money(summary.acceptedMinor,houseCurrency,lang,unit),agree:summary.threeWayAgrees||summary.withinTolerance?t("common.yes"):t("common.no"),finance:stateLabel(summary.externalFinance,lang).toLowerCase()})}</p>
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
   {screenId==="M21-S02"&&status==="DRAFT"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!lineReady)return;run(async()=>{
     await call(base+"/lines",{method:"POST",body:{commandId:uuidV4(),lines:[{lineNo:whole(lineNo),
      description:line.description.trim(),quantity:whole(line.quantity),unitPriceMinor:whole(line.unitPrice)}]}});
     setLine({lineNo:"",description:"",quantity:"1",unitPrice:""});
    },t("proc.lineRecorded"));}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={L.newLine} columns={2}>
     <Field label={t("proc.description")} lang={lang} required wide><input value={line.description} maxLength={240} onChange={e=>setLine(o=>({...o,description:e.target.value}))}/></Field>
     <Field label={t("proc.lineNumber")} lang={lang} required><input value={lineNo} inputMode="numeric" onChange={e=>setLine(o=>({...o,lineNo:e.target.value}))}/></Field>
     <Field label={t("proc.quantity")} lang={lang} required><input value={line.quantity} inputMode="numeric" onChange={e=>setLine(o=>({...o,quantity:e.target.value}))}/></Field>
     <Field label={t("proc.unitPriceMinor")} lang={lang} required><input value={line.unitPrice} inputMode="numeric" onChange={e=>setLine(o=>({...o,unitPrice:e.target.value}))}/></Field>
    </FormSection>
    <FormActions primary={t("proc.addLine")} icon={<FilePlus size={20} aria-hidden="true"/>} busy={busy} disabled={!lineReady}/>
   </form>}
   {screenId==="M21-S04"&&["ORDERED","RECEIVED","MATCHED","CLOSED"].includes(status)&&
    <button type="button" className={actions.secondary} disabled={busy} onClick={()=>run(async()=>{setDoc(await call<Record<string,unknown>>(base+"/documents/purchase-order"));},t("proc.poLoaded"))}>
     <FileText size={20} aria-hidden="true"/> {t("proc.showPo")}</button>}
   {screenId==="M21-S05"&&status==="ORDERED"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!grnReady)return;run(async()=>{
     await call(base+"/receipts",{method:"POST",body:{commandId:uuidV4(),receiptRef:receiptRef.trim(),
      lines:filled.map(l=>{const g=grnRow(l.lineNo);return {lineNo:l.lineNo,quantityReceived:whole(g.received),quantityAccepted:whole(g.accepted),condition:g.condition};})}});
     setReceiptRef("");setGrn({});
    },t("proc.grnRecorded"));}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={L.receipt}>
     <Field label={t("proc.receiptReference")} lang={lang} required><input value={receiptRef} onChange={e=>setReceiptRef(e.target.value)} maxLength={160}/></Field>
    </FormSection>
    {summary.lines.map(l=><FormSection key={l.lineNo} legend={l.lineNo+" · "+l.description+" ("+L.ordered+" "+l.quantity+")"} columns={2}>
     <Field label={t("proc.qtyReceived")} lang={lang}><input value={grnRow(l.lineNo).received} inputMode="numeric" onChange={e=>setRow(l.lineNo,{received:e.target.value})}/></Field>
     <Field label={t("proc.qtyAccepted")} lang={lang}><input value={grnRow(l.lineNo).accepted} inputMode="numeric" onChange={e=>setRow(l.lineNo,{accepted:e.target.value})}/></Field>
     <Field label={t("proc.condition")} lang={lang}><select value={grnRow(l.lineNo).condition} onChange={e=>setRow(l.lineNo,{condition:e.target.value})}>
      {CONDITIONS.map(c=><option key={c} value={c}>{codeLabel(t,c)}</option>)}</select></Field>
    </FormSection>)}
    <FormActions primary={t("proc.recordGrn")} icon={<PackageCheck size={20} aria-hidden="true"/>} busy={busy} disabled={!grnReady}/>
   </form>}
   {screenId==="M21-S05"&&status==="RECEIVED"&&!summary.invoice&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();run(async()=>{
     await call(base+"/invoice",{method:"POST",body:{commandId:uuidV4(),invoiceRef:invoice.invoiceRef.trim(),
      amountMinor:whole(invoice.amount),currency:invoiceCurrency}});
    },t("proc.invRecorded"));}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={L.invoice} columns={2}>
     <Field label={t("proc.invoiceReference")} lang={lang} required wide><input value={invoice.invoiceRef} onChange={e=>setInvoice(o=>({...o,invoiceRef:e.target.value}))} maxLength={160}/></Field>
     <Field label={t("proc.invoiceAmount")} lang={lang} required><input value={invoice.amount} inputMode="numeric" onChange={e=>setInvoice(o=>({...o,amount:e.target.value}))}/></Field>
     <Field label={t("proc.currency")} lang={lang} required><input value={invoiceCurrency} onChange={e=>setInvoice(o=>({...o,currency:e.target.value.toUpperCase()}))} maxLength={3}/></Field>
    </FormSection>
    <FormActions primary={t("proc.recordInvoice")} icon={<Receipt size={20} aria-hidden="true"/>} busy={busy} disabled={!invoice.invoiceRef.trim()||!isWhole(invoice.amount)||!/^[A-Z]{3}$/.test(invoiceCurrency)}/>
   </form>}
   {screenId==="M21-S05"&&summary.receipts.length>0&&<div className={styles.opsActions}>
    {Array.from(new Set(summary.receipts.map(r=>r.receipt_ref))).map(ref=>
     <button type="button" className={actions.secondary} key={ref} disabled={busy} onClick={()=>run(async()=>{setDoc(await call<Record<string,unknown>>(
      "M21/procurement/"+itemId+"/goods-receipt-document/"+encodeURIComponent(ref)));},t("proc.grnLoaded"))}>
      <FileText size={20} aria-hidden="true"/> {t("proc.showGrn",{ref})}</button>)}
   </div>}
   {doc&&<div role="region" aria-label={t("proc.printModel")} className={styles.opsTableWrap}>
    <p className={styles.caption}>{t("proc.docCaption",{en:String(doc.titleEn),fr:String(doc.titleFr)})}</p>
    <StructuredRecord value={named(doc,names)} lang={lang}/>
    <button type="button" className={actions.secondary} onClick={()=>setDoc(null)}><X size={20} aria-hidden="true"/> {t("common.close")}</button>
   </div>}
  </>}
 </section>;
}
