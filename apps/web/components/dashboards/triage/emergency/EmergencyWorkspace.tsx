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
import {showTime} from "../../../../lib/facility-profile";
import {dashboardProfile} from "../../../../lib/app-shell/role-nav.mjs";
import {useShellLanguage} from "../../../../lib/app-shell/lang-sync";
import {usePatientNames} from "../../../../lib/app-shell/patient-names";
import {hasRows,queueLabel,type QueueRow} from "../../../../lib/dashboards/triage.mjs";
import {useNurseSheet} from "../../../nursing/NursePrintSheet";
import {EM,type EmText,type Lang} from "./emergency-text";
import {useEmergencyReads} from "./useEmergencyReads";
import {MassCasualtyView,ReportsView} from "./EmergencyViews";
import {ArrivalView,HandoverView,HelpView,HomeView,ListView,ObsView,SettingsView,StockView} from "./EdScreens";
import {CaseView} from "./EdCase";
import {EdProvider} from "./ed-context";
import {caseStates,useBoard} from "./ed-events";
import {useBoardRows} from "./ed-board-rows";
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
 const boardRows=useBoardRows(states,known);
 const queue=[...triageRows,...boardRows];
 const handovers=(hasRows(loaded.handovers)?loaded.handovers!.rows??[]:[]) as QueueRow[];
 const names=usePatientNames([...queue,...handovers].map(r=>r.patientId));
 const [now,setNow]=useState(()=>new Date());
 useEffect(()=>{setNow(new Date());},[loaded]);
 const [docNode,setDocNode]=useState<ReactNode>(null);
 const sheet=useNurseSheet(L);
 const [docTitle,setDocTitle]=useState("");

 const go=(v:View,p:Record<string,string|null>={})=>navigate({view:v==="home"?null:v,role:askedRole,...p});
 const value=useMemo(()=>({
  role,L,t,loaded,labels,queue,handovers,
  queueState:phaseState(loaded.queue,t,L,reads.reload),handoverState:phaseState(loaded.handovers,t,L,reads.reload),
  nameOf:(id:string)=>names(id)??t.nameUnknown,
  labelOf:(r:QueueRow)=>queueLabel(Math.max(0,queue.findIndex(q=>q.caseId===r.caseId)),L),
  priorityName:(code:string|null)=>{if(!code)return null;const l=(labels??[]).find(x=>x.code===code);return l?(L==="fr"?l.fr:l.en):code;},
  now,params,go,reload:reads.reload,person,board,states,
  // eslint-disable-next-line react-hooks/exhaustive-deps
 }),[role,L,loaded,labels,queue,handovers,names,now,params.toString(),reads.reload,person,board.value]);

 const key=params.get("key");
 const allowed=MENUS[role].includes(view)||(!!caseId&&MENUS[role].includes("patients"));
 const nav=(k:string|null)=>go(view,{key:k});
 let body:ReactNode;
 if(!allowed)body=<><Head icon={ShieldAlert} title={L==="fr"?"Non autorisé":"Not allowed"} sub={L==="fr"?"Votre poste ne permet pas d’ouvrir cette page.":"Your job cannot open this page."}><Btn primary label={L==="fr"?"Revenir":"Back to work"} onClick={()=>go("home")}/></Head></>;
 else if(caseId)body=<CaseView caseId={caseId}/>;
 else switch(view){
  case "home":body=<HomeView/>;break;
  case "arrival":body=<ArrivalView/>;break;
  case "patients":case "resus":case "leaving":body=<ListView kind={view}/>;break;
  case "obs":body=<ObsView/>;break;
  case "handover":body=<HandoverView keyId={key} nav={nav}/>;break;
  case "mass":body=<MassCasualtyView keyId={key} nav={nav}/>;break;
  case "stock":body=<StockView keyId={key} nav={nav}/>;break;
  case "reports":body=<ReportsView/>;break;
  case "settings":body=<SettingsView/>;break;
  case "notices":body=<NotificationsView/>;break;
  default:body=<HelpView/>;
 }
 const ctx=useMemo(()=>({L,doc:(title:string,node:ReactNode)=>{setDocNode(node);setDocTitle(title);sheet.print(title);}}),[L,sheet]);
 return <div className={ems.ws}>
  <Dw wrap={Dw10} home={view==="home"&&!caseId} attrs={{"data-emergency-workspace":"","data-view":view,lang:L}}>
   <DwCtx.Provider value={ctx}><EdProvider value={value}>
    {(!profile||askedRole)&&<label className="fsel" style={{marginBottom:8}}>{L==="fr"?"Écrans du poste":"Screens of the job"}
     <select value={role} onChange={e=>navigate({view:null,role:e.target.value})}>{ROLES.map(r=><option key={r} value={r}>{ROLE_TITLE[r][L==="fr"?1:0]}</option>)}</select></label>}
    {!reads.online&&<p className="note" role="alert"><WifiOff aria-hidden="true" width={14} height={14}/> {t.offline}</p>}
    {body}
    {view==="home"&&!caseId&&<p className="note" data-emergency-updated="">{reads.lastOk?t.updated.replace("{t}",showTime(new Date(reads.lastOk).toISOString())):t.never}</p>}
    {profile===null&&askedRole===null&&<NotConnected title={L==="fr"?"Poste inconnu":"Job not known"} why={L==="fr"?"Le profil de votre poste n’est pas connu ; les écrans de l’infirmière-cheffe sont affichés. Les services décident de ce que vous pouvez faire.":"Your job profile is not known, so the charge nurse screens are shown. The services decide what you may do."}/>}
   </EdProvider></DwCtx.Provider>
  </Dw>
  {sheet.sheet(docTitle,docNode)}</div>;
}
