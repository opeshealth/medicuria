"use client";
/** "My consultations in progress", used by the Consultations page, the open chart and the queue. Reads the consultation queue service, which decides
 * what belongs to this doctor; nothing is remembered in the browser. */
import {useCallback,useEffect,useRef,useState} from "react";
import {Stethoscope} from "lucide-react";
import {OWN_CONSULTATIONS_API} from "../../lib/consultation/queue-client";
import {moreThanShown,ownTickets,type OwnTicket} from "./consultation-pause";
import {finishConfirmation} from "../../lib/consultation/consultation-progress.mjs";
import {criticalOpenFor,seenResults,type CriticalRow} from "../../lib/consultation/finish-gate.mjs";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {ConfirmDialog,Panel,StateMessage} from "../dashboards/kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";

/**
 * The clinician's own consultations in progress, read from the server (queue tickets in consultation that this clinician started).
 * The chart restores itself from this list after a reload or when it is opened from the menu: nothing about the open consultation
 * is kept in the browser. clinical-core decides what the list holds; an unreadable answer is "failed", never "none".
 */
type Lang="en"|"fr";
export type OwnPhase="off"|"reading"|"ready"|"failed";
const READ_TIMEOUT_MS=8000;
const text={
 en:{title:"Your consultations in progress",hint:"Resume a consultation you started, or choose another patient below.",patient:"Patient",point:"Consultation point",started:"Started",action:"Action",resume:"Resume consultation",
  reading:"Looking for your consultation in progress.",failed:"Your consultations in progress could not be read. This does not mean you have none: try again, or choose the patient below."},
 fr:{title:"Vos consultations en cours",hint:"Reprenez une consultation que vous avez commencée, ou choisissez un autre patient ci-dessous.",patient:"Patient",point:"Point de consultation",started:"Début",action:"Action",resume:"Reprendre la consultation",
  reading:"Recherche de votre consultation en cours.",failed:"Vos consultations en cours n’ont pas pu être lues. Cela ne signifie pas que vous n’en avez aucune : réessayez, ou choisissez le patient ci-dessous."}
} as const;

/** Reads the list for an `enabled` screen, on `retry` and every 30 seconds; a timed read that fails leaves the list as it is. A role that may not read the queue simply has none. */
export function useOwnConsultations(enabled:boolean):{phase:OwnPhase;own:OwnTicket[]|null;more:boolean;retry:()=>void;forget:(entryId:string)=>void}{
 const [state,setState]=useState<{phase:OwnPhase;own:OwnTicket[]|null;more:boolean}>({phase:enabled?"reading":"off",own:null,more:false});
 const [attempt,setAttempt]=useState(0),timed=useRef(false);
 useEffect(()=>{
  const quiet=timed.current;timed.current=false;
  if(!enabled){setState({phase:"off",own:null,more:false});return;}
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),READ_TIMEOUT_MS);
  let live=true;
  if(!quiet)setState(previous=>({phase:"reading",own:previous.own,more:previous.more}));
  void (async()=>{
   let next:{phase:OwnPhase;own:OwnTicket[]|null;more:boolean}={phase:"failed",own:null,more:false};
   try{
    const r=await fetch(OWN_CONSULTATIONS_API,{method:"GET",headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal});
    if(r.status===401||r.status===403||r.status===404)next={phase:"ready",own:[],more:false};
    else{const body:unknown=r.status===200?await r.json():null,own=ownTickets(body);if(own)next={phase:"ready",own,more:moreThanShown(body)};}
   }catch{/* failed: shown as such, with a retry */}
   finally{clearTimeout(timer);}
   if(live)setState(previous=>quiet&&next.phase==="failed"&&previous.own?previous:next);
  })();
  return()=>{live=false;clearTimeout(timer);controller.abort();};
 },[enabled,attempt]);
 const retry=useCallback(()=>setAttempt(n=>n+1),[]);
 useAutoRefresh(()=>{timed.current=true;setAttempt(n=>n+1);},enabled&&state.phase!=="reading");
 const forget=useCallback((entryId:string)=>setState(previous=>previous.own?{...previous,own:previous.own.filter(e=>e.entryId!==entryId)}:previous),[]);
 return {...state,retry,forget};
}

/** The patient's open critical results, by the same server read as the chart's finish step. No answer in time counts as unread, never as none. */
function useOpenCritical(patientId:string):{reading:boolean;open:CriticalRow[]|null}{
 const [answer,setAnswer]=useState<{patientId:string;open:CriticalRow[]|null}|null>(null);
 useEffect(()=>{
  setAnswer(null);
  if(!patientId)return;
  let live=true;const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),CRITICAL_READ_MS);
  void (async()=>{
   let open:CriticalRow[]|null=null;
   try{
    const r=await fetch("/api/lab/proxy/critical/open",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:controller.signal});
    open=criticalOpenFor({status:r.status,body:await r.json().catch(()=>null) as unknown},patientId);
   }catch{/* unread: said in the question */}
   finally{clearTimeout(timer);}
   if(live)setAnswer({patientId,open});
  })();
  return()=>{live=false;clearTimeout(timer);controller.abort();};
 },[patientId]);
 if(!patientId)return {reading:false,open:[]};
 return answer?.patientId===patientId?{reading:false,open:answer.open}:{reading:true,open:[]};
}
const CRITICAL_READ_MS=5000;

/**
 * The one confirmation before a consultation is finished: the chart and the doctor's queue row both ask it here, so the question,
 * the patient named in it and the way it is cancelled are the same in both places. Only the confirm button says where the doctor goes next.
 */
export function FinishConsultationDialog({open,where,lang,patientName,patientId="",busy=false,onConfirm,onCancel}:{open:boolean;where:"chart"|"queue";lang:Lang;patientName:string;
 /** Queue row only: the open critical results of this patient are read first (the chart has already said them). */
 patientId?:string;busy?:boolean;/** seen: the critical results this confirmation said "I have seen it" for. */
 onConfirm:(seen:string[])=>void;onCancel:()=>void}){
 const critical=useOpenCritical(open?patientId:"");
 const question=finishConfirmation(lang,where,critical.open);
 // The question is asked once the answer is known, so its words never change under the doctor's finger.
 if(open&&critical.reading)return <p role="status">{lang==="fr"?"Lecture des résultats critiques de ce patient.":"Reading this patient's critical results."}</p>;
 return <ConfirmDialog open={open} tone={question.warns?"danger":"primary"} lang={lang} title={question.title} message={question.message} patientName={patientName} confirmLabel={question.confirmLabel} busy={busy} onConfirm={()=>onConfirm(seenResults(critical.open))} onCancel={onCancel}/>;
}

/** Shown while no patient is open: the wait, a failed read with its retry, or the list with one "Resume consultation" per row. */
export function OwnConsultations({phase,own,lang,onResume,onRetry}:{phase:OwnPhase;own:OwnTicket[]|null;lang:Lang;onResume:(entry:OwnTicket)=>void;onRetry:()=>void}){
 // The start time is shown on the hospital's clock: the row renders again when the hospital profile arrives.
 useFacilityProfile();
 const t=text[lang];
 const who=usePatientIdentities((own??[]).map(e=>e.patientId));
 if(phase==="reading")return <StateMessage kind="loading" message={t.reading}/>;
 if(phase==="failed")return <StateMessage kind="unavailable" message={t.failed} onRetry={onRetry} lang={lang}/>;
 if(!own?.length)return null;
 return <Panel title={t.title} description={t.hint} icon={Stethoscope}>
  <div className="list-rows-wrap" data-own-consultations=""><table className="list-rows">
   <thead><tr><th scope="col">{t.patient}</th><th scope="col">{t.point}</th><th scope="col">{t.started}</th><th scope="col">{t.action}</th></tr></thead>
   <tbody>{own.map(e=>{const name=patientLabel(who[e.patientId],lang),point=lang==="fr"?e.pointNameFr:e.pointNameEn;
    return <tr key={e.entryId}>
     <td data-label={t.patient} data-primary="">{name}</td>
     <td data-label={t.point}>{point||"—"}</td>
     <td data-label={t.started} data-time="">{e.startedAt?showTime(e.startedAt):"—"}</td>
     {/* The platform's "open this row" button; with no label the cell takes the full width of the card on a phone. */}
     <td data-action=""><button type="button" className="button-open" aria-label={t.resume+": "+name} onClick={()=>onResume(e)}><Stethoscope aria-hidden="true"/>{t.resume}</button></td>
    </tr>;})}</tbody>
  </table></div>
 </Panel>;
}
