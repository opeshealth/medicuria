"use client";
import Link from "next/link";
import {useCallback,useEffect,useRef} from "react";
import {ArrowRight} from "lucide-react";
import {handOff,dropContext,M05_ROUTE,type M05Context,type M05Screen} from "../../lib/clinical-notes-and-diagnoses/task-context";
import {handoffScreenId} from "../../lib/app-shell/workforce-routes.mjs";
import {handoffToObservationCapture,clearObservationCaptureHandoff,observationSessionBoundary} from "../../lib/clinical-notes-and-diagnoses/observation-handoff";
import {confirmAccessible} from "../dashboards/kit";
import "./note-workbench.css";

const label:Record<M05Screen,{en:string;fr:string}>={
 "M05-S01":{en:"Back to the patient chart",fr:"Retour au dossier du patient"},
 "M05-S02":{en:"Write or edit the note",fr:"Rédiger ou modifier la note"},
 "M05-S03":{en:"Record a diagnosis",fr:"Saisir un diagnostic"},
 "M05-S04":{en:"Review and sign the note",fr:"Réviser et signer la note"},
 "M05-S05":{en:"Signed note and amendments",fr:"Note signée et amendements"}
};
const heading={en:"Next step for this patient",fr:"Étape suivante pour ce patient"};
const leave={en:"You have unsaved changes. Leave this screen and discard them?",fr:"Des modifications ne sont pas enregistrées. Quitter cet écran et les abandonner ?"};

/** Carries the patient and the visit to the next clinical screen, in memory only, when the user follows a link. No note text is carried. */
export function useM05NavigationHandoff(ctx:M05Context|null){
 const current=useRef(ctx);current.current=ctx;
 const sourceScope=useRef<string|null>(null),sourceBoundary=useRef<string|null>(null);
 const scope=ctx?ctx.patient+"/"+ctx.encounter:null;
 if(sourceScope.current!==scope){sourceScope.current=scope;sourceBoundary.current=scope?observationSessionBoundary():null;}
 const send=useCallback(()=>{
  const context=current.current,boundary=sourceBoundary.current;
  return !!context&&handOff(context,boundary);
 },[]);
 useEffect(()=>{clearObservationCaptureHandoff();},[ctx?.patient,ctx?.encounter]);
 useEffect(()=>{
  const intent=(event:Event)=>{
   const context=current.current,href=(event as CustomEvent<unknown>).detail;
   const target=handoffScreenId(href,window.location.origin);
   if(target==="M06-S01"){
    if(context&&sourceBoundary.current&&sourceBoundary.current===observationSessionBoundary())handoffToObservationCapture({patient:context.patient,encounter:context.encounter});else clearObservationCaptureHandoff();
    return;
   }
   clearObservationCaptureHandoff();
   if(context&&target&&/^M05-S0[1-5]$/.test(target))send();
   else if(context)dropContext();
  };
  window.addEventListener("medicuria:navigation-intent",intent);
  return()=>window.removeEventListener("medicuria:navigation-intent",intent);
 },[send]);
 return send;
}

/** Next-step links between the chart, the note screens and the diagnosis screen. Shown only once the visit is open;
 * the patient and the visit travel in one-use memory (see lib/clinical-notes-and-diagnoses/task-context), never in the link or in browser storage. */
export function M05TaskLinks({from,targets,ctx,lang,dirty=false}:{from:M05Screen;targets:M05Screen[];ctx:M05Context|null;lang:"en"|"fr";dirty?:boolean}){
 const send=useM05NavigationHandoff(ctx);
 if(!ctx)return null;
 return <nav className="m05-links" aria-label={heading[lang]} data-m05-task-links={from}>
  <h2>{heading[lang]}</h2>
  <ul>{targets.filter(s=>s!==from).map(s=><li key={s}>
   <Link href={M05_ROUTE(s)} data-m05-target={s} onClick={e=>{
    if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    clearObservationCaptureHandoff();
    // The editor's own question was already answered with "Discard and continue" (use-unsaved-navigation).
    if(e.currentTarget.dataset.leaveApproved){send();return;}
    if(dirty){
     e.preventDefault();
     const href=M05_ROUTE(s);
     void confirmAccessible(leave[lang],lang).then(ok=>{if(ok){send();window.location.assign(href);}});
     return;
    }
    send();
   }}><ArrowRight className="icon-md" aria-hidden="true"/>{label[s][lang]}</Link></li>)}</ul>
 </nav>;
}
export const M05_LEAVE_PROMPT=leave;
