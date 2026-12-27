"use client";
/**
 * The drawn theatre home/list views (13-theatre.html: "My work", "Theatre schedule",
 * "Readiness before theatre", "Recovery and handover", "Registers and reports" and the
 * CSSD lists). Every row is read live from the existing M14 endpoints through the
 * operations proxy (GET config, GET cases, GET cases/{id} for the next case's WHO phase
 * statuses) — the same reads M14Workbench uses. Nothing is pre-filled and no sample
 * patient, set, cycle or steriliser is invented: where the service has no CSSD data at
 * all (instrument sets, steriliser cycles, sterilisers) the drawn columns are shown with
 * an honest "not connected yet" panel and no form that pretends to save.
 * M14 is a gated module: when it is not switched on the service refuses and this screen
 * says so plainly (or, when embedded in M14-S01, stays silent and lets the workbench's
 * own state explain).
 */
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {Activity,CalendarCheck,ClipboardCheck,Download,ListChecks,Printer,Scissors,ShieldCheck} from "lucide-react";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {stateLabel} from "../../lib/clinical/server-message";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {facilityZone,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {StateMessage} from "../dashboards/kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {printNurseList} from "../nursing/NursePrintSheet";
import type {CaseRow,ConfigRow,Details} from "../../lib/surgery-and-theatre/theatre-workflow";
import {Card,Chips,Empty,Head,Kpis,Line,Pill,SearchBox,Table} from "../drawn-work/DrawnWork";
import {TheatreShell} from "./TheatreShell";
import {CaseDeceased} from "./CaseDeceased";
import {nameAndDeath} from "../../lib/registry/deceased-words";
import {w13} from "../drawn-work/words13";
import {OPEN_STATES,URGENCY,csv,dash,get,phaseOf,readCases,screenForState,type Phase} from "./theatre-data";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";

const T={
 en:{title:"Theatre — my work",sub:"Today's list, who is ready, and who is in recovery",
  kOpen:"Open cases",kReady:"Ready for theatre",kRecovery:"In recovery",kNotReady:"Not ready yet",
  today:"Today's theatre list",week:"Week",day:"Day",cases:"Cases",noRoomCases:"No case in this room.",missing:"Missing before theatre",nextCase:"Next case",
  search:"Search patient, procedure or room",all:"All",sort:"Sort",asListed:"As listed",byName:"By name",byTime:"By time",
  time:"Time",patient:"Patient",procedure:"Procedure",room:"Room",state:"State",priority:"Priority",open:"Open",
  printList:"Print the list",more:"More on today’s list",exportList:"Export",noRoom:"Not yet in a room",noCases:"No case matches.",
  noMissing:"Every booked case is ready for theatre.",who:"WHO checklist",ckIn:"Sign in: identity, site, consent, allergy",ckTime:"Time out: team names, procedure, antibiotic",ckOut:"Sign out: counts correct, samples labelled",signIn:"Sign in",timeOut:"Time out",signOut:"Sign out",
  openChecklist:"Open the checklist",openAnaesthesia:"Open anaesthesia",
  cssdSets:"Instrument sets",cssdCycles:"Steriliser cycles",cssdMachines:"Sterilisers",
  cssdColsSets:"Set · Pieces · Cycle · Sterile until · State",cssdColsCycles:"Cycle · Steriliser · Sets · State",
  cssdColsMachines:"Machine · Daily test · Maintenance due · State",
  cssdNotYet:"Sterilisation (CSSD) is not connected yet: the hospital has no instrument-set or steriliser service installed, so no set, cycle or test can be shown or recorded here. Nothing is missing from this screen — the service behind it does not exist yet.",
  registers:"Registers and reports",registersNote:"The theatre list above can be printed from the real cases. The operation, sterilisation, implant and incident registers need their own services and are not available yet.",
  loading:"Loading the theatre list…",dark:"Theatre is not switched on at this hospital. Ask your administrator.",
  denied:"You do not have access to the theatre list. Ask your administrator.",signin:"Sign in to continue.",
  unavailable:"The theatre list could not be loaded. Nothing was changed.",retry:"Try again",
  readyWord:"Ready for theatre",bookedWord:"Booked — not ready yet"},
 fr:{title:"Bloc opératoire — mon travail",sub:"La liste du jour, qui est prêt, et qui est en salle de réveil",
  kOpen:"Dossiers ouverts",kReady:"Prêts pour le bloc",kRecovery:"En salle de réveil",kNotReady:"Pas encore prêts",
  today:"Liste du bloc du jour",week:"Semaine",day:"Jour",cases:"Cas",noRoomCases:"Aucun cas dans cette salle.",missing:"Manquant avant le bloc",nextCase:"Prochain dossier",
  search:"Rechercher patient, intervention ou salle",all:"Tous",sort:"Trier",asListed:"Comme listés",byName:"Par nom",byTime:"Par heure",
  time:"Heure",patient:"Patient",procedure:"Intervention",room:"Salle",state:"État",priority:"Priorité",open:"Ouvrir",
  printList:"Imprimer la liste",more:"Plus sur la liste du jour",exportList:"Exporter",noRoom:"Pas encore de salle",noCases:"Aucun dossier ne correspond.",
  noMissing:"Tous les dossiers réservés sont prêts pour le bloc.",who:"Liste de contrôle OMS",ckIn:"Avant induction : identité, site, consentement, allergie",ckTime:"Pause opératoire : noms de l’équipe, intervention, antibiotique",ckOut:"Avant sortie : comptes exacts, prélèvements étiquetés",signIn:"Avant induction",timeOut:"Pause opératoire",signOut:"Avant sortie de salle",
  openChecklist:"Ouvrir la liste de contrôle",openAnaesthesia:"Ouvrir l’anesthésie",
  cssdSets:"Plateaux d’instruments",cssdCycles:"Cycles de stérilisation",cssdMachines:"Stérilisateurs",
  cssdColsSets:"Plateau · Pièces · Cycle · Stérile jusqu’au · État",cssdColsCycles:"Cycle · Stérilisateur · Plateaux · État",
  cssdColsMachines:"Appareil · Test quotidien · Maintenance due · État",
  cssdNotYet:"La stérilisation (CSSD) n’est pas encore connectée : l’hôpital n’a aucun service de plateaux ou de stérilisateurs installé, donc aucun plateau, cycle ou test ne peut être affiché ni enregistré ici. Rien ne manque sur cet écran — le service derrière n’existe pas encore.",
  registers:"Registres et rapports",registersNote:"La liste du bloc ci-dessus peut être imprimée à partir des dossiers réels. Les registres des opérations, de la stérilisation, des implants et des incidents exigent leurs propres services et ne sont pas encore disponibles.",
  loading:"Chargement de la liste du bloc…",dark:"Le bloc opératoire n’est pas activé dans cet hôpital. Adressez-vous à votre administrateur.",
  denied:"Vous n’avez pas accès à la liste du bloc. Adressez-vous à votre administrateur.",signin:"Connectez-vous pour continuer.",
  unavailable:"La liste du bloc n’a pas pu être chargée. Rien n’a été modifié.",retry:"Réessayer",
  readyWord:"Prêt pour le bloc",bookedWord:"Réservé — pas encore prêt"},
} as const;


/** Theatre home: today's cases by room and the week ahead. */
export function TheatreDrawnHome({embedded}:{embedded?:boolean}){
 useFacilityProfile();
 const [locale]=useShellLanguage(); const t=T[locale];
 const [phase,setPhase]=useState<Phase>("loading");
 const [cases,setCases]=useState<CaseRow[]>([]);
 const [config,setConfig]=useState<ConfigRow[]>([]);
 const [query,setQuery]=useState(""),[chip,setChip]=useState("all"),[sort,setSort]=useState<"listed"|"name"|"time">("listed");
 const [nextDetail,setNextDetail]=useState<Details|null>(null);
 const load=useCallback(async(signal?:AbortSignal,quiet=false)=>{
  const [c,st]=await Promise.all([get<ConfigRow[]>("config",signal),readCases(signal)]);
  if(signal?.aborted)return;
  if(!c.ok||!st.ok){
   const bad=(!c.ok?c:st) as {ok:false;status:number;error:string};
   if(quiet&&bad.status!==401&&bad.status!==403)return;
   setPhase(bad.status===401?stayOpen("ready","unauth"):phaseOf(bad.status,bad.error));
   return;
  }
  setConfig(Array.isArray(c.data)?c.data:[]); setCases(Array.isArray(st.data)?st.data:[]); setPhase("ready");
 },[]);
 useEffect(()=>{const ctl=new AbortController(); void load(ctl.signal); return()=>ctl.abort();},[load]);
 useAutoRefresh(()=>load(undefined,true),phase==="ready");
 const openCases=useMemo(()=>cases.filter(c=>OPEN_STATES.includes(c.state)),[cases]);
 const identities=usePatientIdentities(openCases.map(c=>c.patientRef));
 const procLabel=(code:string)=>{const r=config.find(x=>x.kind==="PROCEDURE"&&x.code===code);return r?(locale==="fr"?r.labelFr:r.labelEn):dash(code);};
 const roomLabel=(code:string|null)=>{if(!code)return null;const r=config.find(x=>x.kind==="ROOM"&&x.code===code);return r?(locale==="fr"?r.labelFr:r.labelEn):code;};
 const who=(ref:string)=>patientLabel(identities[ref],locale);
 /** The next case to work: earliest booked/ready case by scheduled start, else the first booked one. */
 const nextCase=useMemo(()=>{
  const pool=openCases.filter(c=>c.state==="BOOKED"||c.state==="PRE_OP_VERIFIED");
  return [...pool].sort((a,b)=>String(a.scheduledStart??"9").localeCompare(String(b.scheduledStart??"9")))[0]??null;
 },[openCases]);
 // WHO phase statuses of the next case only (one detail read; dropped if another case is next now).
 const nextIdRef=useRef("");
 useEffect(()=>{
  const id=nextCase?.caseId??""; nextIdRef.current=id; setNextDetail(null);
  if(!id)return; const ctl=new AbortController();
  void (async()=>{const d=await get<Details>("cases/"+id,ctl.signal);
   if(ctl.signal.aborted||nextIdRef.current!==id)return;
   if(d.ok&&d.data?.case?.caseId===id)setNextDetail(d.data);})();
  return()=>ctl.abort();
 },[nextCase?.caseId]);
 const stateWord=(s:string)=>s==="PRE_OP_VERIFIED"?t.readyWord:s==="BOOKED"?t.bookedWord:stateLabel(s,locale);
 const chips=useMemo(()=>{
  const present=OPEN_STATES.filter(s=>openCases.some(c=>c.state===s));
  return [{id:"all",label:t.all,count:openCases.length},...present.map(s=>({id:s,label:stateWord(s),count:openCases.filter(c=>c.state===s).length}))];
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[openCases,locale]);
 const shown=useMemo(()=>{
  const q=query.trim().toLowerCase();
  let rows=openCases.filter(c=>(chip==="all"||c.state===chip));
  if(q)rows=rows.filter(c=>[who(c.patientRef),procLabel(c.procedureCode),roomLabel(c.roomCode)??""].some(v=>v.toLowerCase().includes(q)));
  const sorted=[...rows];
  if(sort==="name")sorted.sort((a,b)=>who(a.patientRef).localeCompare(who(b.patientRef),locale==="fr"?"fr":"en"));
  else if(sort==="time")sorted.sort((a,b)=>String(a.scheduledStart??"9").localeCompare(String(b.scheduledStart??"9")));
  else sorted.sort((a,b)=>URGENCY.indexOf(a.priority)-URGENCY.indexOf(b.priority)||String(a.scheduledStart??"9").localeCompare(String(b.scheduledStart??"9")));
  return sorted;
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[openCases,query,chip,sort,identities,config,locale]);
 const byRoom=useMemo(()=>{
  // Every room of the hospital has its card, also when nothing is booked in it (13-theatre.html).
  const groups=new Map<string,CaseRow[]>(config.filter(r=>r.kind==="ROOM"&&r.status==="ACTIVE").map(r=>[locale==="fr"?r.labelFr:r.labelEn,[]]));
  // By time; emergencies first (13-theatre.html).
  const inOrder=[...openCases].sort((a,b)=>URGENCY.indexOf(a.priority)-URGENCY.indexOf(b.priority)||String(a.scheduledStart??"9").localeCompare(String(b.scheduledStart??"9")));
  for(const c of inOrder){const key=roomLabel(c.roomCode)??t.noRoom; groups.set(key,[...(groups.get(key)??[]),c]);}
  return [...groups.entries()];
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[openCases,config,locale]);
 const week=useMemo(()=>{
  // Today and the four days after it, in the hospital's time zone; a day without a case shows 0.
  const word=(d:Date)=>d.toLocaleDateString(locale==="fr"?"fr-FR":"en-GB",{weekday:"short",day:"numeric",month:"short",timeZone:facilityZone()??undefined});
  const days=new Map<string,number>([0,1,2,3,4].map(n=>[word(new Date(Date.now()+n*86400000)),0]));
  for(const c of openCases){if(!c.scheduledStart)continue; const d=new Date(c.scheduledStart); if(Number.isNaN(d.getTime()))continue;
   const key=word(d); if(days.has(key))days.set(key,(days.get(key)??0)+1);}
  return [...days.entries()];
 },[openCases,locale]);
 const printRows=shown.map(c=>[c.scheduledStart?showTime(c.scheduledStart):"—",nameAndDeath(who(c.patientRef),c,locale),procLabel(c.procedureCode),roomLabel(c.roomCode)??"—",stateWord(c.state)]);
 if(embedded&&phase!=="ready")return null;
  const frame=(children:React.ReactNode)=><div lang={locale} data-theatre-drawn=""><TheatreShell>{children}</TheatreShell></div>;
  if(phase==="loading")return frame(<StateMessage kind="loading" message={t.loading} lang={locale}/>);
  if(phase==="dark")return frame(<StateMessage kind="unavailable" message={t.dark} lang={locale}/>);
  if(phase==="denied")return frame(<StateMessage kind="denied" message={t.denied} lang={locale}/>);
  if(phase==="unauth")return frame(<StateMessage kind="login" message={t.signin} lang={locale} action={<a href="/login">{locale==="fr"?"Se connecter":"Sign in"}</a>}/>);
  if(phase==="unavailable")return frame(<StateMessage kind="unavailable" message={t.unavailable} lang={locale} onRetry={()=>{setPhase("loading");void load();}} retryLabel={t.retry}/>);

  const booked=openCases.filter(c=>c.state==="BOOKED");
  const openLink=(c:CaseRow)=><Link className="button-secondary b" href={screenPath(screenForState(c.state))+"?case="+c.caseId}><ClipboardCheck aria-hidden="true"/><span>{t.open}</span></Link>;
  const printBtn=<button type="button" className="button-secondary b" onClick={()=>printNurseList(t.today,[t.time,t.patient,t.procedure,t.room,t.state],printRows,locale)}><Printer aria-hidden="true"/><span>{t.printList}</span></button>;
  const exportBtn=<button type="button" className="button-secondary b" onClick={()=>csv("theatre-list.csv",[t.time,t.patient,t.procedure,t.room,t.state],printRows)}><Download aria-hidden="true"/><span>{t.exportList}</span></button>;
  /* The drawn schedule: one card for each room, then the week. */
  const schedule=<>
   {byRoom.map(([room,list],n)=><Card key={room} id={"th-room-"+n} title={room}>
    {list.length===0?<Empty>{t.noRoomCases}</Empty>:<Table caption={room} cols={[t.time,t.patient,t.procedure,t.room,t.state,""]} rows={list.map(c=>({key:c.caseId,urgent:c.priority==="EMERGENCY",cells:[c.scheduledStart?showTime(c.scheduledStart):"—",<><b>{who(c.patientRef)}</b><CaseDeceased of={c} lang={locale}/></>,procLabel(c.procedureCode),roomLabel(c.roomCode)??"—",
     stateWord(c.state)+(c.priority==="EMERGENCY"?" · "+stateLabel(c.priority,locale):""),openLink(c)]}))}/>}
   </Card>)}
   <Card id="th-week" title={t.week}><Table caption={t.week} cols={[t.day,t.cases]} numeric={[1]} rows={week.map(([d,n])=>({key:d,cells:[d,String(n)]}))}/></Card>
  </>;
  const overview=<>
   {!embedded&&<Head variant="stock" icon={Scissors} title={t.title} sub={t.sub} actions={<>{printBtn}{exportBtn}</>}/>}
   <Kpis label={t.today} items={[
    {key:"open",icon:Scissors,label:t.kOpen,value:openCases.length},
    {key:"ready",icon:CalendarCheck,label:t.kReady,value:openCases.filter(c=>c.state==="PRE_OP_VERIFIED").length,tone:"ok"},
    {key:"recovery",icon:Activity,label:t.kRecovery,value:openCases.filter(c=>c.state==="RECOVERY").length,tone:"warn"},
    {key:"notready",icon:ListChecks,label:t.kNotReady,value:booked.length,tone:booked.length?"urg":undefined}]}/>

   {nextCase&&<Card id="th-next" title={t.nextCase+" — "+who(nextCase.patientRef)}>
    <small>{procLabel(nextCase.procedureCode)} · {stateWord(nextCase.state)}{nextCase.scheduledStart?" · "+showTime(nextCase.scheduledStart):""}<CaseDeceased of={nextCase} lang={locale}/></small>
    {nextDetail&&<div className="cx-row" role="group" aria-label={t.who}>
     {(["SIGN_IN","TIME_OUT","SIGN_OUT"] as const).map(ph=>{
      const st=String(nextDetail.phaseStatus?.[ph]??"");
      const label=ph==="SIGN_IN"?t.ckIn:ph==="TIME_OUT"?t.ckTime:t.ckOut;
      return <Pill key={ph} tone={st==="OK"||st==="COMPLETE"?"done":"waiting"}>{label}: {st?stateLabel(st,locale):"—"}</Pill>;})}
    </div>}
    <div className="cx-row">
     <Link className="button-primary b" href={screenPath("M14-S03")+"?case="+nextCase.caseId}><ShieldCheck aria-hidden="true"/><span>{t.openChecklist}</span></Link>
     <Link className="button-secondary b" href={screenPath("M14-S04")+"?case="+nextCase.caseId}><Activity aria-hidden="true"/><span>{t.openAnaesthesia}</span></Link>
    </div></Card>}

   <section className="cx-card" aria-labelledby="th-today">
    <div className="ch"><h2 id="th-today">{t.today}</h2></div>
    <Chips label={t.state} items={chips.map(c=>({key:c.id,label:c.label,count:c.count}))} active={chip} onChange={setChip}/>
    <div className="cx-bar fil">
     <SearchBox value={query} onChange={setQuery} label={t.search}/>
     <label className="fsel">{t.sort}<select value={sort} onChange={e=>setSort(e.target.value as typeof sort)}>
      <option value="listed">{t.asListed}</option><option value="name">{t.byName}</option><option value="time">{t.byTime}</option></select></label>
     <span className="cx-count" role="status">{shown.length} / {openCases.length}</span>
    </div>
    {shown.length===0?<Empty>{t.noCases}</Empty>:<Table caption={t.today} cols={[t.time,t.patient,t.procedure,t.room,t.state,""]} rows={shown.map(c=>({key:c.caseId,urgent:c.priority==="EMERGENCY",cells:[
     c.scheduledStart?showTime(c.scheduledStart):"—",<><b>{who(c.patientRef)}</b><CaseDeceased of={c} lang={locale}/></>,procLabel(c.procedureCode),roomLabel(c.roomCode)??"—",
     stateWord(c.state)+(c.priority==="EMERGENCY"?" · "+stateLabel(c.priority,locale):""),openLink(c)]}))}/>}
    {embedded&&<div className="cx-row">{printBtn}{exportBtn}</div>}
   </section>

   {!embedded&&schedule}

   <Card id="th-missing" title={w13(locale==="fr"?"fr":"en","Booked and not yet done")}>
    {booked.length===0?<Empty>{t.noMissing}</Empty>:<Table caption={t.missing} cols={[t.patient,t.procedure,t.state,""]} rows={booked.map(c=>({key:c.caseId,cells:[<><b>{who(c.patientRef)}</b><CaseDeceased of={c} lang={locale}/></>,procLabel(c.procedureCode),t.bookedWord,openLink(c)]}))}/>}
   </Card>

   {!embedded&&<div className="cx-grid2">
    {[{h:t.cssdSets,cols:t.cssdColsSets},{h:t.cssdCycles,cols:t.cssdColsCycles},{h:t.cssdMachines,cols:t.cssdColsMachines}].map((s,n)=><Card key={s.h} id={"th-cssd-"+n} title={s.h}><small>{s.cols}</small><Line>{t.cssdNotYet}</Line></Card>)}
   </div>}

   {!embedded&&<Card id="th-reg" title={t.registers}><Line>{t.registersNote}</Line><div className="cx-row">{printBtn}</div></Card>}
  </>;
  if(!embedded)return frame(overview);
  /* On the schedule the figures, the search and what is still missing are not drawn: they stay, closed, under the drawn blocks. */
  return frame(<><div className="cx-acts" style={{marginBlockEnd:12}}>{printBtn}</div>{schedule}<details className="cx-card" style={{display:"block"}}><summary style={{cursor:"pointer"}}><b>{t.more}</b></summary>{overview}</details></>);
}
