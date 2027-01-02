"use client";
/**
 * The workers on the director's Staff page (owner, 23 December 2026): one tab for each department, and in a tab every person of that department.
 * Departments and their people are read from the HR service, which checks the right each time. A job without the staff files (m24:staff_read) reads
 * the people department by department. What a person does today comes from the approved leave and the approved roster; when that was not read, it says so.
 */
import {Baby,Banknote,Bone,Brain,Building2,Droplet,Ear,Eye,FlaskConical,HeartPulse,Hospital,Pill as PillIcon,Scan,Scissors,Siren,Smile,Sparkles,Stethoscope,Users,Wrench,ChevronLeft,ChevronRight,Download,Search,type LucideIcon} from "lucide-react";
import Link from "next/link";
import {useEffect,useMemo,useRef,useState} from "react";
import {call} from "../../../lib/hr/client";
import {readTwice} from "../../../lib/read-again.mjs";
import {departmentSlugs} from "../../../lib/hr/people/department-slug";
import {HR_PATH} from "../../../lib/hr/people/routes";
import {idOf,loadAllStaff} from "../../../lib/hr/people/source";
import {mayRead} from "../../../lib/app-shell/viewer-access";
import {departmentName,jobTitle,serviceKey} from "../../../lib/service-names";
import {TabList,TabPanel} from "../../dashboards/kit/Controls";
import {Btn,Card,Empty,ListTools,Pill,Table} from "../../dashboards/dw/dw";
import {exportCsv} from "../../hr/people/lists";
import {STAFF_STATUS} from "../../hr/people/StaffRegister";
import {PrintListLink} from "../../print-lists/PrintListLink";
import {Busy} from "../../statistics/ui";
import css from "./director.module.css";

type Dept={id:string;code:string;name:string};
type Person={id:string;name:string;family:string;staffId:string;job:string;dept:string;status:string};
type Member={id:string;staffNumber:string;signInId?:string|null;givenName:string;familyName:string;jobTitle:string|null;status:string;onLeaveToday:boolean;role:string};
type Shift={staffId:string;state:string};
/** One department today. null: that part was not read. */
type Today={leave:Set<string>|null;posts:Map<string,string>;shifts:Map<string,string>|null};
const ALL="all",SIZE=10,TOGETHER=6;
const ICONS:[RegExp,LucideIcon][]=[[/EMERG|URGENC|TRIAGE/,Siren],[/LAB/,FlaskConical],[/PHARM/,PillIcon],[/IMAG|RADIO|ULTRA|ECHO/,Scan],[/MATERN|OBST|GYN|PEDIA|PAEDIA|NEONAT|ANTENAT/,Baby],[/THEAT|SURG|CHIRUR|BLOC/,Scissors],
 [/CARDIO|ICU|INTENS|REANIM/,HeartPulse],[/BLOOD|SANG|DIALY|NEPHRO/,Droplet],[/DENT/,Smile],[/OPHTAL|OPHTHAL|EYE/,Eye],[/^ENT$|^ORL$/,Ear],[/ORTHO|PHYSIO|KINE|REHAB/,Bone],[/NEURO|PSY|MENTAL/,Brain],[/CASH|FINAN|BILL|ACCOUNT|COMPTA|CAISSE/,Banknote],
 [/HOUSEK|CLEAN|ENTRETIEN|STERIL/,Sparkles],[/MAINT|BIOMED|TECHN/,Wrench],[/WARD|HOSPITAL|INPAT/,Hospital],[/OPD|OUTPAT|CLINIC|CONSULT|MEDIC|NURS/,Stethoscope]];
export const departmentIcon=(d:{code:string;name:string}):LucideIcon=>ICONS.find(([r])=>r.test(serviceKey(d.name))||r.test(serviceKey(d.code)))?.[1]??Building2;
async function together<A>(items:readonly A[],run:(x:A)=>Promise<void>){for(let i=0;i<items.length;i+=TOGETHER)await Promise.all(items.slice(i,i+TOGETHER).map(run));}
/** A read that got no answer is asked once more by itself: one slow department would otherwise close the whole list. */
const members=(d:Dept,signal:AbortSignal)=>readTwice(()=>call<{items:Member[]}>("GET","departments/"+d.id+"/staff",{signal}),{stopped:()=>signal.aborted});
const personOf=(x:Member,d:Dept):Person=>({id:x.id,name:x.givenName+" "+x.familyName,family:x.familyName+" "+x.givenName,staffId:x.signInId??x.staffNumber,job:x.jobTitle??"",dept:d.code,status:x.status});

export function DepartmentStaff({lang,chosen,onChoose}:{lang:"en"|"fr";/** The department's word in the address. */chosen:string|null;onChoose:(slug:string|null)=>void}){
 const tr=(en:string,fr:string)=>lang==="fr"?fr:en;
 const [depts,setDepts]=useState<Dept[]|null>(null),[people,setPeople]=useState<Person[]|null>(null),[failed,setFailed]=useState<"refused"|"failed"|null>(null),[tick,setTick]=useState(0);
 const [phones,setPhones]=useState<Map<string,string>|null>(null),[today,setToday]=useState<Record<string,Today>>({});
 const [q,setQ]=useState(""),[sort,setSort]=useState<"name"|"job"|"dept">("name"),[status,setStatus]=useState(""),[page,setPage]=useState(0);
 const asked=useRef(new Set<string>()),row=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const c=new AbortController(),full=mayRead("hrStaff");
  setDepts(null);setPeople(null);setFailed(null);setToday({});asked.current=new Set();
  void (async()=>{
   const heads=await readTwice(()=>call<{items:Dept[]}>("GET","departments/heads",{signal:c.signal}),{stopped:()=>c.signal.aborted});
   if(c.signal.aborted)return;
   if(!heads.ok){setFailed(heads.kind==="forbidden"?"refused":"failed");return;}
   const list=heads.data.items.map(d=>({id:d.id,code:d.code,name:d.name}));setDepts(list);
   if(full){
    const r=await readTwice<Awaited<ReturnType<typeof loadAllStaff>>>(()=>loadAllStaff({},c.signal),{stopped:()=>c.signal.aborted});if(c.signal.aborted)return;
    if(!r.ok&&r.kind!=="forbidden"){setFailed("failed");return;}
    if(r.ok){setPeople(r.data.map(x=>({id:x.id,name:x.givenName+" "+x.familyName,family:x.familyName+" "+x.givenName,staffId:idOf(x),job:x.positionTitle,dept:x.departmentCode,status:x.status})));return;}
    // The staff files are not for this job after all: the people are read department by department.
   }
   const all=new Map<string,Person>();let bad:"refused"|"failed"|null=null;
   await together(list,async d=>{const r=await members(d,c.signal);if(r.ok)for(const x of r.data.items)all.set(x.id,personOf(x,d));else bad=r.kind==="forbidden"?"refused":"failed";});
   // A department that was not read would look empty: the whole list is refused instead.
   if(!c.signal.aborted){if(bad)setFailed(bad);else setPeople([...all.values()]);}
  })();
  void call<{items:{id:string;workPhone:string|null}[];workPhoneShown?:boolean}>("GET","staff-directory",{signal:c.signal}).then(r=>{
   if(!c.signal.aborted&&r.ok&&r.data.workPhoneShown===true)setPhones(new Map(r.data.items.flatMap(x=>x.workPhone?[[x.id,x.workPhone] as [string,string]]:[])));});
  return()=>c.abort();
 },[tick]);

 const slugs=useMemo(()=>departmentSlugs(depts??[]),[depts]);
 const label=(d:Dept)=>departmentName(d.name,lang)??d.name;
 const deptOf=useMemo(()=>new Map((depts??[]).map(d=>[d.code,d])),[depts]);
 const known=chosen!==null&&[...slugs.values()].includes(chosen),active=known?chosen!:ALL;
 // Those who have left are listed only when they are asked for.
 const kept=(people??[]).filter(p=>status?p.status===status:p.status!=="TERMINATED");
 const inTab=active===ALL?kept:kept.filter(p=>slugs.get(p.dept)===active);
 const nameOf=(p:Person)=>{const d=deptOf.get(p.dept);return d?label(d):"—";};
 const words=q.trim().toLowerCase();
 const found=(words?inTab.filter(p=>[p.name,p.family,p.staffId,jobTitle(p.job,lang),nameOf(p),phones?.get(p.id)??""].some(x=>x.toLowerCase().includes(words))):[...inTab])
  .sort((a,b)=>(sort==="job"?jobTitle(a.job,lang).localeCompare(jobTitle(b.job,lang),lang):sort==="dept"?nameOf(a).localeCompare(nameOf(b),lang):0)||a.family.localeCompare(b.family,lang));
 const pages=Math.max(1,Math.ceil(found.length/SIZE)),at=Math.min(page,pages-1),shown=found.slice(at*SIZE,(at+1)*SIZE);
 const need=[...new Set(shown.map(p=>p.dept))].sort().join("|");
 // Leave and roster of the departments on this page only, once each.
 useEffect(()=>{
  const c=new AbortController(),list=need.split("|").flatMap(code=>{const d=deptOf.get(code);return d&&!asked.current.has(code)?[d]:[];});
  list.forEach(d=>asked.current.add(d.code));
  const done=new Set<string>();
  void together(list,async d=>{
   const [m,s]=await Promise.all([members(d,c.signal),call<{items:Shift[]}>("GET","rosters/shifts",{signal:c.signal,query:{unit:d.code}})]);
   if(c.signal.aborted)return;
   done.add(d.code);
   const shifts=s.ok?new Map<string,string>():null;
   // Two shifts on one day: being at work now is what counts.
   if(s.ok)for(const x of s.data.items)if(shifts!.get(x.staffId)!=="CLOCKED_IN")shifts!.set(x.staffId,x.state);
   setToday(old=>({...old,[d.code]:{leave:m.ok?new Set(m.data.items.filter(x=>x.onLeaveToday).map(x=>x.id)):null,posts:new Map(m.ok?m.data.items.map(x=>[x.id,x.role]):[]),shifts}}));
  });
  return()=>{c.abort();list.forEach(d=>{if(!done.has(d.code))asked.current.delete(d.code);});};
 },[need,deptOf]);
 // The chosen tab is always in sight, also when it was opened from an address. Only the row moves, never the page.
 const ready=depts!==null&&people!==null;
 useEffect(()=>{const list=row.current?.querySelector<HTMLElement>('[role="tablist"]'),tab=list?.querySelector<HTMLElement>('[aria-selected="true"]');
  if(list&&tab)list.scrollLeft+=tab.getBoundingClientRect().left-list.getBoundingClientRect().left-(list.clientWidth-tab.offsetWidth)/2;},[active,ready]);

 const statusWord=(code:string)=>{const s=STAFF_STATUS[code];return s?tr(s.l[0],s.l[1]):code;};
 const doing=(p:Person)=>{
  if(p.status!=="ACTIVE")return <Pill tone={p.status==="TERMINATED"?"off":"warn"}>{statusWord(p.status)}</Pill>;
  const d=today[p.dept];if(!d)return <span>…</span>;
  const shift=d.shifts?.get(p.id);
  if(shift==="CLOCKED_IN")return <Pill tone="ok">{tr("On duty now","En service")}</Pill>;
  if(d.leave?.has(p.id)||shift==="ON_LEAVE")return <Pill tone="warn">{tr("On leave","En congé")}</Pill>;
  if(!d.shifts||!d.leave)return <span>{tr("Not known","Non connu")}</span>;
  return shift==="UPCOMING"?<Pill>{tr("Later today","Plus tard aujourd’hui")}</Pill>:shift==="DUE"?<Pill tone="warn">{tr("Expected, not clocked in","Attendu, pas pointé")}</Pill>
   :shift==="FINISHED"?<Pill tone="off">{tr("Shift ended","Poste terminé")}</Pill>:<span>{tr("No shift today","Pas de poste aujourd’hui")}</span>;
 };
 const post=(p:Person)=>{const r=today[p.dept]?.posts.get(p.id);return r==="HEAD"?tr("Head of department","Chef de service"):r==="ASSISTANT"?tr("Assistant head","Adjoint au chef"):null;};
 const initials=(p:Person)=>p.name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0].toUpperCase()).join("");
 const cols=[tr("Name","Nom"),tr("Job","Poste"),tr("Department","Service"),...(phones?[tr("Telephone","Téléphone")]:[]),tr("Today","Aujourd’hui"),""];
 const title=tr("Workers by department","Personnel par service");
 if(failed)return <Card title={title} id="st-list"><p role="alert">{failed==="refused"?tr("Your job does not open the list of workers.","Votre poste n’ouvre pas la liste du personnel."):tr("The list of workers did not load.","La liste du personnel ne s’est pas chargée.")}</p>
  {failed==="failed"&&<Btn icon={Users} label={tr("Try again","Réessayer")} onClick={()=>setTick(x=>x+1)}/>}</Card>;
 if(!ready)return <Card title={title} id="st-list"><Busy/></Card>;
 const tabs=[{key:ALL,label:tr("All","Tous"),count:kept.length,icon:Users},...[...depts!].sort((a,b)=>label(a).localeCompare(label(b),lang)).map(d=>({key:slugs.get(d.code)!,label:label(d),count:kept.filter(p=>p.dept===d.code).length,icon:departmentIcon(d)}))];
 return <Card title={title} id="st-list" extra={mayRead("hrStaff")&&<PrintListLink list="employee-list" className="button-secondary b" query={active===ALL?undefined:{department:active}}/>}>
  <div ref={row}><TabList tabs={tabs} active={active} label={tr("Departments","Services")} idPrefix="st-dept" className={css.deptTabs} onChange={k=>{setPage(0);onChoose(k===ALL?null:k);}}/></div>
  <TabPanel idPrefix="st-dept" tabKey={active} active>
   <div className="cx-bar fil"><label className="cx-search"><Search aria-hidden="true"/><input type="search" maxLength={80} value={q} placeholder={tr("Search this list","Chercher")} aria-label={tr("Search the workers","Chercher dans le personnel")} onChange={e=>{setQ(e.target.value);setPage(0);}}/></label>
    <label className="fsel">{tr("Sort","Trier")}<select value={sort} onChange={e=>setSort(e.target.value as typeof sort)}><option value="name">{tr("By name","Par nom")}</option><option value="job">{tr("By job","Par poste")}</option><option value="dept">{tr("By department","Par service")}</option></select></label>
    <label className="fsel">{tr("State","État")}<select value={status} onChange={e=>{setStatus(e.target.value);setPage(0);}}><option value="">{tr("Working here","En poste")}</option>{Object.entries(STAFF_STATUS).filter(([k])=>k!=="TERMINATED"||mayRead("hrStaff")).map(([k,v])=><option key={k} value={k}>{tr(v.l[0],v.l[1])}</option>)}</select></label>
    <span className="cx-count tnum" role="status">{found.length} / {inTab.length}</span></div>
   {shown.length?<Table cols={cols} rows={shown.map(p=>({key:p.id,cells:[
     <span key="w" className="cx-who"><span className="cx-av" aria-hidden="true">{initials(p)}</span><span><Link className="lnk" href={HR_PATH.file(p.id)}>{p.name}</Link><small className="tnum">{p.staffId}</small></span></span>,
     <span key="j">{jobTitle(p.job,lang)||"—"}{post(p)&&<small>{post(p)}</small>}</span>,nameOf(p),...(phones?[<span key="t" className="tnum">{phones.get(p.id)??"—"}</span>]:[]),<span key="s">{doing(p)}</span>,
     <Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} href={HR_PATH.file(p.id)}/>]}))}/>
    :<Empty>{words||status?tr("Nobody matches.","Personne ne correspond."):active===ALL?tr("No staff recorded yet. Human Resources adds them.","Aucun personnel enregistré pour l’instant. Les Ressources humaines l’ajoutent."):tr("Nobody works in this department yet.","Personne ne travaille encore dans ce service.")}</Empty>}
   {pages>1&&<div className="cx-pages"><Btn icon={ChevronLeft} label={tr("Previous","Précédent")} disabled={at===0} onClick={()=>setPage(at-1)}/><span role="status">{at+1} / {pages}</span><Btn icon={ChevronRight} label={tr("Next","Suivant")} disabled={at+1>=pages} onClick={()=>setPage(at+1)}/></div>}
   <ListTools><Btn icon={Download} label={tr("Export","Exporter")} disabled={!found.length} onClick={()=>exportCsv("staff"+(active===ALL?"":"-"+active),[[tr("Staff ID","Matricule"),...cols.slice(0,phones?4:3),tr("State","État")],
     ...found.map(p=>[p.staffId,p.name,jobTitle(p.job,lang),nameOf(p),...(phones?[phones.get(p.id)??""]:[]),statusWord(p.status)])])}/></ListTools>
  </TabPanel></Card>;
}
