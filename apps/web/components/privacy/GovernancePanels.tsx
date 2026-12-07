"use client";
import {containDialogFocus} from "../../lib/ui/dialog";


import {showTime} from "../../lib/facility-profile";
import {RefusalState} from "../app-shell/RefusalState";
import {useCallback,useEffect,useId,useRef,useState,type KeyboardEvent,type ReactNode} from "react";
import {Archive,CalendarClock,Check,ChevronLeft,ChevronRight,ClipboardCheck,Eraser,FileSearch,FolderOpen,Lock,LockOpen,LogIn,Plus,Power,Printer,RefreshCw,X} from "lucide-react";
import {usePrivacyRequest} from "./session-access";
import {code,uuid,reference,PAGE_SIZE,
 type PolicyRow,type HoldRow,type ErasureRow,type AccountingReport} from "../../lib/privacy/client";
import {gov,failureText,type Locale} from "../../lib/privacy/strings";
import {codeLabel} from "../../lib/dashboards/doctor.mjs";
import styles from "../../app/workforce/privacy/privacy.module.css";
import actions from "../shared-pickers/actions.module.css";
import {FacilityDateTimeInput,Field,FormActions,FormSection,RequiredNote} from "../dashboards/kit";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {SubjectPicker} from "./SubjectPicker";

export type GovView="cases"|"erasure"|"policies"|"holds";
type State="loading"|"ready"|"empty"|"error"|"signin"|"forbidden"|"offline";
type Notice={kind:"ok"|"err";text:string}|null;
const uuidOk=(v:string)=>uuid.test(v.trim());

/** Native modal dialog used to confirm dangerous, irreversible actions. */
export function ConfirmDialog({open,message,lang,onConfirm,onCancel}:{open:boolean;message:string;
 lang:Locale;onConfirm:()=>void;onCancel:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 const titleId=useId();
 const t=gov[lang];
 useEffect(()=>{
  const d=ref.current;if(!d)return;
  if(open&&!d.open){if(typeof d.showModal==="function")d.showModal();else d.setAttribute("open","");}
  if(!open&&d.open){if(typeof d.close==="function")d.close();else d.removeAttribute("open");}
 },[open]);
 return <dialog onKeyDown={containDialogFocus} ref={ref} className={styles.dialog} aria-labelledby={titleId}
   onCancel={e=>{e.preventDefault();onCancel();}}>
  <h3 id={titleId}>{t.confirmTitle}</h3>
  <p>{message}</p>
  <div className={styles.actions}>
   <button type="button" className={actions.secondary} autoFocus onClick={onCancel}><X aria-hidden="true"/>{t.cancel}</button>
   <button type="button" onClick={onConfirm}><Check aria-hidden="true"/>{t.confirm}</button>
  </div>
 </dialog>;
}
/** Returns an `ask(message, action)` function and the dialog element that must be rendered once. */
export function useConfirm(lang:Locale){
 const [pending,setPending]=useState<{message:string;run:()=>void}|null>(null);
 const ask=(message:string,run:()=>void)=>setPending({message,run});
 const dialog=<ConfirmDialog open={pending!==null} message={pending?.message||""} lang={lang}
  onCancel={()=>setPending(null)}
  onConfirm={()=>{const p=pending;setPending(null);p?.run();}}/>;
 return {ask,dialog};
}

function useCollection<T>(route:string){
 const call=usePrivacyRequest();
 const [rows,setRows]=useState<T[]>([]);
 const [page,setPage]=useState(0);
 const [status,setStatusRaw]=useState("");
 const [more,setMore]=useState(false);
 const [state,setState]=useState<State>("loading");
 const [failure,setFailure]=useState("");
 const latest=useRef(0);
 const refresh=useCallback(async()=>{
  const request=++latest.current;
  setState("loading");
  const query:Record<string,string|number>={limit:PAGE_SIZE+1,offset:page*PAGE_SIZE};
  if(status)query.status=status;
  const result=await call<T[]>("GET",route,{query});
  if(request!==latest.current)return;
  if(result.ok){
   setMore(result.data.length>PAGE_SIZE);
   setRows(result.data.slice(0,PAGE_SIZE));
   setState(result.data.length?"ready":"empty");setFailure("");
  }else{
   setRows([]);setMore(false);setFailure(result.code);
   setState(result.status===401?"signin":result.status===403?"forbidden":
    result.code==="offline"?"offline":"error");
  }
 },[call,route,status,page]);
 useEffect(()=>{void refresh();return ()=>{latest.current++;};},[refresh]);
 const setStatus=(value:string)=>{setStatusRaw(value);setPage(0);};
 return {rows,page,setPage,status,setStatus,more,state,failure,refresh};
}
function useAction(lang:Locale,refresh:()=>Promise<void>){
 const call=usePrivacyRequest();
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState<Notice>(null);
 const run=async(route:string,body:object):Promise<boolean>=>{
  if(busy)return false;
  setBusy(true);setNotice(null);
  try{
   const result=await call<{status:string}>("POST",route,{body});
   if(!result.ok){
    if(result.status===403)await refresh();
    setNotice({kind:"err",text:failureText(lang,result.code)});return false;
   }
   setNotice({kind:"ok",text:gov[lang].accepted+" ["+result.data.status+"]"});
   await refresh();return true;
  }finally{setBusy(false);}
 };
 return {busy,notice,setNotice,run};
}

function StateView({state,failure,lang,onRetry}:{state:State;failure:string;lang:Locale;onRetry:()=>void}){
 const t=gov[lang];
 if(state==="loading")return <p role="status">{t.loading}</p>;
 if(state==="signin")return <p role="alert"><a href={"/login?workspace=operations&lang="+lang}><LogIn className="icon-md" aria-hidden="true"/> {t.signIn}</a></p>;
 if(state==="forbidden")return <div role="alert"><RefusalState kind="role"/></div>;
 if(state==="offline")return <p role="alert">{t.offline}</p>;
 if(state==="error")return <p role="alert">{t.unavailable} ({failure}) <button type="button" onClick={onRetry}><RefreshCw aria-hidden="true"/>{t.retry}</button></p>;
 return null;
}
function NoticeView({notice}:{notice:Notice}){
 if(!notice)return null;
 return notice.kind==="ok"
  ?<p className={styles.notice} role="status" aria-live="polite">{notice.text}</p>
  :<p className={styles.notice} role="alert">{notice.text}</p>;
}
function Pager({page,more,setPage,lang,disabled}:{page:number;more:boolean;setPage:(n:number)=>void;
 lang:Locale;disabled:boolean}){
 const t=gov[lang];
 return <nav className={styles.actions} aria-label={t.page}>
  <button type="button" className={actions.secondary} disabled={disabled||page===0} onClick={()=>setPage(page-1)}><ChevronLeft aria-hidden="true"/>{t.previous}</button>
  <span aria-live="polite">{t.page} {page+1}</span>
  <button type="button" className={actions.secondary} disabled={disabled||!more} onClick={()=>setPage(page+1)}>{t.next}<ChevronRight aria-hidden="true"/></button>
 </nav>;
}
function Input({label,value,onChange,invalid,hint,lang,type="text",required=true,min,max}:{label:string;value:string;
 onChange:(v:string)=>void;invalid:boolean;hint:string;lang:Locale;type?:string;required?:boolean;min?:number;max?:number}){
 if(type==="datetime-local"){
  return <Field label={label} lang={lang} required={required} error={invalid?hint:null}><FacilityDateTimeInput lang={lang} required={required} value={value} onChange={onChange}/></Field>;
 }
 return <Field label={label} lang={lang} required={required} error={invalid?hint:null}>
  <input value={value} type={type} required={required} min={min} max={max} aria-invalid={invalid||undefined}
   onChange={e=>onChange(e.target.value)} spellCheck={false} autoComplete="off"/>
 </Field>;
}
function StatusFilter({value,onChange,lang,states}:{value:string;onChange:(v:string)=>void;lang:Locale;states:string[]}){
 const id=useId();
 const t=gov[lang];
 return <div className={styles.filter}><label htmlFor={id}>{t.status}</label>
  <select id={id} value={value} onChange={e=>onChange(e.target.value)}>
   <option value="">{t.allStatuses}</option>{states.map(s=><option key={s} value={s}>{codeLabel(s,lang)}</option>)}
  </select></div>;
}
const when=(value:string|null|undefined,lang:Locale)=>value?showTime(value,{seconds:true}):"—";

/** Tab strip for the privacy-request workspaces of M32-S05 (keyboard operable, roving tabindex). */
export function GovernanceTabs({view,onChange,lang}:{view:GovView;onChange:(v:GovView)=>void;lang:Locale}){
 const t=gov[lang];
 const tabs:{id:GovView;label:string;Icon:typeof Lock}[]=[{id:"cases",label:t.tabCases,Icon:FolderOpen},{id:"erasure",label:t.tabErasure,Icon:Eraser},
  {id:"policies",label:t.tabPolicies,Icon:CalendarClock},{id:"holds",label:t.tabHolds,Icon:Lock}];
 const keys=(e:KeyboardEvent<HTMLButtonElement>,i:number)=>{
  const next=e.key==="ArrowRight"?(i+1)%tabs.length:e.key==="ArrowLeft"?(i+tabs.length-1)%tabs.length:
   e.key==="Home"?0:e.key==="End"?tabs.length-1:-1;
  if(next<0)return;
  e.preventDefault();onChange(tabs[next].id);
  (e.currentTarget.parentElement?.children[next] as HTMLElement|undefined)?.focus();
 };
 return <div role="tablist" aria-label={t.tabsLabel} className={styles.tabs}>
  {tabs.map((tab,i)=><button key={tab.id} type="button" role="tab" id={"gov-tab-"+tab.id}
   className={styles.tab} aria-selected={view===tab.id} aria-controls="gov-panel"
   tabIndex={view===tab.id?0:-1} onKeyDown={e=>keys(e,i)} onClick={()=>onChange(tab.id)}><tab.Icon aria-hidden="true"/>{tab.label}</button>)}
 </div>;
}
export function GovernancePanel({view,lang,children}:{view:GovView;lang:Locale;children:ReactNode}){
 return <div role="tabpanel" id="gov-panel" aria-labelledby={"gov-tab-"+view} lang={lang}>{children}</div>;
}

export function RetentionPolicies({lang}:{lang:Locale}){
 const t=gov[lang];
 const list=useCollection<PolicyRow>("retention-policies");
 const action=useAction(lang,list.refresh);
 const {ask,dialog}=useConfirm(lang);
 const [recordClass,setRecordClass]=useState("");
 const [days,setDays]=useState("");
 const [disposition,setDisposition]=useState("ERASE");
 const [basis,setBasis]=useState("");
 const [tried,setTried]=useState(false);
 const daysOk=/^\d{1,5}$/.test(days)&&Number(days)<=73000;
 const submit=async()=>{
  setTried(true);
  if(!code.test(recordClass)||!daysOk||!reference(basis))return;
  if(await action.run("retention-policies",{recordClass,retentionDays:Number(days),disposition,basisRef:basis.trim()})){
   setTried(false);setRecordClass("");setDays("");setBasis("");
  }
 };
 return <section aria-labelledby="pol-h">
  <h2 id="pol-h">{t.policyTitle}</h2>
  <p className={styles.muted}>{t.policyHelp}</p>
  <div className={styles.bar}>
   <StatusFilter value={list.status} onChange={list.setStatus} lang={lang} states={["DRAFT","ACTIVE","RETIRED"]}/>
   <button type="button" onClick={()=>void list.refresh()} disabled={action.busy}><RefreshCw aria-hidden="true"/>{t.refresh}</button>
  </div>
  <StateView state={list.state} failure={list.failure} lang={lang} onRetry={()=>void list.refresh()}/>
  {list.state==="empty"&&<p className={styles.muted} role="status">{t.empty}</p>}
  {list.state==="ready"&&<div className={styles.tableWrap}><table className={styles.table}>
   <caption className={styles.caption}>{t.policyTitle}</caption>
   <thead><tr><th scope="col">{t.recordClass}</th><th scope="col">{t.retentionDays}</th>
    <th scope="col">{t.disposition}</th><th scope="col">{t.basisRef}</th><th scope="col">{t.status}</th>
    <th scope="col">{t.version}</th><th scope="col">{t.actions}</th></tr></thead>
   <tbody>{list.rows.map(r=><tr key={r.id}>
    <td>{r.record_class}</td><td>{r.retention_days}</td><td>{r.disposition==="ERASE"?t.dispositionErase:t.dispositionAnonymize}</td>
    <td>{r.basis_ref}</td><td><strong>{codeLabel(r.status,lang)}</strong></td><td>{r.version}</td>
    <td>
     {r.status==="DRAFT"&&<button type="button" disabled={action.busy}
      aria-label={t.activate+" "+r.record_class}
      onClick={()=>void action.run("retention-policies/"+r.id+"/activate",{expectedVersion:r.version})}><Power aria-hidden="true"/>{t.activate}</button>}
     {r.status==="ACTIVE"&&<button type="button" disabled={action.busy}
      aria-label={t.retire+" "+r.record_class}
      onClick={()=>ask(t.retireConfirm,()=>void action.run("retention-policies/"+r.id+"/retire",{expectedVersion:r.version}))}><Archive aria-hidden="true"/>{t.retire}</button>}
    </td></tr>)}</tbody>
  </table></div>}
  {list.state!=="loading"&&<Pager page={list.page} more={list.more} setPage={list.setPage} lang={lang} disabled={action.busy}/>}
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.policyNew} columns={2}>
    <Input lang={lang} label={t.recordClass} value={recordClass} onChange={v=>setRecordClass(v.toUpperCase())}
     invalid={tried&&!code.test(recordClass)} hint={t.errors.invalid_code}/>
    <Input lang={lang} label={t.retentionDays} type="number" min={0} max={73000} value={days} onChange={setDays}
     invalid={tried&&!daysOk} hint={t.errors.invalid_retention_days}/>
    <Field label={t.disposition} lang={lang} required><select value={disposition} onChange={e=>setDisposition(e.target.value)}>
      <option value="ERASE">{t.dispositionErase}</option><option value="ANONYMIZE">{t.dispositionAnonymize}</option>
     </select></Field>
    <Input lang={lang} label={t.basisRef} value={basis} onChange={setBasis} invalid={tried&&!reference(basis)} hint={t.errors.invalid_reference}/>
   </FormSection>
   <FormActions primary={t.policyNew} busyLabel={t.busy} busy={action.busy} icon={<Plus aria-hidden="true"/>}/>
  </form>
  <NoticeView notice={action.notice}/>
  {dialog}
 </section>;
}

export function LegalHolds({lang}:{lang:Locale}){
 const t=gov[lang];
 const list=useCollection<HoldRow>("legal-holds");
 const action=useAction(lang,list.refresh);
 const {ask,dialog}=useConfirm(lang);
 const [subject,setSubject]=useState("");
 const [recordClass,setRecordClass]=useState("");
 const [reason,setReason]=useState("");
 const [basis,setBasis]=useState("");
 const [tried,setTried]=useState(false);
 const name=usePatientNames(list.rows.map(r=>r.subject_ref));
 const classOk=recordClass===""||code.test(recordClass);
 const submit=async()=>{
  setTried(true);
  if(!uuidOk(subject)||!classOk||!code.test(reason)||!reference(basis))return;
  if(await action.run("legal-holds",{subjectRef:subject.trim(),recordClass:recordClass||null,reason,basisRef:basis.trim()})){
   setTried(false);setSubject("");setRecordClass("");setReason("");setBasis("");
  }
 };
 return <section aria-labelledby="hold-h">
  <h2 id="hold-h">{t.holdTitle}</h2>
  <p className={styles.muted}>{t.holdHelp}</p>
  <div className={styles.bar}>
   <StatusFilter value={list.status} onChange={list.setStatus} lang={lang} states={["ACTIVE","RELEASED"]}/>
   <button type="button" onClick={()=>void list.refresh()} disabled={action.busy}><RefreshCw aria-hidden="true"/>{t.refresh}</button>
  </div>
  <StateView state={list.state} failure={list.failure} lang={lang} onRetry={()=>void list.refresh()}/>
  {list.state==="empty"&&<p className={styles.muted} role="status">{t.empty}</p>}
  {list.state==="ready"&&<div className={styles.tableWrap}><table className={styles.table}>
   <caption className={styles.caption}>{t.holdTitle}</caption>
   <thead><tr><th scope="col">{t.subject}</th><th scope="col">{t.recordClass}</th>
    <th scope="col">{t.reason}</th><th scope="col">{t.status}</th><th scope="col">{t.version}</th>
    <th scope="col">{t.actions}</th></tr></thead>
   <tbody>{list.rows.map(r=><tr key={r.id}>
    <td>{name(r.subject_ref)}</td><td>{r.record_class?codeLabel(r.record_class,lang):t.everyClass}</td><td>{codeLabel(r.reason,lang)}</td>
    <td><strong>{codeLabel(r.status,lang)}</strong></td><td>{r.version}</td>
    <td>{r.status==="ACTIVE"&&<button type="button" disabled={action.busy}
     aria-label={t.release+" "+name(r.subject_ref)}
     onClick={()=>ask(t.releaseConfirm,()=>void action.run("legal-holds/"+r.id+"/release",{expectedVersion:r.version}))}><LockOpen aria-hidden="true"/>{t.release}</button>}</td>
   </tr>)}</tbody>
  </table></div>}
  {list.state!=="loading"&&<Pager page={list.page} more={list.more} setPage={list.setPage} lang={lang} disabled={action.busy}/>}
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.holdNew} columns={2}>
    <SubjectPicker id="m32-hold-subject" lang={lang} value={subject} onChange={setSubject} error={tried&&!uuidOk(subject)?t.invalidSubject:null}/>
    <Input lang={lang} label={t.holdScopeAll} value={recordClass} required={false} onChange={v=>setRecordClass(v.toUpperCase())}
     invalid={tried&&!classOk} hint={t.errors.invalid_code}/>
    <Input lang={lang} label={t.reason} value={reason} onChange={v=>setReason(v.toUpperCase())}
     invalid={tried&&!code.test(reason)} hint={t.errors.invalid_code}/>
    <Input lang={lang} label={t.basisRef} value={basis} onChange={setBasis} invalid={tried&&!reference(basis)} hint={t.errors.invalid_reference}/>
   </FormSection>
   <FormActions primary={t.holdNew} busyLabel={t.busy} busy={action.busy} icon={<Plus aria-hidden="true"/>}/>
  </form>
  <NoticeView notice={action.notice}/>
  {dialog}
 </section>;
}

export function ErasureRequests({lang}:{lang:Locale}){
 const t=gov[lang];
 const list=useCollection<ErasureRow>("erasure-requests");
 const action=useAction(lang,list.refresh);
 const {ask,dialog}=useConfirm(lang);
 const [subject,setSubject]=useState("");
 const [recordClass,setRecordClass]=useState("");
 const [reference_,setReference]=useState("");
 const [tried,setTried]=useState(false);
 const [denyFor,setDenyFor]=useState<string|null>(null);
 const [denyReason,setDenyReason]=useState("");
 const [fulfilFor,setFulfilFor]=useState<string|null>(null);
 const [fulfilRef,setFulfilRef]=useState("");
 const name=usePatientNames(list.rows.map(r=>r.subject_ref));
 const dateOk=reference_!==""&&Number.isFinite(Date.parse(reference_));
 const submit=async()=>{
  setTried(true);
  if(!uuidOk(subject)||!code.test(recordClass)||!dateOk)return;
  if(await action.run("erasure-requests",{subjectRef:subject.trim(),recordClass,
    recordReferenceDate:new Date(reference_).toISOString()})){
   setTried(false);setSubject("");setRecordClass("");setReference("");
  }
 };
 const deny=async(r:ErasureRow)=>{
  if(!code.test(denyReason))return;
  if(await action.run("erasure-requests/"+r.id+"/review",{expectedVersion:r.version,approve:false,reason:denyReason})){
   setDenyFor(null);setDenyReason("");
  }
 };
 const fulfil=async(r:ErasureRow)=>{
  if(!reference(fulfilRef))return;
  if(await action.run("erasure-requests/"+r.id+"/fulfil",{expectedVersion:r.version,fulfilmentRef:fulfilRef.trim()})){
   setFulfilFor(null);setFulfilRef("");
  }
 };
 return <section aria-labelledby="era-h">
  <h2 id="era-h">{t.erasureTitle}</h2>
  <p className={styles.muted}>{t.erasureHelp}</p>
  <div className={styles.bar}>
   <StatusFilter value={list.status} onChange={list.setStatus} lang={lang} states={["REQUESTED","APPROVED","DENIED","FULFILLED"]}/>
   <button type="button" onClick={()=>void list.refresh()} disabled={action.busy}><RefreshCw aria-hidden="true"/>{t.refresh}</button>
  </div>
  <StateView state={list.state} failure={list.failure} lang={lang} onRetry={()=>void list.refresh()}/>
  {list.state==="empty"&&<p className={styles.muted} role="status">{t.empty}</p>}
  {list.state==="ready"&&<div className={styles.tableWrap}><table className={styles.table}>
   <caption className={styles.caption}>{t.erasureTitle}</caption>
   <thead><tr><th scope="col">{t.subject}</th><th scope="col">{t.recordClass}</th>
    <th scope="col">{t.eligible}</th><th scope="col">{t.status}</th><th scope="col">{t.version}</th>
    <th scope="col">{t.actions}</th></tr></thead>
   <tbody>{list.rows.map(r=><tr key={r.id}>
    <td>{name(r.subject_ref)}</td><td>{codeLabel(r.record_class,lang)}</td>
    <td>{when(r.eligible_at,lang)}</td><td><strong>{codeLabel(r.status,lang)}</strong></td><td>{r.version}</td>
    <td>
     {r.status==="REQUESTED"&&<div className={styles.actions}>
      <button type="button" disabled={action.busy} aria-label={t.approve+" "+name(r.subject_ref)}
       onClick={()=>ask(t.approveConfirm,()=>void action.run("erasure-requests/"+r.id+"/review",
        {expectedVersion:r.version,approve:true,reason:"APPROVED"}))}><Check aria-hidden="true"/>{t.approve}</button>
      <button type="button" className={actions.secondary} disabled={action.busy}
       aria-label={t.deny+" "+name(r.subject_ref)} aria-expanded={denyFor===r.id}
       onClick={()=>{setDenyFor(denyFor===r.id?null:r.id);setDenyReason("");}}><X aria-hidden="true"/>{t.deny}</button>
     </div>}
     {denyFor===r.id&&<form noValidate onSubmit={e=>{e.preventDefault();void deny(r);}}>
      <Input lang={lang} label={t.denyReason} value={denyReason} onChange={v=>setDenyReason(v.toUpperCase())}
       invalid={denyReason!==""&&!code.test(denyReason)} hint={t.errors.invalid_code}/>
      <button type="submit" disabled={action.busy||!code.test(denyReason)}><X aria-hidden="true"/>{t.deny}</button>
     </form>}
     {r.status==="APPROVED"&&<button type="button" disabled={action.busy}
      aria-label={t.fulfil+" "+name(r.subject_ref)} aria-expanded={fulfilFor===r.id}
      onClick={()=>{setFulfilFor(fulfilFor===r.id?null:r.id);setFulfilRef("");}}><ClipboardCheck aria-hidden="true"/>{t.fulfil}</button>}
     {fulfilFor===r.id&&<form noValidate onSubmit={e=>{e.preventDefault();
       if(reference(fulfilRef))ask(t.fulfilConfirm,()=>void fulfil(r));}}>
      <Input lang={lang} label={t.fulfilRef} value={fulfilRef} onChange={setFulfilRef}
       invalid={fulfilRef!==""&&!reference(fulfilRef)} hint={t.errors.invalid_reference}/>
      <button type="submit" disabled={action.busy||!reference(fulfilRef)}><ClipboardCheck aria-hidden="true"/>{t.fulfil}</button>
     </form>}
    </td></tr>)}</tbody>
  </table></div>}
  {list.state!=="loading"&&<Pager page={list.page} more={list.more} setPage={list.setPage} lang={lang} disabled={action.busy}/>}
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.erasureNew} columns={2}>
    <SubjectPicker id="m32-erasure-subject" lang={lang} value={subject} onChange={setSubject} error={tried&&!uuidOk(subject)?t.invalidSubject:null}/>
    <Input lang={lang} label={t.recordClass} value={recordClass} onChange={v=>setRecordClass(v.toUpperCase())}
     invalid={tried&&!code.test(recordClass)} hint={t.errors.invalid_code}/>
    <Input lang={lang} label={t.referenceDate} type="datetime-local" value={reference_} onChange={setReference}
     invalid={tried&&!dateOk} hint={t.invalidDate}/>
   </FormSection>
   <FormActions primary={t.erasureNew} busyLabel={t.busy} busy={action.busy} icon={<Plus aria-hidden="true"/>}/>
  </form>
  <NoticeView notice={action.notice}/>
  {dialog}
 </section>;
}

/** Subject-facing disclosure accounting. Read-only; the server redacts and audits every read. */
export function DisclosureAccounting({lang}:{lang:Locale}){
 const call=usePrivacyRequest();
 const t=gov[lang];
 const [subject,setSubject]=useState("");
 const [asked,setAsked]=useState("");
 const [page,setPage]=useState(0);
 const [report,setReport]=useState<AccountingReport|null>(null);
 const [state,setState]=useState<State|"idle">("idle");
 const [failure,setFailure]=useState("");
 const [tried,setTried]=useState(false);
 const latest=useRef(0);
 useEffect(()=>()=>{latest.current++;},[]);
 const load=useCallback(async(target:string,pageNo:number)=>{
  const request=++latest.current;
  setState("loading");
  const result=await call<AccountingReport>("GET","disclosure-accounting",
   {query:{subject:target,limit:PAGE_SIZE,offset:pageNo*PAGE_SIZE}});
  if(request!==latest.current)return;
  if(result.ok){setReport(result.data);setState(result.data.disclosures.length?"ready":"empty");setFailure("");}
  else{
   setReport(null);setFailure(result.code);
   setState(result.status===401?"signin":result.status===403?"forbidden":result.code==="offline"?"offline":"error");
  }
 },[call]);
 const submit=()=>{
  setTried(true);
  if(!uuidOk(subject))return;
  const target=subject.trim();
  setAsked(target);setPage(0);void load(target,0);
 };
 const go=(n:number)=>{setPage(n);void load(asked,n);};
 const more=!!report&&(page+1)*PAGE_SIZE<report.total;
 return <section aria-labelledby="acc-h">
  <h2 id="acc-h">{t.accountingTitle}</h2>
  <p className={styles.muted}>{t.accountingHelp}</p>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();submit();}}>
   <FormSection legend={t.subject}><SubjectPicker id="m32-accounting-subject" lang={lang} value={subject} onChange={setSubject} error={tried&&!uuidOk(subject)?t.invalidSubject:null}/></FormSection>
   <FormActions primary={t.accountingRun} busy={state==="loading"} icon={<FileSearch aria-hidden="true"/>}/>
  </form>
  <div aria-live="polite">
   {state!=="idle"&&state!=="ready"&&state!=="empty"&&
    <StateView state={state} failure={failure} lang={lang} onRetry={()=>void load(asked,page)}/>}
   {state==="empty"&&<p className={styles.muted} role="status">{t.accountingEmpty}</p>}
   {report&&(state==="ready"||state==="empty")&&<div>
    <p className={styles.muted}>{t.accountingTotal}: <strong>{report.total}</strong> · {t.accountingGenerated}: {when(report.generatedAt,lang)}</p>
    <p className={styles.safety} role="note">{t.redacted}</p>
    {report.disclosures.length>0&&<div className={styles.tableWrap}><table className={styles.table}>
     <caption className={styles.caption}>{t.accountingTitle}</caption>
     <thead><tr><th scope="col">{t.requestedAt}</th><th scope="col">{t.decidedAt}</th>
      <th scope="col">{t.purpose}</th><th scope="col">{t.recipient}</th><th scope="col">{t.operation}</th>
      <th scope="col">{t.recordClassCol}</th><th scope="col">{t.status}</th></tr></thead>
     <tbody>{report.disclosures.map(d=><tr key={d.id}>
      <td>{when(d.requestedAt,lang)}</td><td>{when(d.decidedAt,lang)}</td>
      <td>{codeLabel(d.purpose,lang)}</td><td>{codeLabel(d.recipient,lang)}</td><td>{codeLabel(d.operation,lang)}</td><td>{codeLabel(d.recordClass,lang)}</td>
      <td><strong>{codeLabel(d.status,lang)}</strong></td></tr>)}</tbody>
    </table></div>}
    <Pager page={page} more={more} setPage={go} lang={lang} disabled={false}/>
    <button type="button" className={actions.secondary} onClick={()=>window.print()}><Printer aria-hidden="true"/>{t.print}</button>
   </div>}
  </div>
 </section>;
}
