"use client";
/**
 * "My department": the page of the head (or assistant head) of any department, whatever that person's job is. On duty today, the results, the staff, the
 * roster of the week, leave and swaps, and the tasks of the department (kept by the clinical service, shown by its own list). The HR service answers for the caller's own department only and decides every command; the page shows its reasons.
 */
import {ArrowLeftRight,Boxes,Building2,ChartColumn,CalendarDays,CalendarPlus,Check,ChevronLeft,ChevronRight,ClipboardList,Copy,History,ListChecks,Pencil,Plus,Send,Trash2,Users,UserCheck,X,type LucideIcon} from "lucide-react";
import Link from "next/link";
import {useCallback,useContext,useEffect,useState,type ReactNode} from "react";
import {ViewerAccess} from "../../../lib/app-shell/viewer-access";
import {call,weekDates,type Failure,type Page,type Result} from "../../../lib/hr/client";
import {enumLabel,safetyLabel} from "../../../lib/hr/i18n";
import {leaveWords} from "../../../lib/hr/leave-words";
import {ledDepartments,rosterDays,rosterOfWeek,weekLines,type MyDepartment as Dept,type MyDepartments,type RosterRow,type ShiftRow} from "../../../lib/hr/my-department";
import {facilityDayOf,facilityToday,showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {DwCard,DwChips,DwEmpty,DwField,DwHead,DwKv,DwNote,DwRow,DwSelect,DwTable,DwTools,DwWho} from "../dw/Dw";
import {Btn,Pill,PrintTable} from "./blocks";
import {DepartmentTasks} from "../../nursing/DepartmentTasks";
import {DepartmentResults} from "./DepartmentResults";
import {refusalWords} from "./DepartmentRoleFields";
import {usePeople} from "./Frame";
import {fmtDate} from "./lists";
import {STAFF_STATUS} from "./StaffRegister";
import styles from "./people.module.css";
import {departmentName,jobTitle} from "../../../lib/service-names";

type StaffItem={id:string;staffNumber:string;signInId?:string|null;givenName:string;familyName:string;jobTitle:string|null;status:string;hasAccount:boolean;onLeaveToday:boolean;role:"HEAD"|"ASSISTANT"|"MEMBER"};
type DutyItem={shiftId:string;staffNumber:string;signInId?:string|null;displayName:string;role:string;shiftCode:string;startsAt:string;endsAt:string;state:string};
type Roster=RosterRow&{shifts:ShiftRow[]};
type Leave={id:string;departmentId:string;staffNumber:string;givenName:string|null;familyName:string;leaveType:string;fromDate:string;toDate:string;days:string|number;status:string;version:number;canDecide?:boolean};
type Swap={id:string;departmentId:string;rosterStatus:string;reason:string;version:number;givenName:string;familyName:string;colleagueGivenName:string;colleagueFamilyName:string;colleagueAcceptedAt:string|null;startsAt:string;endsAt:string};
type Check={ok:boolean;problems:string[];vacancies:number;cover?:{day:string;templateCode:string;onDuty:number;minimum:number}[]};
type Loaded<T>={phase:"loading"|"ready"|"failed";data?:T;failure?:Failure;reload:()=>void};

/** One read, asked again after every saved change (`reload`). The last answer stays on the page while the next one is read. */
function useAnswer<T>(load:(s:AbortSignal)=>Promise<Result<T>>,key:string):Loaded<T>{
 const [st,setSt]=useState<{key:string;phase:"loading"|"ready"|"failed";data?:T;failure?:Failure}>({key,phase:"loading"});
 const [tick,setTick]=useState(0);
 const reload=useCallback(()=>setTick(n=>n+1),[]);
 useEffect(()=>{
  const c=new AbortController();
  void load(c.signal).then(r=>{if(!c.signal.aborted)setSt(r.ok?{key,phase:"ready",data:r.data}:{key,phase:"failed",failure:r});});
  return()=>c.abort();
 },[key,tick]);// eslint-disable-line react-hooks/exhaustive-deps
 // an answer for another department or week is never shown under this one
 return st.key===key?{...st,reload}:{phase:"loading",reload};
}
function Answer<T>({d,children}:{d:Loaded<T>;children:(data:T)=>ReactNode}){
 const {t,lang}=usePeople();
 if(d.phase==="failed"&&d.failure)return <div className={`${styles.banner} ${styles.warn}`} role="alert"><b>{refusalWords(lang,d.failure)}</b> <button type="button" className="lnk" onClick={d.reload}>{t("Try again","Réessayer")}</button></div>;
 return d.data===undefined?<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>:<>{children(d.data)}</>;
}
/** One command at a time, its refusal shown where it was given. */
function useCommand(){
 const {lang}=usePeople();
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 const run=useCallback(async(send:()=>Promise<Result<unknown>>,done:()=>void)=>{
  setBusy(true);setError("");
  const r=await send();setBusy(false);
  if(r.ok)done();else setError(refusalWords(lang,r));
 },[lang]);
 return {busy,run,clear:()=>setError(""),error:error?<p className={styles.err} role="alert">{error}</p>:null};
}
const hours=(a:string,b:string)=>`${showTime(a).split(" ").pop()} → ${showTime(b).split(" ").pop()}`;

type Tab="duty"|"results"|"staff"|"roster"|"requests"|"tasks";
export function MyDepartment(){
 const {t,lang}=usePeople();
 const seesLog=useContext(ViewerAccess)?.["M34.activity"]==="available";
 // The stock of the department and its requests to the stores (owner, 28 December 2026): offered unless stores is switched off or outside this job. The service decides.
 const stores=useContext(ViewerAccess)?.M22,holdsStock=stores!=="off"&&stores!=="role";
 useFacilityProfile();
 const mine=useAnswer<MyDepartments>(s=>call("GET","me/departments",{signal:s}),"mine");
 const [picked,setPicked]=useState("");const [tab,setTab]=useState<Tab>("duty");
 const led=ledDepartments(mine.data);
 const d=led.find(x=>x.id===picked)??led[0];
 const nobody=t("nobody named","personne n’est nommé");
 const tabs:[Tab,LucideIcon,string][]=[["duty",UserCheck,t("On duty","En service")],["results",ChartColumn,t("Results","Résultats")],["staff",Users,t("Staff","Personnel")],["roster",CalendarDays,t("Roster","Planning")],["requests",ArrowLeftRight,t("Leave and swaps","Congés et échanges")],["tasks",ClipboardList,t("Tasks","Tâches")]];
 return <>
  <DwHead icon={Building2} title={d?departmentName(d.name,lang):t("My department","Mon service")} sub={d?d.role==="HEAD"?t("You are the head of this department.","Vous êtes le chef de ce service."):d.actingHead?t("You are the assistant head and stand in for the head, who is away.","Vous êtes l’adjoint et remplacez le chef, absent."):t("You are the assistant head of this department.","Vous êtes l’adjoint au chef de ce service."):t("For the head and the assistant head of a department.","Pour le chef et l’adjoint d’un service.")}
   acts={led.length>1&&d?<DwSelect label={t("Department","Service")} value={d.id} onChange={setPicked}>{led.map(x=><option key={x.id} value={x.id}>{departmentName(x.name,lang)}</option>)}</DwSelect>:undefined}/>
  <Answer d={mine}>{()=>!d?<DwEmpty>{t("You are not the head or the assistant head of a department.","Vous n’êtes ni chef ni adjoint d’un service.")}</DwEmpty>:<>
   <DwCard><DwKv rows={[[t("Head","Chef"),(d.head?.name??(d.head?t("Name not shown","Nom non affiché"):nobody))+(d.headAway?" · "+t("away","absent"):"")],[t("Assistant head","Adjoint"),d.assistant?.name??(d.assistant?t("Name not shown","Nom non affiché"):nobody)]]}/></DwCard>
   {seesLog&&<DwCard title={t("Activity log","Journal d’activité")}><p>{t("What the staff of your department did: sign-ins, records opened, orders, medicines and stock.","Ce que le personnel de votre service a fait : connexions, dossiers ouverts, demandes, médicaments et stock.")}</p><Link className="button-secondary" href="/workforce/activity-log" data-my-department-activity=""><History aria-hidden="true"/>{t("Open the activity log","Ouvrir le journal d’activité")}</Link></DwCard>}
   {holdsStock&&<DwCard title={t("Department stock","Stock du service")}><p>{t("What your department holds, medicines and the other things it needs, its stock book, and the requests to the stores for the department.","Ce que votre service détient, médicaments et autres fournitures, son livre de stock, et les demandes au magasin pour le service.")}</p><DwTools><Link className="button-primary" href="/workforce/stock-requests/new" data-my-department-request=""><Plus aria-hidden="true"/>{t("Request for the department","Demande pour le service")}</Link><Link className="button-secondary" href="/workforce/stock-requests/department-stock" data-my-department-stock=""><Boxes aria-hidden="true"/>{t("Open the department stock","Ouvrir le stock du service")}</Link></DwTools></DwCard>}
   <div className="ptabs" role="tablist" aria-label={t("My department","Mon service")}>{tabs.map(([k,I,l])=><button key={k} type="button" role="tab" aria-selected={tab===k} onClick={()=>setTab(k)}><I aria-hidden="true"/><span>{l}</span></button>)}</div>
   <div className="stack" role="tabpanel" key={d.id+tab}>{tab==="duty"?<OnDuty d={d}/>:tab==="results"?<DepartmentResults d={d}/>:tab==="staff"?<StaffTab d={d}/>:tab==="roster"?<RosterTab d={d}/>:tab==="requests"?<Requests d={d}/>:<DwCard label={t("Tasks","Tâches")}><DepartmentTasks departmentId={d.id}/></DwCard>}</div>
  </>}</Answer>
 </>;
}

function OnDuty({d}:{d:Dept}){
 const {t,lang}=usePeople();
 const list=useAnswer<{date:string;items:DutyItem[]}>(s=>call("GET","rosters/shifts",{signal:s,query:{unit:d.code}}),"duty"+d.id);
 const state=(k:string):["g"|"w"|"i"|"n"|"r",string]=>k==="CLOCKED_IN"?["g",t("At work","Au travail")]:k==="ON_LEAVE"?["w",t("On leave","En congé")]:k==="FINISHED"?["n",t("Finished","Terminé")]:k==="UPCOMING"?["i",t("Later today","Plus tard")]:["w",t("Expected, not clocked in","Attendu, pas pointé")];
 return <Answer d={list}>{x=><DwCard title={t("On duty today","En service aujourd’hui")+" · "+fmtDate(x.date,lang)} extra={<PrintTable name={t("On duty","En service")} no={departmentName(d.name,lang)+" · "+fmtDate(x.date,lang)} tables={[{cols:[t("Staff ID","Matricule"),t("Employee","Employé"),t("Job","Poste"),t("Shift","Vacation"),t("Hours","Horaires"),t("Status","Statut")],
   rows:x.items.map(i=>[i.signInId??i.staffNumber,i.displayName,jobTitle(i.role,lang),i.shiftCode,hours(i.startsAt,i.endsAt),state(i.state)[1]])}]}/>}>
  {x.items.length?<DwTable label={t("On duty today","En service aujourd’hui")} cols={[t("Employee","Employé"),t("Shift","Vacation"),t("Hours","Horaires"),t("Status","Statut")]} keys={x.items.map(i=>i.shiftId)}
   rows={x.items.map(i=>{const [tone,word]=state(i.state);return [<DwWho key="w" name={i.displayName} sub={`${jobTitle(i.role,lang)} · ${i.signInId??i.staffNumber}`}/>,i.shiftCode,hours(i.startsAt,i.endsAt),<Pill key="s" tone={tone}>{word}</Pill>];})}/>
   :<DwEmpty>{t("No published shift today. Only an approved roster is shown here.","Aucune vacation publiée aujourd’hui. Seul un planning approuvé s’affiche ici.")}</DwEmpty>}</DwCard>}</Answer>;
}

const loadStaff=(id:string)=>(s:AbortSignal)=>call<{items:StaffItem[]}>("GET",`departments/${id}/staff`,{signal:s});
function StaffTab({d}:{d:Dept}){
 const {t,lang}=usePeople();
 const list=useAnswer(loadStaff(d.id),"staff"+d.id);
 return <Answer d={list}>{x=><DwCard title={t("Staff of the department","Personnel du service")+" · "+x.items.length} extra={<PrintTable name={t("Staff of the department","Personnel du service")} no={departmentName(d.name,lang)} tables={[{cols:[t("Staff ID","Matricule"),t("Employee","Employé"),t("Job","Poste"),t("Role in the department","Rôle dans le service"),t("Status","Statut")],
   rows:x.items.map(i=>[i.signInId??i.staffNumber,`${i.givenName} ${i.familyName}`,jobTitle(i.jobTitle,lang)??"—",i.role==="HEAD"?t("Head of department","Chef de service"):i.role==="ASSISTANT"?t("Assistant head","Adjoint"):t("Member","Membre"),
    [STAFF_STATUS[i.status]?.l[lang==="fr"?1:0]??i.status,i.onLeaveToday&&t("On leave today","En congé aujourd’hui")].filter(Boolean).join(", ")])}]} note={t(`Total: ${x.items.length}`,`Total : ${x.items.length}`)}/>}>
  {x.items.length?<DwTable label={t("Staff of the department","Personnel du service")} cols={[t("Employee","Employé"),t("Job","Poste"),t("Role in the department","Rôle dans le service"),t("Status","Statut")]} keys={x.items.map(i=>i.id)}
   rows={x.items.map(i=>[<DwWho key="w" name={`${i.givenName} ${i.familyName}`} sub={i.signInId??i.staffNumber}/>,jobTitle(i.jobTitle,lang)??"—",i.role==="HEAD"?t("Head of department","Chef de service"):i.role==="ASSISTANT"?t("Assistant head","Adjoint"):t("Member","Membre"),
    <span key="s"><Pill tone={STAFF_STATUS[i.status]?.tone??"n"}>{STAFF_STATUS[i.status]?.l[lang==="fr"?1:0]??i.status}</Pill> {i.onLeaveToday&&<Pill tone="w">{t("On leave today","En congé aujourd’hui")}</Pill>} {!i.hasAccount&&<Pill tone="n">{t("No sign-in account","Sans compte de connexion")}</Pill>}</span>])}/>
   :<DwEmpty>{t("Nobody in this department yet.","Personne dans ce service pour l’instant.")}</DwEmpty>}</DwCard>}</Answer>;
}

/** The roster of the head's own department, one week at a time: prepare it, fill it and send it for approval. */
function RosterTab({d}:{d:Dept}){
 const {t,lang,say}=usePeople();
 const [offset,setOffset]=useState(0);
 const week=weekDates(facilityToday(),offset);
 const from=week[0]??"",to=week[6]??"";
 const list=useAnswer<Page<RosterRow>>(s=>call("GET","rosters",{signal:s,query:{departmentId:d.id,size:100}}),"rosters"+d.id);
 const row=list.data?rosterOfWeek(list.data.items,d.id,week):null;
 const detail=useAnswer<Roster|null>(s=>row?call("GET",`rosters/${row.id}`,{signal:s}):Promise.resolve({ok:true,status:200,data:null}),`roster|${row?.id}`);
 const staff=useAnswer(loadStaff(d.id),"staff"+d.id);
 const cmd=useCommand();
 const [check,setCheck]=useState<Check|null>(null);const [sending,setSending]=useState(false);const [out,setOut]=useState<ShiftRow|null>(null);
 const changed=(words:string)=>()=>{say(words);setCheck(null);setSending(false);setOut(null);detail.reload();list.reload();};
 const move=(n:number)=>{setOffset(n);setCheck(null);setSending(false);setOut(null);cmd.clear();};
 const r=detail.data;
 const draft=r?.status==="DRAFT"&&d.canPrepareRoster;
 const step=(path:string,words:string)=>void cmd.run(()=>call("POST",`rosters/${r!.id}/${path}`,{body:{expectedVersion:r!.version}}),changed(words));
 const people=(staff.data?.items??[]).filter(x=>x.status!=="TERMINATED").map(x=>({id:x.id,name:`${x.givenName} ${x.familyName}`,sub:jobTitle(x.jobTitle,lang)??x.signInId??x.staffNumber}));
 const dayName=(day:string)=>new Date(day+"T12:00:00Z").toLocaleDateString(lang==="fr"?"fr-FR":"en-GB",{weekday:"short",day:"2-digit",month:"2-digit",timeZone:"UTC"});
 const rosterState=r?r.status==="REJECTED"?t("Returned","Renvoyé"):r.status==="SUBMITTED"?t("Waiting for approval","En attente d’approbation"):enumLabel(lang,"roster",r.status):"";
 return <DwCard title={`${t("Week","Semaine")} ${fmtDate(from,lang)} → ${fmtDate(to,lang)}`} extra={r?<Pill tone={r.status==="PUBLISHED"?"g":r.status==="REJECTED"?"r":r.status==="SUBMITTED"?"w":"i"}>{rosterState}</Pill>:undefined}>
  <DwTools><Btn label={t("Previous week","Semaine précédente")} icon={ChevronLeft} onClick={()=>move(offset-1)}/>{offset!==0&&<Btn label={t("This week","Cette semaine")} icon={CalendarDays} onClick={()=>move(0)}/>}<Btn label={t("Next week","Semaine suivante")} icon={ChevronRight} onClick={()=>move(offset+1)}/>
   {r&&<PrintTable label={t("Print the roster","Imprimer le planning")} name={t("Roster of the week","Planning de la semaine")} no={`${departmentName(d.name,lang)} · ${fmtDate(from,lang)} → ${fmtDate(to,lang)} · ${rosterState}`}
    tables={[{cols:[t("Employee","Employé"),...week.map(dayName)],rows:weekLines(people,r.shifts,week,facilityDayOf).map(l=>[l.person?.name??t("Nobody yet","Personne encore"),...l.days.map(c=>c.map(s=>`${s.templateCode} ${hours(s.startsAt,s.endsAt)}`).join(", ")||"—")])}]}
    note={staff.failure?t("The staff list could not be read; only people with a shift are shown.","La liste du personnel n’a pas pu être lue ; seules les personnes avec une vacation s’affichent."):undefined}/>}</DwTools>
  {!d.canPrepareRoster&&<DwNote>{t("The head prepares the roster. In this hospital the assistant prepares it only while the head is away.","Le chef prépare le planning. Dans cet hôpital, l’adjoint ne le prépare que pendant l’absence du chef.")}</DwNote>}
  {cmd.error}
  <Answer d={list}>{()=>!row?<><DwEmpty>{t("No roster for this week.","Aucun planning pour cette semaine.")}</DwEmpty>
   {d.canPrepareRoster&&<DwRow><Btn kind="p" label={t("Prepare this week","Préparer cette semaine")} icon={CalendarPlus} disabled={cmd.busy} onClick={()=>void cmd.run(()=>call("POST","rosters",{body:{departmentId:d.id,periodStart:from,periodEnd:to}}),changed(t("The draft is open.","Le brouillon est ouvert.")))}/></DwRow>}</>
   :<Answer d={detail}>{()=>r?<>
    {r.status==="REJECTED"&&<DwNote tone="warn"><b>{t("Returned: ","Renvoyé : ")}</b>{r.reviewNote??t("no reason recorded","aucun motif enregistré")}</DwNote>}
    {r.status==="SUBMITTED"&&<DwNote>{t("Sent for approval. It cannot be changed until it is approved or returned.","Envoyé pour approbation. Il ne peut pas être modifié avant d’être approuvé ou renvoyé.")}</DwNote>}
    {d.canPrepareRoster&&<DwTools>
     {draft&&<><Btn label={t("Copy last week","Copier la semaine précédente")} icon={Copy} disabled={cmd.busy} onClick={()=>step("copy-last-week",t("Last week is copied.","La semaine précédente est copiée."))}/>
      <Btn label={t("Check","Vérifier")} icon={ListChecks} disabled={cmd.busy} onClick={()=>void cmd.run(async()=>{const x=await call<Check>("GET",`rosters/${r.id}/check`);if(x.ok)setCheck(x.data);return x;},()=>{})}/>
      <Btn kind="p" label={t("Send for approval","Envoyer pour approbation")} icon={Send} disabled={cmd.busy||!r.shifts.length} title={t("Add a shift first.","Ajoutez d’abord une vacation.")} onClick={()=>setSending(true)}/></>}
     {(r.status==="REJECTED"||r.status==="PUBLISHED")&&<Btn kind={r.status==="REJECTED"?"p":"s"} label={r.status==="REJECTED"?t("Correct the roster","Corriger le planning"):t("Change the roster","Modifier le planning")} icon={Pencil} disabled={cmd.busy} onClick={()=>step("revise",t("A new draft is open.","Un nouveau brouillon est ouvert."))}/>}
    </DwTools>}
    {sending&&draft&&<DwNote tone="warn"><p>{t("Send this week for approval? You cannot change it while it waits, and you cannot approve it yourself.","Envoyer cette semaine pour approbation ? Vous ne pourrez pas la modifier en attendant, ni l’approuver vous-même.")}</p>
     <DwRow><Btn kind="p" label={t("Send","Envoyer")} icon={Send} disabled={cmd.busy} onClick={()=>step("submit",t("Sent for approval.","Envoyé pour approbation."))}/><Btn label={t("Cancel","Annuler")} icon={X} onClick={()=>setSending(false)}/></DwRow></DwNote>}
    {check&&<DwNote tone={check.ok?"ok":"warn"}><div><b>{check.ok?t("No conflict.","Aucun conflit."):t("To correct","À corriger")}</b> {t("Shifts nobody has: ","Vacations sans personne : ")}{check.vacancies}
     {!!check.problems.length&&<ul className={styles.lines}>{[...new Set(check.problems.map(p=>safetyLabel(lang,p.split(":")[0]??p)))].map(p=><li key={p}>{p}</li>)}</ul>}
     {!!check.cover?.length&&<ul className={styles.lines}>{check.cover.map(c=><li key={c.day+c.templateCode}>{fmtDate(c.day,lang)} · {c.templateCode}: {c.onDuty} / {c.minimum}</li>)}</ul>}</div></DwNote>}
    {out&&draft&&<DwNote tone="warn"><p>{t("Remove this shift? ","Retirer cette vacation ? ")}<b>{out.templateCode}</b> · {fmtDate(facilityDayOf(out.startsAt)??"",lang)} · {people.find(p=>p.id===out.staffId)?.name??out.familyName??t("nobody yet","personne encore")}</p>
     <DwRow><Btn kind="p" label={t("Remove","Retirer")} icon={Trash2} disabled={cmd.busy} onClick={()=>void cmd.run(()=>call("POST",`shifts/${out.id}/remove`,{body:{}}),changed(t("The shift is removed.","La vacation est retirée.")))}/><Btn label={t("Cancel","Annuler")} icon={X} onClick={()=>setOut(null)}/></DwRow></DwNote>}
    {draft&&<AddShift key={r.id} roster={r} week={week} dayName={dayName} people={(staff.data?.items??[]).filter(x=>x.status==="ACTIVE").map(x=>({id:x.id,name:`${x.givenName} ${x.familyName}`}))} onAdded={changed(t("The shift is added.","La vacation est ajoutée."))}/>}
    {staff.failure&&<p className={styles.err} role="alert">{t("The staff list could not be read; only people with a shift are shown.","La liste du personnel n’a pas pu être lue ; seules les personnes avec une vacation s’affichent.")}</p>}
    <DwTable label={t("Roster of the week","Planning de la semaine")} cols={[t("Employee","Employé"),...week.map(dayName)]} keys={weekLines(people,r.shifts,week,facilityDayOf).map(l=>l.key)}
     rows={weekLines(people,r.shifts,week,facilityDayOf).map(l=>[l.person?<DwWho key="w" name={l.person.name} sub={l.person.sub}/>:<Pill key="v" tone="w">{t("Nobody yet","Personne encore")}</Pill>,
      ...l.days.map((c,i)=><span key={i}>{c.length?c.map(s=>draft?<button key={s.id} type="button" className="button-secondary b" title={hours(s.startsAt,s.endsAt)} aria-label={`${t("Remove","Retirer")} ${s.templateCode} ${dayName(week[i]!)} ${l.person?.name??""}`} onClick={()=>setOut(s)}><span>{s.templateCode}</span><X aria-hidden="true"/></button>
       :<span key={s.id} title={hours(s.startsAt,s.endsAt)}><Pill tone="i">{s.templateCode}</Pill></span>):"—"}</span>)])}/>
   </>:null}</Answer>}</Answer>
 </DwCard>;
}

function AddShift({roster,week,dayName,people,onAdded}:{roster:Roster;week:string[];dayName:(d:string)=>string;people:{id:string;name:string}[];onAdded:()=>void}){
 const {t}=usePeople();
 const days=rosterDays(roster,week);
 const tpl=useAnswer<{id:string;code:string;startTime:string;retired?:boolean}[]>(s=>call("GET","shift-templates",{signal:s}),"templates");
 const [v,setV]=useState({staff:"",day:"",template:"",overtime:false});
 const cmd=useCommand();
 const ready=!!v.day&&!!v.template&&!!v.staff;
 return <form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();if(ready&&!cmd.busy)void cmd.run(()=>call("POST",`rosters/${roster.id}/shifts`,{body:{templateId:v.template,staffId:v.staff==="VACANT"?null:v.staff,date:v.day,overtime:v.overtime}}),onAdded);}} aria-label={t("Add a shift","Ajouter une vacation")}>
  <h3>{t("Add a shift","Ajouter une vacation")}</h3>
  <DwField required label={t("Employee","Employé")}><select value={v.staff} onChange={e=>setV({...v,staff:e.target.value})}><option value="">—</option>{people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}<option value="VACANT">{t("Nobody yet","Personne encore")}</option></select></DwField>
  <DwField required label={t("Day","Jour")}><select value={v.day} onChange={e=>setV({...v,day:e.target.value})}><option value="">—</option>{days.map(d=><option key={d} value={d}>{dayName(d)}</option>)}</select></DwField>
  <DwField required label={t("Shift","Vacation")} hint={tpl.phase==="failed"?t("The shifts could not be read.","Les vacations n’ont pas pu être lues."):tpl.data&&!tpl.data.some(x=>x.retired!==true)?t("No shift is defined yet. HR defines them on the weekly roster.","Aucune vacation n’est définie. Les RH les définissent dans le planning."):undefined}><select value={v.template} onChange={e=>setV({...v,template:e.target.value})}><option value="">—</option>{(tpl.data??[]).filter(x=>x.retired!==true).map(x=><option key={x.id} value={x.id}>{x.code} · {String(x.startTime).slice(0,5)}</option>)}</select></DwField>
  <label className={styles.confirm}><input type="checkbox" checked={v.overtime} onChange={e=>setV({...v,overtime:e.target.checked})}/> {t("This is overtime (a second person authorises it)","Heures supplémentaires (une seconde personne les autorise)")}</label>
  {cmd.error}
  <button type="submit" className="button-primary b" disabled={!ready||cmd.busy}><CalendarPlus aria-hidden="true"/><span>{t("Add shift","Ajouter")}</span></button>
 </form>;
}

/** Leave and swap requests of the department. The HR service says which the head may settle (canDecide), and never one's own. */
function Requests({d}:{d:Dept}){
 const {t,lang,say}=usePeople();
 const [status,setStatus]=useState("SUBMITTED");
 const leave=useAnswer<Page<Leave>>(s=>call("GET","leave-requests",{signal:s,query:{status,size:100}}),"leave"+status);
 const swaps=useAnswer<Page<Swap>>(s=>call("GET","roster-swaps",{signal:s,query:{status:"REQUESTED",size:100}}),"swaps");
 const cmd=useCommand();
 const [refusing,setRefusing]=useState<Swap|null>(null);const [note,setNote]=useState("");
 const answer=useCommand();const [no,setNo]=useState<Leave|null>(null);const [why,setWhy]=useState("");
 const settle=(x:Leave,approve:boolean)=>void answer.run(()=>call("POST",`leave-requests/${x.id}/decision`,{body:{expectedVersion:x.version,approve,note:approve?undefined:why.trim()}}),()=>{say(approve?t("The leave is approved.","Le congé est approuvé."):t("The leave is refused.","Le congé est refusé."));setNo(null);setWhy("");leave.reload();});
 const decide=(x:Swap,approve:boolean)=>void cmd.run(()=>call("POST",`roster-swaps/${x.id}/decision`,{body:{expectedVersion:x.version,approve,note:approve?undefined:note.trim()}}),()=>{say(approve?t("The swap is approved.","L’échange est approuvé."):t("The swap is refused.","L’échange est refusé."));setRefusing(null);setNote("");swaps.reload();});
 return <>
  <DwCard title={t("Leave","Congés")} extra={leave.data&&<PrintTable name={t("Leave","Congés")} no={departmentName(d.name,lang)+" · "+(status==="SUBMITTED"?t("Waiting","En attente"):t("Approved","Approuvés"))} tables={[{cols:[t("Staff ID","Matricule"),t("Employee","Employé"),t("Leave","Congé"),t("Dates","Dates"),t("Days","Jours")],
    rows:leave.data.items.filter(l=>l.departmentId===d.id).map(l=>[l.staffNumber,`${l.givenName??""} ${l.familyName}`.trim(),leaveWords(l.leaveType,lang),`${fmtDate(l.fromDate,lang)} → ${fmtDate(l.toDate,lang)}`,String(l.days)])}]}
    note={leave.data.total>leave.data.items.length?t("This list is not complete.","Cette liste n’est pas complète."):undefined}/>}>
   <DwChips label={t("Status","Statut")} value={status} onChange={setStatus} chips={[{key:"SUBMITTED",label:t("Waiting","En attente")},{key:"APPROVED",label:t("Approved","Approuvés")}]}/>
   <p className="fnote">{t("Approve or refuse what waits for you. Where there is no button, somebody else decides.","Approuvez ou refusez ce qui vous attend. Sans bouton, une autre personne décide.")}</p>
   {answer.error}
   <Answer d={leave}>{x=>{const rows=x.items.filter(l=>l.departmentId===d.id);return rows.length?<DwTable label={t("Leave","Congés")} cols={[t("Employee","Employé"),t("Leave","Congé"),t("Dates","Dates"),t("Days","Jours"),""]} keys={rows.map(l=>l.id)}
    rows={rows.map(l=>[<DwWho key="w" name={`${l.givenName??""} ${l.familyName}`.trim()} sub={l.staffNumber}/>,leaveWords(l.leaveType,lang),`${fmtDate(l.fromDate,lang)} → ${fmtDate(l.toDate,lang)}`,String(l.days),
     l.status==="SUBMITTED"&&l.canDecide?<DwRow key="a"><Btn kind="p" label={t("Approve","Approuver")} icon={Check} disabled={answer.busy} onClick={()=>settle(l,true)}/><Btn label={t("Refuse","Refuser")} icon={X} disabled={answer.busy} onClick={()=>{setNo(l);setWhy("");answer.clear();}}/></DwRow>:""])}/>:<DwEmpty>{t("No leave here.","Aucun congé ici.")}</DwEmpty>;}}</Answer>
   {no&&<form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();if(why.trim()&&!answer.busy)settle(no,false);}}>
    <DwField required label={`${t("Reason for refusing","Motif du refus")} · ${no.givenName??""} ${no.familyName}`}><input autoFocus maxLength={300} value={why} onChange={e=>setWhy(e.target.value)}/></DwField>
    <DwRow><button type="submit" className="button-primary b" disabled={!why.trim()||answer.busy}><X aria-hidden="true"/><span>{t("Refuse the leave","Refuser le congé")}</span></button><Btn label={t("Cancel","Annuler")} icon={X} onClick={()=>setNo(null)}/></DwRow></form>}</DwCard>
  <DwCard title={t("Swaps waiting","Échanges en attente")} extra={swaps.data&&<PrintTable name={t("Swaps waiting","Échanges en attente")} no={departmentName(d.name,lang)} tables={[{cols:[t("Date","Date"),t("Hours","Horaires"),t("From","De"),t("To","À"),t("Answer of the colleague","Réponse du collègue"),t("Reason","Motif")],
    rows:swaps.data.items.filter(s=>s.departmentId===d.id).map(s=>[fmtDate(facilityDayOf(s.startsAt)??"",lang),hours(s.startsAt,s.endsAt),`${s.givenName} ${s.familyName}`,`${s.colleagueGivenName} ${s.colleagueFamilyName}`,s.colleagueAcceptedAt?t("has accepted","a accepté"):t("has not answered","n’a pas répondu"),s.reason])}]}
    note={swaps.data.total>swaps.data.items.length?t("This list is not complete.","Cette liste n’est pas complète."):undefined}/>}>
   {cmd.error}
   {!d.canDecideSwaps&&<p className="fnote">{t("In this hospital the head decides swaps, or somebody else is chosen for it.","Dans cet hôpital, le chef décide des échanges, ou une autre personne est désignée.")}</p>}
   <Answer d={swaps}>{x=>{const rows=x.items.filter(s=>s.departmentId===d.id);return rows.length?<DwTable label={t("Swaps waiting","Échanges en attente")} cols={[t("Shift","Vacation"),t("From","De"),t("To","À"),t("Reason","Motif"),""]} keys={rows.map(s=>s.id)}
    rows={rows.map(s=>[<span key="d"><b>{fmtDate(facilityDayOf(s.startsAt)??"",lang)}</b><small>{hours(s.startsAt,s.endsAt)}</small></span>,`${s.givenName} ${s.familyName}`,<span key="c">{s.colleagueGivenName} {s.colleagueFamilyName}<small>{s.colleagueAcceptedAt?t("has accepted","a accepté"):t("has not answered","n’a pas répondu")}</small></span>,s.reason,
     d.canDecideSwaps?<DwRow key="a"><Btn kind="p" label={t("Approve","Approuver")} icon={Check} disabled={cmd.busy||s.rosterStatus!=="PUBLISHED"} title={t("The roster is not approved yet.","Le planning n’est pas encore approuvé.")} onClick={()=>decide(s,true)}/><Btn label={t("Refuse","Refuser")} icon={X} disabled={cmd.busy} onClick={()=>{setRefusing(s);setNote("");cmd.clear();}}/></DwRow>:"—"])}/>:<DwEmpty>{t("No swap is waiting.","Aucun échange en attente.")}</DwEmpty>;}}</Answer>
   {refusing&&<form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();if(note.trim()&&!cmd.busy)decide(refusing,false);}}>
    <DwField required label={`${t("Reason for refusing","Motif du refus")} · ${refusing.givenName} ${refusing.familyName}`}><input autoFocus maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/></DwField>
    <DwRow><button type="submit" className="button-primary b" disabled={!note.trim()||cmd.busy}><X aria-hidden="true"/><span>{t("Refuse the swap","Refuser l’échange")}</span></button><Btn label={t("Cancel","Annuler")} icon={X} onClick={()=>setRefusing(null)}/></DwRow></form>}
  </DwCard>
 </>;
}
