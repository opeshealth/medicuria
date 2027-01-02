"use client";
/**
 * The department screens of the drawn emergency workspace (10-emergency.html), one function each:
 *  My work (a home per job), New arrival, the patient lists (all, resuscitation, leaving), Observation beds, Shift handover, Stock requests,
 *  Emergency settings and Help. Real data: the M03 facility queue and the hospital's priority names; the M22 department stock requests.
 *  Everything the drawing shows that no service records yet is drawn in full with a "Not connected" line saying why; its actions are disabled.
 */
import {Activity,Ambulance,BedDouble,CircleHelp,ClipboardList,Download,Eye,HeartPulse,History,Info,MessagesSquare,PackageCheck,PackageOpen,Pencil,Play,Plus,Printer,Search,Settings,ShieldCheck,Siren,UserPlus,Users,Check,X,type LucideIcon} from "lucide-react";
import {useCallback,useEffect,useMemo,useState} from "react";
import {CriticalAlert,StateMessage} from "../../kit";
import {Alerts,Banner,Bars,Btn,Card,Chips,Crumb,Empty,Fnote,Head,Kpis,Kv,ListTools,NcTable,Pill,Row,SetupPage,Table,Tile,Tiles,Timeline,dwm,useForms,type PillTone,type SetSection} from "../../dw/dw";
import {useMayChange,useMayRead,useModuleOn} from "../../../../lib/app-shell/viewer-access";
import {useCurrentStaff} from "../../../app-shell/CurrentStaff";
import {facilityDayOf,facilityToday,homeTime,showTime} from "../../../../lib/facility-profile";
import {nextForTriage,waitsForPayment} from "../../../../lib/triage/next-patient.mjs";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {SCREENS,attentionStates,durationText,edBoard,hasRows,prioritySegments,screenRoute,urgentFigures,urgentView,waitMinutes} from "../../../../lib/dashboards/triage.mjs";
import {failure,getRequest,listRequests,type Failure,type StockRequest,type StockRequestSummary} from "../../../../lib/stock-requests/api";
import {DEPT_STATUS,DEPT_TONE} from "../../../../lib/stock-requests/labels";
import {EmergencyIntakeWorkbench} from "../../../triage/EmergencyIntakeWorkbench";
import {downloadCsv} from "./EmergencyViews";
import {paperTable,printNurse} from "../../../nursing/NursePrintSheet";
import {edForm,type FormCtx,type FormId} from "./ed-forms";
import {useMass} from "./ed-m29";
import {usePendingOutcomes,useProvisional} from "./useEdAdt";
import {RESULT_WORDS,reloadResusList,useResusList,type ResusRecord} from "./ed-resus";
import {useHandoverCommands,useHandovers,type Handover} from "./ed-handover";
import {MODE_WORDS,latestSteps,OUTCOME_WORDS,STAGE_WORDS,refusalText,reviewOverdue,sendEscalationAlert,toConfirm,ownOutcome,useEdSettings,useSaveSettings,usePreAlerts,usePreAlertCommands,type PreAlert,useSettingsProposals,useDecideProposal,word} from "./ed-events";
import {staffName,useStaffNames} from "../../../notes/use-staff-names";
import {NotShown,BEING_STAGES,DOCTOR_STAGES,WAITING_DOCTOR,doctorList,hasLeft,inCare,OpenCase,OpenLink,PriorityPill,StagePill,TRIAGE_STAGES,Wait,Who,isUrgentRow,waitingEmergency,BEFORE_CALL,targetOf,useEd,useOrderNote,useTrEd} from "./ed-context";
import {alertVerdict,listState,UNREAD_ALERTS,type ListState} from "../../../../lib/dashboards/alert-verdict.mjs";
import {sessionMemory} from "../../../../lib/ui/session-memory";
import {stepHref} from "../../../stock-office/open-step";
import {MENUS,PAGE} from "./ed-config";
import {whoChanges} from "../../../../lib/facility-configuration/setting-rights.mjs";
import {usePriorityRight} from "../../../../lib/triage/priority-names";
import {ConsentCheckNotice} from "../../../triage/ConsentCheckNotice";
import {consentUnanswered,consentWords} from "../../../../lib/triage/consent-unanswered.mjs";
import type {EmText} from "./emergency-text";
import {confirmEnding} from "../../../ui/confirm-ending";

/** The case last opened, for "Resume" on My work. In memory only: it names a patient. */
const lastCase=sessionMemory<[string,string]>("medicuria.emergency.resume");
export const rememberCase=(caseId:string,patientId:string)=>lastCase.keep([caseId,patientId]);
const readResume=()=>lastCase.read();

/** Opens one of the drawn forms with the hospital's own priority names. */
export function useEdForms(){
 const ed=useEd();const tr=useTrEd();const forms=useForms();
 const levels=useMemo<[string,string][]>(()=>(ed.labels??[]).map(l=>[l.code,ed.L==="fr"?l.fr:l.en]),[ed.labels,ed.L]);
 const make=useCallback((id:FormId,x:Partial<FormCtx>={})=>edForm(id,tr,{levels,stockNewHref:"/workforce/stock-requests/new",...x}),[tr,levels]);
 const open=useCallback((id:FormId,x?:Partial<FormCtx>)=>forms.open(make(id,x)),[forms,make]);
 const refresh=useCallback((id:FormId,x?:Partial<FormCtx>)=>forms.refresh(make(id,x)),[forms,make]);
 return {open,refresh,node:forms.node};
}

/* ====================================================== My work ====================================================== */
export function HomeView(){
 const ed=useEd();const {role,t,L,queue,loaded,queueState,now,go,labels,person}=ed;const tr=useTrEd();
 const mass=useMass(false);
 const f=useEdForms();
 const [resume,setResume]=useState<[string,string]|null>(null);
 useEffect(()=>{setResume(readResume());},[]);
 const {states,board:obsBoard}=ed;
 const inDept=queue.filter(r=>!hasLeft(r,states.get(r.caseId)));
 const toTriage=inDept.filter(r=>TRIAGE_STAGES.has(r.stage)&&!states.get(r.caseId)?.outcome);// Somebody who left while waiting is not called again.
 // The triage queue is read; the patients already past triage are still on their way: no empty list and no total is claimed for them yet.
 const laterWaiting=!!loaded.queue?.waiting;
 const forDoctor=doctorList(queue,states,labels,!laterWaiting);
 // The doctor's "Take next" opens the record of the first one. For the others it opens the hand-over screen, which needs a priority.
 const ready=forDoctor.filter(r=>DOCTOR_STAGES.has(r.stage));
 const main=role==="triage"?toTriage:role==="doctor"?forDoctor:role==="director"?[]:inDept;
 const orderNote=useOrderNote(main);
 // To triage: an emergency first, then the longest wait of today, then who is left from an earlier day.
 const triageNext=nextForTriage(toTriage,facilityToday(),facilityDayOf);
 const unpaid=toTriage.filter(waitsForPayment).length;
 const next=role==="triage"?triageNext:role==="doctor"?forDoctor[0]:triageNext??ready[0];
 const title=role==="triage"?t.toTriage:role==="doctor"?t.waitingDoctor:role==="director"?tr("Outcomes to confirm","Issues à confirmer"):t.inDept;
 const clinical=role==="nurse"||role==="doctor"||role==="charge";
 const q4=(v:number)=>queueState?"—":v;
 // "Nothing waiting" is said to the doctor only when the patients in care are known too: the board was read, and each of its open cases.
 const unread=role==="doctor"&&(obsBoard.value===undefined?{kind:"loading" as const,message:t.loading,lang:L}
  :typeof obsBoard.value!=="object"||[...states.values()].some(c=>c.stage&&!c.outcome&&!queue.some(r=>r.caseId===c.caseId))?{kind:"unavailable" as const,message:t.unavailable,lang:L,onRetry:ed.reload,retryLabel:t.retry}:null);
 const said=toTriage.filter(r=>!r.emergency&&BEFORE_CALL.has(r.stage)&&waitingEmergency(r)).length; // sent as an emergency by reception, not looked at yet
 const figures=urgentFigures(loaded).map(f=>f.key==="emergency"&&f.count!==undefined?{...f,count:f.count+said}:f);const fview=urgentView(figures);
 const attention=fview.shown.filter(x=>x.count!==undefined&&x.count>0);
 const attentionKey:Record<string,keyof EmText["uOne"]>={emergency:"uEmergency",reassess:"uReassess",holds:"uHolds",handovers:"uHandovers"};
 const ed2=edBoard(loaded.queue,{labels:labels??null,lang:L,now,unrankedLabel:t.notTriaged});
 // "By priority" counts the patients of the lists of this page (those waiting for triage, registered at reception, included), from the signed triage only (T2).
 const byPriority=ed2?prioritySegments(inDept,{labels:labels??null,lang:L,unrankedLabel:t.notTriaged}).segments:null;
 const latest=latestSteps(inDept,states.values(),5);
 const canArrival=useMayRead("emergencyIntake")&&MENUS[role].includes("arrival"),mayTriage=useMayRead("triageEntry");
 const resumeRow=resume?queue.find(r=>r.caseId===resume[0]):undefined;
 const st=mass.status;
 // The ward-stay outcomes are read by those who propose or confirm them; anybody else sees the emergency outcomes alone.
 const mayStays=useMayRead("bedOutcomes"),outcomes=usePendingOutcomes(role==="director"&&mayStays);
 const boardGap=obsBoard.value===undefined?{kind:"loading" as const,message:t.loading,lang:L}:typeof obsBoard.value!=="object"?{kind:"unavailable" as const,message:t.unavailable,lang:L,onRetry:ed.reload,retryLabel:t.retry}:null;
 // The triage nurse sees the figure too, as drawn; the service lets who reads the triage queue read it.
 const resusList=useResusList(clinical||role==="triage");
 const resusRunning=Array.isArray(resusList)?resusList.filter(x=>x.running).length:undefined;
 const provisional=useProvisional(role==="clerk");
 // 10-H1: emergency outcomes nobody confirmed yet, from the department board; the ward-stay outcomes stay listed below them for the director.
 const confirmable=role==="director"||role==="doctor"?[...states.values()].filter(toConfirm).sort((a,b)=>String(a.outcomeAt).localeCompare(String(b.outcomeAt))):[];
 const openOutcome=(c:{caseId:string;patientId:string})=>go("patients",{case:c.caseId,patient:c.patientId,tab:"outcome",key:null});
 // The own outcome that waits for another person is only opened: the service refuses its author.
 const me=useCurrentStaff(),outcomeRule=useEdSettings(confirmable.length>0).value;
 const confirmTable=<Table cols={[t.patient,tr("Outcome","Issue"),tr("Decided","Décidée"),""]} rows={confirmable.slice(0,8).map(c=>({key:c.caseId,cells:[ed.nameOf(c.patientId),word(OUTCOME_WORDS,c.outcome,L==="fr"),c.outcomeAt?homeTime(c.outcomeAt):"—",ownOutcome(c,outcomeRule,me)?<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>openOutcome(c)}/>:<Btn key="o" icon={Check} label={tr("Confirm","Confirmer")} onClick={()=>openOutcome(c)}/>]}))}/>;
 // 10-H10: observation reviews past their time, for the people who do them. 10-H5: ambulances announced and not here yet, for everyone.
 const late=clinical?[...states.values()].filter(c=>reviewOverdue(c,now)):[];
 const pre=usePreAlerts();
 // T8: the tick only when every list behind the card was read; the observation board and the resuscitations count for those who act on them.
 const attnStates=[...attentionStates(loaded),...(clinical?[obsBoard.value,resusList].filter(v=>v!=="denied").map((v):ListState=>consentUnanswered(v)?"unread":listState(v)):[])];
 const clear=(states:ListState[])=>{const v=alertVerdict(states);return v==="clear"?<Empty>{t.nothingUrgent}</Empty>
  :v==="loading"?<StateMessage kind="loading" message={t.loading} lang={L}/>:<StateMessage kind="unavailable" message={UNREAD_ALERTS[L]} lang={L} onRetry={ed.reload} retryLabel={t.retry}/>;};
 const coming=Array.isArray(pre.value)?pre.value.filter(p=>!p.outcome):[];
 const outWord=(o:string)=>o==="DISCHARGED"?tr("Discharge","Sortie"):o==="LEFT_AGAINST_ADVICE"?tr("Left against advice","Sortie contre avis médical"):o==="DECEASED"?tr("Death","Décès"):o==="ADMISSION_CANCELLED"?tr("Admission cancelled","Admission annulée"):o;
 return <>
  {st&&typeof st!=="string"&&st.level!=="NORMAL"&&<Alerts label={t.mcStatus}><CriticalAlert id="mass-status" title={st.level==="MASS_CASUALTY"?t.mcMass:t.mcAlert} detail={[st.incident,st.location].filter(Boolean).join(" · ")} href="/workforce/emergency?view=mass" actionLabel={tr("Open board","Ouvrir le tableau")}/></Alerts>}
  {coming.length>0&&<Alerts label={t.ambulance}>{coming.map(p=><CriticalAlert key={p.alertId} id={"ambulance-"+p.alertId} title={tr("Ambulance expected ","Ambulance attendue ")+homeTime(p.expectedAt)} detail={p.what+" · "+p.from}
    href={canArrival?"/workforce/emergency?view=arrival":undefined} actionLabel={canArrival?t.uOpen:undefined}/>)}</Alerts>}
  <div className="hero">
   <div className="greet"><span>{t.welcome}</span><b>{person??PAGE.home[L]}</b><span suppressHydrationWarning>{(L==="fr"?ROLE_FR:ROLE_EN)[role]} · {homeTime(now.toISOString())}</span></div>
   {/* The doctor starts from the emergency file: "Start treatment" there records the step that keeps the patient in the department lists. */}
   {next&&(role==="doctor"||!mayTriage)?<Btn primary icon={Play} label={t.takeNext} onClick={()=>go("patients",{case:next.caseId,patient:next.patientId,tab:null,key:null})}/>:next?<OpenLink href={targetOf(next)} patientId={next.patientId} label={t.takeNext} primary icon={Play}/>:forDoctor[0]&&role!=="triage"&&role!=="director"?<Btn primary icon={Play} label={t.takeNext} onClick={()=>go("patients",{case:forDoctor[0].caseId,patient:forDoctor[0].patientId,tab:null,key:null})}/>:<Btn primary icon={Play} label={t.takeNext} why={queueState?queueState.message:laterWaiting&&role!=="triage"?t.loading:unpaid&&role==="triage"?tr("Everybody left waits for payment.","Tous les autres attendent le paiement."):unread?unread.message:t.nothingWaiting}/>}
   {unpaid&&role!=="doctor"&&role!=="director"?<span role="status" data-triage-unpaid={unpaid}>{unpaid===1?tr("1 patient waits for payment","1 patient attend le paiement"):unpaid+tr(" patients wait for payment"," patients attendent le paiement")}</span>:null}
   {canArrival?<Btn icon={UserPlus} label={t.newArrival} onClick={()=>go("arrival")}/>:<Btn icon={Search} label={t.findPatient} onClick={()=>go("patients")}/>}
   <Btn icon={History} label={tr("Resume","Reprendre")} onClick={()=>resumeRow&&go("patients",{case:resumeRow.caseId,patient:resumeRow.patientId})} why={resumeRow?undefined:tr("Nothing to resume","Rien à reprendre")}/>
  </div>
  <Kpis items={[
   {label:t.kInDept,value:laterWaiting?"—":q4(inDept.length),icon:Users,go:()=>go("patients")},
   {label:t.kTriage,value:q4(toTriage.length),icon:ClipboardList,tone:toTriage.length?"warn":undefined,go:()=>go("patients")},
   {label:t.kResus,value:resusRunning===undefined?"—":resusRunning,icon:HeartPulse,tone:resusRunning===undefined?"off":resusRunning?"warn":undefined,hint:resusRunning!==undefined?undefined:!(clinical||role==="triage")||resusList==="denied"?tr("Shown to the care team","Visible par l’équipe de soins"):resusList==="unavailable"?tr("Could not be read","Lecture impossible"):t.loading,go:clinical?()=>go("resus"):undefined},
   {label:t.kObs,value:obsBoard.value&&typeof obsBoard.value==="object"?obsBoard.value.observationBedsInUse:"—",icon:BedDouble,tone:obsBoard.value&&typeof obsBoard.value==="object"?undefined:"off",hint:obsBoard.value&&typeof obsBoard.value==="object"?undefined:obsBoard.value===undefined?t.loading:t.unavailable,go:clinical?()=>go("obs"):undefined},
  ]}/>
  <div className="home2">
   <div>
    <Card title={title} id="em-main">
     {role==="director"&&confirmable.length>0&&confirmTable}
     {role==="director"&&!mayStays?(confirmable.length>0?null:boardGap?<StateMessage {...boardGap}/>:<Empty>{tr("Nothing waiting.","Rien en attente.")}</Empty>):role==="director"?(Array.isArray(outcomes)?(outcomes.length===0?confirmable.length>0?null:<Empty>{tr("Nothing waiting.","Rien en attente.")}</Empty>
      :<Table cols={[t.patient,tr("Outcome","Issue"),tr("Proposed","Proposée"),""]} rows={outcomes.slice(0,8).map(o=>({key:o.outcomeId,cells:[ed.nameOf(o.patientId),outWord(o.outcome),homeTime(o.proposedAt),<Btn key="o" icon={Check} label={tr("Confirm","Confirmer")} href={screenRoute("M04-S07")}/>]}))}/>)
      :<NcTable cols={[t.patient,t.priority,t.waiting,""]} why={outcomes===null?t.loading:outcomes==="denied"?tr("Your role may not read the outcomes waiting for confirmation.","Votre rôle ne peut pas lire les issues en attente de confirmation."):tr("The outcomes could not be read. Try again later.","Les issues n’ont pas pu être lues. Réessayez plus tard.")}/>)
      :queueState?<StateMessage {...queueState}/>:main.length===0&&laterWaiting&&role!=="triage"?<StateMessage kind="loading" message={t.loading} lang={L}/>:main.length===0&&unread?<StateMessage {...unread}/>:main.length===0&&(loaded.queue?.unanswered||consentUnanswered(obsBoard.value))?null:main.length===0?<Empty>{tr("Nothing waiting.","Rien en attente.")}</Empty>
      :<Table cols={[t.patient,t.priority,t.waiting,""]} rows={main.slice(0,8).map(r=>({key:r.caseId,urgent:isUrgentRow(r),cells:[<Who key="w" r={r}/>,<PriorityPill key="p" r={r}/>,role==="doctor"&&inCare(r,states.get(r.caseId))?<span key="t"><Wait r={r}/> <small>{states.get(r.caseId)?.stage?word(STAGE_WORDS,states.get(r.caseId)!.stage,L==="fr"):t.stHANDED_OVER}</small></span>:<Wait key="t" r={r}/>,<OpenCase key="o" r={r}/>]}))}/>}
     {orderNote&&!queueState&&<p className="note" role="status" data-order-unread="">{orderNote}</p>}
    </Card>
    {role==="doctor"&&confirmable.length>0&&<Card title={tr("Outcomes to confirm","Issues à confirmer")} id="em-confirm">{confirmTable}</Card>}
    <Card title={t.latest} id="em-latest">
     <p className="note">{t.latestSub}</p>
     {queueState?<div style={queueState.kind==="loading"?{minBlockSize:"13rem"}:undefined}><StateMessage {...queueState}/></div>:<Timeline empty={t.nothingHere} items={latest.map(x=>{const row=inDept.find(r=>r.caseId===x.caseId);
      return {key:x.caseId,what:ed.nameOf(x.patientId),meta:homeTime(x.at)+" · "+(x.outcome?word(OUTCOME_WORDS,x.outcome,L==="fr"):x.stage?word(STAGE_WORDS,x.stage,L==="fr"):row?tr("Arrived","Arrivé")+" · "+ed.labelOf(row):tr("Arrived","Arrivé"))};})}/>}
    </Card>
   </div>
   <div>
    <Card title={t.attention} id="em-attn">
     {role==="clerk"||role==="director"?<>{(()=>{const list=role==="clerk"?provisional:outcomes;const n=Array.isArray(list)?(role==="clerk"&&provisional!=="denied"&&provisional!=="unavailable"&&provisional?.total!==undefined?provisional.total:list.length+(role==="director"?confirmable.length:0)):role==="director"?confirmable.length:0; // clerk: uncapped total
      return n>0?<Alerts label={t.attention}><CriticalAlert id={role==="clerk"?"ed-provisional":"ed-outcomes"} title={role==="clerk"?n+" "+tr("identities to complete","identités à compléter"):n+" "+tr("outcomes to confirm","issues à confirmer")} href={role==="director"&&confirmable.length>0?"/workforce/emergency?view=leaving":screenRoute(role==="clerk"?"M01-S05":"M04-S07")} actionLabel={t.uOpen}/></Alerts>:typeof list==="string"?null:clear(role==="clerk"?[listState(provisional)]:[...(mayStays?[listState(outcomes)]:[]),listState(obsBoard.value)]);})()}
      {(role==="clerk"?provisional:outcomes)==="denied"||(role==="clerk"?provisional:outcomes)==="unavailable"?<NotShown why={role==="clerk"?provisional==="denied"?tr("Your job may not read the identities left to complete.","Votre poste ne permet pas de lire les identités à compléter."):tr("The identities left to complete could not be read. Try again in a moment.","Les identités à compléter n’ont pas pu être lues. Réessayez dans un instant."):outcomes==="denied"?tr("Your job may not read the outcomes of ward stays.","Votre poste ne permet pas de lire les issues des séjours."):tr("The outcomes of ward stays could not be read. Try again in a moment.","Les issues des séjours n’ont pas pu être lues. Réessayez dans un instant.")}/>:null}
      {role==="director"&&<Fnote>{tr("Emergency accesses to review are on the access review screen.","Les accès d’urgence à revoir sont sur l’écran de revue des accès.")}</Fnote>}</>

      :fview.allLocked?<StateMessage kind="denied" message={t.denied} lang={L}/>:attention.length>0?
       <Alerts label={t.attention}>{attention.map(x=><CriticalAlert key={x.key} id={x.key} title={(x.more?"+":"")+x.count+" "+(x.count===1&&!x.more?t.uOne[attentionKey[x.key]]:t[attentionKey[x.key]])} href={screenRoute(x.screen)} actionLabel={t.uOpen}/>)}</Alerts>
       :late.length>0||(clinical&&(resusRunning??0)>0)?null:queueState&&queueState.kind!=="loading"?<StateMessage {...queueState}/>:clear(attnStates)}
     {/* Some lists gave alerts and another could not be read: said under the alerts, so the card never looks complete. */}
     {role!=="clerk"&&role!=="director"&&!fview.allLocked&&(attention.length>0||late.length>0||(clinical&&(resusRunning??0)>0))&&alertVerdict(attnStates)==="unread"&&<NotShown why={UNREAD_ALERTS[L]}/>}
     {late.length>0&&<Alerts label={t.attention}>{late.map(c=><CriticalAlert key={c.caseId} id={"obs-"+c.caseId} title={tr("Observation review overdue: ","Revue d’observation en retard : ")+ed.nameOf(c.patientId)} detail={[c.observationBed,tr("Due ","Prévue ")+homeTime(c.reviewDueAt!)].filter(Boolean).join(" · ")} href={"/workforce/emergency?view=patients&case="+c.caseId+"&patient="+c.patientId+"&tab=obs"} actionLabel={t.uOpen}/>)}</Alerts>}
     {clinical&&(resusRunning??0)>0&&<Alerts label={t.attention}><CriticalAlert id="ed-resus-running" title={resusRunning+" "+(resusRunning===1?tr("resuscitation running","réanimation en cours"):tr("resuscitations running","réanimations en cours"))} href="/workforce/emergency?view=resus" actionLabel={t.uOpen}/></Alerts>}
    </Card>
    <Card title={t.byPriority} id="em-prio">
     {byPriority?<Bars items={byPriority.map(g=>[g.label,g.value] as [string,number])} empty={t.nothingHere}/>:<StateMessage {...(queueState??{kind:"loading",message:t.loading,lang:L})}/>}
     {ed2?.more&&!loaded.queue?.unanswered&&<p className="note"><Info aria-hidden="true" width={14} height={14}/> {t.truncated}</p>}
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
 const [notice,setNotice]=useState(""),[arrived,setArrived]=useState<PreAlert|null>(null);
 const recordPre=async(v:Record<string,string>)=>{const e=await preCmd.record(v.what??"",v.from??"",Number(v.eta??"0"));if(e)return refusalText(e,L==="fr");
  // Urgent message to the doctor on duty and the emergency team (settings m37.doctorOnDutyRole and m37.emergencyAlertRole); the red line on My work shows it to everyone.
  const title=tr("Ambulance pre-alert","Pré-alerte ambulance"),text=(v.what??"").trim()+" · "+(v.from??"").trim()+" · "+(v.eta??"")+" min";
  const told=await Promise.all([sendEscalationAlert("DOCTOR",title,text,L),sendEscalationAlert("CHARGE",title,text,L)]);
  setNotice(told.every(x=>x==="told")?tr("Pre-alert saved. The doctor on duty and the emergency team were told.","Pré-alerte enregistrée. Le médecin de garde et l’équipe des urgences sont prévenus."):tr("Pre-alert saved and shown on My work, but a message is not confirmed as received: call the doctor and the charge nurse.","Pré-alerte enregistrée et visible sur Mon travail, mais rien ne confirme qu’un message a été reçu : appelez le médecin et l’infirmière-cheffe."));};
 /** "Arrived" brings the clerk to the arrival form, with what was announced. The pre-alert stays listed until the patient is registered ("Done"), so
  *  an ambulance patient nobody registered is not lost from every list. */
 const arrive=(p:PreAlert)=>{setNotice("");setArrived(p);const form=document.getElementById("em-arr");form?.scrollIntoView({block:"start"});form?.querySelector<HTMLElement>("input,select,button")?.focus();};
 const registered=async()=>{if(!arrived)return;const e=await preCmd.close(arrived.alertId,"ARRIVED");if(e){setNotice(refusalText(e,L==="fr"));return;}setArrived(null);};
 return <>
  <Head icon={UserPlus} title={t.v_arrival} sub={tr("Register first. Unknown details stay empty. Care is never delayed for payment or papers.","Enregistrez d’abord. Les informations inconnues restent vides. Les soins ne sont jamais retardés.")}/>
  {/* 10-emergency New arrival: one card with the drawn form in its order (Already registered?, Arrival mode *, Name, Sex, Estimated age,
      Presenting concern, Accompanying person, Register arrival). Fields the intake service does not take yet are drawn switched off with the reason. */}
  {notice&&<p className="note" role="status">{notice}</p>}
  {arrived&&<Banner icon={Ambulance} title={tr("Register this patient now","Enregistrez ce patient maintenant")} action={<Btn icon={Check} label={tr("Registered: remove the pre-alert","Enregistré : retirer la pré-alerte")} onClick={()=>void registered()}/>}>{tr("Arrived by ambulance","Arrivé en ambulance")+" · "+arrived.what+" · "+arrived.from}</Banner>}
  <Card id="em-arr"><EmergencyIntakeWorkbench embedded/></Card>
  <Card title={t.ambulance} id="em-amb" extra={<Btn icon={Ambulance} label={tr("Record pre-alert","Noter une pré-alerte")} onClick={()=>f.open("prealert",{run:{prealert:recordPre}})}/>}>
   {Array.isArray(pre.value)?(pre.value.length?<Table cols={[tr("Expected","Attendu"),tr("What","Motif"),tr("From","De"),""]} rows={pre.value.map(p=>({key:p.alertId,cells:[showTime(p.expectedAt),p.what,p.from,
     p.outcome?<Pill key="o" tone={p.outcome==="ARRIVED"?"ok":undefined}>{p.outcome==="ARRIVED"?tr("Arrived","Arrivé"):tr("Cancelled","Annulée")}</Pill>
      :<Row key="a">{arrived?.alertId===p.alertId&&<Pill tone="warn">{tr("Arrived, not registered yet","Arrivé, pas encore enregistré")}</Pill>}<Btn primary icon={Check} label={tr("Has arrived","Est arrivé")} onClick={()=>arrive(p)}/><Btn icon={X} label={tr("Cancel","Annuler")} onClick={()=>void confirmEnding(L,tr("Cancel the pre-alert","Annuler la pré-alerte"),p.what+" · "+p.from,tr("The team no longer expects this ambulance.","L’équipe n’attend plus cette ambulance.")).then(yes=>{if(yes)void preCmd.close(p.alertId,"CANCELLED").then(e=>setNotice(e?refusalText(e,L==="fr"):""));})}/></Row>]}))}/>
     :<Empty>{tr("No ambulance announced.","Aucune ambulance annoncée.")}</Empty>)
    :<NcTable cols={[tr("Expected","Attendu"),tr("What","Motif"),tr("From","De"),""]} why={pre.value===undefined?t.loading:t.unavailable}/>}
  </Card>
  {f.node}</>;
}

/* ====================================================== Patient lists ====================================================== */
type ListKind="patients"|"resus"|"leaving";
export function ListView({kind}:{kind:ListKind}){
 const mayArrive=useMayRead("emergencyIntake");
 const ed=useEd();const {t,L,queue,queueState,now,role,go}=ed;const tr=useTrEd();
 const [chip,setChip]=useState("all");
 const [query,setQuery]=useState(""),[sort,setSort]=useState<"urgent"|"wait"|"name">("urgent"),[arrival,setArrival]=useState("");
 // E28: the arrival filter lists the hospital's own arrival modes (emergency settings, V711), filtering on the mode recorded for the case
 // (or the intake channel when none was recorded). Until the settings are read, the drawing's modes are offered.
 const edSet=useEdSettings();
 const arrivalOpts=edSet.value&&typeof edSet.value==="object"&&edSet.value.arrivalModes.length?edSet.value.arrivalModes:["WALK_IN","AMBULANCE","REFERRAL"];
 const page=PAGE[kind];
 const {board,states}=ed;
 const boardOk=!!board.value&&typeof board.value==="object";
 // V710 stages: the latest recorded stage of a case still without an outcome; leaving lists cases moved to leaving or with an outcome today.
 const inStage=(r:{caseId:string},st:string)=>{const c=states.get(r.caseId);return !!c&&!c.outcome&&c.stage===st;};
 const isLeaving=(r:{caseId:string})=>{const c=states.get(r.caseId);return !!c&&(c.stage==="LEAVING"||!!c.outcome);};
 // Drawn "Leaving: to confirm": decided and not yet confirmed (an outcome moves the patient there; no separate step is recorded).
 const leavingToConfirm=(r:{caseId:string})=>toConfirm(states.get(r.caseId))||inStage(r,"LEAVING");
 const waitsTriage=(r:typeof queue[number])=>TRIAGE_STAGES.has(r.stage)&&!states.get(r.caseId)?.outcome;
 const inChip=(r:typeof queue[number])=>chip==="all"?(kind!=="leaving"||isLeaving(r)):chip==="triage"?waitsTriage(r):chip==="being"?BEING_STAGES.has(r.stage):chip==="doctor"?WAITING_DOCTOR.has(r.stage):chip==="handed"?r.stage==="HANDED_OVER"
  :chip==="treat"?inStage(r,"TREATMENT"):chip==="obs"?inStage(r,"OBSERVATION"):chip==="leave"||chip==="confirm"?leavingToConfirm(r):false;
 const resus=useResusList(kind==="resus");
 const resusOf=useMemo(()=>new Map<string,ResusRecord>(Array.isArray(resus)?resus.map(x=>[x.caseId,x]):[]),[resus]);
 const live=kind==="patients"||(kind==="resus"&&Array.isArray(resus))||(kind==="leaving"&&boardOk);
 const shown=useMemo(()=>{
  if(!live)return [];
  const q=query.trim().toLowerCase();
  const list=queue.filter(r=>(kind!=="resus"||resusOf.has(r.caseId))&&inChip(r)&&(!arrival||(states.get(r.caseId)?.arrivalMode??r.arrivalChannel)===arrival)&&(!q||(ed.nameOf(r.patientId)+" "+ed.labelOf(r)+" "+(r.concern??"")).toLowerCase().includes(q)));
  if(sort==="wait")return [...list].sort((a,b)=>a.arrivedAt.localeCompare(b.arrivedAt));
  if(sort==="name")return [...list].sort((a,b)=>ed.nameOf(a.patientId).localeCompare(ed.nameOf(b.patientId),L));
  return list;
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[queue,chip,query,sort,live,L,ed.nameOf,kind,resusOf,arrival,states]);
 const q4=(n:number)=>queueState||!live?"—":n;
 // The patients already triaged are read after the first list: until they are here their number is unknown, never 0 (as on My work).
 const partly=!!ed.loaded.queue?.waiting,q5=(n:number)=>partly?"—":q4(n);
 const b4=(n:number)=>queueState||!boardOk?"—":n;
 // E30: the stage chips show the service's own counts (every visible case), and fall back to counting the rows read when an older service answers.
 const sc=boardOk?(board.value as {stageCounts?:Record<string,number>}).stageCounts:undefined;
 const bs=(code:string,n:number)=>!boardOk?"—":sc&&typeof sc[code]==="number"?sc[code]:b4(n);
 const chips=kind==="leaving"
  ?[{id:"all",label:t.cAll,n:b4(queue.filter(isLeaving).length)},{id:"confirm",label:tr("Leaving: to confirm","Sortie à confirmer"),n:bs("LEAVING_TO_CONFIRM",queue.filter(leavingToConfirm).length)}]
  :kind==="resus"?[]:[
   {id:"all",label:t.cAll,n:q5(queue.length)},{id:"triage",label:t.cTriage,n:q4(queue.filter(waitsTriage).length)},{id:"being",label:t.cBeing,n:q4(queue.filter(r=>BEING_STAGES.has(r.stage)).length)},
   {id:"doctor",label:t.cDoctor,n:q5(queue.filter(r=>WAITING_DOCTOR.has(r.stage)).length)},{id:"handed",label:t.cHanded,n:q5(queue.filter(r=>r.stage==="HANDED_OVER").length)},
   {id:"treat",label:tr("In treatment","En soins"),n:bs("TREATMENT",queue.filter(r=>inStage(r,"TREATMENT")).length)},{id:"obs",label:tr("In observation","En observation"),n:bs("OBSERVATION",queue.filter(r=>inStage(r,"OBSERVATION")).length)},{id:"leave",label:tr("Leaving: to confirm","Sortie à confirmer"),n:bs("LEAVING_TO_CONFIRM",queue.filter(leavingToConfirm).length)}];
 const lastCol=kind==="resus"?tr("Resuscitation","Réanimation"):kind==="leaving"?tr("Outcome","Issue"):t.where;
 const listHead=[t.patient,t.priority,t.waiting,tr("Concern","Motif"),lastCol];
 const resusWord=(x:ResusRecord|undefined)=>!x?"—":x.running?tr("Running since ","En cours depuis ")+showTime(x.startedAt):(x.result&&RESULT_WORDS[x.result]?RESULT_WORDS[x.result][L==="fr"?1:0]:tr("Ended","Terminée"))+(x.endedAt?" · "+showTime(x.endedAt):"");
 const listRows=shown.map(r=>[ed.nameOf(r.patientId),waitingEmergency(r)&&!r.priorityCode?t.emergencyWord:ed.priorityName(r.priorityCode)??t.notTriaged,durationText(waitMinutes(r.arrivedAt,now),L),r.concern??"—",kind==="resus"?resusWord(resusOf.get(r.caseId)):kind==="leaving"?outWord(r.caseId):(t[("st"+r.stage) as keyof EmText] as string)+(r.consultationPoint?" · "+r.consultationPoint:"")]);
 const byOrder=useOrderNote(shown),orderNote=sort==="urgent"?byOrder:null;
 // A paper that holds only part of the list says so, as the page does.
 const paperGaps=[...(partly?[tr("The patients already triaged were still being read: this list is not complete.","Les patients déjà triés étaient encore en cours de lecture : cette liste n’est pas complète.")]:[]),...(hasRows(ed.loaded.queue)&&ed.loaded.queue!.more&&!ed.loaded.queue!.unanswered?[t.truncated]:[])];
 // Said once at the top of the page; a resuscitation list that alone lacks patients says it in its own place.
 const unchecked=Math.max(ed.loaded.queue?.unanswered??0,consentUnanswered(board.value)),resusUnchecked=consentUnanswered(resus);
 if(unchecked||resusUnchecked)paperGaps.push(consentWords(Math.max(unchecked,resusUnchecked),L));
 const printList=()=>printNurse({kind:"list",title:page[L],warnings:paperGaps.length?paperGaps:undefined,sections:[...(orderNote?[{type:"text" as const,text:orderNote}]:[]),paperTable(listHead,listRows)]},L);
 function outWord(caseId:string){const c=states.get(caseId);return c?.outcome?word(OUTCOME_WORDS,c.outcome,L==="fr")+(c.outcomeAt?" · "+showTime(c.outcomeAt):"")+(c.outcomeConfirmedAt?"":" · "+tr("to confirm","à confirmer")):word(STAGE_WORDS,c?.stage,L==="fr");}
 const ncWhy=kind==="leaving"&&(board.value==="denied"||board.value==="unavailable")?t.unavailable:kind==="leaving"&&board.value===undefined?t.loading:kind==="resus"?(resus==="denied"||resus==="unavailable"?t.unavailable:resus===undefined?t.loading:t.nc_resusWhy):t.nc_leavingWhy;
 const sub=kind==="patients"?tr("Most urgent first.","Les plus urgents d’abord."):kind==="resus"?tr("Now and earlier today.","En cours et plus tôt."):tr("Decided, to confirm, and gone today.","Décidées, à confirmer, parties.");
 const nonChip=["treat","obs","leave","confirm"].includes(chip)&&!boardOk;
 return <>
  <Head icon={page.icon} title={page[L]} sub={sub}>{kind==="patients"&&mayArrive&&MENUS[role].includes("arrival")&&<Btn primary icon={UserPlus} label={t.newArrival} onClick={()=>go("arrival")}/>}</Head>
  <div className="cx-card">
   {chips.length>0&&<Chips items={chips} value={chip} onChange={setChip} label={page[L]}/>}
   <div className="cx-bar fil">
    <label className="cx-search"><Search aria-hidden="true"/><span className={dwm.sr}>{t.searchLabel}</span><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={tr("Name, record or concern","Nom, dossier ou motif")} autoComplete="off" disabled={!live}/></label>
    <label className="fsel">{tr("Arrival","Arrivée")}<select value={arrival} onChange={e=>setArrival(e.target.value)} disabled={!live}><option value="">{t.cAll}</option>{arrivalOpts.map(m=><option key={m} value={m}>{word(MODE_WORDS,m,L==="fr")}</option>)}</select></label>
    <label className="fsel">{t.sort}<select value={sort} onChange={e=>setSort(e.target.value as typeof sort)}><option value="urgent">{t.sUrgent}</option><option value="wait">{t.sWait}</option><option value="name">{t.sName}</option></select></label>
    <span className="cx-count" role="status">{live?shown.length+" / "+(kind==="resus"?resusOf.size:queue.length):"0 / 0"}</span>
   </div>
   {!live?<NcTable cols={[...listHead,""]} why={ncWhy}/>
    :queueState?<StateMessage {...queueState}/>:nonChip?<><Empty>{t.nothingHere}</Empty><NotShown why={board.value===undefined?t.loading:t.unavailable}/></>
    :shown.length===0&&unchecked?null:shown.length===0&&resusUnchecked?null:shown.length===0?<Empty>{partly?t.loading:queue.length===0?t.empty:t.nothingHere}</Empty>
    :<Table cols={[...listHead,""]} rows={shown.map(r=>({key:r.caseId,urgent:isUrgentRow(r),cells:[<Who key="w" r={r}/>,<PriorityPill key="p" r={r}/>,<Wait key="t" r={r}/>,r.concern??"—",kind==="resus"?<span key="s">{resusOf.get(r.caseId)?.running?<Pill tone="crit">{resusWord(resusOf.get(r.caseId))}</Pill>:resusWord(resusOf.get(r.caseId))}</span>:kind==="leaving"?<span key="s">{outWord(r.caseId)}</span>:<span key="s"><StagePill r={r}/>{r.consultationPoint&&<small>{r.consultationPoint}</small>}</span>,<OpenCase key="o" r={r}/>]}))}/>}
   {live&&partly&&<p className="note" role="status">{t.loading}</p>}
   {live&&orderNote&&<p className="note" role="status" data-order-unread="">{orderNote}</p>}
   {live&&hasRows(ed.loaded.queue)&&ed.loaded.queue!.more&&!unchecked&&<p className="note" role="status">{t.truncated}</p>}
   {!unchecked&&<ConsentCheckNotice count={resusUnchecked} lang={L} onRetry={reloadResusList}/>}
  </div>
  <ListTools>
   <Btn icon={Download} label={t.exportList} disabled={!shown.length} onClick={()=>downloadCsv("emergency-patients",[listHead,...listRows])}/>
   <Btn icon={Printer} label={t.printList} disabled={!live||!!queueState} onClick={printList}/>
  </ListTools>
  {kind!=="patients"&&!live&&<NotShown why={ncWhy}/>}</>;
}

/* ====================================================== Observation beds ====================================================== */
export function ObsView(){
 const {t,L,nameOf,queue,go,board,now,role}=useEd();const tr=useTrEd();
 // V711 beds of the hospital's settings; V710 the open case whose latest bed is each one.
 const settings=useEdSettings(),maySet=useMayChange("clinical:workflow_rules")&&MENUS[role].includes("settings");
 const beds=settings.value&&typeof settings.value==="object"?settings.value.observationBeds:null;
 const inBed=new Map((board.value&&typeof board.value==="object"?board.value.cases:[]).filter(c=>!c.outcome&&c.stage==="OBSERVATION"&&c.observationBed).map(c=>[c.observationBed as string,c]));
 const why=settings.value===undefined||board.value===undefined?t.loading:!beds||!(board.value&&typeof board.value==="object")?t.unavailable:null;
 return <>
  <Head icon={BedDouble} title={t.v_obs} sub={tr("Each bed, its patient, the plan and the next review.","Chaque lit, son patient, le plan et la prochaine revue.")}/>
  <Tiles>{beds&&beds.length>0?beds.map(b=>{const c=inBed.get(b);const row=c?queue.find(r=>r.caseId===c.caseId):undefined;
    // The next review as stored; past its time the tile turns to the overdue tone and says so in words.
    const overdue=reviewOverdue(c,now);
    return <Tile key={b} icon={BedDouble} title={b} tone={overdue?"od":undefined} lines={c?[nameOf(c.patientId),c.reviewDueAt?(overdue?tr("Review overdue since ","Revue en retard depuis "):tr("Next review ","Prochaine revue "))+showTime(c.reviewDueAt):tr("No review time set","Aucune revue prévue"),...(c.observationPlan?[tr("Plan: ","Plan : ")+c.observationPlan]:[])]:[tr("Free","Libre")]}
     onClick={row?()=>go("patients",{case:row.caseId,patient:row.patientId,tab:"obs"}):undefined}/>;})
   :<Tile icon={BedDouble} title={tr("No bed listed","Aucun lit listé")} lines={[why??tr("No observation bed is set for this hospital.","Aucun lit d’observation n’est paramétré.")]}/>}</Tiles>
  {why&&<NotShown why={why}/>}
  {/* No bed listed is a set-up still to do, not a fault: who does it, and the page for the person who may. */}
  {!why&&beds?.length===0&&<><Fnote>{maySet?tr("Add the observation beds in the emergency settings. Until then no patient can be placed in one.","Ajoutez les lits d’observation dans les paramètres des urgences. D’ici là, aucun patient ne peut y être placé."):whoChanges("clinical:workflow_rules",L)}</Fnote>
   {maySet&&<Row><Btn primary icon={Settings} label={t.v_settings} onClick={()=>go("settings")}/></Row>}</>}
  <ListTools><Btn icon={BedDouble} label={t.goBedBoard} href={screenPath("M04-S04")}/></ListTools></>;
}

/* ====================================================== Shift handover ====================================================== */
/** V640 (contract medicuria-m03-emergency-shift-handover-v1): the outgoing person writes, with the patients in the department; somebody else accepts. */
/** The service takes at most this many patients on one handover. */
const HANDOVER_MAX=100;
export function HandoverView({keyId,nav}:{keyId:string|null;nav:(k:string|null)=>void}){
 const ed=useEd();const {t,L,queue}=ed;const tr=useTrEd();const f=useEdForms();
 const {list,reload}=useHandovers(true);const staff=useStaffNames();
 const unav=tr("The handover service could not be read. Nothing was changed.","Le service des relèves n’a pas pu être lu. Rien n’a été modifié.");
 const [err,setErr]=useState<string|null>(null);
 const me=useCurrentStaff(),mayWrite=useMayRead("triageEntry");// writing and accepting need the right to do the triage
 const cmd=useHandoverCommands(reload,tr);
 const who=(id:string|null)=>staffName(staff,id,L==="fr"?"fr":"en");
 const hiddenWords=(n:number)=>tr(n+" patient(s) not shown: your role may not see them.",n+" patient(s) non affiché(s) : votre rôle ne peut pas les voir.");
 const statusPill=(h:Handover)=><Pill tone={h.status==="WAITING"?"warn":"ok"}>{h.status==="WAITING"?tr("Waiting","En attente"):tr("Accepted","Acceptée")}</Pill>;
 const where=(caseId:string)=>{const r=queue.find(q=>q.caseId===caseId);return r?(t[("st"+r.stage) as keyof EmText] as string)+(r.consultationPoint?" · "+r.consultationPoint:""):tr("No longer in the queue","Plus dans la file");};
 const state=list===undefined?<StateMessage kind="loading" message={t.loading}/>:list==="denied"?<StateMessage kind="denied" message={tr("Your role may not read shift handovers.","Votre rôle ne peut pas lire les relèves.")} lang={L}/>:list==="unavailable"?<StateMessage kind="error" message={unav} onRetry={reload} lang={L}/>:null;
 // Somebody still waiting to be opened from reception has no triage case yet: the service refuses a handover that names one.
 const present=queue.filter(r=>!ed.arrivals.has(r.caseId)&&!hasLeft(r,ed.states.get(r.caseId))),inDept=present.slice(0,HANDOVER_MAX);
 const writeRun=async(v:Record<string,string>)=>cmd.write(v.text??"",inDept.map(r=>({caseId:r.caseId,patientId:r.patientId})));
 if(keyId){
  const h=Array.isArray(list)?list.find(x=>x.reference===keyId||x.handoverId===keyId):undefined;
  // The service refuses the writer: said before the press, not after it.
  const own=!!h&&h.status==="WAITING"&&!!me&&h.writtenBy.toLowerCase()===me.toLowerCase(),ownWords=tr("You wrote this handover: somebody else must accept it.","Vous avez rédigé cette relève : une autre personne doit l’accepter.");
  const patientRows=(h?.patients??[]).map(p=>({key:p.caseId,cells:[ed.nameOf(p.patientId),where(p.caseId),(()=>{const r=queue.find(q=>q.caseId===p.caseId);return r?<OpenCase key="o" r={r}/>:"";})()]}));
  return <>
  <Crumb items={[{label:t.v_handover,go:()=>nav(null)}]} current={h?.reference??keyId}/>
  <Head icon={MessagesSquare} title={t.v_handover+" "+(h?.reference??keyId)} sub={h?who(h.writtenBy)+" · "+showTime(h.writtenAt):"—"}>
   <Btn icon={Printer} label={tr("Print","Imprimer")} onClick={h?()=>printNurse({title:tr("Shift handover","Relève"),number:h.reference,date:showTime(h.writtenAt),record:{kind:"NURSING_SHEET",ref:"handover:"+h.handoverId},warnings:h.patientsNotShown>0?[hiddenWords(h.patientsNotShown)]:undefined,
    sections:[{type:"text",title:tr("Message","Message"),text:h.message},paperTable([tr("Patient","Patient"),tr("Where","Situation")],h.patients.map(p=>[ed.nameOf(p.patientId),where(p.caseId)]),tr("Patients","Patients"))],
    signs:[{label:tr("Written by","Rédigée par"),name:who(h.writtenBy),at:showTime(h.writtenAt)}]},L):undefined} why={h?undefined:unav}/>
   {mayWrite&&<Btn primary icon={Check} label={tr("Accept handover","Accepter la relève")} onClick={h&&h.status==="WAITING"&&!own?()=>void cmd.accept(h.handoverId).then(e=>setErr(e??null)):undefined}
    why={!h?unav:own?ownWords:h.status!=="WAITING"?tr("Accepted by ","Acceptée par ")+who(h.acceptedBy)+(h.acceptedAt?" · "+showTime(h.acceptedAt):""):undefined}/>}</Head>
  {own&&<Fnote>{ownWords}</Fnote>}
  {err&&<StateMessage kind="error" message={err}/>}
  {state??(!h?<Empty>{tr("This handover is not in today’s list.","Cette relève n’est pas dans la liste du jour.")}</Empty>:<>
  <Card title={tr("Message","Message")} id="ho-m"><p style={{whiteSpace:"pre-wrap"}}>{h.message}</p>{statusPill(h)}</Card>
  <Card title={tr("Patients","Patients")} id="ho-p">{patientRows.length?<Table cols={[tr("Patient","Patient"),tr("Where","Situation"),""]} rows={patientRows}/>:<Empty>{tr("No patient was listed.","Aucun patient listé.")}</Empty>}
   {h.patientsNotShown>0&&<Fnote>{hiddenWords(h.patientsNotShown)}</Fnote>}</Card></>)}
  {f.node}</>;
 }
 return <>
  <Head icon={MessagesSquare} title={t.v_handover} sub={tr("The outgoing person writes; another accepts.","La personne sortante rédige ; une autre accepte.")}>{mayWrite&&list!=="denied"&&<Btn primary icon={Pencil} label={tr("Write handover","Rédiger la relève")} onClick={()=>f.open("handoverWrite",{run:{handoverWrite:writeRun}})}/>}</Head>
  {err&&<StateMessage kind="error" message={err}/>}
  <div className="cx-card">{state??(Array.isArray(list)&&list.length?<Table cols={[tr("Reference","Référence"),tr("From","De"),tr("Patients","Patients"),tr("Status","Statut"),""]}
   rows={list.map(h=>({key:h.handoverId,urgent:h.status==="WAITING",cells:[h.reference,who(h.writtenBy)+" · "+showTime(h.writtenAt),String(h.patientCount),statusPill(h),<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>nav(h.reference)}/>]}))}/>
   :<Empty>{tr("No handover waiting or written today.","Aucune relève en attente ni rédigée aujourd’hui.")}</Empty>)}</div>
  {present.length>inDept.length&&<p className="note" role="note">{tr("A handover lists "+HANDOVER_MAX+" patients. "+(present.length-inDept.length)+" more are in the department: name them in the message.","Une relève liste "+HANDOVER_MAX+" patients. "+(present.length-inDept.length)+" autres sont dans le service : citez-les dans le message.")}</p>}
  {/* Drawn: the handover list only. Patients handed over stay on Patients (chip "Handed over"); the second card was not drawn (W2, 18 Dec). */}
  {f.node}</>;
}

/* ====================================================== Stock requests ====================================================== */
const PRIORITY_WORD:Record<string,[string,string]>={ROUTINE:["Routine","Routine"],URGENT:["Urgent","Urgent"],EMERGENCY:["Emergency","Urgence"]};
const stockTone=(s:StockRequest["status"]):PillTone=>{const x=DEPT_TONE[s];return x==="critical"?"crit":x==="good"?"ok":x==="urgent"?"urg":x==="warning"?"warn":x==="info"?"rou":"off";};
export function StockView({keyId,nav}:{keyId:string|null;nav:(k:string|null)=>void}){
 const {t,L}=useEd();const tr=useTrEd();const f=useEdForms();const stockOn=useModuleOn("M22"),mayStock=useMayRead("stockRequests");
 const [rows,setRows]=useState<StockRequestSummary[]|null>(null);
 const [one,setOne]=useState<StockRequest|null>(null);
 const [fail,setFail]=useState<Failure|null>(null);
 const [tick,setTick]=useState(0);
 useEffect(()=>{
  if(!stockOn||!mayStock)return;// nothing is asked that can only be refused
  let live=true;setFail(null);
  (keyId?getRequest(keyId).then(v=>{if(live)setOne(v);}):listRequests({scope:"mine"}).then(v=>{if(live)setRows(v);})).catch(e=>{if(live)setFail(failure(e));});
  return()=>{live=false;};
 },[keyId,tick,stockOn,mayStock]);
 if(!stockOn||!mayStock)return <><Head icon={PackageOpen} title={t.v_stock} sub={tr("Asked from the stock office; its answer comes back here.","Demandes au magasin ; la réponse revient ici.")}/>
  <StateMessage kind={stockOn?"denied":"unavailable"} lang={L} message={stockOn?tr("Your job may not read stock requests. The administrator gives this right.","Votre poste ne permet pas de lire les demandes de stock. L’administrateur donne ce droit."):tr("The stock office is switched off at this hospital. The administrator switches it on.","Le magasin n’est pas activé dans cet hôpital. L’administrateur l’active.")}/></>;
 const prio=(p:string)=>(PRIORITY_WORD[p]??[p,p])[L==="fr"?1:0];
 const problem=fail&&<StateMessage kind={fail.kind==="denied"?"denied":fail.kind==="login"?"login":fail.kind==="notYet"?"unavailable":"error"} message={fail.kind==="denied"?tr("You do not have access to stock requests.","Vous n’avez pas accès aux demandes de stock."):fail.kind==="notYet"?tr("Department stock requests are not available to this session.","Les demandes de stock du service ne sont pas disponibles pour cette session."):tr("Stock requests could not be read. Nothing was changed.","Les demandes de stock n’ont pas pu être lues. Rien n’a été modifié.")} lang={L} onRetry={()=>setTick(n=>n+1)} retryLabel={t.retry}/>;
 if(keyId){
  const r=one?.requestNo===keyId?one:null,requestHref="/workforce/stock-requests/"+encodeURIComponent(keyId);
  return <>
   <Crumb items={[{label:t.v_stock,go:()=>nav(null)}]} current={keyId}/>
   <Head icon={PackageOpen} title={keyId} sub={r?showTime(r.createdAt):"—"}>
    {r&&<Pill tone={stockTone(r.status)}>{DEPT_STATUS[L][r.status]}</Pill>}
    {/* The receipt and the cancelling are done on the request itself, by the stock service: one link, named after the next step. */}
    {r&&(r.status==="ISSUED"||r.status==="PART_ISSUED")&&r.lines.some(l=>l.quantityIssued>l.quantityReceived)?<Btn primary icon={PackageCheck} label={tr("Confirm received","Confirmer la réception")} href={stepHref(requestHref,"receive")}/>
     :r&&["DRAFT","HEAD_APPROVAL","SUBMITTED","APPROVED"].includes(r.status)?<Btn icon={Eye} label={tr("Open or cancel the request","Ouvrir ou annuler la demande")} href={requestHref}/>
     :<Btn icon={Eye} label={tr("Open the request","Ouvrir la demande")} href={requestHref}/>}
    <Btn icon={Printer} label={tr("Print requisition","Imprimer le bon")} disabled={!r} onClick={()=>r&&printNurse({title:tr("Stock requisition","Bon de demande"),number:r.requestNo,date:showTime(r.createdAt),record:{kind:"NURSING_SHEET",ref:r.requestNo},
     sections:[{type:"text",title:tr("Reason","Motif"),text:r.reason??"—"},paperTable([tr("Item","Article"),tr("Unit","Unité"),tr("Asked","Demandé"),tr("Issued","Servi"),tr("Received","Reçu")],r.lines.map(l=>[l.title,l.unit,l.quantityRequested,l.quantityIssued,l.quantityReceived]))]},L)}/>
   </Head>
   {problem}
   {!r&&!fail&&<StateMessage kind="loading" message={t.loading} lang={L}/>}
   {r&&<><Card title={tr("Items","Articles")} id="sr-items"><Table cols={[tr("Item","Article"),tr("Unit","Unité"),tr("Asked","Demandé"),tr("Issued","Servi"),tr("Received","Reçu")]} rows={r.lines.map(l=>({key:String(l.lineNo),cells:[l.title,l.unit??"—",l.quantityRequested,l.quantityIssued,l.quantityReceived]}))}/></Card>
    <Card title={tr("History","Historique")} id="sr-hist"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={r.history.map((h,i)=>({key:String(i),what:DEPT_STATUS[L][h.toStatus],meta:showTime(h.at)+" · "+(h.actorName??"—"),note:h.note??undefined}))}/></Card></>}
   {f.node}</>;
 }
 return <>
  <Head icon={PackageOpen} title={t.v_stock} sub={tr("Asked from the stock office; its answer comes back here.","Demandes au magasin ; la réponse revient ici.")}>
   {stockOn&&<Btn primary icon={Plus} label={tr("New request","Nouvelle demande")} href="/workforce/stock-requests/new"/>}</Head>
  {problem}
  <div className="cx-card">{fail?null:rows===null?<StateMessage kind="loading" message={t.loading} lang={L}/>:rows.length===0?<Empty>{tr("No stock request.","Aucune demande de stock.")}</Empty>
   :<Table cols={[tr("Reference","Référence"),tr("Items","Articles"),tr("Priority","Priorité"),tr("Status","Statut"),""]} rows={rows.map(r=>({key:r.requestNo,cells:[<><b>{r.requestNo}</b><small>{r.requestedByName??"—"}</small></>,String(r.lineCount),prio(r.priority),<Pill key="s" tone={stockTone(r.status)}>{DEPT_STATUS[L][r.status]}</Pill>,<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>nav(r.requestNo)}/>]}))}/>}</div>
  {f.node}</>;
}

/* ====================================================== Emergency settings ====================================================== */
export function SettingsView(){
 const {t,labels,L,role}=useEd();const tr=useTrEd();
 const [at,setAt]=useState("levels"),mayLevels=usePriorityRight()!==false;
 // Offered to the two jobs that keep these settings, when their account holds the right the service asks for.
 const mayChange=useMayChange("clinical:workflow_rules"),boss=(role==="charge"||role==="director")&&mayChange;
 // V711: observation beds, arrival modes and common concerns of this hospital; a change is a new version (author, time, reason), refused by the
 // service without clinical:workflow_rules. Target times are the priority policy's; the second person for an outcome is the rule emergency.outcome_second_person in the hospital settings.
 const set=useEdSettings();const save=useSaveSettings();const forms=useForms();
 const cur=set.value&&typeof set.value==="object"?set.value:null;
 const off=cur?tr("Version ","Version ")+cur.version+(cur.changedAt?" · "+showTime(cur.changedAt):tr(" · install defaults"," · valeurs d’installation"))+". "+tr("Reassessment times are set in the priority policy. A second person for an outcome is set in the hospital settings.","Les délais de réévaluation se règlent dans la politique de priorité. La seconde personne pour l’issue se règle dans les paramètres de l’hôpital.")
  :set.value===undefined?t.loading:t.unavailable;
 const lines=(v:string)=>v.split("\n").map(x=>x.trim()).filter(Boolean);
 const edit=()=>cur&&forms.open({title:tr("Change emergency settings","Modifier les paramètres des urgences"),submit:tr("Save","Enregistrer"),
  fields:[{k:"beds",label:tr("Observation beds (one per line)","Lits d’observation (un par ligne)"),type:"textarea",value:cur.observationBeds.join("\n")},
   {k:"modes",label:tr("Arrival modes (one code per line)","Modes d’arrivée (un code par ligne)"),type:"textarea",req:true,value:cur.arrivalModes.join("\n")},
   {k:"concerns",label:tr("Common concerns (one per line; empty: the usual list)","Motifs courants (un par ligne ; vide : la liste habituelle)"),type:"textarea",value:cur.commonConcerns.join("\n")},
   {k:"preMax",label:tr("Longest ambulance pre-alert (minutes)","Pré-alerte ambulance maximale (minutes)"),type:"number",req:true,min:1,max:1440,value:String(cur.preAlertMaxMinutes??600)},
   {k:"review",label:tr("Next observation review after (minutes)","Prochaine revue d’observation après (minutes)"),type:"number",req:true,min:5,max:1440,value:String(cur.observationReviewMinutes??60)},
   {k:"two",label:tr("Changes need a second person","Les modifications exigent une seconde personne"),type:"select",req:true,options:[["yes",tr("Yes","Oui")],["no",tr("No","Non")]],value:cur.twoPerson===false?"no":"yes"}],
  run:async v=>{const e=await save(cur.version,lines(v.beds??""),lines(v.modes??""),lines(v.concerns??""),{preAlertMaxMinutes:Number(v.preMax??"600"),twoPerson:v.two!=="no",observationReviewMinutes:Number(v.review??"60")});if(e)return refusalText(e,L==="fr");set.reload();props.reload();}});
 const props=useSettingsProposals(boss);const decide=useDecideProposal();const names=useStaffNames();
 const [refused,setRefused]=useState("");
 const answer=async(id:string,decision:"APPROVED"|"REJECTED")=>{const e=await decide(id,decision);setRefused(e?refusalText(e,L==="fr"):"");set.reload();props.reload();};
 const pending=Array.isArray(props.value)?props.value:[];
 const sections:SetSection[]=[
  {id:"levels",name:tr("Priority levels","Niveaux de priorité"),icon:Siren,desc:tr("When a waiting patient is assessed again.","Quand un patient en attente est réévalué."),
   rows:(labels??[]).length?(labels??[]).map(l=>({k:l.code,label:l.code+" · "+(L==="fr"?l.fr:l.en),type:"info" as const,info:<span>{l.reassessMinutes?tr("Assess again after ","Réévaluer après ")+l.reassessMinutes+" min":tr("No time set","Aucun délai fixé")}</span>}))
    :[labels?.length===0?{k:"none",label:tr("No active priority policy","Aucune politique de priorité active"),type:"info",info:<span>{tr("The hospital director or the administrator sets it in the hospital settings.","La direction ou l’administrateur la définit dans les paramètres de l’hôpital.")}</span>}
     // Not read is not "none": the ward manager may not read the names of the levels.
     :{k:"none",label:tr("Priority levels","Niveaux de priorité"),type:"info",info:<span>{!mayLevels?tr("Your job may not read the priority levels.","Votre poste ne permet pas de lire les niveaux de priorité."):labels===undefined?t.loading:t.unavailable}</span>}]},
  {id:"beds",name:tr("Observation beds","Lits d’observation"),icon:BedDouble,rows:[{k:"beds",label:tr("Beds","Lits"),type:"chips",value:cur?.observationBeds??[]},{k:"review",label:tr("Next review after","Prochaine revue après"),type:"info",info:<span>{(cur?.observationReviewMinutes??60)+" min"}</span>}]},
  {id:"arr",name:tr("Arrival and outcome","Arrivée et issue"),icon:UserPlus,rows:[{k:"modes",label:tr("Arrival modes","Modes d’arrivée"),type:"chips",value:(cur?.arrivalModes??[]).map(m=>word(MODE_WORDS,m,L==="fr"))},{k:"concerns",label:tr("Common concerns","Motifs courants"),type:"chips",value:cur&&!cur.commonConcerns.length?[tr("Usual list","Liste habituelle")]:cur?.commonConcerns??[]},typeof cur?.outcomeSecondPerson==="boolean"?{k:"second",label:tr("A second person confirms an outcome","Seconde personne pour l’issue"),type:"toggle",value:cur.outcomeSecondPerson}
    :{k:"second",label:tr("A second person confirms an outcome","Seconde personne pour l’issue"),type:"info",info:<span>{tr("Unless your hospital lets one person do both.","Sauf si votre hôpital permet à une seule personne de faire les deux.")}</span>}]},
  {id:"safety",name:tr("Safety rules","Règles de sécurité"),icon:ShieldCheck,desc:tr("These cannot be switched off.","Non désactivables."),rows:[{k:"a",label:tr("Care is never delayed for payment or paperwork","Les soins ne sont jamais retardés"),type:"lock"},{k:"b",label:tr("Emergency access to a record is reviewed afterwards","Accès d’urgence revu après coup"),type:"lock"}]},
 ];
 return <>
  <SetupPage icon={Settings} title={t.v_settings} sub={tr("Samples, to be set and approved by the hospital’s clinicians.","À définir par les cliniciens.")+" "+(cur?.twoPerson===false?tr("A change applies at once.","Un changement s’applique aussitôt.")
   :cur?.twoPerson?tr("A change needs a second person.","Un changement exige une seconde personne.")
   :tr("A change needs a second person, unless your hospital lets one person do both.","Un changement exige une seconde personne, sauf si votre hôpital permet à une seule personne de faire les deux."))} sections={sections} at={at} onAt={setAt} off={off}/>
  {boss&&cur&&<ListTools><Btn icon={Pencil} label={tr("Change settings","Modifier les paramètres")} onClick={edit}/></ListTools>}
  {boss&&pending.length>0&&<Card title={tr("Changes waiting for a second person","Modifications en attente d’une seconde personne")} id="em-set-props">
   {refused&&<StateMessage kind="error" message={refused}/>}
   <Table cols={[tr("Proposed","Proposée"),tr("By","Par"),tr("Change","Modification"),""]} rows={pending.map(p=>({key:p.proposalId,cells:[showTime(p.proposedAt),staffName(names,p.proposedBy,L==="fr"?"fr":"en"),
    [p.observationBeds.join(", ")||"—",p.arrivalModes.join(", "),tr("pre-alert ","pré-alerte ")+p.preAlertMaxMinutes+" min",tr("review every ","revue toutes les ")+(p.observationReviewMinutes??60)+" min",p.twoPerson?tr("two-person","deux personnes"):tr("one person","une personne")].join(" · "),
    <Row key="d"><Btn icon={Check} label={tr("Approve","Approuver")} onClick={()=>void answer(p.proposalId,"APPROVED")}/><Btn icon={X} label={tr("Reject","Rejeter")} onClick={()=>void answer(p.proposalId,"REJECTED")}/></Row>]}))}/>
  </Card>}
  {forms.node}
  {!boss&&<p className="note"><Info aria-hidden="true" width={14} height={14}/> {tr("You can read these settings. Your job cannot change them.","Lecture seule : votre poste ne permet pas de les modifier.")}</p>}
  <ListTools><Btn icon={Settings} label={t.goPolicy} href={screenRoute(SCREENS.assess)}/></ListTools></>;
}

/* ====================================================== Help ====================================================== */
export function HelpView(){
 const {t,L,go,role}=useEd();const tr=useTrEd();
 // Only the tasks this job can do: a button here never opens a page that says "Not allowed".
 const mayArrive=useMayRead("emergencyIntake")&&MENUS[role].includes("arrival"),mayTriage=useMayRead("triageEntry");
 const items=([
  [UserPlus,t.h1,t.h1d,()=>go("arrival")],[ClipboardList,t.h2,t.h2d,null,screenRoute(SCREENS.queue)],[Activity,t.h3,t.h3d,null,screenRoute(SCREENS.reassess)],
  [MessagesSquare,t.h4,t.h4d,null,screenRoute(SCREENS.handover)],[Siren,t.h5,t.h5d,()=>go("mass")]] as [LucideIcon,string,string,(()=>void)|null,string?][]).filter(([,a])=>a===t.h1?mayArrive:a===t.h5||mayTriage);
 return <>
  <Head icon={CircleHelp} title={t.v_help} sub={tr("How this workspace works.","Fonctionnement.")}/>
  <Card title={t.helpTitle} id="em-help"><Kv rows={items.map(([,a,b])=>[a,b])}/>
   <Row>{items.map(([I,a,,fn,href])=>fn?<Btn key={a} icon={I} label={a} onClick={fn}/>:<Btn key={a} icon={I} label={a} href={href!}/>)}</Row></Card>
 </>;
}

