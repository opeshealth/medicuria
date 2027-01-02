"use client";
/** A person's staff file (9-hr.html, staffPage() with its 14 tabs, and the weekly summary, owner request of 22 December 2026). Real data where the HR service serves it; the rest is drawn in place with "Not connected". */
import {Building2,CalendarPlus,Camera,Check,DoorOpen,FolderOpen,Pause,Pencil,Plus,Printer,RotateCcw,X} from "lucide-react";
import {useRouter,useSearchParams} from "next/navigation";
import {useCallback,useEffect,useMemo,useState} from "react";
import {call,type Failure,type Result} from "../../../lib/hr/client";
import type {Collection,Role} from "../../../lib/hr/people/catalogue";
import {col,hasStaff,listed,pick,statusOf,type Lang} from "../../../lib/hr/people/model";
import {paperWord,staffTimeline} from "../../../lib/hr/people/staff-history";
import {enumLabel} from "../../../lib/hr/i18n";
import {leaveWords} from "../../../lib/hr/leave-words";
import {HR_PATH} from "../../../lib/hr/people/routes";
import {certificateRefusal,hireDateText,leaveFigure} from "../../../lib/hr/hire-date";
import {idOf,isConnected,loadAccountLink,loadPayFile,loadPersonAccount,loadPersonPay,loadPersonShifts,type PayFile,type PersonAccount,type PersonPay,type PersonShift} from "../../../lib/hr/people/source";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {payslipParts} from "../../../lib/hr/my-payslips";
import {showMoney} from "../../../lib/hr/client";
import {usePreview} from "../../drawn-support/DualPreview";
import {payslipDoc} from "../pay/docs";
import {documentName} from "../../../lib/identity-and-access/staff-accounts";
import {useMayRead} from "../../../lib/app-shell/viewer-access";
import {DwCard,DwEmpty,DwHead,DwKv,DwTable} from "../dw/Dw";
import {Btn,Crumb,Kpi,Kpis,NotConnected,Pill,Row,Timeline,Two} from "./blocks";
import {Entries} from "./entries";
import {DepartmentRoleDialog} from "./DepartmentRole";
import {EditStaffDetails} from "./EditStaffDetails";
import {RemoveStaffRecord} from "./RemoveStaffRecord";
import {picksLeft} from "../../../lib/identity-and-access/picks-left";
import {createSpec,mayCreate,editDetailsSpec,EXTRA_KINDS,extraSpec,type Env} from "./forms";
import {StaffLeaving,startLeavingSpec} from "./Leaving";
import {M24} from "../ui";
import {usePeople,type FormField,type FormSpec} from "./Frame";
import {icon} from "./icons";
import {IssuedStaffCard} from "./IssuedStaffCard";
import type {Contacts} from "../../profile/profile-ui";
import {initialsOf,StaffFace,StaffPhotoEditor,useStaffPhoto} from "../../profile/StaffPhoto";
import {cellValue,fmtDate,useOrg,useRows} from "./lists";
import {STAFF_STATUS} from "./StaffRegister";
import {AccountCard,MonthClock,MonthRoster,OverviewFigures,overviewDays,PlaceOfWork,useStaffWork,WeekCard,WeeklySummary,type WorkRead} from "./StaffWork";
import {facilityToday,useFacilityProfile,facilityDayOf,showTime} from "../../../lib/facility-profile";
import {rememberResume} from "./Home";
import {departmentName,jobTitle} from "../../../lib/service-names";

type Staff={id:string;staffId?:string|null;staffNumber:string;givenName:string;familyName:string;status:string;classification:string;departmentCode:string;positionTitle:string;hireDate:string;hireDateKnown?:boolean;terminationDate:string|null;version:number;privateShown?:boolean;identity?:Record<string,any>|null;grade?:{grade:string;since:string}|null;contracts?:any[];history?:any[];changes?:any[]};
type Profile={profile:Record<string,any>|null;credentials:any[]};
export const TABS:[string,string,string,string][]=[["overview","LayoutDashboard","Overview","Vue d’ensemble"],["personal","User","Personal and family","Personnel et famille"],["education","School","Education and skills","Études et compétences"],["work","Briefcase","Work and career","Poste et carrière"],["time","CalendarClock","Timetable and shifts","Horaires et gardes"],["week","ClipboardList","Weekly summary","Résumé de la semaine"],["attendance","Clock","Attendance","Présences"],["leave","Umbrella","Leave","Congés"],["pay","Banknote","Pay and benefits","Paie et avantages"],["training","Award","Training and appraisal","Formation et évaluation"],["conduct","Gavel","Conduct","Discipline"],["health","HeartPulse","Health and safety","Santé et sécurité"],["documents","Folder","Documents","Documents"],["access","KeyRound","Access and assets","Accès et matériel"],["history","History","Timeline","Chronologie"]];
export function tabsFor(role:Role,own:boolean):string[]{
 const all=TABS.map(x=>x[0]);
 if(own||role==="officer"||role==="manager"||role==="director")return all;
 if(role==="head")return ["overview","education","work","time","week","attendance","leave","training","history"];
 if(role==="payroll")return ["overview","work","attendance","leave","pay","history"];
 if(role==="health")return ["overview","health"];
 return [];
}

/** The hospital director reads the whole file and changes nothing in it, except in their own. The service refuses on its own rules as well. */
export const mayAdd=(role:Role,own:boolean)=>own||role!=="director";

function useLoaded<T>(path:string|null,deps:unknown[]){
 const [st,setSt]=useState<{phase:"loading"|"ready"|"failed";data?:T;failure?:Failure}>({phase:"loading"});
 useEffect(()=>{
  if(!path){setSt({phase:"failed"});return;}
  const c=new AbortController();setSt(s=>({...s,phase:"loading"}));
  void call<T>("GET",path,{signal:c.signal}).then((r:Result<T>)=>{if(c.signal.aborted)return;setSt(r.ok?{phase:"ready",data:r.data}:{phase:"failed",failure:r});});
  return()=>c.abort();
 },[path,...deps]);// eslint-disable-line react-hooks/exhaustive-deps
 return st;
}

function useAsync<T>(load:(signal:AbortSignal)=>Promise<Result<T>>,key:string){
 const [st,setSt]=useState<{phase:"loading"|"ready"|"failed";data?:T;failure?:Failure}>({phase:"loading"});
 useEffect(()=>{const c=new AbortController();setSt({phase:"loading"});
  void load(c.signal).then(r=>{if(c.signal.aborted)return;setSt(r.ok?{phase:"ready",data:r.data}:{phase:"failed",failure:r});});
  return()=>c.abort();},[key]);// eslint-disable-line react-hooks/exhaustive-deps
 return st;
}
const hhmm=(v:string)=>{const d=new Date(v);return Number.isNaN(d.getTime())?"—":showTime(d,{part:"time"});};
/** The person's shifts read from the latest rosters. days limits to the coming week; otherwise the month of today. */
function PersonShifts({staffId,span}:{staffId:string;span:"week"|"month"}){
 const {t,lang}=usePeople();
 const d=useAsync<PersonShift[]>(sig=>loadPersonShifts(staffId,sig),staffId);
 if(d.phase==="loading")return <p className="fnote" role="status">{t("Loading…","Chargement…")}</p>;
 if(d.phase==="failed")return <NotConnected reason={t("The rosters could not be read for this person (not allowed or not answered).","Les plannings n’ont pas pu être lus pour cette personne (non autorisé ou sans réponse).")}/>;
 // Hospital days, not this computer's: a night shift belongs to the day it starts on at the hospital.
 const today=facilityToday(),weekEnd=new Date(Date.parse(today+"T00:00:00Z")+7*86_400_000).toISOString().slice(0,10);
 const dayOf=(at:string)=>facilityDayOf(at)??at.slice(0,10);
 const list=(d.data??[]).filter(x=>{const day=dayOf(x.startsAt);return span==="week"?day>=today&&day<weekEnd:day.slice(0,7)===today.slice(0,7);});
 return list.length?<DwTable cols={[t("Date","Date"),t("Shift","Garde"),t("From","De"),t("To","À"),t("Overtime","Heures sup.")]} keys={list.map(x=>x.id)}
  rows={list.map(x=>[fmtDate(dayOf(x.startsAt),lang),x.template||"—",hhmm(x.startsAt),hhmm(x.endsAt),x.overtime?t("Yes","Oui"):"—"])}/>:<DwEmpty>{t("No shift in the published rosters for this period.","Aucune garde dans les plannings pour cette période.")}</DwEmpty>;
}
/** The state of a payment account in the words of its own list. */
const accountWord=(status:string,lang:Lang)=>pick(statusOf(col("accounts")!,status==="REQUESTED"?"SUBMITTED":status).l,lang);
/** The service refuses pay to every other job; the page says who sees it. */
const SEES_PAY=(t:(en:string,fr:string)=>string)=>t("Only Human Resources, payroll and the director see pay.","Seuls les ressources humaines, la paie et le directeur voient la paie.");
function PersonPayCard({staffId}:{staffId:string}){
 const {t,lang}=usePeople();
 const d=useAsync<PersonPay>(sig=>loadPersonPay(staffId,sig),staffId);
 if(d.phase==="loading")return <p className="fnote" role="status">{t("Loading…","Chargement…")}</p>;
 if(d.phase==="failed")return <NotConnected reason={d.failure?.kind==="forbidden"?SEES_PAY(t):t("The pay lines could not be read.","Les lignes de paie n’ont pas pu être lues.")}/>;
 const x=d.data;
 return x?<DwKv rows={[[t("Status","Statut"),enumLabel(lang,"run",x.runStatus)],[t("Gross","Brut"),`${showMoney(x.gross,lang)} ${x.currency}`],[t("Deductions","Retenues"),`${showMoney(x.deductions,lang)} ${x.currency}`],[t("Net","Net"),`${showMoney(x.net,lang)} ${x.currency}`]]}/>:<DwEmpty>{t("No line for this person in the latest run.","Aucune ligne pour cette personne dans la dernière paie.")}</DwEmpty>;
}
function PersonAccountCard({staffId}:{staffId:string}){
 const {t,lang}=usePeople();
 const d=useAsync<PersonAccount>(sig=>loadPersonAccount(staffId,sig),staffId);
 if(d.phase==="loading")return <p className="fnote" role="status">{t("Loading…","Chargement…")}</p>;
 if(d.phase==="failed")return <NotConnected reason={d.failure?.kind==="forbidden"?SEES_PAY(t):t("The payment account could not be read.","Le compte de paiement n’a pas pu être lu.")}/>;
 const x=d.data;
 return <>{x?<DwKv rows={[[t("Payment method","Mode de paiement"),x.method||"—"],[t("Account","Compte"),x.mask||"—"],[t("Status","Statut"),accountWord(x.status,lang)],[t("Since","Depuis"),fmtDate(x.at,lang)]]}/>:<DwEmpty>{t("No payment account recorded.","Aucun compte de paiement enregistré.")}</DwEmpty>}</>;
}
/** The "Pay" tab: monthly pay, payment account with the CNPS and tax numbers, and the payslips. One read of the pay file serves both cards. */
function PayCards({s}:{s:Staff}){
 const {t,lang}=usePeople();const preview=usePreview(lang);
 const d=useAsync<PayFile>(sig=>loadPayFile(s.id,sig),s.id),x=d.data;
 const none=t("Not recorded","Non renseigné");
 const wait=d.phase==="loading"?<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>:!x?<p className="fnote" role={d.failure?.kind==="forbidden"?undefined:"alert"}>{d.failure?.kind==="forbidden"?SEES_PAY(t):t("The pay part of the file could not be read.","La partie paie du dossier n’a pas pu être lue.")}</p>:null;
 return <><Two a={<DwCard title={t("Monthly pay","Paie mensuelle")}><PersonPayCard staffId={s.id}/><Btn label={t("Payroll","Paie")} icon={icon("Calculator")} href={screenPath("M24-S05")}/></DwCard>}
   b={<DwCard title={t("Payment and registration","Paiement et immatriculation")}><PersonAccountCard staffId={s.id}/>
    {wait??<><DwKv rows={[[t("CNPS number","Numéro CNPS"),x!.registration?.cnpsNumber||none],[t("Tax number (NIU)","Numéro fiscal (NIU)"),x!.registration?.taxNumber||none]]}/>
     {x!.masked&&x!.registration&&<p className="fnote">{t("Only the last three characters are shown to your job.","Seuls les trois derniers caractères sont affichés pour votre poste.")}</p>}</>}</DwCard>}/>
  <DwCard title={t("Payslips","Bulletins")}>{wait??(!x!.payslipsShown?<p className="fnote">{t("Your job does not show payslips.","Votre poste n’affiche pas les bulletins.")}</p>
   :x!.payslips.length?<DwTable cols={[t("Period","Période"),t("Net","Net"),""]} keys={x!.payslips.map(p=>p.id)} label={t("Payslips","Bulletins")}
    rows={x!.payslips.map(p=>[<b key="p">{fmtDate(p.periodStart,lang)} – {fmtDate(p.periodEnd,lang)}</b>,<span key="n" className="tnum">{showMoney(p.net,lang)} {p.currency}</span>,
     <Btn key="b" label={t("Payslip","Bulletin")} icon={Printer} onClick={()=>{const {run,line}=payslipParts(p,s,x!.slipLanguage);preview.open(payslipDoc(lang,run,line));}}/>])}/>
   :<DwEmpty>{t("No payslip yet.","Aucun bulletin.")}</DwEmpty>)}</DwCard>{preview.node}</>;
}

/** The person's live records of some lists, with Open and Add. Lists the service does not serve are named once under "Not connected". */
function RecCard({title,keys,staffId,own}:{title:string;keys:string[];staffId:string;own:boolean}){
 const p=usePeople();const {t,lang,role}=p;
 const cs=keys.map(col).filter((c):c is Collection=>!!c&&(listed(c,role)||own));
 const connected=cs.filter(c=>isConnected(c.key)),missing=cs.filter(c=>!isConnected(c.key));
 const env:Env={lang,t,role,openForm:p.openForm,say:p.say};
 const add=mayAdd(role,own)?cs.filter(c=>c.create.includes(role)&&hasStaff(c)&&(own||role!=="self")&&mayCreate(c,own,p.caps.can(M24.staffManage))):[];
 return <DwCard title={title}>
  {connected.map(c=><RecRows key={c.key} c={c} staffId={staffId}/>)}
  {connected.length===0&&<DwEmpty>{t("Nothing recorded.","Rien d’enregistré.")}</DwEmpty>}
  {missing.length>0&&<NotConnected reason={t("No service yet for: ","Pas encore de service pour : ")+missing.map(c=>pick(c.title,lang)).join(", ")+"."}/>}
  {add.length>0&&<Row>{add.map(c=><Btn key={c.key} label={pick(c.createLabel??c.one,lang)} icon={Plus} onClick={()=>p.openForm(createSpec(c,env,{staffId,own}))}/>)}</Row>}
 </DwCard>;
}
/** A list the job may not read was refused on purpose: it is said in words, never as a service that failed. */
const refused=(f:Failure|null|undefined)=>f?.kind==="forbidden";
function RecRows({c,staffId,empty}:{c:Collection;staffId:string;empty?:boolean}){
 const {t,lang}=usePeople();const org=useOrg();
 const opts=useMemo(()=>({staffId}),[staffId]);
 const d=useRows(c.key,opts);
 if(d.phase==="loading")return <p className="fnote" role="status">{t("Loading…","Chargement…")}</p>;
 if(d.phase==="failed"&&refused(d.failure))return <p className="fnote">{pick(c.title,lang)}: {t("your job does not show this list.","votre poste n’affiche pas cette liste.")}</p>;
 if(d.phase==="failed")return <p className="fnote" role="alert">{pick(c.title,lang)}: {t("the HR service did not answer.","le service RH n’a pas répondu.")}</p>;
 if(!d.rows.length)return empty?<DwEmpty>{t("Nothing recorded.","Rien d’enregistré.")}</DwEmpty>:null;
 const cols=c.fields.filter(f=>f.col&&f.k!=="staff").slice(0,3);
 return <DwTable cols={[t("What","Objet"),t("Details","Détails"),t("Status","Statut"),""]} keys={d.rows.map(r=>r.id)} label={pick(c.title,lang)}
  rows={d.rows.map(r=>{const st=statusOf(c,r.status);return [<span key="a"><b>{pick(c.one,lang)}</b><small>{r.ref}</small></span>,cols.map(f=>`${pick(f.l,lang)}: ${cellValue(f,r.f[f.k],lang,org)}`).join(" · "),<Pill key="s" tone={st.tone}>{st.l[lang==="fr"?1:0]}</Pill>,<Btn key="o" label={t("Open","Ouvrir")} icon={icon("Eye")} href={HR_PATH.record(c.key,r.id)}/>];})}/>;
}

function ExtraButtons({tab,env,p,staffId,own,only}:{tab:string;env:Env;p:ReturnType<typeof usePeople>;staffId:string;own:boolean;only?:string[];buttons?:boolean}){
 const kinds=EXTRA_KINDS[tab];
 const [tick,setTick]=useState(0),{role}=env;
 if(!kinds)return null;
 const shown=kinds.filter(x=>!only||only.includes(x.k));
 return <><Entries kinds={shown.map(x=>x.k)} staffId={staffId} tick={tick} labels={Object.fromEntries(shown.map(x=>[x.k,pick(x.title,env.lang)]))}/>
  {/* The service takes these entries only from who keeps the staff records. */}
  {mayAdd(role,own)&&p.caps.can(M24.staffManage)!==false&&<Row>{kinds.map(x=><Btn key={x.k} label={env.t("Add","Ajouter")+": "+pick(x.title,env.lang)} icon={Plus} onClick={()=>p.openForm(extraSpec(x,env,staffId,()=>setTick(n=>n+1)))}/>)}</Row>}</>;
}

/** Said instead of "not recorded" when the service keeps these fields from this job. */
const PRIVATE=(t:(en:string,fr:string)=>string)=>t("Kept by Human Resources: your job does not show it.","Gardé par les ressources humaines : votre poste ne l’affiche pas.");

export function StaffFile({id}:{id:string}){
 const p=usePeople();const {t,lang,role}=p;
 const router=useRouter();const params=useSearchParams();
 const org=useOrg();
 const seesFiles=useMayRead("hrStaff");
 const [tick,setTick]=useState(0);
 const staff=useLoaded<Staff>(`staff/${id}`,[tick]);
 const prof=useLoaded<Profile>(`staff/${id}/profile`,[tick]);
 const mine=useLoaded<any>("me/profile",[]);
 // V737: the open grade or step proposal; a second person decides it (never the proposer or the person: the service refuses with approver_must_be_independent)
 const gradeOpen=useLoaded<{proposed:{id:string;version:number;gradeCode:string;step:number;requestedBy?:string}|null}>(`staff/${id}/grade-assignments`,[tick]);
 const own=role==="self"||(!!mine.data?.employment&&[mine.data.employment.staffId,mine.data.employment.id].includes(id));
 const tabs=tabsFor(role,own);
 const requested=params.get("tab")??"overview";
 const tab=tabs.includes(requested)?requested:"overview";
 // One reading for the overview: today, this week and the leave of the coming weeks. The other tabs read when they are opened.
 useFacilityProfile();
 const days=overviewDays(facilityToday());
 const work=useStaffWork(id,days.from,days.to,tab==="overview"||tab==="time");
 const s=staff.data;
 useEffect(()=>{if(s)rememberResume(HR_PATH.file(id,tab),`${s.givenName} ${s.familyName}`);},[s,id,tab]);
 const go=(k:string)=>router.replace(HR_PATH.file(id,k));
 const env:Env={lang,t,role,openForm:p.openForm,say:p.say};
 const [editing,setEditing]=useState(false);
 // The own file answers through "me", so somebody who keeps no staff files can change the own photo here too.
 const photo=useStaffPhoto(s?(own?null:s.id):undefined),[photoOpen,setPhotoOpen]=useState(false);
 const photoWaits=!!photo.view?.waiting&&photo.view.mayDecide;
 const [left,setLeft]=useState(0); // reads the leaving card again after a leaving was started
 const reload=useCallback(()=>setTick(x=>x+1),[]);
 const staffAdmin=role==="officer"||role==="manager";
 // Owner, 28 December 2026: Human Resources, the hospital director and the administrator edit the details of a staff file and delete a record
 // made by mistake (m24:staff_manage or m24:staff_approve; the service checks again). Never in the own file: that one keeps "My profile".
 const keeper=!own&&(staffAdmin||(role==="director"&&p.caps.can(M24.staffApprove)===true));
 const gradeDecider=role==="payroll"||role==="manager"||role==="director";

 if(staff.phase==="loading")return <p className="fnote" role="status">{t("Loading…","Chargement…")}</p>;
 if(!s||tabs.length===0){
  const f=staff.failure;
  // A service that did not answer is not a refusal: said so, with a way to ask again.
  if(f&&!["notfound","unauthorized","forbidden"].includes(f.kind))return <><Crumb><a className="lnk" href={HR_PATH.staff}>{t("Staff register","Registre du personnel")}</a></Crumb>
   <DwHead title={t("The staff file did not open","Le dossier ne s’est pas ouvert")} icon={icon("Lock")} sub={t("The HR service did not answer. Nothing is lost.","Le service RH n’a pas répondu. Rien n’est perdu.")}/>
   <Row><Btn label={t("Try again","Réessayer")} icon={RotateCcw} onClick={reload}/></Row></>;
  return <><Crumb><a className="lnk" href={HR_PATH.staff}>{t("Staff register","Registre du personnel")}</a></Crumb>
   <DwHead title={f?.kind==="notfound"?t("Staff file not found","Dossier introuvable"):t("Not allowed","Non autorisé")} icon={icon("Lock")} sub={f?.kind==="unauthorized"?t("Sign in again to open this file.","Reconnectez-vous pour ouvrir ce dossier."):t("Your job cannot open this staff file.","Votre poste ne permet pas d’ouvrir ce dossier.")}/></>;
 }
 const name=`${s.givenName} ${s.familyName}`;
 const st=STAFF_STATUS[s.status]??{l:[s.status,s.status],tone:"n" as const};
 const contacts=prof.data?.profile;
 const profileLost=prof.phase==="failed"&&!!prof.failure&&prof.failure.kind!=="forbidden"; // no answer: never shown as "nothing recorded"
 const deptName=departmentName(org?.departments.find(d=>d.code===s.departmentCode)?.name??s.departmentCode,lang),job=jobTitle(s.positionTitle,lang);
 /** Builds the form of an employment change (suspend, take back, end, transfer). It makes a proposal; the change applies when it is approved. */
 const changeSpec=(kind:"ACTIVATE"|"SUSPEND"|"REINSTATE"|"TERMINATE"|"TRANSFER",title:string,fields:FormField[],reasonOf:(v:Record<string,string>)=>string,dateKey:string,extra?:string):FormSpec=>({
  title,fields,ok:t("Save and send","Enregistrer et envoyer"),note:extra,
  run:(v,key)=>call("POST",`staff/${s.id}/changes`,{key,body:{expectedVersion:s.version,kind,effectiveDate:v[dateKey],reason:reasonOf(v),toDepartmentId:kind==="TRANSFER"?v.dept:null,toPositionId:kind==="TRANSFER"?v.pos:null}}),onDone:reload});
 const date=(k:string,label:string):FormField=>({k,label,type:"date",req:true});
 const suspend=()=>p.openForm({noteRead:()=>picksLeft("staff",idOf(s),lang==="fr"),...changeSpec("SUSPEND",t("Propose suspension","Proposer une suspension"),[{k:"why",label:t("Allegation","Griefs"),type:"area",req:true},date("from",t("From","À partir du"))],v=>v.why.trim(),"from")});
 // Somebody new starts work once a second person has approved it; "Add staff member" sends this request too.
 const startWork=()=>p.openForm(changeSpec("ACTIVATE",t("Start work","Prise de service"),[date("from",t("Starts on","Commence le"))],()=>t("Start of work","Prise de service"),"from"));
 const reinstate=()=>p.openForm(changeSpec("REINSTATE",t("Reinstate","Réintégrer"),[date("from",t("From","À partir du")),{k:"why",label:t("Reason","Motif"),type:"area",req:true}],v=>v.why.trim(),"from"));
 // The checklist of the leaving case replaces the clearance questions the old form put into the reason text.
 const exit=()=>p.openForm(startLeavingSpec({t,fr:lang==="fr",staffId:s.id,number:idOf(s),name:`${s.givenName} ${s.familyName}`,onDone:()=>{setLeft(x=>x+1);go("work");reload();}}));
 const transfer=()=>p.openForm(changeSpec("TRANSFER",t("Request a transfer","Demander un transfert"),[{k:"dept",label:t("New department","Nouveau service"),type:"dept",req:true},
  {k:"pos",label:t("New position","Nouveau poste"),type:"select",req:true,opts:(org?.positions??[]).map(x=>[x.id,`${jobTitle(x.title,lang)} · ${departmentName(org?.departments.find(d=>d.id===x.departmentId)?.name??"",lang)}`] as [string,string])},date("eff",t("Effective","À compter du")),{k:"why",label:t("Reason","Motif"),type:"area",req:true}],v=>v.why.trim(),"eff"));
 const proposal=gradeOpen.data?.proposed??null;
 const decideGrade=(approve:boolean)=>{if(!proposal)return;p.openForm({title:approve?t("Approve grade change","Approuver le changement de grade"):t("Refuse grade change","Refuser le changement de grade"),
  fields:approve?[]:[{k:"note",label:t("Reason","Motif"),type:"area",req:true}],ok:approve?t("Approve","Approuver"):t("Refuse","Refuser"),
  note:t(`Proposed: grade ${proposal.gradeCode}, step ${proposal.step}. Someone other than the proposer and the person must decide.`,`Proposé : grade ${proposal.gradeCode}, échelon ${proposal.step}. Une autre personne que l’auteur et l’intéressé(e) doit décider.`),
  run:(v,key)=>call("POST",`grade-assignments/${proposal.id}/decision`,{key,body:{expectedVersion:proposal.version,approve,note:approve?undefined:v.note?.trim()}}),onDone:reload});};
 const card=()=>p.openPreview({name:t("Staff card","Fiche individuelle"),no:idOf(s),title:t("STAFF CARD","FICHE INDIVIDUELLE"),body:<table><tbody>
  {[[t("Staff ID","Matricule"),idOf(s)],[t("Name","Nom"),name],[t("Job","Poste"),job],[t("Department","Service"),deptName],[t("Hired","Embauché le"),hireDateText(s,lang==="fr",d=>fmtDate(d,lang))],[t("Status","Statut"),st.l[lang==="fr"?1:0]]].map(r=><tr key={r[0]}><th scope="row">{r[0]}</th><td>{r[1]}</td></tr>)}</tbody></table>});
 // Both letters certify the hire date: none is opened while that date is not known.
 const noLetter=certificateRefusal(s,lang==="fr");
 /** An attestation says that the person is employed now: none for somebody who left or has not started. A work certificate needs work that was done. */
 const notEmployed=s.status==="TERMINATED"?t("This person has left: give a work certificate instead.","Cette personne est partie : remettez plutôt un certificat de travail."):s.status==="ONBOARDING"?t("This person has not started work yet.","Cette personne n’a pas encore pris son service."):null;
 const refusal=(kind:"cert"|"attest")=>noLetter??(kind==="attest"||s.status==="ONBOARDING"?notEmployed:null);
 const letter=(kind:"cert"|"attest")=>refusal(kind)?p.fail(refusal(kind)!):p.openPreview({name:kind==="cert"?t("Work certificate","Certificat de travail"):t("Employment attestation","Attestation d’emploi"),no:(kind==="cert"?"CT-":"AT-")+idOf(s),
  title:kind==="cert"?t("WORK CERTIFICATE","CERTIFICAT DE TRAVAIL"):t("EMPLOYMENT ATTESTATION","ATTESTATION D’EMPLOI"),body:
  <p>{kind==="cert"?s.terminationDate?t(`We certify that ${name} (${idOf(s)}) worked at this hospital as ${job}, from ${fmtDate(s.hireDate,lang)} to ${fmtDate(s.terminationDate,lang)}.`,`Nous certifions que ${name} (${idOf(s)}) a travaillé dans cet hôpital comme ${job}, du ${fmtDate(s.hireDate,lang)} au ${fmtDate(s.terminationDate,lang)}.`)
   :t(`We certify that ${name} (${idOf(s)}) has worked at this hospital as ${job} since ${fmtDate(s.hireDate,lang)}.`,`Nous certifions que ${name} (${idOf(s)}) travaille dans cet hôpital comme ${job} depuis le ${fmtDate(s.hireDate,lang)}.`)
   :t(`We certify that ${name} (${idOf(s)}) is employed at this hospital as ${job}, in ${deptName}, since ${fmtDate(s.hireDate,lang)}.`,`Nous attestons que ${name} (${idOf(s)}) est employé(e) dans cet hôpital comme ${job}, au service ${deptName}, depuis le ${fmtDate(s.hireDate,lang)}.`)}</p>});

 return <>
  <Crumb><a className="lnk" href={HR_PATH.staff}>{t("Staff register","Registre du personnel")}</a> / {idOf(s)}</Crumb>
  <div className="cx-card profile">
   <span className="photo"><StaffFace picture={photo.picture} name={name} initials={initialsOf(s.givenName,s.familyName)}/></span>
   <div className="who360"><h1>{name}</h1><p><b>{t("Staff ID","Matricule")} {idOf(s)}</b></p><p>{job} · {deptName}</p>
    <p>{contacts?.workPhone||contacts?.personalPhone||"—"} &nbsp; {contacts?.workEmail||contacts?.personalEmail||"—"}</p>
    <Pill tone={st.tone}>{st.l[lang==="fr"?1:0]}</Pill></div>
   <div className="cx-row">
    {keeper&&<Btn kind="p" label={t("Edit details","Modifier les informations")} icon={Pencil} onClick={()=>setEditing(true)} disabled={profileLost} title={t("The contact details did not answer: press Try again below first.","Les coordonnées n’ont pas répondu : appuyez d’abord sur Réessayer ci-dessous.")}/>}
    {!keeper&&(staffAdmin||own)&&<Btn kind="p" label={t("Edit details","Modifier")} icon={Pencil} onClick={()=>p.openForm(editDetailsSpec(env,own||!staffAdmin,{staffId:s.id,staffVersion:s.version,identity:s.identity,names:{given:s.givenName,family:s.familyName},profile:(own||!staffAdmin)?mine.data?.profile??null:prof.data?.profile??null,grade:s.grade?.grade??null,onDone:reload}))} disabled={staffAdmin&&!own&&profileLost} title={t("The contact details did not answer: press Try again below first.","Les coordonnées n’ont pas répondu : appuyez d’abord sur Réessayer ci-dessous.")}/>}
    {(own||role==="officer"||role==="head"||role==="manager")&&<Btn label={t("Request leave","Demander un congé")} icon={CalendarPlus} onClick={()=>p.openForm(createSpec(col("leave")!,env,{staffId:s.id,own,onDone:reload}))}/>}
    {(photo.view?.mayChange||photoWaits)&&<Btn label={photoWaits?t("Photo to confirm","Photo à confirmer"):t("Photo","Photo")} icon={Camera} onClick={()=>setPhotoOpen(x=>!x)}/>}
    <Btn label={t("Staff card","Fiche")} icon={Printer} onClick={card}/>
    {seesFiles&&role!=="self"&&<Btn label={t("Employment record","Dossier d’emploi")} icon={FolderOpen} href={`${screenPath("M24-S02")}?staffId=${s.id}`}/>}
    {gradeDecider&&!own&&proposal&&<>
     <Btn kind="p" label={t(`Approve grade ${proposal.gradeCode} · ${proposal.step}`,`Approuver le grade ${proposal.gradeCode} · ${proposal.step}`)} icon={Check} onClick={()=>decideGrade(true)}/>
     <Btn label={t("Refuse grade","Refuser le grade")} icon={X} onClick={()=>decideGrade(false)}/></>}
    {staffAdmin&&!own&&s.status!=="TERMINATED"&&<>
     {s.status==="SUSPENDED"?<Btn label={t("Reinstate","Réintégrer")} icon={RotateCcw} onClick={reinstate}/>:s.status==="ONBOARDING"?<Btn kind="p" label={t("Start work","Prise de service")} icon={Check} onClick={startWork}/>:<Btn label={t("Suspend","Suspendre")} icon={Pause} onClick={suspend}/>}
     <Btn label={t("Start leaving","Lancer le départ")} icon={DoorOpen} onClick={exit}/></>}
    {/* The hospital director may offboard a member of staff too (m24:staff_approve); never the own file. Suspension stays with Human Resources. */}
    {role==="director"&&!own&&s.status!=="TERMINATED"&&p.caps.can(M24.staffApprove)===true&&<Btn label={t("Start leaving","Lancer le départ")} icon={DoorOpen} onClick={exit}/>}
    {/* Last in the head, outlined in the danger colour: a record made by mistake. A person with recorded work leaves through "Start leaving". */}
    {keeper&&<RemoveStaffRecord staffId={s.id} name={name} number={idOf(s)} onExit={s.status!=="TERMINATED"?exit:undefined} onChanged={reload}/>}
   </div>
  </div>
  {photoOpen&&<div className="cx-card"><StaffPhotoEditor staffId={own?null:s.id} lang={lang} given={s.givenName} family={s.familyName}/></div>}
  {keeper&&editing&&<EditStaffDetails open onClose={()=>setEditing(false)} staff={s} profile={prof.data?.profile??null} credentials={prof.data?.credentials??[]}
   shown={{number:idOf(s),job,department:deptName,status:st.l[lang==="fr"?1:0],grade:s.grade?.grade??null}} onSaved={reload}/>}
  <div className="ptabs" role="tablist" aria-label={t("Staff file","Dossier")}>
   {TABS.filter(x=>tabs.includes(x[0])).map(x=>{const I=icon(x[1]);return <button key={x[0]} type="button" role="tab" aria-selected={tab===x[0]} onClick={()=>go(x[0])}><I aria-hidden="true"/><span>{t(x[2],x[3])}</span></button>;})}
  </div>
  <div className="stack" role="tabpanel">
   {profileLost&&<p className="fnote" role="alert">{t("The contact details and licences of this file did not answer, so they are not shown.","Les coordonnées et autorisations de ce dossier n’ont pas répondu ; elles ne sont pas affichées.")} <button type="button" className="lnk" onClick={reload}>{t("Try again","Réessayer")}</button></p>}
   <TabBody profileLost={profileLost} tab={tab} s={s} id={s.id} own={own} contacts={contacts??null} credentials={prof.data?.credentials??[]} work={work} deptName={deptName} env={env} p={p} transfer={transfer} card={card} letter={letter} left={left} reload={reload}/>
  </div>
 </>;
}

function Attendance({id,name,staffNo}:{id:string;name:string;staffNo:string}){
 const p=usePeople();const {t,lang}=p;
 const opts=useMemo(()=>({staffId:id}),[id]);
 const d=useRows("attendance",opts);
 const c=col("attendance")!;
 const sorted=[...d.rows].sort((a,b)=>(b.f.date??"").localeCompare(a.f.date??"")).slice(0,14);
 const hrs=sorted.reduce((a,r)=>a+(Number(r.f.hours)||0),0);
 const print=()=>p.openPreview({name:t("Timesheet","Feuille de présence"),no:"ATT-"+staffNo,title:t("TIMESHEET","FEUILLE DE PRÉSENCE"),body:<><p>{name} · {staffNo}</p><table><thead><tr><th>{t("Date","Date")}</th><th>{t("In","Arrivée")}</th><th>{t("Out","Départ")}</th><th>{t("Hours","Heures")}</th><th>{t("Status","Statut")}</th></tr></thead><tbody>{sorted.map(r=><tr key={r.id}><td>{fmtDate(r.f.date,lang)}</td><td>{r.f.in||"—"}</td><td>{r.f.out||"—"}</td><td>{r.f.hours||"—"}</td><td>{statusOf(c,r.status).l[lang==="fr"?1:0]}</td></tr>)}</tbody></table></>});
 return <>
  <Kpis><Kpi icon="Clock" label={t("Hours, last records","Heures, derniers relevés")} value={d.phase==="ready"?Math.round(hrs*10)/10:"—"}/><Kpi icon="UserCheck" label={t("Records","Relevés")} value={d.phase==="ready"?sorted.length:"—"} tone="ok"/></Kpis>
  <DwCard title={t("Daily record","Relevé journalier")}>
   {d.phase==="loading"?<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>:d.phase==="failed"?(refused(d.failure)?<p className="fnote">{t("Your job does not show the daily attendance records of this person.","Votre poste n’affiche pas les pointages journaliers de cette personne.")}</p>:<p className="fnote" role="alert">{t("Attendance records: the HR service did not answer.","Pointages : le service RH n’a pas répondu.")}</p>):sorted.length?
    <DwTable cols={[t("Date","Date"),t("In","Arrivée"),t("Out","Départ"),t("Hours","Heures"),t("Status","Statut")]} keys={sorted.map(r=>r.id)}
     rows={sorted.map(r=>{const st=statusOf(c,r.status);return [fmtDate(r.f.date,lang),r.f.in||"—",r.f.out||"—",r.f.hours||"—",<Pill key="s" tone={st.tone}>{st.l[lang==="fr"?1:0]}</Pill>];})}/>:<DwEmpty>{t("Nothing recorded.","Rien d’enregistré.")}</DwEmpty>}
   <Btn label={t("Print timesheet","Imprimer la feuille")} icon={Printer} onClick={print} disabled={!sorted.length} title={t("No record to print","Aucun relevé à imprimer")}/>
  </DwCard>
 </>;
}

function Balances({id}:{id:string}){
 const {t,lang}=usePeople();
 const b=useLoaded<any[]>(`leave-balances/${id}`,[]);
 const list=Array.isArray(b.data)?b.data:[];
 return <Kpis>{b.phase==="loading"?<Kpi icon="Umbrella" label={t("Leave balance","Solde de congés")} value="…"/>:list.length?list.map((x,i)=><Kpi key={i} icon="Umbrella" label={leaveWords(String(x.leaveType??x.code??""),lang)} value={leaveFigure(x.balance,lang==="fr")}
   /* Drawn balance rows (9-hr.html): Earned, Taken or approved, Waiting; the service sends each part, the screen never computes them. */
   sub={x.earned!=null?`${t("Earned","Acquis")} ${leaveFigure(x.earned,lang==="fr")} · ${t("Taken or approved","Pris ou approuvés")} ${x.takenOrApproved!=null?leaveFigure(x.takenOrApproved,lang==="fr"):"—"} · ${t("Waiting","En attente")} ${x.waiting!=null?leaveFigure(x.waiting,lang==="fr"):"—"}`:undefined}/>):
  <Kpi icon="Umbrella" label={t("Leave balance","Solde de congés")} value="—" sub={refused(b.failure)?t("Not shown to your job","Non affiché pour votre poste"):b.failure?t("Did not answer","Sans réponse"):t("No balance recorded","Aucun solde enregistré")}/>}</Kpis>;
}

type BodyProps={profileLost:boolean;tab:string;s:Staff;id:string;own:boolean;contacts:Record<string,any>|null;credentials:any[];work:WorkRead;deptName:string;env:Env;p:ReturnType<typeof usePeople>;transfer:()=>void;card:()=>void;letter:(k:"cert"|"attest")=>void;left:number;reload:()=>void};
function TabBody({profileLost,tab,s,id,own,contacts,credentials,work,deptName,env,p,transfer,card,letter,left,reload}:BodyProps){
 const {t,lang,role}=env;
 const name=`${s.givenName} ${s.familyName}`;
 const noLetter=certificateRefusal(s,lang==="fr"); // greys the two letter buttons and says why
 const join=(...v:(string|null|undefined)[])=>v.filter(Boolean).join(", ")||"—";
 const contracts=col("contracts")!;
 const timeline=(applied=false)=>staffTimeline(s.changes,s.history,{fr:lang==="fr",dayOf:at=>facilityDayOf(at)??at.slice(0,10),show:d=>fmtDate(d,lang),applied});
 const seesAttendance=useMayRead("hrAttendance"); // said once, in the daily record above
 const weekly=<Btn label={t("Weekly roster","Planning de la semaine")} icon={icon("CalendarClock")} href={screenPath("M24-S03")}/>;
 const rc=(title:string,keys:string[])=><RecCard title={title} keys={keys} staffId={s.id} own={own}/>;
 switch(tab){
  case "overview":return <>
   <OverviewFigures read={work} hireDate={s.hireDate} hireDateKnown={s.hireDateKnown} credentials={credentials}/>
   <WeekCard read={work} fallback={<PersonShifts staffId={s.id} span="week"/>} extra={weekly}/>
   <Two a={<DwCard title={t("Job now","Poste actuel")}><DwKv rows={[[t("Job","Poste"),jobTitle(s.positionTitle,env.lang)],[t("Department","Service"),deptName],[t("Classification","Classification"),s.classification],[t("Hired","Embauché le"),hireDateText(s,lang==="fr",d=>fmtDate(d,lang))],
     [t("Professional licence","Autorisation d’exercer"),credentials.find(c=>c.kind==="LICENCE")?`${paperWord(credentials.find(c=>c.kind==="LICENCE").status,lang==="fr")} · ${fmtDate(credentials.find(c=>c.kind==="LICENCE").expiresOn,lang)}`:"—"]]}/></DwCard>}
    b={<DwCard title={t("Contact","Contact")}>{contacts?<DwKv rows={[[t("Telephone","Téléphone"),join(contacts.workPhone,contacts.personalPhone)],["Email",join(contacts.workEmail,contacts.personalEmail)],[t("Address","Adresse"),join(contacts.addressLine,contacts.city,contacts.region,contacts.country)],[t("Emergency contact","Personne à prévenir"),join(contacts.emergencyName,contacts.emergencyRelationship,contacts.emergencyPhone)]]}/>:<p className="fnote">{s.privateShown===false&&!own?PRIVATE(t):profileLost?t("Did not answer.","Sans réponse."):t("No contact details recorded.","Aucun contact enregistré.")}</p>}</DwCard>}/>
   {(role==="officer"||role==="manager"||role==="director")&&!own&&<DwCard title={t("Notes of Human Resources","Notes des ressources humaines")}><Entries kinds={["note"]} staffId={s.id} on={s.id} labels={{note:t("Note","Note")}}/></DwCard>}</>;
  case "personal":return <>
   <Two a={<DwCard title={t("Identity","Identité")}><DwKv rows={[[t("Family name","Nom"),s.familyName],[t("Given name","Prénom"),s.givenName],[t("Languages","Langues"),join(...(contacts?.languages??[]))]]}/>
     {s.privateShown===false?<p className="fnote">{PRIVATE(t)}</p>:<DwKv rows={[[t("Sex","Sexe"),s.identity?.sex==="MALE"?t("Male","Masculin"):s.identity?.sex==="FEMALE"?t("Female","Féminin"):t("Not recorded","Non renseigné")],
      [t("Born","Né(e) le"),s.identity?.birthDate?fmtDate(String(s.identity.birthDate),lang):"—"],[t("Nationality","Nationalité"),s.identity?.nationality||"—"],
      [t("Identity document","Pièce d’identité"),documentName(lang==="fr"?"fr":"en",s.identity?.idDocumentType)],[t("Document number","Numéro de la pièce"),s.identity?.idCard||t("Not recorded","Non renseigné")],[t("Marital status","Situation familiale"),({SINGLE:t("Single","Célibataire"),MARRIED:t("Married","Marié(e)"),DIVORCED:t("Divorced","Divorcé(e)"),WIDOWED:t("Widowed","Veuf, veuve"),SEPARATED:t("Separated","Séparé(e)")} as Record<string,string>)[String(s.identity?.maritalStatus??"")]??"—"]]}/>}</DwCard>}
    b={<DwCard title={t("Family and next of kin","Famille et proches")}><DwKv rows={[[t("Emergency contact","Personne à prévenir"),join(contacts?.emergencyName,contacts?.emergencyRelationship,contacts?.emergencyPhone)]]}/>
     <ExtraButtons tab="personal" env={env} p={p} staffId={s.id} own={own}/></DwCard>}/>
   {rc(t("Changes and dependants","Modifications et personnes à charge"),["profile","civil-changes","dependants"])}</>;
  case "education":return <>
   {/* 9-hr drawn order: Education, Skills, Work before this hospital, then Licences (18 Dec 2026 guide audit). */}
   <DwCard title={t("Education","Études")}><Entries kinds={["edu"]} staffId={s.id} labels={{edu:t("Qualification","Diplôme")}}/></DwCard>
   <DwCard title={t("Skills","Compétences")}><Entries kinds={["skill"]} staffId={s.id} labels={{skill:t("Skill","Compétence")}}/></DwCard>
   <DwCard title={t("Work before this hospital","Expérience avant cet hôpital")}><ExtraButtons tab="education" env={env} p={p} staffId={s.id} own={own} only={["past"]} buttons/></DwCard>
   <DwCard title={t("Licences, qualifications and competence","Autorisations, diplômes et compétences")}>{credentials.length?<DwTable cols={[t("Kind","Nature"),t("Title","Intitulé"),t("Number","Numéro"),t("Valid until","Valable jusqu’au"),t("Status","Statut")]} keys={credentials.map(c=>c.id)}
     rows={credentials.map(c=>[paperWord(c.kind,lang==="fr"),<b key="t">{c.title}</b>,c.number||"—",fmtDate(c.expiresOn,lang),paperWord(c.status,lang==="fr")])}/>:<DwEmpty>{t("Nothing recorded.","Rien d’enregistré.")}</DwEmpty>}</DwCard>
   {rc(t("Licences, qualifications and competence","Autorisations, diplômes et compétences"),["licences","qualifications","competencies","privileges","temporary-privileges","permits"])}</>;
  case "work":return <>
   {/* The requests of this tab stand first, above its cards: never under the lists. */}
   <Row>{(role==="officer"||role==="manager"||own)&&mayCreate(col("letters")!,own,p.caps.can(M24.staffManage))&&<Btn label={t("Request a letter","Demander un courrier")} icon={Plus} onClick={()=>p.openForm(createSpec(col("letters")!,env,{staffId:s.id,own}))}/>}
    {(role==="officer"||role==="manager")&&!own&&s.status!=="TERMINATED"&&<DepartmentRoleButton s={s} onSaved={reload}/>}
    {(role==="officer"||role==="manager")&&<Btn label={t("Request a transfer","Demander un transfert")} icon={Plus} onClick={transfer}/>}
    {mayAdd(role,own)&&mayCreate(col("missions")!,own,p.caps.can(M24.staffManage))&&<Btn label={t("Request a mission","Demander une mission")} icon={Plus} onClick={()=>p.openForm(createSpec(col("missions")!,env,{staffId:s.id,own}))}/>}</Row>
   <PlaceOfWork staffId={s.id} departmentCode={s.departmentCode} department={deptName} points={contacts?(contacts.consultationPoints??[]):null}/>
   <DwCard title={t("Career at this hospital","Parcours dans l’hôpital")}><Timeline items={[...timeline(true),{title:`${jobTitle(s.positionTitle,env.lang)}, ${deptName}`,sub:`${hireDateText(s,lang==="fr",d=>fmtDate(d,lang))} → ${s.terminationDate?fmtDate(s.terminationDate,lang):t("now","aujourd’hui")}`}]}/></DwCard>
   <DwCard title={t("Contracts and probation","Contrats et essai")}>{(s.contracts??[]).length?<DwTable cols={[t("What","Objet"),t("Details","Détails"),t("Status","Statut")]} keys={(s.contracts??[]).map((c:any,i:number)=>String(c.id??i))}
     rows={(s.contracts??[]).map((c:any)=>{const st=statusOf(contracts,String(c.status??""));return [<b key="a">{pick(contracts.one,lang)}</b>,`${fmtDate(String(c.startDate??c.effectiveFrom??"").slice(0,10),lang)} → ${c.endDate??c.effectiveTo?fmtDate(String(c.endDate??c.effectiveTo).slice(0,10),lang):"—"}`,<Pill key="s" tone={st.tone}>{st.l[lang==="fr"?1:0]}</Pill>];})}/>
    /* The file carries the contracts only for a person with the pay right; the contract list, without amounts, is for everyone who reads staff files. */
    :<RecRows c={contracts} staffId={s.id} empty/>}
    {["renewals","probation"].map(col).filter((c):c is Collection=>!!c).map(c=><RecRows key={c.key} c={c} staffId={s.id}/>)}</DwCard>
   {rc(t("Assignments and movements","Affectations et mouvements"),["assignments","transfers","promotions","secondments","acting","missions"])}
   <StaffLeaving key={left} staffId={s.id} number={idOf(s)} name={`${s.givenName} ${s.familyName}`} ended={s.status==="TERMINATED"}/>
   {rc(t("Leaving","Départ"),["exits","retirement","redundancy","clearances","settlements","exit-interviews","rehires"])}</>;
  case "time":return <>
   <WeekCard read={work} fallback={<PersonShifts staffId={s.id} span="week"/>} extra={weekly}/>
   <MonthRoster staffId={s.id} fallback={<PersonShifts staffId={s.id} span="month"/>}/>
   <Balances id={s.id}/>
   {rc(t("Swaps, on-call and cover","Échanges, astreintes et remplacements"),["shifts","oncall","callbacks","cover","overtime","time-off","premiums","permissions"])}</>;
  case "week":return <WeeklySummary staffId={s.id} name={name} staffNo={idOf(s)} job={jobTitle(s.positionTitle,env.lang)} department={deptName}/>;
  case "attendance":return <>{seesAttendance?<Attendance id={s.id} name={name} staffNo={idOf(s)}/>:<MonthClock staffId={s.id}/>}{rc(t("Exceptions and follow-up","Anomalies et suivi"),seesAttendance||own?["attendance","absences"]:["absences"])}</>;
  case "leave":return <><Balances id={s.id}/>{rc(t("Leave requests and plan","Demandes et plan de congés"),["leave","leave-plan"])}</>;
  case "pay":return <>
   <PayCards s={s}/>
   {rc(t("Advances, items and benefits","Avances, éléments et avantages"),["advances","adjustments","accounts","bonuses","claims","attachments","medical-cover","housing","transport","meals","payment-issues","cnps-registration"])}</>;
  case "training":return <><DwCard title={t("Training completed","Formations suivies")}><ExtraButtons tab="training" env={env} p={p} staffId={s.id} own={own}/></DwCard>
   {rc(t("Training and bonds","Formations et engagements"),["training","mandatory","training-plan","bonds"])}{rc(t("Appraisal and objectives","Évaluation et objectifs"),["appraisals","improvement-plans"])}</>;
  case "conduct":return <>{rc(t("Discipline and suspension","Discipline et suspension"),["discipline","suspensions"])}{rc(t("Grievances","Réclamations"),["grievances"])}</>;
  case "health":return <>
   <DwCard title={t("Medical profile (confidential)","Profil médical (confidentiel)")}><NotConnected reason={t("The medical profile is held by the health service and cannot be shown here yet.","Le profil médical est détenu par le service de santé et ne peut pas encore être affiché ici.")}/></DwCard>
   {rc(t("Visits, accidents and exposures","Visites, accidents et expositions"),["medical","accidents","exposures","safety","dosimetry","welfare"])}</>;
  case "documents":return <>
   <DwCard title={t("Staff file documents","Pièces du dossier")}><Entries kinds={["attachment"]} staffId={s.id} labels={{attachment:t("Attached file","Fichier joint")}}/></DwCard>
   <DwCard title={t("Print for this person","Imprimer pour cette personne")}><Row><Btn label={t("Staff card","Fiche individuelle")} icon={Printer} onClick={card}/><Btn label={t("Work certificate","Certificat de travail")} icon={Printer} disabled={!!noLetter} title={noLetter??undefined} onClick={()=>letter("cert")}/><Btn label={t("Employment attestation","Attestation d’emploi")} icon={Printer} disabled={!!noLetter} title={noLetter??undefined} onClick={()=>letter("attest")}/></Row>{noLetter&&<p className="fnote">{noLetter}</p>}</DwCard>
   {rc(t("Document requests and letters","Demandes de pièces et courriers"),["documents","letters","data-requests"])}</>;
  case "access":return <>
   <DwCard title={t("Identifiers","Identifiants")}><SignInLink staffId={s.id} staffNumber={idOf(s)} old={s.staffNumber} t={t}/>
    {/* The identity card: until Human Resources issue it, its code cannot be checked. */}
    {p.caps.can(M24.staffManage)===true&&<IssuedStaffCard staffId={s.id} own={own} employment={{...s,departmentName:deptName}} contacts={(contacts as Contacts|null|undefined)??null} credentials={credentials}/>}</DwCard>
   <AccountCard staffNo={idOf(s)}/>
   {rc(t("Accounts, access, cards, keys and equipment","Comptes, accès, cartes, clés et matériel"),["account-links","access","revocations","id-cards","keys","assets"])}</>;
  default:return <DwCard title={t("Timeline","Chronologie")}>{(s.history??[]).length||(s.changes??[]).length?<Timeline items={timeline().concat([{title:t("Hired","Embauche"),sub:hireDateText(s,lang==="fr",d=>fmtDate(d,lang)),note:undefined}])}/>:<Timeline items={[{title:t("Hired","Embauche"),sub:hireDateText(s,lang==="fr",d=>fmtDate(d,lang))}]}/>}</DwCard>;
 }
}

/** "Department and role": the same step as when the person was added, for a role chosen later or a step that was refused then. */
function DepartmentRoleButton({s,onSaved}:{s:Staff;onSaved:()=>void}){
 const {t}=usePeople();const org=useOrg();
 const [open,setOpen]=useState(false);const [saved,setSaved]=useState(false);
 const departmentId=org?.departments.find(d=>d.code===s.departmentCode)?.id??"";
 return <><Btn label={t("Department and role","Service et rôle")} icon={Building2} onClick={()=>setOpen(true)} disabled={!departmentId} title={t("The department list is not read yet.","La liste des services n’est pas encore lue.")}/>
  {open&&<DepartmentRoleDialog person={{id:s.id,version:s.version,name:`${s.givenName} ${s.familyName}`,number:idOf(s),status:s.status,departmentId}} onSaved={()=>setSaved(true)}
   /* the file is read again only once the dialog is closed, so what was saved and what waits stays readable */
   onClose={()=>{setOpen(false);if(saved){setSaved(false);onSaved();}}}/>}</>;
}

/** Whether the staff record is linked to a sign-in account (GET staff/{id}/account-link). */
function SignInLink({staffId,staffNumber,old,t}:{staffId:string;staffNumber:string;old:string;t:(en:string,fr:string)=>string}){
 const [d,setD]=useState<{phase:"loading"}|{phase:"failed"}|{phase:"ready";linked:boolean;pending:boolean}>({phase:"loading"});
 useEffect(()=>{const ctl=new AbortController();void loadAccountLink(staffId,ctl.signal).then(r=>{if(!ctl.signal.aborted)setD(r.ok?{phase:"ready",linked:r.data.linked,pending:r.data.request?.status==="REQUESTED"}:{phase:"failed"});}).catch(()=>{if(!ctl.signal.aborted)setD({phase:"failed"});});return()=>ctl.abort();},[staffId]);
 const v=d.phase==="loading"?t("Loading…","Chargement…"):d.phase==="failed"?"—":d.linked?t("Linked","Relié"):d.pending?t("Not linked (request waiting)","Non relié (demande en attente)"):t("Not linked","Non relié");
 return <><DwKv rows={[[t("Staff ID","Matricule"),staffNumber],...(old!==staffNumber?[[t("Older staff number","Ancien numéro"),old] as [string,string]]:[]),[t("Sign-in account","Compte de connexion"),v]]}/>
  {d.phase==="failed"&&<NotConnected reason={t("The sign-in link is not shown: not allowed for your role or not answered.","Le lien de connexion n’est pas affiché : non autorisé pour votre rôle ou sans réponse.")}/>}</>;
}
