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
import {Activity,CalendarCheck,ClipboardCheck,Download,ListChecks,Printer,Scissors,Search,ShieldCheck} from "lucide-react";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {stateLabel} from "../../lib/clinical/server-message";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {Badge,StateMessage} from "../dashboards/kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {useNurseSheet} from "../nursing/NursePrintSheet";
import type {CaseRow,ConfigRow,Details,Locale} from "../../lib/surgery-and-theatre/theatre-workflow";
import styles from "./theatre-drawn.module.css";

const T={
 en:{title:"Theatre — my work",sub:"Today's list, who is ready, and who is in recovery",
  kOpen:"Open cases",kReady:"Ready for theatre",kRecovery:"In recovery",kNotReady:"Not ready yet",
  today:"Today's theatre list",byRoom:"Cases by room",week:"Week",missing:"Missing before theatre",nextCase:"Next case",
  search:"Search patient, procedure or room",all:"All",sort:"Sort",asListed:"As listed",byName:"By name",byTime:"By time",
  time:"Time",patient:"Patient",procedure:"Procedure",room:"Room",state:"State",priority:"Priority",open:"Open",
  printList:"Print the list",exportList:"Export",noRoom:"Not yet in a room",noCases:"No case matches.",
  noMissing:"Every booked case is ready for theatre.",who:"WHO checklist",signIn:"Sign in",timeOut:"Time out",signOut:"Sign out",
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
  today:"Liste du bloc du jour",byRoom:"Dossiers par salle",week:"Semaine",missing:"Manquant avant le bloc",nextCase:"Prochain dossier",
  search:"Rechercher patient, intervention ou salle",all:"Tous",sort:"Trier",asListed:"Comme listés",byName:"Par nom",byTime:"Par heure",
  time:"Heure",patient:"Patient",procedure:"Intervention",room:"Salle",state:"État",priority:"Priorité",open:"Ouvrir",
  printList:"Imprimer la liste",exportList:"Exporter",noRoom:"Pas encore de salle",noCases:"Aucun dossier ne correspond.",
  noMissing:"Tous les dossiers réservés sont prêts pour le bloc.",who:"Liste de contrôle OMS",signIn:"Avant induction",timeOut:"Pause opératoire",signOut:"Avant sortie de salle",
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

const base="/api/operations/proxy/M14/";
type Phase="loading"|"ready"|"dark"|"denied"|"unauth"|"unavailable";
const OPEN_STATES=["PROPOSED","BOOKED","PRE_OP_VERIFIED","IN_PROCEDURE","RECOVERY"];
const URGENCY=["EMERGENCY","URGENT","ELECTIVE"];
/** The existing M14 screen that works this case at its current state. */
export function screenForState(state:string):string{
 switch(state){
  case "BOOKED": case "PRE_OP_VERIFIED": return "M14-S03";
  case "IN_PROCEDURE": return "M14-S05";
  case "RECOVERY": case "COMPLETED": return "M14-S06";
  default: return "M14-S01";
 }
}
async function get<T>(path:string,signal?:AbortSignal):Promise<{ok:true;data:T}|{ok:false;status:number;error:string}>{
 try{
  const res=await fetch(base+path,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal});
  let value:unknown=null; try{value=await res.json();}catch{/* generic below */}
  if(!res.ok)return {ok:false,status:res.status,error:value&&typeof value==="object"&&"error" in value?String((value as {error:unknown}).error):"unavailable"};
  return {ok:true,data:value as T};
 }catch{return {ok:false,status:0,error:"unavailable"};}
}
function csv(name:string,head:string[],rows:string[][]){
 const esc=(v:string)=>`"${v.replaceAll('"','""')}"`;
 const body=[head,...rows].map(r=>r.map(esc).join(",")).join("\r\n");
 const url=URL.createObjectURL(new Blob(["\ufeff"+body],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a"); a.href=url; a.download=name; a.click(); URL.revokeObjectURL(url);
}
const dash=(v:unknown)=>v===null||v===undefined||v===""?"—":String(v);

export function TheatreDrawnHome({embedded}:{embedded?:boolean}){
 useFacilityProfile();
 const [locale]=useShellLanguage(); const t=T[locale];
 const [phase,setPhase]=useState<Phase>("loading");
 const [cases,setCases]=useState<CaseRow[]>([]);
 const [config,setConfig]=useState<ConfigRow[]>([]);
 const [query,setQuery]=useState(""),[chip,setChip]=useState("all"),[sort,setSort]=useState<"listed"|"name"|"time">("listed");
 const [nextDetail,setNextDetail]=useState<Details|null>(null);
 const sheetHook=useNurseSheet(locale);
 const load=useCallback(async(signal?:AbortSignal)=>{
  const [c,st]=await Promise.all([get<ConfigRow[]>("config",signal),get<CaseRow[]>("cases?limit=100",signal)]);
  if(signal?.aborted)return;
  if(!c.ok||!st.ok){
   const bad=(!c.ok?c:st) as {ok:false;status:number;error:string};
   setPhase(bad.status===401?"unauth":bad.status===403?"denied":bad.status===503&&/module|not_authori|disabled/i.test(bad.error)?"dark":"unavailable");
   return;
  }
  setConfig(Array.isArray(c.data)?c.data:[]); setCases(Array.isArray(st.data)?st.data:[]); setPhase("ready");
 },[]);
 useEffect(()=>{const ctl=new AbortController(); void load(ctl.signal); return()=>ctl.abort();},[load]);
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
  const groups=new Map<string,CaseRow[]>();
  for(const c of openCases){const key=roomLabel(c.roomCode)??t.noRoom; groups.set(key,[...(groups.get(key)??[]),c]);}
  return [...groups.entries()];
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[openCases,config,locale]);
 const week=useMemo(()=>{
  const days=new Map<string,number>();
  for(const c of openCases){if(!c.scheduledStart)continue; const d=new Date(c.scheduledStart); if(Number.isNaN(d.getTime()))continue;
   const key=d.toLocaleDateString(locale==="fr"?"fr-FR":"en-GB",{weekday:"short",day:"numeric",month:"short"}); days.set(key,(days.get(key)??0)+1);}
  return [...days.entries()];
 },[openCases,locale]);
 const printRows=shown.map(c=>[c.scheduledStart?showTime(c.scheduledStart):"—",who(c.patientRef),procLabel(c.procedureCode),roomLabel(c.roomCode)??"—",stateWord(c.state)]);
 const sheet=sheetHook.sheet(t.today,<table><thead><tr>{[t.time,t.patient,t.procedure,t.room,t.state].map(h=><th key={h}>{h}</th>)}</tr></thead>
  <tbody>{printRows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table>);

 if(embedded&&phase!=="ready")return null;
 const frame=(children:React.ReactNode)=><div className={styles.root} lang={locale} data-theatre-drawn="">{children}{sheet}</div>;
 if(phase==="loading")return frame(<StateMessage kind="loading" message={t.loading} lang={locale}/>);
 if(phase==="dark")return frame(<StateMessage kind="unavailable" message={t.dark} lang={locale}/>);
 if(phase==="denied")return frame(<StateMessage kind="denied" message={t.denied} lang={locale}/>);
 if(phase==="unauth")return frame(<StateMessage kind="login" message={t.signin} lang={locale} action={<a href="/login">{locale==="fr"?"Se connecter":"Sign in"}</a>}/>);
 if(phase==="unavailable")return frame(<StateMessage kind="unavailable" message={t.unavailable} lang={locale} onRetry={()=>{setPhase("loading");void load();}} retryLabel={t.retry}/>);

 const booked=openCases.filter(c=>c.state==="BOOKED");
 const openLink=(c:CaseRow)=><Link className="button button-secondary" href={screenPath(screenForState(c.state))}><ClipboardCheck aria-hidden="true"/>{t.open}</Link>;
 return frame(<>
  {!embedded&&<header className={styles.head}><span className={styles.tile} aria-hidden="true"><Scissors/></span>
   <div className={styles.titles}><h1>{t.title}</h1><p>{t.sub}</p></div>
   <div className={styles.headActs}>
    <button type="button" className="button button-secondary" onClick={()=>sheetHook.print(t.today)}><Printer aria-hidden="true"/>{t.printList}</button>
    <button type="button" className="button button-secondary" onClick={()=>csv("theatre-list.csv",[t.time,t.patient,t.procedure,t.room,t.state],printRows)}><Download aria-hidden="true"/>{t.exportList}</button>
   </div></header>}
  <div className={styles.kpis} role="group" aria-label={t.today}>
   <div className={styles.kpi}><span aria-hidden="true"><Scissors/></span><div><b>{openCases.length}</b><small>{t.kOpen}</small></div></div>
   <div className={styles.kpi} data-tone="ok"><span aria-hidden="true"><CalendarCheck/></span><div><b>{openCases.filter(c=>c.state==="PRE_OP_VERIFIED").length}</b><small>{t.kReady}</small></div></div>
   <div className={styles.kpi} data-tone="warn"><span aria-hidden="true"><Activity/></span><div><b>{openCases.filter(c=>c.state==="RECOVERY").length}</b><small>{t.kRecovery}</small></div></div>
   <div className={styles.kpi} data-tone={booked.length?"urg":undefined}><span aria-hidden="true"><ListChecks/></span><div><b>{booked.length}</b><small>{t.kNotReady}</small></div></div>
  </div>

  {nextCase&&<section className={styles.card} aria-labelledby="th-next"><h2 id="th-next">{t.nextCase} — {who(nextCase.patientRef)}</h2>
   <small>{procLabel(nextCase.procedureCode)} · {stateWord(nextCase.state)}{nextCase.scheduledStart?" · "+showTime(nextCase.scheduledStart):""}</small>
   {nextDetail&&<div className={styles.phaseRow} role="group" aria-label={t.who}>
    {(["SIGN_IN","TIME_OUT","SIGN_OUT"] as const).map(ph=>{
     const st=String(nextDetail.phaseStatus?.[ph]??"");
     const label=ph==="SIGN_IN"?t.signIn:ph==="TIME_OUT"?t.timeOut:t.signOut;
     return <Badge key={ph} tone={st==="OK"||st==="COMPLETE"?"good":"warning"}>{label}: {st?stateLabel(st,locale):"—"}</Badge>;})}
   </div>}
   <div className={styles.actions}>
    <Link className="button" href={screenPath("M14-S03")}><ShieldCheck aria-hidden="true"/>{t.openChecklist}</Link>
    <Link className="button button-secondary" href={screenPath("M14-S04")}><Activity aria-hidden="true"/>{t.openAnaesthesia}</Link>
   </div></section>}

  <section className={styles.card} aria-labelledby="th-today"><h2 id="th-today">{t.today}</h2><small>{shown.length} / {openCases.length}</small>
   <div className={styles.bar}>
    <label className={styles.search}><Search aria-hidden="true"/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t.search} aria-label={t.search}/></label>
    <label className={styles.sort}><span>{t.sort}</span><select value={sort} onChange={e=>setSort(e.target.value as typeof sort)}>
     <option value="listed">{t.asListed}</option><option value="name">{t.byName}</option><option value="time">{t.byTime}</option></select></label>
    <span className={styles.count} role="status">{shown.length} / {openCases.length}</span>
   </div>
   <div className={styles.chips} role="group" aria-label={t.state}>{chips.map(c=><button key={c.id} type="button" className={styles.chip} aria-pressed={chip===c.id} onClick={()=>setChip(c.id)}><span>{c.label}</span><em>{c.count}</em></button>)}</div>
   {embedded&&<div className={styles.actions}>
    <button type="button" className="button button-secondary" onClick={()=>sheetHook.print(t.today)}><Printer aria-hidden="true"/>{t.printList}</button>
    <button type="button" className="button button-secondary" onClick={()=>csv("theatre-list.csv",[t.time,t.patient,t.procedure,t.room,t.state],printRows)}><Download aria-hidden="true"/>{t.exportList}</button>
   </div>}
   {shown.length===0?<p role="status">{t.noCases}</p>:<div className="list-rows-wrap"><table className="list-rows">
    <thead><tr><th scope="col">{t.time}</th><th scope="col">{t.patient}</th><th scope="col">{t.procedure}</th><th scope="col">{t.room}</th><th scope="col">{t.state}</th><th scope="col">{t.open}</th></tr></thead>
    <tbody>{shown.map(c=><tr key={c.caseId} data-urgent={c.priority==="EMERGENCY"||undefined}>
     <td data-label={t.time} data-time="">{c.scheduledStart?showTime(c.scheduledStart):"—"}</td>
     <td data-label={t.patient} data-primary="">{who(c.patientRef)}</td>
     <td data-label={t.procedure}>{procLabel(c.procedureCode)}</td>
     <td data-label={t.room}>{roomLabel(c.roomCode)??"—"}</td>
     <td data-label={t.state}>{stateWord(c.state)}{c.priority==="EMERGENCY"?" · "+stateLabel(c.priority,locale):""}</td>
     <td data-label={t.open}>{openLink(c)}</td></tr>)}</tbody></table></div>}
  </section>

  <section className={styles.card} aria-labelledby="th-rooms"><h2 id="th-rooms">{t.byRoom}</h2>
   {byRoom.length===0?<p role="status">{t.noCases}</p>:byRoom.map(([room,list])=><div key={room} className={styles.roomGroup}><h3>{room} — {list.length}</h3>
    <div className="list-rows-wrap"><table className="list-rows"><thead><tr><th scope="col">{t.time}</th><th scope="col">{t.patient}</th><th scope="col">{t.procedure}</th><th scope="col">{t.state}</th></tr></thead>
    <tbody>{list.map(c=><tr key={c.caseId}><td data-label={t.time} data-time="">{c.scheduledStart?showTime(c.scheduledStart):"—"}</td><td data-label={t.patient} data-primary="">{who(c.patientRef)}</td><td data-label={t.procedure}>{procLabel(c.procedureCode)}</td><td data-label={t.state}>{stateWord(c.state)}</td></tr>)}</tbody></table></div></div>)}
   {week.length>0&&<><h3>{t.week}</h3><ul className={styles.weekRow}>{week.map(([d,n])=><li key={d}><b>{d}</b> · {n}</li>)}</ul></>}
  </section>

  <section className={styles.card} aria-labelledby="th-missing"><h2 id="th-missing">{t.missing}</h2>
   {booked.length===0?<p role="status">{t.noMissing}</p>:<div className="list-rows-wrap"><table className="list-rows">
    <thead><tr><th scope="col">{t.patient}</th><th scope="col">{t.procedure}</th><th scope="col">{t.state}</th><th scope="col">{t.open}</th></tr></thead>
    <tbody>{booked.map(c=><tr key={c.caseId}><td data-label={t.patient} data-primary="">{who(c.patientRef)}</td><td data-label={t.procedure}>{procLabel(c.procedureCode)}</td><td data-label={t.state}>{t.bookedWord}</td><td data-label={t.open}>{openLink(c)}</td></tr>)}</tbody></table></div>}
  </section>

  <div className={styles.cssdGrid}>
   {[{h:t.cssdSets,cols:t.cssdColsSets},{h:t.cssdCycles,cols:t.cssdColsCycles},{h:t.cssdMachines,cols:t.cssdColsMachines}].map(s=><section key={s.h} className={styles.card} aria-label={s.h}>
    <h2>{s.h}</h2><small>{s.cols}</small><p className={styles.notYet}>{t.cssdNotYet}</p></section>)}
  </div>

  <section className={styles.card} aria-labelledby="th-reg"><h2 id="th-reg">{t.registers}</h2><p className={styles.notYet}>{t.registersNote}</p>
   <div className={styles.actions}><button type="button" className="button button-secondary" onClick={()=>sheetHook.print(t.today)}><Printer aria-hidden="true"/>{t.printList}</button></div>
  </section>
 </>);
}
