"use client";
/** "My work" (home) and "Waiting for me" of every drawn HR role (9-hr.html: home() and queuePage()). */
import {CalendarPlus,History,Inbox,LogIn,Play,Search} from "lucide-react";
import {useRouter} from "next/navigation";
import {useEffect,useMemo,useState} from "react";
import {leaveFigure} from "../../../lib/hr/hire-date";
import {call} from "../../../lib/hr/client";
import {leaveWords} from "../../../lib/hr/leave-words";
import {readMyWorkday} from "../../../lib/hr/my-workday";
import {AREAS,ROLE_TITLE,col,listed,pick,statusOf} from "../../../lib/hr/people/model";
import {COLLECTIONS,type Collection} from "../../../lib/hr/people/catalogue";
import {HR_PATH} from "../../../lib/hr/people/routes";
import {EXPIRY_FALLBACK_DAYS,isConnected,loadActivity,loadExpiring,loadStaffPage,setExpiryWindow,type Expiring as ExpiringCounts,type StaffRow} from "../../../lib/hr/people/source";
import {useFacilityNumber} from "../../../lib/settings/use-facility-codes";
import {DwCard,DwChips,DwEmpty,DwHead,DwKv,DwTable,DwWho} from "../dw/Dw";
import {activityLine,type Activity} from "../../../lib/hr/people/activity";
import {homeTime,facilityToday,useFacilityProfile} from "../../../lib/facility-profile";
import {M24} from "../ui";
import {Bars,Btn,Kpi,Kpis,NotConnected,Pill,Timeline} from "./blocks";
import {createSpec} from "./forms";
import {usePeople} from "./Frame";
import {useMayRead} from "../../../lib/app-shell/viewer-access";
import {icon} from "./icons";
import {AccountRequestsCard} from "./AccountRequests";
import {LeaderDecisions} from "./LeaderDecisions";
import {DecisionsCard,MyRequestsCard} from "./Decisions";
import {useOrg,useWaiting,fmtDate,type Waiting} from "./lists";

export const RESUME_KEY="hrp:resume";
export const rememberResume=(href:string,label:string)=>{try{sessionStorage.setItem(RESUME_KEY,JSON.stringify({href,label}));}catch{/* private mode */}};

function WaitingTable({items,limit}:{items:Waiting[];limit?:number}){
 const {t,lang}=usePeople();const router=useRouter();
 const shown=limit?items.slice(0,limit):items;
 const cols=[t("Reference","Référence"),t("Employee or record","Employé ou fiche"),t("What","Objet"),t("Status","Statut"),""];
 return <DwTable cols={cols} keys={shown.map(x=>x.c.key+x.r.id)} label={t("Waiting for me","En attente pour moi")}
  rows={shown.map(({c,r})=>{const st=statusOf(c,r.status);return [<b key="r">{r.ref}</b>,
   r.staffName?<DwWho key="w" name={r.staffName} sub={r.staffNo} onOpen={r.staffId?()=>router.push(HR_PATH.file(r.staffId!)):undefined}/>:<b key="w">{r.ref}</b>,
   <span key="c">{pick(c.one,lang)}<small>{fmtDate(r.createdAt,lang)}</small></span>,
   <Pill key="s" tone={st.tone}>{st.l[lang==="fr"?1:0]}</Pill>,
   <Btn key="b" label={t("Review","Examiner")} icon={icon("Eye")} href={HR_PATH.record(c.key,r.id)}/>];})}/>;
}

function UnconnectedLists({role}:{role:ReturnType<typeof usePeople>["role"]}){
 const {t,lang}=usePeople();
 const list=COLLECTIONS.filter(c=>!isConnected(c.key)&&listed(c,role));
 if(!list.length)return null;
 return <details className="cx-card">
  <summary>{t(`${list.length} lists you can see are not connected to a service yet`,`${list.length} listes visibles ne sont pas encore reliées à un service`)}</summary>
  <p className="fnote">{t("Each is drawn in full and opens with its form; no rows are shown and nothing can be saved until the HR service serves it.","Chacune est dessinée en entier et s’ouvre avec son formulaire ; aucune ligne n’est montrée et rien ne s’enregistre tant que le service RH ne la sert pas.")}</p>
  <p>{list.map((c,i)=><span key={c.key}>{i>0&&" · "}<a className="lnk" href={HR_PATH.list(c.key)}>{pick(c.title,lang)}</a></span>)}</p>
 </details>;
}

/** "Latest activity": for Human Resources only, so nothing is asked for another job. */
function ActivityCard(){
 const {t,lang,caps}=usePeople();
 const hr=caps.can(M24.staffManage)===true||caps.can(M24.staffApprove)===true;
 const [read,setRead]=useState<Activity[]|"failed"|"denied"|null>(null);
 useEffect(()=>{if(!hr)return;const c=new AbortController();
  void loadActivity(c.signal).then(r=>{if(!c.signal.aborted)setRead(r.ok?r.data.items:r.kind==="forbidden"?"denied":"failed");});
  return()=>c.abort();},[hr]);
 return <DwCard title={t("Latest activity","Activité récente")}>{caps.phase==="loading"||hr&&read===null?<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>
  :!hr||read==="denied"?<p className="fnote">{t("Only Human Resources sees the latest activity.","Seules les ressources humaines voient l’activité récente.")}</p>
  :read==="failed"||read===null?<p className="fnote" role="alert">{t("The latest activity did not answer. Open the page again.","L’activité récente n’a pas répondu. Rouvrez la page.")}</p>
  :read.length?<Timeline items={read.map(x=>activityLine(x,lang==="fr",at=>homeTime(at),k=>{const c=col(k);return c?pick(c.one,lang):undefined;}))}/>
  :<DwEmpty>{t("Nothing yet.","Rien pour l’instant.")}</DwEmpty>}</DwCard>;
}

export function WorkHome(){
 const p=usePeople();const {t,lang,role,caps}=p;
 const router=useRouter();
 const w=useWaiting(role,caps.phase!=="loading");
 const org=useOrg(),zone=useFacilityProfile().timeZone??null;
 const [me,setMe]=useState<{name?:string}|null>(null);
 const [staff,setStaff]=useState<{rows:StaffRow[];total:number}|null>(null);
 const [leave,setLeave]=useState<{leaveType:string;balance:string}[]|"unlinked"|"failed"|null>(null);
 const [staffFailed,setStaffFailed]=useState<"denied"|"failed"|null>(null);
 const [day,setDay]=useState<{attendance?:{startsAt:string;endsAt:string|null}[]}|null>(null);
 const [resume,setResume]=useState<{href:string;label:string}|null>(null);
 const mine=role==="self"||role==="health";
 const seesStaff=useMayRead("hrStaff"); // the end dates are read with the right to the staff files only
 useEffect(()=>{
  const c=new AbortController();
  void call<any>("GET","me/profile",{signal:c.signal}).then(r=>{if(r.ok&&!c.signal.aborted)setMe({name:r.data?.givenName??r.data?.displayName});});
  void readMyWorkday<any>(c.signal).then(r=>{if(r.ok&&!c.signal.aborted)setDay(r.data);});
  if(mine)void call<any>("GET","me/leave",{signal:c.signal}).then(r=>{if(!c.signal.aborted)setLeave(!r.ok?"failed":r.data?.linked===false?"unlinked":r.data?.balances??[]);});
  else void loadStaffPage({page:0,size:100},c.signal).then(r=>{if(c.signal.aborted)return;if(r.ok)setStaff({rows:r.data.items,total:r.data.total});else setStaffFailed(r.kind==="forbidden"?"denied":"failed");});
  try{const x=sessionStorage.getItem(RESUME_KEY);if(x)setResume(JSON.parse(x));}catch{/* none */}
  return()=>c.abort();
 },[mine]);
 const byArea=useMemo(()=>AREAS.map(a=>[a,w.items.filter(x=>a.keys.includes(x.c.key)).length] as const).filter(x=>x[1]),[w.items]);
 const byDept=useMemo(()=>{
  const m=new Map<string,number>();
  for(const s of staff?.rows??[])if(s.status!=="TERMINATED")m.set(s.departmentCode,(m.get(s.departmentCode)??0)+1);
  return [...m].map(([k,v])=>[org?.departments.find(d=>d.code===k)?.name??k,v] as [string,number]).sort((a,b)=>b[1]-a[1]);
 },[staff,org]);
 const today=new Date(facilityToday(zone)+"T12:00:00Z").toLocaleDateString(lang==="fr"?"fr-FR":"en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"UTC"});
 const env={lang,t,role,openForm:p.openForm,say:p.say};
 const first=w.items[0];
 const clock=day?.attendance?.[0];
 return <>
   <h1 className="visually-hidden">{t("My work","Mon travail")}</h1>
  <div className="hero"><div className="greet"><span>{t("Welcome back,","Bon retour,")}</span><b>{me?.name??pick(ROLE_TITLE[role],lang)}</b><span>{pick(ROLE_TITLE[role],lang)} · {today}</span></div>
   <Btn kind="p" label={t("Take next","Suivant à traiter")} icon={Play} disabled={!first} title={w.phase==="loading"?t("Loading…","Chargement…"):t("Nothing is waiting","Rien en attente")} onClick={()=>first&&router.push(HR_PATH.record(first.c.key,first.r.id))}/>
   {mine?<Btn label={t("Request leave","Demander un congé")} icon={CalendarPlus} onClick={()=>p.openForm(createSpec(col("leave")!,env))}/>
    :<Btn label={t("Find staff","Trouver un employé")} icon={Search} href={HR_PATH.staff}/>}
   <Btn label={t("Resume","Reprendre")} icon={History} disabled={!resume} title={t("Nothing to resume","Rien à reprendre")} href={resume?.href}/>
  </div>
  <Kpis>{(byArea.length?byArea:[[AREAS[4],0] as const]).slice(0,4).map(([a,n])=>
   <Kpi key={a.id} icon={a.icon} label={pick(a.title,lang)} value={n} sub={t("waiting for me","en attente pour moi")} tone={n?"warn":"ok"} href={HR_PATH.area(a.id)}/>)}</Kpis>
  <div className="home2">
   <div>
    <AccountRequestsCard/>
    <DwCard title={t("Waiting for me","En attente pour moi")}>
     {w.phase==="loading"?<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>:
      w.items.length?<><WaitingTable items={w.items} limit={8}/>{w.items.length>8&&<Btn label={`${t("View all","Tout voir")} (${w.items.length})`} icon={Inbox} href={HR_PATH.waiting}/>}</>:
      <DwEmpty>{t("Nothing is waiting for you.","Rien ne vous attend.")}</DwEmpty>}
     <Unread lists={w.failed} again={w.reload}/>
     {w.notAllowed>0&&<p className="fnote">{notAllowedWords(t,w.notAllowed)}</p>}
     {w.unconnected>0&&<NotConnected reason={t(`${w.unconnected} of your lists have no service yet, so their waiting items are not counted.`,`${w.unconnected} de vos listes n’ont pas encore de service : leurs éléments en attente ne sont pas comptés.`)}/>}
    </DwCard>
    {mine?<MyRequestsCard/>:<DecisionsCard/>}
    <ActivityCard/>
   </div>
   <div>
    {seesStaff&&<ExpiringCard t={t}/>}
    {mine?<DwCard title={t("My leave balance","Mon solde de congés")}>{leave==="unlinked"?<p className="fnote">{t("Your account is not linked to a staff record yet. Human Resources links it.","Votre compte n’est pas encore associé à un dossier du personnel. Les ressources humaines l’associent.")}</p>
     :leave==="failed"?<p className="fnote" role="alert">{t("Your leave balance did not answer. Open the page again.","Votre solde de congés n’a pas répondu. Rouvrez la page.")}</p>:leave?(leave.length?<DwKv rows={leave.map(b=>[leaveWords(b.leaveType,lang),leaveFigure(b.balance,lang==="fr")] as [string,string])}/>:<DwEmpty>{t("No balance recorded.","Aucun solde enregistré.")}</DwEmpty>):<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>}</DwCard>
     :<DwCard title={t("Staff by department","Personnel par service")}>{staff?(byDept.length?<><Bars rows={byDept}/>{staff.total>staff.rows.length&&<p className="fnote">{t(`The first ${staff.rows.length} of ${staff.total} are counted.`,`Les ${staff.rows.length} premiers sur ${staff.total} sont comptés.`)}</p>}</>:<DwEmpty>{t("No staff to count.","Aucun employé à compter.")}</DwEmpty>)
      :staffFailed?<p className="fnote" role={staffFailed==="failed"?"alert":undefined}>{staffFailed==="denied"?t("Your job does not show the list of staff.","Votre poste n’affiche pas la liste du personnel."):t("The list of staff did not answer. Open the page again.","La liste du personnel n’a pas répondu. Rouvrez la page.")}</p>:<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>}</DwCard>}
    <DwCard title={t("My attendance today","Ma présence du jour")}>
     <DwKv rows={[[t("Clocked in","Arrivée"),clock?homeTime(clock.startsAt,{part:"time"}):"—"],[t("Clocked out","Départ"),clock?.endsAt?homeTime(clock.endsAt,{part:"time"}):"—"]]}/>
     <Btn label={clock&&!clock.endsAt?t("Clock out","Pointer le départ"):t("Clock in","Pointer l’arrivée")} icon={LogIn} disabled title={t("Not connected: clocking is done by the gate scan, not from this page.","Non connecté : le pointage se fait au scan de la porte, pas depuis cette page.")}/>
    </DwCard>
   </div>
  </div>
  <UnconnectedLists role={role}/>
 </>;
}

/** Lists another person of the hospital decides: said apart, because they did not fail. */
/** The lists that did not answer, by name, and a button that reads them again. */
function Unread({lists,again}:{lists:Collection[];again:()=>void}){
 const {t,lang}=usePeople();
 return lists.length?<p className="fnote" role="alert">{t("Did not answer: ","Sans réponse : ")}{lists.map(c=>pick(c.title,lang)).join(", ")}. <button type="button" className="lnk" onClick={again}>{t("Try again","Réessayer")}</button></p>:null;
}
const notAllowedWords=(t:(en:string,fr:string)=>string,n:number)=>n===1?t("1 list is not open to your job; other people decide it.","1 liste n’est pas ouverte à votre poste ; d’autres personnes la traitent."):t(`${n} lists are not open to your job; other people decide them.`,`${n} listes ne sont pas ouvertes à votre poste ; d’autres personnes les traitent.`);

export function WaitingPage(){
 const {t,lang,role,caps}=usePeople();
 const w=useWaiting(role,caps.phase!=="loading");
 const [kind,setKind]=useState("All");
 const kinds=useMemo(()=>[...new Set(w.items.map(x=>x.c.key))],[w.items]);
 const shown=w.items.filter(x=>kind==="All"||x.c.key===kind),listed=useMemo(()=>new Set(w.items.map(x=>x.r.id)),[w.items]);
 return <>
  <DwHead title={t("Waiting for me","En attente pour moi")} sub={t("Oldest first.","Les plus anciens d’abord.")} icon={icon("Inbox")}/>
  <AccountRequestsCard/>
  {w.phase==="ready"&&<LeaderDecisions listed={listed}/>}
  <div className="cx-card">
   {kinds.length>0&&<DwChips label={t("Kind of work","Type de travail")} value={kind} onChange={setKind} chips={[{key:"All",label:t("All","Tous"),count:w.items.length},...kinds.map(k=>({key:k,label:pick(col(k)!.title,lang),count:w.items.filter(x=>x.c.key===k).length}))]}/>}
   {w.phase==="loading"?<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>:shown.length?<WaitingTable items={shown}/>:<DwEmpty>{t("Nothing is waiting for you.","Rien ne vous attend.")}</DwEmpty>}
  </div>
  <Unread lists={w.failed} again={w.reload}/>
  {w.notAllowed>0&&<p className="fnote">{notAllowedWords(t,w.notAllowed)}</p>}
  {w.unconnected>0&&<NotConnected reason={t(`${w.unconnected} lists you can see have no service yet; their waiting items are not counted.`,`${w.unconnected} listes visibles n’ont pas encore de service ; leurs éléments en attente ne sont pas comptés.`)}/>}
  <UnconnectedLists role={role}/>
 </>;
}

/** Contracts ending and licences expiring within the hospital's window (facility setting hr_expiry_warning_days; 90 only while it is read). */
function ExpiringCard({t}:{t:(en:string,fr:string)=>string}){
 const setting=useFacilityNumber("/api/hr/proxy/facility-settings","hr_expiry_warning_days");
 const days=setting??EXPIRY_FALLBACK_DAYS;
 const [d,setD]=useState<{phase:"loading"}|{phase:"failed";denied?:boolean}|{phase:"ready";x:ExpiringCounts}>({phase:"loading"});
 useEffect(()=>{if(setting!==null)setExpiryWindow(setting);},[setting]);
 // Read again only when the hospital's window differs from the one already counted.
 useEffect(()=>{const ctl=new AbortController();setD({phase:"loading"});
  void loadExpiring(days,ctl.signal).then(r=>{if(!ctl.signal.aborted)setD(r.ok?{phase:"ready",x:r.data}:{phase:"failed",denied:r.kind==="forbidden"});}).catch(()=>{if(!ctl.signal.aborted)setD({phase:"failed"});});
  return()=>ctl.abort();},[days]);
 return <DwCard title={t("Expiring soon","Échéances proches")}>
  {d.phase==="loading"?<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>:
   d.phase==="failed"?<p className="fnote" role={d.denied?undefined:"alert"}>{d.denied?t("Your job does not show the end dates.","Votre poste n’affiche pas les échéances."):t("The end dates did not answer. Open the page again.","Les échéances n’ont pas répondu. Rouvrez la page.")}</p>:
   <DwKv rows={[[t(`Contracts ending within ${days} days`,`Contrats se terminant sous ${days} jours`),String(d.x.contracts)],[t(`Licences expiring within ${days} days`,`Autorisations expirant sous ${days} jours`),String(d.x.credentials)]]}/>}
 </DwCard>;
}
