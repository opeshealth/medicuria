"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {RefreshCw} from "lucide-react";
import {screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {stateLabel} from "../../lib/clinical/server-message";
import {uuid} from "../../lib/clinical-bff";
import {takeContext as takeTaskContext} from "../../lib/m05/task-context";
import {takeClinicalWorkspaceEntry} from "../../lib/m05/clinical-workspace-entry";
import {Badge,StateMessage} from "../dashboards/kit";
import ConsultationOverview from "../consultation/ConsultationOverview";
import {useM05NavigationHandoff} from "../notes/M05TaskLinks";
import {StartVisit} from "../notes/StartVisit";
import baseStyles from "../../app/workforce/referrals/referrals.module.css";
import {CareChartLink} from "../care-chart/CareChartLink";
import {EncounterStatePanel} from "./EncounterCommands";
import {QueueTriageRecord} from "../triage/QueueTriageRecord";
import {PatientContextBar,takeHandedPatient,type PatientVisit} from "./PatientContext";
import workspace from "./encounter-workspace.module.css";

/**
 * The consultation workspace (sidebar "Consultations"). A patient opened from the queue or from a worklist row arrives
 * with the visit and is shown at once; opened from the menu, the screen asks for the patient with the shared picker.
 * Every step of the consultation starts from here and carries the patient and the visit with it.
 */
type Phase="idle"|"loading"|"ready"|"login"|"denied"|"unavailable";
const READ_TIMEOUT_MS=20000;
const text={
 en:{intro:"History, vitals, notes, diagnoses, orders and follow-up for one visit.",loading:"Opening the visit.",login:"Your session has ended. Sign in again to continue.",
  denied:"This visit is not in your care, or your role cannot open it. Choose another patient or ask the ward to assign you.",
  unavailable:"The visit could not be opened. Check the connection and try again.",retry:"Try again",status:"Visit status"},
 fr:{intro:"Antécédents, constantes, notes, diagnostics, prescriptions et suivi pour une consultation.",loading:"Ouverture de la consultation.",login:"Votre session est terminée. Reconnectez-vous pour continuer.",
  denied:"Cette consultation n’est pas dans vos soins, ou votre rôle ne permet pas de l’ouvrir. Choisissez un autre patient ou demandez au service de vous l’affecter.",
  unavailable:"La consultation n’a pas pu être ouverte. Vérifiez la connexion et réessayez.",retry:"Réessayer",status:"État de la consultation"}
} as const;

export function EncounterOverview({screen="M04-S02"}:{screen?:"M04-S02"|"M05-S01"}){
 const [lang]=useShellLanguage(),t=text[lang];
 const [visit,setVisit]=useState<PatientVisit>({patient:"",encounter:""});
 const [seeded,setSeeded]=useState(false),[phase,setPhase]=useState<Phase>("idle"),[stage,setStage]=useState(""),[attempt,setAttempt]=useState(0);
 const [noVisits,setNoVisits]=useState(false),[visitListKey,setVisitListKey]=useState(0);
 const opened=useRef("");
 const [unlinkedTicket,setUnlinkedTicket]=useState(""),[triage,setTriage]=useState<{patient:string;entry:string}|null>(null);
 useEffect(()=>{
  // Every one-use hand-over is consumed here, so an older one can never reach a later screen.
  const entry=takeClinicalWorkspaceEntry(),task=takeTaskContext(),handed=takeHandedPatient(),chosen=entry??task??handed;
  if(entry&&!entry.encounter)setUnlinkedTicket(entry.patient);
  if(entry?.triageEntryId)setTriage({patient:entry.patient,entry:entry.triageEntryId});
  if(chosen)setVisit({patient:chosen.patient,encounter:chosen.encounter});
  setSeeded(true);
 },[]);
 useEffect(()=>{
  if(!uuid.test(visit.patient)||!uuid.test(visit.encounter)){setPhase("idle");setStage("");return;}
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),READ_TIMEOUT_MS);
  let live=true;
  // A refresh of the same visit keeps the chart on screen; only a newly chosen visit shows the opening message.
  const key=visit.patient+"/"+visit.encounter;
  setPhase(previous=>previous==="ready"&&opened.current===key?"ready":"loading");
  void (async()=>{
   try{
    const r=await fetch("/api/clinical/longitudinal/"+visit.patient+"/"+visit.encounter+"/summary",{method:"GET",headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal});
    if(!live)return;
    if(r.status!==200){setPhase(r.status===401?"login":r.status===403||r.status===404?"denied":"unavailable");return;}
    const body=await r.json() as {patientId?:unknown;encounterId?:unknown;data?:{stage?:unknown}};
    if(!live)return;
    if(body?.patientId!==visit.patient||body.encounterId!==visit.encounter||typeof body.data?.stage!=="string"){setPhase("unavailable");return;}
    opened.current=key;setStage(body.data.stage);setPhase("ready");
   }catch{if(live)setPhase("unavailable");}
   finally{clearTimeout(timer);}
  })();
  return()=>{live=false;clearTimeout(timer);controller.abort();};
 },[visit,attempt]);
 const again=useCallback(()=>setAttempt(n=>n+1),[]);
 const onVisitsLoaded=useCallback((rows:unknown[],listed?:boolean)=>setNoVisits(listed===true&&rows.length===0),[]);
 const chartReady=phase==="ready"&&opened.current===visit.patient+"/"+visit.encounter;
 const sendNoteContext=useM05NavigationHandoff(chartReady?visit:null);
 return <section className={baseStyles.root+" "+workspace.root+" "+workspace.stack} lang={lang} data-real-screen-id={screen}>
  <header className={workspace.stack}><h1>{screenLabel(screen,lang)}</h1><p className="form-note">{t.intro}</p></header>
  {seeded&&<PatientContextBar idPrefix="cw" lang={lang} patient={visit.patient} encounter={visit.encounter} autoSelectSingle={unlinkedTicket!==visit.patient} onChange={next=>{if(visit.patient!==next.patient){setTriage(null);setUnlinkedTicket("");setNoVisits(false);}setVisit(next);}} visitListKey={String(visitListKey)} onVisitsLoaded={onVisitsLoaded}>
   {noVisits&&<StartVisit patient={visit.patient} lang={lang} onStarted={id=>{setVisitListKey(n=>n+1);setVisit({patient:visit.patient,encounter:id});}}/>}
  </PatientContextBar>}
  <div data-visit-status={phase}>
   {phase==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
   {phase==="login"&&<StateMessage kind="login" message={t.login}/>}
   {phase==="denied"&&<StateMessage kind="denied" message={t.denied}/>}
   {phase==="unavailable"&&<StateMessage kind="unavailable" message={t.unavailable} action={<button type="button" className="button-secondary" onClick={again}><RefreshCw className="icon-md" aria-hidden="true"/>{t.retry}</button>}/>}
  </div>
  {chartReady&&<>
   <p className={workspace.context}>{t.status} <Badge tone={stage==="ACTIVE"?"good":undefined}>{stateLabel(stage,lang)}</Badge> <CareChartLink patient={visit.patient} encounter={visit.encounter} lang={lang}/></p>
   {stage==="PLANNED"&&<EncounterStatePanel embedded initialContext={visit} onCommandComplete={again}/>}
   <ConsultationOverview patientId={visit.patient} encounterId={visit.encounter} locale={lang} onWriteNote={sendNoteContext}
    triageEntryId={triage&&triage.patient===visit.patient?triage.entry:null}
    triageSummary={<section className={workspace.context} aria-labelledby="cw-triage-h" data-triage-summary>
     <h3 id="cw-triage-h">{lang==="fr"?"Triage : motif, évaluation et constantes":"Triage: reason, assessment and vitals"}</h3>
     {/* From the queue the ticket is in hand; from a list the visit's latest triaged ticket is read. No pre-consultation questionnaire exists. */}
     {triage&&triage.patient===visit.patient
      ?<QueueTriageRecord key={"e"+triage.entry} entryId={triage.entry} patientId={visit.patient} lang={lang}/>
      :<QueueTriageRecord key={"v"+visit.encounter} encounterId={visit.encounter} patientId={visit.patient} lang={lang}/>}
    </section>}/>
  </>}
 </section>;
}
