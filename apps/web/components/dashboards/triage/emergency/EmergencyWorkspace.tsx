"use client";
/**
 * The drawn emergency workspace (10-emergency.html) on the services that exist today, in the drawing's own markup and its scoped sheet (.dw-10, via Dw10).
 * The sidebar (role-nav.json, drawn entries) is the navigation: an item opens `?view=<id>` and this page follows the address, including a sidebar click
 * that does not reload the page. The job (reception, triage nurse, emergency nurse, doctor, charge nurse, medical director) comes from the shell's role
 * profile; `?role=` previews another job. Real data: the M03 queue, M29 status and casualties, statistics figures, M22 stock requests, the M37 inbox.
 * Everything else the drawing shows is drawn in full with a "Not connected" line and disabled actions (see docs/drawings/contracts-needed/10-emergency.yaml).
 */
import {Dw10} from "../../../drawn/Dw10";
import ems from "./emergency.module.css";
import {ShieldAlert,WifiOff} from "lucide-react";
import {useEffect,useMemo,useState,type ReactNode} from "react";
import {Btn,Dw,DwCtx,Head,NotConnected,useAddress} from "../../dw/dw";
import {NotificationsView} from "../../dw/dw-inbox";
import {homeTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {dashboardProfile} from "../../../../lib/app-shell/role-nav.mjs";
import {useShellLanguage} from "../../../../lib/app-shell/lang-sync";
import {usePatientNames} from "../../../../lib/app-shell/patient-names";
import {byUrgency,priorityWords} from "../../../../lib/triage/next-patient.mjs";
import {hasRows,queueLabel,type QueueRow} from "../../../../lib/dashboards/triage.mjs";
import {EM,type EmText,type Lang} from "./emergency-text";
import {useEmergencyReads} from "./useEmergencyReads";
import {useWaitingArrivals} from "../../../../lib/triage/use-waiting-arrivals";
import {WAITING_TEXT,cameAt,mergeByArrival,ticketOf,saidAtReception,saidEmergencyIn} from "../../../../lib/triage/waiting-arrivals.mjs";
import {ConsentCheckNotice} from "../../../triage/ConsentCheckNotice";
import {consentUnanswered} from "../../../../lib/triage/consent-unanswered.mjs";
import {MassCasualtyView,ReportsView} from "./EmergencyViews";
import {ArrivalView,HandoverView,HelpView,HomeView,ListView,ObsView,SettingsView,StockView} from "./EdScreens";
import {CaseView} from "./EdCase";
import {BEFORE_CALL,EdProvider,beingTreated,hasLeft} from "./ed-context";
import {useMayRead} from "../../../../lib/app-shell/viewer-access";
import {caseStates,useBoard} from "./ed-events";
import {boardRowsCut,useBoardRows} from "./ed-board-rows";
import {MENUS,ROLES,ROLE_TITLE,isView,roleOf,type View} from "./ed-config";
import {phaseState} from "./ed-phase";

export function EmergencyWorkspace({profile:shellProfile=null,person=null}:{profile?:string|null;person?:string|null}){
 /* The shell gives a job id (JOB-TRIAGENURSE); the drawn menus are keyed by the designed profile that job behaves as (R05). */
 const profile=dashboardProfile(shellProfile);
 const [lang]=useShellLanguage();
 const L:Lang=lang==="fr"?"fr":"en";
 const t=EM[L] as EmText;
 const {params,navigate}=useAddress();
 const askedRole=params.get("role");
 const role=roleOf(profile,askedRole);
 const asked=params.get("view");
 const view:View=isView(asked)?asked:"home";
 const caseId=params.get("case");
 const reads=useEmergencyReads();
 const {loaded,labels}=reads;
 const triageRows=(hasRows(loaded.queue)?loaded.queue!.rows??[]:[]) as QueueRow[];
 // Patients the doctor already took over are no longer in the triage queue, but still in the department: the board names them.
 const board=useBoard();
 const states=useMemo(()=>caseStates(board.value),[board.value]);
 const known=useMemo(()=>loaded.queue&&loaded.queue.phase!=="loading"&&!loaded.queue.waiting?new Set(triageRows.map(r=>r.caseId)):null,[loaded.queue]); // eslint-disable-line react-hooks/exhaustive-deps
 const boardRows=useBoardRows(states,known),cut=boardRowsCut(states,known);
 // Registered at reception and waiting for triage, with no case yet: the triage queue does not list them, so they are added here for the jobs that triage.
 // Everybody who may read the arrivals reads them: the ticket number and the arrival time are those of reception on every screen.
 const mayArrivals=useMayRead("arrivals"),triages=mayArrivals&&(role==="triage"||role==="nurse"||role==="charge"),mayArrive=useMayRead("emergencyIntake");
 const fromReception=useWaitingArrivals(triageRows,mayArrivals&&hasRows(loaded.queue)),toOpen=useMemo(()=>triages?fromReception.waiting:[],[triages,fromReception.waiting]),w=WAITING_TEXT[L];
 const arrivals=useMemo(()=>new Map(toOpen.map(a=>[a.caseId,a])),[toOpen]);
 const arrivalRows=toOpen.map((a):QueueRow=>({caseId:a.caseId,patientId:a.patientId,stage:"ARRIVED",arrivedAt:a.arrivedAt,emergency:false,saidEmergency:a.saidEmergency,firstLook:null,paymentState:null,paymentCheckedAt:null,...(a.owes?{paymentCleared:false}:{}),
  safetyHold:false,paused:false,manualEscalation:false,assigned:false,stationSet:false,priorityCode:null,consultationPoint:null,concern:a.said[L]}));
 // A case opened from an arrival carries no words of its own until the nurse writes some: what reception wrote is shown.
 const withSaid=triageRows.map((r):QueueRow=>({...r,concern:r.concern||saidAtReception(fromReception.arrivals,r.caseId)[L],saidEmergency:saidEmergencyIn(fromReception.arrivals,r.caseId)&&BEFORE_CALL.has(r.stage)}));
 // One order for the home, every list, the resuscitation page and what is printed: most urgent first, in the hospital's own order of priorities.
 const present=[...mergeByArrival(withSaid,arrivalRows),...boardRows].map(r=>({...r,arrivedAt:cameAt(fromReception.arrivals,r)})),queue=byUrgency(present,labels,r=>hasLeft(r,states.get(r.caseId)),r=>beingTreated(r,states.get(r.caseId)));
 const handovers=(hasRows(loaded.handovers)?loaded.handovers!.rows??[]:[]) as QueueRow[];
 // A name for every row, however long the list is; asked in the order of the service, so a change of place does not start the read again.
 const named=[...present,...handovers].map(r=>r.patientId),names=usePatientNames(named,named.length,t.nameUnknown);
 // Times follow the hospital's clock: the page is drawn again when its zone arrives. The server draws the first picture before it knows the
 // zone, and the greeting keeps that text (suppressHydrationWarning), one hour behind in Douala: the home is made afresh once in the browser.
 const zone=useFacilityProfile().timeZone??null;
 const [inBrowser,setInBrowser]=useState(false);
 useEffect(()=>{setInBrowser(true);},[]);
 const [now,setNow]=useState(()=>new Date());
 useEffect(()=>{setNow(new Date());},[loaded]);

 const go=(v:View,p:Record<string,string|null>={})=>navigate({view:v==="home"?null:v,role:askedRole,...p});
 const value=useMemo(()=>({
  role,L,t,loaded,labels,queue,handovers,
  queueState:phaseState(loaded.queue,t,L,reads.reload),handoverState:phaseState(loaded.handovers,t,L,reads.reload),
  nameOf:(id:string)=>names(id),
  labelOf:(r:QueueRow)=>ticketOf(fromReception.arrivals,r.caseId)??queueLabel(Math.max(0,queue.findIndex(q=>q.caseId===r.caseId)),L),
  priorityName:(code:string|null)=>{if(!code)return null;const l=(labels??[]).find(x=>x.code===code);return l?(L==="fr"?l.fr:l.en):priorityWords(code,L);},
  now,params,go,reload:()=>{reads.reload();void fromReception.reload();},person,board,states,arrivals,openArrival:fromReception.open,
  // eslint-disable-next-line react-hooks/exhaustive-deps
 }),[role,L,loaded,labels,queue,handovers,names,now,zone,params.toString(),reads.reload,person,board.value,arrivals,fromReception.arrivals]);

 const key=params.get("key");
 const allowed=MENUS[role].includes(view)&&(view!=="arrival"||mayArrive)||(!!caseId&&MENUS[role].includes("patients"));
 const nav=(k:string|null)=>go(view,{key:k});
 let body:ReactNode;
 if(!allowed)body=<><Head icon={ShieldAlert} title={L==="fr"?"Non autorisé":"Not allowed"} sub={L==="fr"?"Votre poste ne permet pas d’ouvrir cette page.":"Your job cannot open this page."}><Btn primary label={L==="fr"?"Revenir":"Back to work"} onClick={()=>go("home")}/></Head></>;
 else if(caseId)body=<CaseView key={caseId} caseId={caseId}/>;// A new file per patient: nothing read or typed for one is shown for another.
 else switch(view){
  case "home":body=<HomeView key={inBrowser?"browser":"server"}/>;break;
  case "arrival":body=<ArrivalView/>;break;
  case "patients":case "resus":case "leaving":body=<ListView key={view} kind={view}/>;break;
  case "obs":body=<ObsView/>;break;
  case "handover":body=<HandoverView keyId={key} nav={nav}/>;break;
  case "mass":body=<MassCasualtyView keyId={key} nav={nav}/>;break;
  case "stock":body=<StockView keyId={key} nav={nav}/>;break;
  case "reports":body=<ReportsView/>;break;
  case "settings":body=<SettingsView/>;break;
  case "notices":body=<NotificationsView/>;break;
  default:body=<HelpView/>;
 }
 const ctx=useMemo(()=>({L,doc:()=>{}}),[L]);
 return <div className={ems.ws}>
  {/* The drawn home has no visible page title: the one h1 names it "My work", as on the other drawn homes. Every other view has its own head. */}
  {allowed&&view==="home"&&!caseId&&<h1 id="my-work" className="visually-hidden">{L==="fr"?"Mon travail":"My work"}</h1>}
  <Dw wrap={Dw10} home={view==="home"&&!caseId} attrs={{"data-emergency-workspace":"","data-view":view,lang:L}}>
   <DwCtx.Provider value={ctx}><EdProvider value={value}>
    {(!profile||askedRole)&&<label className="fsel" style={{marginBottom:8}}>{L==="fr"?"Écrans du poste":"Screens of the job"}
     <select value={role} onChange={e=>navigate({view:null,role:e.target.value})}>{ROLES.map(r=><option key={r} value={r}>{ROLE_TITLE[r][L==="fr"?1:0]}</option>)}</select></label>}
    {!reads.online&&<p className="note" role="alert"><WifiOff aria-hidden="true" width={14} height={14}/> {t.offline}</p>}
    {triages&&fromReception.unread&&<p className="note" role="alert">{w.unread}</p>}
    {cut>0&&<p className="note" role="status">{L==="fr"?`Seuls les cas les plus récents sont affichés : ${cut} plus anciens ne sont pas dans cette liste.`:`Only the most recent cases are shown: ${cut} older ones are not in this list.`}</p>}
    {triages&&fromReception.hidden>0&&<p className="note" role="status">{w.hidden.replace("{n}",String(fromReception.hidden))}</p>}
    <ConsentCheckNotice count={Math.max(loaded.queue?.unanswered??0,consentUnanswered(board.value))} lang={L} onRetry={()=>{value.reload();board.reload();}}/>
    {body}
    {view==="home"&&!caseId&&<p className="note" data-emergency-updated="">{reads.lastOk?t.updated.replace("{t}",homeTime(reads.lastOk)):t.never}</p>}
    {profile===null&&askedRole===null&&<NotConnected title={L==="fr"?"Poste inconnu":"Job not known"} why={L==="fr"?"Le profil de votre poste n’est pas connu ; les écrans de l’infirmière-cheffe sont affichés. Les services décident de ce que vous pouvez faire.":"Your job profile is not known, so the charge nurse screens are shown. The services decide what you may do."}/>}
   </EdProvider></DwCtx.Provider>
  </Dw></div>;
}
