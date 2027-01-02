"use client";
/**
 * The drawn Team & Tasks, Laboratory settings and Stock requests pages (6-laboratory.html).
 * Team: the signed-in person's own nursing tasks, the tasks they gave to others with who has each and its state, and a ward-task assignment form through the nursing proxy the
 * nurse screens use; the timetable is the published M24 roster of the laboratory department read through the
 * HR proxy, a shift is set on the week's draft roster there and the draft is sent for approval (submit) there.
 * Settings: the hospital choices the laboratory service enforces (STAT target and stop-on-failed-control,
 * lab-settings with its optimistic version), the critical escalation timer as a config proposal, the header
 * from the facility profile, and the second-person safety rules shown always on, never as a switch.
 * Stock requests: the laboratory's own requests in the real M22 stock-request system, linked and listed.
 */
import ruleNames from "../../../lib/facility-configuration/rule-names.json";
import {serviceWords} from "../../../lib/service-words";
import {DateInput} from "../../ui/DateInput";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {CalendarPlus,Check,ClipboardList,Plus,Send} from "lucide-react";
import {SidePanel} from "./SidePanel";
import {useLab,rows,s,when,whenDay,type Row} from "../lab-kit";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {plainCode,asCode} from "../lab-text";
import {refusedMessage} from "../../../lib/clinical/server-message";
import {useFacilityProfile,facilityToday} from "../../../lib/facility-profile";
import {escalationWords} from "../../../lib/lab/row-words";
import {nursingCall} from "../../../lib/nursing/client";
import {canReassign,commandIds,directedTaskRequest,isId} from "../../../lib/nursing/task-direction";
import {call as hrCall} from "../../../lib/hr/client";
import {mayRead,useMayRead,useModuleOn} from "../../../lib/app-shell/viewer-access";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {WardPicker} from "../../shared-pickers/pickers";
import {getRequestUnits,listRequests,type StockRequestSummary} from "../../../lib/stock-requests/api";
import {refusalText} from "../../../lib/stock-requests/labels";
import type {LabPageText} from "../lab-pages-text";
import {DrawnRow,EmptyLine,ReadLine,StaleLine,fromLocal} from "../lab-drawn-bits";
import {readJobs,type StaffJob} from "../../../lib/identity-and-access/staff-accounts";
import {LabHeadMore} from "./LabMore";
import {LabPrintTable} from "../LabPrintTable";
import {pages as css,f} from "../lab-classes";

const weekMonday=(iso:string):string=>{
 const d=new Date(iso+"T12:00:00Z");if(Number.isNaN(d.getTime()))return iso;
 d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));
 return d.toISOString().slice(0,10);
};
const addDays=(iso:string,n:number):string=>{
 const d=new Date(iso+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);
};
const dayOf=(iso:string)=>s(iso).slice(0,10);
/** Timetable marker for a day of approved HR leave (drawn cell "Leave"). */
const LEAVE="#LEAVE";
/** Task states still waiting for their outcome (nursing task service). */
const OPEN_TASK=new Set(["PLANNED","ASSIGNED"]);

/** The laboratory's own tasks (GET/POST tasks, V1178): the whole department for the laboratory view, otherwise the reader's own. */
const TASK_KINDS:[string,string,string][]=[["BENCH","Bench work","Travail de paillasse"],["SAMPLES","Samples and tests","Échantillons et analyses"],["QUALITY_CONTROL","Quality control","Contrôle qualité"],["EQUIPMENT","Equipment","Équipement"],["STOCK","Stock","Stock"],["OTHER","Other","Autre"]];
const TASK_STATE:Record<string,[string,string]>={NOT_ASSIGNED:["Not assigned","Non attribuée"],ASSIGNED:["Assigned","Attribuée"],IN_PROGRESS:["In progress","En cours"],DONE:["Done","Terminée"],CANCELLED:["Cancelled","Annulée"]};
/** The columns of a printed task list: task, priority, person, until when, state. */
const taskHead=(t:LabPageText,priority:string,fr:boolean)=>[fr?"Tâche":"Task",priority,fr?"Attribuée à":"Assigned to",t.teamTaskDue,fr?"État":"State"];
/** Drawn: one list under the tabs, "Assign a task" above it at the right. onTasks gives the rows to the page, for the count on its tab. */
function LabTasks({t,onTasks}:{t:LabPageText;onTasks:(tasks:Row[])=>void}){
 const {lang,get,post,busy,t:lt,notSavedText}=useLab();const fr=lang==="fr",i=fr?1:0;
 const directory=useStaffDirectory();
 const [data,setData]=useState<Row|null>(null),[failed,setFailed]=useState(false),[form,setForm]=useState<{task:Row|null}|null>(null),[err,setErr]=useState("");
 const blank={what:"",kind:"BENCH",prio:"ROUTINE",due:"",who:"",note:""};
 const [v,setV]=useState(blank);
 const load=useCallback(async()=>{const r=await get<Row>("tasks",true);if(r){setData(r);setFailed(false);onTasks(rows(r.tasks));}else setFailed(true);},[get,onTasks]);
 useEffect(()=>{void load();},[load]);
 const list=rows(data?.tasks),task=form?.task??null;
 const nameOf=(r:Row)=>directory.find(s(r.assigneeId))?.displayName||s(r.assigneeName)||"—";
 /** Creates a laboratory task, or gives an existing one to somebody else at the version read. */
 const save=async()=>{
  const due=v.due?fromLocal(v.due):"";
  if(!task&&!v.what.trim()){setErr(lt.checkFields);return;}
  const who=v.who?{assigneeId:v.who.toLowerCase()}:{},at=due?{dueAt:due}:{};
  const ok=task?await post("tasks/"+s(task.taskId)+"/assign",{expectedVersion:Number(task.version),...who,...at})
   :await post("tasks",{what:v.what.trim(),taskKind:v.kind,priority:v.prio,...who,...at,...(v.note.trim()?{note:v.note.trim()}:{})});
  if(ok){setForm(null);void load();}else setErr(notSavedText());
 };
 const step=async(r:Row,progress:string)=>{if(await post("tasks/"+s(r.taskId)+"/progress",{progress,expectedVersion:Number(r.version)}))void load();};
 const open=(r:Row|null)=>{setV({...blank,who:s(r?.assigneeId)});setErr("");setForm({task:r});};
 return <section aria-label={fr?"Tâches du laboratoire":"Laboratory tasks"}>
  <div className={css.bar}><span className={css.spacer}/>
   <LabPrintTable title={fr?"Tâches du laboratoire":"Laboratory tasks"} head={taskHead(t,lt.priority,fr)} rows={list.map(r=>[
    {text:s(r.what),note:[TASK_KINDS.find(x=>x[0]===r.taskKind)?.[i+1],s(r.note)].filter(Boolean).join(" · ")||undefined,strong:true},plainCode(s(r.priority),lang),
    s(r.assigneeId)?nameOf(r):{text:t.teamNobody,alert:true},r.dueAt?when(r.dueAt):"—",
    {text:(TASK_STATE[s(r.status)]?.[i]??plainCode(s(r.status),lang))+(r.overdue===true?" · "+lt.overdue:""),alert:r.overdue===true}])}/>
   {data?.canAssign===true&&<button type="button" className={css.chip+" "+css.chipPrimary} aria-haspopup="dialog" onClick={()=>open(null)}><Plus aria-hidden="true"/>{t.assignTask}</button>}</div>
  {failed&&data&&<StaleLine reload={()=>void load()}/>}
  {!data?<ReadLine failed={failed} reload={()=>void load()}/>:!list.length?<EmptyLine>{fr?"Aucune tâche du laboratoire.":"No laboratory task."}</EmptyLine>
   :list.map(r=>{const closed=r.status==="DONE"||r.status==="CANCELLED";return <DrawnRow key={s(r.taskId)} c="1fr 220px 150px 140px 200px" children={[
    <b key="n">{s(r.what)}<small>{[TASK_KINDS.find(x=>x[0]===r.taskKind)?.[i+1],plainCode(s(r.priority),lang),s(r.note)].filter(Boolean).join(" · ")}</small></b>,
    s(r.assigneeId)?<span key="w">{nameOf(r)}</span>:<span key="w" className={css.red}>{t.teamNobody}</span>,
    <span key="d">{r.dueAt?t.teamTaskDue+" "+when(r.dueAt):"—"}</span>,
    <span key="s" className={css.pill+" "+(r.overdue===true||r.status==="NOT_ASSIGNED"?css.bad:r.status==="DONE"?css.ok:css.info)}>{TASK_STATE[s(r.status)]?.[i]??plainCode(s(r.status),lang)}{r.overdue===true?" · "+lt.overdue:""}</span>,
    <span key="a" className={css.bar} style={{margin:0}}>{!closed&&r.mine===true&&(r.status==="ASSIGNED"?<button type="button" className={css.chip} disabled={busy} onClick={()=>void step(r,"STARTED")}>{fr?"Commencer":"Start"}</button>:<button type="button" className={css.chip} disabled={busy} onClick={()=>void step(r,"DONE")}><Check aria-hidden="true"/>{TASK_STATE.DONE![i]}</button>)}
     {!closed&&data.canAssign===true&&<button type="button" className={css.chip} aria-haspopup="dialog" onClick={()=>open(r)}>{s(r.assigneeId)?t.teamChange:t.teamAssign}</button>}</span>]}/>;})}
  <SidePanel open={!!form} onClose={()=>setForm(null)} title={task?s(task.assigneeId)?t.teamChange:t.teamAssign:t.assignTask} closeLabel={t.close}>{form&&<>
   {task?<div className={css.m}><b>{s(task.what)}</b></div>:<>
    <label htmlFor="lt-what">{t.teamWhat}</label><input id="lt-what" className={css.input} maxLength={200} value={v.what} onChange={e=>setV({...v,what:e.target.value})}/>
    <label htmlFor="lt-kind">{t.teamCategory}</label><select id="lt-kind" className={css.input} value={v.kind} onChange={e=>setV({...v,kind:e.target.value})}>{TASK_KINDS.map(x=><option key={x[0]} value={x[0]}>{x[i+1]}</option>)}</select>
    <label htmlFor="lt-prio">{lt.priority}</label><select id="lt-prio" className={css.input} value={v.prio} onChange={e=>setV({...v,prio:e.target.value})}>{["ROUTINE","URGENT","STAT"].map(p=><option key={p} value={p}>{p==="STAT"?p:plainCode(p,lang)}</option>)}</select></>}
   <label htmlFor="lt-who">{t.teamTechnician}</label><select id="lt-who" className={css.input} value={v.who} onChange={e=>setV({...v,who:e.target.value})}><option value="">{t.teamNobody}</option>{directory.entries.filter(e=>e.userRef).map(e=><option key={e.id} value={e.userRef!}>{e.displayName}{e.role?" - "+e.role:""}</option>)}</select>
   <label htmlFor="lt-due">{t.teamTaskDue}</label><DateInput id="lt-due" type="datetime-local" className={css.input} value={v.due} onChange={e=>setV({...v,due:e.target.value})}/>
   {!task&&<><label htmlFor="lt-note">{t.teamNote}</label><input id="lt-note" className={css.input} maxLength={300} value={v.note} onChange={e=>setV({...v,note:e.target.value})}/></>}
   {err&&<p className={css.err} role="alert">{err}</p>}
   <div className={f.acts}><button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>void save()}><Check aria-hidden="true"/>{t.teamAssignSave}</button><button type="button" className={css.chip} onClick={()=>setForm(null)}>{t.cancel}</button></div></>}
  </SidePanel>
 </section>;
}

// ---------------- Team and tasks ----------------
export function Team({t}:{t:LabPageText}){
 const {lang,t:lt,confirm}=useLab();
 // The staff roster page opens only for a job that may read rosters; without it the way there would end on a refusal.
 const mayRoster=useMayRead("hrRosters");
 const [tab,setTab]=useState<"tasks"|"timetable"|"technicians">("tasks");
 const [tasks,setTasks]=useState<Row[]|null>(null),[tasksFailed,setTasksFailed]=useState<"denied"|"failed"|null>(null);
 // The laboratory's own rows, kept while another tab is open; null until they were read.
 const [labTasks,setLabTasks]=useState<Row[]|null>(null),[wardOpen,setWardOpen]=useState(false);
 // What this person gave to others. A person who may not assign is refused this read (403) and sees no such list; any other failure is said.
 const [given,setGiven]=useState<Row[]|null>(null),[givenState,setGivenState]=useState<"loading"|"ready"|"denied"|"failed">("loading");
 const [assigning,setAssigning]=useState(false);
 const cmds=useRef(commandIds(()=>crypto.randomUUID())).current;
 const directory=useStaffDirectory();
 const [ward,setWard]=useState(""),[policyId,setPolicyId]=useState(""),[policies,setPolicies]=useState<Row[]|null>(null);
 const [what,setWhat]=useState(""),[taskName,setTaskName]=useState(""),[note,setNote]=useState(""),[priority,setPriority]=useState("ROUTINE"),[due,setDue]=useState(""),[assignee,setAssignee]=useState("");
 const [assignErr,setAssignErr]=useState(""),[saved,setSaved]=useState(false);
 const loadTasks=useCallback(async()=>{
  const [r,g]=await Promise.all([nursingCall("GET","my-tasks",undefined,"limit=100"),nursingCall("GET","tasks-assigned-by-me",undefined,"limit=100")]);
  if(g.ok&&Array.isArray(g.data.tasks)){setGiven(g.data.tasks as Row[]);setGivenState("ready");}
  else{setGiven(null);setGivenState(!g.ok&&g.status===403?"denied":"failed");}
  if(r.ok&&Array.isArray(r.data.tasks)){setTasks(r.data.tasks as Row[]);setTasksFailed(null);}
  else{setTasks(null);setTasksFailed(!r.ok&&r.status===403?"denied":"failed");}
 },[]);
 useEffect(()=>{void loadTasks();},[loadTasks]);
 const patientName=usePatientNames([...(tasks??[]),...(given??[])].map(r=>s(r.patientId)));
 useEffect(()=>{if(!assigning)return;let live=true;
  void nursingCall("GET","policies").then(r=>{if(live)setPolicies(r.ok&&Array.isArray(r.data.policies)?(r.data.policies as Row[]).filter(p=>p.status==="ACTIVE"):[]);});
  return()=>{live=false;};},[assigning]);
 /** Gives a task to a member of staff through the nursing task service; needs an active task rule of the hospital. */
 const submitAssign=async()=>{
  const policy=(policies??[]).find(p=>s(p.policyId)===policyId);
  const req=directedTaskRequest({scope:"ward",ward,encounter:"",patient:"",
   policy:policy?{categorySystem:s(policy.categorySystem),categoryCode:s(policy.categoryCode)}:null,
   categoryDisplay:taskName,instructions:note,description:what,priority,dueAt:fromLocal(due),assignee});
  if(!req.ok){setAssignErr(lt.checkFields);return;}
  setAssignErr("");setSaved(false);
  const r=await nursingCall("POST",req.route,{commandId:cmds.id("lab-create",req),...req.body});
  if(!r.ok){setAssignErr(refusedMessage(lt.notSaved+" ",r.error,lang));return;}
  cmds.done("lab-create",req);setSaved(true);setAssigning(false);void loadTasks();
 };
 const input=(id:string,label:string,value:string,onChange:(e:{target:{value:string}})=>void,extra:Record<string,unknown>={})=>
  <div key={id}><label htmlFor={id}>{label}</label><DateInput id={id} className={css.input} value={value} autoComplete="off" spellCheck={false} onChange={onChange} {...extra}/></div>;

 // --- timetable (M24 roster read) ---
 const today=facilityToday();
 const [deptId,setDeptId]=useState<string|null>(null),[deptFailed,setDeptFailed]=useState(false),[rosterLoaded,setRosterLoaded]=useState(false);
 const [published,setPublished]=useState<Row|null>(null),[draft,setDraft]=useState<Row|null>(null);
 const [templates,setTemplates]=useState<Row[]>([]),[leave,setLeave]=useState<Row[]>([]);
 const [settingShift,setSettingShift]=useState(false),[shiftStaff,setShiftStaff]=useState(""),[shiftTemplate,setShiftTemplate]=useState(""),[shiftDate,setShiftDate]=useState(today);
 const [shiftErr,setShiftErr]=useState(""),[shiftSaved,setShiftSaved]=useState(false);
 const loadRoster=useCallback(async()=>{
  // The whole organisation is for whoever may read staff files; anyone else is answered with their own departments only.
  const org=mayRead("hrStaff")?await hrCall<{departments:Row[]}>("GET","organisation"):await hrCall<{items:Row[]}>("GET","me/departments");
  const isLab=(code:unknown,name:unknown)=>/LAB/i.test(s(code)+" "+s(name));
  const readsAll=mayRead("hrRosters");
  let named=org.ok?(("departments" in org.data?org.data.departments:org.data.items)??[]).find(d=>isLab(d.code,d.name)):undefined,listFailed=false;
  if(!named&&readsAll){
   // Whoever may read every timetable of the hospital sees the laboratory's, also when their own staff file names no department.
   const all=await hrCall<{items:Row[]}>("GET","rosters",{query:{status:"PUBLISHED",page:0,size:100}});
   listFailed=!all.ok;
   const found=all.ok?(all.data.items??[]).find(x=>isLab(x.departmentCode,x.departmentName)):undefined;
   if(found)named={id:found.departmentId,code:found.departmentCode,name:found.departmentName};
  }
  if(!named){setDeptId(null);setPublished(null);setDraft(null);setDeptFailed(readsAll?listFailed:!org.ok);setRosterLoaded(true);return;}
  const dept:Row=named;
  setDeptId(s(dept.id));setDeptFailed(false);
  const listFor=async(status:string)=>{
   const r=await hrCall<{items:Row[]}>("GET","rosters",{query:{departmentId:s(dept.id),status,page:0,size:25}});
   return r.ok?(r.data.items??[]).find(x=>s(x.periodStart)<=today&&today<=s(x.periodEnd))??null:null;
  };
  // A member of the laboratory without the right to read timetables may still read who is on shift in their own department, one day at a time.
  if(!readsAll&&s(dept.role)==="MEMBER"){
   const monday=weekMonday(today),answers=await Promise.all([0,1,2,3,4,5,6].map(i=>hrCall<{items:Row[]}>("GET","rosters/shifts",{query:{date:addDays(monday,i)}})));
   if(answers.some(x=>!x.ok)){setDeptFailed(true);setRosterLoaded(true);return;}
   const seen=new Map(answers.flatMap(x=>x.ok?x.data.items??[]:[]).map(x=>[s(x.shiftId),{...x,familyName:x.displayName,templateCode:x.shiftCode}]));
   setLeave([]);setDraft(null);setPublished(seen.size?{periodStart:monday,shifts:[...seen.values()]}:null);setRosterLoaded(true);
   return;
  }
  const [pub,dft]=await Promise.all([listFor("PUBLISHED"),listFor("DRAFT")]);
  const detailFor=async(row:Row|null)=>{
   if(!row)return null;
   const r=await hrCall<Row>("GET","rosters/"+s(row.id));
   return r.ok?r.data:row;
  };
  // Approved leave of the team (HR GET leave-requests, m24:leave_read): shown as "Leave" in the drawn timetable; refused or failed reads show nothing extra.
  const [pubFull,dftFull,tpls,lv]=await Promise.all([detailFor(pub),detailFor(dft),hrCall<Row[]>("GET","shift-templates"),hrCall<{items:Row[]}>("GET","leave-requests",{query:{status:"APPROVED",page:0,size:200}})]);
  setLeave(lv.ok?rows(lv.data.items):[]);
  setPublished(pubFull);setDraft(dftFull);setRosterLoaded(true);
  if(tpls.ok)setTemplates((tpls.data??[]).filter(x=>x.retired!==true));
 },[today]);
 useEffect(()=>{void loadRoster();},[loadRoster]);
 const grid=useMemo(()=>{
  if(!published)return null;
  const monday=weekMonday(s(published.periodStart));
  const days=[0,1,2,3,4,5,6].map(i=>addDays(monday,i));
  const byStaff=new Map<string,{name:string;sub:string;days:Record<string,string[]>}>();
  for(const sh of rows(published.shifts)){
   const key=s(sh.staffId)||s(sh.staffNumber)||s(sh.familyName);if(!key)continue;
   const entry=byStaff.get(key)??{name:s(sh.familyName)||"—",sub:s(sh.staffNumber),days:{}};
   (entry.days[dayOf(s(sh.startsAt))]??=[]).push(s(sh.templateCode)||"—");
   byStaff.set(key,entry);
  }
  for(const lv of leave){
   const key=s(lv.staffId)||s(lv.staffNumber);const mine=byStaff.get(key);if(!mine)continue;// only people on this laboratory roster
   for(const d of days)if(s(lv.fromDate)<=d&&d<=s(lv.toDate)&&!(mine.days[d]??[]).includes(LEAVE))(mine.days[d]??=[]).push(LEAVE);
  }
  return {monday,days,people:[...byStaff.values()].sort((a,b)=>a.name.localeCompare(b.name))};
 },[published,leave]);
 /** Own tasks and tasks given to others, each once. */
 const known=[...new Map([...(tasks??[]),...(given??[])].map(x=>[s(x.taskId),x])).values()];
 const openLab=(labTasks??[]).filter(x=>x.status!=="DONE"&&x.status!=="CANCELLED");
 /** A task names the account of the person; the timetable names their staff record. The staff directory holds both. */
 const openTasksFor=(staffId:string)=>{
  const account=s(directory.find(staffId)?.userRef).toLowerCase();
  return account?known.filter(x=>s(x.assignedTo).toLowerCase()===account&&OPEN_TASK.has(s(x.status))).length+openLab.filter(x=>s(x.assigneeId).toLowerCase()===account).length:0;
 };
 const personName=(ref:unknown)=>directory.find(s(ref))?.displayName||"—";
 // Drawn "Assign" / "Change" on a task: give it to another person. The nursing service checks the right to assign and the version last read.
 const [changing,setChanging]=useState<Row|null>(null),[newPerson,setNewPerson]=useState(""),[changeErr,setChangeErr]=useState(""),[changeBusy,setChangeBusy]=useState(false);
 /** Gives the task to another person. A task changed meanwhile is refused and read again. */
 const submitChange=async()=>{
  if(!changing||changeBusy)return;
  if(!canReassign(changing,newPerson)){setChangeErr(lt.checkFields);return;}
  const intent={task:s(changing.taskId),version:changing.version,to:newPerson};
  setChangeBusy(true);setChangeErr("");
  const r=await nursingCall("POST","tasks/"+s(changing.taskId).toLowerCase()+"/assign",{commandId:cmds.id("lab-reassign",intent),expectedVersion:Number(changing.version),assigneeId:newPerson.toLowerCase()});
  setChangeBusy(false);
  if(!r.ok){setChangeErr(refusedMessage(lt.notSaved+" ",r.error,lang));if(r.error==="version_conflict")void loadTasks();return;}
  cmds.done("lab-reassign",intent);setChanging(null);setSaved(true);void loadTasks();
 };
 /** One drawn task line: what, who (red while nobody has it), until when, state, and Assign or Change while the task is open. */
 const taskRow=(r:Row)=>{
  const open=OPEN_TASK.has(s(r.status)),who=s(r.assignedTo);
  return <DrawnRow key={s(r.taskId)} c="1fr 220px 150px 140px 110px" children={[
   <b key="n">{[s(r.categoryDisplay),s(r.description)].filter(Boolean).join(" — ")||"—"}<small>{[r.patientId?patientName(r.patientId):t.teamWard,plainCode(s(r.priority),lang)].filter(Boolean).join(" · ")}</small></b>,
   who?<span key="w">{personName(who)}</span>:<span key="w" className={css.red}>{t.teamNobody}</span>,
   <span key="d">{t.teamTaskDue} {when(r.dueAt)}</span>,
   <span key="s" className={css.pill+" "+(r.overdue===true||r.status==="NOT_DONE"||(open&&!who)?css.bad:open?css.info:css.ok)}>{plainCode(s(r.status),lang)}{r.overdue===true?" · "+lt.overdue:""}</span>,
   open&&givenState==="ready"?<button key="a" type="button" className={css.chip} aria-haspopup="dialog" onClick={()=>{setChanging(r);setNewPerson("");setChangeErr("");setSaved(false);}}>{who?t.teamChange:t.teamAssign}</button>:<span key="a"/>]}/>;
 };
 /** The same task lines on paper, for the two ward lists. */
 const taskPrint=(title:string,list:Row[])=><LabPrintTable title={title} warning={list.length>=100&&(lang==="fr"?"Seules les 100 premières tâches ont été lues : il peut y en avoir d’autres.":"Only the first 100 tasks were read: there may be more.")}
  head={taskHead(t,lt.priority,lang==="fr")} rows={list.map(r=>{const who=s(r.assignedTo),bad=r.overdue===true||r.status==="NOT_DONE";return [
   {text:[s(r.categoryDisplay),s(r.description)].filter(Boolean).join(" — ")||"—",note:r.patientId?patientName(r.patientId):t.teamWard,strong:true},plainCode(s(r.priority),lang),
   who?personName(who):{text:t.teamNobody,alert:true},when(r.dueAt),{text:plainCode(s(r.status),lang)+(r.overdue===true?" · "+lt.overdue:""),alert:bad}];})}/>;
 const shiftWords=(codes:string[]|undefined)=>codes?.length?codes.map(c=>c===LEAVE?(lang==="fr"?"Congé":"Leave"):c).join(", "):t.teamOff;
 const submitShift=async()=>{
  if(!draft){setShiftErr(t.teamNoDraft);return;}
  setShiftErr("");setShiftSaved(false);
  const r=await hrCall("POST","rosters/"+s(draft.id)+"/shifts",{body:{templateId:shiftTemplate,staffId:shiftStaff||null,date:shiftDate,overtime:false}});
  if(!r.ok){setShiftErr(refusedMessage(lt.notSaved+" ",r.code,lang));return;}
  setShiftSaved(true);setSettingShift(false);void loadRoster();
 };
 /** Sends the draft roster to the HR service for approval, after a confirmation. */
 const sendApproval=async()=>{
  if(!draft)return;
  if(!await confirm({title:t.sendApproval,message:`${t.title.team}: ${when(draft.periodStart)} – ${when(draft.periodEnd)}`,confirmLabel:t.sendApproval,tone:"primary"}))return;
  const r=await hrCall("POST","rosters/"+s(draft.id)+"/submit",{body:{expectedVersion:Number(draft.version)}});
  if(!r.ok){setShiftErr(refusedMessage(lt.notSaved+" ",r.code,lang));return;}
  setShiftSaved(true);void loadRoster();
 };
 const technicians=useMemo(()=>{
  if(!published)return [];
  const seen=new Map<string,{name:string;sub:string;today:string;id:string}>();
  for(const sh of rows(published.shifts)){
   const key=s(sh.staffId)||s(sh.staffNumber)||s(sh.familyName);if(!key)continue;
   const cur=seen.get(key)??{name:s(sh.familyName)||"—",sub:s(sh.staffNumber),today:"",id:s(sh.staffId)};
   if(dayOf(s(sh.startsAt))===today)cur.today=s(sh.templateCode);
   seen.set(key,cur);
  }
  return [...seen.values()];
 },[published,today]);
 /** Ward (nursing) tasks are not drawn: they show under the laboratory's list when there are some or their read failed, and from More otherwise. */
 const wardShown=wardOpen||known.length>0||tasksFailed==="failed"||givenState==="failed";
 /** Drawn counts: tasks still open, and the people on this week's roster. Nothing is shown while a list has not been read. */
 const tabCount={tasks:labTasks?` (${openLab.length+(wardShown?known.filter(x=>OPEN_TASK.has(s(x.status))).length:0)})`:"",timetable:"",technicians:published?` (${technicians.length})`:""};

 const wardWord=lang==="fr"?"Attribuer une tâche de service":"Assign a ward task",givenWord=lang==="fr"?"Tâches de service que vous avez attribuées":"Ward tasks you assigned";
 return <div className={css.page}>
  {tab==="tasks"&&<LabHeadMore items={[
   {key:"ward",icon:Plus,label:wardWord,onClick:()=>{setWardOpen(true);setAssigning(true);setAssignErr("");setSaved(false);}},
   ...(known.length?[]:[{key:"list",icon:ClipboardList,label:lang==="fr"?"Tâches de service":"Ward tasks",onClick:()=>setWardOpen(o=>!o)}])]}/>}
  <div className={css.bar} role="group" aria-label={t.title.team}>{(Object.keys(t.teamTabs) as (keyof typeof t.teamTabs)[]).map(k=>
   <button key={k} type="button" className={css.chip} aria-pressed={tab===k} onClick={()=>setTab(k)}>{t.teamTabs[k]}{tabCount[k]}</button>)}</div>
  <SidePanel open={!!changing} onClose={()=>setChanging(null)} title={changing&&s(changing.assignedTo)?t.teamChange:t.teamAssign} closeLabel={t.close}>{changing&&<>
   <div className={css.m}><b>{[s(changing.categoryDisplay),s(changing.description)].filter(Boolean).join(" — ")||"—"}</b><small>{t.teamTaskDue} {when(changing.dueAt)}{s(changing.assignedTo)?" · "+personName(changing.assignedTo):""}</small></div>
   <label htmlFor="tm-new">{t.teamTechnician}</label>
   <select id="tm-new" className={css.input} value={newPerson} onChange={e=>setNewPerson(e.target.value)}>
    <option value="">{directory.phase==="loading"?lt.loading:directory.phase==="failed"?lt.listFailedTitle:lang==="fr"?"Choisir…":"Choose…"}</option>
    {directory.entries.filter(e=>e.userRef&&e.userRef.toLowerCase()!==s(changing.assignedTo).toLowerCase()).map(e=><option key={e.id} value={e.userRef!}>{e.displayName}{e.role?" - "+e.role:""}</option>)}</select>
   {changeErr&&<p className={css.err} role="alert">{changeErr}</p>}
   <div className={f.acts}><button type="button" className={css.chip+" "+css.chipPrimary} disabled={changeBusy||!isId(newPerson)} onClick={()=>void submitChange()}><Check aria-hidden="true"/>{t.teamAssignSave}</button>
    <button type="button" className={css.chip} onClick={()=>setChanging(null)}>{t.cancel}</button></div></>}
  </SidePanel>
  {tab==="tasks"&&<LabTasks t={t} onTasks={setLabTasks}/>}
  {tab==="tasks"&&wardShown&&<>
   <div className={css.bar}><h3 className={css.secTitle}>{lang==="fr"?"Tâches de service":"Ward tasks"}</h3><span className={css.spacer}/>{taskPrint(lang==="fr"?"Mes tâches de service":"My ward tasks",tasks??[])}</div>
   {saved&&<p className={css.okNote} role="status">{lt.saved}</p>}
   {assigning&&<div className={css.formBox} role="group" aria-label={wardWord}>
    <h3 className={css.secTitle}>{wardWord}</h3>
    <div className={css.formGrid}>
     <div className={css.pick}><WardPicker id="tm-ward" value={ward} onChange={setWard} lang={lang} label={t.teamWard}/></div>
     <div><label htmlFor="tm-policy">{t.teamCategory}</label>
      <select id="tm-policy" className={css.input} value={policyId} onChange={e=>setPolicyId(e.target.value)}>
       <option value="">{policies?lang==="fr"?"Choisir…":"Choose…":lt.loading}</option>
       {(policies??[]).map(p=><option key={s(p.policyId)} value={s(p.policyId)}>{s(p.categoryCode)}{s(p.sourceRef)?" · "+s(p.sourceRef):""}</option>)}</select>
      {policies&&!policies.length&&<p className={css.hint}>{t.teamNoPolicy}</p>}</div>
     {input("tm-name",t.teamTaskTitle,taskName,e=>setTaskName(e.target.value))}
     {input("tm-what",t.teamWhat,what,e=>setWhat(e.target.value))}
     <div><label htmlFor="tm-tech">{t.teamTechnician}</label>
      <select id="tm-tech" className={css.input} value={assignee} onChange={e=>setAssignee(e.target.value)}>
       <option value="">{directory.phase==="loading"?lt.loading:lang==="fr"?"Choisir…":"Choose…"}</option>
       {directory.entries.filter(e=>e.userRef).map(e=><option key={e.id} value={e.userRef!}>{e.displayName}{e.role?" - "+e.role:""}</option>)}</select></div>
     <div><label htmlFor="tm-prio">{lt.priority}</label>
      <select id="tm-prio" className={css.input} value={priority} onChange={e=>setPriority(e.target.value)}>
       {["ROUTINE","URGENT","STAT"].map(p=><option key={p} value={p}>{p==="STAT"?"STAT":plainCode(p,lang)}</option>)}</select></div>
     {input("tm-due",t.teamTaskDue,due,e=>setDue(e.target.value),{type:"datetime-local"})}
     {input("tm-note",t.teamNote,note,e=>setNote(e.target.value))}
    </div>
    {assignErr&&<p className={css.err} role="alert">{assignErr}</p>}
    <div className={css.bar} style={{marginTop:12}}>
     <button type="button" className={css.chip+" "+css.chipPrimary} disabled={!ward||!policyId||!isId(assignee)} onClick={()=>void submitAssign()}><Check aria-hidden="true"/>{t.teamAssignSave}</button>
     <button type="button" className={css.chip} onClick={()=>setAssigning(false)}>{t.cancel}</button></div>
   </div>}
   {!tasks?tasksFailed==="denied"?<EmptyLine kind="denied">{lang==="fr"?"Votre compte ne peut pas lire les tâches de service.":"Your account may not read ward tasks."}</EmptyLine>:<ReadLine failed={tasksFailed==="failed"} reload={()=>void loadTasks()}/>
    :tasks.length?tasks.map(taskRow)
    :<EmptyLine>{t.teamMyTasksEmpty}</EmptyLine>}
   {givenState!=="denied"&&<section aria-label={givenWord}>
    <div className={css.bar}><h3 className={css.secTitle}>{givenWord}</h3><span className={css.spacer}/>{taskPrint(givenWord,given??[])}</div>
    {!given?<ReadLine failed={givenState==="failed"} reload={()=>void loadTasks()} words={lang==="fr"?"Les tâches que vous avez attribuées n’ont pas pu être lues. Cela ne veut pas dire qu’il n’y en a pas.":"The tasks you assigned could not be read. This does not mean there are none."}/>
     :given.length?given.map(taskRow)
     :<EmptyLine>{lang==="fr"?"Vous n’avez attribué aucune tâche de service.":"You have not assigned any ward task."}</EmptyLine>}
   </section>}
  </>}
  {tab==="timetable"&&<>
   <div className={css.bar}>
    <button type="button" className={css.chip} disabled={!draft} aria-pressed={settingShift} onClick={()=>{setSettingShift(a=>!a);setShiftErr("");}} title={draft?"":t.teamNoDraft}><CalendarPlus aria-hidden="true"/>{t.setShift}</button>
    <span className={css.spacer}/>
    {grid&&<span className={css.chip} aria-hidden="true">{t.teamWeekOf} {when(grid.monday)}</span>}
    <LabPrintTable title={t.title.team+" · "+t.teamTabs.timetable} filters={grid?[t.teamWeekOf+" "+whenDay(grid.monday)]:undefined} head={[t.teamTechnician,...(grid?.days??[]).map((d,i)=>t.teamDays[i]+" "+d.slice(8))]}
     rows={(grid?.people??[]).map(p=>[{text:p.name,note:p.sub||undefined,strong:true},...grid!.days.map(d=>shiftWords(p.days[d]))])}/>
    <button type="button" className={css.chip+" "+css.chipPrimary} disabled={!draft||s(draft.status)!=="DRAFT"} onClick={()=>void sendApproval()}><Send aria-hidden="true"/>{t.sendApproval}</button>
   </div>
   {shiftSaved&&<p className={css.okNote} role="status">{lt.saved}</p>}
   {shiftErr&&<p className={css.err} role="alert">{shiftErr}</p>}
   {settingShift&&draft&&<div className={css.formBox} aria-label={t.setShift}>
    <h3 className={css.secTitle}>{t.setShift}</h3>
    <div className={css.formGrid}>
     <div><label htmlFor="tm-staff">{t.teamTechnician}</label>
      <select id="tm-staff" className={css.input} value={shiftStaff} onChange={e=>setShiftStaff(e.target.value)}>
       <option value="">{lang==="fr"?"Vacance":"Vacancy"}</option>
       {directory.entries.map(e=><option key={e.id} value={e.id}>{e.displayName}</option>)}</select></div>
     <div><label htmlFor="tm-tpl">{t.teamShiftTemplate}</label>
      <select id="tm-tpl" className={css.input} value={shiftTemplate} onChange={e=>setShiftTemplate(e.target.value)}>
       <option value="">{lang==="fr"?"Choisir…":"Choose…"}</option>
       {templates.map(x=><option key={s(x.id)} value={s(x.id)}>{s(x.code)} · {s(x.startTime).slice(0,5)} · {s(x.durationMinutes)} min</option>)}</select></div>
     {input("tm-date",t.teamDay,shiftDate,e=>setShiftDate(e.target.value),{type:"date"})}
    </div>
    <div className={css.bar} style={{marginTop:12}}>
     <button type="button" className={css.chip+" "+css.chipPrimary} disabled={!shiftTemplate||!shiftDate} onClick={()=>void submitShift()}><Check aria-hidden="true"/>{t.teamSaveShift}</button>
     <button type="button" className={css.chip} onClick={()=>setSettingShift(false)}>{t.cancel}</button></div>
   </div>}
   {!draft&&!settingShift&&<p className={css.hint}>{t.teamNoDraft}{mayRoster&&<> <Link href="/workforce/hr/roster">{t.teamOpenRoster}</Link></>}</p>}
   {deptFailed?<ReadLine failed reload={()=>void loadRoster()} words={t.teamNoDept}/>
    :!rosterLoaded?<EmptyLine kind="loading">{lt.loading}</EmptyLine>
    :!grid?<EmptyLine>{deptId?t.teamNoRoster:t.teamAskDept}</EmptyLine>
    :<div>
     <DrawnRow c="210px repeat(7,1fr)" children={[<b key="h">{t.teamTechnician}</b>,
      ...grid.days.map((d,i)=><b key={d}>{t.teamDays[i]}<small>{d.slice(8)}</small></b>)]}/>
     {grid.people.map(p=><DrawnRow key={p.name+p.sub} c="210px repeat(7,1fr)" children={[
      <b key="n">{p.name}<small>{p.sub}</small></b>,
      ...grid.days.map(d=>{const codes=p.days[d];return <span key={d} className={css.pill+" "+(codes?.length?css.info:"")}>{shiftWords(codes)}</span>;})]}/>)}
     <p className={css.foot}>{t.teamShiftNote}</p>
    </div>}
  </>}
  {tab==="technicians"&&<div>
   <div className={css.bar}><span className={css.spacer}/><LabPrintTable title={t.title.team+" · "+t.teamTabs.technicians} filters={[whenDay(today)]} head={[t.teamTechnician,lang==="fr"?"Matricule":"Staff number",lang==="fr"?"Service du jour":"Shift today",lang==="fr"?"Tâches ouvertes":"Open tasks"]}
    rows={deptFailed?[]:technicians.map(p=>[{text:p.name,strong:true},p.sub||"—",p.today||t.teamNoShiftToday,p.id?String(openTasksFor(p.id)):"—"])}/></div>
   {deptFailed?<ReadLine failed reload={()=>void loadRoster()} words={t.teamNoDept}/>
    :!technicians.length?<EmptyLine kind={rosterLoaded?"empty":"loading"}>{rosterLoaded?deptId?t.teamNoRoster:t.teamAskDept:lt.loading}</EmptyLine>
    :technicians.map(p=><DrawnRow key={p.name+p.sub} c="1fr 220px 180px 150px" children={[
     <b key="n">{p.name}<small>{p.sub}</small></b>,
     <span key="r">{lang==="fr"?"Technicien de laboratoire":"Lab technician"}</span>,
     <span key="t">{p.today?`${p.today} ${t.teamToday}`:t.teamNoShiftToday}</span>,
     <span key="o" className={css.muted}>{p.id&&openTasksFor(p.id)>0?openTasksFor(p.id)+" "+t.teamOpenTasks:""}</span>]}/>)}
  </div>}
 </div>;
}

/** Drawn row "Who may validate and release results" (lab.resultReleaseRoles, V1178). The service and the database enforce it. */
function ReleaseRolesRow({t,version,onSaved,now}:{t:LabPageText;version:number;onSaved:()=>void;now:LabSettingsNow}){
 const {lang,post,busy,t:lt,notSavedText}=useLab();const fr=lang==="fr";
 const inForce=s((now as unknown as Row).resultReleaseRoles);
 const [open,setOpen]=useState(false),[role,setRole]=useState(inForce),[reason,setReason]=useState(""),[err,setErr]=useState("");
 const word=(r:string)=>r==="SUPERVISOR_ONLY"?(fr?"Responsable seulement":"Supervisor only"):fr?"Responsable et techniciens":"Supervisor and technicians";
 const save=async()=>{
  const code=asCode(reason);
  if(!/^[A-Z][A-Z0-9_]{2,63}$/.test(code)){setErr(t.setErrForm);return;}
  if(await post("lab-settings",{statTurnaroundMinutes:now.statTurnaroundMinutes,qcStopOnFail:now.qcStopOnFail,resultReleaseRoles:role,reasonCode:code,version})){setOpen(false);setReason("");setErr("");onSaved();}else setErr(notSavedText());
 };
 if(!inForce)return null;
 return <div><DrawnRow c="1fr 150px 90px" children={[<><b>{fr?"Qui peut valider et publier les résultats":"Who may validate and release results"}</b><small>{fr?"Personne ne valide un résultat qu’il a saisi":"A person never validates a result they entered"}</small></>,
   <span key="v" className={css.pill+" "+css.ok}>{word(inForce)}</span>,<button key="c" type="button" className={css.chip} disabled={busy} aria-expanded={open} onClick={()=>{setOpen(!open);setRole(inForce);setErr("");}}>{t.change}</button>]}/>
  {open&&<div className={css.formBox}><div className={css.formGrid}>
    <div><label htmlFor="set-roles">{fr?"Qui peut valider et publier":"Who may validate and release"}</label><select id="set-roles" className={css.input} value={role} onChange={e=>setRole(e.target.value)}>{["SUPERVISOR_AND_TECHNICIANS","SUPERVISOR_ONLY"].map(r=><option key={r} value={r}>{word(r)}</option>)}</select></div>
    <div><label htmlFor="set-roles-why">{t.setReason}</label><input id="set-roles-why" className={css.input} value={reason} autoComplete="off" onChange={e=>setReason(e.target.value)}/></div></div>
   {err&&<p className={css.err} role="alert">{err}</p>}
   <div className={css.bar} style={{marginTop:12}}><button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>void save()}><Check aria-hidden="true"/>{t.setSave}</button><button type="button" className={css.chip} onClick={()=>setOpen(false)}>{t.cancel}</button></div></div>}
 </div>;
}

/** Names of the jobs that usually validate, for a person who may not read the hospital's list of jobs. */
const USUAL_JOBS:Record<string,readonly [string,string]>={JOB_LABORATORY_MANAGER:["Laboratory manager","Responsable du laboratoire"],JOB_LABORATORY_SCIENTIST:["Laboratory scientist","Technicien de laboratoire"],
 JOB_BLOOD_BANK_SCIENTIST:["Blood bank scientist","Technicien de banque de sang"],JOB_MEDICAL_DIRECTOR:["Medical director","Directeur médical"]};
const MOST_VALIDATOR_JOBS=40;
/** The jobs that may validate and release (lab.validatorJobs, V1644), picked from the hospital's own jobs. None picked: the row above decides. */
function ValidatorJobsRow({t,now,onSaved}:{t:LabPageText;onSaved:()=>void;now:LabSettingsNow}){
 const {lang,post,busy,notSavedText}=useLab();const fr=lang==="fr";
 const stored=(now as unknown as Row).validatorJobs,inForce=Array.isArray(stored)?stored as string[]:null;
 const [open,setOpen]=useState(false),[jobs,setJobs]=useState<string[]>([]),[all,setAll]=useState<StaffJob[]|null>(null),[unread,setUnread]=useState(false),[reason,setReason]=useState(""),[err,setErr]=useState("");
 const wanted=open||!!inForce?.length;
 // The hospital's own list of jobs. Who may not read it still sees the picked jobs and the usual ones.
 useEffect(()=>{if(!wanted)return;let on=true;void readJobs().then(r=>{if(!on)return;if(r.ok)setAll(r.data.jobs);setUnread(!r.ok);});return()=>{on=false;};},[wanted]);
 if(!inForce)return null;
 const name=(code:string)=>{const j=all?.find(x=>x.code===code);return j?(fr?j.name_fr:j.name_en):USUAL_JOBS[code]?.[fr?1:0]??code;};
 const codes=[...new Set([...inForce,...Object.keys(USUAL_JOBS),...(all??[]).map(j=>j.code)])].sort((a,b)=>name(a).localeCompare(name(b),lang));
 const save=async()=>{
  const code=asCode(reason);
  if(!/^[A-Z][A-Z0-9_]{2,63}$/.test(code)){setErr(t.setErrForm);return;}
  if(jobs.length>MOST_VALIDATOR_JOBS){setErr(fr?`Choisissez ${MOST_VALIDATOR_JOBS} postes au plus.`:`Choose at most ${MOST_VALIDATOR_JOBS} jobs.`);return;}
  if(await post("lab-settings",{statTurnaroundMinutes:now.statTurnaroundMinutes,qcStopOnFail:now.qcStopOnFail,validatorJobs:jobs,reasonCode:code,version:now.version})){setOpen(false);setReason("");setErr("");onSaved();}else setErr(notSavedText());
 };
 const title=fr?"Postes qui peuvent valider et publier les résultats":"Jobs that may validate and release results";
 return <div><DrawnRow c="1fr 150px 90px" children={[<><b>{title}</b><small>{inForce.length?inForce.map(name).join(", "):fr?"Aucun poste choisi : les droits de chacun et la ligne ci-dessus décident":"No job picked: each person's rights and the row above decide"}</small></>,
   <span key="v" className={css.pill+(inForce.length?" "+css.ok:"")}>{inForce.length?(fr?`${inForce.length} choisi(s)`:`${inForce.length} picked`):fr?"Selon les droits":"By rights"}</span>,
   <button key="c" type="button" className={css.chip} disabled={busy} aria-expanded={open} onClick={()=>{setOpen(!open);setJobs(inForce);setErr("");}}>{t.change}</button>]}/>
  {open&&<div className={css.formBox} role="group" aria-label={title}>
   <p className={css.hint}>{fr?"Seules les personnes qui occupent un poste coché valident, publient et rattachent les résultats des laboratoires extérieurs. La ligne ci-dessus ne s’applique alors plus. Un poste coché ne reçoit aucun autre droit. La qualification du valideur et la seconde personne restent exigées. Sans aucune coche, les droits décident de nouveau.":"Only people who hold a ticked job validate, release and attach outside results. The row above then no longer applies. A ticked job receives no other right. The validator's qualification and the second person are still required. With nothing ticked, the rights decide again."}</p>
   {unread&&<p className={css.hint} role="status">{fr?"La liste des postes de l’hôpital n’a pas pu être lue : seuls les postes habituels et ceux déjà choisis sont montrés. L’administrateur voit la liste complète.":"The hospital's list of jobs could not be read: only the usual jobs and those already picked are shown. The administrator sees the whole list."}</p>}
   {jobs.length>0&&(now as unknown as Row).validatorJobHoldersChecked===false&&<p className={css.hint} role="status">{fr?"Medicuria ne peut pas vérifier ici si quelqu’un occupe un poste coché. Vérifiez-le dans la liste du personnel avant d’enregistrer : si personne n’occupe un de ces postes, aucun résultat ne pourra être validé.":"Medicuria cannot check here whether somebody holds a ticked job. Check it in the staff list before you save: if nobody holds one of these jobs, no result can be validated."}</p>}
   {codes.map(code=><label key={code} className={f.check}><input type="checkbox" checked={jobs.includes(code)} onChange={e=>{setErr("");setJobs(x=>e.target.checked?[...x,code]:x.filter(y=>y!==code));}}/>{name(code)}</label>)}
   <div className={css.formGrid}><div><label htmlFor="set-validators-why">{t.setReason}</label><input id="set-validators-why" className={css.input} value={reason} autoComplete="off" onChange={e=>setReason(e.target.value)}/></div></div>
   {err&&<p className={css.err} role="alert">{err}</p>}
   <div className={css.bar} style={{marginTop:12}}><button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>void save()}><Check aria-hidden="true"/>{t.setSave}</button><button type="button" className={css.chip} onClick={()=>setOpen(false)}>{t.cancel}</button></div></div>}
 </div>;
}

// ---------------- Laboratory settings ----------------
/** Where the letterhead, the seal and the hospital name are set (hospital profile, M29); that page and its service decide who may change them. */
const LETTERHEAD_ROUTE="/workforce/facility/facility-hierarchy";
/** A length of time as drawn: "30 min", "1 h", "1 h 30". */
const span=(n:number)=>n<60?n+" min":Math.floor(n/60)+" h"+(n%60?" "+String(n%60).padStart(2,"0"):"");
/** The names of the settings, as the control panel shows them. */
const SETTING_NAMES=ruleNames as unknown as Record<string,[string,string]>;
type LabSettingsNow={/** Checks somebody asked to take away: nothing changed yet, another person makes the same change. */choicesAsked?:{key:string;asked:boolean}[];ownResultValidationAllowed?:boolean;criticalEscalationMinutes?:number;/** Where the minutes in force come from: the settings (PANEL), an escalation timer approved before they were set (TIMER), or the starting value. */criticalEscalationSource?:"PANEL"|"TIMER"|"DEFAULT";samePersonMayReceive?:boolean;managerMayApproveOwnProposal?:boolean;statTurnaroundMinutes:number;qcStopOnFail:boolean;version:number;source:string};
/** Who is told is an approved entry of the test catalogue. */
const TIMER_PAGE="/workforce/laboratory/test-catalog?tab=timer";
/** The choices worded "is a second person needed?". */
type Second="receive"|"approve"|"validate";
export function Settings({t}:{t:LabPageText}){
 const {lang,get,post,busy,t:lt}=useLab();
 const profile=useFacilityProfile();
 const [now,setNow]=useState<LabSettingsNow|null>(null),[failed,setFailed]=useState(false);
 const [timer,setTimer]=useState<Row|null>(null);
 const fr=lang==="fr";
 const [openRow,setOpenRow]=useState<"timer"|"stat"|"qc"|"receive"|"approve"|"validate"|null>(null),[second,setSecond]=useState("off");
 const [minutes,setMinutes]=useState(""),[qcStop,setQcStop]=useState("on"),[reason,setReason]=useState("");
 const [timerMin,setTimerMin]=useState("");
 const [err,setErr]=useState(""),[stale,setStale]=useState(false);
 const load=useCallback(async()=>{
  const [settings,tm]=await Promise.all([get<LabSettingsNow>("lab-settings",true),get<{versions:Row[]}>("config/ESCALATION_TIMER",true)]);
  if(settings&&typeof settings.statTurnaroundMinutes==="number"){setNow(settings);setMinutes(String(settings.statTurnaroundMinutes));setQcStop(settings.qcStopOnFail?"on":"off");if(settings.criticalEscalationMinutes)setTimerMin(String(settings.criticalEscalationMinutes));setFailed(false);}
  else setFailed(true);
  const active=rows(tm?.versions).find(r=>r.status==="ACTIVE");
  setTimer(active??null);
 },[get]);
 useEffect(()=>{void load();},[load]);
 const saveSettings=async(next:{stat:number;qc:boolean;more?:Record<string,boolean|number>})=>{
  if(!now)return;
  const code=asCode(reason);
  if(!Number.isInteger(next.stat)||next.stat<1||next.stat>1440||!/^[A-Z][A-Z0-9_]{2,63}$/.test(code)){setErr(t.setErrForm);return;}
  setErr("");setStale(false);
  const ok=await post("lab-settings",{statTurnaroundMinutes:next.stat,qcStopOnFail:next.qc,...next.more,reasonCode:code,version:now.version});
  if(ok){setOpenRow(null);setReason("");void load();}
  else{await load();setStale(true);}
 };
 /** One place for the minutes: the hospital setting lab.criticalEscalationMinutes, the same value as on the control panel. */
 const saveTimer=async()=>{
  const n=Number(timerMin);
  if(!now||!Number.isInteger(n)||n<1||n>1440){setErr(t.setErrForm);return;}
  await saveSettings({stat:now.statTurnaroundMinutes,qc:now.qcStopOnFail,more:{criticalEscalationMinutes:n}});
 };
 const timerFrom=now?.criticalEscalationSource==="TIMER"?(fr?"Valeur en vigueur : le délai d’escalade approuvé auparavant. Dès que vous enregistrez une durée ici, c’est elle qui s’applique.":"Value in force: the escalation timer approved earlier. As soon as you save a time here, that time applies.")
  :now?.criticalEscalationSource==="PANEL"?(fr?"Valeur en vigueur : celle des paramètres de l’hôpital.":"Value in force: the one from the hospital settings."):(fr?"Valeur en vigueur : la valeur de départ.":"Value in force: the starting value.");
 const timerRoleWords=timer?escalationWords(s(timer.escalateToRoleCode),fr?"fr":"en"):"";
 const pill=(text:string,tone?:string)=><span className={css.pill+(tone?" "+tone:"")}>{text}</span>;
 const input=(id:string,label:string,value:string,onChange:(e:{target:{value:string}})=>void,extra:Record<string,unknown>={})=>
  <div key={id}><label htmlFor={id}>{label}</label><DateInput id={id} className={css.input} value={value} autoComplete="off" spellCheck={false} onChange={onChange} {...extra}/></div>;
 const changeBtn=(row:"timer"|"stat"|"qc")=><button type="button" className={css.chip} disabled={busy} aria-expanded={openRow===row}
  onClick={()=>{setOpenRow(openRow===row?null:row);setErr("");setStale(false);}}>{t.change}</button>;
 // The two one-person choices (lab.samePersonMayReceive, lab.managerMayApproveOwnProposal), asked the way the page words them: is a second person needed?
 const needs=(row:Second)=>row==="validate"?now?.ownResultValidationAllowed!==true:(row==="receive"?now?.samePersonMayReceive:now?.managerMayApproveOwnProposal)===false;
 const secondPill=(row:Second)=>now?pill(needs(row)?t.on:t.setOff,needs(row)?css.ok:""):pill("—");
 const secondBtn=(row:Second)=><button type="button" className={css.chip} disabled={busy||!now} aria-expanded={openRow===row}
  onClick={()=>{setSecond(needs(row)?"on":"off");setOpenRow(openRow===row?null:row);setErr("");setStale(false);}}>{t.change}</button>;
 const secondForm=(row:Second,title:string)=>openRow===row&&now&&<div className={css.formBox} aria-label={title}>
   <div className={css.formGrid}>
    <div><label htmlFor={"set-"+row}>{title}</label><select id={"set-"+row} className={css.input} value={second} onChange={e=>setSecond(e.target.value)}><option value="on">{t.on}</option><option value="off">{t.setOff}</option></select></div>
    {input("set-reason",t.setReason,reason,e=>setReason(e.target.value))}
   </div>
   {err&&<p className={css.err} role="alert">{err}</p>}
   <div className={css.bar} style={{marginTop:12}}>
    <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>void saveSettings({stat:now.statTurnaroundMinutes,qc:now.qcStopOnFail,more:{[row==="receive"?"samePersonMayReceive":row==="validate"?"ownResultValidationAllowed":"managerMayApproveOwnProposal"]:second==="off"}})}><Check aria-hidden="true"/>{t.setSave}</button>
    <button type="button" className={css.chip} disabled={busy} onClick={()=>setOpenRow(null)}>{t.cancel}</button></div>
  </div>;
 const approveTitle=lang==="fr"?"Une seconde personne doit approuver les propositions du responsable":"Second person must approve the manager’s own proposals";
 const reasonField=input("set-reason",t.setReason,reason,e=>setReason(e.target.value));
 const headerSet=profile.configured&&(profile.values.hospitalName||profile.values.sealBase64||profile.values.logoBase64);
 const rowsSpec:React.ReactNode[][]=[
  [secondPill("receive"),secondBtn("receive")],
  [secondPill("validate"),secondBtn("validate")],
  // The same choice, read the other way round: one person may do the whole result.
  [now?pill(needs("validate")?t.setOff:t.on,needs("validate")?"":css.ok):pill("—"),secondBtn("validate")],
  [now?.criticalEscalationMinutes?<span key="v" title={timerFrom}>{pill(span(now.criticalEscalationMinutes),css.ok)}</span>:timer?pill(span(Math.round(Number(timer.timerSeconds)/60)),css.ok):pill(t.notSet),changeBtn("timer")],
  [now?<span key="v" title={now.source==="default"?t.setDefault:t.setHospital}>{pill(span(now.statTurnaroundMinutes),css.ok)}</span>:pill("—"),changeBtn("stat")],
  [now?pill(now.qcStopOnFail?t.on:t.setOff,now.qcStopOnFail?css.ok:""):pill("—"),changeBtn("qc")],
  [headerSet?pill(t.setHeaderSet,css.ok):pill(t.setHeaderNotSet),<Link key="c" className={css.chip} href={LETTERHEAD_ROUTE} title={t.setProfile}>{t.change}</Link>],
 ];
 return <div className={css.page}>
  {(!now||failed)&&<ReadLine failed={failed} reload={()=>void load()}/>}
  {stale&&<p className={css.err} role="alert">{t.setStale}</p>}
  {(now?.choicesAsked??[]).map(w=><p key={w.key} className={css.okNote} role="status">{t.setWaits.replace("{name}",SETTING_NAMES[w.key]?.[fr?1:0]??t.setThis).replace("{value}",w.asked?t.on:t.setOff)}</p>)}
  {t.settingsRows.map(([title,hint],i)=><div key={title}>
   <DrawnRow c="1fr 150px 90px" children={[<><b>{title}</b><small>{hint}</small></>,rowsSpec[i][0],rowsSpec[i][1]]}/>
   {i===0&&secondForm("receive",title)}
   {i===1&&secondForm("validate",title)}
   {i===3&&openRow==="timer"&&<div className={css.formBox} aria-label={title}>
    <div className={css.formGrid}>
     {input("set-timer-min",t.pfTimerMin,timerMin,e=>setTimerMin(e.target.value),{type:"number",min:1,max:1440,inputMode:"numeric"})}
     {reasonField}
    </div>
    <p className={css.hint}>{timerFrom}</p>
    <p className={css.hint}>{(fr?"Personnes prévenues : ":"Who is told: ")+(timerRoleWords||(fr?"les médecins de garde":"the doctors on duty"))+". "}<Link href={TIMER_PAGE}><u>{fr?"Changer le rôle prévenu":"Change who is told"}</u></Link></p>
    {err&&<p className={css.err} role="alert">{err}</p>}
    <div className={css.bar} style={{marginTop:12}}>
     <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>void saveTimer()}><Check aria-hidden="true"/>{t.setSave}</button>
     <button type="button" className={css.chip} disabled={busy} onClick={()=>setOpenRow(null)}>{t.cancel}</button></div>
   </div>}
   {i===4&&openRow==="stat"&&now&&<div className={css.formBox} aria-label={title}>
    <div className={css.formGrid}>
     {input("set-stat",t.setStat,minutes,e=>setMinutes(e.target.value),{type:"number",min:1,max:1440,inputMode:"numeric"})}
     {reasonField}
    </div>
    <p className={css.hint}>{t.setStatHint}</p>
    {err&&<p className={css.err} role="alert">{err}</p>}
    <div className={css.bar} style={{marginTop:12}}>
     <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>void saveSettings({stat:Number(minutes),qc:now.qcStopOnFail})}><Check aria-hidden="true"/>{t.setSave}</button>
     <button type="button" className={css.chip} disabled={busy} onClick={()=>setOpenRow(null)}>{t.cancel}</button></div>
   </div>}
   {i===5&&openRow==="qc"&&now&&<div className={css.formBox} aria-label={title}>
    <div className={css.formGrid}>
     <div><label htmlFor="set-qc">{title}</label>
      <select id="set-qc" className={css.input} value={qcStop} onChange={e=>setQcStop(e.target.value)}>
       <option value="on">{t.on}</option><option value="off">{t.setOff}</option></select></div>
     {reasonField}
    </div>
    <p className={css.hint}>{t.setQcStopHint}</p>
    {err&&<p className={css.err} role="alert">{err}</p>}
    <div className={css.bar} style={{marginTop:12}}>
     <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>void saveSettings({stat:now.statTurnaroundMinutes,qc:qcStop==="on"})}><Check aria-hidden="true"/>{t.setSave}</button>
     <button type="button" className={css.chip} disabled={busy} onClick={()=>setOpenRow(null)}>{t.cancel}</button></div>
   </div>}
  </div>)}
  <DrawnRow c="1fr 150px 90px" children={[<><b>{approveTitle}</b><small>{lang==="fr"?"Analyses, valeurs normales et critiques, motifs, délai d’escalade":"Tests, normal and critical limits, reasons, escalation timer"}</small></>,secondPill("approve"),secondBtn("approve")]}/>
  {secondForm("approve",approveTitle)}
  {now&&<ReleaseRolesRow t={t} now={now} version={now.version} onSaved={()=>void load()}/>}
  {now&&<ValidatorJobsRow t={t} now={now} onSaved={()=>void load()}/>}
  <p className={css.hint}>{t.setOnePersonNote}</p>
 </div>;
}

// ---------------- Stock requests bridge ----------------
const STOCK_TABS:[string,string|null][]=[["All",null],["Draft","DRAFT"],["Submitted","SUBMITTED"],["Approved","APPROVED"],["Picking","PICKED"],["Issued","ISSUED"],["Part issued","PART_ISSUED"],["Received","RECEIVED"],["Rejected","REJECTED"],["Cancelled","CANCELLED"]];
export function StockRequests({t}:{t:LabPageText}){
 const {t:lt,lang}=useLab();
 const [tab,setTab]=useState(0),[query,setQuery]=useState("");
 const [list,setList]=useState<StockRequestSummary[]|null>(null),[failed,setFailed]=useState(false);
 const [asked,setAsked]=useState(0);
 useEffect(()=>{let live=true;
  void listRequests({scope:"mine"}).then(r=>{if(live){setList(r);setFailed(false);}}).catch(()=>{if(live)setFailed(true);});
  return()=>{live=false;};},[asked]);
 // m22.laboratory.mayRequestStock off: no way into a form the service refuses; the earlier requests stay readable.
 const [requestsOff,setRequestsOff]=useState(false),storesOn=useModuleOn("M22");
 useEffect(()=>{let live=true;void getRequestUnits().then(u=>{if(live)setRequestsOff(u.length>0&&u.every(x=>x.requestsOff===true));}).catch(()=>{});return()=>{live=false;};},[]);
 const statusAt=(i:number)=>STOCK_TABS[i][1];
 const shown=(list??[]).filter(r=>{
  const st=statusAt(tab);
  const inTab=!st||r.status===st||(st==="DRAFT"&&r.status==="HEAD_APPROVAL");
  const q=query.trim().toLowerCase();
  return inTab&&(!q||(r.requestNo+" "+r.unitCode).toLowerCase().includes(q));
 });
 return <div className={css.page}>
  <div className={css.bar}><span className={css.spacer}/>
   <LabPrintTable title={t.title.stock} filters={[t.stockTabs[tab],query.trim()].filter(Boolean)} head={lang==="fr"?["N°","Service","Créée le","Articles","État"]:["No.","Department","Created","Items","State"]} rows={shown.map(r=>[r.requestNo,serviceWords(r.unitCode,lang),when(r.createdAt),r.lineCount,plainCode(r.status,lang)])}/>
   {storesOn&&<Link className={css.chip} href="/workforce/stock-requests"><Send aria-hidden="true"/>{t.stockOpenSystem}</Link>}
   {storesOn&&!requestsOff&&<Link className={css.chip+" "+css.chipPrimary} href="/workforce/stock-requests/new"><Plus aria-hidden="true"/>{t.stockNewInSystem}</Link>}</div>
  {requestsOff&&<p className={css.hint} role="status">{refusalText(lang==="fr"?"fr":"en","laboratory_stock_requests_off")}</p>}
  <p className={css.hint}>{t.stockManageNote}</p>
  <div className={css.bar} role="group" aria-label={t.title.stock}>
   {t.stockTabs.map((n,i)=><button key={n} type="button" className={css.chip} aria-pressed={tab===i}
    onClick={()=>setTab(i)}>{n} ({list?(!statusAt(i)?list.length:list.filter(r=>r.status===statusAt(i)||(statusAt(i)==="DRAFT"&&r.status==="HEAD_APPROVAL")).length):"—"})</button>)}
  </div>
  <div className={css.bar}><input className={css.input+" "+css.inputWide} type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label={t.searchRequests} placeholder={t.searchRequests}/></div>
  {!list?<EmptyLine kind={failed?"failed":"loading"} onRetry={failed&&storesOn?()=>{setFailed(false);setAsked(n=>n+1);}:undefined}>{!failed?lt.loading:storesOn?lt.listFailedTitle+". "+t.stockManageNote:lang==="fr"?"Le magasin n’est pas activé dans cet hôpital. L’administrateur peut l’activer.":"The hospital stores are not switched on in this hospital. The administrator can switch them on."}</EmptyLine>
   :shown.length?<div>{shown.map(r=><DrawnRow key={r.requestNo} c="180px 1fr 140px 150px 120px" children={[
    <b key="n">{r.requestNo}<small>{serviceWords(r.unitCode,lang)}</small></b>,
    <span key="w">{when(r.createdAt)}</span>,
    <span key="l">{r.lineCount}</span>,
    <span key="s" className={css.pill}>{plainCode(r.status,lang)}</span>,
    <Link key="a" className={css.chip} href={"/workforce/stock-requests/"+r.requestNo}>{t.open}</Link>]}/>)}</div>
   :<EmptyLine>{query||tab?lt.noMatch:t.noRows}</EmptyLine>}
 </div>;
}
