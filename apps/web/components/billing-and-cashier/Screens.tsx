"use client";
import {announceQueueChanged,onQueueChanged} from "../../lib/billing-and-cashier/queue-events";
import {RecordLink} from "../record-detail/RecordDetail";
import {DETAIL_TEXT} from "../record-detail/record-detail-text";
import {recordPath} from "../record-detail/detail-routes.mjs";
import {FormActions} from "../dashboards/kit/Form";
import {FacilityDateTimeInput} from "../dashboards/kit";
import {BedDouble,CalendarDays,FolderPlus,Plus,Tags,Ban,Banknote,BellRing,Check,ChevronLeft,ChevronRight,CircleCheck,Clock,Eye,FileCheck,Flag,Inbox,Lock,Percent,Printer,Search,Send,ShieldCheck,Trash2,Undo2,X} from "lucide-react";
import {useEffect,useMemo,useRef,useState} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {call,newKey,UUID_RE} from "../../lib/billing-and-cashier/client";
import type {Failure,Result} from "../../lib/billing-and-cashier/client";
import {formatMinor,minorToMajorInput} from "../../lib/billing-and-cashier/format";
import {decimalsFor} from "../../lib/billing-and-cashier/amount";
import {EncounterPicker,PatientPicker,TriageCasePicker} from "../shared-pickers/pickers";
import {OfferedOperationsPicker} from "../content/OfferedOperationsPicker";
import {buildConfigBody,CONFIG_FIELDS} from "../../lib/billing-and-cashier/i18n";
import {PrintPreview,type PrintedDoc} from "./PrintPreview";
import {ModuleSettingsPanel} from "../settings/ModuleSettingsPanel";
import {DetailPanel} from "../ui/DetailPanel";
import drawn from "./drawn.module.css";
import {useFacilityProfile} from "../../lib/facility-profile";
import {AccountsInsight,ChargesInsight,InvoicesInsight,PriceInsight,ReceiptsInsight,ShiftInsight} from "./DrawnInsights";
import {DBars,DCard,DFilter,DGrid,DLines,DNote,DPager,DShortcuts,DTabs,HeadActions,LoadMore,StatePill,Who,useMinor,type Point} from "./DrawnKit";
/** Accounts and invoices are read a page at a time (newest first); "Load more" asks for the next larger page, up to the service's largest page (BillingService.limit). */
const LIST_PAGE=50,MAX_LIST_PAGE=200;
/** Words of the drawn page bodies: the "dw." keys of the billing dictionary (lib/billing-and-cashier/i18n.ts), English and French. */
const useDrawnWords=()=>{const {t}=useBilling();return useMemo(()=>new Proxy({} as Record<string,string>,{get:(_o,k)=>t("dw."+String(k))}),[t]);};
import {AmountField,Badge,Confirm,Empty,FailureView,Field,Loading,Money,styles,useAmount,useBilling,useBillingFlow,useLoad,useOptionLabel,When} from "./ui";

/** A row as the billing service returns it: the fields this screen reads, by name. Any other field stays unknown until it is checked. */
type Row={
 [key:string]:unknown;
 accountId:string;allocationId:string;basisRef:string;bedCode:string;cashierLabel:string;chargeCode:string;chargeId:string;code:string;
 coverageId:string;currency:string;description:string;dueDate:string;externalRef:string;invoiceId:string;invoiceNumber:string;latestCareLabel:string;
 openedAt:string;orderSummary:string;patientName:string;patientRef:string;payerRef:string;paymentId:string;reason:string;receiptNumber:string;
 refundId:string;shiftId:string;sourceCode:string;sourceKind:string;sourceLabel:string;sourceRef:string;status:string;tenderCode:string;
 wardCode:string;
 amountMinor:number;balanceAfterMinor:number;billedDueMinor:number;changeMinor:number;chargedMinor:number;confirmedMinor:number;depositsHeldMinor:number;discountRequestedMinor:number;
 expectedCashMinor:number;insuredMinor:number;limitMinor:number;lineNo:number;netMinor:number;netPayableMinor:number;obligationMinor:number;patientDueMinor:number;
 payerAllocatedMinor:number;quantity:number;subtotalMinor:number;taxMinor:number;totalMinor:number;unbilledWipMinor:number;unitPriceMinor:number;varianceMinor:number;
 version:number;
 canClose:boolean;canSubmit:boolean;dischargeProposed:boolean;disputeOpen:boolean;isAdmitted:boolean;mine:boolean;
 primary:Row;
 allocations:Row[];charges:Row[];coverages:Row[];invoices:Row[];lines:Row[];unverifiedPayments:Row[];
};

/**
 * One in-flight server action at a time. The idempotency key belongs to the intent, not to the click: the client gives the
 * same key to the same address and inputs until the server confirms it, so a retry after a lost response is the same command,
 * changed inputs or another row get a new key, and a confirmed action is never reused.
 */
function useAction(){
 const [busy,setBusy]=useState(false);
 const [failure,setFailure]=useState<Failure|null>(null);
 const [done,setDone]=useState("");
 const {t}=useBilling();
 async function run<T>(fn:()=>Promise<Result<T>>,ok?:(d:T)=>void){
  if(busy)return;setBusy(true);setFailure(null);setDone("");
  const r=await fn();setBusy(false);
  if(!r.ok){setFailure(r);return;}
  setDone(t("common.saved"));ok?.(r.data);
 }
 const fresh=()=>{setFailure(null);setDone("");};
 return {busy,failure,done,run,fresh};
}
function Status({a,retry}:{a:ReturnType<typeof useAction>;retry?:()=>void}){
 return <div aria-live="polite">{a.failure&&<FailureView failure={a.failure} onRetry={retry}/>}{a.done&&<p role="status" className={styles.notice}>{a.done}</p>}</div>;
}
/** Plain notes shown under a field: what is still missing (hint) or what is wrong with a reference (error). The rules themselves stay with each form. */
function useNotes(){
 const {t}=useBilling();
 return {
  need:(v:string)=>v.trim()===""?t("field.required"):undefined,
  empty:(v:string)=>v===""?t("field.required"):undefined,
  pick:(v:string)=>v===""?t("field.choose"):undefined,
  badRef:(v:string)=>v!==""&&!UUID_RE.test(v)?t("field.reference"):null
 };
}
function Listing({load,empty,children}:{load:{loading:boolean;failure?:Failure;data?:unknown;reload:()=>void};empty:boolean;children:React.ReactNode}){
 if(load.loading&&!load.data)return <Loading/>;
 if(load.failure)return <FailureView failure={load.failure} onRetry={load.reload}/>;
 if(empty)return <Empty/>;
 return <>{children}</>;
}

/** A hospital with one approved currency never has to pick it: the hospital's own currency list decides, nothing is assumed here. */
function useOnlyCurrency(active:Row[],cur:string,setCur:(code:string)=>void){
 const only=active.length===1?String(active[0].code):"";
 useEffect(()=>{if(only&&!cur)setCur(only);},[only,cur,setCur]);
}
/** The shared pickers have their own search button and inputs: Enter inside them must not submit the surrounding billing form. */
function Picker({children}:{children:React.ReactNode}){
 return <div className={styles.picker} onKeyDown={e=>{if(e.key==="Enter"&&e.target instanceof HTMLInputElement)e.preventDefault();}}>{children}</div>;
}
/** One confirmed payment as a cashier recognises it: receipt number, tender and amount. */
function usePaymentLabel(){
 const {lang,digits,currencyName}=useBilling();
 return (p:Row)=>{const d=decimalsFor(digits,p.currency);return `#${p.receiptNumber} · ${p.tenderCode}${d===null?"":" · "+formatMinor(p.amountMinor,d,currencyName(p.currency),lang)}`;};
}

/* ------------------------------------------------------------------ S01 billing account */
export function S01(){
 const {t,lang}=useBilling();const act=useAction();const printAct=useAction();const n=useNotes();const flow=useBillingFlow();
 const [status,setStatus]=useState("OPEN");const [sel,setSel]=useState("");const [q,setQ]=useState("");
 const [patient,setPatient]=useState("");const [enc,setEnc]=useState("");const [visit,setVisit]=useState("");const [cur,setCur]=useState("");
 const [dlg,setDlg]=useState<""|"draft"|"close">("");
 // The account opens in front of the list only from its row Open button; a row's draft-invoice shortcut keeps the list in view.
 const [shown,setShown]=useState(false);
 const [statementDoc,setStatementDoc]=useState<PrintedDoc|null>(null);
 const [statementTitle,setStatementTitle]=useState("");
 // The service filters by state (the drawn chips) and returns the newest accounts first, a page at a time; "Load more" asks for a larger page.
 const [accLimit,setAccLimit]=useState(LIST_PAGE);
 useEffect(()=>setAccLimit(LIST_PAGE),[status]);
 const accounts=useLoad<Row[]>(s=>call("GET","accounts",{signal:s,query:{status:status||undefined,limit:accLimit}}),[status,accLimit,act.done,printAct.done]);
 const dw=useDrawnWords();const [openForm,setOpenForm]=useState(false);
 const debtLoad=useLoad<{items?:Row[];total?:number;summary?:Row}>(s=>call("GET","worklists/patient-debt",{signal:s,query:{kind:"ALL",limit:200}}),[status,act.done,printAct.done]);
 useAutoRefresh(()=>{accounts.reload();debtLoad.reload();},!act.busy&&!printAct.busy&&!dlg);
 const currencies=useLoad<Row[]>(s=>call("GET","config/currencies",{signal:s}),[]);
 const detail=useLoad<Row>(s=>sel?call("GET","accounts/"+sel,{signal:s}):Promise.resolve({ok:true as const,status:200,data:{} as Row}),[sel,act.done,printAct.done]);
 const active=(currencies.data??[]).filter(c=>c.status==="ACTIVE");
 useOnlyCurrency(active,cur,setCur);
 const patientName=usePatientNames((accounts.data??[]).map(a=>a.patientRef));
 const debtByAccount=useMemo(()=>{
  const map=new Map<string,Row>();
  for(const row of (debtLoad.data?.items??[])){
   if(row.accountId)map.set(String(row.accountId),row);
  }
  return map;
 },[debtLoad.data]);
 const filteredAccounts=useMemo(()=>{
  const term=q.trim().toLowerCase();
  const rows=accounts.data??[];
  if(!term)return rows;
  return rows.filter(a=>`${patientName(a.patientRef)} ${a.accountId}`.toLowerCase().includes(term));
 },[accounts.data,q,patientName]);
 const reason=!UUID_RE.test(patient)||(enc!==""&&!UUID_RE.test(enc))||(visit!==""&&!UUID_RE.test(visit))||!cur?t("state.invalid",{code:"input"}):null;
 const selectedDebt=sel?debtByAccount.get(sel):undefined;
 return <>
  {/* The drawn head actions of Patient accounts: Open account (opens the form) and Charge ward days (the folios, where bed days are charged). */}
  <HeadActions><button type="button" className="button-primary" aria-expanded={openForm} onClick={()=>setOpenForm(v=>!v)}><FolderPlus aria-hidden="true"/>{openForm?dw.closeForm:dw.openAccount}</button>
   <button type="button" className="button-secondary" onClick={()=>flow.go("folios")}><BedDouble aria-hidden="true"/>{dw.chargeWardDays}</button></HeadActions>
  {!openForm&&<Status a={act}/>}
  <section className={styles.panel} aria-labelledby="s01-list">
   <div className={styles.toolbar}>
    <div>
     <div className={styles.queueHeading}>
      <h2 id="s01-list">{t("s01.list")}</h2>
      {Number(debtLoad.data?.summary?.admittedCount??0)>0&&<span className={styles.liveChip}>{t("s04.liveSync")} · {Number(debtLoad.data?.summary?.admittedCount??0)} {t("folios.admitted")}</span>}
     </div>
     <p className={styles.hint}>{t("folios.dischargeModuleSub")}</p>
    </div>
    <div className={styles.row}>
     <button type="button" className={styles.btn} onClick={()=>flow.go("folios")}>{t("folios.openFolios")} ({Number(debtLoad.data?.summary?.admittedCount??debtLoad.data?.total??0)})</button>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>flow.go("S04")}><Banknote aria-hidden="true"/>{t("tab.S04")} ({flow.queueTotal})</button>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>flow.go("ledger")}>{t("tab.ledger")}</button>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>flow.go("expenses")}>{t("tab.expenses")}</button>
    </div>
   </div>
   <DFilter label={t("s01.list")} query={q} onQuery={setQ} shown={filteredAccounts.length} total={(accounts.data??[]).length} chip={status} onChip={setStatus}
    chips={[{key:"OPEN",label:dw.open},{key:"CLOSED",label:dw.closed},{key:"",label:dw.all}]}/>
   {!shown&&<PrintPreview doc={statementDoc} title={statementTitle||t("s01.statement")} onClose={()=>setStatementDoc(null)}/>}
   {!shown&&<Status a={printAct}/>}
   <Listing load={accounts} empty={filteredAccounts.length===0}>
    <div className="list-rows-wrap"><table className="list-rows"><caption className={styles.hint}>{t("s01.list")}</caption>
     <thead><tr>
      <th scope="col">{t("common.patient")}</th>
      <th scope="col">{t("common.status")}</th>
      <th scope="col" className={styles.num}>{t("s01.charged")}</th>
      <th scope="col" className={styles.num}>{t("s01.unbilledWip")}</th>
      <th scope="col" className={styles.num}>{t("folios.billedDue")}</th>
      <th scope="col" className={styles.num}>{t("folios.outstandingDebt")}</th>
      <th scope="col">{t("clr.title")}</th>
      <th scope="col">{t("common.actions")}</th>
     </tr></thead>
     <tbody>{filteredAccounts.map(a=>{
      const d=debtByAccount.get(String(a.accountId));
      const unbilledWip=Number(d?.unbilledWipMinor??0);
      const billedDue=Number(d?.billedDueMinor??0);
      const outstandingDebt=Number(d?.outstandingDebtMinor??(unbilledWip+billedDue));
      const isCleared=d?Boolean(d.cleared):(billedDue===0&&unbilledWip===0);
      const bd=(d?.chargeBreakdown&&typeof d.chargeBreakdown==="object")?(d.chargeBreakdown as Record<string,number>):{};
      return <tr key={a.accountId}>
       <td data-label={t("common.patient")} data-primary="">
        <Who name={String(d?.patientName||patientName(a.patientRef))} sub={d?.isAdmitted?[d.wardCode,d.bedCode].filter(Boolean).join(" · ")+(d.latestCareLabel?" · "+String(d.latestCareLabel):""):undefined}/>
       </td>
       <td data-label={t("common.status")}><Badge status={a.status}/></td>
       <td className={styles.num} data-label={t("s01.charged")}><Money minor={a.chargedMinor} currency={a.currency}/></td>
       <td className={styles.num} data-label={t("s01.unbilledWip")}>
        <Money minor={unbilledWip} currency={a.currency}/>
        {unbilledWip>0&&<div className={styles.hint}>Bed: <Money minor={bd.BED_DAY??0} currency={a.currency}/> · eMAR: <Money minor={bd.EMAR_DOSE??0} currency={a.currency}/> · Lab: <Money minor={bd.LAB_TEST??0} currency={a.currency}/></div>}
       </td>
       <td className={styles.num} data-label={t("folios.billedDue")}><Money minor={billedDue} currency={a.currency}/></td>
       <td className={styles.num} data-label={t("folios.outstandingDebt")}>
        <strong><Money minor={outstandingDebt} currency={a.currency}/></strong>
        <div className={styles.hint}>4181 + 4111</div>
       </td>
       <td data-label={t("clr.title")}>
        <span className={`${styles.badge} ${isCleared?styles.ok:styles.warn}`}>{isCleared?t("folios.cleared"):t("folios.uncleared")}</span>
       </td>
       <td data-label={t("common.actions")}><div className={styles.row}>
        <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} aria-haspopup="dialog" onClick={()=>{setSel(a.accountId);setShown(true);}}><Eye aria-hidden="true"/>{t("s01.detail")}</button>
        <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={printAct.busy} onClick={()=>void printAct.run(()=>call<PrintedDoc>("POST","print/accounts/"+a.accountId+"/preview-summary",{body:{locale:lang}}),doc=>{setStatementTitle(t("folios.previewSummary"));setStatementDoc(doc);})}><Printer aria-hidden="true"/>{t("folios.previewSummary")}</button>
        {isCleared?(
         <button type="button" className={styles.btn} disabled={printAct.busy} onClick={()=>void printAct.run(()=>call<PrintedDoc>("POST","print/accounts/"+a.accountId+"/discharge-receipt",{body:{locale:lang}}),doc=>{setStatementTitle(t("folios.dischargeReceipt"));setStatementDoc(doc);})}><ShieldCheck aria-hidden="true"/>{t("folios.dischargeReceipt")}</button>
        ):billedDue>0?(
         <button type="button" className={styles.btn} onClick={()=>flow.go("S04")}><Banknote aria-hidden="true"/>{t("s04.choose")}</button>
        ):unbilledWip>0&&a.status==="OPEN"?<>
         <button type="button" className={styles.btn} disabled={act.busy} onClick={()=>void act.run(()=>call("POST",`folios/${a.accountId}/interim-bill`,{body:{}}),()=>{accounts.reload();debtLoad.reload();flow.refreshQueue();})}><FileCheck aria-hidden="true"/>{t("folios.settleInterim")}</button>
         <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={act.busy} onClick={()=>{act.fresh();setSel(a.accountId);setDlg("draft");}}><FileCheck aria-hidden="true"/>{t("folios.draftInvoice")}</button>
        </>:null}
        {a.status==="OPEN"&&<button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>flow.go("S02",{invoiceId:a.accountId})}>{t("s02.title")}</button>}
       </div></td>
      </tr>;
     })}</tbody></table></div>
   </Listing>
   {/* A full page means there may be older accounts: the next read asks for more (the service's largest page is MAX_LIST_PAGE). */}
   {(accounts.data??[]).length>=accLimit&&(accLimit<MAX_LIST_PAGE?<LoadMore busy={accounts.loading} onClick={()=>setAccLimit(l=>Math.min(MAX_LIST_PAGE,l+LIST_PAGE))}/>:<p className={`${styles.notice} ${styles.noticeWarn}`}>{dw.olderNeedPaging}</p>)}
  </section>
  <DetailPanel open={shown&&!!sel} onClose={()=>setShown(false)} title={t("s01.detail")} closeLabel={lang==="fr"?"Fermer":"Close"} wide>
  {sel&&<section aria-label={t("s01.detail")}>
   <PrintPreview doc={statementDoc} title={statementTitle||t("s01.statement")} onClose={()=>setStatementDoc(null)}/>
   <Listing load={detail} empty={!detail.data?.accountId}>
    <div className={styles.toolbar}>
     <p className={styles.hint}>{detail.data?.currency} · <Badge status={detail.data?.status??""}/> · {t("s01.charged")}: <Money minor={detail.data?.chargedMinor??0} currency={detail.data?.currency??""}/> · {t("s01.unbilledWip")}: <Money minor={Number(selectedDebt?.unbilledWipMinor??0)} currency={detail.data?.currency??""}/> · {t("folios.outstandingDebt")}: <strong><Money minor={Number(selectedDebt?.outstandingDebtMinor??((detail.data?.invoices??[]).reduce((s:number,i:Row)=>i.status==="CANCELLED"?s:s+Number(i.patientDueMinor??0),0)))} currency={detail.data?.currency??""}/></strong></p>
     <div className={styles.row}>
      <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={printAct.busy} onClick={()=>void printAct.run(()=>call<PrintedDoc>("POST","print/statements",{body:{accountId:sel,locale:lang}}),d=>{setStatementTitle(t("s01.statement"));setStatementDoc(d);})}><Printer aria-hidden="true"/>{t("s01.statement")}</button>
      <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={printAct.busy} onClick={()=>void printAct.run(()=>call<PrintedDoc>("POST","print/charge-requests",{body:{accountId:sel,locale:lang}}),d=>{setStatementTitle(t("print.chargeRequest"));setStatementDoc(d);})}><Printer aria-hidden="true"/>{t("print.chargeRequest")}</button>
      <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={printAct.busy} onClick={()=>void printAct.run(()=>call<PrintedDoc>("POST","print/accounts/"+sel+"/preview-summary",{body:{locale:lang}}),d=>{setStatementTitle(t("folios.previewSummary"));setStatementDoc(d);})}><Printer aria-hidden="true"/>{t("folios.previewSummary")}</button>
      <button type="button" className={styles.btn} onClick={()=>void printAct.run(()=>call<PrintedDoc>("POST","print/accounts/"+sel+"/discharge-receipt",{body:{locale:lang}}),d=>{setStatementTitle(t("folios.dischargeReceipt"));setStatementDoc(d);})} disabled={printAct.busy||Number(selectedDebt?.billedDueMinor??0)>0||Number(selectedDebt?.unbilledWipMinor??0)>0}><ShieldCheck aria-hidden="true"/>{t("folios.dischargeReceipt")}</button>
     </div>
    </div>
    <ChargeTable rows={detail.data?.charges??[]} currency={detail.data?.currency??""}/>
    <h3>{t("s03.list")}</h3>
    <InvoiceTable rows={detail.data?.invoices??[]}/>
    <div className={styles.row}>
     <button type="button" className={styles.btn} disabled={detail.data?.status!=="OPEN"} onClick={()=>setDlg("draft")}><FileCheck aria-hidden="true"/>{t("s01.review")}</button>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={detail.data?.status!=="OPEN"} onClick={()=>setDlg("close")}><Lock aria-hidden="true"/>{t("s01.close")}</button></div>
   </Listing>
   <Status a={act}/><Status a={printAct}/>
  </section>}
  {sel&&<Clearance key={sel} account={sel} patient={String(detail.data?.patientRef??"")} open={detail.data?.status==="OPEN"}/>}
  </DetailPanel>
  {/* "Open account" opens this form, as drawn. */}
  {openForm&&<>
  <section className={styles.panel} aria-labelledby="s01-open"><h2 id="s01-open">{t("s01.open")}</h2>
   {currencies.loading?<Loading/>:currencies.failure?<FailureView failure={currencies.failure} onRetry={currencies.reload}/>:active.length===0?<p className={`${styles.notice} ${styles.noticeWarn}`}>{t("need.currency")}</p>:
   <form className={styles.grid} onSubmit={e=>{e.preventDefault();if(reason)return;void act.run(()=>call("POST","accounts",{body:{patientRef:patient,encounterRef:enc||undefined,visitRef:visit||undefined,currency:cur}}),()=>{setPatient("");setEnc("");setVisit("");});}}>
    <Picker><PatientPicker id="s01-p" lang={lang} label={t("s04.patient")} value={patient} onChange={v=>{setPatient(v);setEnc("");setVisit("");act.fresh();}}/></Picker>
    <Picker><EncounterPicker id="s01-e" lang={lang} label={t("s01.encounter")} patient={patient} value={enc} onChange={v=>{setEnc(v);act.fresh();}}/></Picker>
    <CaseChoice id="s01-v" patient={patient} value={visit} onChange={v=>{setVisit(v);act.fresh();}}/>
    <Field id="s01-c" label={t("common.currency")} hint={n.pick(cur)}><select id="s01-c" className={styles.input} value={cur} onChange={e=>{setCur(e.target.value);act.fresh();}} required>
     <option value="">{t("common.select")}</option>{active.map(c=><option key={c.code} value={c.code}>{c.code}</option>)}</select></Field>
    <FormActions primary={act.busy?t("common.working"):t("s01.open")} disabled={!!reason||act.busy} busy={act.busy} busyLabel={t("common.working")} primaryClassName={styles.btn}/>
   </form>}
   <Status a={act}/>
  </section>
  </>}
  <Confirm open={dlg==="draft"} title={t("s01.review")} body={t("s01.reviewBody")} confirmLabel={t("common.confirm")} busy={act.busy} onCancel={()=>setDlg("")}
   onConfirm={()=>void act.run(()=>call("POST","accounts/"+sel+"/invoices"),()=>setDlg(""))}/>
  <Confirm open={dlg==="close"} title={t("s01.close")} body={t("s01.closeBody")} confirmLabel={t("s01.close")} danger busy={act.busy} onCancel={()=>setDlg("")}
   onConfirm={()=>void act.run(()=>call("POST","accounts/"+sel+"/close"),()=>setDlg(""))}/>
  {/* The drawn charts of this page (DrawnInsights.tsx). */}<AccountsInsight/>
 </>;
}
/** Decision 1: the routine payment state of one account. It informs the routine queue only; emergency care never waits for it and the debt stays. */
function Clearance({account,patient,open}:{account:string;patient:string;open:boolean}){
 const {t,lang}=useBilling();const act=useAction();const n=useNotes();
 const [visit,setVisit]=useState("");const [kind,setKind]=useState("CREDIT");const [limit,setLimit]=useState("");const [basis,setBasis]=useState("");const [until,setUntil]=useState("");
 const [dlg,setDlg]=useState<{kind:"APPROVE"|"REJECT"|"REVOKE"|"VERIFY";id:string;version?:number}|null>(null);const [note,setNote]=useState("");
 const load=useLoad<Row>(s=>call("GET","accounts/"+account+"/clearance",{signal:s}),[account,act.done]);
 const d=load.data??({} as Row);const cur=String(d.currency??"");
 // The credit limit is converted only with the decimal places of the account's currency from the hospital's currency list; when they are not known nothing is sent.
 const lim=useAmount(limit,cur);const minor=lim.minor;
 const bad=basis.trim()===""||!until||(kind==="CREDIT"&&(minor===null||minor<=0));
 const ask=(k:"APPROVE"|"REJECT"|"REVOKE"|"VERIFY",id:string,version?:number)=>{setNote("");act.fresh();setDlg({kind:k,id,version});};
 const confirm=()=>{const x=dlg!;const n=note.trim();
  const [path,body]:[string,Record<string,unknown>]=x.kind==="VERIFY"?["payments/"+x.id+"/verification",{evidenceRef:n}]:x.kind==="REVOKE"?["coverages/"+x.id+"/revoke",{reason:n,expectedVersion:x.version}]:["coverages/"+x.id+"/decision",{decision:x.kind,note:n||undefined,expectedVersion:x.version}];
  void act.run(()=>call("POST",path,{body}),()=>setDlg(null));};
 return <section className={styles.panel} aria-labelledby="s01-cl"><h2 id="s01-cl">{t("clr.title")}</h2>
  <p className={styles.hint}>{t("clr.note")}</p>
  <Listing load={load} empty={!d.state}>
   <p className={`${styles.notice} ${d.cleared?"":styles.noticeWarn}`} role="status"><strong>{d.cleared?t("clr.cleared"):t("clr.notCleared")}</strong> · {t("clr.state."+d.state)}</p>
   <p>{t("common.total")}: <Money minor={d.obligationMinor??0} currency={cur}/> · {t("s01.unbilledWip")}: <Money minor={d.unbilledWipMinor??0} currency={cur}/> · {t("clr.confirmed")}: <Money minor={d.confirmedMinor??0} currency={cur}/> · {t("clr.insured")}: <Money minor={d.insuredMinor??0} currency={cur}/> · {t("s01.depositsHeld")}: <Money minor={d.depositsHeldMinor??0} currency={cur}/> · {t("s01.netPayable")}: <strong><Money minor={d.netPayableMinor??d.outstandingMinor??0} currency={cur}/></strong></p>
   {d.visitRef?<p className={styles.hint}>{t("clr.linked")}</p>:open&&<form className={styles.grid} onSubmit={e=>{e.preventDefault();if(UUID_RE.test(visit))void act.run(()=>call("POST","accounts/"+account+"/visit",{body:{visitRef:visit}}),()=>setVisit(""));}}>
    <CaseChoice id="clr-v" patient={patient} value={visit} onChange={v=>{setVisit(v);act.fresh();}}/>
    <FormActions primary={t("clr.link")} disabled={!UUID_RE.test(visit)||act.busy} busy={act.busy} busyLabel={t("common.working")} primaryClassName={styles.btn}/></form>}
   {(d.unverifiedPayments??[]).length>0&&<><h3>{t("clr.toVerify")}</h3><ul>{(d.unverifiedPayments as Row[]).map(p=><li key={p.paymentId}>#{p.receiptNumber} · {p.tenderCode} · <Money minor={p.amountMinor} currency={cur}/> · {p.externalRef??"—"} <button type="button" className={styles.btn} onClick={()=>ask("VERIFY",p.paymentId)}><ShieldCheck aria-hidden="true"/>{t("clr.verify")}</button></li>)}</ul></>}
   <h3>{t("clr.coverages")}</h3>
   {(d.coverages??[]).length===0?<Empty/>:<ul>{(d.coverages as Row[]).map(c=><li key={c.coverageId}>{t("clr.kind."+c.kind)} {c.limitMinor!=null&&<Money minor={c.limitMinor} currency={cur}/>} · <Badge status={c.status}/> · {c.basisRef} · {t("clr.until")} <When value={c.validUntil}/>{" "}
    {c.status==="REQUESTED"&&<><button type="button" className={styles.btn} onClick={()=>ask("APPROVE",c.coverageId,c.version)}><Check aria-hidden="true"/>{t("s06.approve")}</button> <button type="button" className={`${styles.btn} ${styles.btnDanger}`} onClick={()=>ask("REJECT",c.coverageId,c.version)}><X aria-hidden="true"/>{t("s06.reject")}</button></>}
    {c.status==="APPROVED"&&<button type="button" className={`${styles.btn} ${styles.btnDanger}`} onClick={()=>ask("REVOKE",c.coverageId,c.version)}><Ban aria-hidden="true"/>{t("clr.revoke")}</button>}</li>)}</ul>}
   {open&&<form className={styles.grid} onSubmit={e=>{e.preventDefault();if(bad)return;void act.run(()=>call("POST","accounts/"+account+"/coverages",{body:{kind,limitMinor:kind==="CREDIT"?minor:undefined,basisRef:basis.trim(),validUntil:new Date(until).toISOString()}}),()=>{setLimit("");setBasis("");setUntil("");});}}>
    <Field id="clr-k" label={t("clr.kind")}><select id="clr-k" className={styles.input} value={kind} onChange={e=>{setKind(e.target.value);act.fresh();}}><option value="CREDIT">{t("clr.kind.CREDIT")}</option><option value="EXEMPTION">{t("clr.kind.EXEMPTION")}</option></select></Field>
    {kind==="CREDIT"&&<AmountField id="clr-l" label={`${t("clr.limit")} ${cur}`.trim()} value={limit} onChange={v=>{setLimit(v);act.fresh();}} amount={lim} error={minor!==null&&minor<=0?t("amount.positive"):null}/>}
    <Field id="clr-b" label={t("clr.basis")} hint={n.need(basis)}><input id="clr-b" className={styles.input} value={basis} maxLength={160} onChange={e=>{setBasis(e.target.value);act.fresh();}} required/></Field>
    <FacilityDateTimeInput id="clr-u" mode="iso" label={t("clr.until")} lang={lang} required value={until} onChange={v=>{setUntil(v);act.fresh();}}/>
    <FormActions primary={t("clr.request")} disabled={bad||act.busy} busy={act.busy} busyLabel={t("common.working")} primaryClassName={styles.btn}/></form>}
  </Listing>
  {!dlg&&<Status a={act}/>}
  <Confirm open={!!dlg} title={dlg?t("clr.do."+dlg.kind):""} body={t("clr.second")} confirmLabel={dlg?t("clr.do."+dlg.kind):""} danger={dlg?.kind==="REJECT"||dlg?.kind==="REVOKE"} busy={act.busy} disabled={dlg?.kind!=="APPROVE"&&dlg?.kind!=="REJECT"&&note.trim()===""} onCancel={()=>setDlg(null)} onConfirm={confirm}>
   <Field id="clr-n" label={dlg?.kind==="VERIFY"?t("clr.evidence"):t("common.reason")} hint={dlg&&dlg.kind!=="APPROVE"&&dlg.kind!=="REJECT"?n.need(note):undefined}><input id="clr-n" className={styles.input} value={note} maxLength={160} onChange={e=>setNote(e.target.value)}/></Field><Status a={act}/></Confirm>
 </section>;
}
/** The triage case of a billing account: chosen from the queue (only a case of the same patient is accepted). Roles without the queue can still enter the reference. */
function CaseChoice({id,patient,value,onChange}:{id:string;patient:string;value:string;onChange:(v:string)=>void}){
 const {t,lang}=useBilling();const n=useNotes();const [other,setOther]=useState(false);
 return <Picker>
  <TriageCasePicker id={id} lang={lang} label={t("s01.case")} value={value} onChange={row=>{const wrong=!!row&&!!patient&&row.patientId!==patient;setOther(wrong);onChange(row&&!wrong?row.caseId:"");}}/>
  {other&&<p role="alert" className={`${styles.notice} ${styles.noticeWarn}`}>{t("clr.otherPatient")}</p>}
  <details><summary>{t("clr.manual")}</summary>
   <Field id={id+"-ref"} label={t("s01.visit")} error={n.badRef(value)}><input id={id+"-ref"} className={styles.input} value={value} onChange={e=>{setOther(false);onChange(e.target.value);}} autoComplete="off"/></Field></details>
 </Picker>;
}
function ChargeTable({rows,currency}:{rows:Row[];currency:string}){
 const {t}=useBilling();
 if(rows.length===0)return <Empty/>;
 // As drawn (table.list-rows): every cell carries its label for the stacked phone layout.
 return <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{t("s02.charges")}</caption>
  <thead><tr><th scope="col">{t("s02.code")}</th><th scope="col" className={styles.num}>{t("s02.qty")}</th><th scope="col" className={styles.num}>{t("s02.net")}</th><th scope="col" className={styles.num}>{t("s02.tax")}</th><th scope="col">{t("common.status")}</th></tr></thead>
  <tbody>{rows.map(c=><tr key={c.chargeId}><td data-label={t("s02.code")} data-primary="">{c.chargeCode}</td><td className={styles.num} data-label={t("s02.qty")}>{c.quantity}</td><td className={styles.num} data-label={t("s02.net")}><Money minor={c.netMinor} currency={currency}/></td>
   <td className={styles.num} data-label={t("s02.tax")}><Money minor={c.taxMinor} currency={currency}/></td><td data-label={t("common.status")}><Badge status={c.status}/></td></tr>)}</tbody></table></div>;
}
function InvoiceTable({rows}:{rows:Row[]}){
 const {t}=useBilling();
 if(rows.length===0)return <Empty/>;
 return <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{t("s03.list")}</caption>
  <thead><tr><th scope="col">{t("s03.number")}</th><th scope="col">{t("common.status")}</th><th scope="col" className={styles.num}>{t("common.total")}</th><th scope="col" className={styles.num}>{t("common.balance")}</th></tr></thead>
  <tbody>{rows.map(i=><tr key={i.invoiceId}><td data-label={t("s03.number")} data-primary="">{i.invoiceNumber??"—"}</td><td data-label={t("common.status")}><Badge status={i.status}/></td>
   <td className={styles.num} data-label={t("common.total")}><Money minor={i.totalMinor} currency={i.currency}/></td><td className={styles.num} data-label={t("common.balance")}><Money minor={i.patientDueMinor-0} currency={i.currency}/></td></tr>)}</tbody></table></div>;
}

/* ------------------------------------------------------------------ S02 charge capture */
const SOURCE_KINDS=["CONSULTATION","LAB_TEST","IMAGING","DISPENSE","BED","REGISTRATION","OTHER"];
export function S02(){
 const {t,lang,digits,currencyName}=useBilling();const act=useAction();const rowAct=useAction();const n=useNotes();const opt=useOptionLabel();
 const {can,go}=useBillingFlow();
 const [acct,setAcct]=useState("");const [code,setCode]=useState("");const [qty,setQty]=useState("1");const [kind,setKind]=useState("CONSULTATION");const [ref,setRef]=useState("OPD-2026");const [notes,setNotes]=useState("");
 const [dlg,setDlg]=useState<{kind:"post"|"reverse"|"discount";id:string;version:number;currency:string}|null>(null);
 const [reason,setReason]=useState("");const [disc,setDisc]=useState("");const [basis,setBasis]=useState("");
 const accounts=useLoad<Row[]>(s=>call("GET","accounts",{signal:s,query:{status:"OPEN",limit:50}}),[]);
 const detail=useLoad<Row>(s=>acct?call("GET","accounts/"+acct,{signal:s}):Promise.resolve({ok:true as const,status:200,data:{} as Row}),[acct,act.done,rowAct.done]);
 const patientName=usePatientNames((accounts.data??[]).map(a=>a.patientRef));
 const codes=useLoad<Row[]>(s=>call("GET","config/charge-codes",{signal:s}),[]);
 const tariffs=useLoad<Row[]>(s=>call("GET","config/tariff-prices",{signal:s}),[]);
 const activeCodes=(codes.data??[]).filter(c=>c.status==="ACTIVE");
 const matchedTariff=(tariffs.data??[]).find(p=>(p.chargeCode===code||p.charge_code===code)&&p.status==="ACTIVE");
 const q=Number(qty);const qtyOk=Number.isInteger(q)&&q>=1&&q<=100000;const kindOk=/^[A-Za-z0-9_.:-]{1,40}$/.test(kind);
 const bad=!acct||!code||!qtyOk||!kindOk||ref.trim()===""||ref.length>120;
 const cur=dlg?.currency??"";const discAmt=useAmount(disc,cur);const discMinor=dlg?.kind==="discount"?discAmt.minor:null;
 const selectedAcc=(accounts.data??[]).find(a=>a.accountId===acct);
 const dw=useDrawnWords();const [capOpen,setCapOpen]=useState(false);
 const accDec=selectedAcc?decimalsFor(digits,selectedAcc.currency):null;
 return <>
  {/* As drawn: the two work lists first; "Add a charge" opens the capture form. */}
  <CaptureLists/>
  <DShortcuts items={[{key:"add",label:capOpen?dw.closeForm:dw.addCharge,onClick:()=>setCapOpen(v=>!v)}]}/>
  {!capOpen&&<Status a={act}/>}
  {capOpen&&<>
  <section className={styles.panel} aria-labelledby="s02-t"><h2 id="s02-t">{t("s02.title")}</h2>
   {accounts.failure&&<FailureView failure={accounts.failure} onRetry={accounts.reload}/>}
   {codes.loading?<Loading/>:codes.failure?<FailureView failure={codes.failure} onRetry={codes.reload}/>:activeCodes.length===0?<p className={`${styles.notice} ${styles.noticeWarn}`}>{t("need.chargeCode")}</p>:null}
   <form className={styles.grid} onSubmit={e=>{e.preventDefault();if(bad)return;void act.run(()=>call("POST","charges",{body:{accountId:acct,chargeCode:code,quantity:q,sourceKind:kind,sourceRef:ref.trim(),notes:notes.trim()||undefined}}),()=>{setRef("ACT-"+Date.now().toString().slice(-4));setNotes("");});}}>
    <Field id="s02-a" label={t("s02.account")} hint={n.pick(acct)}><select id="s02-a" className={styles.input} value={acct} onChange={e=>{setAcct(e.target.value);act.fresh();}} required>
     <option value="">{t("common.select")}</option>{(accounts.data??[]).map(a=><option key={a.accountId} value={a.accountId}>{patientName(a.patientRef)} · {a.currency}</option>)}</select></Field>
    <Field id="s02-c" label={t("s02.code")} hint={matchedTariff&&selectedAcc?`${lang==="fr"?"Tarif unitaire":"Unit price"}: ${accDec===null?matchedTariff.unitPriceMinor+" "+currencyName(selectedAcc.currency):formatMinor(matchedTariff.unitPriceMinor,accDec,currencyName(selectedAcc.currency),lang)}`:n.pick(code)}><select id="s02-c" className={styles.input} value={code} onChange={e=>{setCode(e.target.value);act.fresh();}} required>
     <option value="">{t("common.select")}</option>{activeCodes.map(c=><option key={c.code} value={c.code}>{c.code} — {c.description}</option>)}</select></Field>
    <Field id="s02-q" label={t("s02.qty")} error={qtyOk?null:t("s02.qtyRule")}><input id="s02-q" className={styles.input} type="number" min={1} max={100000} step={1} value={qty} onChange={e=>{setQty(e.target.value);act.fresh();}} required/></Field>
    <Field id="s02-k" label={t("s02.sourceKind")}><select id="s02-k" className={styles.input} value={kind} onChange={e=>{setKind(e.target.value);act.fresh();}}>
     {SOURCE_KINDS.map(k=><option key={k} value={k}>{opt(k)}</option>)}</select></Field>
    <Field id="s02-r" label={t("s02.sourceRef")} hint={n.need(ref)}><input id="s02-r" className={styles.input} value={ref} onChange={e=>{setRef(e.target.value);act.fresh();}} required maxLength={120}/></Field>
    <Field id="s02-n" label={t("s02.notes")}><input id="s02-n" className={styles.input} value={notes} onChange={e=>{setNotes(e.target.value);act.fresh();}} maxLength={200}/></Field>
    <FormActions primary={act.busy?t("common.working"):t("s02.capture")} disabled={bad||act.busy} busy={act.busy} busyLabel={t("common.working")} primaryClassName={styles.btn}/>
   </form>
   {matchedTariff&&selectedAcc&&qtyOk&&<p className={styles.carried}>{lang==="fr"?"Estimation TTC":"Estimated total"}: <Money minor={Number(matchedTariff.unitPriceMinor)*q} currency={selectedAcc.currency}/></p>}
   <Status a={act}/>
  </section>
  </>}
  {acct&&<section className={styles.panel} aria-labelledby="s02-l"><h2 id="s02-l">{t("s02.charges")}</h2>
   <Listing load={detail} empty={(detail.data?.charges??[]).length===0}>
    <p className={styles.hint}>{t("s02.discountNote")}</p><div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{t("s02.charges")}</caption>
     <thead><tr><th scope="col">{t("s02.code")}</th><th scope="col" className={styles.num}>{t("s02.net")}</th><th scope="col" className={styles.num}>{t("s02.tax")}</th><th scope="col">{t("common.status")}</th><th scope="col">{t("common.actions")}</th></tr></thead>
     <tbody>{(detail.data?.charges??[]).map((c:Row)=><tr key={c.chargeId}><td data-label={t("s02.code")} data-primary="">{c.chargeCode} × {c.quantity}</td>
      <td data-label={t("s02.net")} className={styles.num}><Money minor={c.netMinor} currency={c.currency}/></td><td data-label={t("s02.tax")} className={styles.num}><Money minor={c.taxMinor} currency={c.currency}/></td>
      <td data-label={t("common.status")}><Badge status={c.status}/>
       {c.discountRequestStatus==="PENDING"&&<p className={styles.hint}>{t("s02.discountPending")}: <Money minor={c.discountRequestedMinor} currency={c.currency}/></p>}
       {c.discountRequestStatus==="REJECTED"&&<p className={styles.hint}>{t("s02.discountRejected")}{c.discountDecisionNote?": "+c.discountDecisionNote:""}</p>}</td>
      <td data-label={t("common.actions")} data-action=""><div className={styles.row}>
       {c.status==="CALCULATED"&&c.discountRequestStatus!=="PENDING"&&<>
        {can("m19:post")&&<button type="button" className={styles.btn} onClick={()=>setDlg({kind:"post",id:c.chargeId,version:c.version,currency:c.currency})}><Send aria-hidden="true"/>{t("s02.post")}</button>}
        {can("m19:capture")&&<button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>{setDisc("");setBasis("");setDlg({kind:"discount",id:c.chargeId,version:c.version,currency:c.currency});}}><Percent aria-hidden="true"/>{t("s02.discount")}</button>}</>}
       {c.status==="CALCULATED"&&c.discountRequestStatus==="PENDING"&&can("m19:discount_approve")&&<button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>go("approvals")}><Inbox aria-hidden="true"/>{t("approvals.open")}</button>}
       {c.status==="POSTED"&&can("m19:reverse_charge")&&<button type="button" className={`${styles.btn} ${styles.btnDanger}`} onClick={()=>{setReason("");setDlg({kind:"reverse",id:c.chargeId,version:c.version,currency:c.currency});}}><Undo2 aria-hidden="true"/>{t("s02.reverse")}</button>}
      </div></td></tr>)}</tbody></table></div>
   </Listing><Status a={rowAct}/></section>}
  <Confirm open={dlg?.kind==="post"} title={t("s02.post")} body={t("s02.postBody")} confirmLabel={t("s02.post")} busy={rowAct.busy} onCancel={()=>setDlg(null)}
   onConfirm={()=>void rowAct.run(()=>call("POST","charges/"+dlg!.id+"/post",{body:{expectedVersion:dlg!.version}}),()=>setDlg(null))}/>
  <Confirm open={dlg?.kind==="reverse"} title={t("s02.reverse")} body={t("s02.reverseBody")} confirmLabel={t("s02.reverse")} danger busy={rowAct.busy} disabled={reason.trim()===""} onCancel={()=>setDlg(null)}
   onConfirm={()=>void rowAct.run(()=>call("POST","charges/"+dlg!.id+"/reverse",{body:{reason:reason.trim(),expectedVersion:dlg!.version}}),()=>setDlg(null))}>
   <Field id="s02-rr" label={t("common.reason")} hint={n.need(reason)}><input id="s02-rr" className={styles.input} value={reason} onChange={e=>setReason(e.target.value)} maxLength={240} required/></Field></Confirm>
  <Confirm open={dlg?.kind==="discount"} title={t("s02.discount")} body={t("s02.discountNote")} confirmLabel={t("s02.discount")} busy={rowAct.busy} disabled={discMinor===null||basis.trim()===""} onCancel={()=>setDlg(null)}
   onConfirm={()=>void rowAct.run(()=>call("POST","charges/"+dlg!.id+"/discount",{body:{discountMinor:discMinor,basisRef:basis.trim(),expectedVersion:dlg!.version}}),()=>setDlg(null))}>
   <AmountField id="s02-da" label={`${t("s02.discountAmount")} ${cur}`.trim()} value={disc} onChange={setDisc} amount={discAmt}/>
   <Field id="s02-db" label={t("s02.discountBasis")} hint={n.need(basis)}><input id="s02-db" className={styles.input} value={basis} onChange={e=>setBasis(e.target.value)} maxLength={160} required/></Field></Confirm>
  {/* The drawn charts of this page (DrawnInsights.tsx). */}<ChargesInsight/>
 </>;
}

/* ------------------------------------------------------------------ S03 invoice review and issue */
export function S03(){
 const {t,lang,digits}=useBilling();const act=useAction();const printAct=useAction();const n=useNotes();const flow=useBillingFlow();
 const [status,setStatus]=useState("");const [q,setQ]=useState("");const [sel,setSel]=useState("");
 // A payer share is allocated by the insurance claims work (M20), and money goes back to a patient only as an approved refund (S06).
 // The owner's credit note and payer allocation stay offered; billing does not serve them yet (see AWAITING_SERVER_ROUTES).
 const [dlg,setDlg]=useState<""|"issue"|"cancel"|"dispute"|"resolve"|"creditNote"|"alloc">("");const [reason,setReason]=useState("");const [outcome,setOutcome]=useState("REJECTED");
 const [cnAmtText,setCnAmtText]=useState("");const [payerRef,setPayerRef]=useState("");const [allocAmtText,setAllocAmtText]=useState("");const [printedInv,setPrintedInv]=useState<PrintedDoc|null>(null);
 // The service filters by state (the drawn chips) and returns the newest invoices first, a page at a time; "Load more" asks for a larger page.
 const [invLimit,setInvLimit]=useState(LIST_PAGE);
 useEffect(()=>setInvLimit(LIST_PAGE),[status]);
 const list=useLoad<Row[]>(s=>call("GET","invoices",{signal:s,query:{status:status||undefined,limit:invLimit}}),[status,invLimit,act.done]);
 const dw=useDrawnWords();
 const detail=useLoad<Row>(s=>sel?call("GET","invoices/"+sel,{signal:s}):Promise.resolve({ok:true as const,status:200,data:{} as Row}),[sel,act.done]);
 const disputes=useLoad<Row[]>(s=>sel?call("GET","disputes",{signal:s,query:{invoiceId:sel}}):Promise.resolve({ok:true as const,status:200,data:[]}),[sel,act.done]);
 useAutoRefresh(list.reload,!act.busy&&!dlg);
 const patientName=usePatientNames((list.data??[]).map(i=>i.patientRef));
 const filtered=useMemo(()=>{
  const term=q.trim().toLowerCase();
  const rows=list.data??[];
  if(!term)return rows;
  return rows.filter(i=>`${i.invoiceNumber??""} ${patientName(i.patientRef)}`.toLowerCase().includes(term));
 },[list.data,q,patientName]);
 const d=detail.data??({} as Row);const openDispute=(disputes.data??[]).find(x=>x.status==="OPEN");
 const invDec=decimalsFor(digits,d.currency);
 const cnAmt=useAmount(cnAmtText,d.currency);const cnMinor=cnAmt.minor;
 const allocAmt=useAmount(allocAmtText,d.currency);const allocMinor=allocAmt.minor;
 const post=(path:string,body?:Record<string,unknown>)=>void act.run(()=>call("POST",path,{body:{...body,expectedVersion:d.version}}),()=>{setDlg("");setReason("");setCnAmtText("");setPayerRef("");setAllocAmtText("");});
 return <>
  <section className={styles.panel} aria-labelledby="s03-l"><h2 id="s03-l">{t("s03.list")}</h2>
   <DFilter label={t("s03.list")} query={q} onQuery={setQ} shown={filtered.length} total={(list.data??[]).length} chip={status} onChip={setStatus}
    chips={[{key:"",label:dw.all},...["DRAFT","ISSUED","SETTLED","CANCELLED"].map(k=>({key:k,label:t("status."+k)}))]}/>
   <Listing load={list} empty={filtered.length===0}>
    <div className="list-rows-wrap"><table className="list-rows"><caption className={styles.hint}>{t("s03.list")}</caption>
     <thead><tr><th scope="col">{t("s03.number")}</th><th scope="col">{t("s04.patient")}</th><th scope="col">{t("common.status")}</th><th scope="col" className={styles.num}>{t("common.total")}</th><th scope="col" className={styles.num}>{t("common.balance")}</th><th scope="col">{t("common.actions")}</th></tr></thead>
     <tbody>{filtered.map(i=><tr key={i.invoiceId}><td data-label={t("s03.number")}>{i.invoiceNumber??"—"}</td><td data-label={t("s04.patient")} data-primary=""><Who name={patientName(i.patientRef)}/></td><td data-label={t("common.status")}><Badge status={i.status}/>{i.disputeOpen?<> · <strong>{t("s03.disputeOpen")}</strong></>:null}</td>
      <td className={styles.num} data-label={t("common.total")}><Money minor={i.totalMinor} currency={i.currency}/></td>
      <td className={styles.num} data-label={t("common.balance")}><Money minor={i.patientDueMinor??0} currency={i.currency}/></td>
      <td data-label={t("common.actions")} data-action=""><button type="button" className={`${styles.btn} ${styles.btnSecondary}`} aria-haspopup="dialog" onClick={()=>{setSel(i.invoiceId);setPrintedInv(null);}}><Eye aria-hidden="true"/>{t("s03.lines")}</button> <RecordLink href={recordPath("invoice",i.invoiceId)} label={DETAIL_TEXT[lang].openRecord}/></td></tr>)}</tbody></table></div>
   </Listing>
   {(list.data??[]).length>=invLimit&&(invLimit<MAX_LIST_PAGE?<LoadMore busy={list.loading} onClick={()=>setInvLimit(l=>Math.min(MAX_LIST_PAGE,l+LIST_PAGE))}/>:<p className={`${styles.notice} ${styles.noticeWarn}`}>{dw.olderNeedPaging}</p>)}
  </section>
  <DetailPanel open={!!sel} onClose={()=>{setSel("");setPrintedInv(null);}} title={<>{t("s03.number")} {d.invoiceNumber??"—"} <Badge status={d.status??"DRAFT"}/></>} closeLabel={lang==="fr"?"Fermer":"Close"} wide>
  {sel&&<section aria-label={t("s03.lines")}>
   {d.dueDate&&<p className={styles.hint}>{t("s03.dueDate")}: <When value={d.dueDate}/></p>}
   <Listing load={detail} empty={!d.invoiceId}>
    <PrintPreview doc={printedInv} title={t("s03.printOfficial")} onClose={()=>setPrintedInv(null)}/>
    <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{t("s03.lines")}</caption>
     <thead><tr><th scope="col">#</th><th scope="col">{t("common.reference")}</th><th scope="col" className={styles.num}>{t("s02.net")}</th><th scope="col" className={styles.num}>{t("s02.tax")}</th></tr></thead>
     <tbody>{(d.lines??[]).map((l:Row)=><tr key={l.lineNo}><td data-label={"#"} data-primary="">{l.lineNo}</td><td data-label={t("common.reference")}>{l.description} × {l.quantity}</td><td data-label={t("s02.net")} className={styles.num}><Money minor={l.netMinor} currency={d.currency}/></td><td data-label={t("s02.tax")} className={styles.num}><Money minor={l.taxMinor} currency={d.currency}/></td></tr>)}</tbody></table></div>
    <dl className={styles.totals}>
     <div><dt>{t("s03.subtotal")}</dt><dd><Money minor={d.subtotalMinor??0} currency={d.currency}/></dd></div>
     <div><dt>{t("s02.tax")}</dt><dd><Money minor={d.taxMinor??0} currency={d.currency}/></dd></div>
     <div className={styles.grand}><dt>{t("common.total")}</dt><dd><Money minor={d.totalMinor??0} currency={d.currency}/></dd></div>
     <div><dt>{t("s03.payerShare")}</dt><dd><Money minor={d.payerAllocatedMinor??0} currency={d.currency}/></dd></div>
     <div className={styles.grand}><dt>{t("common.balance")}</dt><dd><Money minor={d.patientDueMinor??0} currency={d.currency}/></dd></div>
    </dl>
    {d.disputeOpen&&<p className={`${styles.notice} ${styles.noticeWarn}`}>{t("s03.disputeOpen")}</p>}
    {(d.allocations??[]).length>0&&<><h3>{t("s03.allocations")}</h3><ul>{(d.allocations as Row[]).map(a=><li key={a.allocationId}>{a.payerRef}: <Money minor={a.amountMinor} currency={d.currency}/> <Badge status={a.status==="ALLOCATED"?"REQUESTED":a.status}/></li>)}</ul></>}
    <div className={styles.row}>
     {d.status==="DRAFT"&&<button type="button" className={styles.btn} onClick={()=>setDlg("issue")}><Send aria-hidden="true"/>{t("s03.issue")}</button>}
     {d.status==="ISSUED"&&Number(d.patientDueMinor)>0&&<button type="button" className={styles.btn} onClick={()=>flow.go("S04",{invoiceId:sel})}><Banknote aria-hidden="true"/>{t("s04.choose")}</button>}
     {(d.status==="DRAFT"||d.status==="ISSUED")&&Number(d.patientDueMinor)>0&&<button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>{setPayerRef("");setAllocAmtText("");setDlg("alloc");}}><ShieldCheck aria-hidden="true"/>{t("s03.allocate")}</button>}
     {(d.status==="ISSUED"||d.status==="SETTLED")&&Number(d.patientDueMinor)>0&&invDec!==null&&<button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>{setCnAmtText(minorToMajorInput(d.patientDueMinor,invDec));setReason("");setDlg("creditNote");}}><Undo2 aria-hidden="true"/>{t("s03.creditNote")}</button>}
     <button type="button" className={`${styles.btn} ${styles.btnDanger}`} disabled={d.status!=="DRAFT"&&d.status!=="ISSUED"} onClick={()=>{setReason("");setDlg("cancel");}}><Ban aria-hidden="true"/>{t("s03.cancel")}</button>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={(d.status!=="ISSUED"&&d.status!=="SETTLED")||!!openDispute} onClick={()=>{setReason("");setDlg("dispute");}}><Flag aria-hidden="true"/>{t("s03.dispute")}</button>
     {openDispute&&<button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>{setReason("");setDlg("resolve");}}><CircleCheck aria-hidden="true"/>{t("s03.resolve")}</button>}
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={printAct.busy} onClick={()=>void printAct.run(()=>call<PrintedDoc>("POST","print/invoices/"+sel,{body:{locale:lang}}),p=>setPrintedInv(p))}><Printer aria-hidden="true"/>{t("s03.printOfficial")}</button>
    </div><Status a={act}/><Status a={printAct}/>
   </Listing></section>}
  </DetailPanel>
  <Confirm open={dlg==="issue"} title={t("s03.issue")} body={t("s03.issueBody")} confirmLabel={t("s03.issue")} busy={act.busy} onCancel={()=>setDlg("")} onConfirm={()=>post("invoices/"+sel+"/issue")}/>
  <Confirm open={dlg==="alloc"} title={t("s03.allocate")} body={t("s03.allocations")} confirmLabel={t("s03.allocate")} busy={act.busy} disabled={allocMinor===null||allocMinor<=0||allocMinor>Number(d.patientDueMinor||0)||payerRef.trim()===""} onCancel={()=>setDlg("")}
   onConfirm={()=>post("invoices/"+sel+"/allocations",{payerRef:payerRef.trim(),amountMinor:allocMinor})}>
   <Field id="s03-pn" label={t("s03.payerName")} hint={n.need(payerRef)}><input id="s03-pn" className={styles.input} value={payerRef} onChange={e=>setPayerRef(e.target.value)} maxLength={140} required/></Field>
   <AmountField id="s03-pa" label={`${t("s03.allocAmount")} ${d.currency??""}`.trim()} value={allocAmtText} onChange={setAllocAmtText} amount={allocAmt} error={allocMinor!==null&&allocMinor>Number(d.patientDueMinor||0)?t("s04.overDue"):null}/>
  </Confirm>
  <Confirm open={dlg==="cancel"} title={t("s03.cancel")} body={t("s03.cancelBody")} confirmLabel={t("s03.cancel")} danger busy={act.busy} disabled={reason.trim()===""} onCancel={()=>setDlg("")} onConfirm={()=>post("invoices/"+sel+"/cancel",{reason:reason.trim()})}>
   <Field id="s03-cr" label={t("common.reason")} hint={n.need(reason)}><input id="s03-cr" className={styles.input} value={reason} onChange={e=>setReason(e.target.value)} maxLength={240} required/></Field></Confirm>
  <Confirm open={dlg==="creditNote"} title={t("s03.creditNote")} body={t("s02.reverseBody")} confirmLabel={t("s03.creditNote")} busy={act.busy} disabled={cnMinor===null||cnMinor<=0||reason.trim()===""} onCancel={()=>setDlg("")} onConfirm={()=>post("invoices/"+sel+"/credit-note",{amountMinor:cnMinor,reason:reason.trim()})}>
   <AmountField id="s03-cna" label={`${t("s03.creditNoteAmount")} ${d.currency??""}`.trim()} value={cnAmtText} onChange={setCnAmtText} amount={cnAmt}/>
   <Field id="s03-cnr" label={t("common.reason")} hint={n.need(reason)}><input id="s03-cnr" className={styles.input} value={reason} onChange={e=>setReason(e.target.value)} maxLength={240} required/></Field></Confirm>
  <Confirm open={dlg==="dispute"} title={t("s03.dispute")} body={t("common.reason")} confirmLabel={t("s03.dispute")} busy={act.busy} disabled={reason.trim()===""} onCancel={()=>setDlg("")}
   onConfirm={()=>void act.run(()=>call("POST","invoices/"+sel+"/disputes",{body:{reason:reason.trim()}}),()=>{setDlg("");setReason("");})}>
   <Field id="s03-dr" label={t("common.reason")} hint={n.need(reason)}><input id="s03-dr" className={styles.input} value={reason} onChange={e=>setReason(e.target.value)} maxLength={240} required/></Field></Confirm>
  <Confirm open={dlg==="resolve"} title={t("s03.resolve")} body={t("s06.note")} confirmLabel={t("s03.resolve")} busy={act.busy} disabled={reason.trim()===""} onCancel={()=>setDlg("")}
   onConfirm={()=>void act.run(()=>call("POST","disputes/"+openDispute?.disputeId+"/resolve",{body:{outcome,resolutionRef:reason.trim()}}),()=>{setDlg("");setReason("");})}>
   <Field id="s03-ro" label={t("s03.outcome")}><select id="s03-ro" className={styles.input} value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="UPHELD">{t("status.UPHELD")}</option><option value="REJECTED">{t("status.REJECTED")}</option></select></Field>
   <Field id="s03-rr" label={t("s03.resolutionRef")} hint={n.need(reason)}><input id="s03-rr" className={styles.input} value={reason} onChange={e=>setReason(e.target.value)} maxLength={160} required/></Field></Confirm>
  {/* The drawn charts of this page (DrawnInsights.tsx). */}<InvoicesInsight/>
 </>;
}

/* ------------------------------------------------------------------ S04 cashier payment */
/** One page of a cashier work list, with the total so nothing is silently left out. */
const PAGE=50;
function useWorklist(name:string,deps:unknown[]){
 const [offset,setOffset]=useState(0);
 const load=useLoad<{total:number;items:Row[]}>(s=>call("GET","worklists/"+name,{signal:s,query:{offset,limit:PAGE}}),[offset,...deps]);
 const total=Number(load.data?.total??0),items=load.data?.items??[];
 // A page emptied by payments steps back instead of reading as "nothing".
 useEffect(()=>{if(offset>0&&load.data&&items.length===0)setOffset(Math.max(0,offset-PAGE));},[offset,load.data,items.length]);
 return {load,items,total,offset,setOffset};
}
function Pager({list}:{list:ReturnType<typeof useWorklist>}){
 const {t}=useBilling();
 if(list.total===0)return null;
 return <p className={styles.hint}>{t("wl.range",{from:String(list.offset+1),to:String(list.offset+list.items.length),total:String(list.total)})}
  {list.total>PAGE&&<> <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>list.setOffset(Math.max(0,list.offset-PAGE))} disabled={list.offset===0}><ChevronLeft aria-hidden="true"/>{t("wl.previous")}</button>
  <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>list.setOffset(list.offset+PAGE)} disabled={list.offset+PAGE>=list.total}><ChevronRight aria-hidden="true"/>{t("wl.next")}</button></>}</p>;
}
const REASONS=["service_not_mapped","tariff_not_configured","currency_not_configured","tax_rate_not_configured","currency_mismatch","quantity_not_whole"];
const shownName=(row:Row,fallback:(id:unknown)=>string)=>row.patientName?String(row.patientName):fallback(row.patientRef);
/** What has been captured but is not on an invoice yet, and what could not be priced. */
function CaptureLists(){
 const {t}=useBilling();const opt=useOptionLabel();
 const open=useWorklist("uninvoiced",[]),unpriced=useWorklist("unpriced",[]);
 useAutoRefresh(open.load.reload,true);useAutoRefresh(unpriced.load.reload,true);
 const names=usePatientNames([...open.items,...unpriced.items].filter(r=>!r.patientName).map(r=>r.patientRef));
 return <>
  <section className={styles.panel} aria-labelledby="s04-c"><h2 id="s04-c">{t("wl.uninvoiced")}</h2>
   <Listing load={open.load} empty={open.items.length===0}>
    <div className="list-rows-wrap"><table className="list-rows"><caption className={styles.hint}>{t("wl.uninvoiced")}</caption>
     <thead><tr><th scope="col">{t("s04.patient")}</th><th scope="col">{t("wl.item")}</th><th scope="col" className={styles.num}>{t("wl.amount")}</th><th scope="col">{t("common.status")}</th></tr></thead>
     <tbody>{open.items.map(r=><tr key={r.chargeId}><td data-label={t("s04.patient")} data-primary="">{shownName(r,names)}</td><td data-label={t("wl.item")}>{r.description} × {r.quantity}</td><td className={styles.num} data-label={t("wl.amount")}><Money minor={r.amountMinor} currency={r.currency}/></td><td data-label={t("common.status")}><Badge status={r.status}/></td></tr>)}</tbody></table></div>
   </Listing><Pager list={open}/></section>
  <section className={styles.panel} aria-labelledby="s04-n"><h2 id="s04-n">{t("wl.unpriced")}</h2><p className={styles.hint}>{t("wl.unpricedNote")}</p>
   <Listing load={unpriced.load} empty={unpriced.items.length===0}>
    <div className="list-rows-wrap"><table className="list-rows"><caption className={styles.hint}>{t("wl.unpriced")}</caption>
     <thead><tr><th scope="col">{t("s04.patient")}</th><th scope="col">{t("wl.item")}</th><th scope="col">{t("wl.reason")}</th></tr></thead>
     <tbody>{unpriced.items.map(r=><tr key={r.sourceKind+r.sourceRef}><td data-label={t("s04.patient")} data-primary="">{shownName(r,names)}</td><td data-label={t("wl.item")}>{opt(String(r.sourceKind))} · {r.sourceLabel} ({r.sourceCode})</td><td data-label={t("wl.reason")}>{t("reason."+(!r.reason?"waiting":REASONS.includes(r.reason)?r.reason:"other"))}</td></tr>)}</tbody></table></div>
   </Listing><Pager list={unpriced}/></section>
 </>;
}
export function S04(){
 const dw=useDrawnWords();const money=useMinor();
 const {t,lang,digits,currencyName}=useBilling();const act=useAction();const quickAct=useAction();const manualAct=useAction();const lookupAct=useAction();const docAct=useAction();const interimAct=useAction();const n=useNotes();const opt=useOptionLabel();const flow=useBillingFlow();
 // An invoice handed over from invoice review is already chosen: the cashier does not look for it again.
 const [inv,setInv]=useState(flow.carry.invoiceId??"");const [q,setQ]=useState("");const [catFilter,setCatFilter]=useState<"ALL"|"MEDICATION"|"LAB_TEST"|"IMAGING"|"OTHER">("ALL");
 const [quickTender,setQuickTender]=useState("");const [quickExt,setQuickExt]=useState("");
 const [tender,setTender]=useState("");const [amount,setAmount]=useState("");const [received,setReceived]=useState("");const [ext,setExt]=useState("");
 const [split,setSplit]=useState(false);const [tender2,setTender2]=useState("");const [amount2,setAmount2]=useState("");const [ext2,setExt2]=useState("");
 const [payMode,setPayMode]=useState<"queued"|"manual">("queued");
 const [confirming,setConfirming]=useState(false);const [result,setResult]=useState<Row|null>(null);
 const [clearanceDoc,setClearanceDoc]=useState<PrintedDoc|null>(null);const [clearanceDocTitle,setClearanceDocTitle]=useState("");
 // Direct manual payment state. The tender is chosen by the cashier from the hospital's tender list (nothing preselected).
 const [manPatient,setManPatient]=useState("");const [manPreset,setManPreset]=useState("");const [manCategory,setManCategory]=useState("CONSULTATION");
 const [manDesc,setManDesc]=useState("");const [manCur,setManCur]=useState("");const [manAmount,setManAmount]=useState("");
 const [manTender,setManTender]=useState("");const [manReceived,setManReceived]=useState("");const [manExt,setManExt]=useState("");
 // One business key per cashier intent: a retry after a lost answer sends the same key, so the service never takes the money twice.
 // A new key is made only after success or when the cashier changes what they are paying (change()).
 const bk=useRef(newKey());
 // The one-click "mark paid" keeps its own key for the row being paid; picking another row is a new intent.
 const quickRow=useRef("");
 const quickBk=useRef(newKey());
 const unpaid=useWorklist("unpaid",[act.done,quickAct.done,manualAct.done,lookupAct.done]);
 const invoices={...unpaid.load,data:unpaid.load.data?unpaid.items:undefined};
 const tenders=useLoad<Row[]>(s=>call("GET","config/tender-types",{signal:s}),[]);
 const shifts=useLoad<Row[]>(s=>call("GET","shifts",{signal:s,query:{status:"OPEN"}}),[]);
 const currencies=useLoad<Row[]>(s=>call("GET","config/currencies",{signal:s}),[]);
 const chargeCodes=useLoad<Row[]>(s=>call("GET","config/charge-codes",{signal:s}),[]);
 const tariffs=useLoad<Row[]>(s=>call("GET","config/tariff-prices",{signal:s}),[]);
 const activeCurs=useMemo(()=>(currencies.data??[]).filter(c=>c.status==="ACTIVE"),[currencies.data]);
 useOnlyCurrency(activeCurs,manCur,setManCur);
 const activeCodes=useMemo(()=>(chargeCodes.data??[]).filter(c=>c.status==="ACTIVE"),[chargeCodes.data]);
 const activeTariffs=useMemo(()=>(tariffs.data??[]).filter(p=>p.status==="ACTIVE"),[tariffs.data]);
 // The discharge module lists accounts that are not cleared (the served UNCLEARED worklist). An admitted-only filter with ward and bed
 // totals (kind INPATIENTS) needs a server change; the summary figures show when the service sends them.
 const patientDebt=useLoad<{currency?:string;total?:number;summary?:{totalWipMinor?:number;totalBilledDueMinor?:number;totalNetOutstandingMinor?:number;admittedCount?:number;unclearInpatientCount?:number};items?:Row[]}>(s=>call("GET","worklists/patient-debt",{signal:s,query:{kind:"UNCLEARED",limit:200}}),[act.done,quickAct.done,manualAct.done,interimAct.done]);
 const invoice=(invoices.data??[]).find(i=>i.invoiceId===inv);const cur=invoice?.currency??"";
 useAutoRefresh(invoices.reload,!act.busy&&!quickAct.busy&&!confirming,4000);
 // The open-shift list decides whether cash can be taken: it is read again like the queue, so a shift opened elsewhere shows up here.
 useAutoRefresh(shifts.reload,!act.busy&&!quickAct.busy&&!confirming);
 useAutoRefresh(patientDebt.reload,!act.busy&&!quickAct.busy&&!manualAct.busy&&!docAct.busy&&!interimAct.busy&&!confirming,4000);
 useEffect(()=>{
  return onQueueChanged(()=>{invoices.reload();shifts.reload();patientDebt.reload();});
 },[invoices.reload,shifts.reload,patientDebt.reload]);
 const refName=usePatientNames(unpaid.items.filter(i=>!i.patientName).map(i=>i.patientRef));
 const catCounts=useMemo(()=>{
  const rows=invoices.data??[];
  let med=0,lab=0,img=0,other=0;
  for(const i of rows){
   const c=String(i.orderCategory||"INVOICE").toUpperCase();
   if(c==="MEDICATION")med++;
   else if(c==="LAB_TEST")lab++;
   else if(c==="IMAGING")img++;
   else other++;
  }
  return {ALL:rows.length,MEDICATION:med,LAB_TEST:lab,IMAGING:img,OTHER:other};
 },[invoices.data]);
 const filteredUnpaid=useMemo(()=>{
  const term=q.trim().toLowerCase();
  let rows=invoices.data??[];
  if(catFilter!=="ALL"){
   rows=rows.filter(i=>{
    const c=String(i.orderCategory||"INVOICE").toUpperCase();
    return catFilter==="OTHER"?(c!=="MEDICATION"&&c!=="LAB_TEST"&&c!=="IMAGING"):c===catFilter;
   });
  }
  if(!term)return rows;
  return rows.filter(i=>`${i.invoiceNumber??""} ${i.orderSummary??""} ${shownName(i,refName)}`.toLowerCase().includes(term));
 },[invoices.data,catFilter,q,refName]);
 const td=(tenders.data??[]).filter(x=>x.status==="ACTIVE");
 // The hospital's own tender list decides the choices; nothing is preselected unless the hospital has exactly one.
 // It is offered once, when the list arrives: what the cashier has chosen at that moment is read, never watched.
 const onlyTender=td.length===1?String(td[0].code):"";
 const chosenTender=useRef({tender,quickTender});
 useEffect(()=>{chosenTender.current={tender,quickTender};});
 useEffect(()=>{if(onlyTender){if(!chosenTender.current.tender)setTender(onlyTender);if(!chosenTender.current.quickTender)setQuickTender(onlyTender);}},[onlyTender]);
 const tt=td.find(x=>x.code===tender);const tt2=td.find(x=>x.code===tender2);
 const quickTt=td.find(x=>x.code===quickTender);const quickIsCash=quickTt?.kind==="CASH";
 const quickNeedsRef=!!quickTt&&!quickIsCash&&!quickTt.requiresGateway;
 const manTt=td.find(x=>x.code===manTender);const manIsCash=manTt?.kind==="CASH";
 // Both amounts are converted only with the decimal places of the invoice's currency from the hospital's currency list; when they are not known nothing is sent.
 const amt=useAmount(amount,cur);const amt2=useAmount(amount2,cur);const rec=useAmount(received,cur);
 const minor=amt.minor;const minor2=split?amt2.minor:0;const recMinor=received===""?null:rec.minor;
 const isCash=tt?.kind==="CASH";const totalPaying=(minor??0)+(minor2??0);
 const badSplit=split&&(!tt2||minor2===null||minor2<=0||(tt2.kind!=="CASH"&&!tt2.requiresGateway&&ext2.trim()==="")||(tt2.kind==="CASH"&&isCash));
 const bad=!invoice||!tt||minor===null||minor<=0||badSplit||(invoice&&totalPaying>Number(invoice.patientDueMinor))||(isCash&&(recMinor===null||(minor!==null&&recMinor<minor)))||(!isCash&&!tt?.requiresGateway&&ext.trim()==="");
 // Manual payment validation
 const manAmt=useAmount(manAmount,manCur);const manRec=useAmount(manReceived,manCur);
 const manMinor=manAmt.minor;const manRecMinor=manReceived===""?null:manRec.minor;
 const manBad=!manPatient.trim()||!manCur||!manTt||manDesc.trim()===""||manMinor===null||manMinor<=0||(manIsCash&&(manRecMinor===null||manRecMinor<manMinor))||(!manIsCash&&!manTt?.requiresGateway&&manExt.trim()==="");
 const change=()=>{bk.current=newKey();act.fresh();setResult(null);};
 const pickInvoice=(row:Row)=>{
  const rowDec=decimalsFor(digits,row.currency);
  const formatted=rowDec===null?"":minorToMajorInput(row.patientDueMinor,rowDec);
  flow.ackQueueAlerts(row.invoiceId);
  setPayMode("queued");
  setInv(row.invoiceId);
  setAmount(formatted);
  if(isCash)setReceived(formatted);
  setAmount2("");
  change();
 };
 const markOrderPaid=(row:Row)=>{
  const due=Number(row.patientDueMinor||0);
  if(due<=0||quickAct.busy||!quickTt)return;
  if(quickNeedsRef&&quickExt.trim()==="")return;
  // One business key per invoice until that payment is confirmed: a retry, even with another tender, can never take the money twice.
  if(quickRow.current!==row.invoiceId){quickRow.current=row.invoiceId;quickBk.current=newKey();quickAct.fresh();}
  const k=quickBk.current;
  setResult(null);
  void quickAct.run(
   ()=>call<Row>("POST","payments",{
    body:{
     invoiceId:row.invoiceId,
     tenderCode:quickTender,
     amountMinor:due,
     businessKey:k,
     externalRef:quickIsCash?undefined:(quickExt.trim()||undefined),
     receivedMinor:quickIsCash?due:undefined
    }
   }),
   r=>{
    quickRow.current="";
    setResult(r);setQuickExt("");
    flow.ackQueueAlerts(row.invoiceId);
    flow.refreshQueue();announceQueueChanged();
    if(inv===row.invoiceId){setInv("");setAmount("");setReceived("");}
   }
  );
 };
 const submit=()=>{
  if(bad||minor===null)return;
  if(split&&minor2&&minor2>0){
   const legs=[
    {tenderCode:tender,amountMinor:minor,externalRef:ext.trim()||undefined,receivedMinor:isCash?recMinor:undefined},
    {tenderCode:tender2,amountMinor:minor2,externalRef:ext2.trim()||undefined,receivedMinor:tt2?.kind==="CASH"?minor2:undefined},
   ];
   void act.run(()=>call<Row>("POST","payments/batch",{body:{invoiceId:inv,businessKey:bk.current,legs}}),r=>{
    bk.current=newKey();setResult({...(r.primary??{}),legs:r.legs,complete:r.complete});setConfirming(false);flow.ackQueueAlerts(inv);flow.refreshQueue();announceQueueChanged();
   });
   return;
  }
  void act.run(()=>call<Row>("POST","payments",{body:{invoiceId:inv,tenderCode:tender,amountMinor:minor,businessKey:bk.current,externalRef:ext.trim()||undefined,receivedMinor:isCash?recMinor:undefined}}),r=>{
   bk.current=newKey();setResult(r);setConfirming(false);flow.ackQueueAlerts(inv);flow.refreshQueue();announceQueueChanged();
  });
 };
 const applyPreset=(code:string)=>{
  setManPreset(code);manualAct.fresh();
  if(!code)return;
  const cc=activeCodes.find(c=>c.code===code);
  if(!cc)return;
  setManDesc(String(cc.description||code));
  const targetCur=String(cc.currency||manCur||"");
  setManCur(targetCur);
  // The source type follows the charge code only when the hospital's code carries one; no code names are assumed here.
  const codeKind=String(cc.sourceKind??"");if(SOURCE_KINDS.includes(codeKind))setManCategory(codeKind);
  if(!targetCur)return;
  const tp=activeTariffs.find(p=>(p.charge_code===code||p.chargeCode===code)&&p.currency===targetCur);
  if(tp){
   const dec=decimalsFor(digits,targetCur);
   if(dec===null)return;
   const val=minorToMajorInput(tp.unitPriceMinor,dec);
   setManAmount(val);
   if(manIsCash)setManReceived(val);
  }
 };
 const submitManual=()=>{
  if(manBad||manMinor===null)return;
  void manualAct.run(
   ()=>call<Row>("POST","payments/manual",{
    body:{
     patientRef:manPatient,
     currency:manCur,
     amountMinor:manMinor,
     tenderCode:manTender,
     chargeCode:manPreset||undefined,
     sourceKind:manCategory,
     description:manDesc.trim(),
     receivedMinor:manIsCash?manRecMinor:undefined,
     externalRef:manIsCash?undefined:manExt.trim()
    }
   }),
   r=>{
    setResult(r);
    setManPreset("");setManDesc("");setManAmount("");setManReceived("");setManExt("");
   }
  );
 };
 const catMeta=(c:unknown)=>{
  const code=String(c||"INVOICE").toUpperCase();
  if(code==="MEDICATION")return {label:t("s04.catMed"),cls:styles.catMed};
  if(code==="LAB_TEST")return {label:t("s04.catLab"),cls:styles.catLab};
  if(code==="IMAGING")return {label:t("s04.catImg"),cls:styles.catImg};
  if(code==="CONSULTATION")return {label:t("opt.CONSULTATION"),cls:styles.catInv};
  return {label:t("s04.catOther"),cls:styles.catInv};
 };
 const noOpenShift=!shifts.loading&&!shifts.failure&&(shifts.data??[]).filter(s=>s.mine!==false).length===0;
 const newArrivals=(invoices.data??[]).filter(i=>flow.newQueueIds.includes(i.invoiceId));
 const notTaken=((result?.legs as Row[]|undefined)??[]).find(l=>l.status==="NOT_TAKEN");
 return <>
  <section className={styles.panel} aria-labelledby="s04-u">
   <div className={styles.toolbar}>
    <div>
     <div className={styles.queueHeading}>
      <h2 id="s04-u">{dw.whoWaiting}</h2>
      <span className={styles.liveChip}>{t("s04.liveSync")} · {unpaid.total}</span>
      {flow.newQueueIds.length>0&&<span className={`${styles.tabBadge} ${styles.tabBadgeHot}`} role="status" aria-live="polite"><BellRing size={13} aria-hidden="true"/> {t("s04.newBadge",{n:flow.newQueueIds.length})}</span>}
     </div>
     <p className={styles.hint}>{t("s04.unpaid")} ({unpaid.total})</p>
    </div>
    <div className={styles.quickTenderBar}>
     <div className={styles.searchInput}><Field id="s04-q" label={t("s04.patient")}><input id="s04-q" type="search" className={styles.input} value={q} onChange={e=>setQ(e.target.value)} placeholder={t("common.search")}/></Field></div>
     {td.length>0&&<Field id="s04-qt" label={t("s04.quickTender")} hint={n.pick(quickTender)}><select id="s04-qt" className={styles.input} value={quickTender} onChange={e=>{setQuickTender(e.target.value);quickAct.fresh();}}>
      <option value="">{t("common.select")}</option>{td.map(x=><option key={x.code} value={x.code}>{opt(String(x.code))}</option>)}</select></Field>}
     {quickNeedsRef&&<Field id="s04-qe" label={t("s04.external")} hint={n.need(quickExt)}><input id="s04-qe" className={styles.input} value={quickExt} onChange={e=>{setQuickExt(e.target.value);quickAct.fresh();}} maxLength={120} required/></Field>}
    </div>
   </div>
   {newArrivals.length>0&&<div role="status" aria-live="polite" className={styles.liveAlertBanner}>
    <div className={styles.liveAlertHead}>
     <BellRing className={styles.liveAlertIcon} size={20} aria-hidden="true"/>
     <div>
      <strong>{t(newArrivals.length===1?"s04.newAlertOne":"s04.newAlertMany",{n:newArrivals.length})}</strong>
      <p className={styles.liveAlertList}>{newArrivals.slice(0,3).map(i=>`${shownName(i,refName)} — ${i.orderSummary??i.invoiceNumber??""}`).join(" · ")}</p>
     </div>
    </div>
    <div className={styles.row}>
     {newArrivals.length===1&&<button type="button" className={styles.btn} disabled={quickAct.busy||act.busy||!quickTt||(quickNeedsRef&&quickExt.trim()==="")} onClick={()=>markOrderPaid(newArrivals[0])}><Check aria-hidden="true"/>{t("s04.markPaid")}</button>}
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>flow.ackQueueAlerts()}><X aria-hidden="true"/>{t("s04.ackAlert")}</button>
    </div>
   </div>}
   {Number(patientDebt.data?.summary?.totalWipMinor??0)>0&&patientDebt.data?.currency&&decimalsFor(digits,patientDebt.data.currency)!==null&&<div className={`${styles.carried} ${styles.toolbar}`}>
    <span>{t("folios.inpatientBanner",{wip:formatMinor(patientDebt.data?.summary?.totalWipMinor??0,decimalsFor(digits,patientDebt.data.currency)??0,currencyName(patientDebt.data.currency),lang)})}</span>
    <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>flow.go("folios")}>{t("folios.openFolios")} ({Number(patientDebt.data?.summary?.admittedCount??0)})</button>
   </div>}
   <div className={drawn.chipRow} role="group" aria-label={t("s04.origin")}>
    {([
     ["ALL",t("s04.catAll"),catCounts.ALL],
     ["MEDICATION",t("s04.catMed"),catCounts.MEDICATION],
     ["LAB_TEST",t("s04.catLab"),catCounts.LAB_TEST],
     ["IMAGING",t("s04.catImg"),catCounts.IMAGING],
     ["OTHER",t("s04.catOther"),catCounts.OTHER],
    ] as const).map(([key,label,count])=>(
     <button key={key} type="button" aria-pressed={catFilter===key} onClick={()=>setCatFilter(key)}>{label}<em>{count}</em></button>
    ))}
   </div>
   {quickIsCash&&noOpenShift&&<div role="status" className={`${styles.notice} ${styles.noticeWarn}`}><p>{t("s04.noShift")}</p>
    <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>flow.go("S07")}><Clock aria-hidden="true"/>{t("s07.open")}</button></div>}
   <Status a={quickAct}/>
   {result&&<div className={styles.notice} role="status">
    <div className={styles.row}>
     <Badge status={result.status}/>
     <span>{result.receiptNumber?t("s04.paidNotice",{receipt:String(result.receiptNumber)}):""}</span>
    </div>
    {notTaken&&<p className={styles.noticeWarn}>{t("s04.splitNotComplete",{reason:String(notTaken.failureCode??"")})}</p>}
    <div className={styles.row}>
     {result.status==="CONFIRMED"&&result.paymentId&&<button type="button" className={styles.btn} onClick={()=>flow.go("S05",{paymentId:String(result.paymentId)})}><Printer aria-hidden="true"/>{t("s05.print")}</button>}
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>setResult(null)}><X aria-hidden="true"/>{t("common.cancel")}</button>
    </div>
    {(result.status==="UNKNOWN_PENDING_LOOKUP"||result.status==="INITIATED")&&<>
     <p className={styles.noticeWarn}>{t("s04.unknown")}</p>
     <button type="button" className={styles.btn} disabled={lookupAct.busy} onClick={()=>void lookupAct.run(()=>call<Row>("POST","payments/"+result.paymentId+"/lookup"),r=>setResult(r))}><Search aria-hidden="true"/>{lookupAct.busy?t("common.working"):t("s04.lookup")}</button>
     <Status a={lookupAct}/></>}
   </div>}
   <Listing load={invoices} empty={filteredUnpaid.length===0}>
    <div className="list-rows-wrap"><table className="list-rows"><caption className={styles.hint}>{t("s04.queueTitle")}</caption>
     <thead><tr><th scope="col">{t("s04.patient")}</th><th scope="col">{dw.from}</th><th scope="col">{dw.billByCat}</th><th scope="col" className={styles.num}>{t("common.balance")}</th><th scope="col" className={styles.num}>{t("s04.outstandingDebt")}</th><th scope="col">{t("common.actions")}</th></tr></thead>
     <tbody>{filteredUnpaid.map(i=>{
      const meta=catMeta(i.orderCategory);
      const isNew=flow.newQueueIds.includes(i.invoiceId);
      const outDebt=Number(i.outstandingDebtMinor??(Number(i.unbilledWipMinor??0)+Number(i.patientDueMinor??0)));
      return <tr key={i.invoiceId} className={isNew?styles.queueRowNew:undefined}>
       <td data-label={t("s04.patient")} data-primary=""><Who name={shownName(i,refName)} sub={i.isAdmitted&&i.wardCode?String(i.wardCode)+" · "+String(i.bedCode??""):undefined}/></td>
       <td data-label={dw.from}><span className={`${styles.badge} ${meta.cls}`}>{meta.label}</span>{isNew&&<span className={styles.newTag}>{t("s04.newTag")}</span>}<span className={styles.refSub}>{i.invoiceNumber??"—"}</span></td>
       <td data-label={dw.billByCat}>{i.orderSummary??i.invoiceNumber??"—"}</td>
       <td className={styles.num} data-label={t("common.balance")}><Money minor={i.patientDueMinor} currency={i.currency}/></td>
       <td className={styles.num} data-label={t("s04.outstandingDebt")}><strong><Money minor={outDebt} currency={i.currency}/></strong>{Number(i.unbilledWipMinor??0)>0&&<span className={styles.refSub}>4181: <Money minor={i.unbilledWipMinor} currency={i.currency}/></span>}</td>
       <td data-label={t("common.actions")} data-action=""><div className={styles.rowActions}>
        <button type="button" className={styles.btn} disabled={quickAct.busy||act.busy||!quickTt||(quickNeedsRef&&quickExt.trim()==="")} onClick={()=>markOrderPaid(i)}><Check aria-hidden="true"/>{t("s04.markPaid")}</button>
        <button type="button" className={`${styles.btn} ${inv===i.invoiceId&&payMode==="queued"?"":styles.btnSecondary}`} aria-pressed={inv===i.invoiceId&&payMode==="queued"} disabled={act.busy||quickAct.busy} onClick={()=>pickInvoice(i)}><Banknote aria-hidden="true"/>{t("s04.selectDetails")}</button>
       </div></td>
      </tr>;
     })}</tbody></table></div>
   </Listing><Pager list={unpaid}/></section>
   <section className={styles.panel} aria-labelledby="s04-dc">
    <div className={styles.toolbar}>
     <div>
      <div className={styles.queueHeading}>
       <h2 id="s04-dc">{t("folios.dischargeModuleTitle")}</h2>
       <span className={styles.liveChip}>{t("s04.liveSync")} · {Number(patientDebt.data?.summary?.admittedCount??patientDebt.data?.total??0)}</span>
      </div>
      <p className={styles.hint}>{t("folios.dischargeModuleSub")}</p>
     </div>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>flow.go("folios")}>{t("folios.openFolios")}</button>
    </div>
    <PrintPreview doc={clearanceDoc} title={clearanceDocTitle||t("folios.previewSummary")} onClose={()=>setClearanceDoc(null)}/>
    <Status a={docAct}/><Status a={interimAct}/>
    <Listing load={patientDebt} empty={(patientDebt.data?.items??[]).length===0}>
     <div className="list-rows-wrap"><table className="list-rows"><caption className={styles.hint}>{t("folios.dischargeModuleTitle")}</caption>
      <thead><tr>
       <th scope="col">{t("s04.patient")}</th>
       <th scope="col">{t("folios.wardBed")}</th>
       <th scope="col" className={styles.num}>{t("folios.wipShort")}</th>
       <th scope="col" className={styles.num}>{t("folios.billedDue")}</th>
       <th scope="col" className={styles.num}>{t("folios.outstandingDebt")}</th>
       <th scope="col" className={styles.num}>{t("folios.deposits")}</th>
       <th scope="col" className={styles.num}>{t("folios.netPayable")}</th>
       <th scope="col">{t("common.status")}</th>
       <th scope="col">{t("common.actions")}</th>
      </tr></thead>
      <tbody>{(patientDebt.data?.items??[]).map(r=>{
       const outDebt=Number(r.outstandingDebtMinor??(Number(r.unbilledWipMinor??0)+Number(r.billedDueMinor??0)));
       const isCleared=Boolean(r.cleared);
       return <tr key={r.accountId}>
        <td data-label={t("s04.patient")} data-primary=""><Who name={String(r.patientName??"—")} sub={r.latestCareLabel?String(r.latestCareLabel):undefined}/></td>
        <td data-label={t("folios.wardBed")}><strong>{r.wardCode??"—"} · {r.bedCode??"—"}</strong>{r.dischargeProposed&&<span className={`${styles.badge} ${styles.warn}`}>{t("folios.dischargeProposed")}</span>}</td>
        <td className={styles.num} data-label={t("folios.wipShort")}><Money minor={r.unbilledWipMinor??0} currency={r.currency}/></td>
        <td className={styles.num} data-label={t("folios.billedDue")}><Money minor={r.billedDueMinor??0} currency={r.currency}/></td>
        <td className={styles.num} data-label={t("folios.outstandingDebt")}><strong><Money minor={outDebt} currency={r.currency}/></strong></td>
        <td className={styles.num} data-label={t("folios.deposits")}><Money minor={r.depositsHeldMinor??0} currency={r.currency}/></td>
        <td className={styles.num} data-label={t("folios.netPayable")}><strong><Money minor={r.netPayableMinor??0} currency={r.currency}/></strong></td>
        <td data-label={t("common.status")}><span className={`${styles.badge} ${isCleared?styles.ok:styles.warn}`}>{isCleared?t("folios.cleared"):t("folios.uncleared")}</span></td>
        <td data-label={t("common.actions")}><div className={styles.rowActions}>
         <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={docAct.busy||interimAct.busy} onClick={()=>void docAct.run(()=>call<PrintedDoc>("POST",`print/accounts/${r.accountId}/preview-summary`,{body:{locale:lang}}),doc=>{setClearanceDocTitle(t("folios.previewSummary"));setClearanceDoc(doc);})}><Eye aria-hidden="true"/>{t("folios.previewSummary")}</button>
         {isCleared?(
          <button type="button" className={styles.btn} disabled={docAct.busy||interimAct.busy} onClick={()=>void docAct.run(()=>call<PrintedDoc>("POST",`print/accounts/${r.accountId}/discharge-receipt`,{body:{locale:lang}}),doc=>{setClearanceDocTitle(t("folios.dischargeReceipt"));setClearanceDoc(doc);})}><ShieldCheck aria-hidden="true"/>{t("folios.dischargeReceipt")}</button>
         ):Number(r.unbilledWipMinor??0)>0?(
          <button type="button" className={styles.btn} disabled={interimAct.busy||docAct.busy} onClick={()=>void interimAct.run(()=>call<{invoice?:Row}>("POST",`folios/${r.accountId}/interim-bill`,{body:{}}),res=>{flow.refreshQueue();invoices.reload();patientDebt.reload();if(res.invoice&&Number(res.invoice.patientDueMinor??0)>0)pickInvoice(res.invoice);})}><FileCheck aria-hidden="true"/>{t("folios.settleInterim")}</button>
         ):(
          <button type="button" className={styles.btn} onClick={()=>{const match=(invoices.data??[]).find(i=>i.accountId===r.accountId||i.patientRef===r.patientRef);if(match)pickInvoice(match);else flow.go("folios");}}><Banknote aria-hidden="true"/>{t("folios.payRemaining")}</button>
         )}
        </div></td>
       </tr>;
      })}</tbody></table></div>
    </Listing>
   </section>
  <section className={styles.panel} aria-labelledby="s04-t">
   <div className={styles.toolbar}>
    <h2 id="s04-t">{payMode==="manual"?dw.otherPayment:t("s04.title")}</h2>
    <div className={styles.modeSwitch} role="group" aria-label={t("s04.title")}>
     <button type="button" className={styles.queueTab} aria-pressed={payMode==="queued"} onClick={()=>setPayMode("queued")}>{t("s04.modeQueued")}</button>
     <button type="button" className={styles.queueTab} aria-pressed={payMode==="manual"} onClick={()=>setPayMode("manual")}>{dw.otherPayment}</button>
    </div>
   </div>
   {shifts.failure&&<FailureView failure={shifts.failure} onRetry={shifts.reload}/>}
   {tenders.loading?<Loading/>:tenders.failure?<FailureView failure={tenders.failure} onRetry={tenders.reload}/>:td.length===0&&<p className={`${styles.notice} ${styles.noticeWarn}`}>{t("s04.noTender")}</p>}
   {payMode==="queued"?<>
    {(isCash||(split&&tt2?.kind==="CASH"))&&noOpenShift&&<div role="status" className={`${styles.notice} ${styles.noticeWarn}`}><p>{t("s04.noShift")}</p>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>flow.go("S07")}><Clock aria-hidden="true"/>{t("s07.open")}</button></div>}
    {invoice&&<div className={`${styles.carried} ${styles.toolbar}`} role="status">
     <span><strong>{shownName(invoice,refName)}</strong> · {t("s03.number")} {invoice.invoiceNumber??"—"} · {t("common.balance")}: <Money minor={invoice.patientDueMinor} currency={cur}/></span>
     <div className={styles.row}>
      <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={decimalsFor(digits,cur)===null} onClick={()=>{const dec=decimalsFor(digits,cur);if(dec===null)return;const formatted=minorToMajorInput(invoice.patientDueMinor,dec);setAmount(formatted);if(isCash)setReceived(formatted);change();}}><Banknote aria-hidden="true"/>{t("s04.exact")}</button>
      <button type="button" className={`${styles.btn} ${split?"":styles.btnSecondary}`} aria-pressed={split} onClick={()=>{setSplit(s=>!s);setAmount2("");change();}}><Percent aria-hidden="true"/>{t("s04.splitToggle")}</button>
     </div>
    </div>}
    <form className={styles.grid} onSubmit={e=>{e.preventDefault();if(!bad)setConfirming(true);}}>
     <Field id="s04-i" label={t("s04.invoice")} hint={n.pick(inv)}><select id="s04-i" className={styles.input} value={inv} onChange={e=>{const found=(invoices.data??[]).find(x=>x.invoiceId===e.target.value);if(found)pickInvoice(found);else{setInv(e.target.value);change();}}} required>
      <option value="">{t("common.select")}</option>{(invoices.data??[]).map(i=><option key={i.invoiceId} value={i.invoiceId}>#{i.invoiceNumber} · {shownName(i,refName)} · {i.orderSummary??i.currency}</option>)}</select></Field>
     <Field id="s04-te" label={t("s04.tender")} hint={n.pick(tender)}><select id="s04-te" className={styles.input} value={tender} onChange={e=>{setTender(e.target.value);change();}} required>
      <option value="">{t("common.select")}</option>{td.map(x=><option key={x.code} value={x.code}>{opt(String(x.code))}</option>)}</select></Field>
     <AmountField id="s04-a" label={`${t("s04.amount")} ${cur}`.trim()} value={amount} onChange={v=>{setAmount(v);change();}} amount={amt} describedBy="s04-due"
      error={minor!==null&&minor<=0?t("amount.positive"):minor!==null&&invoice&&totalPaying>Number(invoice.patientDueMinor)?t("s04.overDue"):null}/>
     {isCash&&<AmountField id="s04-r" label={`${t("s04.received")} ${cur}`.trim()} value={received} onChange={v=>{setReceived(v);change();}} amount={rec} error={minor!==null&&recMinor!==null&&recMinor<minor?t("s04.receivedLow"):null}/>}
     {tt&&!isCash&&<Field id="s04-x" label={t("s04.external")} hint={tt.requiresGateway?undefined:n.need(ext)}><input id="s04-x" className={styles.input} value={ext} onChange={e=>{setExt(e.target.value);change();}} maxLength={120} required={!tt.requiresGateway}/></Field>}
     {split&&<>
      <Field id="s04-te2" label={t("s04.secondTender")} hint={n.pick(tender2)} error={isCash&&tt2?.kind==="CASH"?t("s04.splitTwoCash"):null}><select id="s04-te2" className={styles.input} value={tender2} onChange={e=>{setTender2(e.target.value);change();}}>
       <option value="">{t("common.select")}</option>{td.map(x=><option key={x.code} value={x.code}>{opt(String(x.code))}</option>)}</select></Field>
      <AmountField id="s04-a2" label={`${t("s04.secondAmount")} ${cur}`.trim()} value={amount2} onChange={v=>{setAmount2(v);change();}} amount={amt2}
       error={minor2!==null&&minor2<=0?t("amount.positive"):null}/>
      {tt2&&tt2.kind!=="CASH"&&<Field id="s04-x2" label={t("s04.external")} hint={tt2.requiresGateway?undefined:n.need(ext2)}><input id="s04-x2" className={styles.input} value={ext2} onChange={e=>{setExt2(e.target.value);change();}} maxLength={120} required={!tt2.requiresGateway}/></Field>}
     </>}
     <FormActions primary={t("s04.submit")} disabled={bad||act.busy} busy={act.busy} busyLabel={t("common.working")} primaryClassName={styles.btn}/>
    </form>
    {isCash&&minor!==null&&recMinor!==null&&recMinor>=minor&&<p className={styles.hint}>{t("s04.change")}: <Money minor={recMinor-minor} currency={cur}/></p>}
    <Status a={act} retry={submit}/>
   </>:<>
    {manIsCash&&noOpenShift&&<div role="status" className={`${styles.notice} ${styles.noticeWarn}`}><p>{t("s04.noShift")}</p>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>flow.go("S07")}><Clock aria-hidden="true"/>{t("s07.open")}</button></div>}
    <form className={styles.grid} onSubmit={e=>{e.preventDefault();submitManual();}}>
     <Picker><PatientPicker id="s04-mp" lang={lang} label={t("s04.patient")} value={manPatient} onChange={v=>{setManPatient(v);manualAct.fresh();}}/></Picker>
     <Field id="s04-mpre" label={t("s04.manualPreset")}><select id="s04-mpre" className={styles.input} value={manPreset} onChange={e=>applyPreset(e.target.value)}>
      <option value="">{t("s04.manualCustom")}</option>
      {activeCodes.map(c=>{
       const tp=activeTariffs.find(p=>(p.charge_code===c.code||p.chargeCode===c.code)&&p.currency===c.currency);
       const dec=decimalsFor(digits,c.currency);
       const priceStr=tp&&dec!==null?` · ${formatMinor(tp.unitPriceMinor,dec,currencyName(c.currency),lang)}`:"";
       return <option key={c.code} value={c.code}>{c.code} · {c.description}{priceStr}</option>;
      })}
     </select></Field>
     <Field id="s04-mcat" label={t("s04.manualCategory")}><select id="s04-mcat" className={styles.input} value={manCategory} onChange={e=>{setManCategory(e.target.value);manualAct.fresh();}}>
      <option value="CONSULTATION">{t("opt.CONSULTATION")}</option>
      <option value="DISPENSE">{t("opt.DISPENSE")}</option>
      <option value="LAB_TEST">{t("opt.LAB_TEST")}</option>
      <option value="IMAGING">{t("opt.IMAGING")}</option>
      <option value="BED">{t("opt.BED")}</option>
      <option value="REGISTRATION">{t("opt.REGISTRATION")}</option>
      <option value="OTHER">{t("opt.OTHER")}</option>
     </select></Field>
     <Field id="s04-mdes" label={t("s04.manualDesc")} hint={n.need(manDesc)}><input id="s04-mdes" className={styles.input} value={manDesc} onChange={e=>{setManDesc(e.target.value);manualAct.fresh();}} maxLength={160} required/></Field>
     <Field id="s04-mcur" label={t("common.currency")} hint={n.pick(manCur)}><select id="s04-mcur" className={styles.input} value={manCur} onChange={e=>{setManCur(e.target.value);manualAct.fresh();}} required>
      <option value="">{t("common.select")}</option>{activeCurs.map(c=><option key={c.code} value={c.code}>{c.code}</option>)}</select></Field>
     <AmountField id="s04-ma" label={`${t("s04.amount")} ${manCur}`.trim()} value={manAmount} onChange={v=>{setManAmount(v);if(manIsCash)setManReceived(v);manualAct.fresh();}} amount={manAmt}
      error={manMinor!==null&&manMinor<=0?t("amount.positive"):null}/>
     <Field id="s04-mte" label={t("s04.tender")} hint={n.pick(manTender)}><select id="s04-mte" className={styles.input} value={manTender} onChange={e=>{setManTender(e.target.value);manualAct.fresh();}} required>
      <option value="">{t("common.select")}</option>{td.map(x=><option key={x.code} value={x.code}>{opt(String(x.code))}</option>)}</select></Field>
     {manIsCash&&<AmountField id="s04-mr" label={`${t("s04.received")} ${manCur}`.trim()} value={manReceived} onChange={v=>{setManReceived(v);manualAct.fresh();}} amount={manRec}
      error={manMinor!==null&&manRecMinor!==null&&manRecMinor<manMinor?t("s04.receivedLow"):null}/>}
     {manTt&&!manIsCash&&<Field id="s04-mx" label={t("s04.external")} hint={manTt.requiresGateway?undefined:n.need(manExt)}><input id="s04-mx" className={styles.input} value={manExt} onChange={e=>{setManExt(e.target.value);manualAct.fresh();}} maxLength={120} required={!manTt.requiresGateway}/></Field>}
     <FormActions primary={t("s04.submit")} disabled={manBad||manualAct.busy} busy={manualAct.busy} busyLabel={t("common.working")} primaryClassName={styles.btn}/>
    </form>
    {manIsCash&&manMinor!==null&&manRecMinor!==null&&manRecMinor>=manMinor&&<p className={styles.hint}>{t("s04.change")}: <Money minor={manRecMinor-manMinor} currency={manCur}/></p>}
    <Status a={manualAct} retry={submitManual}/>
   </>}
  </section>
  {/* The drawn chart of the desk: what is still to collect, per service, in the main currency of the queue (never two currencies added). */}
  {(()=>{const cur=Object.entries(unpaid.items.reduce<Record<string,number>>((m,r)=>{const c=String(r.currency??"");if(c)m[c]=(m[c]??0)+1;return m;},{})).sort((a,b)=>b[1]-a[1])[0]?.[0]??"";
   const byCat:Point[]=[...unpaid.items.filter(r=>r.currency===cur).reduce((m,r)=>{const k=catMeta(r.orderCategory).label;return m.set(k,(m.get(k)??0)+Number(r.patientDueMinor??0));},new Map<string,number>())].filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);
   return byCat.length>0?<DGrid><DCard id="s04-cat" title={dw.toCollect} sub={cur}><DBars list={byCat} show={v=>money(v,cur)}/></DCard></DGrid>:null;})()}
  {/* The charge work lists are on the Charges page as drawn; they stay here, folded, for the cashier who has no Charges page. */}
  <details className={drawn.more}><summary>{dw.chargeLists}</summary><CaptureLists/></details>
  <Confirm open={confirming} title={t("s04.submit")} body={t("s04.confirmBody",{amount:amt.decimals!==null?formatMinor(totalPaying,amt.decimals,currencyName(amt.currency),lang):""})} confirmLabel={t("s04.submit")} busy={act.busy} onCancel={()=>setConfirming(false)} onConfirm={submit}/>
 </>;
}

/* ------------------------------------------------------------------ S05 receipt */
export function S05(){
 const {t,lang}=useBilling();const act=useAction();const flow=useBillingFlow();
 // A payment just taken at the cashier is already chosen.
 const [sel,setSel]=useState(flow.carry.paymentId??"");const [dlg,setDlg]=useState(false);const [printed,setPrinted]=useState<PrintedDoc|null>(null);
 const pays=useLoad<Row[]>(s=>call("GET","payments",{signal:s,query:{status:"CONFIRMED"}}),[]);
 const rec=useLoad<Row>(s=>sel?call("GET","payments/"+sel+"/receipt",{signal:s}):Promise.resolve({ok:true as const,status:200,data:{} as Row}),[sel]);
 const r=rec.data??({} as Row);const paymentLabel=usePaymentLabel();
 const dw=useDrawnWords();const [rq,setRq]=useState("");const opt=useOptionLabel();
 const allPays=pays.data??[];const term=rq.trim().toLowerCase();
 const shownPays=term?allPays.filter(p=>`${p.receiptNumber??""} ${p.tenderCode??""} ${p.externalRef??""}`.toLowerCase().includes(term)):allPays;
 return <>
  {/* As drawn: the receipts as a list card (search, "n of m", chips), Receipt, Patient, Category, How, Amount, State; the chosen one opens below with its print actions.
      Payments carry no patient and no service category yet (backends 2 and 11): those cells say "—" and only the "All" chip has a count. */}
  <section className={drawn.card+" "+drawn.list} aria-label={dw.receipts}>
   <DFilter label={dw.receipts} query={rq} onQuery={setRq} shown={shownPays.length} total={allPays.length} chip="" chips={[{key:"",label:dw.all,count:allPays.length}]}/>
   <Listing load={pays} empty={shownPays.length===0}>
    <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{dw.receipts}</caption>
     <thead><tr><th scope="col">{dw.receipt}</th><th scope="col">{dw.patient}</th><th scope="col">{dw.category}</th><th scope="col">{dw.how}</th><th scope="col" className={styles.num}>{dw.amount}</th><th scope="col">{dw.state}</th><th scope="col">{t("common.actions")}</th></tr></thead>
     <tbody>{shownPays.map(p=><tr key={p.paymentId}>
      <td data-label={dw.receipt} data-primary=""><b>{p.receiptNumber??"—"}</b><span className={styles.refSub}><When value={p.createdAt}/></span></td>
      <td data-label={dw.patient}>{typeof p.patientName==="string"&&p.patientName?<Who name={p.patientName}/>:"—"}</td>
      <td data-label={dw.category}>—</td>
      <td data-label={dw.how}>{opt(String(p.tenderCode??""))}</td>
      <td className={styles.num} data-label={dw.amount}><Money minor={p.amountMinor} currency={p.currency}/></td>
      <td data-label={dw.state}><Badge status={p.status}/></td>
      <td data-label={t("common.actions")} data-action=""><button type="button" className={sel===p.paymentId?"button-primary":"button-secondary"} aria-pressed={sel===p.paymentId} onClick={()=>{setSel(p.paymentId);setPrinted(null);}}><Eye aria-hidden="true"/>{dw.showReceipt}</button></td>
     </tr>)}</tbody></table></div>
   </Listing></section>
  <section className={styles.panel} aria-labelledby="s05-t"><h2 id="s05-t">{t("s05.title")}</h2>
  <Field id="s05-p" label={t("s05.pick")}><select id="s05-p" className={styles.input} value={sel} onChange={e=>{setSel(e.target.value);setPrinted(null);}}>
   <option value="">{t("common.select")}</option>{(pays.data??[]).map(p=><option key={p.paymentId} value={p.paymentId}>{paymentLabel(p)}</option>)}</select></Field>
  {sel&&<p><RecordLink href={recordPath("payment",sel)} label={DETAIL_TEXT[lang].openRecord}/></p>}
  {pays.failure&&<FailureView failure={pays.failure} onRetry={pays.reload}/>}
  {sel&&<Listing load={rec} empty={!rec.data?.receiptNumber}>
   <PrintPreview doc={printed} title={t("s05.official")} onClose={()=>setPrinted(null)}/>
   <div className={styles.receipt} aria-label={t("s05.title")}>
    <p>{t("s05.number")}: <strong>{r.receiptNumber}</strong> · {t("s03.number")}: {r.invoiceNumber}</p>
    <p>{t("common.amount")}: <Money minor={r.amountMinor??0} currency={r.currency}/> ({r.tenderCode})</p>
    {r.changeMinor!=null&&<p>{t("s04.change")}: <Money minor={r.changeMinor} currency={r.currency}/></p>}
    <p>{t("s05.balanceAfter")}: <Money minor={r.balanceAfterMinor??0} currency={r.currency}/></p>
    <p className={styles.hint}><When value={r.issuedAt}/></p></div>
   <div className={`${styles.row} ${styles.noPrint}`}><button type="button" className={styles.btn} onClick={()=>setDlg(true)}><Printer aria-hidden="true"/>{t("s05.print")}</button>
    {/* A part payment (the invoice is not yet settled) also gets an acknowledgement of the amount received on account. */}
    {Number(r.balanceAfterMinor??0)>0&&<button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={act.busy} onClick={()=>void act.run(()=>call<PrintedDoc>("POST","print/advance-acknowledgments/"+sel,{body:{locale:lang}}),p=>setPrinted(p))}><Printer aria-hidden="true"/>{t("print.advance")}</button>}</div>
   <Status a={act}/></Listing>}
  <Confirm open={dlg} title={t("s05.print")} body={t("s05.printBody")} confirmLabel={t("s05.print")} busy={act.busy} onCancel={()=>setDlg(false)}
   onConfirm={()=>void act.run(()=>call<PrintedDoc>("POST","payments/"+sel+"/receipt/print",{body:{locale:lang}}),p=>{setPrinted(p);setDlg(false);})}/>
  {/* The drawn charts of this page (DrawnInsights.tsx). */}<ReceiptsInsight/>
  </section>
 </>;
}

/* ------------------------------------------------------------------ S06 refund and reversal */
export function S06(){
 const {t,lang}=useBilling();const {can}=useBillingFlow();const act=useAction();const rowAct=useAction();const printAct=useAction();const n=useNotes();
 const [pay,setPay]=useState("");const [amount,setAmount]=useState("");const [reason,setReason]=useState("");
 // base: "refunds" (a payment given back) or "deposit-refunds" (an advance deposit given back, V511). Both follow request, decision by another person, settle.
 const [dlg,setDlg]=useState<{kind:"approve"|"reject"|"settle";id:string;base:"refunds"|"deposit-refunds"}|null>(null);const [note,setNote]=useState("");const [ref,setRef]=useState("");
 const [printedRefund,setPrintedRefund]=useState<PrintedDoc|null>(null);
 const pays=useLoad<Row[]>(s=>call("GET","payments",{signal:s,query:{status:"CONFIRMED"}}),[act.done,rowAct.done]);
 const refunds=useLoad<Row[]>(s=>call("GET","refunds",{signal:s}),[act.done,rowAct.done]);
 const depositRefunds=useLoad<Row[]>(s=>call("GET","deposit-refunds",{signal:s}),[act.done,rowAct.done]);
 useAutoRefresh(refunds.reload,!act.busy&&!rowAct.busy&&!dlg);
 useAutoRefresh(depositRefunds.reload,!act.busy&&!rowAct.busy&&!dlg);
 const p=(pays.data??[]).find(x=>x.paymentId===pay);const amt=useAmount(amount,p?.currency);const minor=amt.minor;
 const bad=!p||minor===null||minor<=0||minor>Number(p?.amountMinor)||reason.trim()==="";const paymentLabel=usePaymentLabel();
 const dw=useDrawnWords();const [askOpen,setAskOpen]=useState(false);
 return <>
  {can("m19:refund_request")&&<DShortcuts items={[{key:"ask",label:askOpen?dw.closeForm:dw.askRefund,onClick:()=>setAskOpen(v=>!v)}]}/>}
  {(askOpen||!can("m19:refund_request"))&&<>
  <section className={styles.panel} aria-labelledby="s06-t"><h2 id="s06-t">{t("s06.title")}</h2>
   {pays.failure&&<FailureView failure={pays.failure} onRetry={pays.reload}/>}
   <form className={styles.grid} onSubmit={e=>{e.preventDefault();if(bad)return;void act.run(()=>call("POST","payments/"+pay+"/refunds",{body:{amountMinor:minor,reason:reason.trim()}}),()=>{setAmount("");setReason("");});}}>
    <Field id="s06-p" label={t("s06.payment")} hint={n.pick(pay)}><select id="s06-p" className={styles.input} value={pay} onChange={e=>{setPay(e.target.value);act.fresh();}} required>
     <option value="">{t("common.select")}</option>{(pays.data??[]).map(x=><option key={x.paymentId} value={x.paymentId}>{paymentLabel(x)}</option>)}</select></Field>
    <AmountField id="s06-a" label={`${t("common.amount")} ${amt.currency}`.trim()} value={amount} onChange={v=>{setAmount(v);act.fresh();}} amount={amt}
     error={minor!==null&&minor<=0?t("amount.positive"):minor!==null&&p&&minor>Number(p.amountMinor)?t("s06.overPayment"):null}/>
    <Field id="s06-r" label={t("common.reason")} hint={n.need(reason)}><input id="s06-r" className={styles.input} value={reason} onChange={e=>{setReason(e.target.value);act.fresh();}} maxLength={240} required/></Field>
    <FormActions primary={t("s06.request")} disabled={bad||act.busy} busy={act.busy} busyLabel={t("common.working")} primaryClassName={styles.btn}/>
   </form><p className={styles.hint}>{t("s06.note")}</p><Status a={act}/></section>
  </>}
  <section className={styles.panel} aria-labelledby="s06-l"><h2 id="s06-l">{t("s06.list")}</h2>
   <PrintPreview doc={printedRefund} title={t("s06.printCredit")} onClose={()=>setPrintedRefund(null)}/>
   <Listing load={refunds} empty={(refunds.data??[]).length===0}>
    <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{t("s06.list")}</caption>
     <thead><tr><th scope="col">{t("common.reason")}</th><th scope="col" className={styles.num}>{t("common.amount")}</th><th scope="col">{t("common.status")}</th><th scope="col">{t("common.actions")}</th></tr></thead>
     <tbody>{(refunds.data??[]).map(r=><tr key={r.refundId}><td data-label={t("common.reason")} data-primary="">{r.reason}</td><td data-label={t("common.amount")} className={styles.num}><Money minor={r.amountMinor} currency={r.currency}/></td><td data-label={t("common.status")}><Badge status={r.status}/></td>
      <td data-label={t("common.actions")} data-action=""><div className={styles.row}>
       {r.status==="REQUESTED"&&<><button type="button" className={styles.btn} onClick={()=>{setNote("");setDlg({kind:"approve",id:r.refundId,base:"refunds"});}}><Check aria-hidden="true"/>{t("s06.approve")}</button>
        <button type="button" className={`${styles.btn} ${styles.btnDanger}`} onClick={()=>{setNote("");setDlg({kind:"reject",id:r.refundId,base:"refunds"});}}><X aria-hidden="true"/>{t("s06.reject")}</button></>}
       {r.status==="APPROVED"&&<button type="button" className={styles.btn} onClick={()=>{setRef("");setDlg({kind:"settle",id:r.refundId,base:"refunds"});}}><CircleCheck aria-hidden="true"/>{t("s06.settle")}</button>}
       {r.status==="SETTLED"&&<button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={printAct.busy} onClick={()=>void printAct.run(()=>call<PrintedDoc>("POST","print/credit-notes/"+r.refundId,{body:{locale:lang}}),doc=>setPrintedRefund(doc))}><Printer aria-hidden="true"/>{t("s06.printCredit")}</button>}
       {(r.status==="APPROVED"||r.status==="SETTLED")&&<button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={printAct.busy} onClick={()=>void printAct.run(()=>call<PrintedDoc>("POST","print/cash-authorizations/"+r.refundId,{body:{locale:lang}}),doc=>setPrintedRefund(doc))}><Printer aria-hidden="true"/>{t("print.cashAuthorization")}</button>}
      </div></td></tr>)}</tbody></table></div>
   </Listing><Status a={rowAct}/><Status a={printAct}/></section>
  <section className={styles.panel} aria-labelledby="s06-d"><h2 id="s06-d">{t("s06.depositList")}</h2>
   <Listing load={depositRefunds} empty={(depositRefunds.data??[]).length===0}>
    <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{t("s06.depositList")}</caption>
     <thead><tr><th scope="col">{t("s05.number")}</th><th scope="col">{t("common.reason")}</th><th scope="col" className={styles.num}>{t("common.amount")}</th><th scope="col">{t("common.status")}</th><th scope="col">{t("common.actions")}</th></tr></thead>
     <tbody>{(depositRefunds.data??[]).map(r=><tr key={r.refundId}><td data-label={t("s05.number")} data-primary="">{String(r.depositReceiptNumber??"")}</td><td data-label={t("common.reason")}>{r.reason}</td><td data-label={t("common.amount")} className={styles.num}><Money minor={r.amountMinor} currency={r.currency}/></td><td data-label={t("common.status")}><Badge status={r.status}/></td>
      <td data-label={t("common.actions")} data-action=""><div className={styles.row}>
       {r.status==="REQUESTED"&&!r.requestedByMe&&can("m19:refund_approve")&&<><button type="button" className={styles.btn} onClick={()=>{setNote("");setDlg({kind:"approve",id:r.refundId,base:"deposit-refunds"});}}><Check aria-hidden="true"/>{t("s06.approve")}</button>
        <button type="button" className={`${styles.btn} ${styles.btnDanger}`} onClick={()=>{setNote("");setDlg({kind:"reject",id:r.refundId,base:"deposit-refunds"});}}><X aria-hidden="true"/>{t("s06.reject")}</button></>}
       {r.status==="APPROVED"&&can("m19:cashier")&&<button type="button" className={styles.btn} onClick={()=>{setRef("");setDlg({kind:"settle",id:r.refundId,base:"deposit-refunds"});}}><CircleCheck aria-hidden="true"/>{t("s06.settle")}</button>}
      </div></td></tr>)}</tbody></table></div>
   </Listing></section>
  <Confirm open={dlg?.kind==="approve"||dlg?.kind==="reject"} title={dlg?.kind==="approve"?t("s06.approve"):t("s06.reject")} body={t("s06.note")} confirmLabel={dlg?.kind==="approve"?t("s06.approve"):t("s06.reject")} danger={dlg?.kind==="reject"} busy={rowAct.busy} onCancel={()=>setDlg(null)}
   onConfirm={()=>void rowAct.run(()=>call("POST",dlg!.base+"/"+dlg!.id+"/decision",{body:{decision:dlg!.kind==="approve"?"APPROVE":"REJECT",note:note.trim()||undefined}}),()=>setDlg(null))}>
   <Field id="s06-n" label={t("s06.decisionNote")}><input id="s06-n" className={styles.input} value={note} onChange={e=>setNote(e.target.value)} maxLength={240}/></Field></Confirm>
  <Confirm open={dlg?.kind==="settle"} title={t("s06.settle")} body={dlg?.base==="deposit-refunds"?t("s06.depositSettleBody"):t("s06.settleBody")} confirmLabel={t("s06.settle")} busy={rowAct.busy} disabled={ref.trim()===""} onCancel={()=>setDlg(null)}
   onConfirm={()=>void rowAct.run(()=>call("POST",dlg!.base+"/"+dlg!.id+"/settle",{body:{settlementRef:ref.trim()}}),()=>setDlg(null))}>
   <Field id="s06-s" label={t("s06.settlementRef")} hint={n.need(ref)}><input id="s06-s" className={styles.input} value={ref} onChange={e=>setRef(e.target.value)} maxLength={160} required/></Field></Confirm>
 </>;
}

/* ------------------------------------------------------------------ S07 shifts */
/**
 * The note and coin values a cashier counts, in the minor unit of the hospital's cash currency, from the M19 facility setting
 * "cash_denominations" (admin panel). Nothing is assumed: with no saved value, or more than one approved currency, the counted total is typed.
 */
function useDenominations(currency:string|undefined,activeCurrencies:Row[]){
 const settings=useLoad<{settings?:Row[]}>(s=>call("GET","settings",{signal:s}),[]);
 const row=(settings.data?.settings??[]).find(x=>x.key==="cash_denominations");
 const raw=row&&Number(row.version)>0?row.value:null;
 const values=Array.isArray(raw)&&raw.length>0&&raw.every(v=>Number.isSafeInteger(v)&&v>0)?[...(raw as number[])].sort((a,b)=>b-a):null;
 const single=activeCurrencies.length===1&&String(activeCurrencies[0].code)===currency;
 return single?values:null;
}
export function S07(){
 const {t,lang,digits,currencyName}=useBilling();const act=useAction();const rowAct=useAction();const n=useNotes();const printAct=useAction();const [printed,setPrinted]=useState<PrintedDoc|null>(null);const [printId,setPrintId]=useState<string|null>(null);
 const [cur,setCur]=useState("");const [flt,setFlt]=useState("0");const [counted,setCounted]=useState("");const [why,setWhy]=useState("");
 // The daily cash report covers a period the person chooses (facility time); nothing is assumed about when a hospital day starts.
 const [from,setFrom]=useState("");const [until,setUntil]=useState("");
 const periodOk=from!==""&&until!==""&&!Number.isNaN(Date.parse(from))&&!Number.isNaN(Date.parse(until))&&Date.parse(from)<Date.parse(until);
 // "submit": the cashier hands their own drawer over. "close": a different person with the approval grant counts the cash and closes it.
 const [dlg,setDlg]=useState<{kind:"submit"|"close";id:string;currency:string;expectedCashMinor:number;version:number}|null>(null);
 const [denoms,setDenoms]=useState<Record<number,number>>({});
 const currencies=useLoad<Row[]>(s=>call("GET","config/currencies",{signal:s}),[]);
 const shifts=useLoad<Row[]>(s=>call("GET","shifts",{signal:s}),[act.done,rowAct.done]);
 useAutoRefresh(shifts.reload,!act.busy&&!rowAct.busy&&!dlg&&printId===null);
 const active=(currencies.data??[]).filter(c=>c.status==="ACTIVE");
 useOnlyCurrency(active,cur,setCur);
 const denominations=useDenominations(dlg?.currency,active);
 const flAmt=useAmount(flt,cur);const fl=flAmt.minor;const cmAmt=useAmount(counted,dlg?.currency);const cm=cmAmt.minor;
 const dlgDec=decimalsFor(digits,dlg?.currency);
 const updateDenom=(value:number,countVal:string)=>{
  const qty=Math.max(0,Number.parseInt(countVal||"0",10)||0);
  const next={...denoms,[value]:qty};
  setDenoms(next);
  if(!denominations||dlgDec===null)return;
  const total=denominations.reduce((s,d)=>s+d*(next[d]??0),0);
  setCounted(minorToMajorInput(total,dlgDec));
 };
 const ask=(kind:"submit"|"close",s:Row)=>{rowAct.fresh();setCounted("");setWhy("");setDenoms({});setDlg({kind,id:s.shiftId,currency:s.currency,expectedCashMinor:Number(s.expectedCashMinor??0),version:Number(s.version)});};
 const variance=dlg&&cm!==null?cm-dlg.expectedCashMinor:null;
 const dw=useDrawnWords();const [openForm,setOpenForm]=useState(false);const [dailyOpen,setDailyOpen]=useState(false);const [sq,setSq]=useState("");
 // The open-a-shift form opens from the drawn "Open shift" button under "No shift is open."; with a shift open, the shift's own steps are on its row.
 const noOpenShift=!shifts.loading&&!(shifts.data??[]).some(x=>x.mine===true&&x.status==="OPEN");
 const allShifts=shifts.data??[];const sterm=sq.trim().toLowerCase();
 // The service keeps no human shift number: the first characters of its reference stand in (as on the printed reconciliation).
 const shiftNo=(x:Row)=>String(x.shiftId??"").slice(0,8).toUpperCase();
 const who=(x:Row)=>x.mine?t("s07.you"):(x.cashierLabel||t("s07.otherCashier"));
 const shownShifts=sterm?allShifts.filter(x=>`${shiftNo(x)} ${who(x)}`.toLowerCase().includes(sterm)):allShifts;
 const closedShifts=allShifts.filter(x=>x.status==="CLOSED");
 return <>
  <section className={drawn.card} aria-label={t("s07.open")}>
   {noOpenShift&&<DNote tone="warn" icon={<Lock aria-hidden="true"/>}>{dw.noShiftOpen}</DNote>}
   {noOpenShift&&<button type="button" className="button-primary" aria-expanded={openForm} onClick={()=>setOpenForm(v=>!v)}><Lock aria-hidden="true"/>{openForm?dw.closeForm:dw.openShift}</button>}
   {!noOpenShift&&<p className={styles.hint}>{t("s07.flowNote")}</p>}
   {noOpenShift&&openForm&&<div className={styles.stack}>
    {currencies.failure&&<FailureView failure={currencies.failure} onRetry={currencies.reload}/>}
    {!currencies.loading&&!currencies.failure&&active.length===0&&<p className={`${styles.notice} ${styles.noticeWarn}`}>{t("need.currency")}</p>}
    <form className={styles.grid} onSubmit={e=>{e.preventDefault();if(fl===null||!cur)return;void act.run(()=>call("POST","shifts",{body:{currency:cur,openingFloatMinor:fl}}));}}>
     <Field id="s07-c" label={t("common.currency")} hint={n.pick(cur)}><select id="s07-c" className={styles.input} value={cur} onChange={e=>{setCur(e.target.value);act.fresh();}} required><option value="">{t("common.select")}</option>{active.map(c=><option key={c.code} value={c.code}>{c.code}</option>)}</select></Field>
     <AmountField id="s07-f" label={`${t("s07.float")} ${cur}`.trim()} value={flt} onChange={v=>{setFlt(v);act.fresh();}} amount={flAmt}/>
     <FormActions primary={t("s07.open")} disabled={fl===null||!cur||act.busy} busy={act.busy} busyLabel={t("common.working")} primaryClassName={styles.btn}/></form></div>}
   <Status a={act}/>
  </section>
  <h2 className={drawn.listTitle} id="s07-l">{dw.earlierShifts}</h2>
  <section className={drawn.card+" "+drawn.list} aria-labelledby="s07-l">
   <DFilter label={dw.earlierShifts} query={sq} onQuery={setSq} shown={shownShifts.length} total={allShifts.length}/>
   <Listing load={shifts} empty={shownShifts.length===0}>
    <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{dw.earlierShifts}</caption>
     <thead><tr><th scope="col">{dw.shift}</th><th scope="col">{dw.cashier}</th><th scope="col">{dw.opened}</th><th scope="col">{dw.closedAt}</th><th scope="col" className={styles.num}>{dw.expected}</th><th scope="col" className={styles.num}>{dw.counted}</th><th scope="col">{dw.state}</th><th scope="col">{t("common.actions")}</th></tr></thead>
     <tbody>{shownShifts.map(s=><tr key={s.shiftId}><td data-label={dw.shift} data-primary=""><b>{shiftNo(s)}</b></td><td data-label={dw.cashier}>{who(s)}</td><td data-label={dw.opened} data-time=""><When value={s.openedAt}/></td><td data-label={dw.closedAt} data-time="">{s.closedAt?<When value={s.closedAt}/>:"—"}</td>
      <td className={styles.num} data-label={dw.expected}><Money minor={s.expectedCashMinor??0} currency={s.currency}/></td><td className={styles.num} data-label={dw.counted}>{s.countedCashMinor==null?"—":<Money minor={Number(s.countedCashMinor)} currency={s.currency}/>}</td>
      <td data-label={dw.state}><Badge status={s.status}/></td>
      <td data-label={t("common.actions")} data-action=""><div className={styles.row}>
       {s.canSubmit&&<button type="button" className={styles.btn} onClick={()=>ask("submit",s)}><Send aria-hidden="true"/>{t("s07.submit")}</button>}
       {s.mine&&s.status==="SUBMITTED"&&<span className={styles.hint}>{t("s07.awaitingCount")}</span>}
       {s.canClose&&<button type="button" className={styles.btn} onClick={()=>ask("close",s)}><Lock aria-hidden="true"/>{t("s07.close")}</button>}</div></td></tr>)}</tbody></table></div>
   </Listing><Status a={rowAct}/>
  </section>
  <section className={drawn.card} aria-labelledby="s07-d"><h2 id="s07-d">{dw.reportsReprints}</h2>
   <button type="button" className="button-secondary" aria-expanded={dailyOpen} onClick={()=>setDailyOpen(v=>!v)}><CalendarDays aria-hidden="true"/>{dailyOpen?dw.closeForm:dw.dailyCashReport}</button>
   {dailyOpen&&<><p className={styles.hint}>{t("print.dailyNote")}</p>
   <form className={styles.grid} onSubmit={e=>{e.preventDefault();if(!periodOk)return;void printAct.run(()=>call<PrintedDoc>("POST","print/daily-reports",{body:{from:new Date(from).toISOString(),until:new Date(until).toISOString(),locale:lang}}),p=>setPrinted(p));}}>
    <FacilityDateTimeInput id="s07-from" mode="iso" label={t("print.from")} lang={lang} required value={from} onChange={setFrom}/>
    <FacilityDateTimeInput id="s07-until" mode="iso" label={t("print.until")} lang={lang} required value={until} onChange={setUntil}/>
    {from&&until&&!periodOk&&<p className={`${styles.notice} ${styles.noticeWarn}`}>{t("print.periodRule")}</p>}
    <FormActions primary={t("print.daily")} disabled={!periodOk||printAct.busy} busy={printAct.busy} busyLabel={t("common.working")} primaryClassName={styles.btn}/>
   </form></>}
   <PrintPreview doc={printed} title={t("s07.print")} onClose={()=>setPrinted(null)}/>
   {closedShifts.length>0&&<div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{dw.reportsReprints}</caption>
    <thead><tr><th scope="col">{dw.shift}</th><th scope="col">{dw.closedBy}</th><th scope="col">{dw.difference}</th><th scope="col">{t("common.actions")}</th></tr></thead>
    <tbody>{closedShifts.map(s=><tr key={s.shiftId}><td data-label={dw.shift} data-primary="">{shiftNo(s)} · {who(s)}</td>
     {/* The shift list does not say who closed a shift (closed_by is kept, not read here): backend. */}
     <td data-label={dw.closedBy}>{typeof s.closedByLabel==="string"&&s.closedByLabel?s.closedByLabel:"—"}</td>
     <td data-label={dw.difference}>{s.varianceMinor==null?"—":Number(s.varianceMinor)===0?dw.exact:<Money minor={Number(s.varianceMinor)} currency={s.currency}/>}</td>
     <td data-label={t("common.actions")} data-action=""><button type="button" className="button-secondary" onClick={()=>setPrintId(s.shiftId)}><Printer aria-hidden="true"/>{dw.reprint}</button></td></tr>)}</tbody></table></div>}
   <Status a={printAct}/>
  </section>
  <Confirm open={printId!==null} title={t("s07.print")} body={t("s07.printBody")} confirmLabel={t("s07.print")} busy={printAct.busy} onCancel={()=>setPrintId(null)}
   onConfirm={()=>void printAct.run(()=>call<PrintedDoc>("POST","print/shifts/"+printId,{body:{locale:lang}}),p=>{setPrinted(p);setPrintId(null);})}/>
  <Confirm open={dlg?.kind==="submit"} title={t("s07.submit")} body={t("s07.submitBody")} confirmLabel={t("s07.submit")} busy={rowAct.busy} onCancel={()=>setDlg(null)}
   onConfirm={()=>void rowAct.run(()=>call("POST","shifts/"+dlg!.id+"/submit",{body:{expectedVersion:dlg!.version}}),()=>setDlg(null))}>
   {dlg&&<p className={styles.hint}>{t("s07.expected")}: <Money minor={dlg.expectedCashMinor} currency={dlg.currency}/></p>}
  </Confirm>
  <Confirm open={dlg?.kind==="close"} title={t("s07.close")} body={t("s07.closeBody")} confirmLabel={t("s07.close")} busy={rowAct.busy} disabled={cm===null||(variance!==null&&variance!==0&&why.trim()==="")} onCancel={()=>setDlg(null)}
   onConfirm={()=>void rowAct.run(()=>call("POST","shifts/"+dlg!.id+"/close",{body:{countedCashMinor:cm,varianceReason:why.trim()||undefined,expectedVersion:dlg!.version}}),()=>setDlg(null))}>
   {denominations&&dlgDec!==null?<div className={styles.subCard}><p className={styles.kpiLabel}>{t("s07.denomTitle")}</p>
    <div className={styles.denomGrid}>{denominations.map(d=><label key={d} className={styles.denomRow}><span>{formatMinor(d,dlgDec,dlg?.currency?currencyName(dlg.currency):"",lang)}</span>
     <input className={styles.input} type="number" min={0} inputMode="numeric" value={denoms[d]??0} onChange={e=>updateDenom(d,e.target.value)}/></label>)}</div></div>
    :<p className={styles.hint}>{t("s07.denomNotSet")}</p>}
   <AmountField id="s07-cc" label={`${t("s07.counted")} ${cmAmt.currency}`.trim()} value={counted} onChange={setCounted} amount={cmAmt}/>
   {dlg&&cm!==null&&<p className={styles.hint}>{t("s07.expected")}: <Money minor={dlg.expectedCashMinor} currency={dlg.currency}/> · {t("s07.variance")}: <Money minor={cm-dlg.expectedCashMinor} currency={dlg.currency}/></p>}
   <Field id="s07-vr" label={t("s07.varianceReason")} hint={variance!==null&&variance!==0?n.need(why):undefined}><input id="s07-vr" className={styles.input} value={why} onChange={e=>setWhy(e.target.value)} maxLength={240} required={variance!==null&&variance!==0}/></Field>
   {/* The owner's "deposit to bank" choice: the billing service does not record it yet (its close command refuses unknown fields), so it is shown switched off. */}
   <label className={styles.row}><input type="checkbox" checked={false} disabled aria-describedby="s07-db-note"/> <span>{t("s07.depositBank")}</span></label>
   <p id="s07-db-note" className={styles.hint}>{t("s07.depositBankPending")}</p>
  </Confirm>
  {/* The drawn charts of this page (DrawnInsights.tsx). */}<ShiftInsight/>
 </>;
}

/* ------------------------------------------------------------------ Setup (maker-checker configuration) */
const KINDS=["currencies","ledger-accounts","system-accounts","tax-rates","charge-codes","tariff-prices","tender-types","clearance-policies","service-tariffs","print-templates"];
/** Receipt and invoice templates have their own service routes with the same create, approve and retire steps. */
const configPath=(kind:string)=>kind==="print-templates"?"print/templates":"config/"+kind;
const keyOf=(kind:string,r:Row)=>kind==="system-accounts"?r.role:kind==="tariff-prices"?r.price_id:kind==="clearance-policies"?r.policy_id:kind==="service-tariffs"?r.mapping_id:kind==="print-templates"?r.templateId:r.code;
const nameOf=(kind:string,r:Row,opt:(code:string)=>string)=>kind==="clearance-policies"?String(r.basis_ref):kind==="service-tariffs"?`${opt(String(r.source_kind))} · ${r.source_code} → ${r.charge_code}`:kind==="print-templates"?`${opt(String(r.docCode))} · ${opt(String(r.locale))} · ${r.issuerName}`:kind==="system-accounts"?opt(String(r.role)):kind==="tariff-prices"?[r.charge_code,r.currency].filter(Boolean).join(" · ")||String(keyOf(kind,r)):String(keyOf(kind,r));
/** The drawn tabs of Billing setup, in the drawn order and words. Tariff prices are on Price list; services charged automatically and the
 * receipt and invoice templates have their own drawn sections under the list (templates are also the last tab, as drawn). */
const SETUP_TABS:[string,string][]=[["currencies","currencies"],["ledger-accounts","ledgerAccounts"],["system-accounts","systemAccounts"],["tax-rates","taxRates"],["charge-codes","chargeCodes"],["tender-types","waysToPay"],["clearance-policies","clearanceRules"],["print-templates","printTemplates"]];
/** State chips of the setup lists: All, Active, Proposed (a draft waiting for the second person), Retired. */
const STATE_CHIP:Record<string,string>={ACTIVE:"active",DRAFT:"proposed",RETIRED:"retired"};
/** The name or value a setup row shows beside its code. */
const valueOf=(kind:string,r:Row,opt:(code:string)=>string)=>{
 if(kind==="system-accounts")return [opt(String(r.role)),r.account_code??r.accountCode].filter(Boolean).join(" · ");
 const v=r.description??r.name??r.label??r.rate_basis_points??r.rate??r.basis_ref;
 return v===undefined||v===null||v===""?nameOf(kind,r,opt):String(v);
};
/** One setup list's propose form (maker): the service's own fields for this kind; the second person approves on the row. */
function ProposeForm({kind,onDone}:{kind:string;onDone?:()=>void}){
 const {t,lang}=useBilling();const act=useAction();const opt=useOptionLabel();
 const [vals,setVals]=useState<Record<string,string>>({});
 const built=useMemo(()=>buildConfigBody(kind,vals),[kind,vals]);
 useEffect(()=>setVals({}),[kind]);
 return <div className={drawn.card}><h3>{t("kind."+kind)}</h3>
  <form className={styles.grid} onSubmit={e=>{e.preventDefault();if(!built.ok)return;const body=built.body;void act.run(()=>call("POST",configPath(kind),{body}),()=>{setVals({});onDone?.();});}}>
   {kind==="charge-codes"&&<OfferedOperationsPicker kind="FEE_LABEL" lang={lang} id="su-offered" onPick={(_x,name,code)=>{setVals(v=>({...v,code,description:name}));act.fresh();}}/>}
   {CONFIG_FIELDS[kind].map(f=>{const v=(vals[f.name]??"").trim();const wrong=!built.ok&&built.field===f.name&&v!=="";
    return <div key={f.name} className={styles.stack} style={{gap:"var(--space-1)"}}>
     <Field id={"su-"+f.name} label={f.label[lang]} hint={!f.optional&&v===""?(f.type==="select"?t("field.choose"):t("field.required")):undefined} error={wrong?(f.type==="instant"?t("setup.instant"):t("setup.wholeNumber")):null}>
      {f.type==="select"?<select id={"su-"+f.name} className={styles.input} value={vals[f.name]??""} onChange={e=>{setVals({...vals,[f.name]:e.target.value});act.fresh();}} required={!f.optional}><option value="">{t("common.select")}</option>{f.options!.map(o=><option key={o} value={o}>{opt(o)}</option>)}</select>
      :f.type==="bool"?<select id={"su-"+f.name} className={styles.input} value={vals[f.name]??""} onChange={e=>{setVals({...vals,[f.name]:e.target.value});act.fresh();}}><option value="">{t("common.notSet")}</option><option value="true">{t("common.yes")}</option><option value="false">{t("common.no")}</option></select>
      :<input id={"su-"+f.name} className={styles.input} value={vals[f.name]??""} onChange={e=>{setVals({...vals,[f.name]:e.target.value});act.fresh();}} required={!f.optional} autoComplete="off" inputMode={f.type==="int"||f.type==="minor"?"numeric":undefined}/>}
     </Field>
     {f.type==="instant"&&<div className={styles.row}>
      <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>{setVals({...vals,[f.name]:new Date().toISOString().replace(/\.\d{3}Z$/,"Z")});act.fresh();}}><Clock aria-hidden="true"/>{t("setup.nowUtc")}</button>
      <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>{setVals({...vals,[f.name]:new Date().getUTCFullYear()+"-01-01T00:00:00Z"});act.fresh();}}><Clock aria-hidden="true"/>{t("setup.startOfYear")}</button>
     </div>}
    </div>;})}
   <FormActions primary={t("setup.create")} disabled={!built.ok||act.busy} busy={act.busy} busyLabel={t("common.working")} primaryClassName={styles.btn}/></form><Status a={act}/></div>;
}
/** The row steps of a setup entry: a second person approves a proposal; an active entry is retired (never deleted). */
function RowSteps({kind,r,onAsk}:{kind:string;r:Row;onAsk:(d:{op:"approve"|"retire";kind:string;key:string;name:string})=>void}){
 const {t}=useBilling();const opt=useOptionLabel();const {can}=useBillingFlow();
 return <div className={styles.row}>
  {/* Who proposed the entry, and when (the drawing has no column for it, so it stays in the row's steps). */}
  {(r.proposedByMe===true||r.proposedByMe===false)&&<span className={styles.hint}>{t("setup.proposedBy")}: {r.proposedByMe?t("setup.proposedByYou"):t("setup.proposedByColleague")}{r.created_at||r.createdAt?<> · <When value={r.created_at??r.createdAt}/></>:null}</span>}
  {/* Approval is a second person's step: it is not offered on an entry this person proposed (the service refuses it too). */}
  {r.status==="DRAFT"&&r.proposedByMe!==true&&can("m19:config_approve")&&<button type="button" className={styles.btn} onClick={()=>onAsk({op:"approve",kind,key:String(keyOf(kind,r)),name:nameOf(kind,r,opt)})}><Check aria-hidden="true"/>{t("setup.approve")}</button>}
  {r.status==="DRAFT"&&r.proposedByMe===true&&<span className={styles.hint}>{t("setup.awaitingColleague")}</span>}
  {r.status==="ACTIVE"&&can("m19:config")&&<button type="button" className={`${styles.btn} ${styles.btnDanger}`} onClick={()=>onAsk({op:"retire",kind,key:String(keyOf(kind,r)),name:nameOf(kind,r,opt)})}><Trash2 aria-hidden="true"/>{t("setup.retire")}</button>}
 </div>;
}
type Ask={op:"approve"|"retire";kind:string;key:string;name:string};
/** Billing setup, as drawn: Propose new, the drawn tabs, the list card (search, All/Active/Proposed/Retired with counts, Code, Name or value, State),
 * then Services charged automatically, Receipt and invoice templates and Module settings. Every write is the service's maker-checker step. */
export function Setup(){
 const {t,lang,reloadDigits}=useBilling();const rowAct=useAction();const opt=useOptionLabel();const {can}=useBillingFlow();const dw=useDrawnWords();
 const [kind,setKind]=useState("currencies");const [formKind,setFormKind]=useState<string|null>(null);const [dlg,setDlg]=useState<Ask|null>(null);
 const [q,setQ]=useState("");const [chip,setChip]=useState("");
 const [tick,setTick]=useState(0);const reload=()=>setTick(n=>n+1);
 const list=useLoad<Row[]>(s=>call("GET",configPath(kind),{signal:s}),[kind,rowAct.done,tick]);
 const auto=useLoad<Row[]>(s=>call("GET",configPath("service-tariffs"),{signal:s}),[rowAct.done,tick]);
 const tpl=useLoad<Row[]>(s=>call("GET",configPath("print-templates"),{signal:s}),[rowAct.done,tick]);
 useEffect(()=>{setQ("");setChip("");},[kind]);
 // A currency approved or retired here changes the list every amount field depends on, so it is read again.
 const shownKind=useRef(kind);
 useEffect(()=>{shownKind.current=kind;});
 const rowDone=rowAct.done;
 useEffect(()=>{if(rowDone&&shownKind.current==="currencies")reloadDigits();},[rowDone,reloadDigits]);
 const rows=list.data??[];const term=q.trim().toLowerCase();
 const count=(c:string)=>rows.filter(r=>STATE_CHIP[String(r.status)]===c).length;
 const shown=rows.filter(r=>(!chip||STATE_CHIP[String(r.status)]===chip)&&(!term||`${keyOf(kind,r)} ${valueOf(kind,r,opt)}`.toLowerCase().includes(term)));
 const tone=(st:string)=>st==="ACTIVE"?"ok" as const:st==="DRAFT"?"warn" as const:"urg" as const;
 return <>
  {can("m19:config")&&<HeadActions><button type="button" className="button-primary" aria-expanded={formKind===kind} onClick={()=>setFormKind(v=>v===kind?null:kind)}><Plus aria-hidden="true"/>{formKind===kind?dw.closeForm:dw.proposeNew}</button></HeadActions>}
  <p className={styles.hint}>{t("setup.note")}</p>
  <DTabs label={t("setup.kind")} tabs={SETUP_TABS.map(([k,w])=>({key:k,label:dw[w]}))} value={kind} onChange={setKind}/>
  {formKind&&can("m19:config")&&formKind!=="service-tariffs"&&<ProposeForm kind={formKind} onDone={reload}/>}
  <section className={drawn.card+" "+drawn.list} aria-label={t("kind."+kind)}>
   <DFilter label={t("kind."+kind)} query={q} onQuery={setQ} shown={shown.length} total={rows.length} chip={chip} onChip={setChip}
    chips={[{key:"",label:dw.all,count:rows.length},{key:"active",label:dw.active,count:count("active")},{key:"proposed",label:dw.proposed,count:count("proposed")},{key:"retired",label:dw.retired,count:count("retired")}]}/>
   <Listing load={list} empty={shown.length===0}>
    <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{t("kind."+kind)}</caption>
     <thead><tr><th scope="col">{dw.code}</th><th scope="col">{dw.nameOrValue}</th><th scope="col">{dw.state}</th><th scope="col">{t("common.actions")}</th></tr></thead>
     <tbody>{shown.map(r=><tr key={String(keyOf(kind,r))}><td data-label={dw.code} data-primary=""><b>{String(keyOf(kind,r))}</b></td><td data-label={dw.nameOrValue}>{valueOf(kind,r,opt)}</td>
      <td data-label={dw.state}><StatePill text={t("status."+String(r.status))} tone={tone(String(r.status))}/></td>
      <td data-label={t("common.actions")} data-action=""><RowSteps kind={kind} r={r} onAsk={setDlg}/></td></tr>)}</tbody></table></div>
   </Listing>
   {!list.loading&&!list.failure&&rows.length===0&&<p className={`${styles.notice} ${styles.noticeWarn}`}>{t("setup.empty")}</p>}
  </section>
  <DCard id="su-auto" title={dw.servicesAuto} action={can("m19:config")?<button type="button" className="button-secondary" aria-expanded={formKind==="service-tariffs"} onClick={()=>setFormKind(v=>v==="service-tariffs"?null:"service-tariffs")}><Plus aria-hidden="true"/>{formKind==="service-tariffs"?dw.closeForm:dw.proposeNew}</button>:undefined}>
   {formKind==="service-tariffs"&&can("m19:config")&&<ProposeForm kind="service-tariffs" onDone={reload}/>}
   <Listing load={auto} empty={(auto.data??[]).length===0}>
    <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{dw.servicesAuto}</caption>
     <thead><tr><th scope="col">{dw.when}</th><th scope="col">{dw.tariffItem}</th><th scope="col">{dw.state}</th><th scope="col">{t("common.actions")}</th></tr></thead>
     <tbody>{(auto.data??[]).map(r=><tr key={String(r.mapping_id)}><td data-label={dw.when} data-primary="">{opt(String(r.source_kind))} · {String(r.source_code??"")}</td><td data-label={dw.tariffItem}><span className={drawn.code}>{String(r.charge_code??"—")}</span></td>
      <td data-label={dw.state}><StatePill text={t("status."+String(r.status))} tone={tone(String(r.status))}/></td><td data-label={t("common.actions")} data-action=""><RowSteps kind="service-tariffs" r={r} onAsk={setDlg}/></td></tr>)}</tbody></table></div>
   </Listing>
  </DCard>
  <DCard id="su-tpl" title={dw.templates}>
   <Listing load={tpl} empty={(tpl.data??[]).length===0}>
    <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{dw.templates}</caption>
     <thead><tr><th scope="col">{dw.document}</th><th scope="col">{dw.language}</th><th scope="col">{dw.issuer}</th><th scope="col">{dw.legal}</th><th scope="col">{dw.state}</th><th scope="col">{t("common.actions")}</th></tr></thead>
     <tbody>{(tpl.data??[]).map(r=><tr key={String(r.templateId)}><td data-label={dw.document} data-primary="">{opt(String(r.docCode))}</td><td data-label={dw.language}>{opt(String(r.locale))}</td><td data-label={dw.issuer}>{String(r.issuerName??"—")}</td>
      <td data-label={dw.legal}>{r.issuerTaxId||r.issuerAddress||r.legalNoticeText?dw.setByHospital:"—"}</td>
      <td data-label={dw.state}><StatePill text={t("status."+String(r.status))} tone={tone(String(r.status))}/></td><td data-label={t("common.actions")} data-action=""><RowSteps kind="print-templates" r={r} onAsk={setDlg}/></td></tr>)}</tbody></table></div>
   </Listing>
  </DCard>
  <Status a={rowAct}/>
  <ConfigConfirm dlg={dlg} setDlg={setDlg} act={rowAct}/>
  {/* Module settings, as drawn: the hospital's billing settings (cash denominations among them), read and changed through the M19 proxy; editing needs m19:config. */}
  <DCard id="su-mod" title={dw.moduleSettings}><ModuleSettingsPanel base="/api/billing-and-cashier/proxy/settings" lang={lang}/></DCard>
 </>;
}
function ConfigConfirm({dlg,setDlg,act}:{dlg:Ask|null;setDlg:(d:Ask|null)=>void;act:ReturnType<typeof useAction>}){
 const {t}=useBilling();
 return <Confirm open={!!dlg} title={dlg?.op==="approve"?t("setup.approve"):t("setup.retire")} body={dlg?`${t("kind."+dlg.kind)}: ${dlg.name}`:""} confirmLabel={dlg?.op==="approve"?t("setup.approve"):t("setup.retire")} danger={dlg?.op==="retire"} busy={act.busy} onCancel={()=>setDlg(null)}
  onConfirm={()=>void act.run(()=>call("POST",`${configPath(dlg!.kind)}/${encodeURIComponent(dlg!.key)}/${dlg!.op}`),()=>setDlg(null))}/>;
}

/* ------------------------------------------------------------------ Price list (the hospital tariff, as drawn) */
const PRICE_PAGE=12;
/** Escapes a value for the printed list (its own window): text only, never markup. */
const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
/**
 * Price list, as drawn: New item (proposes a tariff price; m19:config) and Print list in the head; the list card with search, "n of m" and the
 * chips; Code, Item, Unit, Price, Insurance, State; Previous / Page n of m / Next; the drawn charts after. Prices are the service's tariff prices,
 * named by their charge code's description. The tariff keeps no unit, insurance cover or category yet (backend): those say "—" and only "All" has a chip.
 */
export function PriceList(){
 const {t,lang}=useBilling();const rowAct=useAction();const {can}=useBillingFlow();const dw=useDrawnWords();
 const [q,setQ]=useState("");const [page,setPage]=useState(1);const [form,setForm]=useState(false);const [dlg,setDlg]=useState<Ask|null>(null);const [tick,setTick]=useState(0);
 const prices=useLoad<Row[]>(s=>call("GET","config/tariff-prices",{signal:s}),[rowAct.done,tick]);
 const codes=useLoad<Row[]>(s=>call("GET","config/charge-codes",{signal:s}),[tick]);
 const name=useMemo(()=>new Map((codes.data??[]).map(c=>[String(c.code),String(c.description??"")])),[codes.data]);
 const money=useMinor();const profile=useFacilityProfile();
 const rows=prices.data??[];const term=q.trim().toLowerCase();
 const shown=rows.filter(r=>!term||`${r.charge_code} ${name.get(String(r.charge_code))??""}`.toLowerCase().includes(term));
 const pages=Math.max(1,Math.ceil(shown.length/PRICE_PAGE));const at=Math.min(page,pages);
 useEffect(()=>setPage(1),[q]);
 const priceOf=(r:Row)=>{const m=Number(r.unit_price_minor??r.unitPriceMinor);return m===0?dw.free:Number.isFinite(m)?money(m,String(r.currency??"")):"—";};
 const tone=(st:string)=>st==="ACTIVE"?"ok" as const:st==="DRAFT"?"warn" as const:"urg" as const;
 // Print list: the whole list as read (every page), printed by the browser from its own window; values are escaped text.
 const printList=()=>{
  const w=window.open("","_blank","noopener=no,width=900,height=1100");if(!w)return;
  const head=[dw.code,dw.item,dw.unit,dw.price,dw.insurance,dw.state].map(h=>`<th>${esc(h)}</th>`).join("");
  const body=rows.map(r=>`<tr><td>${esc(r.charge_code)}</td><td>${esc(name.get(String(r.charge_code))||"—")}</td><td>—</td><td class="n">${esc(priceOf(r))}</td><td>—</td><td>${esc(t("status."+String(r.status)))}</td></tr>`).join("");
  w.document.write(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(dw.price+" · "+(profile.values.hospitalName??""))}</title><style>body{font:12px Inter,Arial,sans-serif;color:#17202A;margin:16mm}h1{font-size:18px;margin:0 0 2px}p{margin:0 0 12px;color:#52606D}table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #D9E0E7;padding:5px 6px;text-align:left}th{border-bottom:2px solid #073656}.n{text-align:right;white-space:nowrap}</style></head><body><h1>${esc(profile.values.hospitalName??"")}</h1><p>${esc(t("dw.printList"))} · ${esc(new Date().toLocaleDateString(lang==="fr"?"fr-FR":"en-GB",{timeZone:profile.timeZone??undefined}))}</p><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`);
  w.document.close();w.focus();w.print();
 };
 return <>
  <HeadActions>
   {can("m19:config")&&<button type="button" className="button-primary" aria-expanded={form} onClick={()=>setForm(v=>!v)}><Plus aria-hidden="true"/>{form?dw.closeForm:dw.newItem}</button>}
   <button type="button" className="button-secondary" disabled={rows.length===0} onClick={printList}><Printer aria-hidden="true"/>{dw.printList}</button>
  </HeadActions>
  {form&&can("m19:config")&&<ProposeForm kind="tariff-prices" onDone={()=>setTick(n=>n+1)}/>}
  <section className={drawn.card+" "+drawn.list} aria-label={t("kind.tariff-prices")}>
   <DFilter label={t("kind.tariff-prices")} query={q} onQuery={setQ} shown={shown.length} total={rows.length} chip="" chips={[{key:"",label:dw.all,count:rows.length}]}/>
   <Listing load={prices} empty={shown.length===0}>
    <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{t("kind.tariff-prices")}</caption>
     <thead><tr><th scope="col">{dw.code}</th><th scope="col">{dw.item}</th><th scope="col">{dw.unit}</th><th scope="col" className={styles.num}>{dw.price}</th><th scope="col">{dw.insurance}</th><th scope="col">{dw.state}</th>{(can("m19:config")||can("m19:config_approve"))&&<th scope="col">{t("common.actions")}</th>}</tr></thead>
     <tbody>{shown.slice((at-1)*PRICE_PAGE,at*PRICE_PAGE).map(r=><tr key={String(r.price_id)}>
      <td data-label={dw.code}><span className={drawn.code}>{String(r.charge_code??"—")}</span></td>
      <td data-label={dw.item} data-primary=""><div className={drawn.who}><span className={drawn.sq} aria-hidden="true"><Tags/></span><span><b>{name.get(String(r.charge_code))||String(r.charge_code??"—")}</b></span></div></td>
      <td data-label={dw.unit}>—</td>
      <td className={styles.num} data-label={dw.price}><b>{priceOf(r)}</b></td>
      <td data-label={dw.insurance}>—</td>
      <td data-label={dw.state}><StatePill text={t("status."+String(r.status))} tone={tone(String(r.status))}/></td>
      {(can("m19:config")||can("m19:config_approve"))&&<td data-label={t("common.actions")} data-action=""><RowSteps kind="tariff-prices" r={r} onAsk={setDlg}/></td>}
     </tr>)}</tbody></table></div>
   </Listing>
   <DPager page={at} pages={pages} onPage={setPage}/>
  </section>
  <Status a={rowAct}/>
  <ConfigConfirm dlg={dlg} setDlg={setDlg} act={rowAct}/>
  {/* The drawn charts of this page (DrawnInsights.tsx). */}<PriceInsight/>
 </>;
}
