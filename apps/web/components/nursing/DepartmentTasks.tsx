"use client";
/**
 * Tasks of a hospital department (V1209), the sibling of TaskAssignment for work that names no patient and no ward. With a departmentId it is the
 * list of the head or the assistant: add a task, give it to a colleague, withdraw it, stop it repeating, see what is late. Without one it is the
 * signed-in person's own list: start and finish. The server decides (HR says who leads); a refusal is shown in plain words.
 * "Saved" appears only after the server confirms, and one command id is kept per intent, so a retry after a lost answer adds nothing.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {CalendarClock,Check,ChevronDown,CircleCheck,ClipboardPlus,Play,RefreshCw,Repeat,Send,TriangleAlert,UserRound,UserRoundCog,X} from "lucide-react";
import {Field,FacilityDateTimeInput,FormError,InFrontDialog,StateMessage,facilityInputToIso} from "../dashboards/kit";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {serverMessage,refusedWith} from "../../lib/clinical/server-message";
import {call} from "../../lib/hr/client";
import {nursingCall} from "../../lib/nursing/client";
import {reasonLabel} from "../../lib/nursing/reason-codes";
import {PRIORITIES,commandIds,fill,priorityLabel} from "../../lib/nursing/task-direction";
import {CANCEL_REASONS,EMPTY_FORM,WORDS,actionsOf,assignable,createBody,stepOf,taskRefusal,type Colleague,type DepartmentTask,type Step,type TaskForm} from "../../lib/nursing/department-tasks";
import {uuidV4} from "../../lib/uuid";
import styles from "./task-direction.module.css";

const TONE:Record<Step,"success"|"warning"|undefined>={unassigned:"warning",todo:"warning",started:undefined,done:"success",cancelled:undefined};
/** Rows read at a time; "Show more" reads the next ones. */
const PAGE=50;
type Counts={open:number;overdue:number;unassigned:number};
type Asking={kind:"assign"|"complete"|"cancel";task:DepartmentTask;value:string};

/**
 * Tasks of a department (for its head) or of the signed-in person. Each step carries the task's version and a command id that is kept until the
 * service confirms.
 */
export function DepartmentTasks({departmentId,heading=true,onChanged}:{
 /** The department the signed-in person heads or assists. Leave it out for their own tasks. */
 departmentId?:string;
 /** False when the page already shows a heading for this part. */
 heading?:boolean;
 /** Called after every confirmed save, so the page can refresh its counts. */
 onChanged?:()=>void;
}){
 const [lang]=useShellLanguage();const t=WORDS[lang];const profile=useFacilityProfile();
 const leads=!!departmentId;
 const ids=useRef(commandIds(uuidV4)).current;
 const [scope,setScope]=useState<"open"|"finished">("open");
 const [tick,setTick]=useState(0);
 const [list,setList]=useState<{rows:DepartmentTask[]|null;next:string|null;counts:Counts|null;error:string}>({rows:null,next:null,counts:null,error:""});
 const [staff,setStaff]=useState<{people:Colleague[]|null;failed:boolean}>({people:null,failed:false});
 const [busy,setBusy]=useState("");const [notice,setNotice]=useState("");const [error,setError]=useState("");
 const [adding,setAdding]=useState(false);const [form,setForm]=useState<TaskForm>(EMPTY_FORM);const [missing,setMissing]=useState<(keyof TaskForm)[]>([]);
 const [asking,setAsking]=useState<Asking|null>(null);
 const say=(code:string)=>taskRefusal(code,lang,serverMessage);
 const route=leads?`departments/${departmentId.toLowerCase()}/tasks`:"my-department-tasks";

 const read=useCallback(async(after:string|null)=>{
  const r=await nursingCall("GET",route,undefined,`scope=${scope}&limit=${PAGE}${after?"&after="+after:""}`);
  return r.ok&&Array.isArray(r.data.tasks)
   ?{rows:r.data.tasks as DepartmentTask[],next:(r.data.nextAfter as string|null)??null,counts:(r.data.counts as Counts|undefined)??null,error:""}
   :{rows:null,next:null,counts:null,error:r.ok?"invalid_response":r.error};
 },[route,scope]);
 useEffect(()=>{let live=true;void read(null).then(x=>{if(live)setList(x);});return()=>{live=false;};},[read,tick]);
 // the names and the choice of a colleague come from the HR list of this department, which only its head and assistant can read
 useEffect(()=>{
  if(!departmentId)return;
  const stop=new AbortController();
  void call<{items?:unknown}>("GET",`departments/${departmentId.toLowerCase()}/staff`,{signal:stop.signal}).then(r=>{if(!stop.signal.aborted)setStaff(r.ok&&Array.isArray(r.data.items)?{people:assignable(r.data.items),failed:false}:{people:null,failed:true});});
  return()=>stop.abort();
 },[departmentId,tick]);
 const more=async()=>{
  if(!list.next)return;
  setBusy("more");const x=await read(list.next);setBusy("");
  if(!x.rows){setError(refusedWith(t.failed,x.error,say(x.error)));return;}
  setList(o=>({...o,rows:[...(o.rows??[]),...x.rows!],next:x.next}));
 };

 /** One command: the same inputs keep their id until the server confirms. */
 const send=async(kind:string,path:string,body:Record<string,unknown>,done:string)=>{
  const intent={path,body};setBusy(kind);setError("");setNotice("");
  const r=await nursingCall("POST",path,{commandId:ids.id(kind,intent),...body});
  setBusy("");
  if(!r.ok){setError(refusedWith(t.refused,r.error,say(r.error)));if(r.error==="version_conflict"||r.error==="task_state")setTick(n=>n+1);return false;}
  ids.done(kind,intent);setNotice(done);setTick(n=>n+1);onChanged?.();
  return true;
 };
 const step=(task:DepartmentTask,verb:string,done:string,extra:Record<string,unknown>={})=>send(verb+task.taskId,`department-tasks/${task.taskId}/${verb}`,{expectedVersion:task.version,...extra},done);
 const add=async()=>{
  const req=createBody({...form,dueAt:form.dueAt?facilityInputToIso(form.dueAt,profile.timeZone||undefined):""});
  if(!req.ok){setMissing(req.missing);return;}
  setMissing([]);
  if(await send("add",route,req.body,t.savedAdd)){setAdding(false);setForm(EMPTY_FORM);setScope("open");}
 };
 const answer=async()=>{
  if(!asking)return;
  const {kind,task,value}=asking;
  const saved=kind==="assign"?!!value&&await step(task,"assign",fill(t.savedAssign,{name:nameOf(value)}),{assigneeStaffId:value})
   :kind==="cancel"?!!value&&await step(task,"cancel",t.savedWithdraw,{reasonCode:value})
   :await step(task,"complete",t.savedComplete,value.trim()?{note:value.trim()}:{});
  if(saved)setAsking(null);
 };
 const nameOf=(id:string)=>staff.people?.find(p=>p.id===id)?.name??(staff.people?t.former:"…");
 const ask=(kind:Asking["kind"],task:DepartmentTask)=>{setError("");setNotice("");setAsking({kind,task,value:""});};
 const set=<K extends keyof TaskForm>(k:K,v:TaskForm[K])=>{setError("");setMissing(m=>m.filter(x=>x!==k));setForm(f=>({...f,[k]:v}));};
 const bad=(k:keyof TaskForm)=>missing.includes(k)?t.missing:null;
 const picker=(id:string,value:string,onChange:(v:string)=>void,label:string,empty:string,required:boolean,exclude?:string|null)=>staff.failed
  ?<StateMessage kind="unavailable" message={t.staffFailed} onRetry={()=>setTick(n=>n+1)} retryLabel={t.retry} lang={lang}/>
  :!staff.people?<StateMessage kind="loading" message={t.loading}/>
  :<Field lang={lang} label={label} required={required} optional={!required} hint={staff.people.length?undefined:t.noStaff}><select id={id} value={value} onChange={e=>onChange(e.target.value)}><option value="">{empty}</option>{staff.people.filter(p=>p.id!==exclude).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>;
 const title=leads?t.titleDept:t.titleMine;

 return <section className={styles.section} aria-label={title}>
  <div className={styles.head}>
   {heading?<h2>{title}</h2>:<span/>}
   <div className={styles.actions}>
    <button type="button" className={styles.button} onClick={()=>setTick(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.refresh}</button>
    {leads&&<button type="button" className={`${styles.button} ${styles.primary}`} onClick={()=>{setError("");setNotice("");setAdding(true);}}><ClipboardPlus aria-hidden="true"/>{t.add}</button>}
   </div>
  </div>
  <fieldset className={styles.scope}><legend>{t.show}</legend>
   {(["open","finished"] as const).map(k=><label key={k} className={styles.check}><input type="radio" name={"dt-scope-"+(departmentId??"mine")} checked={scope===k} onChange={()=>{setList({rows:null,next:null,counts:null,error:""});setScope(k);}}/>{t[k]}</label>)}
  </fieldset>
  {list.counts&&<p className={styles.meta}>{fill(t.counts,{...list.counts})}</p>}
  <p className={styles.notice} role="status" aria-live="polite">{notice}</p>
  {error&&!adding&&!asking&&<p className={styles.alert} role="alert">{error}</p>}
  {!list.rows&&!list.error&&<StateMessage kind="loading" message={t.loading}/>}
  {list.error&&<StateMessage kind={list.error==="not_department_lead"?"denied":"unavailable"} message={refusedWith(t.failed,list.error,say(list.error))} onRetry={()=>setTick(n=>n+1)} retryLabel={t.retry} lang={lang}/>}
  {list.rows&&!list.rows.length&&<StateMessage kind="empty" message={scope==="open"?t.none:t.noneFinished}/>}
  {!!list.rows?.length&&<ul className={styles.list}>{list.rows.map(task=>{
   const s=stepOf(task),can=actionsOf(task,leads),late=task.overdue;
   return <li key={task.taskId} className={styles.card} data-overdue={late||undefined}>
    <div className={styles.title}>{task.description}
     <span className={styles.badge} data-tone={TONE[s]}>{t.steps[s]}</span>
     {late&&<span className={styles.badge} data-tone="danger"><TriangleAlert aria-hidden="true"/>{t.overdue}</span>}</div>
    <p className={styles.meta}>
     {leads&&task.assignedStaffId&&<span><UserRound aria-hidden="true"/>{t.heldBy}: {nameOf(task.assignedStaffId)}</span>}
     <span><CalendarClock aria-hidden="true"/>{t.due}: {showTime(task.dueAt)}</span>
     <span>{t.priority}: {priorityLabel(task.priority,lang)}</span>
     {task.repeatInterval&&<span><Repeat aria-hidden="true"/>{fill(t.round,{n:task.repeatIndex,total:task.repeatTotal??"",every:task.repeatStopped?t.stopped:task.repeatInterval==="DAILY"?t.daily.toLowerCase():t.weekly.toLowerCase()})}</span>}
     {task.doneAt?<span><CircleCheck aria-hidden="true"/>{t.doneAt}: {showTime(task.doneAt)}</span>:task.startedAt?<span><Play aria-hidden="true"/>{t.startedAt}: {showTime(task.startedAt)}</span>:null}
    </p>
    {task.instructions&&<p className={styles.instructions}><strong>{t.instructions}: </strong>{task.instructions}</p>}
    {task.doneNote&&<p className={styles.instructions}><strong>{t.note}: </strong>{task.doneNote}</p>}
    {(can.complete||can.assign)&&<div className={styles.actions}>
     {can.start&&<button type="button" className={`${styles.button} ${styles.primary}`} disabled={!!busy} aria-busy={busy==="start"+task.taskId||undefined} onClick={()=>void step(task,"start",t.savedStart)}><Play aria-hidden="true"/>{t.start}</button>}
     {can.complete&&<button type="button" className={`${styles.button}${can.start?"":" "+styles.primary}`} disabled={!!busy} onClick={()=>ask("complete",task)}><Check aria-hidden="true"/>{t.complete}</button>}
     {can.assign&&<button type="button" className={styles.button} disabled={!!busy} onClick={()=>ask("assign",task)}><UserRoundCog aria-hidden="true"/>{task.assignedStaffId?t.reassign:t.assign}</button>}
     {can.stopRepeating&&<button type="button" className={styles.button} disabled={!!busy} aria-busy={busy==="stop-repeating"+task.taskId||undefined} onClick={()=>void step(task,"stop-repeating",t.savedStop)}><Repeat aria-hidden="true"/>{t.stop}</button>}
     {can.cancel&&<button type="button" className={styles.button} disabled={!!busy} onClick={()=>ask("cancel",task)}><X aria-hidden="true"/>{t.withdraw}</button>}
    </div>}
   </li>;})}</ul>}
  {list.next&&<div className={styles.actions}><button type="button" className={styles.button} disabled={busy==="more"} aria-busy={busy==="more"||undefined} onClick={()=>void more()}><ChevronDown aria-hidden="true"/>{t.more}</button></div>}

  {leads&&<InFrontDialog open={adding} onClose={()=>setAdding(false)} title={t.addTitle} description={t.addHint} icon={ClipboardPlus} lang={lang} busy={busy==="add"} size="form">
   <form className={styles.form} noValidate onSubmit={e=>{e.preventDefault();if(!busy)void add();}}>
    <Field lang={lang} label={t.task} required error={bad("description")}><input id="dt-what" maxLength={500} value={form.description} onChange={e=>set("description",e.target.value)}/></Field>
    <Field lang={lang} label={t.instructions} optional error={bad("instructions")}><textarea id="dt-how" rows={3} maxLength={2000} value={form.instructions} onChange={e=>set("instructions",e.target.value)}/></Field>
    <Field lang={lang} label={t.priority} required error={bad("priority")}><select id="dt-priority" value={form.priority} onChange={e=>set("priority",e.target.value)}>{PRIORITIES.map(p=><option key={p.code} value={p.code}>{p[lang]}</option>)}</select></Field>
    <FacilityDateTimeInput id="dt-due" label={t.due} value={form.dueAt} onChange={v=>set("dueAt",v)} required lang={lang}/>
    {bad("dueAt")&&<p className={styles.alert} role="alert">{t.missing}</p>}
    {picker("dt-who",form.assignee,v=>set("assignee",v),t.assignee,t.nobody,false)}
    <Field lang={lang} label={t.repeat}><select id="dt-repeat" value={form.repeat} onChange={e=>set("repeat",e.target.value as TaskForm["repeat"])}><option value="">{t.once}</option><option value="DAILY">{t.daily}</option><option value="WEEKLY">{t.weekly}</option></select></Field>
    {form.repeat&&<Field lang={lang} label={t.times} required hint={t.timesHint} error={bad("times")}><input id="dt-times" type="number" inputMode="numeric" min={2} max={366} value={form.times} onChange={e=>set("times",e.target.value)}/></Field>}
    <FormError message={error}/>
    <div className={styles.actions}><button type="submit" className={`${styles.button} ${styles.primary}`} disabled={!!busy} aria-busy={busy==="add"||undefined}><Send aria-hidden="true"/>{busy==="add"?t.saving:t.save}</button></div>
   </form>
  </InFrontDialog>}

  <InFrontDialog open={asking!==null} onClose={()=>setAsking(null)} title={asking?.kind==="assign"?t.assignTitle:asking?.kind==="cancel"?t.withdrawTitle:t.completeTitle} icon={asking?.kind==="assign"?UserRoundCog:asking?.kind==="cancel"?X:Check} lang={lang} busy={!!busy} size="simple">
   {asking&&<form className={styles.form} noValidate onSubmit={e=>{e.preventDefault();if(!busy)void answer();}}>
    <p className={styles.meta}>{asking.task.description}</p>
    {asking.kind==="assign"&&picker("dt-new",asking.value,v=>setAsking({...asking,value:v}),t.assignee,t.choose,true,asking.task.assignedStaffId)}
    {asking.kind==="cancel"&&<Field lang={lang} label={t.reason} required><select id="dt-reason" value={asking.value} onChange={e=>setAsking({...asking,value:e.target.value})}><option value="">{t.choose}</option>{CANCEL_REASONS.map(c=><option key={c} value={c}>{reasonLabel(c,lang)}</option>)}</select></Field>}
    {asking.kind==="complete"&&<Field lang={lang} label={t.note} optional><textarea id="dt-note" rows={2} maxLength={500} value={asking.value} onChange={e=>setAsking({...asking,value:e.target.value})}/></Field>}
    <FormError message={error}/>
    <div className={styles.actions}><button type="submit" className={`${styles.button} ${styles.primary}`} disabled={!!busy||(asking.kind!=="complete"&&!asking.value)} aria-busy={!!busy||undefined}><Check aria-hidden="true"/>{busy?t.saving:asking.kind==="assign"?t.assign:asking.kind==="cancel"?t.withdraw:t.complete}</button></div>
   </form>}
  </InFrontDialog>
 </section>;
}
export default DepartmentTasks;
