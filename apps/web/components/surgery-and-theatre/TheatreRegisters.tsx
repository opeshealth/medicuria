"use client";
/**
 * "Registers and reports" of 13-theatre.html: Documents first (Theatre list, Operation register, Sterilisation register, Implant register,
 * Incident register), then Procedures, Case states and Cycle results. The theatre list prints from the real cases (Print preview first, then On
 * screen); case figures come from the M14 reads. The sterilisation register and the cycle results come from the M14 sterilisation service
 * (cssd/cycles). The operation register prints the M14 cases that reached the operating table (in procedure, recovery, completed), from the
 * same case read as the theatre list; implants and incidents come from the M14 registers reads.
 * The period (27 December 2026) counts an operation on its planned day, a steriliser cycle on the day it started, an implant or an incident on
 * the day it was recorded; the registers print the same period. The report itself (key figures, charts, table, print, export) is components/reports.
 */
import {Printer,ChartBar} from "lucide-react";
import {useEffect,useMemo,useState} from "react";
import {stateLabel} from "../../lib/clinical/server-message";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {facilityDayOf,showTime} from "../../lib/facility-profile";
import {ReportBar,ReportBody,ReportFilter,useReportPeriod} from "../reports/ReportParts";
import {columnWord,countDays,countRows,inPeriod,type ReportDoc} from "../reports/report-model";
import {StateMessage} from "../dashboards/kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {printNurseList} from "../nursing/NursePrintSheet";
import {Card,Head} from "../drawn-work/DrawnWork";
import {nameAndDeath} from "../../lib/registry/deceased-words";
import {pick,type L} from "../drawn-work/DrawnKit";
import {w13} from "../drawn-work/words13";
import {TheatreShell} from "./TheatreShell";
import {dash,getAllCases,useTheatreCases,type CaseRow} from "./theatre-data";
import {useCssdPaged,type CssdCycle,type Programme} from "./cssd-data";
import {kindWord,type Implant,type Incident} from "./CaseIncidentsImplants";

/** Registers of the theatre: operations and steriliser cycles, to read and print. */
export function TheatreRegisters(){
 const [lang]=useShellLanguage();const l:L=lang==="fr"?"fr":"en";const w=(s:string)=>w13(l,s);
 const {phase,setPhase,load,open,cases,config}=useTheatreCases();
 const period=useReportPeriod({start:"month",all:true}),{range,before}=period;const [roomIs,setRoomIs]=useState("");
 const cycles=useCssdPaged<{items:CssdCycle[]}>("cssd/cycles");
 const implants=useCssdPaged<{items:Implant[]}>("registers/implants");
 const incidents=useCssdPaged<{items:Incident[];kinds:Programme[]}>("registers/incidents");
 const [operated,setOperated]=useState<CaseRow[]|null>(null),[opsRead,setOpsRead]=useState("loading");
 // The operation register reads every operated case, page by page (not the first 100 of the theatre list).
 useEffect(()=>{const ctl=new AbortController();void getAllCases(["IN_PROCEDURE","RECOVERY","COMPLETED"],ctl.signal).then(r=>{if(!ctl.signal.aborted){setOperated(r.ok?r.data:null);setOpsRead(r.ok?"ready":"failed");}});return()=>ctl.abort();},[]);
 const [cancelled,setCancelled]=useState<CaseRow[]|null>(null),[cancelRead,setCancelRead]=useState("loading");
 useEffect(()=>{const ctl=new AbortController();void getAllCases(["CANCELLED"],ctl.signal).then(r=>{if(!ctl.signal.aborted){setCancelled(r.ok?r.data:null);setCancelRead(r.ok?"ready":"failed");}});return()=>ctl.abort();},[]);
 const identities=usePatientIdentities([...cases.map(c=>c.patientRef),...(operated??[]).map(c=>c.patientRef),...(implants.data?.items??[]).map(i=>i.patientRef??""),...(incidents.data?.items??[]).map(i=>i.patientRef??"")].filter(Boolean));
 const proc=(code:string)=>{const r=config.find(x=>x.kind==="PROCEDURE"&&x.code===code);return r?(l==="fr"?r.labelFr:r.labelEn):dash(code);};
 const room=(code:string|null)=>{const r=config.find(x=>x.kind==="ROOM"&&x.code===code);return r?(l==="fr"?r.labelFr:r.labelEn):dash(code);};
 const rows=useMemo(()=>open.map(c=>[c.scheduledStart?showTime(c.scheduledStart):"—",nameAndDeath(patientLabel(identities[c.patientRef],l),c,l),proc(c.procedureCode),c.roomCode?room(c.roomCode):"—",stateLabel(c.state,l)]),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [open,identities,config,l]);
 const dayOf=(at:string|null|undefined)=>at?facilityDayOf(at):null;
 const why=(en:string,fr:string)=>pick(l,en,fr);
 const OPERATED=["IN_PROCEDURE","RECOVERY","COMPLETED"];
 const side=(v:string)=>v==="LEFT"?why("Left","Gauche"):v==="RIGHT"?why("Right","Droit"):v==="BILATERAL"?why("Both sides","Bilatéral"):v==="MIDLINE"?why("Midline","Ligne médiane"):"—";
 const prio=(v:string)=>v==="EMERGENCY"?why("Emergency","Urgence"):v==="URGENT"?why("Urgent","Urgent"):v==="ELECTIVE"?why("Planned","Programmé"):dash(v);
 const opRows=()=>(operated??cases).filter(c=>OPERATED.includes(c.state)&&inPeriod(dayOf(c.scheduledStart),range)).sort((a,b)=>(a.scheduledStart??"").localeCompare(b.scheduledStart??"")).map(c=>[c.scheduledStart?showTime(c.scheduledStart):"—",ref(c.patientRef),proc(c.procedureCode),side(c.laterality),prio(c.priority),c.roomCode?room(c.roomCode):"—",stateLabel(c.state,l)]);
 const cycleWord=(s:string)=>s==="RUNNING"?w("Running"):s==="RELEASED"?w("Released"):s==="FAILED"?w("Failed"):s==="RECALLED"?w("Recalled"):why("Waiting for release","En attente de libération");
 const cyclesIn=(cycles.data?.items??[]).filter(c=>inPeriod(dayOf(c.startedAt),range)),implantsIn=(implants.data?.items??[]).filter(i=>inPeriod(dayOf(i.recordedAt),range)),incidentsIn=(incidents.data?.items??[]).filter(i=>inPeriod(dayOf(i.reportedAt),range));
 const cycleRows=cyclesIn.map(c=>[c.code,c.sterilizerName,c.programme,showTime(c.startedAt),String(c.setIds.length),c.indicator==="PASS"?w("Pass"):c.indicator==="FAIL"?w("Fail"):"—",cycleWord(c.state)]);
 const ref=(v?:string)=>v?patientLabel(identities[v],l):"—";
 /** The registers print the chosen period; the theatre list prints the open cases as they are now. */
 const printPaper=(paper:"list"|"cycles"|"implants"|"incidents"|"operations")=>paper==="operations"?printNurseList(w("Operation register"),[w("Time"),w("Patient"),w("Procedure"),why("Side","Côté"),why("Priority","Priorité"),w("Room"),w("State")],opRows(),l,{period:period.words,...(opsRead==="failed"?{warnings:[why("Not every operation could be read. This register is not complete.","Toutes les interventions n’ont pas pu être lues. Ce registre n’est pas complet.")]}:{})})
  :paper==="implants"?printNurseList(w("Implant register"),[w("Time"),w("Patient"),w("Procedure"),w("Implant"),w("Lot or serial number")],
   implantsIn.map(i=>[showTime(i.recordedAt),ref(i.patientRef),proc(i.procedureCode??""),i.description+(i.corrected?" ("+why("corrected","corrigé")+")":""),i.lotOrSerial]),l,{period:period.words})
  :paper==="incidents"?printNurseList(w("Incident register"),[w("Time"),w("Patient"),w("Procedure"),w("Kind"),w("What happened and what was done")],
   incidentsIn.map(i=>[showTime(i.reportedAt),ref(i.patientRef),proc(i.procedureCode??""),kindWord(incidents.data?.kinds,i.kind,l),i.narrative]),l,{period:period.words})
  :paper==="cycles"?printNurseList(w("Sterilisation register"),[w("Cycle"),w("Steriliser"),w("Programme"),w("Time"),w("Sets"),w("Chemical indicator"),w("State")],cycleRows,l,{period:period.words})
  :printNurseList(w("Theatre list"),[w("Time"),w("Patient"),w("Procedure"),w("Room"),w("State")],rows,l);
 // Every case once: the open ones, every operated one, every cancelled one.
 const all=useMemo(()=>[...new Map([...cases,...(cancelled??[]),...(operated??[])].map(c=>[c.caseId,c])).values()],[cases,cancelled,operated]);
 const rooms=[...new Set(all.map(c=>c.roomCode).filter((r):r is string=>!!r))].map(r=>[r,room(r)] as [string,string]).sort((a,b)=>a[1].localeCompare(b[1])),here=roomIs?all.filter(c=>c.roomCode===roomIs):all;
 const inside=here.filter(c=>inPeriod(dayOf(c.scheduledStart),range)),earlier=before?here.filter(c=>inPeriod(dayOf(c.scheduledStart),before)):null;
 const undated=here.filter(c=>!c.scheduledStart).length;
 const state=(list:CaseRow[]|null,...s:string[])=>list?list.filter(c=>s.includes(c.state)).length:null;
 const listed=(phaseOfList:string,rows:readonly {at:string|null|undefined}[])=>({value:phaseOfList==="ready"?rows.filter(x=>inPeriod(dayOf(x.at),range)).length:null,before:before&&phaseOfList==="ready"?rows.filter(x=>inPeriod(dayOf(x.at),before)).length:null});
 const days=countDays(inside.map(c=>dayOf(c.scheduledStart)),range);
 const unreadOf=(x:string)=>x==="ready"?undefined:x==="loading"?why("Loading…","Chargement…"):why("This list could not be read. This does not mean it is empty.","Cette liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.");
 // Until every operated and every cancelled case is read, nothing is counted: part of them would read as a low figure.
 const opsUnread=unreadOf(opsRead)??unreadOf(cancelRead),sure=(n:number|null|undefined)=>opsUnread?null:n??null;
 const report:ReportDoc={title:why("Theatre report","Rapport du bloc opératoire"),period:period.words+(roomIs?" · "+room(roomIs):""),before:period.beforeWords,file:"theatre",
  figures:[{key:"planned",label:why("Operations planned","Interventions programmées"),value:sure(inside.length),before:sure(earlier?.length)},
   {key:"done",label:why("Operations completed","Interventions terminées"),value:sure(state(inside,"COMPLETED")),before:sure(state(earlier,"COMPLETED"))},
   {key:"cancelled",label:why("Cancelled","Annulées"),value:cancelled?state(inside,"CANCELLED"):null,before:cancelled?state(earlier,"CANCELLED"):null},
   {key:"urgent",label:why("Emergency operations","Interventions en urgence"),value:sure(inside.filter(c=>c.priority==="EMERGENCY").length),before:sure(earlier?.filter(c=>c.priority==="EMERGENCY").length)},
   {key:"implants",label:why("Implants placed","Implants posés"),...listed(implants.phase,(implants.data?.items??[]).map(i=>({at:i.recordedAt})))},
   {key:"incidents",label:why("Incidents reported","Incidents déclarés"),...listed(incidents.phase,(incidents.data?.items??[]).map(i=>({at:i.reportedAt})))}],
  charts:[{key:"days",title:why("Operations planned over time","Interventions programmées dans le temps"),days:true,unread:opsUnread,rows:days.rows.map(x=>[columnWord(x.day,days.by,l),x.n])},
   {key:"proc",title:w("Procedures"),unread:opsUnread,rows:countRows(inside,c=>proc(c.procedureCode))},{key:"states",title:w("Case states"),unread:opsUnread,rows:countRows(inside,c=>stateLabel(c.state,l))},
   {key:"rooms",title:why("Operations by room","Interventions par salle"),unread:opsUnread,rows:countRows(inside,c=>c.roomCode?room(c.roomCode):why("No room yet","Pas encore de salle"))},
   {key:"cycles",title:w("Cycle results"),rows:countRows(cyclesIn,c=>cycleWord(c.state)),unread:unreadOf(cycles.phase)}],
  detail:{title:why("Operations of the period","Interventions de la période"),unread:opsUnread,head:[w("Time"),w("Patient"),w("Procedure"),why("Side","Côté"),why("Priority","Priorité"),w("Room"),w("State")],
   rows:[...inside].sort((a,b)=>(b.scheduledStart??"").localeCompare(a.scheduledStart??"")).map(c=>[c.scheduledStart?showTime(c.scheduledStart):"—",ref(c.patientRef),proc(c.procedureCode),side(c.laterality),prio(c.priority),c.roomCode?room(c.roomCode):"—",stateLabel(c.state,l)])},
  notes:[...(roomIs?[why("Implants, incidents and steriliser cycles are for the whole theatre: their registers do not name the room.","Les implants, les incidents et les cycles de stérilisation concernent tout le bloc : leurs registres n’indiquent pas la salle.")]:[]),...(undated&&range!=="all"?[why(`${undated} operations have no planned day yet. They are counted only under All dates.`,`${undated} interventions n’ont pas encore de date prévue. Elles ne sont comptées que sous Toutes les dates.`)]:[])]};
 const body=phase==="loading"?<StateMessage kind="loading" message={why("Loading…","Chargement…")} lang={l}/>
  :phase==="dark"?<StateMessage kind="unavailable" message={why("Theatre is not switched on at this hospital. Ask your administrator.","Le bloc opératoire n'est pas activé dans cet hôpital. Adressez-vous à votre administrateur.")} lang={l}/>
  :phase==="denied"?<StateMessage kind="denied" message={why("You do not have access to the theatre records.","Vous n'avez pas accès aux dossiers du bloc.")} lang={l}/>
  :phase==="unauth"?<StateMessage kind="login" message={why("Sign in to continue.","Connectez-vous pour continuer.")} lang={l} action={<a href="/login">{why("Sign in","Se connecter")}</a>}/>
  :phase==="unavailable"?<StateMessage kind="unavailable" message={why("The records could not be loaded. Nothing was changed.","Les dossiers n'ont pas pu être chargés. Rien n'a été modifié.")} lang={l} onRetry={()=>{setPhase("loading");void load();}} retryLabel={why("Try again","Réessayer")}/>
  :<>
   <Card id="tr-docs" title={w("Documents")}>
    <div className="cx-row">
     <button type="button" className="button-secondary b" onClick={()=>printPaper("list")}><Printer aria-hidden="true"/><span>{w("Theatre list")}</span></button>
     <button type="button" className="button-secondary b" disabled={opsRead==="loading"} onClick={()=>printPaper("operations")}><Printer aria-hidden="true"/><span>{w("Operation register")}</span></button>
     <button type="button" className="button-secondary b" disabled={cycles.phase!=="ready"} onClick={()=>printPaper("cycles")}><Printer aria-hidden="true"/><span>{w("Sterilisation register")}</span></button>
    </div>
   </Card>
   <ReportBar lang={l} period={period} doc={report}><ReportFilter label={w("Room")} value={roomIs} onChange={setRoomIs} options={[["",why("All rooms","Toutes les salles")],...rooms]}/></ReportBar>
   <ReportBody lang={l} doc={report}/>
   <Card id="tr-more" title={w("More registers")}>
    {[implants.phase,incidents.phase].some(p=>p!=="ready"&&p!=="loading")&&<p className="fnote" role="status">{why("A register whose button is grey could not be read. Reload the page.","Un registre dont le bouton est gris n’a pas pu être lu. Rechargez la page.")}</p>}
    <div className="cx-row">
     <button type="button" className="button-secondary b" disabled={implants.phase!=="ready"} onClick={()=>printPaper("implants")}><Printer aria-hidden="true"/><span>{w("Implant register")}</span></button>
     <button type="button" className="button-secondary b" disabled={incidents.phase!=="ready"} onClick={()=>printPaper("incidents")}><Printer aria-hidden="true"/><span>{w("Incident register")}</span></button>
    </div>
   </Card>
  </>;
 return <div lang={l} data-theatre-registers=""><TheatreShell>
  <Head variant="stock" icon={ChartBar} title={w("Registers and reports")} sub={w("Documents first, then figures.")}/>
  {body}
 </TheatreShell></div>;
}
