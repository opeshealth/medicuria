"use client";
/**
 * The department screens of the drawn emergency workspace (10-emergency.html), one function each:
 *  My work (a home per job), New arrival, the patient lists (all, resuscitation, leaving), Observation beds, Shift handover, Stock requests,
 *  Emergency settings and Help. Real data: the M03 facility queue and the hospital's priority names; the M22 department stock requests.
 *  Everything the drawing shows that no service records yet is drawn in full with a "Not connected" line saying why; its actions are disabled.
 */
import {Activity,Ambulance,ArrowRight,BedDouble,CircleHelp,ClipboardList,DoorOpen,Download,Eye,HeartPulse,History,Info,MessagesSquare,PackageOpen,Pencil,Play,Plus,Printer,Search,Settings,ShieldCheck,Siren,UserPlus,Users,Wifi,Check,type LucideIcon} from "lucide-react";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import {CriticalAlert,StateMessage} from "../../kit";
import {Alerts,Banner,Bars,Btn,Card,Chips,Crumb,Due,Empty,Fnote,Head,Kpis,Kv,ListTools,NcTable,NotConnected,Pill,Row,SetupPage,Table,Tile,Tiles,Timeline,dwm,useDw,useForms,type PillTone,type SetSection} from "../../dw/dw";
import {showTime} from "../../../../lib/facility-profile";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {SCREENS,durationText,edBoard,hasRows,screenRoute,urgentFigures,urgentView,waitMinutes} from "../../../../lib/dashboards/triage.mjs";
import {failure,getRequest,listRequests,type Failure,type StockRequest,type StockRequestSummary} from "../../../../lib/stock-requests/api";
import {DEPT_STATUS,DEPT_TONE} from "../../../../lib/stock-requests/labels";
import {EmergencyIntakeWorkbench} from "../../../triage/EmergencyIntakeWorkbench";
import {downloadCsv} from "./EmergencyViews";
import {edForm,type FormId} from "./ed-forms";
import {useMass} from "./ed-m29";
import {BEING_STAGES,DOCTOR_STAGES,LEFT,OpenCase,OpenLink,PriorityPill,StagePill,TRIAGE_STAGES,Wait,Who,isUrgentRow,targetOf,useEd,useTrEd} from "./ed-context";
import {MENUS,PAGE} from "./ed-config";
import type {EmText} from "./emergency-text";

const RESUME_KEY="medicuria.emergency.resume";
export const rememberCase=(caseId:string,patientId:string)=>{try{sessionStorage.setItem(RESUME_KEY,caseId+"|"+patientId);}catch{/* private mode: nothing to resume */}};
const readResume=()=>{try{const v=sessionStorage.getItem(RESUME_KEY);return v?v.split("|") as [string,string]:null;}catch{return null;}};

/** Opens one of the drawn forms with the hospital's own priority names. */
export function useEdForms(){
 const ed=useEd();const tr=useTrEd();const forms=useForms();
 const levels=useMemo<[string,string][]>(()=>(ed.labels??[]).map(l=>[l.code,ed.L==="fr"?l.fr:l.en]),[ed.labels,ed.L]);
 const open=useCallback((id:FormId,x:{reassessHref?:string;stockOpenHref?:string}={})=>forms.open(edForm(id,tr,{levels,stockNewHref:"/workforce/stock-requests/new",...x})),[forms,tr,levels]);
 return {open,node:forms.node};
}

/* ====================================================== My work ====================================================== */
export function HomeView(){
 const ed=useEd();const {role,t,L,queue,loaded,queueState,now,go,labels,person}=ed;const tr=useTrEd();
 const mass=useMass(false);
 const f=useEdForms();
 const [resume,setResume]=useState<[string,string]|null>(null);
 useEffect(()=>{setResume(readResume());},[]);
 const inDept=queue.filter(r=>!LEFT.has(r.stage));
 const toTriage=inDept.filter(r=>TRIAGE_STAGES.has(r.stage));
 const forDoctor=inDept.filter(r=>DOCTOR_STAGES.has(r.stage));
 const main=role==="triage"?toTriage:role==="doctor"?forDoctor:role==="director"?[]:inDept;
 const next=(role==="triage"?toTriage:role==="doctor"?forDoctor:toTriage.length?toTriage:forDoctor)[0];
 const title=role==="triage"?t.toTriage:role==="doctor"?t.waitingDoctor:role==="director"?tr("Outcomes to confirm","Issues à confirmer"):t.inDept;
 const clinical=role==="nurse"||role==="doctor"||role==="charge";
 const q4=(v:number)=>queueState?"—":v;
 const figures=urgentFigures(loaded);const fview=urgentView(figures);
 const attention=fview.shown.filter(x=>x.count!==undefined&&x.count>0);
 const attentionKey:Record<string,keyof EmText>={emergency:"uEmergency",reassess:"uReassess",holds:"uHolds",handovers:"uHandovers"};
 const ed2=edBoard(loaded.queue,{labels:labels??null,lang:L,now,unrankedLabel:t.notTriaged});
 const latest=[...inDept].sort((a,b)=>b.arrivedAt.localeCompare(a.arrivedAt)).slice(0,5);
 const canArrival=MENUS[role].includes("arrival");
 const resumeRow=resume?queue.find(r=>r.caseId===resume[0]):undefined;
 const st=mass.status;
 return <>
  {st&&typeof st!=="string"&&st.level!=="NORMAL"&&<Alerts label={t.mcStatus}><CriticalAlert id="mass-status" title={st.level==="MASS_CASUALTY"?t.mcMass:t.mcAlert} detail={[st.incident,st.location].filter(Boolean).join(" · ")} href="/workforce/emergency?view=mass" actionLabel={tr("Open board","Ouvrir le tableau")}/></Alerts>}
  <div className="hero">
   <div className="greet"><span>{t.welcome}</span><b>{person??PAGE.home[L]}</b><span suppressHydrationWarning>{(L==="fr"?ROLE_FR:ROLE_EN)[role]} · {showTime(now.toISOString())}</span></div>
   {next?<OpenLink href={targetOf(next)} patientId={next.patientId} label={t.takeNext} primary icon={Play}/>:<Btn primary icon={Play} label={t.takeNext} why={queueState?t.unavailable:t.nothingWaiting}/>}
   {canArrival?<Btn icon={UserPlus} label={t.newArrival} onClick={()=>go("arrival")}/>:<Btn icon={Search} label={t.findPatient} onClick={()=>go("patients")}/>}
   <Btn icon={History} label={tr("Resume","Reprendre")} onClick={()=>resumeRow&&go("patients",{case:resumeRow.caseId,patient:resumeRow.patientId})} why={resumeRow?undefined:tr("Nothing to resume","Rien à reprendre")}/>
  </div>
  <Kpis items={[
   {label:t.kInDept,value:q4(inDept.length),icon:Users,go:()=>go("patients")},
   {label:t.kTriage,value:q4(toTriage.length),icon:ClipboardList,tone:toTriage.length?"warn":undefined,go:()=>go("patients")},
   {label:t.kResus,value:"—",icon:HeartPulse,tone:"off",hint:t.notConnected,go:clinical?()=>go("resus"):undefined},
   {label:t.kObs,value:"—",icon:BedDouble,tone:"off",hint:t.notConnected,go:clinical?()=>go("obs"):undefined},
  ]}/>
  <div className="home2">
   <div>
    <Card title={title} id="em-main">
     {role==="director"?<NcTable cols={[t.patient,t.priority,t.waiting,""]} why={tr("Not connected: outcomes are not recorded by an emergency service, so none can be listed to confirm.","Non relié : les issues ne sont pas enregistrées par un service des urgences ; aucune ne peut être listée à confirmer.")}/>
      :queueState?<StateMessage {...queueState}/>:main.length===0?<Empty>{tr("Nothing waiting.","Rien en attente.")}</Empty>
      :<Table cols={[t.patient,t.priority,t.waiting,""]} rows={main.slice(0,8).map(r=>({key:r.caseId,urgent:isUrgentRow(r),cells:[<Who key="w" r={r}/>,<PriorityPill key="p" r={r}/>,<Wait key="t" r={r}/>,<OpenCase key="o" r={r}/>]}))}/>}
    </Card>
    <Card title={t.latest} id="em-latest">
     <p className="note">{t.latestSub}</p>
     {queueState?<StateMessage {...queueState}/>:<Timeline empty={t.nothingHere} items={latest.map(r=>({key:r.caseId,what:ed.nameOf(r.patientId),meta:showTime(r.arrivedAt)+" · "+ed.labelOf(r)}))}/>}
    </Card>
   </div>
   <div>
    <Card title={t.attention} id="em-attn">
     {role==="clerk"||role==="director"?<><Empty>{t.nothingUrgent}</Empty><NotConnected why={role==="clerk"?tr("Identities left to complete are not listed: no service stores the emergency file yet.","Les identités à compléter ne sont pas listées : aucun service ne conserve encore le dossier d’urgence."):tr("Outcomes to confirm and emergency accesses to review are not connected.","Les issues à confirmer et les accès d’urgence à revoir ne sont pas reliés.")}/></>
      :fview.allLocked?<StateMessage kind="denied" message={t.denied} lang={L}/>:attention.length>0?
       <Alerts label={t.attention}>{attention.map(x=><CriticalAlert key={x.key} id={x.key} title={(x.more?"+":"")+x.count+" "+t[attentionKey[x.key]]} href={screenRoute(x.screen)} actionLabel={t.uOpen}/>)}</Alerts>
       :queueState&&queueState.kind!=="loading"?<StateMessage {...queueState}/>:<Empty>{t.nothingUrgent}</Empty>}
     {clinical&&<NotConnected why={tr("Resuscitations running and observation reviews overdue are not listed: no service records them.","Les réanimations en cours et les revues d’observation en retard ne sont pas listées : aucun service ne les enregistre.")}/>}
    </Card>
    <Card title={t.byPriority} id="em-prio">
     {ed2?<Bars items={ed2.segments.map(g=>[g.label,g.value] as [string,number])} empty={t.nothingHere}/>:<StateMessage {...(queueState??{kind:"loading",message:t.loading,lang:L})}/>}
     {ed2?.more&&<p className="note"><Info aria-hidden="true" width={14} height={14}/> {t.truncated}</p>}
    </Card>
   </div>
  </div>
  {f.node}</>;
}
const ROLE_EN={clerk:"Emergency reception",triage:"Triage nurse",nurse:"Emergency nurse",doctor:"Emergency doctor",charge:"Charge nurse",director:"Medical director"};
const ROLE_FR={clerk:"Accueil des urgences",triage:"Infirmier de tri",nurse:"Infirmière des urgences",doctor:"Médecin urgentiste",charge:"Infirmière-cheffe",director:"Directrice médicale"};

/* ====================================================== New arrival ====================================================== */
export function ArrivalView(){
 const {t}=useEd();const tr=useTrEd();const f=useEdForms();
 return <>
  <Head icon={UserPlus} title={t.v_arrival} sub={tr("Register first. Unknown details stay empty. Care is never delayed for payment or papers.","Enregistrez d’abord. Les informations inconnues restent vides. Les soins ne sont jamais retardés.")}/>
  <Card id="em-arr"><p className="note">{t.arrivalNote}</p><EmergencyIntakeWorkbench embedded/></Card>
  {/* 10-emergency New arrival fields the intake service does not take yet: drawn, disabled, with the reason (18 Dec 2026 guide audit). */}
  <Card id="em-arr-more" title={tr("More about the arrival","Plus sur l’arrivée")}>
   <div className="cx-bar fil">
    <label className="fsel">{tr("Already registered? Choose the record","Déjà enregistré ? Choisir le dossier")}<select disabled title={tr("Not connected: choosing an existing record at arrival needs the intake service to accept a record.","Non relié : choisir un dossier existant à l’arrivée demande que le service d’admission accepte un dossier.")}><option>—</option></select></label>
    <label className="fsel">{tr("Sex (leave empty until examined)","Sexe (laisser vide avant l’examen)")}<select disabled title={tr("Not connected: the intake service does not take the sex yet; it is recorded at triage.","Non relié : le service d’admission ne prend pas encore le sexe ; il est saisi au tri.")}><option value="">—</option><option>{tr("Male","Masculin")}</option><option>{tr("Female","Féminin")}</option></select></label>
    <label className="fsel">{tr("Accompanying person","Accompagnant")}<input type="text" disabled title={tr("Not connected: the intake service does not store an accompanying person yet.","Non relié : le service d’admission n’enregistre pas encore d’accompagnant.")}/></label>
   </div>
   <p className="note">{tr("Not connected: these fields are not stored by the intake service yet.","Non relié : ces champs ne sont pas encore enregistrés par le service d’admission.")}</p>
  </Card>
  <Card title={t.ambulance} id="em-amb" extra={<Btn icon={Ambulance} label={tr("Record pre-alert","Noter une pré-alerte")} onClick={()=>f.open("prealert")}/>}>
   <NcTable cols={[tr("Expected","Attendu"),tr("What","Motif"),tr("From","De"),""]} why={t.ambulanceNone}/>
  </Card>
  {f.node}</>;
}

/* ====================================================== Patient lists ====================================================== */
type ListKind="patients"|"resus"|"leaving";
export function ListView({kind}:{kind:ListKind}){
 const ed=useEd();const {t,L,queue,queueState,now,role,go}=ed;const tr=useTrEd();const {doc}=useDw();
 const [chip,setChip]=useState("all");
 const [query,setQuery]=useState(""),[sort,setSort]=useState<"urgent"|"wait"|"name">("urgent");
 const page=PAGE[kind];
 const inChip=(r:typeof queue[number])=>chip==="all"?true:chip==="triage"?TRIAGE_STAGES.has(r.stage):chip==="being"?BEING_STAGES.has(r.stage):chip==="doctor"?DOCTOR_STAGES.has(r.stage):chip==="handed"?r.stage==="HANDED_OVER":false;
 const live=kind==="patients";
 const shown=useMemo(()=>{
  if(!live)return [];
  const q=query.trim().toLowerCase();
  const list=queue.filter(r=>inChip(r)&&(!q||(ed.nameOf(r.patientId)+" "+ed.labelOf(r)).toLowerCase().includes(q)));
  if(sort==="wait")return [...list].sort((a,b)=>a.arrivedAt.localeCompare(b.arrivedAt));
  if(sort==="name")return [...list].sort((a,b)=>ed.nameOf(a.patientId).localeCompare(ed.nameOf(b.patientId),L));
  return list;
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[queue,chip,query,sort,live,L,ed.nameOf]);
 const q4=(n:number)=>queueState||!live?"—":n;
 const chips=kind==="leaving"
  ?[{id:"all",label:t.cAll,n:"—"},{id:"confirm",label:tr("Leaving: to confirm","Sortie à confirmer"),n:"—"}]
  :kind==="resus"?[]:[
   {id:"all",label:t.cAll,n:q4(queue.length)},{id:"triage",label:t.cTriage,n:q4(queue.filter(r=>TRIAGE_STAGES.has(r.stage)).length)},{id:"being",label:t.cBeing,n:q4(queue.filter(r=>BEING_STAGES.has(r.stage)).length)},
   {id:"doctor",label:t.cDoctor,n:q4(queue.filter(r=>DOCTOR_STAGES.has(r.stage)).length)},{id:"handed",label:t.cHanded,n:q4(queue.filter(r=>r.stage==="HANDED_OVER").length)},
   {id:"treat",label:tr("In treatment","En soins"),n:"—"},{id:"obs",label:tr("In observation","En observation"),n:"—"},{id:"leave",label:tr("Leaving: to confirm","Sortie à confirmer"),n:"—"}];
 const lastCol=kind==="resus"?tr("Resuscitation","Réanimation"):kind==="leaving"?tr("Outcome","Issue"):t.where;
 const listHead=[t.patient,t.priority,t.waiting,tr("Concern","Motif"),lastCol];
 const listRows=shown.map(r=>[ed.nameOf(r.patientId),r.emergency&&!r.priorityCode?t.emergencyWord:ed.priorityName(r.priorityCode)??t.notTriaged,durationText(waitMinutes(r.arrivedAt,now),L),"—",(t[("st"+r.stage) as keyof EmText] as string)+(r.consultationPoint?" · "+r.consultationPoint:"")]);
 const printList=()=>doc(page[L],<table><thead><tr>{listHead.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{listRows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table>);
 const ncWhy=kind==="resus"?t.nc_resusWhy:t.nc_leavingWhy;
 const sub=kind==="patients"?tr("Most urgent first.","Les plus urgents d’abord."):kind==="resus"?tr("Now and earlier today.","En cours et plus tôt."):tr("Decided, to confirm, and gone today.","Décidées, à confirmer, parties.");
 const nonChip=["treat","obs","leave","confirm"].includes(chip);
 return <>
  <Head icon={page.icon} title={page[L]} sub={sub}>{kind==="patients"&&MENUS[role].includes("arrival")&&<Btn primary icon={UserPlus} label={t.newArrival} onClick={()=>go("arrival")}/>}</Head>
  <div className="cx-card">
   {chips.length>0&&<Chips items={chips} value={chip} onChange={setChip} label={page[L]}/>}
   <div className="cx-bar fil">
    <label className="cx-search"><Search aria-hidden="true"/><span className={dwm.sr}>{t.searchLabel}</span><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={tr("Name, record or concern","Nom, dossier ou motif")} autoComplete="off" disabled={!live}/></label>
    <label className="fsel">{tr("Arrival","Arrivée")}<select disabled title={tr("Not connected: the triage queue does not say how a patient arrived.","Non relié : la file de triage ne dit pas comment le patient est arrivé.")}><option>{t.cAll}</option><option>{tr("Walk-in","Sans rendez-vous")}</option><option>Ambulance</option><option>{tr("Referral","Référence")}</option><option>Transfer</option><option>{tr("Appointment","Rendez-vous")}</option></select></label>
    <label className="fsel">{t.sort}<select value={sort} onChange={e=>setSort(e.target.value as typeof sort)}><option value="urgent">{t.sUrgent}</option><option value="wait">{t.sWait}</option><option value="name">{t.sName}</option></select></label>
    <span className="cx-count" role="status">{live?shown.length+" / "+queue.length:"0 / 0"}</span>
   </div>
   {!live?<NcTable cols={[...listHead,""]} why={ncWhy}/>
    :queueState?<StateMessage {...queueState}/>:nonChip?<><Empty>{t.nothingHere}</Empty><NotConnected why={chip==="treat"||chip==="obs"||chip==="leave"||chip==="confirm"?tr("Treatment, observation and outcome stages are not recorded by an emergency service, so no patient can be listed under them.","Les étapes de soins, d’observation et d’issue ne sont pas enregistrées par un service des urgences ; aucun patient ne peut être listé ici."):""}/></>
    :shown.length===0?<Empty>{queue.length===0?t.empty:t.nothingHere}</Empty>
    :<Table cols={[...listHead,""]} rows={shown.map(r=>({key:r.caseId,urgent:isUrgentRow(r),cells:[<Who key="w" r={r}/>,<PriorityPill key="p" r={r}/>,<Wait key="t" r={r}/>,"—",<span key="s"><StagePill r={r}/>{r.consultationPoint&&<small>{r.consultationPoint}</small>}</span>,<OpenCase key="o" r={r}/>]}))}/>}
   {live&&hasRows(ed.loaded.queue)&&ed.loaded.queue!.more&&<p className="note" role="status">{t.truncated}</p>}
  </div>
  <ListTools>
   <Btn icon={Download} label={t.exportList} disabled={!shown.length} onClick={()=>downloadCsv("emergency-patients",[listHead,...listRows])}/>
   <Btn icon={Printer} label={t.printList} disabled={!live} onClick={printList}/>
  </ListTools>
  {kind!=="patients"&&<NotConnected why={ncWhy}/>}</>;
}

/* ====================================================== Observation beds ====================================================== */
export function ObsView(){
 const {t}=useEd();const tr=useTrEd();
 return <>
  <Head icon={BedDouble} title={t.v_obs} sub={tr("Each bed, its patient and the next review.","Chaque lit, son patient et la prochaine revue.")}/>
  <Tiles><Tile icon={BedDouble} title={tr("No bed listed","Aucun lit listé")} lines={[tr("Not connected","Non relié")]}/></Tiles>
  <NotConnected why={t.nc_obsWhy}/>
  <ListTools><Btn icon={BedDouble} label={t.goBedBoard} href={screenPath("M04-S04")}/></ListTools></>;
}

/* ====================================================== Shift handover ====================================================== */
export function HandoverView({keyId,nav}:{keyId:string|null;nav:(k:string|null)=>void}){
 const ed=useEd();const {t,handovers,handoverState}=ed;const tr=useTrEd();const f=useEdForms();const {doc}=useDw();
 const why=tr("Not connected: no service records shift handovers yet, so none can be listed, written or accepted.","Non relié : aucun service n’enregistre encore les relèves ; aucune ne peut être listée, rédigée ni acceptée.");
 if(keyId)return <>
  <Crumb items={[{label:t.v_handover,go:()=>nav(null)}]} current={keyId}/>
  <Head icon={MessagesSquare} title={t.v_handover+" "+keyId} sub="—">
   <Btn icon={Printer} label={tr("Print","Imprimer")} onClick={()=>doc(tr("Shift handover","Relève de service"),<p>—</p>)} why={why}/>
   <Btn primary icon={Check} label={tr("Accept handover","Accepter la relève")} why={why}/></Head>
  <Card title={tr("Message","Message")} id="ho-m"><NotConnected why={why}/></Card>
  <Card title={tr("Patients","Patients")} id="ho-p"><NcTable cols={[tr("Patient","Patient"),tr("Where","Situation"),""]} why={why}/></Card>
  {f.node}</>;
 return <>
  <Head icon={MessagesSquare} title={t.v_handover} sub={tr("The outgoing person writes; another accepts.","La personne sortante rédige ; une autre accepte.")}><Btn primary icon={Pencil} label={tr("Write handover","Rédiger la relève")} onClick={()=>f.open("handoverWrite")}/></Head>
  <div className="cx-card"><NcTable cols={[tr("Reference","Référence"),tr("From","De"),tr("Patients","Patients"),tr("Status","Statut"),""]} why={why}/></div>
  <Card title={t.handoverTitle} id="em-ho" extra={<Btn icon={ArrowRight} label={t.handoverWrite} href={screenRoute(SCREENS.handover)}/>}>
   <p className="note">{t.handoverNote}</p>
   {handoverState?<StateMessage {...handoverState}/>:handovers.length===0?<Empty>{t.handoverNone}</Empty>
    :<Table cols={[t.patient,t.priority,t.waiting,""]} rows={handovers.map(r=>({key:r.caseId,urgent:isUrgentRow(r),cells:[<b key="n">{ed.nameOf(r.patientId)}</b>,<PriorityPill key="p" r={r}/>,<Wait key="t" r={r}/>,<OpenLink key="o" href={targetOf(r)} patientId={r.patientId} label={t.open}/>]}))}/>}
  </Card>
  {f.node}</>;
}

/* ====================================================== Stock requests ====================================================== */
const PRIORITY_WORD:Record<string,[string,string]>={ROUTINE:["Routine","Routine"],URGENT:["Urgent","Urgent"],EMERGENCY:["Emergency","Urgence"]};
const stockTone=(s:StockRequest["status"]):PillTone=>{const x=DEPT_TONE[s];return x==="good"?"ok":x==="urgent"?"urg":x==="warning"?"warn":x==="info"?"rou":"off";};
export function StockView({keyId,nav}:{keyId:string|null;nav:(k:string|null)=>void}){
 const {t,L}=useEd();const tr=useTrEd();const f=useEdForms();const {doc}=useDw();
 const [rows,setRows]=useState<StockRequestSummary[]|null>(null);
 const [one,setOne]=useState<StockRequest|null>(null);
 const [fail,setFail]=useState<Failure|null>(null);
 const [tick,setTick]=useState(0);
 useEffect(()=>{
  let live=true;setFail(null);
  (keyId?getRequest(keyId).then(v=>{if(live)setOne(v);}):listRequests({scope:"mine"}).then(v=>{if(live)setRows(v);})).catch(e=>{if(live)setFail(failure(e));});
  return()=>{live=false;};
 },[keyId,tick]);
 const prio=(p:string)=>(PRIORITY_WORD[p]??[p,p])[L==="fr"?1:0];
 const problem=fail&&<StateMessage kind={fail.kind==="denied"?"denied":fail.kind==="login"?"login":fail.kind==="notYet"?"unavailable":"error"} message={fail.kind==="denied"?tr("You do not have access to stock requests.","Vous n’avez pas accès aux demandes de stock."):fail.kind==="notYet"?tr("Department stock requests are not available to this session.","Les demandes de stock du service ne sont pas disponibles pour cette session."):tr("Stock requests could not be read. Nothing was changed.","Les demandes de stock n’ont pas pu être lues. Rien n’a été modifié.")} lang={L} onRetry={()=>setTick(n=>n+1)} retryLabel={t.retry}/>;
 if(keyId){
  const r=one?.requestNo===keyId?one:null;
  return <>
   <Crumb items={[{label:t.v_stock,go:()=>nav(null)}]} current={keyId}/>
   <Head icon={PackageOpen} title={keyId} sub={r?showTime(r.createdAt):"—"}>
    {r&&<Pill tone={stockTone(r.status)}>{DEPT_STATUS[L][r.status]}</Pill>}
    <Btn icon={Eye} label={tr("Open the request","Ouvrir la demande")} href={"/workforce/stock-requests/"+encodeURIComponent(keyId)}/>
    <Btn icon={Plus} label={tr("Cancel request","Annuler la demande")} onClick={()=>f.open("stockCancel",{stockOpenHref:"/workforce/stock-requests/"+encodeURIComponent(keyId)})} why={r&&["SUBMITTED","APPROVED","DRAFT"].includes(r.status)?undefined:tr("Only a request not yet picked can be cancelled.","Seule une demande non encore préparée peut être annulée.")}/>
    <Btn icon={Printer} label={tr("Print requisition","Imprimer le bon")} disabled={!r} onClick={()=>r&&doc(tr("Stock requisition","Bon de demande"),<><p>{r.reason}</p><table><thead><tr><th>{tr("Item","Article")}</th><th>{tr("Asked","Demandé")}</th><th>{tr("Issued","Servi")}</th><th>{tr("Received","Reçu")}</th></tr></thead><tbody>{r.lines.map(l=><tr key={l.lineNo}><td>{l.title}</td><td>{l.quantityRequested}</td><td>{l.quantityIssued}</td><td>{l.quantityReceived}</td></tr>)}</tbody></table></>)}/>
   </Head>
   {problem}
   {!r&&!fail&&<StateMessage kind="loading" message={t.loading} lang={L}/>}
   {r&&<><Card title={tr("Items","Articles")} id="sr-items"><Table cols={[tr("Item","Article"),tr("Unit","Unité"),tr("Asked","Demandé"),tr("Issued","Servi"),tr("Received","Reçu")]} rows={r.lines.map(l=>({key:String(l.lineNo),cells:[l.title,l.unit??"—",l.quantityRequested,l.quantityIssued,l.quantityReceived]}))}/></Card>
    <Card title={tr("History","Historique")} id="sr-hist"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={r.history.map((h,i)=>({key:String(i),what:DEPT_STATUS[L][h.toStatus],meta:showTime(h.at)+" · "+(h.actorName??"—"),note:h.note??undefined}))}/></Card></>}
   {f.node}</>;
 }
 return <>
  <Head icon={PackageOpen} title={t.v_stock} sub={tr("Asked from the stock office; its answer comes back here.","Demandes au magasin ; la réponse revient ici.")}>
   <Btn primary icon={Plus} label={tr("New request","Nouvelle demande")} href="/workforce/stock-requests/new"/></Head>
  {problem}
  <div className="cx-card">{fail?null:rows===null?<StateMessage kind="loading" message={t.loading} lang={L}/>:rows.length===0?<Empty>{tr("No stock request.","Aucune demande de stock.")}</Empty>
   :<Table cols={[tr("Reference","Référence"),tr("Items","Articles"),tr("Priority","Priorité"),tr("Status","Statut"),""]} rows={rows.map(r=>({key:r.requestNo,cells:[<><b>{r.requestNo}</b><small>{r.requestedByName??"—"}</small></>,String(r.lineCount),prio(r.priority),<Pill key="s" tone={stockTone(r.status)}>{DEPT_STATUS[L][r.status]}</Pill>,<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>nav(r.requestNo)}/>]}))}/>}</div>
  {f.node}</>;
}

/* ====================================================== Emergency settings ====================================================== */
export function SettingsView(){
 const {t,labels,L,role}=useEd();const tr=useTrEd();
 const [at,setAt]=useState("levels");
 const boss=role==="charge"||role==="director";
 const off=tr("Not connected: emergency settings have no service. They are read here only where they exist; a change cannot be proposed from this page yet.","Non relié : les paramètres des urgences n’ont pas de service. Ils ne sont lus ici que là où ils existent ; un changement ne peut pas encore être proposé depuis cette page.");
 const sections:SetSection[]=[
  {id:"levels",name:tr("Priority levels","Niveaux de priorité"),icon:Siren,desc:tr("Longest wait before a patient must be seen.","Délai maximal avant prise en charge."),
   rows:(labels??[]).length?(labels??[]).map(l=>({k:l.code,label:l.code+" · "+(L==="fr"?l.fr:l.en),type:"info" as const,info:<span>{tr("Target time: not connected","Délai cible : non relié")}</span>}))
    :[{k:"none",label:tr("No active priority policy","Aucune politique de priorité active"),type:"info",info:<span>—</span>}]},
  {id:"beds",name:tr("Observation beds","Lits d’observation"),icon:BedDouble,rows:[{k:"beds",label:tr("Beds","Lits"),type:"chips",value:[]}]},
  {id:"arr",name:tr("Arrival and outcome","Arrivée et issue"),icon:UserPlus,rows:[{k:"concerns",label:tr("Common concerns","Motifs courants"),type:"chips",value:[]},{k:"second",label:tr("A second person confirms an outcome","Seconde personne pour l’issue"),type:"toggle",value:false}]},
  {id:"safety",name:tr("Safety rules","Règles de sécurité"),icon:ShieldCheck,desc:tr("These cannot be switched off.","Non désactivables."),rows:[{k:"a",label:tr("Care is never delayed for payment or paperwork","Les soins ne sont jamais retardés"),type:"lock"},{k:"b",label:tr("Emergency access to a record is reviewed afterwards","Accès d’urgence revu après coup"),type:"lock"}]},
 ];
 return <>
  <SetupPage icon={Settings} title={t.v_settings} sub={tr("Samples, to be set and approved by the hospital’s clinicians. A change needs a second person.","À définir par les cliniciens. Un changement exige une seconde personne.")} sections={sections} at={at} onAt={setAt} off={off}/>
  {!boss&&<p className="note"><Info aria-hidden="true" width={14} height={14}/> {tr("You can read these settings. Your job cannot change them.","Lecture seule : votre poste ne permet pas de les modifier.")}</p>}
  <ListTools><Btn icon={Settings} label={t.goPolicy} href={screenRoute(SCREENS.assess)}/></ListTools></>;
}

/* ====================================================== Help ====================================================== */
export function HelpView(){
 const {t,L,go}=useEd();const tr=useTrEd();
 const items:[LucideIcon,string,string,(()=>void)|null,string?][]=[
  [UserPlus,t.h1,t.h1d,()=>go("arrival")],[ClipboardList,t.h2,t.h2d,null,screenRoute(SCREENS.queue)],[Activity,t.h3,t.h3d,null,screenRoute(SCREENS.reassess)],
  [MessagesSquare,t.h4,t.h4d,null,screenRoute(SCREENS.handover)],[Siren,t.h5,t.h5d,()=>go("mass")]];
 return <>
  <Head icon={CircleHelp} title={t.v_help} sub={tr("How this workspace works.","Fonctionnement.")}/>
  <Card title={t.helpTitle} id="em-help"><Kv rows={items.map(([,a,b])=>[a,b])}/>
   <Row>{items.map(([I,a,,fn,href])=>fn?<Btn key={a} icon={I} label={a} onClick={fn}/>:<Btn key={a} icon={I} label={a} href={href!}/>)}</Row></Card>
 </>;
}

