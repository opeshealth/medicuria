"use client";
/**
 * What the staff file shows of a person's work, from the records of the HR service (GET staff/{id}/work) and the counts of the task service:
 * the overview's figures and week strip, the timetable of a month, the clock records and the weekly summary with its print. Read only. Every
 * figure is counted by a service; a part that was refused or not read is said in words, never shown as zero.
 */
import {CalendarDays,ChevronLeft,ChevronRight,Printer} from "lucide-react";
import {useEffect,useMemo,useState,type ReactNode} from "react";
import {DateInput} from "../../ui/DateInput";
import {facilityToday,useFacilityProfile} from "../../../lib/facility-profile";
import type {Failure} from "../../../lib/hr/client";
import {call} from "../../../lib/hr/client";
import {leaveWords} from "../../../lib/hr/leave-words";
import {accountState,jobName,jobState,readAccounts,type StaffAccount} from "../../../lib/identity-and-access/staff-accounts";
import {addDays,clockOf,dayOf,hoursOf,leaveOn,loadStaffWork,loadTaskTotals,mondayOf,monthOf,nextExpiry,serviceYears,shiftsOn,weekDays,type StaffWork,type TaskRead,type WorkShift} from "../../../lib/hr/people/staff-work";
import {DwCard,DwEmpty,DwKv,DwNote,DwPill,DwTable} from "../dw/Dw";
import {Btn,Kpi,Kpis,Row} from "./blocks";
import {usePeople} from "./Frame";
import {fmtDate} from "./lists";
import styles from "./people.module.css";
import {departmentName} from "../../../lib/service-names";

type Read<T>={phase:"loading"}|{phase:"ready";data:T}|{phase:"failed";failure:Failure};
export type WorkRead=Read<StaffWork>;
type T=(en:string,fr:string)=>string;

/** One reading of a person's work; the days are part of its identity, so another week never shows the last one's figures. */
export function useStaffWork(staffId:string,from:string,to:string,on=true):WorkRead{
 const key=[staffId,from,to].join("|");
 const [st,setSt]=useState<{key:string;read:WorkRead}>({key:"",read:{phase:"loading"}});
 useEffect(()=>{
  if(!on||!from)return;
  const c=new AbortController();
  void loadStaffWork(staffId,from,to,c.signal).then(r=>{if(!c.signal.aborted)setSt({key,read:r.ok?{phase:"ready",data:r.data}:{phase:"failed",failure:r}});});
  return()=>c.abort();
 },[key,on]);// eslint-disable-line react-hooks/exhaustive-deps
 return st.key===key?st.read:{phase:"loading"};
}
const Waiting=()=>{const {t}=usePeople();return <p className="fnote" role="status">{t("Loading…","Chargement…")}</p>;};
export function WorkUnread({failure}:{failure:Failure}){
 const {t}=usePeople();
 return failure.kind==="forbidden"?<p className="fnote">{t("Shown to Human Resources, the administrator, the director and the head of the person’s own department.","Visible pour les ressources humaines, l’administrateur, le directeur et le chef du service de la personne.")}</p>
  :<DwNote tone="warn">{t("The shifts and clock records could not be read.","Les gardes et les pointages n’ont pas pu être lus.")}</DwNote>;
}
const span=(s:WorkShift,zone:string)=>`${clockOf(s.startsAt,zone)}–${clockOf(s.endsAt,zone)}`;
const weekday=(day:string,lang:string)=>new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{timeZone:"UTC",weekday:"short",day:"numeric",month:"short"}).format(new Date(day+"T00:00:00Z"));
const leaveStatus=(t:T,s:string)=>s==="APPROVED"?t("Approved","Approuvé"):t("Waiting","En attente");
/** How the person came to a shift, from the clock records; nothing when the reader may not see them. */
function arrival(t:T,s:WorkShift,w:StaffWork){
 if(w.attendance===null)return "—";
 if(s.arrivedAt)return clockOf(s.arrivedAt,w.timeZone)+(s.minutesLate?" · "+t(`${s.minutesLate} min after the start`,`${s.minutesLate} min après le début`):"");
 return s.withoutClockRecord?t("No clock record","Aucun pointage"):t("Not yet","Pas encore");
}

// ------------------------------------------------------------------ overview
/** Days read for the overview: this week and what follows, in one reading (the service accepts 45 days). */
const AHEAD=41;
export const overviewDays=(today:string)=>{const from=mondayOf(today);return {from,to:addDays(from,AHEAD)};};
export function OverviewFigures({read,hireDate,hireDateKnown,credentials}:{read:WorkRead;hireDate:string;hireDateKnown?:boolean;credentials:any[]}){
 const {t,lang}=usePeople();
 useFacilityProfile();
 const today=facilityToday(),w=read.phase==="ready"?read.data:null;
 const unread=read.phase==="loading"?"…":"—",why=read.phase==="failed"?(read.failure.kind==="forbidden"?t("Not shown to your job","Non affiché pour votre poste"):t("Could not be read","Lecture impossible")):undefined;
 const now=w?shiftsOn(w,today):[],away=w?leaveOn(w,today):null,leave=w?.leave.filter(l=>l.toDate>=today)??[];
 const paper=nextExpiry(credentials),years=serviceYears(hireDate,hireDateKnown,today);
 return <Kpis>
  <Kpi icon="CalendarClock" label={t("Shift today","Garde du jour")} value={!w?unread:away?t("On leave","En congé"):now.length?now.map(s=>span(s,w.timeZone)).join(", "):t("None planned","Aucune prévue")}
   sub={why??(now.length?now.map(s=>s.shiftCode+" · "+departmentName(s.departmentName,lang)).join(", "):undefined)}/>
  <Kpi icon="Umbrella" label={t("Leave, next 6 weeks","Congés, 6 prochaines semaines")} value={w?leave.length:unread} sub={why??(leave[0]?`${leaveWords(leave[0].leaveType,lang)} · ${fmtDate(leave[0].fromDate,lang)} · ${leaveStatus(t,leave[0].status)}`:undefined)}/>
  <Kpi icon="Award" label={t("Licence ends","Fin de l’autorisation")} value={paper?fmtDate(paper.expiresOn,lang):"—"} tone={paper&&paper.expiresOn<today?"urg":undefined}
   sub={paper?(paper.expiresOn<today?t("Past its end date","Date de fin passée"):String(paper.title??"")):t("No end date recorded","Aucune date de fin enregistrée")}/>
  <Kpi icon="Briefcase" label={t("Years of service","Ancienneté (ans)")} value={years??"—"}
   sub={hireDateKnown===false?t("Hire date to be confirmed by Human Resources","Date d’embauche à confirmer par les ressources humaines"):undefined}/>
 </Kpis>;
}
/** The seven days of a week, one line a day on a phone and seven columns on a desktop. */
export function WeekStrip({work,monday}:{work:StaffWork;monday:string}){
 const {t,lang}=usePeople();const today=facilityToday();
 return <ul className={styles.week} aria-label={t("Week of the roster","Semaine du planning")}>{weekDays(monday).map(day=>{
  const shifts=shiftsOn(work,day),away=leaveOn(work,day);
  return <li key={day} aria-current={day===today?"date":undefined}><small>{weekday(day,lang)}{day===today?" · "+t("today","aujourd’hui"):""}</small>
   {away&&<DwPill tone="warn">{t("Leave","Congé")}</DwPill>}
   {shifts.map(s=><b key={s.id}>{span(s,work.timeZone)}<small>{s.shiftCode}</small></b>)}
   {!away&&!shifts.length&&<span>{t("No shift","Pas de garde")}</span>}</li>;})}</ul>;
}
export function WeekCard({read,fallback,extra}:{read:WorkRead;fallback:ReactNode;extra?:ReactNode}){
 const {t}=usePeople();
 return <DwCard title={t("This week’s roster","Planning de la semaine")}>{read.phase==="loading"?<Waiting/>:read.phase==="failed"?fallback:<WeekStrip work={read.data} monday={mondayOf(facilityToday())}/>}{extra}</DwCard>;
}

// ------------------------------------------------------------------ timetable and clock records of a month
function useMonth(){
 useFacilityProfile();
 const [n,setN]=useState(0);const today=facilityToday();
 const {from,to}=useMemo(()=>monthOf(today,n),[today,n]);
 return {from,to,setN};
}
function MonthBar({from,setN}:{from:string;setN:(f:(n:number)=>number)=>void}){
 const {t,lang}=usePeople();
 return <Row><Btn label={t("Previous month","Mois précédent")} icon={ChevronLeft} onClick={()=>setN(n=>n-1)}/>
  <b role="status">{new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{timeZone:"UTC",month:"long",year:"numeric"}).format(new Date(from+"T00:00:00Z"))}</b>
  <Btn label={t("Next month","Mois suivant")} icon={ChevronRight} onClick={()=>setN(n=>n+1)}/></Row>;
}
function ShiftTable({w}:{w:StaffWork}){
 const {t,lang}=usePeople();
 return w.shifts.length?<DwTable label={t("Shifts","Gardes")} cols={[t("Date","Date"),t("Shift","Garde"),t("Hours","Heures"),t("Department","Service"),t("Arrived","Arrivée")]} keys={w.shifts.map(s=>s.id)}
  rows={w.shifts.map(s=>[fmtDate(dayOf(s.startsAt,w.timeZone),lang),s.shiftCode+(s.overtime?" · "+t("overtime","heures sup."):""),span(s,w.timeZone),departmentName(s.departmentName,lang),arrival(t,s,w)])}/>
  :<DwEmpty>{t("No shift in the published rosters for this period.","Aucune garde dans les plannings publiés pour cette période.")}</DwEmpty>;
}
export function MonthRoster({staffId,fallback}:{staffId:string;fallback:ReactNode}){
 const {t}=usePeople();const {from,to,setN}=useMonth();const read=useStaffWork(staffId,from,to);
 return <DwCard title={t("Month","Mois")}><MonthBar from={from} setN={setN}/>
  {read.phase==="loading"?<Waiting/>:read.phase==="failed"?fallback:<><p className="fnote">{t("Planned","Prévu")}: {read.data.totals.shiftsPlanned} · {hoursOf(read.data.totals.minutesPlanned)}</p><ShiftTable w={read.data}/></>}</DwCard>;
}
function ClockTable({w}:{w:StaffWork}){
 const {t,lang}=usePeople();
 return w.attendance?.length?<DwTable label={t("Clock records","Pointages")} cols={[t("Date","Date"),t("In","Arrivée"),t("Out","Départ"),t("Status","Statut")]} keys={w.attendance.map(a=>a.id)}
  rows={w.attendance.map(a=>[fmtDate(a.workDate,lang),clockOf(a.clockIn,w.timeZone),a.clockOut?clockOf(a.clockOut,w.timeZone):t("Not clocked out","Sortie non pointée"),
   ({CAPTURED:t("Recorded","Enregistré"),DISPUTED:t("Disputed","Contesté"),CORRECTED:t("Corrected","Corrigé"),APPROVED:t("Approved","Approuvé"),ON_SITE:t("In the hospital","Présent")} as Record<string,string>)[a.status]??a.status])}/>
  :<DwEmpty>{t("No clock record in this period.","Aucun pointage pour cette période.")}</DwEmpty>;
}
function Clocked({w}:{w:StaffWork}){
 const {t}=usePeople(),x=w.totals;
 return <Kpis><Kpi icon="Clock" label={t("Hours worked","Heures travaillées")} value={hoursOf(x.minutesWorked)} sub={x.clockRecordsOpen?t(`${x.clockRecordsOpen} without a clock-out, not counted`,`${x.clockRecordsOpen} sans sortie pointée, non comptés`):undefined}/>
  <Kpi icon="UserCheck" label={t("Arrived after the start","Arrivées après le début")} value={x.lateArrivals??"—"} tone={x.lateArrivals?"warn":undefined}/>
  <Kpi icon="CalendarClock" label={t("Shifts without a clock record","Gardes sans pointage")} value={x.shiftsWithoutClockRecord??"—"} tone={x.shiftsWithoutClockRecord?"warn":undefined}/>
  <Kpi icon="ClipboardList" label={t("Absences on file","Absences au dossier")} value={x.absencesRecorded??"—"}/></Kpis>;
}
/** Clock records of a month for a job that may read this person but not the hospital's whole attendance list. */
export function MonthClock({staffId}:{staffId:string}){
 const {t}=usePeople();const {from,to,setN}=useMonth();const read=useStaffWork(staffId,from,to);
 return <DwCard title={t("Attendance of the month","Présences du mois")}><MonthBar from={from} setN={setN}/>
  {read.phase==="loading"?<Waiting/>:read.phase==="failed"?<WorkUnread failure={read.failure}/>:read.data.attendance===null?<p className="fnote">{t("Clock records are kept by Human Resources: your job does not show them.","Les pointages sont gardés par les ressources humaines : votre poste ne les affiche pas.")}</p>
   :<><Clocked w={read.data}/><ClockTable w={read.data}/></>}</DwCard>;
}

// ------------------------------------------------------------------ weekly summary
/** The task line of the summary: figures, or why there are none. */
function taskRows(t:T,w:StaffWork,tasks:TaskRead|null):[string,string][]{
 const label=t("Tasks","Tâches");
 if(!tasks)return [[label,t("Loading…","Chargement…")]];
 if(!tasks.ok)return [[label,tasks.kind==="forbidden"||tasks.kind==="unauthorized"?t("Shown to the director and the administrator only","Visibles seulement pour le directeur et l’administrateur"):t("Could not be read","Lecture impossible")]];
 const x=tasks.data;
 return [[t("Tasks given this week","Tâches confiées cette semaine"),String(x.assigned)],[t("Tasks done this week","Tâches faites cette semaine"),String(x.done)],[t("Tasks recorded as not done","Tâches notées non faites"),String(x.notDone)],
  [t("Tasks open now","Tâches ouvertes maintenant"),x.openNow+(x.lateNow?" · "+t(`${x.lateNow} late`,`${x.lateNow} en retard`):"")],
  ...(w.accountLinked?[]:[[t("Note","Remarque"),t("No sign-in account linked yet: only department tasks are counted","Aucun compte de connexion relié : seules les tâches de service sont comptées")] as [string,string]])];
}
export function WeeklySummary({staffId,name,staffNo,job,department}:{staffId:string;name:string;staffNo:string;job:string;department:string}){
 const p=usePeople();const {t,lang}=p;
 useFacilityProfile();
 const thisWeek=mondayOf(facilityToday());
 const [picked,setPicked]=useState<string|null>(null);const monday=picked??thisWeek,sunday=addDays(monday,6);
 const read=useStaffWork(staffId,monday,sunday),w=read.phase==="ready"?read.data:null;
 const [tasks,setTasks]=useState<{of:StaffWork;read:TaskRead}|null>(null);
 useEffect(()=>{
  if(!w)return;
  const c=new AbortController();
  void loadTaskTotals(staffId,w,c.signal).then(r=>{if(!c.signal.aborted)setTasks({of:w,read:r});});
  return()=>c.abort();
 },[staffId,w]);
 const taskRead=w&&tasks?.of===w?tasks.read:null;
 const title=t("Weekly summary from records","Résumé de la semaine d’après les enregistrements"),period=`${fmtDate(monday,lang)} – ${fmtDate(sunday,lang)}`;
 const kept=t("Kept by Human Resources","Gardé par les ressources humaines");
 const rows=(x:StaffWork):[string,string][]=>{const n=x.totals,seen=x.attendance!==null;return [
  [t("Shifts planned","Gardes prévues"),`${n.shiftsPlanned} · ${hoursOf(n.minutesPlanned)}`],
  [t("Hours worked","Heures travaillées"),seen?hoursOf(n.minutesWorked)+(n.clockRecordsOpen?" · "+t(`${n.clockRecordsOpen} without a clock-out, not counted`,`${n.clockRecordsOpen} sans sortie pointée, non comptés`):""):kept],
  [t("Arrived after the start","Arrivées après le début"),seen?String(n.lateArrivals):kept],
  [t("Shifts without a clock record","Gardes sans pointage"),seen?String(n.shiftsWithoutClockRecord):kept],
  [t("Absences on file","Absences au dossier"),x.absences?(x.absences.map(a=>`${fmtDate(a.date,lang)} (${({LATE:t("late","retard"),ABS:t("absent","absent"),ABANDON:t("left the post","abandon de poste")} as Record<string,string>)[a.kind]??a.kind})`).join(", ")||"0"):kept],
  [t("Days of approved leave","Jours de congé approuvé"),String(n.leaveDays)],...taskRows(t,x,taskRead)];};
 const print=()=>w&&p.openPreview({name:title,no:`WK-${staffNo}-${monday}`,title:title.toLocaleUpperCase(lang),body:<>
  <p>{name} · {staffNo}<br/>{job} · {department}<br/>{t("Week","Semaine")}: {period}</p>
  <table><tbody>{rows(w).map(r=><tr key={r[0]}><th scope="row">{r[0]}</th><td>{r[1]}</td></tr>)}</tbody></table>
  <table><thead><tr><th>{t("Date","Date")}</th><th>{t("Shift","Garde")}</th><th>{t("Hours","Heures")}</th><th>{t("Arrived","Arrivée")}</th></tr></thead>
   <tbody>{w.shifts.map(s=><tr key={s.id}><td>{fmtDate(dayOf(s.startsAt,w.timeZone),lang)}</td><td>{s.shiftCode}</td><td>{span(s,w.timeZone)}</td><td>{arrival(t,s,w)}</td></tr>)}</tbody></table>
  <p>{t("Counted from the roster, the clock records, the leave and the tasks in Medicuria. It is not a report written by the person.","Compté d’après le planning, les pointages, les congés et les tâches dans Medicuria. Ce n’est pas un rapport rédigé par la personne.")}</p></>});
 return <>
  <DwCard title={title}>
   <p className="fnote">{t("Counted from the roster, the clock records, the leave and the tasks. It is not a report written by the person.","Compté d’après le planning, les pointages, les congés et les tâches. Ce n’est pas un rapport rédigé par la personne.")}</p>
   <Row><Btn label={t("Previous week","Semaine précédente")} icon={ChevronLeft} onClick={()=>setPicked(addDays(monday,-7))}/>
    <label className="fsel">{t("Week of","Semaine du")}<DateInput type="date" value={monday} onChange={e=>{if(/^\d{4}-\d{2}-\d{2}$/.test(e.target.value))setPicked(mondayOf(e.target.value));}}/></label>
    <Btn label={t("Next week","Semaine suivante")} icon={ChevronRight} onClick={()=>setPicked(addDays(monday,7))}/>
    {monday!==thisWeek&&<Btn label={t("This week","Cette semaine")} icon={CalendarDays} onClick={()=>setPicked(null)}/>}
    <Btn kind="p" label={t("Print","Imprimer")} icon={Printer} onClick={print} disabled={!w||!taskRead} title={t("Nothing to print yet","Rien à imprimer pour l’instant")}/></Row>
   <p role="status"><b>{period}</b></p>
   {read.phase==="loading"?<Waiting/>:read.phase==="failed"?<WorkUnread failure={read.failure}/>:<><WeekStrip work={read.data} monday={monday}/><DwKv rows={rows(read.data)}/></>}
  </DwCard>
  {w&&<DwCard title={t("Shifts of the week","Gardes de la semaine")}><ShiftTable w={w}/></DwCard>}
  {w?.attendance&&<DwCard title={t("Clock records of the week","Pointages de la semaine")}><ClockTable w={w}/></DwCard>}
 </>;
}

// ------------------------------------------------------------------ department, onboarding, account
type Head={id:string;code:string;headName?:string|null;headCurrent?:boolean;assistantName?:string|null;assistantCurrent?:boolean};
type Onboarding={status:string;startDate?:string;identityCard?:boolean;diploma?:boolean;medical?:boolean;badge?:boolean;induction?:boolean};
export function PlaceOfWork({staffId,departmentCode,department,points}:{staffId:string;departmentCode:string;department:string;points:string[]|null}){
 const {t,lang}=usePeople();
 const [heads,setHeads]=useState<Read<{items:Head[]}>>({phase:"loading"}),[start,setStart]=useState<Read<Onboarding>>({phase:"loading"});
 useEffect(()=>{
  const c=new AbortController();
  void call<{items:Head[]}>("GET","departments/heads",{signal:c.signal}).then(r=>{if(!c.signal.aborted)setHeads(r.ok?{phase:"ready",data:r.data}:{phase:"failed",failure:r});});
  void call<Onboarding>("GET",`staff/${encodeURIComponent(staffId)}/onboarding`,{signal:c.signal}).then(r=>{if(!c.signal.aborted)setStart(r.ok?{phase:"ready",data:r.data}:{phase:"failed",failure:r});});
  return()=>c.abort();
 },[staffId]);
 const say=(s:Read<unknown>)=>s.phase==="loading"?"…":t("Could not be read","Lecture impossible"),nobody=t("Nobody named","Personne de désigné");
 const d=heads.phase==="ready"?heads.data.items.find(x=>x.code===departmentCode):undefined;
 const o=start.phase==="ready"?start.data:null;
 const parts:[boolean|undefined,string][]=o?[[o.identityCard,t("identity card","carte d’identité")],[o.diploma,t("diploma","diplôme")],[o.medical,t("medical visit","visite médicale")],[o.badge,"badge"],[o.induction,t("induction","accueil")]]:[];
 const open=parts.filter(x=>!x[0]).map(x=>x[1]).join(", ");
 return <DwCard title={t("Place of work and onboarding","Lieu de travail et intégration")}><DwKv rows={[[t("Department","Service"),department],
  [t("Head of department","Chef de service"),heads.phase!=="ready"?say(heads):d?.headCurrent&&d.headName?d.headName:nobody],
  [t("Assistant head","Adjoint du chef"),heads.phase!=="ready"?say(heads):d?.assistantCurrent&&d.assistantName?d.assistantName:nobody],
  [t("Consultation points","Points de consultation"),points===null?t("Not shown or not recorded","Non affichés ou non renseignés"):points.join(", ")||t("None recorded","Aucun renseigné")],
  [t("Onboarding","Intégration"),!o?say(start):o.status==="NONE"?t("No checklist recorded","Aucune liste enregistrée"):o.status==="DONE"?t("Finished","Terminée"):open?t("Still open: ","Encore à faire : ")+open:t("Ready, waiting for approval","Prête, en attente d’approbation")+(o.startDate?" · "+fmtDate(o.startDate,lang):"")]]}/></DwCard>;
}
/** The sign-in account with exactly this staff ID, as the identity service answers it to an administrator or Human Resources. */
export function AccountCard({staffNo}:{staffNo:string}){
 const {t,lang}=usePeople();
 const [st,setSt]=useState<{phase:"loading"|"refused"|"failed"}|{phase:"ready";account:StaffAccount|null;whole:boolean}>({phase:"loading"});
 useEffect(()=>{
  let live=true;
  void readAccounts().then(r=>{if(live)setSt(r.ok?{phase:"ready",account:r.data.accounts.find(a=>a.staff_id===staffNo)??null,whole:r.data.accounts.length<r.data.limit}:{phase:r.status===403||r.status===401?"refused":"failed"});});
  return()=>{live=false;};
 },[staffNo]);
 const a=st.phase==="ready"?st.account:null;
 return <DwCard title={t("Sign-in account and jobs","Compte de connexion et postes")}>{st.phase==="loading"?<Waiting/>
  :st.phase==="refused"?<p className="fnote">{t("Shown to the administrator and Human Resources.","Visible pour l’administrateur et les ressources humaines.")}</p>
  :st.phase==="failed"?<DwNote tone="warn">{t("The account could not be read.","Le compte n’a pas pu être lu.")}</DwNote>
  :!a?<DwEmpty>{st.phase==="ready"&&!st.whole?t("Not among the accounts listed; the list is not complete.","Pas parmi les comptes listés ; la liste n’est pas complète."):t("No sign-in account with this staff ID.","Aucun compte de connexion avec ce matricule.")}</DwEmpty>
  :<><DwKv rows={[[t("Account","Compte"),<DwPill key="s" tone={accountState(lang,a.state).tone}>{accountState(lang,a.state).text}</DwPill>],[t("Sign-in","Connexion"),a.sign_in_locked?t("Locked","Verrouillée"):t("Not locked","Non verrouillée")],
    [t("Prepared by","Préparé par"),a.created_by_name||"—"],[t("Decided by","Décidé par"),a.decided_by_name||"—"]]}/>
   {a.jobs.length?<DwTable label={t("Jobs","Postes")} cols={[t("Job","Poste"),t("Head of department","Chef de service"),t("Status","Statut")]} keys={a.jobs.map(j=>j.assignment_id)}
    rows={a.jobs.map(j=>[jobName(j,lang),j.department_head?t("Yes","Oui"):"—",<DwPill key="s" tone={jobState(lang,j.status).tone}>{jobState(lang,j.status).text}</DwPill>])}/>:<DwEmpty>{t("No job on this account.","Aucun poste sur ce compte.")}</DwEmpty>}</>}</DwCard>;
}
