"use client";
/**
 * The drawn emergency workspace (10-emergency.html) on the services that exist today, in the drawing's own markup and its scoped sheet (.dw-10, via Dw10).
 *  - patient lists: the existing M03 facility queue (queue, due reassessments, safety holds, pending hand-overs), in the server's order;
 *  - priority names: the hospital's acuity policy; a colour comes from the stored emergency flag or priority rank, never from the word;
 *  - New arrival: the existing emergency intake (M03-S02); Mass casualty: M29 status and casualty board; figures: the statistics triage area;
 *  - resuscitation, observation beds, outcomes on leaving, stock requests and emergency settings have no service: those screens say so and offer no form.
 * The screen is chosen with ?view= (plain words); the shell's role menu is not changed here.
 */
import {Activity,AlertTriangle,Ambulance,ArrowRight,BedDouble,CircleHelp,ClipboardList,DoorOpen,Download,HeartPulse,Info,Lock,MessagesSquare,PackageOpen,Play,Printer,Search,Settings,Siren,UserPlus,Users,WifiOff,type LucideIcon} from "lucide-react";
import Link from "next/link";
import {useEffect,useMemo,useState,type MouseEvent,type ReactNode} from "react";
import {CriticalAlert,CriticalAlerts,StateMessage,type StateProps} from "../../kit";
import {Bars,Card,Chips,Dw,Empty,Head,Kpis,Pill,Table,Tabs,Timeline,dwm,type PillTone} from "../../dw/dw";
import {showTime} from "../../../../lib/facility-profile";
import {useShellLanguage} from "../../../../lib/app-shell/lang-sync";
import {workspaceNavigationIntent} from "../../../../lib/app-shell/navigation-intent";
import {usePatientNames} from "../../../../lib/app-shell/patient-names";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {EmergencyIntakeWorkbench} from "../../../triage/EmergencyIntakeWorkbench";
import {setPatientHandoff} from "../../../encounters/patient-handoff";
import {isEncounterNavigation} from "../../../encounters/encounter-context";
import {useNurseSheet} from "../../../nursing/NursePrintSheet";
import {SCREENS,caseRoute,durationText,edBoard,hasRows,queueLabel,queueRowTone,screenRoute,urgentFigures,urgentView,waitMinutes,type AcuityLabel,type QueueRow,type Read} from "../../../../lib/dashboards/triage.mjs";
import {EM,type EmText,type Lang} from "./emergency-text";
import {useEmergencyReads} from "./useEmergencyReads";
import {MassCasualtyView,TriageFiguresView} from "./EmergencyViews";

type View="home"|"patients"|"arrival"|"resus"|"obs"|"leaving"|"handover"|"mass"|"stock"|"reports"|"settings"|"help";
const VIEWS:{id:View;icon:LucideIcon;off?:boolean}[]=[
 {id:"home",icon:ClipboardList},{id:"patients",icon:Users},{id:"arrival",icon:UserPlus},{id:"resus",icon:HeartPulse,off:true},{id:"obs",icon:BedDouble,off:true},
 {id:"leaving",icon:DoorOpen,off:true},{id:"handover",icon:MessagesSquare},{id:"mass",icon:Siren},{id:"stock",icon:PackageOpen,off:true},{id:"reports",icon:Activity},
 {id:"settings",icon:Settings,off:true},{id:"help",icon:CircleHelp},
];
const VIEW_TEXT:Record<View,keyof EmText>={home:"v_home",patients:"v_patients",arrival:"v_arrival",resus:"v_resus",obs:"v_obs",leaving:"v_leaving",handover:"v_handover",mass:"v_mass",stock:"v_stock",reports:"v_reports",settings:"v_settings",help:"v_help"};
const isView=(v:string|null):v is View=>VIEWS.some(x=>x.id===v);
const clock=(iso:string)=>{const v=showTime(iso);const i=v.lastIndexOf(" ");return i>=0?v.slice(i+1):v;};
const BEFORE_CALL=new Set(["ARRIVED","WAITING"]);
const TRIAGE_STAGES=new Set(["ARRIVED","WAITING","CALLED"]);
const BEING_STAGES=new Set(["ASSESSING","ASSESSED"]);
const DOCTOR_STAGES=new Set(["PRIORITIZED","ASSIGNED"]);
const LEFT=new Set(["HANDED_OVER","CLOSED"]);
const csv=(name:string,head:string[],rows:string[][])=>{
 const esc=(v:string)=>`"${v.replaceAll('"','""')}"`;
 const url=URL.createObjectURL(new Blob(["\ufeff"+[head,...rows].map(r=>r.map(esc).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);
};

/** Colour from what is stored: the emergency flag, else the rank of the priority in the hospital's own policy. Never from the word. */
function priorityTone(r:QueueRow,labels:AcuityLabel[]|null|undefined):PillTone{
 if(r.emergency)return "crit";
 if(!r.priorityCode)return "warn";
 const i=(labels??[]).findIndex(l=>l.code===r.priorityCode);
 return i<0?"rou":i<2?"urg":i===2?"warn":"rou";
}
function stageTone(r:QueueRow):PillTone{
 if(r.safetyHold||r.manualEscalation)return "urg";
 if(r.stage==="HANDED_OVER")return "ok";
 if(r.stage==="CLOSED")return "off";
 if(BEING_STAGES.has(r.stage))return "rou";
 return "warn";
}
const isUrgentRow=(r:QueueRow)=>queueRowTone(r)==="urgent"||r.safetyHold||r.manualEscalation;

function OpenLink({href,patientId,label,primary,icon:I=ArrowRight}:{href:string;patientId:string;label:string;primary?:boolean;icon?:LucideIcon}){
 const onClick=(e:MouseEvent<HTMLAnchorElement>)=>{if(isEncounterNavigation(e))setPatientHandoff(patientId);workspaceNavigationIntent(e,href);};
 return <Link className={(primary?"button-primary":"button-secondary")+" b"} href={href} onClick={onClick}><I aria-hidden="true"/><span>{label}</span></Link>;
}
const qs=(screen:string,caseId:string,patientId:string)=>screenRoute(screen)+"?"+new URLSearchParams({patient:patientId,case:caseId}).toString();
function targetOf(r:QueueRow){
 if(BEFORE_CALL.has(r.stage))return qs(SCREENS.queue,r.caseId,r.patientId);
 if(DOCTOR_STAGES.has(r.stage))return qs(SCREENS.handover,r.caseId,r.patientId);
 return caseRoute(r.caseId,r.patientId);
}
function phaseState(read:Read|undefined,t:EmText,lang:Lang,retry:()=>void):StateProps|null{
 const p=read?.phase??"loading";
 if(p==="loading")return {kind:"loading",message:t.loading,lang};
 if(p==="denied")return {kind:"denied",message:t.denied,lang};
 if(p==="login")return {kind:"login",message:t.signin,lang,action:<a href="/login">{lang==="fr"?"Se connecter":"Sign in"}</a>};
 if(p==="off")return {kind:"unavailable",message:t.off,lang};
 if(p==="unavailable")return {kind:"unavailable",message:t.unavailable,lang,onRetry:retry,retryLabel:t.retry};
 return null;
}
const Btn=({icon:I,label,onClick,primary,disabled}:{icon:LucideIcon;label:string;onClick?:()=>void;primary?:boolean;disabled?:boolean})=>
 <button type="button" className={(primary?"button-primary":"button-secondary")+" b"} onClick={onClick} disabled={disabled}><I aria-hidden="true"/><span>{label}</span></button>;

export function EmergencyWorkspace(){
 const [lang,setLang]=useShellLanguage();
 const L:Lang=lang==="fr"?"fr":"en";
 const t=EM[L] as EmText;
 const [view,setView]=useState<View>("home");
 const reads=useEmergencyReads();
 const {loaded,labels}=reads;
 useEffect(()=>{const v=new URLSearchParams(window.location.search).get("view");if(isView(v))setView(v);},[]);
 const go=(v:View)=>{setView(v);const u=new URL(window.location.href);if(v==="home")u.searchParams.delete("view");else u.searchParams.set("view",v);window.history.replaceState(null,"",u.toString());};

 const queue=(hasRows(loaded.queue)?loaded.queue!.rows??[]:[]) as QueueRow[];
 const handovers=(hasRows(loaded.handovers)?loaded.handovers!.rows??[]:[]) as QueueRow[];
 const inDept=queue.filter(r=>!LEFT.has(r.stage));
 const names=usePatientNames([...queue,...handovers].map(r=>r.patientId));
 const nameOf=(id:string)=>names(id)??t.nameUnknown;
 const labelOf=(r:QueueRow)=>queueLabel(Math.max(0,queue.findIndex(q=>q.caseId===r.caseId)),L);
 const priorityName=(code:string|null)=>{if(!code)return null;const l=(labels??[]).find(x=>x.code===code);return l?(L==="fr"?l.fr:l.en):code;};
 const now=new Date();
 const sheet=useNurseSheet(L);
 const queueState=phaseState(loaded.queue,t,L,reads.reload);

 const [chip,setChip]=useState("all");
 const [query,setQuery]=useState(""),[sort,setSort]=useState<"urgent"|"wait"|"name">("urgent");

 const prioPill=(r:QueueRow)=>r.emergency||r.priorityCode?<Pill tone={priorityTone(r,labels)} icon={r.emergency?Siren:undefined}>{r.emergency&&!r.priorityCode?t.emergencyWord:priorityName(r.priorityCode)}</Pill>:<Pill tone="warn">{t.notTriaged}</Pill>;
 const stagePill=(r:QueueRow)=>r.safetyHold?<Pill tone="urg" icon={Lock}>{t.hold}</Pill>:r.manualEscalation?<Pill tone="urg" icon={AlertTriangle}>{t.escalated}</Pill>:<Pill tone={stageTone(r)}>{t[("st"+r.stage) as keyof EmText] as string}</Pill>;
 const waitOf=(r:QueueRow)=>{const m=waitMinutes(r.arrivedAt,now);return <span className={m!==null&&m>=60?"wait-urg":m!==null&&m>=30?"wait-warn":undefined}>{durationText(m,L)}</span>;};
 const who=(r:QueueRow)=><><b>{nameOf(r.patientId)}</b><small>{labelOf(r)}</small></>;
 const openBtn=(r:QueueRow)=><OpenLink href={targetOf(r)} patientId={r.patientId} label={t.open} icon={ArrowRight}/>;

 /* ---------- My work ---------- */
 const toTriage=inDept.filter(r=>TRIAGE_STAGES.has(r.stage));
 const forDoctor=inDept.filter(r=>DOCTOR_STAGES.has(r.stage));
 const triageFirst=toTriage.length>0||forDoctor.length===0;
 const main=triageFirst?toTriage:forDoctor;
 const next=main[0];
 const figures=urgentFigures(loaded);const fview=urgentView(figures);
 const attention=fview.shown.filter(f=>f.count!==undefined&&f.count>0);
 const attentionKey:Record<string,keyof EmText>={emergency:"uEmergency",reassess:"uReassess",holds:"uHolds",handovers:"uHandovers"};
 const ed=edBoard(loaded.queue,{labels:labels??null,lang:L,now,unrankedLabel:t.notTriaged});
 const latest=[...inDept].sort((a,b)=>b.arrivedAt.localeCompare(a.arrivedAt)).slice(0,5);
 const q4=(v:number)=>queueState?"—":v;

 const home=<>
  <div className="hero">
   <div className="greet"><span>{t.welcome}</span><b>{t.v_home}</b></div>
   {next?<OpenLink href={targetOf(next)} patientId={next.patientId} label={t.takeNext} primary icon={Play}/>:<Btn icon={Play} label={t.takeNext} primary disabled/>}
   <Btn icon={UserPlus} label={t.newArrival} onClick={()=>go("arrival")}/>
   <Btn icon={Search} label={t.findPatient} onClick={()=>go("patients")}/>
  </div>
  {!next&&!queueState&&<p className="note" role="status">{t.nothingWaiting}</p>}
  <Kpis items={[
   {label:t.kInDept,value:q4(inDept.length),icon:Users,go:()=>go("patients")},
   {label:t.kTriage,value:q4(toTriage.length),icon:ClipboardList,tone:toTriage.length?"warn":undefined,go:()=>go("patients")},
   {label:t.kDoctor,value:q4(forDoctor.length),icon:Activity,tone:forDoctor.length?"warn":undefined,go:()=>go("patients")},
   {label:t.kResus,value:"—",icon:HeartPulse,tone:"off",hint:t.notConnected},
   {label:t.kObs,value:"—",icon:BedDouble,tone:"off",hint:t.notConnected},
  ]}/>
  <div className="home2">
   <div>
    <Card title={triageFirst?t.toTriage:t.waitingDoctor} id="em-main">
     {queueState?<StateMessage {...queueState}/>:main.length===0?<Empty>{t.nothingHere}</Empty>:
      <Table cols={[t.patient,t.priority,t.waiting,""]} rows={main.slice(0,8).map(r=>({key:r.caseId,urgent:isUrgentRow(r),cells:[who(r),prioPill(r),waitOf(r),openBtn(r)]}))}/>}
    </Card>
    <Card title={t.latest} id="em-latest">
     <p className="note">{t.latestSub}</p>
     {queueState?<StateMessage {...queueState}/>:<Timeline empty={t.nothingHere} items={latest.map(r=>({key:r.caseId,what:nameOf(r.patientId),meta:clock(r.arrivedAt)+" · "+labelOf(r)}))}/>}
    </Card>
   </div>
   <div>
    <Card title={t.attention} id="em-attn">
     {fview.allLocked?<StateMessage kind="denied" message={t.denied} lang={L}/>:attention.length>0?
      <CriticalAlerts label={t.attention}>{attention.map(f=><CriticalAlert key={f.key} id={f.key} title={(f.more?"+":"")+f.count+" "+t[attentionKey[f.key]]} href={screenRoute(f.screen)} actionLabel={t.uOpen}/>)}</CriticalAlerts>
      :queueState&&queueState.kind!=="loading"?<StateMessage {...queueState}/>:<Empty>{t.nothingUrgent}</Empty>}
    </Card>
    <Card title={t.byPriority} id="em-prio">
     {ed?<Bars items={ed.segments.map(g=>[g.label,g.value] as [string,number])} empty={t.nothingHere}/>:<StateMessage {...(queueState??{kind:"loading",message:t.loading,lang:L})}/>}
     {ed?.more&&<p className="note"><Info aria-hidden="true" width={14} height={14}/> {t.truncated}</p>}
    </Card>
   </div>
  </div></>;

 /* ---------- Emergency patients ---------- */
 const inChip=(r:QueueRow)=>chip==="all"?true:chip==="triage"?TRIAGE_STAGES.has(r.stage):chip==="being"?BEING_STAGES.has(r.stage):chip==="doctor"?DOCTOR_STAGES.has(r.stage):r.stage==="HANDED_OVER";
 const chips=[
  {id:"all",label:t.cAll,n:q4(queue.length)},{id:"triage",label:t.cTriage,n:q4(queue.filter(r=>TRIAGE_STAGES.has(r.stage)).length)},{id:"being",label:t.cBeing,n:q4(queue.filter(r=>BEING_STAGES.has(r.stage)).length)},
  {id:"doctor",label:t.cDoctor,n:q4(queue.filter(r=>DOCTOR_STAGES.has(r.stage)).length)},{id:"handed",label:t.cHanded,n:q4(queue.filter(r=>r.stage==="HANDED_OVER").length)}];
 const shown=useMemo(()=>{
  const q=query.trim().toLowerCase();
  const list=queue.filter(r=>inChip(r)&&(!q||(nameOf(r.patientId)+" "+labelOf(r)).toLowerCase().includes(q)));
  if(sort==="wait")return [...list].sort((a,b)=>a.arrivedAt.localeCompare(b.arrivedAt));
  if(sort==="name")return [...list].sort((a,b)=>nameOf(a.patientId).localeCompare(nameOf(b.patientId),L));
  return list;
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[queue,chip,query,sort,names,L]);
 const listHead=[t.patient,t.priority,t.waiting,t.where];
 const listRows=shown.map(r=>[nameOf(r.patientId),r.emergency&&!r.priorityCode?t.emergencyWord:priorityName(r.priorityCode)??t.notTriaged,durationText(waitMinutes(r.arrivedAt,now),L),(t[("st"+r.stage) as keyof EmText] as string)+(r.consultationPoint?" · "+r.consultationPoint:"")]);
 const sheetNode=sheet.sheet(t.v_patients,<table><thead><tr>{listHead.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{listRows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table>);
 const patients=<>
  {sheetNode}
  <div className="cx-card">
   <Chips items={chips} value={chip} onChange={setChip} label={t.v_patients}/>
   <div className="cx-bar fil">
    <label className="cx-search"><Search aria-hidden="true"/><span className={dwm.sr}>{t.searchLabel}</span><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t.search} autoComplete="off"/></label>
    <label className="fsel">{t.sort}<select value={sort} onChange={e=>setSort(e.target.value as typeof sort)}><option value="urgent">{t.sUrgent}</option><option value="wait">{t.sWait}</option><option value="name">{t.sName}</option></select></label>
    <span className="cx-count" role="status">{shown.length} / {queue.length}</span>
   </div>
   {queueState?<StateMessage {...queueState}/>:shown.length===0?<Empty>{queue.length===0?t.empty:t.nothingHere}</Empty>:
    <Table cols={[...listHead,""]} rows={shown.map(r=>({key:r.caseId,urgent:isUrgentRow(r),cells:[who(r),prioPill(r),waitOf(r),<>{stagePill(r)}{r.consultationPoint&&<small>{r.consultationPoint}</small>}</>,openBtn(r)]}))}/>}
   {hasRows(loaded.queue)&&loaded.queue!.more&&<p className="note" role="status">{t.truncated}</p>}
  </div>
  <div className="listtools">
   <Btn icon={Download} label={t.exportList} disabled={!shown.length} onClick={()=>csv("emergency-patients.csv",listHead,listRows)}/>
   <Btn icon={Printer} label={t.printList} disabled={!shown.length} onClick={()=>sheet.print(t.v_patients)}/>
  </div></>;

 /* ---------- New arrival ---------- */
 const arrival=<>
  <Card title={t.v_arrival} id="em-arr"><p className="note">{t.arrivalNote}</p><EmergencyIntakeWorkbench/></Card>
  <Card title={t.ambulance} id="em-amb"><p className="note"><Ambulance aria-hidden="true" width={14} height={14}/> {t.ambulanceNone}</p></Card></>;

 /* ---------- Shift handover ---------- */
 const handoverState=phaseState(loaded.handovers,t,L,reads.reload);
 const handover=<Card title={t.handoverTitle} id="em-ho" extra={<Link className="button-secondary b" href={screenRoute(SCREENS.handover)}><MessagesSquare aria-hidden="true"/><span>{t.handoverWrite}</span></Link>}>
  <p className="note">{t.handoverNote}</p>
  {handoverState?<StateMessage {...handoverState}/>:handovers.length===0?<Empty>{t.handoverNone}</Empty>:
   <Table cols={[t.patient,t.priority,t.waiting,""]} rows={handovers.map(r=>({key:r.caseId,urgent:isUrgentRow(r),cells:[<b key="n">{nameOf(r.patientId)}</b>,prioPill(r),waitOf(r),<OpenLink key="o" href={qs(SCREENS.handover,r.caseId,r.patientId)} patientId={r.patientId} label={t.open}/>]}))}/>}
 </Card>;

 /* ---------- Screens without a service ---------- */
 const notConnected=(title:string,why:string,links:{href:string;label:string;icon:LucideIcon}[])=><Card title={title} id="em-nc">
  <p className="note" role="status"><Info aria-hidden="true" width={14} height={14}/> <b>{t.nc_title}.</b> {why}</p>
  {links.length>0&&<div className="cx-row">{links.map(l=><Link key={l.href} className="button-secondary b" href={l.href}><l.icon aria-hidden="true"/><span>{l.label}</span></Link>)}</div>}</Card>;

 const helpItems:[LucideIcon,string,string,(()=>void)|null,string?][]=[
  [UserPlus,t.h1,t.h1d,()=>go("arrival")],[ClipboardList,t.h2,t.h2d,null,screenRoute(SCREENS.queue)],[Activity,t.h3,t.h3d,null,screenRoute(SCREENS.reassess)],
  [MessagesSquare,t.h4,t.h4d,null,screenRoute(SCREENS.handover)],[Siren,t.h5,t.h5d,()=>go("mass")]];
 const help=<Card title={t.helpTitle} id="em-help"><ul className={"linked "+dwm.flat}>{helpItems.map(([I,a,b,fn,href])=><li key={a}>
  {fn?<button type="button" className="button-secondary b" onClick={fn}><I aria-hidden="true"/><span>{a}</span></button>:<Link className="button-secondary b" href={href!}><I aria-hidden="true"/><span>{a}</span></Link>}
  <p className="note">{b}</p></li>)}</ul></Card>;

 const body:Record<View,ReactNode>={
  home,patients,arrival,handover,help,
  mass:<MassCasualtyView t={t} lang={L}/>,
  reports:<TriageFiguresView t={t} lang={L}/>,
  resus:notConnected(t.nc_resus,t.nc_resusWhy,[{href:screenRoute(SCREENS.queue),label:t.goTriage,icon:ClipboardList}]),
  obs:notConnected(t.nc_obs,t.nc_obsWhy,[{href:screenPath("M04-S04"),label:t.goBedBoard,icon:BedDouble}]),
  leaving:notConnected(t.nc_leaving,t.nc_leavingWhy,[{href:screenRoute(SCREENS.handover),label:t.handoverWrite,icon:MessagesSquare}]),
  stock:notConnected(t.nc_stock,t.nc_stockWhy,[{href:screenPath("M22-S03"),label:t.goStock,icon:PackageOpen}]),
  settings:notConnected(t.nc_settings,t.nc_settingsWhy,[{href:screenRoute(SCREENS.assess),label:t.goPolicy,icon:Settings}]),
 };
 const headIcon:Record<View,LucideIcon>=Object.fromEntries(VIEWS.map(v=>[v.id,v.icon])) as Record<View,LucideIcon>;

 return <Dw n="10" home={view==="home"} attrs={{"data-emergency-workspace":"","data-view":view,lang:L}}>
  <Head icon={headIcon[view]} title={t[VIEW_TEXT[view]] as string} sub={t.sub}>
   <span className="note" data-emergency-updated="">{reads.lastOk?t.updated.replace("{t}",clock(new Date(reads.lastOk).toISOString())):t.never}</span>
   <button type="button" className="button-secondary b" onClick={()=>setLang(L==="fr"?"en":"fr")} aria-label="Language / Langue"><span>{L==="fr"?"English":"Français"}</span></button>
  </Head>
  <Tabs label={t.menu} value={view} onChange={v=>go(v as View)} items={VIEWS.map(v=>({id:v.id,label:t[VIEW_TEXT[v.id]] as string,icon:v.icon,note:v.off?t.notConnectedTab:undefined}))}/>
  {!reads.online&&<p className="note" role="alert"><WifiOff aria-hidden="true" width={14} height={14}/> {t.offline}</p>}
  {body[view]}
 </Dw>;
}
