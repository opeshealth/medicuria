"use client";
/**
 * The department screens of the drawn emergency workspace (10-emergency.html), one function each:
 *  My work (a home per job), New arrival, the patient lists (all, resuscitation, leaving), Observation beds, Shift handover, Stock requests,
 *  Emergency settings and Help. Real data: the M03 facility queue and the hospital's priority names; the M22 department stock requests.
 *  Everything the drawing shows that no service records yet is drawn in full with a "Not connected" line saying why; its actions are disabled.
 */
import {Activity,Ambulance,ArrowRight,BedDouble,CircleHelp,ClipboardList,DoorOpen,Download,Eye,HeartPulse,History,Info,MessagesSquare,PackageOpen,Pencil,Play,Plus,Printer,Search,Settings,ShieldCheck,Siren,UserPlus,Users,Wifi,Check,X,type LucideIcon} from "lucide-react";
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
import {edForm,type FormCtx,type FormId} from "./ed-forms";
import {useMass} from "./ed-m29";
import {usePendingOutcomes,useProvisional} from "./useEdAdt";
import {RESULT_WORDS,useResusList,type ResusRecord} from "./ed-resus";
import {useHandoverCommands,useHandovers,type Handover} from "./ed-handover";
import {MODE_WORDS,OUTCOME_WORDS,STAGE_WORDS,caseStates,refusalText,useBoard,useEdSettings,useSaveSettings,usePreAlerts,usePreAlertCommands,useSettingsProposals,useDecideProposal,word} from "./ed-events";
import {staffName,useStaffNames} from "../../../notes/use-staff-names";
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
 const open=useCallback((id:FormId,x:{reassessHref?:string;stockOpenHref?:string;run?:FormCtx["run"];doctors?:[string,string][];beds?:[string,string][]}={})=>forms.open(edForm(id,tr,{levels,stockNewHref:"/workforce/stock-requests/new",...x})),[forms,tr,levels]);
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
 const outcomes=usePendingOutcomes(role==="director");
 const resusList=useResusList(clinical);
 const resusRunning=Array.isArray(resusList)?resusList.filter(x=>x.running).length:undefined;
 const provisional=useProvisional(role==="clerk");
 const obsBoard=useBoard(clinical);
 const outWord=(o:string)=>o==="DISCHARGED"?tr("Discharge","Sortie"):o==="LEFT_AGAINST_ADVICE"?tr("Left against advice","Sortie contre avis"):o==="DECEASED"?tr("Death","Décès"):o==="ADMISSION_CANCELLED"?tr("Admission cancelled","Admission annulée"):o;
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
   {label:t.kResus,value:resusRunning===undefined?"—":resusRunning,icon:HeartPulse,tone:resusRunning===undefined?"off":resusRunning?"warn":undefined,hint:resusRunning===undefined?t.notConnected:undefined,go:clinical?()=>go("resus"):undefined},
   {label:t.kObs,value:obsBoard.value&&typeof obsBoard.value==="object"?obsBoard.value.observationBedsInUse:"—",icon:BedDouble,tone:obsBoard.value&&typeof obsBoard.value==="object"?undefined:"off",hint:obsBoard.value&&typeof obsBoard.value==="object"?undefined:obsBoard.value===undefined?t.loading:t.unavailable,go:clinical?()=>go("obs"):undefined},
  ]}/>
  <div className="home2">
   <div>
    <Card title={title} id="em-main">
     {role==="director"?(Array.isArray(outcomes)?(outcomes.length===0?<Empty>{tr("Nothing waiting.","Rien en attente.")}</Empty>
      :<Table cols={[t.patient,tr("Outcome","Issue"),tr("Proposed","Proposée"),""]} rows={outcomes.slice(0,8).map(o=>({key:o.outcomeId,cells:[ed.nameOf(o.patientId),outWord(o.outcome),showTime(o.proposedAt),<Btn key="o" icon={Check} label={tr("Confirm","Confirmer")} href={screenRoute("M04-S07")}/>]}))}/>)
      :<NcTable cols={[t.patient,t.priority,t.waiting,""]} why={outcomes===null?t.loading:outcomes==="denied"?tr("Your role may not read the outcomes waiting for confirmation.","Votre rôle ne peut pas lire les issues en attente de confirmation."):tr("The outcomes could not be read. Try again later.","Les issues n’ont pas pu être lues. Réessayez plus tard.")}/>)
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
     {role==="clerk"||role==="director"?<>{(()=>{const list=role==="clerk"?provisional:outcomes;const n=Array.isArray(list)?(role==="clerk"&&provisional!=="denied"&&provisional!=="unavailable"&&provisional?.total!==undefined?provisional.total:list.length):0; // clerk: uncapped total
      return n>0?<Alerts label={t.attention}><CriticalAlert id={role==="clerk"?"ed-provisional":"ed-outcomes"} title={role==="clerk"?n+" "+tr("identities to complete","identités à compléter"):n+" "+tr("outcomes to confirm","issues à confirmer")} href={screenRoute(role==="clerk"?"M01-S05":"M04-S07")} actionLabel={t.uOpen}/></Alerts>:<Empty>{t.nothingUrgent}</Empty>;})()}
      {(role==="clerk"?provisional:outcomes)==="denied"||(role==="clerk"?provisional:outcomes)==="unavailable"?<NotConnected why={role==="clerk"?tr("Identities left to complete could not be read for your role.","Les identités à compléter n’ont pas pu être lues pour votre rôle."):tr("Outcomes to confirm could not be read for your role.","Les issues à confirmer n’ont pas pu être lues pour votre rôle.")}/>:null}
      {role==="director"&&<NotConnected why={tr("Emergency accesses to review are on the access review screen.","Les accès d’urgence à revoir sont sur l’écran de revue des accès.")}/>}</>

      :fview.allLocked?<StateMessage kind="denied" message={t.denied} lang={L}/>:attention.length>0?
       <Alerts label={t.attention}>{attention.map(x=><CriticalAlert key={x.key} id={x.key} title={(x.more?"+":"")+x.count+" "+t[attentionKey[x.key]]} href={screenRoute(x.screen)} actionLabel={t.uOpen}/>)}</Alerts>
       :queueState&&queueState.kind!=="loading"?<StateMessage {...queueState}/>:<Empty>{t.nothingUrgent}</Empty>}
     {clinical&&(resusRunning??0)>0&&<Alerts label={t.attention}><CriticalAlert id="ed-resus-running" title={resusRunning+" "+tr("resuscitations running","réanimations en cours")} href="/workforce/emergency?view=resus" actionLabel={t.uOpen}/></Alerts>}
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
 const {t,L}=useEd();const tr=useTrEd();const f=useEdForms();
 const pre=usePreAlerts();const preCmd=usePreAlertCommands();
 const recordPre=async(v:Record<string,string>)=>{const e=await preCmd.record(v.what??"",v.from??"",Number(v.eta??"0"));if(e)return refusalText(e,L==="fr");};
 return <>
  <Head icon={UserPlus} title={t.v_arrival} sub={tr("Register first. Unknown details stay empty. Care is never delayed for payment or papers.","Enregistrez d’abord. Les informations inconnues restent vides. Les soins ne sont jamais retardés.")}/>
  {/* 10-emergency New arrival: one card with the drawn form in its order (Already registered?, Arrival mode *, Name, Sex, Estimated age,
      Presenting concern, Accompanying person, Register arrival). Fields the intake service does not take yet are drawn switched off with the reason. */}
  <Card id="em-arr"><EmergencyIntakeWorkbench embedded/></Card>
  <Card title={t.ambulance} id="em-amb" extra={<Btn icon={Ambulance} label={tr("Record pre-alert","Noter une pré-alerte")} onClick={()=>f.open("prealert",{run:{prealert:recordPre}})}/>}>
   {Array.isArray(pre.value)?(pre.value.length?<Table cols={[tr("Expected","Attendu"),tr("What","Motif"),tr("From","De"),""]} rows={pre.value.map(p=>({key:p.alertId,cells:[showTime(p.expectedAt),p.what,p.from,
     p.outcome?<Pill key="o" tone={p.outcome==="ARRIVED"?"ok":undefined}>{p.outcome==="ARRIVED"?tr("Arrived","Arrivé"):tr("Cancelled","Annulée")}</Pill>
      :<Row key="a"><Btn icon={Check} label={tr("Arrived","Arrivé")} onClick={()=>void preCmd.close(p.alertId,"ARRIVED")}/><Btn icon={X} label={tr("Cancel","Annuler")} onClick={()=>void preCmd.close(p.alertId,"CANCELLED")}/></Row>]}))}/>
     :<Empty>{tr("No ambulance announced.","Aucune ambulance annoncée.")}</Empty>)
    :<NcTable cols={[tr("Expected","Attendu"),tr("What","Motif"),tr("From","De"),""]} why={pre.value===undefined?t.loading:t.unavailable}/>}
  </Card>
  {f.node}</>;
}

/* ====================================================== Patient lists ====================================================== */
type ListKind="patients"|"resus"|"leaving";
export function ListView({kind}:{kind:ListKind}){
 const ed=useEd();const {t,L,queue,queueState,now,role,go}=ed;const tr=useTrEd();const {doc}=useDw();
 const [chip,setChip]=useState("all");
 const [query,setQuery]=useState(""),[sort,setSort]=useState<"urgent"|"wait"|"name">("urgent"),[arrival,setArrival]=useState("");
 const page=PAGE[kind];
 const board=useBoard();const states=useMemo(()=>caseStates(board.value),[board.value]);
 const boardOk=!!board.value&&typeof board.value==="object";
 // V710 stages: the latest recorded stage of a case still without an outcome; leaving lists cases moved to leaving or with an outcome today.
 const inStage=(r:{caseId:string},st:string)=>{const c=states.get(r.caseId);return !!c&&!c.outcome&&c.stage===st;};
 const isLeaving=(r:{caseId:string})=>{const c=states.get(r.caseId);return !!c&&(c.stage==="LEAVING"||!!c.outcome);};
 const inChip=(r:typeof queue[number])=>chip==="all"?(kind!=="leaving"||isLeaving(r)):chip==="triage"?TRIAGE_STAGES.has(r.stage):chip==="being"?BEING_STAGES.has(r.stage):chip==="doctor"?DOCTOR_STAGES.has(r.stage):chip==="handed"?r.stage==="HANDED_OVER"
  :chip==="treat"?inStage(r,"TREATMENT"):chip==="obs"?inStage(r,"OBSERVATION"):chip==="leave"||chip==="confirm"?inStage(r,"LEAVING"):false;
 const resus=useResusList(kind==="resus");
 const resusOf=useMemo(()=>new Map<string,ResusRecord>(Array.isArray(resus)?resus.map(x=>[x.caseId,x]):[]),[resus]);
 const live=kind==="patients"||(kind==="resus"&&Array.isArray(resus))||(kind==="leaving"&&boardOk);
 const shown=useMemo(()=>{
  if(!live)return [];
  const q=query.trim().toLowerCase();
  const list=queue.filter(r=>(kind!=="resus"||resusOf.has(r.caseId))&&inChip(r)&&(!arrival||r.arrivalChannel===arrival)&&(!q||(ed.nameOf(r.patientId)+" "+ed.labelOf(r)).toLowerCase().includes(q)));
  if(sort==="wait")return [...list].sort((a,b)=>a.arrivedAt.localeCompare(b.arrivedAt));
  if(sort==="name")return [...list].sort((a,b)=>ed.nameOf(a.patientId).localeCompare(ed.nameOf(b.patientId),L));
  return list;
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[queue,chip,query,sort,live,L,ed.nameOf,kind,resusOf,arrival,states]);
 const q4=(n:number)=>queueState||!live?"—":n;
 const b4=(n:number)=>queueState||!boardOk?"—":n;
 const chips=kind==="leaving"
  ?[{id:"all",label:t.cAll,n:b4(queue.filter(isLeaving).length)},{id:"confirm",label:tr("Leaving: to confirm","Sortie à confirmer"),n:b4(queue.filter(r=>inStage(r,"LEAVING")).length)}]
  :kind==="resus"?[]:[
   {id:"all",label:t.cAll,n:q4(queue.length)},{id:"triage",label:t.cTriage,n:q4(queue.filter(r=>TRIAGE_STAGES.has(r.stage)).length)},{id:"being",label:t.cBeing,n:q4(queue.filter(r=>BEING_STAGES.has(r.stage)).length)},
   {id:"doctor",label:t.cDoctor,n:q4(queue.filter(r=>DOCTOR_STAGES.has(r.stage)).length)},{id:"handed",label:t.cHanded,n:q4(queue.filter(r=>r.stage==="HANDED_OVER").length)},
   {id:"treat",label:tr("In treatment","En soins"),n:b4(queue.filter(r=>inStage(r,"TREATMENT")).length)},{id:"obs",label:tr("In observation","En observation"),n:b4(queue.filter(r=>inStage(r,"OBSERVATION")).length)},{id:"leave",label:tr("Leaving: to confirm","Sortie à confirmer"),n:b4(queue.filter(r=>inStage(r,"LEAVING")).length)}];
 const lastCol=kind==="resus"?tr("Resuscitation","Réanimation"):kind==="leaving"?tr("Outcome","Issue"):t.where;
 const listHead=[t.patient,t.priority,t.waiting,tr("Concern","Motif"),lastCol];
 const resusWord=(x:ResusRecord|undefined)=>!x?"—":x.running?tr("Running since ","En cours depuis ")+showTime(x.startedAt):(x.result&&RESULT_WORDS[x.result]?RESULT_WORDS[x.result][L==="fr"?1:0]:tr("Ended","Terminée"))+(x.endedAt?" · "+showTime(x.endedAt):"");
 const listRows=shown.map(r=>[ed.nameOf(r.patientId),r.emergency&&!r.priorityCode?t.emergencyWord:ed.priorityName(r.priorityCode)??t.notTriaged,durationText(waitMinutes(r.arrivedAt,now),L),"—",kind==="resus"?resusWord(resusOf.get(r.caseId)):kind==="leaving"?outWord(r.caseId):(t[("st"+r.stage) as keyof EmText] as string)+(r.consultationPoint?" · "+r.consultationPoint:"")]);
 const printList=()=>doc(page[L],<table><thead><tr>{listHead.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{listRows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table>);
 function outWord(caseId:string){const c=states.get(caseId);return c?.outcome?word(OUTCOME_WORDS,c.outcome,L==="fr")+(c.outcomeAt?" · "+showTime(c.outcomeAt):""):word(STAGE_WORDS,c?.stage,L==="fr");}
 const ncWhy=kind==="leaving"&&(board.value==="denied"||board.value==="unavailable")?t.unavailable:kind==="leaving"&&board.value===undefined?t.loading:kind==="resus"?(resus==="denied"||resus==="unavailable"?t.unavailable:resus===undefined?t.loading:t.nc_resusWhy):t.nc_leavingWhy;
 const sub=kind==="patients"?tr("Most urgent first.","Les plus urgents d’abord."):kind==="resus"?tr("Now and earlier today.","En cours et plus tôt."):tr("Decided, to confirm, and gone today.","Décidées, à confirmer, parties.");
 const nonChip=["treat","obs","leave","confirm"].includes(chip)&&!boardOk;
 return <>
  <Head icon={page.icon} title={page[L]} sub={sub}>{kind==="patients"&&MENUS[role].includes("arrival")&&<Btn primary icon={UserPlus} label={t.newArrival} onClick={()=>go("arrival")}/>}</Head>
  <div className="cx-card">
   {chips.length>0&&<Chips items={chips} value={chip} onChange={setChip} label={page[L]}/>}
   <div className="cx-bar fil">
    <label className="cx-search"><Search aria-hidden="true"/><span className={dwm.sr}>{t.searchLabel}</span><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={tr("Name, record or concern","Nom, dossier ou motif")} autoComplete="off" disabled={!live}/></label>
    <label className="fsel">{tr("Arrival","Arrivée")}<select value={arrival} onChange={e=>setArrival(e.target.value)} disabled={!live}><option value="">{t.cAll}</option><option value="WALK_IN">{tr("Walk-in","Sans rendez-vous")}</option><option value="AMBULANCE">Ambulance</option><option value="REFERRAL">{tr("Referral","Référence")}</option><option value="TRANSFER">Transfer</option><option value="APPOINTMENT">{tr("Appointment","Rendez-vous")}</option></select></label>
    <label className="fsel">{t.sort}<select value={sort} onChange={e=>setSort(e.target.value as typeof sort)}><option value="urgent">{t.sUrgent}</option><option value="wait">{t.sWait}</option><option value="name">{t.sName}</option></select></label>
    <span className="cx-count" role="status">{live?shown.length+" / "+(kind==="resus"?resusOf.size:queue.length):"0 / 0"}</span>
   </div>
   {!live?<NcTable cols={[...listHead,""]} why={ncWhy}/>
    :queueState?<StateMessage {...queueState}/>:nonChip?<><Empty>{t.nothingHere}</Empty><NotConnected why={board.value===undefined?t.loading:t.unavailable}/></>
    :shown.length===0?<Empty>{queue.length===0?t.empty:t.nothingHere}</Empty>
    :<Table cols={[...listHead,""]} rows={shown.map(r=>({key:r.caseId,urgent:isUrgentRow(r),cells:[<Who key="w" r={r}/>,<PriorityPill key="p" r={r}/>,<Wait key="t" r={r}/>,"—",kind==="resus"?<span key="s">{resusOf.get(r.caseId)?.running?<Pill tone="crit">{resusWord(resusOf.get(r.caseId))}</Pill>:resusWord(resusOf.get(r.caseId))}</span>:kind==="leaving"?<span key="s">{outWord(r.caseId)}</span>:<span key="s"><StagePill r={r}/>{r.consultationPoint&&<small>{r.consultationPoint}</small>}</span>,<OpenCase key="o" r={r}/>]}))}/>}
   {live&&hasRows(ed.loaded.queue)&&ed.loaded.queue!.more&&<p className="note" role="status">{t.truncated}</p>}
  </div>
  <ListTools>
   <Btn icon={Download} label={t.exportList} disabled={!shown.length} onClick={()=>downloadCsv("emergency-patients",[listHead,...listRows])}/>
   <Btn icon={Printer} label={t.printList} disabled={!live} onClick={printList}/>
  </ListTools>
  {kind!=="patients"&&!live&&<NotConnected why={ncWhy}/>}</>;
}

/* ====================================================== Observation beds ====================================================== */
export function ObsView(){
 const {t,L,nameOf,queue,go}=useEd();const tr=useTrEd();
 // V711 beds of the hospital's settings; V710 the open case whose latest bed is each one.
 const settings=useEdSettings();const board=useBoard();
 const beds=settings.value&&typeof settings.value==="object"?settings.value.observationBeds:null;
 const inBed=new Map((board.value&&typeof board.value==="object"?board.value.cases:[]).filter(c=>!c.outcome&&c.stage==="OBSERVATION"&&c.observationBed).map(c=>[c.observationBed as string,c]));
 const why=settings.value===undefined||board.value===undefined?t.loading:!beds||!(board.value&&typeof board.value==="object")?t.unavailable:null;
 return <>
  <Head icon={BedDouble} title={t.v_obs} sub={tr("Each bed, its patient and the next review.","Chaque lit, son patient et la prochaine revue.")}/>
  <Tiles>{beds&&beds.length>0?beds.map(b=>{const c=inBed.get(b);const row=c?queue.find(r=>r.caseId===c.caseId):undefined;
    return <Tile key={b} icon={BedDouble} title={b} lines={c?[nameOf(c.patientId),tr("Since ","Depuis ")+showTime(c.lastAt)]:[tr("Free","Libre")]}
     onClick={row?()=>go("patients",{case:row.caseId,patient:row.patientId,tab:"obs"}):undefined}/>;})
   :<Tile icon={BedDouble} title={tr("No bed listed","Aucun lit listé")} lines={[why??tr("No observation bed is set for this hospital.","Aucun lit d’observation n’est paramétré.")]}/>}</Tiles>
  {why&&<NotConnected why={why}/>}
  <ListTools><Btn icon={BedDouble} label={t.goBedBoard} href={screenPath("M04-S04")}/></ListTools></>;
}

/* ====================================================== Shift handover ====================================================== */
/** V640 (contract medicuria-m03-emergency-shift-handover-v1): the outgoing person writes, with the patients in the department; somebody else accepts. */
export function HandoverView({keyId,nav}:{keyId:string|null;nav:(k:string|null)=>void}){
 const ed=useEd();const {t,L,queue}=ed;const tr=useTrEd();const f=useEdForms();const {doc}=useDw();
 const {list,reload}=useHandovers(true);const staff=useStaffNames();
 const unav=tr("The handover service could not be read. Nothing was changed.","Le service des relèves n’a pas pu être lu. Rien n’a été modifié.");
 const [err,setErr]=useState<string|null>(null);
 const cmd=useHandoverCommands(reload,tr);
 const who=(id:string|null)=>staffName(staff,id,L==="fr"?"fr":"en");
 const statusPill=(h:Handover)=><Pill tone={h.status==="WAITING"?"warn":"ok"}>{h.status==="WAITING"?tr("Waiting","En attente"):tr("Accepted","Acceptée")}</Pill>;
 const where=(caseId:string)=>{const r=queue.find(q=>q.caseId===caseId);return r?(t[("st"+r.stage) as keyof EmText] as string)+(r.consultationPoint?" · "+r.consultationPoint:""):tr("No longer in the queue","Plus dans la file");};
 const state=list===undefined?<StateMessage kind="loading" message={t.loading}/>:list==="denied"?<StateMessage kind="error" message={tr("Your role may not read shift handovers.","Votre rôle ne peut pas lire les relèves.")}/>:list==="unavailable"?<StateMessage kind="error" message={unav}/>:null;
 const inDept=queue.filter(r=>!LEFT.has(r.stage)).slice(0,50);
 const writeRun=async(v:Record<string,string>)=>cmd.write(v.text??"",inDept.map(r=>({caseId:r.caseId,patientId:r.patientId})));
 if(keyId){
  const h=Array.isArray(list)?list.find(x=>x.reference===keyId||x.handoverId===keyId):undefined;
  const patientRows=(h?.patients??[]).map(p=>({key:p.caseId,cells:[ed.nameOf(p.patientId),where(p.caseId),""]}));
  return <>
  <Crumb items={[{label:t.v_handover,go:()=>nav(null)}]} current={h?.reference??keyId}/>
  <Head icon={MessagesSquare} title={t.v_handover+" "+(h?.reference??keyId)} sub={h?who(h.writtenBy)+" · "+showTime(h.writtenAt):"—"}>
   <Btn icon={Printer} label={tr("Print","Imprimer")} onClick={h?()=>doc(tr("Shift handover","Relève de service")+" "+h.reference,<><p>{who(h.writtenBy)} · {showTime(h.writtenAt)}</p><p style={{whiteSpace:"pre-wrap"}}>{h.message}</p><table><thead><tr><th>{tr("Patient","Patient")}</th><th>{tr("Where","Situation")}</th></tr></thead><tbody>{patientRows.map(r=><tr key={r.key}><td>{r.cells[0]}</td><td>{r.cells[1]}</td></tr>)}</tbody></table></>):undefined} why={h?undefined:unav}/>
   <Btn primary icon={Check} label={tr("Accept handover","Accepter la relève")} onClick={h&&h.status==="WAITING"?()=>void cmd.accept(h.handoverId).then(e=>setErr(e??null)):undefined}
    why={!h?unav:h.status!=="WAITING"?tr("Accepted by ","Acceptée par ")+who(h.acceptedBy)+(h.acceptedAt?" · "+showTime(h.acceptedAt):""):undefined}/></Head>
  {err&&<StateMessage kind="error" message={err}/>}
  {state??(!h?<Empty>{tr("This handover is not in today’s list.","Cette relève n’est pas dans la liste du jour.")}</Empty>:<>
  <Card title={tr("Message","Message")} id="ho-m"><p style={{whiteSpace:"pre-wrap"}}>{h.message}</p>{statusPill(h)}</Card>
  <Card title={tr("Patients","Patients")} id="ho-p">{patientRows.length?<Table cols={[tr("Patient","Patient"),tr("Where","Situation"),""]} rows={patientRows}/>:<Empty>{tr("No patient was listed.","Aucun patient listé.")}</Empty>}
   {h.patientsNotShown>0&&<Fnote>{tr(h.patientsNotShown+" patient(s) not shown: your role may not see them.",h.patientsNotShown+" patient(s) non affiché(s) : votre rôle ne peut pas les voir.")}</Fnote>}</Card></>)}
  {f.node}</>;
 }
 return <>
  <Head icon={MessagesSquare} title={t.v_handover} sub={tr("The outgoing person writes; another accepts.","La personne sortante rédige ; une autre accepte.")}><Btn primary icon={Pencil} label={tr("Write handover","Rédiger la relève")} onClick={()=>f.open("handoverWrite",{run:{handoverWrite:writeRun}})}/></Head>
  {err&&<StateMessage kind="error" message={err}/>}
  <div className="cx-card">{state??(Array.isArray(list)&&list.length?<Table cols={[tr("Reference","Référence"),tr("From","De"),tr("Patients","Patients"),tr("Status","Statut"),""]}
   rows={list.map(h=>({key:h.handoverId,urgent:h.status==="WAITING",cells:[h.reference,who(h.writtenBy)+" · "+showTime(h.writtenAt),String(h.patientCount),statusPill(h),<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>nav(h.reference)}/>]}))}/>
   :<Empty>{tr("No handover waiting or written today.","Aucune relève en attente ni rédigée aujourd’hui.")}</Empty>)}</div>
  {/* Drawn: the handover list only. Patients handed over stay on Patients (chip "Handed over"); the second card was not drawn (W2, 18 Dec). */}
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
 // V711: observation beds, arrival modes and common concerns of this hospital; a change is a new version (author, time, reason), refused by the
 // service without clinical:workflow_rules. Target times are the priority policy's; the second person for an outcome is not a stored setting yet.
 const set=useEdSettings();const save=useSaveSettings();const forms=useForms();
 const cur=set.value&&typeof set.value==="object"?set.value:null;
 const off=cur?tr("Version ","Version ")+cur.version+(cur.changedAt?" · "+showTime(cur.changedAt):tr(" · install defaults"," · valeurs d’installation"))+". "+tr("Target times are set in the priority policy. The second person for an outcome is not connected.","Les délais cibles se règlent dans la politique de priorité. La seconde personne pour l’issue n’est pas reliée.")
  :set.value===undefined?t.loading:t.unavailable;
 const lines=(v:string)=>v.split("\n").map(x=>x.trim()).filter(Boolean);
 const edit=()=>cur&&forms.open({title:tr("Change emergency settings","Modifier les paramètres des urgences"),submit:tr("Save","Enregistrer"),
  fields:[{k:"beds",label:tr("Observation beds (one per line)","Lits d’observation (un par ligne)"),type:"textarea",value:cur.observationBeds.join("\n")},
   {k:"modes",label:tr("Arrival modes (one code per line)","Modes d’arrivée (un code par ligne)"),type:"textarea",req:true,value:cur.arrivalModes.join("\n")},
   {k:"concerns",label:tr("Common concerns (one per line)","Motifs courants (un par ligne)"),type:"textarea",value:cur.commonConcerns.join("\n")},
   {k:"preMax",label:tr("Longest ambulance pre-alert (minutes)","Pré-alerte ambulance maximale (minutes)"),type:"number",req:true,min:1,max:1440,value:String(cur.preAlertMaxMinutes??600)},
   {k:"two",label:tr("Changes need a second person","Les modifications exigent une seconde personne"),type:"select",req:true,options:[["yes",tr("Yes","Oui")],["no",tr("No","Non")]],value:cur.twoPerson===false?"no":"yes"}],
  run:async v=>{const e=await save(cur.version,lines(v.beds??""),lines(v.modes??""),lines(v.concerns??""),{preAlertMaxMinutes:Number(v.preMax??"600"),twoPerson:v.two!=="no"});if(e)return refusalText(e,L==="fr");set.reload();props.reload();}});
 const props=useSettingsProposals(boss);const decide=useDecideProposal();const names=useStaffNames();
 const pending=Array.isArray(props.value)?props.value:[];
 const sections:SetSection[]=[
  {id:"levels",name:tr("Priority levels","Niveaux de priorité"),icon:Siren,desc:tr("Longest wait before a patient must be seen.","Délai maximal avant prise en charge."),
   rows:(labels??[]).length?(labels??[]).map(l=>({k:l.code,label:l.code+" · "+(L==="fr"?l.fr:l.en),type:"info" as const,info:<span>{tr("Target time: not connected","Délai cible : non relié")}</span>}))
    :[{k:"none",label:tr("No active priority policy","Aucune politique de priorité active"),type:"info",info:<span>—</span>}]},
  {id:"beds",name:tr("Observation beds","Lits d’observation"),icon:BedDouble,rows:[{k:"beds",label:tr("Beds","Lits"),type:"chips",value:cur?.observationBeds??[]}]},
  {id:"arr",name:tr("Arrival and outcome","Arrivée et issue"),icon:UserPlus,rows:[{k:"modes",label:tr("Arrival modes","Modes d’arrivée"),type:"chips",value:(cur?.arrivalModes??[]).map(m=>word(MODE_WORDS,m,L==="fr"))},{k:"concerns",label:tr("Common concerns","Motifs courants"),type:"chips",value:cur?.commonConcerns??[]},{k:"second",label:tr("A second person confirms an outcome","Seconde personne pour l’issue"),type:"toggle",value:false}]},
  {id:"safety",name:tr("Safety rules","Règles de sécurité"),icon:ShieldCheck,desc:tr("These cannot be switched off.","Non désactivables."),rows:[{k:"a",label:tr("Care is never delayed for payment or paperwork","Les soins ne sont jamais retardés"),type:"lock"},{k:"b",label:tr("Emergency access to a record is reviewed afterwards","Accès d’urgence revu après coup"),type:"lock"}]},
 ];
 return <>
  <SetupPage icon={Settings} title={t.v_settings} sub={tr("Samples, to be set and approved by the hospital’s clinicians. A change needs a second person.","À définir par les cliniciens. Un changement exige une seconde personne.")} sections={sections} at={at} onAt={setAt} off={off}/>
  {boss&&cur&&<ListTools><Btn icon={Pencil} label={tr("Change settings","Modifier les paramètres")} onClick={edit}/></ListTools>}
  {boss&&pending.length>0&&<Card title={tr("Changes waiting for a second person","Modifications en attente d’une seconde personne")} id="em-set-props">
   <Table cols={[tr("Proposed","Proposée"),tr("By","Par"),tr("Change","Modification"),""]} rows={pending.map(p=>({key:p.proposalId,cells:[showTime(p.proposedAt),staffName(names,p.proposedBy,L==="fr"?"fr":"en"),
    [p.observationBeds.join(", ")||"—",p.arrivalModes.join(", "),tr("pre-alert ","pré-alerte ")+p.preAlertMaxMinutes+" min",p.twoPerson?tr("two-person","deux personnes"):tr("one person","une personne")].join(" · "),
    <Row key="d"><Btn icon={Check} label={tr("Approve","Approuver")} onClick={()=>void decide(p.proposalId,"APPROVED").then(()=>{set.reload();props.reload();})}/><Btn icon={X} label={tr("Reject","Rejeter")} onClick={()=>void decide(p.proposalId,"REJECTED").then(()=>props.reload())}/></Row>]}))}/>
  </Card>}
  {forms.node}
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

