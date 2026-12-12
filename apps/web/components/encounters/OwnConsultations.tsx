"use client";
import {useCallback,useEffect,useState} from "react";
import {Stethoscope} from "lucide-react";
import {OWN_CONSULTATIONS_API} from "../../lib/consultation/queue-client";
import {ownConsultations,type OwnConsultation} from "../../lib/consultation/queue-commands.mjs";
import {finishConfirmation} from "../../lib/consultation/consultation-progress.mjs";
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

/** Reads the list once per `enabled` screen, and again on `retry`. A role that may not read the queue simply has none. */
export function useOwnConsultations(enabled:boolean):{phase:OwnPhase;own:OwnConsultation[]|null;retry:()=>void;forget:(entryId:string)=>void}{
 const [state,setState]=useState<{phase:OwnPhase;own:OwnConsultation[]|null}>({phase:enabled?"reading":"off",own:null});
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(!enabled){setState({phase:"off",own:null});return;}
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),READ_TIMEOUT_MS);
  let live=true;
  setState(previous=>({phase:"reading",own:previous.own}));
  void (async()=>{
   let next:{phase:OwnPhase;own:OwnConsultation[]|null}={phase:"failed",own:null};
   try{
    const r=await fetch(OWN_CONSULTATIONS_API,{method:"GET",headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal});
    if(r.status===401||r.status===403||r.status===404)next={phase:"ready",own:[]};
    else{const own=r.status===200?ownConsultations(await r.json()):null;if(own)next={phase:"ready",own};}
   }catch{/* failed: shown as such, with a retry */}
   finally{clearTimeout(timer);}
   if(live)setState(next);
  })();
  return()=>{live=false;clearTimeout(timer);controller.abort();};
 },[enabled,attempt]);
 const retry=useCallback(()=>setAttempt(n=>n+1),[]);
 const forget=useCallback((entryId:string)=>setState(previous=>previous.own?{...previous,own:previous.own.filter(e=>e.entryId!==entryId)}:previous),[]);
 return {...state,retry,forget};
}

/**
 * The one confirmation before a consultation is finished: the chart and the doctor's queue row both ask it here, so the question,
 * the patient named in it and the way it is cancelled are the same in both places. Only the confirm button says where the doctor goes next.
 */
export function FinishConsultationDialog({open,where,lang,patientName,busy=false,onConfirm,onCancel}:{open:boolean;where:"chart"|"queue";lang:Lang;patientName:string;busy?:boolean;onConfirm:()=>void;onCancel:()=>void}){
 const question=finishConfirmation(lang,where);
 return <ConfirmDialog open={open} lang={lang} title={question.title} message={question.message} patientName={patientName} confirmLabel={question.confirmLabel} busy={busy} onConfirm={onConfirm} onCancel={onCancel}/>;
}

/** Shown while no patient is open: the wait, a failed read with its retry, or the list with one "Resume consultation" per row. */
export function OwnConsultations({phase,own,lang,onResume,onRetry}:{phase:OwnPhase;own:OwnConsultation[]|null;lang:Lang;onResume:(entry:OwnConsultation)=>void;onRetry:()=>void}){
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
