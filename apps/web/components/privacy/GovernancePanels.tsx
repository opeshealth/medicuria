"use client";
/** Parts of the privacy pages: retention rules, legal holds, erasure requests and the account of disclosures. The service checks each decision
   and records each reading of a patient's disclosures. */
import {DateInput} from "../ui/DateInput";
import {showTime} from "../../lib/facility-profile";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useCallback,useEffect,useRef,useState} from "react";
import {Archive,Check,ChevronLeft,ChevronRight,ClipboardCheck,FileSearch,LockOpen,ListPlus,LogIn,Plus,Power,Printer,RefreshCw,X} from "lucide-react";
import {usePrivacyRequest} from "./session-access";
import {SIGN_IN_AGAIN} from "../../lib/ui/forget-on-new-person";
import {code,uuid,reference,PAGE_SIZE,
 type PolicyRow,type HoldRow,type ErasureRow,type AccountingReport,type AccountingItem} from "../../lib/privacy/client";
import {gov,failureText,type Locale} from "../../lib/privacy/strings";
import {codeLabel} from "../../lib/dashboards/doctor.mjs";
import styles from "../../app/workforce/privacy/privacy.module.css";
import {facilityInputToIso,Badge,Button,FacilityDateTimeInput,Field,FormActions,FormError,FormSection,InFrontDisclosure,Panel,RequiredNote,StateMessage,
 TabList,TabPanel,WorklistTable,useConfirmDialog,type Column,type Tone} from "../dashboards/kit";
import {printDocument} from "../print/PrintPreview";
import {PrintShownButton} from "../drawn-support/PrintShownButton";
import {SubjectPicker} from "./SubjectPicker";
import {toCode,usePatientLabel} from "./people";

type State="loading"|"ready"|"empty"|"error"|"signin"|"forbidden"|"offline";
type Notice={kind:"ok"|"err";text:string}|null;
const uuidOk=(v:string)=>uuid.test(v.trim());
const wordsOk=(v:string)=>code.test(toCode(v));
export const statusTone=(status:string):Tone|undefined=>
 ["REQUESTED","PENDING","REVIEW_REQUIRED","OPEN"].includes(status)?"warning":
 ["ACTIVE","AUTHORIZED","FULFILLED","VERIFIED","APPROVED"].includes(status)?"good":undefined;

/** One paged list of the privacy service. It loads on open, keeps its rows while it reads again, and refreshes itself. */
function useCollection<T>(route:string){
 const call=usePrivacyRequest();
 const [rows,setRows]=useState<T[]>([]);
 const [page,setPage]=useState(0);
 const [status,setStatusRaw]=useState("");
 const [more,setMore]=useState(false);
 const [state,setState]=useState<State>("loading");
 const latest=useRef(0);
 const shown=useRef(false);
 const refresh=useCallback(async()=>{
  const request=++latest.current;
  if(!shown.current)setState("loading");
  const query:Record<string,string|number>={limit:PAGE_SIZE+1,offset:page*PAGE_SIZE};
  if(status)query.status=status;
  const result=await call<T[]>("GET",route,{query});
  if(request!==latest.current)return;
  if(result.ok){
   shown.current=true;
   setMore(result.data.length>PAGE_SIZE);
   setRows(result.data.slice(0,PAGE_SIZE));
   setState(result.data.length?"ready":"empty");
  }else{
   if(result.status===401&&shown.current)return;
   shown.current=false;
   setRows([]);setMore(false);
   setState(result.status===401?"signin":result.status===403?"forbidden":
    result.code==="offline"?"offline":"error");
  }
 },[call,route,status,page]);
 useEffect(()=>{void refresh();return ()=>{latest.current++;};},[refresh]);
 useAutoRefresh(refresh);
 const setStatus=(value:string)=>{setStatusRaw(value);setPage(0);};
 return {rows,page,setPage,status,setStatus,more,state,refresh};
}
/** Sends one decision and reads the list again. While one is running no second one can start. */
function useAction(lang:Locale,refresh:()=>Promise<void>,onSaved?:()=>void){
 const call=usePrivacyRequest();
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState<Notice>(null);
 /** Counts the saves the service confirmed: a form opened in front closes on the next one. */
 const [saved,setSaved]=useState(0);
 const run=async(route:string,body:object):Promise<boolean>=>{
  if(busy)return false;
  setBusy(true);setNotice(null);
  try{
   const result=await call<{status:string}>("POST",route,{body});
   if(!result.ok){
    if(result.status===403)await refresh();
    setNotice({kind:"err",text:result.status===401?SIGN_IN_AGAIN[lang==="fr"?"fr":"en"]:failureText(lang,result.code)});return false;
   }
   setNotice({kind:"ok",text:gov[lang].accepted});setSaved(n=>n+1);
   await refresh();onSaved?.();return true;
  }finally{setBusy(false);}
 };
 return {busy,notice,run,saved};
}

function ListState({state,lang,empty,onRetry}:{state:State|"idle";lang:Locale;empty?:string;onRetry:()=>void}){
 const t=gov[lang];
 if(state==="loading")return <StateMessage kind="loading" message={t.loading}/>;
 if(state==="signin")return <StateMessage kind="login" message={t.signInNeeded}
  action={<a href={"/login?workspace=operations&lang="+lang}><LogIn className="icon-md" aria-hidden="true"/> {t.signIn}</a>}/>;
 if(state==="forbidden")return <StateMessage kind="denied" message={t.forbidden}/>;
 if(state==="offline")return <StateMessage kind="unavailable" message={t.offline} onRetry={onRetry} lang={lang}/>;
 if(state==="error")return <StateMessage kind="error" message={t.unavailable} onRetry={onRetry} lang={lang}/>;
 if(state==="empty")return <StateMessage kind="empty" message={empty??t.empty}/>;
 return null;
}
function NoticeView({notice}:{notice:Notice}){
 if(!notice)return null;
 return notice.kind==="ok"
  ?<p className={styles.result} role="status" aria-live="polite">{notice.text}</p>
  :<FormError message={notice.text}/>;
}
/** "Print list" of one of these lists: the state chosen and the page shown are said on the paper. */
function PrintPageOf({title,list,lang}:{title:string;list:{status:string;page:number;more:boolean};lang:Locale}){
 const part=list.page>0||list.more;
 return <PrintShownButton lang={lang} title={title} scope="section" filters={[list.status&&codeLabel(list.status,lang)]}
  warnings={[part&&(lang==="fr"?"Page "+(list.page+1)+" de la liste seulement.":"Page "+(list.page+1)+" of the list only.")]}/>;
}
function Pager({page,more,setPage,lang,disabled}:{page:number;more:boolean;setPage:(n:number)=>void;
 lang:Locale;disabled:boolean}){
 const t=gov[lang];
 if(page===0&&!more)return null;
 return <nav className={styles.actions} aria-label={t.page}>
  <Button icon={ChevronLeft} disabled={disabled||page===0} onClick={()=>setPage(page-1)}>{t.previous}</Button>
  <span aria-live="polite">{t.page} {page+1}</span>
  <Button icon={ChevronRight} disabled={disabled||!more} onClick={()=>setPage(page+1)}>{t.next}</Button>
 </nav>;
}
function Text({label,value,onChange,error,hint,lang,type="text",required=true,min,max}:{label:string;value:string;
 onChange:(v:string)=>void;error:string|null;hint?:string;lang:Locale;type?:string;required?:boolean;min?:number;max?:number}){
 return <Field label={label} lang={lang} required={required} optional={!required} hint={hint} error={error}>
  <DateInput value={value} type={type} min={min} max={max} maxLength={160} onChange={e=>onChange(e.target.value)} autoComplete="off"/>
 </Field>;
}
/** A status in words. "Fulfilled" is "Seen" for an appointment, but "Done" for an erasure. */
const statusWord=(status:string,lang:Locale)=>status==="FULFILLED"?(lang==="fr"?"Exécutée":"Done"):codeLabel(status,lang);
/** Status filter as tabs. The service filters and pages the list, so it gives no count per status. */
function StatusTabs({id,value,onChange,lang,states}:{id:string;value:string;onChange:(v:string)=>void;lang:Locale;states:string[]}){
 const t=gov[lang];
 return <TabList idPrefix={id} label={t.statusTabs} active={value||"all"} onChange={key=>onChange(key==="all"?"":key)}
  tabs={[{key:"all",label:t.allStatuses},...states.map(s=>({key:s,label:statusWord(s,lang)}))]}/>;
}
const when=(value:string|null|undefined)=>value?showTime(value,{seconds:true}):"—";

/** How long each kind of record is kept: draft, activate, retire. Each step is confirmed first. */
export function RetentionPolicies({lang,onSaved}:{lang:Locale;onSaved?:()=>void}){
 const t=gov[lang];
 const list=useCollection<PolicyRow>("retention-policies");
 const action=useAction(lang,list.refresh,onSaved);
 const {ask,dialog}=useConfirmDialog(lang);
 const [recordClass,setRecordClass]=useState("");
 const [days,setDays]=useState("");
 const [disposition,setDisposition]=useState("ERASE");
 const [basis,setBasis]=useState("");
 const [tried,setTried]=useState(false);
 const daysOk=/^\d{1,5}$/.test(days)&&Number(days)<=73000;
 const submit=async()=>{
  setTried(true);
  if(!wordsOk(recordClass)||!daysOk||!reference(basis))return;
  if(await action.run("retention-policies",{recordClass:toCode(recordClass),retentionDays:Number(days),disposition,basisRef:basis.trim()})){
   setTried(false);setRecordClass("");setDays("");setBasis("");
  }
 };
 const activate=async(r:PolicyRow)=>{
  if(await ask({title:t.activate,message:t.policyFor+" "+codeLabel(r.record_class,lang)+".",confirmLabel:t.activate,tone:"primary"}))
   void action.run("retention-policies/"+r.id+"/activate",{expectedVersion:r.version});
 };
 const retire=async(r:PolicyRow)=>{
  if(await ask({title:t.retireTitle,message:t.policyFor+" "+codeLabel(r.record_class,lang)+". "+t.retireConfirm,confirmLabel:t.retire,tone:"danger"}))
   void action.run("retention-policies/"+r.id+"/retire",{expectedVersion:r.version});
 };
 const columns:Column<PolicyRow>[]=[
  {key:"class",label:t.recordClass,render:r=>codeLabel(r.record_class,lang)},
  {key:"days",label:t.retentionDays,numeric:true,render:r=>r.retention_days},
  {key:"disposition",label:t.disposition,render:r=>r.disposition==="ERASE"?t.dispositionErase:t.dispositionAnonymize},
  {key:"basis",label:t.basisRef,render:r=>r.basis_ref},
  {key:"status",label:t.status,render:r=><Badge tone={statusTone(r.status)}>{statusWord(r.status,lang)}</Badge>},
  {key:"action",label:t.actions,render:r=>r.status==="DRAFT"
   ?<button type="button" className="button-secondary" disabled={action.busy} aria-label={t.activate+" "+codeLabel(r.record_class,lang)} onClick={()=>void activate(r)}><Power aria-hidden="true"/>{t.activate}</button>
   :r.status==="ACTIVE"
    ?<button type="button" className="button-secondary" disabled={action.busy} aria-label={t.retire+" "+codeLabel(r.record_class,lang)} onClick={()=>void retire(r)}><Archive aria-hidden="true"/>{t.retire}</button>
    :null}
 ];
 return <Panel title={t.policyTitle} description={t.policyHelp}
  action={<div className="button-row" data-head-actions="">
   {/* The create action of this list: in the head of the panel, above the list; its form opens in front and closes once saved. */}
   <InFrontDisclosure label={t.policyNew} title={t.policyNew} icon={Plus} variant="primary" lang={lang} busy={action.busy} closeSignal={action.saved}>
    {action.notice?.kind==="err"&&<NoticeView notice={action.notice}/>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.policyNew} columns={2}>
      <Text lang={lang} label={t.recordClass} hint={t.wordsHint} value={recordClass} onChange={setRecordClass}
       error={tried&&!wordsOk(recordClass)?t.errors.invalid_code:null}/>
      <Text lang={lang} label={t.retentionDays} type="number" min={0} max={73000} value={days} onChange={setDays}
       error={tried&&!daysOk?t.errors.invalid_retention_days:null}/>
      <Field label={t.disposition} lang={lang} required><select value={disposition} onChange={e=>setDisposition(e.target.value)}>
        <option value="ERASE">{t.dispositionErase}</option><option value="ANONYMIZE">{t.dispositionAnonymize}</option>
       </select></Field>
      <Text lang={lang} label={t.basisRef} value={basis} onChange={setBasis} error={tried&&!reference(basis)?t.errors.invalid_reference:null}/>
      <FormActions primary={t.policyNew} busyLabel={t.busy} busy={action.busy} icon={<Plus aria-hidden="true"/>}/>
     </FormSection>
    </form>
   </InFrontDisclosure>
   <Button icon={ListPlus} disabled={action.busy} onClick={()=>void action.run("retention-policies/usual",{})}>{t.policyUsual}</Button>
   <PrintPageOf title={t.policyTitle} list={list} lang={lang}/>
   <Button icon={RefreshCw} disabled={action.busy} onClick={()=>void list.refresh()}>{t.refresh}</Button>
  </div>}>
  <div className={styles.stack}>
   <NoticeView notice={action.notice}/>
   <p>{t.policyUsualHelp}</p>
   <StatusTabs id="m32-pol" value={list.status} onChange={list.setStatus} lang={lang} states={["DRAFT","ACTIVE","RETIRED"]}/>
   <TabPanel idPrefix="m32-pol" tabKey={list.status||"all"} active>
    {list.state==="ready"?<WorklistTable caption={t.policyTitle} columns={columns} rows={list.rows} rowKey={r=>r.id}/>
     :<ListState state={list.state} lang={lang} onRetry={()=>void list.refresh()}/>}
   </TabPanel>
   <Pager page={list.page} more={list.more} setPage={list.setPage} lang={lang} disabled={action.busy}/>
  </div>
  {dialog}
 </Panel>;
}

/** Holds that keep a patient's record from being erased, and their release. */
export function LegalHolds({lang}:{lang:Locale}){
 const t=gov[lang];
 const list=useCollection<HoldRow>("legal-holds");
 const action=useAction(lang,list.refresh);
 const {ask,dialog}=useConfirmDialog(lang);
 const [subject,setSubject]=useState("");
 const [recordClass,setRecordClass]=useState("");
 const [reason,setReason]=useState("");
 const [basis,setBasis]=useState("");
 const [tried,setTried]=useState(false);
 const name=usePatientLabel(list.rows.map(r=>r.subject_ref),lang);
 const classOk=recordClass.trim()===""||wordsOk(recordClass);
 const submit=async()=>{
  setTried(true);
  if(!uuidOk(subject)||!classOk||!wordsOk(reason)||!reference(basis))return;
  if(await action.run("legal-holds",{subjectRef:subject.trim(),recordClass:toCode(recordClass)||null,reason:toCode(reason),basisRef:basis.trim()})){
   setTried(false);setSubject("");setRecordClass("");setReason("");setBasis("");
  }
 };
 const release=async(r:HoldRow)=>{
  if(await ask({title:t.release,patientName:name(r.subject_ref),message:t.releaseConfirm,confirmLabel:t.release,tone:"danger"}))
   void action.run("legal-holds/"+r.id+"/release",{expectedVersion:r.version});
 };
 const columns:Column<HoldRow>[]=[
  {key:"patient",label:t.subject,render:r=>name(r.subject_ref)},
  {key:"class",label:t.recordClass,render:r=>r.record_class?codeLabel(r.record_class,lang):t.everyClass},
  {key:"reason",label:t.reason,render:r=>codeLabel(r.reason,lang)},
  {key:"status",label:t.status,render:r=><Badge tone={r.status==="ACTIVE"?"warning":undefined}>{statusWord(r.status,lang)}</Badge>},
  {key:"action",label:t.actions,render:r=>r.status==="ACTIVE"
   ?<button type="button" className="button-secondary" disabled={action.busy} aria-label={t.release+" "+name(r.subject_ref)} onClick={()=>void release(r)}><LockOpen aria-hidden="true"/>{t.release}</button>:null}
 ];
 return <Panel title={t.holdTitle} description={t.holdHelp}
  action={<div className="button-row" data-head-actions="">
   {/* The create action of this list: in the head of the panel, above the list; its form opens in front and closes once saved. */}
   <InFrontDisclosure label={t.holdNew} title={t.holdNew} icon={Plus} variant="primary" lang={lang} busy={action.busy} closeSignal={action.saved}>
    {action.notice?.kind==="err"&&<NoticeView notice={action.notice}/>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.holdNew} columns={2}>
      <SubjectPicker id="m32-hold-subject" lang={lang} value={subject} onChange={setSubject} error={tried&&!uuidOk(subject)?t.invalidSubject:null}/>
      <Text lang={lang} label={t.holdScopeAll} hint={t.wordsHint} value={recordClass} required={false} onChange={setRecordClass}
       error={tried&&!classOk?t.errors.invalid_code:null}/>
      <Text lang={lang} label={t.reason} value={reason} onChange={setReason} error={tried&&!wordsOk(reason)?t.errors.invalid_code:null}/>
      <Text lang={lang} label={t.basisRef} value={basis} onChange={setBasis} error={tried&&!reference(basis)?t.errors.invalid_reference:null}/>
      <FormActions primary={t.holdNew} busyLabel={t.busy} busy={action.busy} icon={<Plus aria-hidden="true"/>}/>
     </FormSection>
    </form>
   </InFrontDisclosure>
   <PrintPageOf title={t.holdTitle} list={list} lang={lang}/>
   <Button icon={RefreshCw} disabled={action.busy} onClick={()=>void list.refresh()}>{t.refresh}</Button>
  </div>}>
  <div className={styles.stack}>
   <NoticeView notice={action.notice}/>
   <StatusTabs id="m32-hold" value={list.status} onChange={list.setStatus} lang={lang} states={["ACTIVE","RELEASED"]}/>
   <TabPanel idPrefix="m32-hold" tabKey={list.status||"all"} active>
    {list.state==="ready"?<WorklistTable caption={t.holdTitle} columns={columns} rows={list.rows} rowKey={r=>r.id}/>
     :<ListState state={list.state} lang={lang} onRetry={()=>void list.refresh()}/>}
   </TabPanel>
   <Pager page={list.page} more={list.more} setPage={list.setPage} lang={lang} disabled={action.busy}/>
  </div>
  {dialog}
 </Panel>;
}

/** Requests to erase personal data: approve, refuse with a reason, and record the proof that it was carried out. */
export function ErasureRequests({lang}:{lang:Locale}){
 const t=gov[lang];
 const list=useCollection<ErasureRow>("erasure-requests");
 const action=useAction(lang,list.refresh);
 const {ask,dialog}=useConfirmDialog(lang);
 const [subject,setSubject]=useState("");
 const [recordClass,setRecordClass]=useState("");
 const [reference_,setReference]=useState("");
 // The service accepts only a record class that has an active keeping rule, so the form offers those. null: the rules could not be read.
 const call=usePrivacyRequest();
 const [classes,setClasses]=useState<string[]|null>(null);
 useEffect(()=>{let current=true;
  void call<PolicyRow[]>("GET","retention-policies",{query:{limit:100,status:"ACTIVE"}}).then(x=>{
   if(current&&x.ok)setClasses([...new Set(x.data.map(p=>p.record_class))]);});
  return ()=>{current=false;};},[call]);
 const [tried,setTried]=useState(false);
 const [step,setStep]=useState<{id:string;kind:"deny"|"fulfil"}|null>(null);
 const [stepText,setStepText]=useState("");
 const [stepTried,setStepTried]=useState(false);
 const name=usePatientLabel(list.rows.map(r=>r.subject_ref),lang);
 const dateOk=reference_!==""&&Number.isFinite(Date.parse(reference_));
 const stepRow=step?list.rows.find(r=>r.id===step.id):undefined;
 const open=(r:ErasureRow,kind:"deny"|"fulfil")=>{setStep(step?.id===r.id&&step.kind===kind?null:{id:r.id,kind});setStepText("");setStepTried(false);};
 const submit=async()=>{
  setTried(true);
  if(!uuidOk(subject)||!wordsOk(recordClass)||!dateOk)return;
  if(await action.run("erasure-requests",{subjectRef:subject.trim(),recordClass:toCode(recordClass),
    recordReferenceDate:new Date(facilityInputToIso(reference_)).toISOString()})){
   setTried(false);setSubject("");setRecordClass("");setReference("");
  }
 };
 const approve=async(r:ErasureRow)=>{
  if(await ask({title:t.approveTitle,patientName:name(r.subject_ref),message:t.approveConfirm,confirmLabel:t.approve,tone:"primary"}))
   void action.run("erasure-requests/"+r.id+"/review",{expectedVersion:r.version,approve:true,reason:"APPROVED"});
 };
 const decide=async()=>{
  if(!step||!stepRow)return;
  setStepTried(true);
  const r=stepRow;
  if(step.kind==="deny"){
   if(!wordsOk(stepText))return;
   if(!await ask({title:t.denyTitle,patientName:name(r.subject_ref),message:t.denyReason+": "+stepText.trim()+".",confirmLabel:t.deny,tone:"danger"}))return;
   if(await action.run("erasure-requests/"+r.id+"/review",{expectedVersion:r.version,approve:false,reason:toCode(stepText)}))setStep(null);
  }else{
   if(!reference(stepText))return;
   if(!await ask({title:t.fulfilTitle,patientName:name(r.subject_ref),message:t.fulfilConfirm,confirmLabel:t.fulfil,tone:"danger"}))return;
   if(await action.run("erasure-requests/"+r.id+"/fulfil",{expectedVersion:r.version,fulfilmentRef:stepText.trim()}))setStep(null);
  }
 };
 const columns:Column<ErasureRow>[]=[
  {key:"patient",label:t.subject,render:r=>name(r.subject_ref)},
  {key:"class",label:t.recordClass,render:r=>codeLabel(r.record_class,lang)},
  {key:"eligible",label:t.eligible,render:r=>when(r.eligible_at)},
  {key:"status",label:t.status,render:r=><Badge tone={statusTone(r.status)}>{statusWord(r.status,lang)}</Badge>},
  {key:"action",label:t.actions,render:r=>r.status==="REQUESTED"?<span className={styles.actions}>
    <button type="button" className="button-secondary" disabled={action.busy} aria-label={t.approve+" "+name(r.subject_ref)} onClick={()=>void approve(r)}><Check aria-hidden="true"/>{t.approve}</button>
    <button type="button" className="button-secondary" disabled={action.busy} aria-label={t.deny+" "+name(r.subject_ref)}
     aria-expanded={step?.id===r.id&&step.kind==="deny"} onClick={()=>open(r,"deny")}><X aria-hidden="true"/>{t.deny}</button></span>
   :r.status==="APPROVED"?<button type="button" className="button-secondary" disabled={action.busy} aria-label={t.fulfil+" "+name(r.subject_ref)}
     aria-expanded={step?.id===r.id&&step.kind==="fulfil"} onClick={()=>open(r,"fulfil")}><ClipboardCheck aria-hidden="true"/>{t.fulfil}</button>
   :null}
 ];
 return <Panel title={t.erasureTitle} description={t.erasureHelp}
  action={<div className="button-row" data-head-actions="">
   {/* The create action of this list: in the head of the panel, above the list; its form opens in front and closes once saved. */}
   <InFrontDisclosure label={t.erasureNew} title={t.erasureNew} icon={Plus} variant="primary" lang={lang} busy={action.busy} closeSignal={action.saved}>
    {action.notice?.kind==="err"&&<NoticeView notice={action.notice}/>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.erasureNew} columns={2}>
      <SubjectPicker id="m32-erasure-subject" lang={lang} value={subject} onChange={setSubject} error={tried&&!uuidOk(subject)?t.invalidSubject:null}/>
      {classes===null
       ?<Text lang={lang} label={t.recordClass} hint={t.wordsHint} value={recordClass} onChange={setRecordClass}
         error={tried&&!wordsOk(recordClass)?t.errors.invalid_code:null}/>
       :<Field label={t.recordClass} lang={lang} required hint={classes.length?undefined:t.erasureNoPolicy} error={tried&&!wordsOk(recordClass)?t.chooseClass:null}>
         <select value={recordClass} onChange={e=>setRecordClass(e.target.value)}><option value="">{t.chooseClass}</option>
          {classes.map(c=><option key={c} value={c}>{codeLabel(c,lang)}</option>)}</select></Field>}
      <Field label={t.referenceDate} lang={lang} required error={tried&&!dateOk?t.invalidDate:null}>
       <FacilityDateTimeInput lang={lang} required value={reference_} onChange={setReference}/></Field>
      <FormActions primary={t.erasureNew} busyLabel={t.busy} busy={action.busy} icon={<Plus aria-hidden="true"/>}/>
     </FormSection>
    </form>
   </InFrontDisclosure>
   <PrintPageOf title={t.erasureTitle} list={list} lang={lang}/>
   <Button icon={RefreshCw} disabled={action.busy} onClick={()=>void list.refresh()}>{t.refresh}</Button>
  </div>}>
  <div className={styles.stack}>
   <NoticeView notice={action.notice}/>
   <StatusTabs id="m32-era" value={list.status} onChange={list.setStatus} lang={lang} states={["REQUESTED","APPROVED","DENIED","FULFILLED"]}/>
   <TabPanel idPrefix="m32-era" tabKey={list.status||"all"} active>
    {list.state==="ready"?<WorklistTable caption={t.erasureTitle} columns={columns} rows={list.rows} rowKey={r=>r.id}/>
     :<ListState state={list.state} lang={lang} onRetry={()=>void list.refresh()}/>}
   </TabPanel>
   <Pager page={list.page} more={list.more} setPage={list.setPage} lang={lang} disabled={action.busy}/>
   {step&&stepRow&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void decide();}}>
    <FormSection legend={(step.kind==="deny"?t.denyTitle:t.fulfilTitle)+" · "+name(stepRow.subject_ref)}>
     {step.kind==="deny"
      ?<Text lang={lang} label={t.denyReason} hint={t.wordsHint} value={stepText} onChange={setStepText} error={stepTried&&!wordsOk(stepText)?t.errors.invalid_code:null}/>
      :<Text lang={lang} label={t.fulfilRef} value={stepText} onChange={setStepText} error={stepTried&&!reference(stepText)?t.errors.invalid_reference:null}/>}
     <FormActions primary={step.kind==="deny"?t.deny:t.fulfil} primaryClassName="button-secondary" busyLabel={t.busy} busy={action.busy}
      icon={step.kind==="deny"?<X aria-hidden="true"/>:<ClipboardCheck aria-hidden="true"/>}
      secondary={<Button variant="quiet" icon={X} onClick={()=>setStep(null)}>{t.cancel}</Button>}/>
    </FormSection>
   </form>}
  </div>
  {dialog}
 </Panel>;
}

/** Disclosure accounting for one patient. Read-only; the service redacts and audits every read. */
export function DisclosureAccounting({lang}:{lang:Locale}){
 const call=usePrivacyRequest();
 const t=gov[lang];
 const [subject,setSubject]=useState("");
 const [asked,setAsked]=useState(""),who=usePatientLabel([asked],lang)(asked);
 const [page,setPage]=useState(0);
 const [report,setReport]=useState<AccountingReport|null>(null);
 const [state,setState]=useState<State|"idle">("idle");
 const [tried,setTried]=useState(false);
 const latest=useRef(0);
 useEffect(()=>()=>{latest.current++;},[]);
 const load=useCallback(async(target:string,pageNo:number)=>{
  const request=++latest.current;
  setState("loading");
  const result=await call<AccountingReport>("GET","disclosure-accounting",
   {query:{subject:target,limit:PAGE_SIZE,offset:pageNo*PAGE_SIZE}});
  if(request!==latest.current)return;
  if(result.ok){setReport(result.data);setState(result.data.disclosures.length?"ready":"empty");}
  else{
   setReport(null);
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
 const columns:Column<AccountingItem>[]=[
  {key:"requested",label:t.requestedAt,render:d=>when(d.requestedAt)},
  {key:"decided",label:t.decidedAt,render:d=>when(d.decidedAt)},
  {key:"purpose",label:t.purpose,render:d=>codeLabel(d.purpose,lang)},
  {key:"recipient",label:t.recipient,render:d=>codeLabel(d.recipient,lang)},
  {key:"operation",label:t.operation,render:d=>codeLabel(d.operation,lang)},
  {key:"class",label:t.recordClassCol,render:d=>codeLabel(d.recordClass,lang)},
  {key:"status",label:t.status,render:d=><Badge tone={statusTone(d.status)}>{codeLabel(d.status,lang)}</Badge>}
 ];
 /** The account of the patient asked for, as it is read on the page: what it covers first, then the disclosures of this page of the list. */
 const print=()=>report&&printDocument({kind:"list",title:t.accountingTitle,subject:[[t.subject,who]],date:when(report.generatedAt),meta:[[t.accountingTotal,report.total]],warnings:[t.redacted],
  record:{kind:"DISCLOSURE_ACCOUNTING",ref:"patient:"+asked},sections:[{type:"table",columns:[t.requestedAt,t.decidedAt,t.purpose,t.recipient,t.operation,t.recordClassCol,t.status],empty:t.accountingEmpty,
   rows:report.disclosures.map(d=>[when(d.requestedAt),when(d.decidedAt),codeLabel(d.purpose,lang),codeLabel(d.recipient,lang),codeLabel(d.operation,lang),codeLabel(d.recordClass,lang),codeLabel(d.status,lang)]),
   note:report.total>report.disclosures.length?t.accountingPart(page*PAGE_SIZE+1,page*PAGE_SIZE+report.disclosures.length,report.total):undefined}]},lang);
 return <Panel title={t.accountingTitle} description={t.accountingHelp}>
  <div className={styles.stack}>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();submit();}}>
    <FormSection legend={t.subject}>
     <SubjectPicker id="m32-accounting-subject" lang={lang} value={subject} onChange={setSubject} error={tried&&!uuidOk(subject)?t.invalidSubject:null}/>
     <FormActions primary={t.accountingRun} primaryClassName="button-secondary" busy={state==="loading"} icon={<FileSearch aria-hidden="true"/>}/>
    </FormSection>
   </form>
   <div className={styles.stack} aria-live="polite">
    {state!=="ready"&&<ListState state={state} lang={lang} empty={t.accountingEmpty} onRetry={()=>void load(asked,page)}/>}
    {report&&(state==="ready"||state==="empty")&&<>
     <p className={styles.muted}>{t.accountingTotal}: <strong>{report.total}</strong> · {t.accountingGenerated}: {when(report.generatedAt)}</p>
     <p className={styles.note} role="note">{t.redacted}</p>
     {report.disclosures.length>0&&<WorklistTable caption={t.accountingTitle} columns={columns} rows={report.disclosures} rowKey={d=>d.id}/>}
     <Pager page={page} more={more} setPage={go} lang={lang} disabled={false}/>
     <div className={styles.actions}><Button icon={Printer} onClick={print}>{t.print}</Button></div>
    </>}
   </div>
  </div>
 </Panel>;
}
