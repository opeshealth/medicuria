"use client";
// The drawing's own sheet first, so this page's overrides come after it.
import {facilityToday} from "../../lib/facility-profile";
import {DateInput} from "../ui/DateInput";
import "../drawn/Dw9";
import "../drawn/Dw11";
import {FormSection,RequiredNote} from "../dashboards/kit/Form";
import {CalendarCheck,Check,FolderOpen,Pencil,Save,Send,Trash2,X} from "lucide-react";
import Link from "next/link";
import {HR_PATH} from "../../lib/hr/people/routes";
import {hireDateText} from "../../lib/hr/hire-date";
import {containDialogFocus} from "../../lib/ui/dialog";

import {StaffBadge} from "./StaffBadge";
import {StaffProfileView} from "../profile/StaffProfileView";
import {ProfileReviews} from "../profile/ProfileReviews";
import {useEffect,useRef,useState} from "react";
import {call,newKey,showMoney,UUID_RE} from "../../lib/hr/client";
import {AMOUNT_WORDS,typedMajor} from "../../lib/typed-amount";
import type {Failure,Page,Result} from "../../lib/hr/client";
import {enumLabel} from "../../lib/hr/i18n";
import {fullAddress,linkAddress} from "../../lib/patient-context/plain-address.ts";
import {ActionButton,M24,ActionError,Badge,Empty,FailureView,Field,fmtDay,fmtTime,HrFrame,Loading,Notice,styles,toneFor,useHr,useLoad} from "./ui";
import {departmentName,jobTitle} from "../../lib/service-names";

type Staff={id:string;staffId?:string|null;staffNumber:string;givenName:string;familyName:string;status:string;classification:string;departmentCode:string;positionId:string;positionTitle:string;hireDate:string;hireDateKnown?:boolean;terminationDate:string|null;
 lastEffectiveDate:string;version:number;changes:any[];history:any[];contracts?:any[];canManageBadge?:boolean};
const KINDS=["ACTIVATE","SUSPEND","REINSTATE","TRANSFER","TERMINATE","REHIRE"];
const ALLOWED:Record<string,string[]>={ONBOARDING:["ACTIVATE","TERMINATE"],ACTIVE:["SUSPEND","TRANSFER","TERMINATE"],SUSPENDED:["REINSTATE","TRANSFER","TERMINATE"],TERMINATED:["REHIRE"]};

function emptyDrafts(){
 const today=facilityToday();
 return {
  ch:{kind:"",date:today,reason:"",dept:"",pos:""},
  ct:{employer:"",country:"",currency:"",basis:"MONTHLY",base:"",from:today,to:""},
  acct:{token:"",mask:""}
 };
}

function Inner(){
 const {t,lang,who,caps}=useHr();
 const [staffId,setStaffId]=useState("");const [q,setQ]=useState("");
 const original=useRef(emptyDrafts());
 const [ch,setCh]=useState(original.current.ch);
 const [ct,setCt]=useState(original.current.ct);
 const [acct,setAcct]=useState(original.current.acct);
 const [rej,setRej]=useState<{id:string;version:number;kind:"change"|"contract";staffId?:string}|null>(null);const [rejNote,setRejNote]=useState("");
 const [failure,setFailure]=useState<Failure|null>(null);const [done,setDone]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const key=useRef(newKey());
 const contractKey=useRef(newKey());
 const accountKey=useRef(newKey());
 const pending=useRef(false);
 const allowLeave=useRef(false);
 const decisionKeys=useRef(new Map<string,string>());
 const activeDecision=useRef<string|null>(null);
 const [leaveTo,setLeaveTo]=useState<string|null>(null);
 const selectedStaff=useRef(staffId);
 const readyStaff=useRef("");
 const [switchTo,setSwitchTo]=useState<string|null>(null);
 const switchDialog=useRef<HTMLDialogElement>(null);
 selectedStaff.current=staffId;
 const copy=lang==="fr"?{
  unsaved:"Des champs ne sont pas enregistrés. Utilisez l’action du formulaire pour les enregistrer.",
  switchTitle:"Changer d’employé ?",
  switchHelp:"Des champs ne sont pas enregistrés. Continuez la saisie et enregistrez-les, ou abandonnez-les avant de changer d’employé.",
  leaveTitle:"Quitter cette page ?",leaveHelp:"Enregistrez vos modifications ou abandonnez-les avant de quitter.",leaveDiscard:"Abandonner et quitter",
  keep:"Continuer la saisie",discard:"Abandonner et changer"
 }:{
  unsaved:"Some fields are unsaved. Use the form action to save them.",
  switchTitle:"Switch employee?",
  switchHelp:"Some fields are unsaved. Continue editing and save them, or discard them before switching employee.",
  leaveTitle:"Leave this page?",leaveHelp:"Save your changes or discard them before leaving.",leaveDiscard:"Discard and leave",
  keep:"Keep editing",discard:"Discard and switch"
 };
 useEffect(()=>{const id=new URLSearchParams(fullAddress().search).get("staffId")??"";if(UUID_RE.test(id))setStaffId(id);},[]);
 const org=useLoad<any>(s=>call("GET","organisation",{signal:s}),[]);
 const found=useLoad<Page<any>>(s=>q.trim().length>=2?call("GET","staff",{signal:s,query:{q:q.trim(),size:8}}):Promise.resolve({ok:true,status:200,data:{items:[],page:0,size:8,total:0}}),[q]);
 const rec=useLoad<Staff>(s=>staffId?call("GET",`staff/${staffId}`,{signal:s}):Promise.resolve({ok:false,kind:"notfound",status:0,code:"none",details:[]} as Failure),[staffId,done]);
 const queue=useLoad<Page<any>>(s=>call("GET","changes",{signal:s,query:{status:"REQUESTED",page:0,size:25}}),[done],true);
 const acctQueue=useLoad<Page<any>>(s=>call("GET","payment-account-changes",{signal:s,query:{status:"REQUESTED",size:25}}),[done],true);
 const acctChanges=useLoad<Page<any>>(s=>staffId?call("GET","payment-account-changes",{signal:s,query:{staffId,size:20}}):Promise.resolve({ok:true,status:200,data:{items:[],page:0,size:20,total:0}}),[staffId,done]);
 const s=rec.phase==="ready"&&rec.data?.id===staffId?rec.data:undefined;
 readyStaff.current=s?.id??"";
 const dirty=JSON.stringify(ch)!==JSON.stringify(original.current.ch)
  ||JSON.stringify(ct)!==JSON.stringify(original.current.ct)
  ||JSON.stringify(acct)!==JSON.stringify(original.current.acct)
  ||rej!==null||rejNote.length>0;
 const recordFailure=[failure,rec.failure].find(item=>item&&(item.kind==="unauthorized"||item.kind==="forbidden"||(item.kind==="notfound"&&item.code!=="none")));
 const expired=[org.failure,found.failure,queue.failure,acctQueue.failure,acctChanges.failure].find(item=>item?.kind==="unauthorized");
 const accessFailure=recordFailure??expired;
 const denied=!!accessFailure;
 const accountHistory=acctChanges.phase==="ready"?acctChanges.data?.items.filter((item:any)=>item.staffId===staffId)??[]:[];
 /** Empties all forms and renews all keys when another person is opened, so nothing typed for one person is sent for another. */
 function clearDrafts(){
  const fresh=emptyDrafts();
  original.current=fresh;
  setCh(fresh.ch);setCt(fresh.ct);setAcct(fresh.acct);
  setRej(null);setRejNote("");setSwitchTo(null);
  key.current=newKey();contractKey.current=newKey();accountKey.current=newKey();decisionKeys.current.clear();
 }
 /** Each edit renews the key of its own form: changed content is a new command, a retry the same one. */
 function editChange(next:typeof ch){key.current=newKey();setCh(next);}
 function editContract(next:typeof ct){contractKey.current=newKey();setCt(next);}
 function editAccount(next:typeof acct){accountKey.current=newKey();setAcct(next);}
 function selectStaff(id:string){
  if(pending.current||id===selectedStaff.current)return;
  if(dirty){setSwitchTo(id);return;}
  clearDrafts();setStaffId(id);setFailure(null);setDone(null);
 }
 useEffect(()=>{
  if(!switchTo&&!leaveTo)return;
  const dialog=switchDialog.current;
  if(dialog&&!dialog.open)dialog.showModal();
  return()=>{if(dialog?.open)dialog.close();};
 },[switchTo,leaveTo]);
 useEffect(()=>{
  if(!dirty&&!busy)return;
  const beforeUnload=(event:BeforeUnloadEvent)=>{if(allowLeave.current)return;event.preventDefault();event.returnValue="";};
  window.addEventListener("beforeunload",beforeUnload);
  return()=>window.removeEventListener("beforeunload",beforeUnload);
 },[dirty,busy]);
 useEffect(()=>{
  const protectNavigation=(event:MouseEvent)=>{
   if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   const anchor=event.target instanceof Element?event.target.closest("a[href]"):null;
   if(!(anchor instanceof HTMLAnchorElement)||anchor.hasAttribute("download")||(anchor.target&&anchor.target!=="_self"))return;
   const next=linkAddress(anchor);
   if(next.href===fullAddress().href||(next.origin===location.origin&&next.pathname===fullAddress().pathname&&next.search===fullAddress().search&&next.hash))return;
   if(!pending.current&&!dirty)return;
   event.preventDefault();event.stopImmediatePropagation();
   if(!pending.current)setLeaveTo(next.href);
  };
  document.addEventListener("click",protectNavigation,true);
  return()=>document.removeEventListener("click",protectNavigation,true);
 },[dirty]);
 useEffect(()=>{
  if(!denied)return;
  clearDrafts();setStaffId("");setQ("");setDone(null);
  if(accessFailure)setFailure(accessFailure);
 },[denied]);

 /** Sends a decision with a key kept for this route and content, so a retry decides once. */
 async function decision(route:string,body:Record<string,unknown>){
  const identity=JSON.stringify([route,body]);
  activeDecision.current=identity;
  let retryKey=decisionKeys.current.get(identity);
  if(!retryKey){retryKey=newKey();decisionKeys.current.set(identity,retryKey);}
  return call("POST",route,{body,key:retryKey});
 }
 async function run<T>(fn:()=>Promise<Result<T>>,ok?:()=>void,scope?:string,expected:"record"|"applied"="record"){
  if(pending.current||denied)return;
  if(scope&&(selectedStaff.current!==scope||readyStaff.current!==scope))return;
  activeDecision.current=null;
  pending.current=true;setBusy(true);setFailure(null);setDone(null);
  try{
   const r=await fn();
   if(scope&&selectedStaff.current!==scope)return;
   if(!r.ok){
    setFailure(r);
    if(r.code==="stale_version")rec.reload();
    if(r.kind==="unauthorized"||r.kind==="forbidden"||r.kind==="notfound"){
     clearDrafts();setStaffId("");setQ("");
    }
    return;
   }
   if(!r.data||typeof r.data!=="object"){
    setFailure({ok:false,kind:"unavailable",status:0,code:"hr_answer_lost",details:[]});
    return;
   }
   const acknowledgement=r.data as {id?:unknown;staffId?:unknown;version?:unknown;status?:unknown;applied?:unknown};
   const acknowledged=expected==="applied"
    ?typeof acknowledgement.applied==="number"&&Number.isSafeInteger(acknowledgement.applied)&&acknowledgement.applied>=0
    :typeof acknowledgement.id==="string"&&UUID_RE.test(acknowledgement.id)
     &&typeof acknowledgement.version==="number"&&Number.isSafeInteger(acknowledgement.version)&&acknowledgement.version>=1
     &&typeof acknowledgement.status==="string"&&acknowledgement.status.length>0
     &&(!scope||acknowledgement.staffId===scope);
   if(!acknowledged){
    // Sent, but the answer is not the one expected: it may be saved, and the kept key makes the next press the same command.
    setFailure({ok:false,kind:"unavailable",status:0,code:"hr_answer_lost",details:[]});
    return;
   }
   if(activeDecision.current)decisionKeys.current.delete(activeDecision.current);
   activeDecision.current=null;
   ok?.();
  }catch{
   setFailure({ok:false,kind:"unavailable",status:0,code:"hr_unavailable",details:[]});
  }finally{
   pending.current=false;setBusy(false);
  }
 }
 /** Forms and actions are drawn only for a job that holds the right; while the rights are being read nothing is offered. The service still decides. */
 const may=(right:string)=>caps.phase!=="loading"&&caps.can(right)!==false;
 const allowed=s?ALLOWED[s.status]??[]:[];
 const changeReason=!s?t("disabled.select"):!ch.kind?t("disabled.input"):!allowed.includes(ch.kind)?t("disabled.status",{status:enumLabel(lang,"staff",s.status)}):!ch.reason.trim()||!ch.date?t("disabled.input"):
  ch.kind==="TRANSFER"&&(!UUID_RE.test(ch.dept)||!UUID_RE.test(ch.pos))?t("disabled.input"):null;
 const contractReason=!s?t("disabled.select"):!UUID_RE.test(s.positionId)?t("disabled.input"):!/^[A-Z0-9_-]{1,32}$/.test(ct.employer)||!/^[A-Z]{2}$/.test(ct.country)||!/^[A-Z]{3}$/.test(ct.currency)||!ct.base||!ct.from?t("disabled.input"):typedMajor(ct.base,ct.currency)===null?AMOUNT_WORDS[lang==="fr"?"fr":"en"]:null;
 const accountReason=!s?t("disabled.select"):acct.token.length<8||!/^[A-Za-z0-9._:/+=-]+$/.test(acct.token)||!/^[*A-Za-z0-9 -]{4,20}$/.test(acct.mask)?t("disabled.input"):null;
 const posForDept=(org.data?.positions??[]).filter((p:any)=>!ch.dept||p.departmentId===ch.dept);

 if(denied)return <ActionError failure={accessFailure??null}/>;
 return <>
  <ActionError failure={failure} onReload={()=>{rec.reload();setFailure(null);}}/>
  {done&&<Notice>{done}</Notice>}
  {dirty&&<p className={styles.hint} role="status">{copy.unsaved}</p>}
  <dialog onKeyDown={containDialogFocus} ref={switchDialog} aria-labelledby="em-switch-title" onCancel={event=>{event.preventDefault();setSwitchTo(null);setLeaveTo(null);}}>
   <h2 id="em-switch-title">{leaveTo?copy.leaveTitle:copy.switchTitle}</h2>
   <p>{leaveTo?copy.leaveHelp:copy.switchHelp}</p>
   <div className={styles.actions}>
    <button type="button" className="button-secondary" onClick={()=>{setSwitchTo(null);setLeaveTo(null);}}><Pencil aria-hidden="true" className="icon-md"/>{copy.keep}</button>
    <button type="button" className="button-danger" onClick={()=>{
     if(leaveTo&&!pending.current){const destination=leaveTo;allowLeave.current=true;clearDrafts();setLeaveTo(null);window.location.assign(destination);return;}
     const next=switchTo;
     if(!next||pending.current)return;
     clearDrafts();setStaffId(next);setFailure(null);setDone(null);
    }}><Trash2 aria-hidden="true" className="icon-md"/>{leaveTo?copy.leaveDiscard:copy.discard}</button>
   </div>
  </dialog>
  <fieldset disabled={busy} aria-busy={busy} aria-label={t("nav.employment")} className={styles.busy}>
  <div className={styles.cols}>
   <div>
    <section className={styles.panel} aria-label={t("emp.pick")}>
     <h2>{t("emp.pick")}</h2>
     <Field id="em-q" label={t("common.search")}><input id="em-q" type="search" maxLength={80} value={q} onChange={e=>setQ(e.target.value)}/></Field>
     {found.data&&found.data.items.length>0&&<ul className={styles.list}>{found.data.items.map((r:any)=><li key={r.id}>
      <button type="button" className={styles.row} aria-pressed={staffId===r.id} onClick={()=>selectStaff(r.id)}>
       <strong>{r.familyName}, {r.givenName}</strong><span className={styles.mono}>{r.staffId??r.staffNumber}</span></button></li>)}</ul>}
     {found.phase==="failed"&&found.failure&&<FailureView failure={found.failure} onRetry={found.reload}/>}
     {q.trim().length>=2&&found.phase==="ready"&&found.data?.items.length===0&&<Empty message="common.noMatch"/>}
     {org.phase==="failed"&&org.failure&&<FailureView failure={org.failure} onRetry={org.reload}/>}
     {!s&&!staffId&&<p>{t("emp.select")}</p>}
     {staffId&&rec.phase==="loading"&&<Loading/>}
     {staffId&&rec.phase==="failed"&&rec.failure&&<FailureView failure={rec.failure} onRetry={rec.reload}/>}
    </section>
    <section className={styles.panel} aria-label={t("emp.changes")}>
     <h2>{t("emp.pending")}</h2>
     {queue.phase==="loading"&&!queue.data&&<Loading/>}
     {queue.phase==="failed"&&queue.failure&&<FailureView failure={queue.failure} onRetry={queue.reload}/>}
     {queue.phase==="ready"&&queue.data&&queue.data.items.length===0&&<Empty/>}
     {queue.phase==="ready"&&queue.data&&queue.data.items.length>0&&<ul className={styles.list}>{queue.data.items.map((c:any)=><li key={c.id} className={styles.card}>
      <Badge tone="info">{enumLabel(lang,"kind",c.kind)}</Badge> <div><strong>{c.familyName}</strong> <span className={styles.mono}>{c.staffNumber}</span></div>
      <div className={styles.hint}>{fmtDay(c.effectiveDate)} · {c.reason}</div>
      <div className={styles.actions}>
       <button type="button" className="button-secondary" onClick={()=>selectStaff(c.staffId)}><FolderOpen aria-hidden="true" className="icon-md"/>{t("dir.open")}</button>
       {may(M24.staffApprove)&&<><ActionButton need={M24.staffApprove} icon={Check} label={t("common.approve")} confirmFor={`${c.familyName} · ${enumLabel(lang,"kind",c.kind)}`} busy={busy} onClick={()=>void run(()=>decision(`changes/${c.id}/decision`,{expectedVersion:c.version,approve:true}),()=>setDone(t("common.approve")))}/>
       <ActionButton need={M24.staffApprove} icon={X} label={t("common.reject")} onClick={()=>{setRej({id:c.id,version:c.version,kind:"change"});setRejNote("");}}/></>}
      </div></li>)}</ul>}
     {/* Not shown to a job that may not do it (the director reads these pages); the service still decides for everyone else. */}
     {may(M24.staffApprove)&&<div className={styles.actions}><ActionButton need={M24.staffApprove} icon={CalendarCheck} label={t("emp.applyDue")} busy={busy} onClick={()=>void run(()=>decision("changes/apply-due",{}),()=>setDone(t("emp.applyDue")),undefined,"applied")}/></div>}
     {rej&&<div className={styles.formGrid}>
      <Field id="rj-n" required label={t("common.reason")} wide><input id="rj-n" autoFocus maxLength={300} value={rejNote} onChange={e=>setRejNote(e.target.value)}/></Field>
      <div className={styles.actions}><ActionButton need={rej.kind==="change"?M24.staffApprove:M24.contractApprove} icon={X} label={t("common.reject")} tone="danger" busy={busy} reason={rejNote.trim()?null:t("err.reason_required")}
       onClick={()=>void run(()=>decision(rej.kind==="change"?`changes/${rej.id}/decision`:`contracts/${rej.id}/decision`,{expectedVersion:rej.version,approve:false,note:rejNote.trim()}),()=>{setRej(null);setRejNote("");setDone(t("common.reject"));},rej.staffId)}/>
       <button type="button" className="button-secondary" onClick={()=>setRej(null)}><X aria-hidden="true" className="icon-md"/>{t("common.cancel")}</button></div></div>}
    </section>
    <section className={styles.panel} aria-label={t("emp.pendingAccounts")}>
     <h2>{t("emp.pendingAccounts")}</h2>
     {acctQueue.phase==="loading"&&!acctQueue.data&&<Loading/>}
     {acctQueue.phase==="failed"&&acctQueue.failure&&<FailureView failure={acctQueue.failure} onRetry={acctQueue.reload}/>}
     {acctQueue.phase==="ready"&&acctQueue.data&&acctQueue.data.items.length===0&&<Empty message="common.noPending"/>}
     {acctQueue.phase==="ready"&&acctQueue.data&&acctQueue.data.items.length>0&&<ul className={styles.list}>{acctQueue.data.items.map((c:any)=><li key={c.id} className={styles.card}>
      <strong>{c.familyName}</strong> <span className={styles.mono}>{c.staffNumber}</span>
      <div className={styles.hint}>{fmtTime(lang,c.createdAt)}</div>
      <div className={styles.actions}><button type="button" className="button-secondary" onClick={()=>selectStaff(c.staffId)}><FolderOpen aria-hidden="true" className="icon-md"/>{t("dir.open")}</button></div>
     </li>)}</ul>}
    </section>
   </div>

   <div>
    {s&&<section className={styles.panel} aria-label={t("nav.employment")} aria-live="polite">
     <h2>{s.familyName}, {s.givenName} <Badge tone={toneFor(s.status)}>{enumLabel(lang,"staff",s.status)}</Badge>{s.classification==="CONFIDENTIAL"&&<> <Badge tone="warn">{enumLabel(lang,"class",s.classification)}</Badge></>}</h2>
     <dl className={styles.kv}>
      <dt>{t("dir.number")}</dt><dd className={styles.mono}>{s.staffId??s.staffNumber}</dd><dt>{t("common.department")}</dt><dd>{departmentName((org.data?.departments??[]).find((d:any)=>d.code===s.departmentCode)?.name||s.departmentCode,lang)} · {jobTitle(s.positionTitle,lang)}</dd>
      <dt>{t("emp.hire")}</dt><dd>{hireDateText(s,lang==="fr",fmtDay)}</dd><dt>{t("emp.last")}</dt><dd>{fmtDay(s.lastEffectiveDate)}</dd>
      {s.terminationDate&&<><dt>{enumLabel(lang,"kind","TERMINATE")}</dt><dd>{fmtDay(s.terminationDate)}</dd></>}
     </dl>
     {s.canManageBadge===true&&<StaffBadge key={s.id} id={s.id} number={s.staffId??s.staffNumber} name={s.givenName+" "+s.familyName} active={s.status==="ACTIVE"} lang={lang}/>}
     <StaffProfileView key={"profile-"+s.id} id={s.id} lang={lang}/>
     <div className={styles.actions}><Link className="button-secondary" href={HR_PATH.file(s.id)}><FolderOpen aria-hidden="true" className="icon-md"/>{t("dir.file")}</Link></div>
     {may(M24.staffManage)&&<form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("emp.requestChange")} columns={2}>
      <Field id="ch-k" required label={t("emp.kind")}><select id="ch-k" value={ch.kind} onChange={e=>{editChange({...ch,kind:e.target.value});key.current=newKey();}}>
       <option value="">—</option>{KINDS.map(k=><option key={k} value={k} disabled={!allowed.includes(k)}>{enumLabel(lang,"kind",k)}</option>)}</select></Field>
      <Field id="ch-d" required label={t("emp.effective")}><DateInput id="ch-d" type="date" value={ch.date} onChange={e=>{editChange({...ch,date:e.target.value});key.current=newKey();}}/></Field>
      {ch.kind==="TRANSFER"&&<>
       <Field id="ch-td" required label={t("emp.toDept")}><select id="ch-td" value={ch.dept} onChange={e=>editChange({...ch,dept:e.target.value,pos:""})}><option value="">—</option>{(org.data?.departments??[]).map((d:any)=><option key={d.id} value={d.id}>{d.name||d.code}</option>)}</select></Field>
       <Field id="ch-tp" required label={t("emp.toPos")}><select id="ch-tp" value={ch.pos} onChange={e=>editChange({...ch,pos:e.target.value})}><option value="">—</option>{posForDept.map((p:any)=><option key={p.id} value={p.id}>{jobTitle(p.title,lang)}</option>)}</select></Field></>}
      <Field id="ch-r" required label={t("common.reason")} wide><input id="ch-r" maxLength={300} value={ch.reason} onChange={e=>{editChange({...ch,reason:e.target.value});key.current=newKey();}}/></Field>
     </FormSection>
     <div className={styles.actions}><ActionButton need={M24.staffManage} icon={Send} tone="primary" label={t("emp.requestAction")} confirmFor={s?`${s.familyName}, ${s.givenName} · ${enumLabel(lang,"kind",ch.kind)}`:undefined} reason={changeReason} busy={busy}
      onClick={()=>void run(()=>call("POST",`staff/${s.id}/changes`,{key:key.current,body:{expectedVersion:s.version,kind:ch.kind,effectiveDate:ch.date,reason:ch.reason.trim(),toDepartmentId:ch.kind==="TRANSFER"?ch.dept:null,toPositionId:ch.kind==="TRANSFER"?ch.pos:null}}),()=>{key.current=newKey();const next={...ch,kind:"",reason:""};original.current.ch=next;setCh(next);setDone(t("emp.requestAction"));},s.id)}/></div></form>}
     <h3>{t("emp.changes")}</h3>
     {s.changes.length===0?<p>{t("common.none")}</p>:<ul className={styles.list}>{s.changes.map(c=><li key={c.id} className={styles.card}>
      <Badge tone={toneFor(c.status)}>{enumLabel(lang,"change",c.status)}</Badge> {enumLabel(lang,"kind",c.kind)} · {fmtDay(c.effectiveDate)}<div className={styles.hint}>{c.reason}</div></li>)}</ul>}
     <h3>{t("common.history")}</h3>
     <ol className={styles.timeline}>{s.history.map(h=><li key={h.eventId}><strong>{enumLabel(lang,"kind",h.action)}</strong> {h.fromStatus?`${enumLabel(lang,"staff",h.fromStatus)} → `:""}{h.toStatus?enumLabel(lang,"staff",h.toStatus):""}<div className={styles.hint}>{fmtTime(lang,h.occurredAt)}</div></li>)}</ol>
    </section>}

    {s&&<section className={styles.panel} aria-label={t("emp.contracts")}>
     <h2>{t("emp.contracts")}</h2>
     {!s.contracts?<p className={styles.hint}>{t("emp.compHidden")}</p>:<>
      {s.contracts.length===0?<p>{t("emp.noContracts")}</p>:<ul className={styles.list}>{s.contracts.map(c=><li key={c.id} className={styles.card}>
       <Badge tone={toneFor(c.status)}>{enumLabel(lang,"contract",c.status)}</Badge> {t("emp.contractVersion",{v:c.contractVersion})} · {c.employerCode} · {c.countryCode}
       <div><strong>{showMoney(c.baseAmount,lang)} {String(c.currency).trim()}</strong> · {enumLabel(lang,"basis",c.payBasis)} · {fmtDay(c.effectiveFrom)}{c.effectiveTo?` → ${fmtDay(c.effectiveTo)}`:""}</div>
       {may(M24.contractApprove)&&<div className={styles.actions}>
        <ActionButton need={M24.contractApprove} icon={Check} label={t("common.approve")} confirmFor={`${s.familyName}, ${s.givenName} · ${t("emp.contractVersion",{v:c.contractVersion})}`} busy={busy} reason={c.status==="DRAFT"?null:t("disabled.status",{status:enumLabel(lang,"contract",c.status)})} onClick={()=>void run(()=>decision(`contracts/${c.id}/decision`,{expectedVersion:c.version??1,approve:true}),()=>setDone(t("common.approve")),s.id)}/>
        <ActionButton need={M24.contractApprove} icon={X} label={t("common.reject")} reason={c.status==="DRAFT"?null:t("disabled.status",{status:enumLabel(lang,"contract",c.status)})} onClick={()=>{setRej({id:c.id,version:c.version??1,kind:"contract",staffId:s.id});setRejNote("");}}/>
       </div>}</li>)}</ul>}
      {may(M24.contractManage)&&<form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("emp.draftContract")} columns={2}>
       <Field id="ct-e" required label={t("emp.employer")}><input id="ct-e" value={ct.employer} maxLength={32} onChange={e=>editContract({...ct,employer:e.target.value.trim().toUpperCase()})}/></Field>
       <Field id="ct-c" required label={t("emp.country")}><input id="ct-c" value={ct.country} maxLength={2} onChange={e=>editContract({...ct,country:e.target.value.trim().toUpperCase()})}/></Field>
       <Field id="ct-u" required label={t("emp.currency")}><input id="ct-u" value={ct.currency} maxLength={3} onChange={e=>editContract({...ct,currency:e.target.value.trim().toUpperCase()})}/></Field>
       <Field id="ct-b" required label={t("emp.basis")}><select id="ct-b" value={ct.basis} onChange={e=>editContract({...ct,basis:e.target.value})}>{["MONTHLY","HOURLY"].map(b=><option key={b} value={b}>{enumLabel(lang,"basis",b)}</option>)}</select></Field>
       <Field id="ct-a" required label={t("emp.base")}><input id="ct-a" inputMode="decimal" className={styles.mono} value={ct.base} onChange={e=>editContract({...ct,base:e.target.value})}/></Field>
       <Field id="ct-f" required label={t("emp.contractFrom")}><DateInput id="ct-f" type="date" value={ct.from} onChange={e=>editContract({...ct,from:e.target.value})}/></Field>
       <Field id="ct-t" label={t("emp.contractTo")}><DateInput id="ct-t" type="date" value={ct.to} onChange={e=>editContract({...ct,to:e.target.value})}/></Field>
      </FormSection>
      <div className={styles.actions}><ActionButton need={M24.contractManage} icon={Save} label={t("emp.draftAction")} reason={contractReason} busy={busy}
       onClick={()=>void run(()=>call("POST",`staff/${s.id}/contracts`,{key:contractKey.current,body:{employerCode:ct.employer,countryCode:ct.country,currency:ct.currency,payBasis:ct.basis,baseAmount:typedMajor(ct.base,ct.currency),positionId:s.positionId,effectiveFrom:ct.from,effectiveTo:ct.to||null}}),()=>{contractKey.current=newKey();const next={...ct,base:""};original.current.ct=next;setCt(next);setDone(t("emp.draftAction"));},s.id)}/></div></form>}</>}
     
     {may(M24.contractManage)&&<form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("emp.account")} note={t("emp.accountHint")} columns={2}>
      <Field id="ac-t" required label={t("emp.accountToken")}><input id="ac-t" autoComplete="off" className={styles.mono} value={acct.token} onChange={e=>editAccount({...acct,token:e.target.value.trim()})}/></Field>
      <Field id="ac-m" required label={t("emp.accountMask")}><input id="ac-m" autoComplete="off" value={acct.mask} maxLength={20} onChange={e=>editAccount({...acct,mask:e.target.value.trim()})}/></Field>
     </FormSection>
     <div className={styles.actions}><ActionButton need={M24.contractManage} icon={Send} label={t("emp.accountAction")} reason={accountReason} busy={busy} onClick={()=>void run(()=>call("POST",`staff/${s.id}/payment-account`,{key:accountKey.current,body:{accountToken:acct.token,accountMask:acct.mask}}),()=>{accountKey.current=newKey();original.current.acct={token:"",mask:""};setAcct(original.current.acct);setDone(t("emp.accountRequested"));},s.id)}/></div></form>}
     <h4>{t("emp.accountHistory")}</h4>
     {acctChanges.phase==="loading"?<Loading/>:acctChanges.phase==="failed"&&acctChanges.failure?<p className={styles.hint}>{t("emp.compHidden")}</p>
      :accountHistory.length>0?<ul className={styles.list}>{accountHistory.map((c:any)=><li key={c.id} className={styles.card}>
       <Badge tone={toneFor(c.status)}>{enumLabel(lang,"acct",c.status)}</Badge> <span className={styles.mono}>{c.accountMask}</span> · {fmtTime(lang,c.createdAt)}
       <div className={styles.hint}>{t("emp.requestedBy")}: <span>{who(c.requestedBy)}</span>{c.decidedBy?<> · {t("pa.auth.decidedBy")}: <span>{who(c.decidedBy)}</span></>:null}{c.decisionNote?` · ${c.decisionNote}`:""}</div>
       {c.status==="REQUESTED"&&may(M24.contractApprove)&&<div className={styles.actions}>
        <ActionButton need={M24.contractApprove} icon={Check} label={t("common.approve")} confirmFor={`${s.familyName}, ${s.givenName} · ${t("emp.account")}`} busy={busy} reason={null} onClick={()=>void run(()=>decision(`payment-account-changes/${c.id}/decision`,{expectedVersion:c.version,approve:true}),()=>setDone(t("emp.accountApproved")),s.id)}/>
        <ActionButton need={M24.contractApprove} icon={X} label={t("common.reject")} tone="danger" confirmFor={`${s.familyName}, ${s.givenName} · ${t("emp.account")}`} busy={busy} reason={null} onClick={()=>void run(()=>decision(`payment-account-changes/${c.id}/decision`,{expectedVersion:c.version,approve:false,note:t("emp.accountRejectedNote")}),()=>setDone(t("common.reject")),s.id)}/></div>}
      </li>)}</ul>:<p className={styles.hint}>{t("common.none")}</p>}
    </section>}
   </div>
  </div>
  </fieldset>
  {/* The HR checker's queue of staff self-service entries (account links, credentials), also shown on My profile. Hidden for roles the service refuses. */}
  <ProfileReviews lang={lang}/>
 </>;
}
export function Employment(){return <HrFrame screen="M24-S02" intro="emp.intro"><Inner/></HrFrame>;}
