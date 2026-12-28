"use client";
/**
 * Directed nursing tasks (M10, V496): the head of department (ward manager, nurse in charge, matron) or an administrator assigns a task
 * to a named nurse, for a patient on the ward or for the whole ward, with a task category (governed policy), instructions, a priority
 * and a due time. The list below shows the status of every task the signed-in person assigned, and each open task can be reassigned.
 * The server decides who may do this (nursing_task:assign, or nursing_task:ward_assign for ward tasks); a refusal is shown as such.
 * "Saved" appears only after the server confirms; one command id is kept per intent, so a retry after a lost answer is a replay.
 * Opens its forms in front of the page (InFrontDialog). Mount points: see the component report (NurseDashboard / NursingWorkbench S01).
 */
import {useEffect,useMemo,useRef,useState} from "react";
import {TriangleAlert,Building2,CalendarClock,ClipboardPlus,RefreshCw,Send,UserRound,UserRoundCog} from "lucide-react";
import {InFrontDialog,Field,FacilityDateTimeInput,StateMessage,facilityInputToIso,isoToFacilityInput} from "../dashboards/kit";
import {bff} from "../../lib/clinical-bff";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useFacilityProfile,showTime} from "../../lib/facility-profile";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {serverMessage,stateLabel,refusedWith} from "../../lib/clinical/server-message";
import {uuidV4} from "../../lib/uuid";
import {nursingCall} from "../../lib/nursing/client";
import {reasonLabel} from "../../lib/nursing/reason-codes";
import {nursingStaff} from "../../lib/nursing/handover-receivers";
import {PRIORITIES,TEXT,canReassign,commandIds,directedTaskRequest,fill,isId,priorityLabel,refusal,taskProgress,type DirectedForm,type Locale,type Progress} from "../../lib/nursing/task-direction";
import {patientLabel,usePatientIdentities,WardPicker} from "../shared-pickers/pickers";
import styles from "./task-direction.module.css";

type Json=Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:"";
const rows=(v:unknown):Json[]=>Array.isArray(v)?v.filter(x=>x&&typeof x==="object") as Json[]:[];
const TONE:Record<Progress,"success"|"warning"|"danger"|undefined>={unassigned:"warning",awaiting_acceptance:"warning",accepted:undefined,done:"success",verified:"success",not_done:"danger",cancelled:undefined};
const EMPTY={scope:"patient" as "patient"|"ward",ward:"",encounter:"",patient:"",policyId:"",categoryDisplay:"",description:"",instructions:"",priority:"",dueLocal:"",assignee:""};

/** Nurse picker from the staff directory (people with a sign-in). A failed directory read is said, with Retry; no reference is ever typed. */
export function NursePicker({id,lang,label,value,onChange,exclude}:{id:string;lang:Locale;label:string;value:string;onChange:(v:string)=>void;exclude?:string}){
 const [round,setRound]=useState(0);
 return <NursePickerRead key={round} {...{id,lang,label,value,onChange,exclude}} retry={()=>setRound(n=>n+1)}/>;
}
/** The nurse list itself, without the person named in "exclude" (who already holds the task). */
function NursePickerRead({id,lang,label,value,onChange,exclude,retry}:{id:string;lang:Locale;label:string;value:string;onChange:(v:string)=>void;exclude?:string;retry:()=>void}){
 const t=TEXT[lang];const staff=useStaffDirectory();
 const people=nursingStaff(staff.entries).filter(e=>e.userRef&&e.userRef.toLowerCase()!==(exclude??"").toLowerCase());
 if(staff.phase==="loading")return <StateMessage kind="loading" message={t.loading}/>;
 if(staff.phase==="failed")return <div className={styles.actions}><StateMessage kind="unavailable" message={label+": "+t.staffDown}/><button type="button" className={styles.button} onClick={retry}><RefreshCw aria-hidden="true"/>{t.retry}</button></div>;
 if(!people.length)return <StateMessage kind="empty" message={label+": "+t.noStaff}/>;
 return <Field lang={lang} label={label} required><select id={id} value={value} onChange={e=>onChange(e.target.value)} required><option value="">{t.chooseNurse}</option>{people.map(e=><option key={e.userRef!} value={e.userRef!}>{e.displayName+(e.role?" - "+e.role:"")}</option>)}</select></Field>;
}

/** Patients holding a bed on the chosen ward (M04 bed board): choosing one gives patient and stay together. */
function InpatientSelect({lang,ward,value,onPick}:{lang:Locale;ward:string;value:string;onPick:(patient:string,encounter:string)=>void}){
 const t=TEXT[lang];
 const [state,setState]=useState<{ward:string;rows:{bed:string;patientId:string;encounterId:string}[]|null;failed:boolean}>({ward:"",rows:null,failed:false});
 const [round,setRound]=useState(0);
 useEffect(()=>{
  let live=true;setState({ward,rows:null,failed:false});
  if(!isId(ward))return;
  void (async()=>{
   try{
    const r=await fetch("/api/beds/proxy/board/"+encodeURIComponent(ward),{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error"});
    const body=r.ok?await r.json() as {beds?:unknown}:null;
    if(!live)return;
    if(!body||!Array.isArray(body.beds)){setState({ward,rows:null,failed:true});return;}
    setState({ward,failed:false,rows:rows(body.beds).filter(b=>isId(b.patientId)&&isId(b.encounterId)).map(b=>({bed:str(b.bed),patientId:str(b.patientId),encounterId:str(b.encounterId)}))});
   }catch{if(live)setState({ward,rows:null,failed:true});}
  })();
  return()=>{live=false;};
 },[ward,round]);
 const list=state.ward===ward?state.rows??[]:[];
 const who=usePatientIdentities(list.map(r=>r.patientId));
 if(!isId(ward))return <p className={styles.meta}>{t.chooseWard}</p>;
 if(state.failed)return <div className={styles.actions}><p className={styles.alert} role="alert">{t.readFailed}</p><button type="button" className={styles.button} onClick={()=>setRound(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.retry}</button></div>;
 if(state.rows&&!list.length)return <p role="status">{t.noInpatient}</p>;
 return <Field lang={lang} label={t.patient} required><select id="ta-patient" value={value} required onChange={e=>{const r=list.find(x=>x.encounterId===e.target.value);onPick(r?.patientId??"",r?.encounterId??"");}}>
  <option value="">{t.select}</option>{list.map(r=><option key={r.encounterId} value={r.encounterId}>{patientLabel(who[r.patientId],lang)} · {t.bed} {r.bed}</option>)}</select></Field>;
}

/** Gives nursing tasks to nurses of a ward and moves them to somebody else. */
export function TaskAssignment({initialWard="",heading=true,openRequest=0,ownOpenButton=true}:{
 /** The ward already chosen on the host screen; the assigner is not asked for it again. */
 initialWard?:string;
 /** False when the host already shows a heading for this panel. */
 heading?:boolean;
 /** The host's own button: each new number opens the task form. */
 openRequest?:number;
 /** False when the host shows the button that opens the form (one button, not two). */
 ownOpenButton?:boolean;
}){
 const [lang]=useShellLanguage();const t=TEXT[lang];
 const profile=useFacilityProfile();
 const staff=useStaffDirectory();
 const cmds=useRef(commandIds(uuidV4)).current;
 const [open,setOpen]=useState(false);
 const [f,setF]=useState({...EMPTY,ward:isId(initialWard)?initialWard.toLowerCase():""});
 const [missing,setMissing]=useState<string[]>([]);
 const [busy,setBusy]=useState(false);
 const [formError,setFormError]=useState("");
 const [saved,setSaved]=useState(false);
 const [notice,setNotice]=useState("");
 const [tick,setTick]=useState(0);
 const [policies,setPolicies]=useState<{rows:Json[]|null;failed:boolean}>({rows:null,failed:false});
 const [list,setList]=useState<{rows:Json[]|null;error:string}>({rows:null,error:""});
 const [reassign,setReassign]=useState<{task:Json;to:string;error:string;busy:boolean;saved:boolean}|null>(null);
 const set=(k:keyof typeof EMPTY)=>(v:string)=>{setSaved(false);setFormError("");setF(p=>({...p,[k]:v}));};
 const say=(code:string)=>refusal(code,lang,serverMessage);
 const nurseName=(ref:unknown)=>staff.find(str(ref))?.displayName??(lang==="fr"?"Infirmier non identifié":"Nurse not identified");

 useEffect(()=>{if(!open)return;let live=true;setPolicies({rows:null,failed:false});
  void nursingCall("GET","policies").then(r=>{if(!live)return;const p=r.ok?r.data.policies:null;setPolicies(Array.isArray(p)?{rows:rows(p).filter(x=>x.status==="ACTIVE"),failed:false}:{rows:null,failed:true});});
  return()=>{live=false;};},[open]);
 useEffect(()=>{let live=true;
  void nursingCall("GET","tasks-assigned-by-me",undefined,"limit=50").then(r=>{if(!live)return;const v=r.ok?r.data.tasks:null;setList(Array.isArray(v)?{rows:rows(v),error:""}:{rows:null,error:r.ok?"invalid_response":r.error});});
  return()=>{live=false;};},[tick]);
 const patients=usePatientIdentities((list.rows??[]).map(x=>str(x.patientId)).filter(isId));

 const policy=(policies.rows??[]).find(p=>str(p.policyId)===f.policyId);
 const form:DirectedForm=useMemo(()=>({scope:f.scope,ward:f.ward,encounter:f.encounter,patient:f.patient,
  policy:policy?{categorySystem:str(policy.categorySystem),categoryCode:str(policy.categoryCode)}:null,
  // No short name given: the task itself is the name.
  categoryDisplay:f.categoryDisplay.trim()||f.description.trim().slice(0,200),description:f.description,instructions:f.instructions,priority:f.priority,
  dueAt:f.dueLocal?facilityInputToIso(f.dueLocal,profile.timeZone||undefined):"",assignee:f.assignee}),[f,policy,profile.timeZone]);

 const submit=async()=>{
  const req=directedTaskRequest(form);
  if(!req.ok){setMissing(req.missing);setFormError(t.missing);return;}
  setMissing([]);setBusy(true);setFormError("");
  const commandId=cmds.id("create",req);
  const r=await nursingCall("POST",req.route,{commandId,...req.body});
  setBusy(false);
  if(!r.ok){setFormError(refusedWith(t.refused,r.error,say(r.error)));return;}
  cmds.done("create",req);
  setSaved(true);setNotice(fill(t.saved,{nurse:nurseName(f.assignee)}));
  setF(p=>({...EMPTY,ward:p.ward,scope:p.scope}));setOpen(false);setTick(n=>n+1);
 };
 const doReassign=async()=>{
  if(!reassign||!canReassign(reassign.task,reassign.to))return;
  const task=reassign.task;const inputs={task:str(task.taskId),version:task.version,to:reassign.to};
  setReassign({...reassign,busy:true,error:""});
  const r=await nursingCall("POST","tasks/"+str(task.taskId).toLowerCase()+"/assign",{commandId:cmds.id("reassign",inputs),expectedVersion:Number(task.version),assigneeId:reassign.to.toLowerCase()});
  if(!r.ok){
   setReassign(x=>x&&{...x,busy:false,error:refusedWith(t.refused,r.error,say(r.error))});
   if(r.error==="version_conflict")setTick(n=>n+1);
   return;
  }
  cmds.done("reassign",inputs);
  setNotice(fill(t.reassigned,{nurse:nurseName(reassign.to)}));setReassign(null);setTick(n=>n+1);
 };
 const err=(k:string)=>missing.includes(k)?t.missing:null;
 // Opens with the usual answers written: routine, the next full hour. Each can be changed; what to do is always asked.
 const start=()=>{setNotice("");setSaved(false);setF(p=>({...p,priority:p.priority||"ROUTINE",dueLocal:p.dueLocal||isoToFacilityInput(new Date(Math.floor(Date.now()/3600000+1)*3600000),profile.timeZone||undefined)}));setOpen(true);};
 useEffect(()=>{if(openRequest>0)start();},[openRequest]);
 // One active task category: it is not asked.
 useEffect(()=>{const only=policies.rows?.length===1?str(policies.rows[0].policyId):"";if(only&&open)setF(p=>p.policyId?p:{...p,policyId:only});},[policies.rows,open]);
 // The one nurse in charge of the chosen patient is proposed; a nurse the person chose is never changed.
 const proposed=useRef("");
 useEffect(()=>{
  let live=true;const was=proposed.current;proposed.current="";
  if(was)setF(p=>p.assignee===was?{...p,assignee:""}:p);
  if(isId(f.encounter))void bff<{nursesInCharge?:{staffId?:string}[]|null}>("beds","GET","placement/"+f.encounter.toLowerCase()).then(r=>{
   if(!live||!r.ok||!Array.isArray(r.data?.nursesInCharge))return;
   const pick=r.data.nursesInCharge.map(n=>str(n?.staffId)).filter(isId);
   if(pick.length===1)setF(p=>{if(p.assignee)return p;proposed.current=pick[0];return {...p,assignee:pick[0]};});
  });
  return()=>{live=false;};
 },[f.encounter]);

 return <section className={styles.section} aria-labelledby="ta-heading">
  <div className={styles.head}>
   {heading?<h2 id="ta-heading">{t.assignedByMe}</h2>:<span id="ta-heading" hidden>{t.assignedByMe}</span>}
   <div className={styles.actions}>
    <button type="button" className={styles.button} onClick={()=>setTick(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.refresh}</button>
    {ownOpenButton&&<button type="button" className={`${styles.button} ${styles.primary}`} onClick={start}><ClipboardPlus aria-hidden="true"/>{t.assignOpen}</button>}
   </div>
  </div>
  <p className={styles.notice} role="status" aria-live="polite">{notice}</p>
  {list.rows===null&&!list.error&&<StateMessage kind="loading" message={t.loading}/>}
  {list.error&&<div className={styles.actions}><StateMessage kind={list.error==="permission_denied"?"denied":"unavailable"} message={t.readFailed+" "+say(list.error)}/><button type="button" className={styles.button} onClick={()=>setTick(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.retry}</button></div>}
  {list.rows&&!list.rows.length&&<StateMessage kind="empty" message={t.noneAssigned}/>}
  {list.rows&&list.rows.length>0&&<ul className={styles.list}>{list.rows.map(task=>{
   const p=taskProgress(task);const overdue=task.overdue===true;
   return <li key={str(task.taskId)} className={styles.card} data-overdue={overdue||undefined}>
    <div className={styles.title}>{str(task.categoryDisplay)} — {str(task.description)}
     <span className={styles.badge} data-tone={TONE[p]}>{t.progress[p]}</span>
     {overdue&&<span className={styles.badge} data-tone="danger"><TriangleAlert aria-hidden="true"/>{t.overdue}</span>}</div>
    <p className={styles.meta}>
     <span>{isId(task.patientId)?<><UserRound aria-hidden="true"/>{patientLabel(patients[str(task.patientId)],lang)}</>:<><Building2 aria-hidden="true"/>{t.wardLevel}</>}</span>
     <span><UserRoundCog aria-hidden="true"/>{t.assignedTo}: {isId(task.assignedTo)?nurseName(task.assignedTo):t.progress.unassigned}</span>
     <span><CalendarClock aria-hidden="true"/>{t.due}: {str(task.dueAt)?showTime(str(task.dueAt)):"—"}</span>
     <span>{t.priority}: {priorityLabel(str(task.priority),lang)}</span>
     {p==="not_done"&&str(task.exceptionReasonCode)&&<span>{t.reason}: {reasonLabel(str(task.exceptionReasonCode),lang)}</span>}
    </p>
    {str(task.instructions)&&<p className={styles.instructions}><strong>{t.instructionsShown}: </strong>{str(task.instructions)}</p>}
    {["PLANNED","ASSIGNED"].includes(str(task.status))&&<div className={styles.actions}>
     <button type="button" className={styles.button} onClick={()=>setReassign({task,to:"",error:"",busy:false,saved:false})}><UserRoundCog aria-hidden="true"/>{t.reassign}</button></div>}
   </li>;})}</ul>}

  <InFrontDialog open={open} onClose={()=>setOpen(false)} title={t.assignTitle} description={t.assignHint} icon={ClipboardPlus} lang={lang} busy={busy} saved={saved} size="form">
   <form className={styles.form} noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
    <fieldset className={styles.scope}><legend>{t.scope}</legend>
     <label className={styles.check}><input type="radio" name="ta-scope" checked={f.scope==="patient"} onChange={()=>set("scope")("patient")}/>{t.scopePatient}</label>
     <label className={styles.check}><input type="radio" name="ta-scope" checked={f.scope==="ward"} onChange={()=>set("scope")("ward")}/>{t.scopeWard}</label>
    </fieldset>
    <WardPicker id="ta-ward" value={f.ward} onChange={v=>{set("ward")(v);setF(p=>({...p,encounter:"",patient:""}));}} lang={lang} label={t.ward}/>
    {err("ward")&&<p className={styles.alert}>{t.chooseWard}</p>}
    {f.scope==="patient"&&<InpatientSelect lang={lang} ward={f.ward} value={f.encounter} onPick={(patient,encounter)=>setF(p=>({...p,patient,encounter}))}/>}
    {f.scope==="patient"&&err("patient")&&isId(f.ward)&&<p className={styles.alert}>{t.missing}</p>}
    {policies.rows===null&&!policies.failed&&<StateMessage kind="loading" message={t.loading}/>}
    {policies.failed&&<StateMessage kind="unavailable" message={t.policyDown}/>}
    {policies.rows&&!policies.rows.length&&<StateMessage kind="empty" message={t.noPolicy}/>}
    {policies.rows&&policies.rows.length>1&&<Field lang={lang} label={t.category} required error={err("policy")}><select id="ta-policy" value={f.policyId} required onChange={e=>set("policyId")(e.target.value)}><option value="">{t.select}</option>{policies.rows.map(p=><option key={str(p.policyId)} value={str(p.policyId)}>{stateLabel(p.categoryCode,lang)}{str(p.sourceRef)?" · "+str(p.sourceRef):""}</option>)}</select></Field>}
    <Field lang={lang} label={t.categoryName} optional error={err("categoryDisplay")}><input id="ta-name" value={f.categoryDisplay} maxLength={200} onChange={e=>set("categoryDisplay")(e.target.value)}/></Field>
    <Field lang={lang} label={t.description} required error={err("description")}><textarea id="ta-desc" rows={2} maxLength={500} value={f.description} required onChange={e=>set("description")(e.target.value)}/></Field>
    <Field lang={lang} label={t.instructions} optional error={err("instructions")}><textarea id="ta-instr" rows={4} maxLength={2000} value={f.instructions} onChange={e=>set("instructions")(e.target.value)}/></Field>
    <Field lang={lang} label={t.priority} required error={err("priority")}><select id="ta-priority" value={f.priority} required onChange={e=>set("priority")(e.target.value)}><option value="">{t.select}</option>{PRIORITIES.map(p=><option key={p.code} value={p.code}>{p[lang]}</option>)}</select></Field>
    <FacilityDateTimeInput id="ta-due" label={t.dueAt} value={f.dueLocal} onChange={set("dueLocal")} required lang={lang}/>
    {err("dueAt")&&<p className={styles.alert}>{t.missing}</p>}
    <NursePicker id="ta-nurse" lang={lang} label={t.nurse} value={f.assignee} onChange={set("assignee")}/>
    {err("assignee")&&<p className={styles.alert}>{t.missing}</p>}
    {formError&&<p className={styles.alert} role="alert">{formError}</p>}
    <div className={styles.actions}><button type="submit" className={`${styles.button} ${styles.primary}`} disabled={busy} aria-busy={busy||undefined}><Send aria-hidden="true"/>{busy?t.saving:t.assign}</button></div>
   </form>
  </InFrontDialog>

  <InFrontDialog open={reassign!==null} onClose={()=>setReassign(null)} title={t.reassignTitle} icon={UserRoundCog} lang={lang} busy={reassign?.busy} size="simple">
   {reassign&&<form className={styles.form} noValidate onSubmit={e=>{e.preventDefault();void doReassign();}}>
    <p className={styles.meta}>{str(reassign.task.categoryDisplay)} — {str(reassign.task.description)}</p>
    <NursePicker id="ta-renurse" lang={lang} label={t.newNurse} value={reassign.to} exclude={str(reassign.task.assignedTo)} onChange={v=>setReassign(x=>x&&{...x,to:v,error:""})}/>
    {reassign.error&&<p className={styles.alert} role="alert">{reassign.error}</p>}
    <div className={styles.actions}><button type="submit" className={`${styles.button} ${styles.primary}`} disabled={reassign.busy||!canReassign(reassign.task,reassign.to)} aria-busy={reassign.busy||undefined}><UserRoundCog aria-hidden="true"/>{reassign.busy?t.saving:t.reassign}</button></div>
   </form>}
  </InFrontDialog>
 </section>;
}
export default TaskAssignment;
