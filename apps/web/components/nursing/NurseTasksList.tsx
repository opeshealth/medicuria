"use client";
/**
 * Tasks as drawn (3-nurse.html, menu "Tasks", 13 Dec 2026), below the page head: the four tiles (For me, To verify, Missed, Completed),
 * the tabs (Assigned to me, To verify, I assigned, Completed, Missed), the list card (search, "n of t", the chips All / Assigned / Accepted /
 * Missed, the columns Patient, Task, From / to, Due, State, Action), then the charts Tasks by state and Tasks by person.
 *
 * Reads (M10, through /api/nursing/proxy): my-tasks (open tasks given to me), tasks-to-verify, tasks-assigned-by-me (every status).
 * "From / to" is the task's own assignedBy and assignedTo, named from the staff directory. Accept, Done and Cannot do are the task's own
 * commands (one command id per intent, kept while the answer is unknown; the version is sent back). Nothing is counted that was not read:
 * a list that failed shows "—" and says so. Completed reads my-completed-tasks (V519: tasks whose
 * outcome the caller recorded, PERFORMED or REVIEWED).
 */
import {useEffect,useMemo,useRef,useState} from "react";
import {AlarmClock,Ban,Check,CheckCheck,CircleCheck,ClipboardCheck,Send,UserRound} from "lucide-react";
import {WordIcon} from "../ui/WordIcon";
import {InFrontDialog,Field,StateMessage} from "../dashboards/kit";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {serverMessage,refusedWith} from "../../lib/clinical/server-message";
import {uuidV4} from "../../lib/uuid";
import {nursingCall} from "../../lib/nursing/client";
import {NURSING_REASONS} from "../../lib/nursing/reason-codes";
import {commandIds,isId,nurseActions,refusal} from "../../lib/nursing/task-direction";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {NurseTaskPanel} from "./NurseTaskPanel";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {Bars,Ring,type ChartRow} from "../dashboards/nurse/NurseCharts";
import {cx,ChartCard,ChartGrid,ListFoot,ListTools,SortHead,kit,listClass,matches,usePages} from "./NurseKit";
import {PrintRowsButton,searchedFor} from "../drawn-support/PrintRowsButton";
import np from "./nurse-page.module.css";
import d2 from "./nurse-drawn-2.module.css";

type Json=Record<string,unknown>;
type Lang="en"|"fr";
const str=(v:unknown)=>typeof v==="string"?v:"";
const DONE=["PERFORMED","REVIEWED"];
export const TASKS_TEXT={
 en:{tiles:"Task figures",forMe:"For me",toVerify:"To verify",missed:"Missed",completed:"Completed",tabs:"Task lists",mine:"Assigned to me",assigned:"I assigned",
  all:"All",sAssigned:"Assigned",sAccepted:"Accepted",sMissed:"Missed",sToVerify:"To verify",sDone:"Completed",sNotDone:"Not done",sCancelled:"Cancelled",sPlanned:"Not assigned",
  patient:"Patient",task:"Task",fromTo:"From / to",due:"Due",state:"State",action:"Action",accept:"Accept",done:"Done",cannot:"Cannot do",open:"Open task",to:"to {n}",
  wardLevel:"Whole ward",someone:"Not named",byState:"Tasks by state",byPerson:"Tasks by person",tasksWord:"tasks",me:"Me",none:"No task in this list.",
  loading:"Loading…",failed:"This list could not be loaded. This does not mean there are no tasks.",retry:"Try again",
  completedNotYet:"The tasks you completed are not listed yet: the service has no list of them.",figureNot:"No list yet",
  notDoneTitle:"Record that the task was not done",reason:"Reason",note:"Note (optional)",record:"Record",select:"Choose",reasonFirst:"Choose a reason first.",
  saving:"Saving…",acceptedOk:"Saved. You accepted the task.",verify:"Verify",verifiedOk:"Saved. The task is verified.",doneOk:"Saved. The task is recorded as done.",notDoneOk:"Saved. The task is recorded as not done.",refused:"Not saved: ",
  search:"Search patient or task"},
 fr:{tiles:"Chiffres des tâches",forMe:"Pour moi",toVerify:"À vérifier",missed:"Manquées",completed:"Terminées",tabs:"Listes de tâches",mine:"Mes tâches",assigned:"Données par moi",
  all:"Tous",sAssigned:"Attribuée",sAccepted:"Acceptées",sMissed:"Manquées",sToVerify:"À vérifier",sDone:"Terminées",sNotDone:"Non faite",sCancelled:"Annulée",sPlanned:"Non attribuée",
  patient:"Patient",task:"Tâche",fromTo:"De / à",due:"À faire",state:"État",action:"Action",accept:"Accepter",done:"Fait",cannot:"Impossible",open:"Ouvrir la tâche",to:"à {n}",
  wardLevel:"Tout le service",someone:"Non nommé",byState:"Tâches par état",byPerson:"Tâches par personne",tasksWord:"tâches",me:"Moi",none:"Aucune tâche dans cette liste.",
  loading:"Chargement…",failed:"Cette liste n’a pas pu être chargée. Cela ne veut pas dire qu’il n’y a pas de tâche.",retry:"Réessayer",
  completedNotYet:"Les tâches que vous avez terminées ne sont pas encore listées : le service n’en a pas la liste.",figureNot:"Pas encore de liste",
  notDoneTitle:"Indiquer que la tâche n’a pas été faite",reason:"Motif",note:"Remarque (facultative)",record:"Enregistrer",select:"Choisir",reasonFirst:"Choisissez d’abord un motif.",
  saving:"Enregistrement…",acceptedOk:"Enregistré. Vous avez accepté la tâche.",verify:"Vérifier",verifiedOk:"Enregistré. La tâche est vérifiée.",doneOk:"Enregistré. La tâche est notée comme faite.",notDoneOk:"Enregistré. La tâche est notée comme non faite.",refused:"Non enregistré : ",
  search:"Chercher un patient ou une tâche"},
} as const;

type Tab="mine"|"verify"|"assigned"|"completed"|"missed";
type Chip="all"|"assigned"|"accepted"|"missed";
type Kind="assigned"|"accepted"|"missed"|"verify"|"done"|"notDone"|"cancelled"|"planned";
type ListRead={rows:Json[]|null;failed:boolean};
const kindOf=(x:Json):Kind=>{const s=str(x.status);
 if(s==="PERFORMED"&&x.verificationPending===true)return "verify";
 if(DONE.includes(s))return "done";if(s==="NOT_DONE")return "notDone";if(s==="CANCELLED")return "cancelled";if(s==="PLANNED")return x.overdue===true?"missed":"planned";
 if(x.overdue===true)return "missed";return isId(x.acceptedBy)?"accepted":"assigned";};
const TONE:Record<Kind,string>={assigned:"warn",accepted:"info",missed:"warn",verify:"warn",done:"ok",notDone:"warn",cancelled:"off",planned:""};

function useTaskList(route:string,tick:number):ListRead{
 const [r,setR]=useState<ListRead>({rows:null,failed:false});
 useEffect(()=>{let live=true;setR(x=>({rows:x.rows,failed:false}));
  void nursingCall("GET",route,undefined,"limit=100").then(res=>{if(!live)return;const v=res.ok?res.data.tasks:null;
   setR(Array.isArray(v)?{rows:v.filter(x=>x&&typeof x==="object") as Json[],failed:false}:{rows:null,failed:true});});
  return()=>{live=false;};},[route,tick]);
 return r;
}

/** onOpen: opens the task in the page's own task panel (history, verify, reassign, cancel). Left out on the nurse's drawn Tasks page, where the task
 *  title opens the drawn Task panel (NurseTaskPanel: details, record, comments, history, pass on, stop repeating, cancel). */
export function NurseTasksList({lang,onOpen,onChanged}:{lang:Lang;onOpen?:(task:Json)=>void;onChanged?:()=>void}){
 useFacilityProfile();
 const t=TASKS_TEXT[lang];
 const cmds=useRef(commandIds(uuidV4)).current;
 const [tick,setTick]=useState(0);
 const mine=useTaskList("my-tasks",tick),verify=useTaskList("tasks-to-verify",tick),byMe=useTaskList("tasks-assigned-by-me",tick),completed=useTaskList("my-completed-tasks",tick);
 const staff=useStaffDirectory();
 const [tab,setTab]=useState<Tab>("mine"),[chip,setChip]=useState<Chip>("all"),[query,setQuery]=useState("");
 const [sort,setSort]=useState<{key:"patient"|"task"|"from"|"due"|"state";dir:1|-1}>({key:"due",dir:1});
 const [busy,setBusy]=useState(""),[notice,setNotice]=useState(""),[error,setError]=useState("");
 const [notDone,setNotDone]=useState<{task:Json;reason:string;note:string;error:string;busy:boolean}|null>(null);
 const [panel,setPanel]=useState<{task:Json;mine:boolean}|null>(null);
 const all=useMemo(()=>[...(mine.rows??[]),...(verify.rows??[]),...(byMe.rows??[]),...(completed.rows??[])],[mine.rows,verify.rows,byMe.rows,completed.rows]);
 const who=usePatientIdentities(all.map(x=>str(x.patientId)).filter(isId));
 const name=(ref:unknown)=>staff.find(str(ref))?.displayName??(staff.phase==="loading"?"…":t.someone);
 const patientName=(x:Json)=>isId(x.patientId)?(who[str(x.patientId).toLowerCase()]?.loading?"…":who[str(x.patientId).toLowerCase()]?.name??t.someone):t.wardLevel;
 const myOpen=mine.rows??[],missedMine=myOpen.filter(x=>x.overdue===true);
 const read:ListRead=tab==="mine"||tab==="missed"?mine:tab==="verify"?verify:tab==="assigned"?byMe:completed;
 const base=tab==="missed"?missedMine:read.rows;
 const chipOf=(x:Json):Chip=>{const k=kindOf(x);return k==="missed"?"missed":k==="accepted"?"accepted":"assigned";};
 const counts={all:base?.length??0,assigned:(base??[]).filter(x=>chipOf(x)==="assigned").length,accepted:(base??[]).filter(x=>chipOf(x)==="accepted").length,missed:(base??[]).filter(x=>chipOf(x)==="missed").length};
 const kindWord=(k:Kind)=>({assigned:t.sAssigned,accepted:t.sAccepted,missed:t.sMissed,verify:t.sToVerify,done:t.sDone,notDone:t.sNotDone,cancelled:t.sCancelled,planned:t.sPlanned})[k];
 const key=(x:Json):string|number=>sort.key==="patient"?patientName(x):sort.key==="task"?str(x.description)||str(x.categoryDisplay):sort.key==="from"?name(x.assignedBy):sort.key==="state"?kindWord(kindOf(x)):Date.parse(str(x.dueAt))||0;
 const shown=(base??[]).filter(x=>chip==="all"||chipOf(x)===chip).filter(x=>matches(query,patientName(x),str(x.description),str(x.categoryDisplay),name(x.assignedBy)))
  .sort((a,b)=>{const p=key(a),q=key(b);return (typeof p==="number"&&typeof q==="number"?p-q:String(p).localeCompare(String(q),lang))*sort.dir;});
 const paged=usePages(shown,[tab,chip,query].join("|"));
 const say=(code:string)=>refusal(code,lang,serverMessage);
 const act=async(kind:"accept"|"perform"|"verify",task:Json)=>{
  const inputs={task:str(task.taskId),version:task.version};
  setBusy(kind+str(task.taskId));setError("");setNotice("");
  const r=await nursingCall("POST","tasks/"+str(task.taskId).toLowerCase()+"/"+kind,{commandId:cmds.id(kind,inputs),expectedVersion:Number(task.version)});
  setBusy("");
  if(!r.ok){setError(refusedWith(t.refused,r.error,say(r.error)));if(r.error==="version_conflict")setTick(n=>n+1);return;}
  cmds.done(kind,inputs);setNotice(kind==="accept"?t.acceptedOk:kind==="verify"?t.verifiedOk:t.doneOk);setTick(n=>n+1);onChanged?.();
 };
 const recordNotDone=async()=>{
  if(!notDone)return;
  if(!NURSING_REASONS.task.some(r=>r.code===notDone.reason)){setNotDone({...notDone,error:t.reasonFirst});return;}
  const task=notDone.task,note=notDone.note.trim(),inputs={task:str(task.taskId),version:task.version,reason:notDone.reason,note};
  setNotDone({...notDone,busy:true,error:""});
  const r=await nursingCall("POST","tasks/"+str(task.taskId).toLowerCase()+"/not-done",{commandId:cmds.id("not-done",inputs),expectedVersion:Number(task.version),reasonCode:notDone.reason,...(note?{note}:{})});
  if(!r.ok){setNotDone(x=>x&&{...x,busy:false,error:refusedWith(t.refused,r.error,say(r.error))});if(r.error==="version_conflict")setTick(n=>n+1);return;}
  cmds.done("not-done",inputs);setNotDone(null);setNotice(t.notDoneOk);setTick(n=>n+1);onChanged?.();
 };
 const fig=(r:ListRead,n:number)=>r.rows?n:"—";
 const tiles:[string,string|number,typeof UserRound,string][]=[[t.forMe,fig(mine,myOpen.length),UserRound,""],[t.toVerify,fig(verify,verify.rows?.length??0),CheckCheck,"warn"],
  [t.missed,fig(mine,missedMine.length),AlarmClock,"urg"],[t.completed,fig(completed,completed.rows?.length??0),CircleCheck,"ok"]];
 // Tasks by state: every task read once (my tasks, to verify, the ones I gave), by its state; Tasks by person: open tasks per assignee.
 const seen=new Map<string,Json>();for(const x of all)if(isId(x.taskId))seen.set(str(x.taskId),x);
 const stateRows=[...[...seen.values()].reduce((m,x)=>{const k=kindWord(kindOf(x));return m.set(k,(m.get(k)??0)+1);},new Map<string,number>())] as ChartRow[];
 const personRows=[...[...seen.values()].filter(x=>!["done","notDone","cancelled","verify"].includes(kindOf(x))&&isId(x.assignedTo))
  .reduce((m,x)=>{const k=name(x.assignedTo);return m.set(k,(m.get(k)??0)+1);},new Map<string,number>())].sort((a,b)=>b[1]-a[1]) as ChartRow[];
 const head=(k:typeof sort.key,label:string)=><SortHead label={label} on={sort.key===k} dir={sort.dir===1?"asc":"desc"} onSort={()=>setSort(s=>({key:k,dir:s.key===k?(-s.dir as 1|-1):1}))}/>;
 const tabs:[Tab,string][]=[["mine",t.mine],["verify",t.toVerify],["assigned",t.assigned],["completed",t.completed],["missed",t.missed]];
 return <div data-nurse-tasks="">
  <ul className={cx(kit.kpis,np.kpis,np.kpiList)} aria-label={t.tiles} data-nursing-kpis="">
   {tiles.map(([label,value,Icon,tone])=><li key={label} className={cx(kit.kpi,np.kpi,tone||undefined)} data-tone={tone||undefined}><span aria-hidden="true"><Icon/></span>
    <div><small>{label}</small><b>{value}</b>{value==="—"&&<span className="visually-hidden">{t.figureNot}</span>}</div></li>)}
  </ul>
  <div className={d2.lineTabs} role="tablist" aria-label={t.tabs}>
   {tabs.map(([k,label])=><button key={k} id={"nt-tab-"+k} type="button" role="tab" aria-selected={tab===k} aria-controls="nt-panel" className={d2.lineTab} onClick={()=>{setTab(k);setChip("all");}}>{label}</button>)}
  </div>
  <section id="nt-panel" role="tabpanel" aria-labelledby={"nt-tab-"+tab} className={kit.listCard} data-drawn-list="">
   <p role="status" aria-live="polite" className={d2.notice}>{notice}</p>
   {error&&<p role="alert" className={d2.alert}>{error}</p>}
   {base===null?(read.failed?<StateMessage kind="unavailable" message={t.failed} action={<button type="button" className="button-secondary" onClick={()=>setTick(n=>n+1)}>{t.retry}</button>}/>
    :<StateMessage kind="loading" message={t.loading}/>):<>
    <div className={d2.acts}><PrintRowsButton lang={lang} disabled={!shown.length} make={()=>({title:tabs.find(([k])=>k===tab)?.[1]??t.task,filters:[({assigned:t.sAssigned,accepted:t.sAccepted,missed:t.sMissed} as Record<string,string>)[chip],searchedFor(query,lang)],cols:[t.patient,t.task,t.fromTo,t.due,t.state],
     rows:shown.map(x=>{const k=kindOf(x);return [{text:patientName(x),strong:true},{text:str(x.description)||str(x.categoryDisplay)||null,note:str(x.description)?str(x.categoryDisplay)||null:null},{text:isId(x.assignedBy)?name(x.assignedBy):null,note:isId(x.assignedTo)?t.to.replace("{n}",name(x.assignedTo)):null},
      str(x.dueAt)?showTime(str(x.dueAt)):null,k==="missed"?{text:kindWord(k),tone:"urgent" as const}:kindWord(k)];})})}/></div>
    <ListTools lang={lang} query={query} onQuery={setQuery} shown={shown.length} total={base.length} label={t.search} chip={chip} onChip={k=>setChip(k as Chip)}
     chips={[{id:"all",label:t.all,count:counts.all},{id:"assigned",label:t.sAssigned,count:counts.assigned},{id:"accepted",label:t.sAccepted,count:counts.accepted},{id:"missed",label:t.sMissed,count:counts.missed}]}/>
    {!shown.length?<p className={d2.quiet} role="status">{t.none}</p>:<div className={d2.rowsWrap}><table className={listClass+" "+d2.cardRows}>
     <thead><tr>{head("patient",t.patient)}{head("task",t.task)}{head("from",t.fromTo)}{head("due",t.due)}{head("state",t.state)}<th scope="col"><WordIcon words={t.action}/>{t.action}</th></tr></thead>
     <tbody>{paged.part.map(x=>{const id=str(x.taskId),k=kindOf(x),can=nurseActions(x,null),pn=patientName(x),mineRow=tab==="mine"||tab==="missed";
      return <tr key={id} data-task-state={k} data-urgent={(["URGENT","STAT","ASAP"].includes(str(x.priority).toUpperCase())&&!["done","notDone","cancelled"].includes(k))||undefined}>
       <td data-label={t.patient}><span className={d2.who}><span className={d2.avatar} aria-hidden="true">{initials(pn)}</span><b>{pn}</b></span></td>
       <td data-label={t.task}><button type="button" className={d2.linkish} onClick={()=>onOpen?onOpen(x):setPanel({task:x,mine:mineRow})}>{str(x.description)||str(x.categoryDisplay)||"—"}</button><small>{str(x.categoryDisplay)}</small></td>
       <td data-label={t.fromTo}>{isId(x.assignedBy)?name(x.assignedBy):"—"}<small>{isId(x.assignedTo)?t.to.replace("{n}",name(x.assignedTo)):""}</small></td>
       <td data-label={t.due}>{str(x.dueAt)?<time dateTime={str(x.dueAt)}>{showTime(str(x.dueAt))}</time>:"—"}</td>
       <td data-label={t.state}><span className={d2.pill} data-tone={TONE[k]||undefined}>{kindWord(k)}</span></td>
       <td data-label={t.action} data-action=""><div className={d2.acts}>
        {mineRow&&can.accept&&<button type="button" className={"button-secondary "+d2.rowBtn} disabled={!!busy} aria-busy={busy==="accept"+id||undefined} onClick={()=>void act("accept",x)}><Check aria-hidden="true"/>{busy==="accept"+id?t.saving:t.accept}</button>}
        {/* Done in one press: the service does not ask that the task was accepted first, only that it is this person's own. */}
        {mineRow&&can.done&&<button type="button" className={"button-secondary "+d2.rowBtn} disabled={!!busy} aria-busy={busy==="perform"+id||undefined} onClick={()=>void act("perform",x)}><Check aria-hidden="true"/>{busy==="perform"+id?t.saving:t.done}</button>}
        {mineRow&&can.notDone&&<button type="button" className={"button-secondary "+d2.rowBtn} disabled={!!busy} onClick={()=>setNotDone({task:x,reason:"",note:"",error:"",busy:false})}><Ban aria-hidden="true"/>{t.cannot}</button>}
        {/* Drawn "Verify" (3-nurse.html, To verify tab): the task's own verify command, as the task panel sends it. */}
        {tab==="verify"&&k==="verify"&&<button type="button" className={"button-primary "+d2.rowBtn} disabled={!!busy} aria-busy={busy==="verify"+id||undefined} data-task-verify="" onClick={()=>void act("verify",x)}><CheckCheck aria-hidden="true"/>{busy==="verify"+id?t.saving:t.verify}</button>}
        {!mineRow&&onOpen&&<button type="button" className={"button-secondary "+d2.rowBtn} onClick={()=>onOpen(x)}>{tab==="verify"?<ClipboardCheck aria-hidden="true"/>:<Send aria-hidden="true"/>}{t.open}</button>}
       </div></td>
      </tr>;})}</tbody></table></div>}
   </>}
   <ListFoot lang={lang} paging={paged.foot}/>
  </section>
  <ChartGrid data-nursing-charts="">
   <ChartCard title={t.byState}>{all.length||mine.rows||verify.rows||byMe.rows||completed.rows?<Ring rows={stateRows} label={t.tasksWord} empty={t.none}/>:<p className={d2.quiet}>{t.loading}</p>}</ChartCard>
   <ChartCard title={t.byPerson}><Bars rows={personRows} empty={t.none}/></ChartCard>
  </ChartGrid>
  {panel&&<NurseTaskPanel key={str(panel.task.taskId)} task={panel.task} mine={panel.mine} lang={lang} onClose={()=>setPanel(null)}
   onChanged={m=>{setPanel(null);setError("");setNotice(m);setTick(n=>n+1);onChanged?.();}}/>}
  <InFrontDialog open={notDone!==null} onClose={()=>setNotDone(null)} title={t.notDoneTitle} icon={Ban} lang={lang} busy={notDone?.busy} size="simple"
   patient={notDone&&isId(notDone.task.patientId)?{name:patientName(notDone.task)}:undefined}>
   {notDone&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void recordNotDone();}}>
    <p>{str(notDone.task.categoryDisplay)} — {str(notDone.task.description)}</p>
    <Field lang={lang} label={t.reason} required><select id="nt-reason" value={notDone.reason} required onChange={e=>setNotDone(x=>x&&{...x,reason:e.target.value,error:""})}><option value="">{t.select}</option>{NURSING_REASONS.task.map(r=><option key={r.code} value={r.code}>{r[lang]}</option>)}</select></Field>
    <Field lang={lang} label={t.note} optional><textarea id="nt-note" rows={3} maxLength={500} value={notDone.note} onChange={e=>setNotDone(x=>x&&{...x,note:e.target.value})}/></Field>
    {notDone.error&&<p className={d2.alert} role="alert">{notDone.error}</p>}
    <div className={d2.acts}><button type="submit" className="button-primary" disabled={notDone.busy} aria-busy={notDone.busy||undefined}><Ban aria-hidden="true"/>{notDone.busy?t.saving:t.record}</button></div>
   </form>}
  </InFrontDialog>
 </div>;
}
/** Two letters for the drawn round avatar: the first letter of the first two words of the name shown. */
export function initials(name:string){return name.split(/\s+/).filter(w=>/^\p{L}/u.test(w)).slice(0,2).map(w=>w[0]!.toUpperCase()).join("")||"·";}
