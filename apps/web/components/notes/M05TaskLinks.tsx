"use client";
import Link from "next/link";
import {useEffect,useRef} from "react";
import {handOff,M05_ROUTE,type M05Context,type M05Screen} from "../../lib/m05/task-context";
import {OBSERVATION_CAPTURE_ROUTE,handoffToObservationCapture,clearObservationCaptureHandoff,observationSessionBoundary} from "../../lib/m05/observation-handoff";

const label:Record<M05Screen,{en:string;fr:string}>={
 "M05-S01":{en:"Back to clinical workspace",fr:"Retour à l’espace clinique"},
 "M05-S02":{en:"Open in note editor",fr:"Ouvrir dans l’éditeur de note"},
 "M05-S03":{en:"Diagnoses for this encounter",fr:"Diagnostics de cette consultation"},
 "M05-S04":{en:"Open signing review",fr:"Ouvrir la revue de signature"},
 "M05-S05":{en:"Signed note and amendments",fr:"Note signée et amendements"}
};
const heading={en:"Next task for this encounter",fr:"Tâche suivante pour cette consultation"};
const leave={en:"You have unsaved changes. Leave this screen and discard them?",fr:"Des modifications ne sont pas enregistrées. Quitter cet écran et les abandonner ?"};

/** Uses the existing shell intent only after normal, uncancelled navigation. No authority or draft text is carried. */
export function useM05NavigationHandoff(ctx:M05Context|null){
 const current=useRef(ctx);current.current=ctx;
 const sourceScope=useRef<string|null>(null),sourceBoundary=useRef<string|null>(null);
 const scope=ctx?ctx.patient+"/"+ctx.encounter:null;
 if(sourceScope.current!==scope){sourceScope.current=scope;sourceBoundary.current=scope?observationSessionBoundary():null;}
 useEffect(()=>{clearObservationCaptureHandoff();},[ctx?.patient,ctx?.encounter]);
 useEffect(()=>{
  const intent=(event:Event)=>{
   const context=current.current,href=(event as CustomEvent<unknown>).detail;
   if(typeof href!=="string"){clearObservationCaptureHandoff();return;}
   let target:URL;try{target=new URL(href,window.location.origin);}catch{clearObservationCaptureHandoff();return;}
   if(target.origin!==window.location.origin||target.username||target.password||target.search||target.hash){clearObservationCaptureHandoff();return;}
   if(target.pathname===OBSERVATION_CAPTURE_ROUTE){
    if(context&&sourceBoundary.current&&sourceBoundary.current===observationSessionBoundary())handoffToObservationCapture({patient:context.patient,encounter:context.encounter});else clearObservationCaptureHandoff();
    return;
   }
   clearObservationCaptureHandoff();
   if(context&&/^\/workforce\/clinical\/M05-S0[1-5]$/.test(target.pathname))handOff(context);
  };
  window.addEventListener("medicuria:navigation-intent",intent);
  return()=>window.removeEventListener("medicuria:navigation-intent",intent);
 },[]);
}

/** Worklist → record → next-task links between the M05 screens. Only rendered with a loaded, server-verified encounter;
 * identifiers travel in sessionStorage (see lib/m05/task-context), never in the href. */
export function M05TaskLinks({from,targets,ctx,lang,dirty=false}:{from:M05Screen;targets:M05Screen[];ctx:M05Context|null;lang:"en"|"fr";dirty?:boolean}){
 useM05NavigationHandoff(ctx);
 if(!ctx)return null;
 return <nav aria-label={heading[lang]} data-m05-task-links={from}>
  <h2>{heading[lang]}</h2>
  <ul className="syn-note-actions">{targets.filter(s=>s!==from).map(s=><li key={s}>
   <Link href={M05_ROUTE(s)} data-m05-target={s} onClick={e=>{
    if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    clearObservationCaptureHandoff();
    if(dirty&&!window.confirm(leave[lang])){e.preventDefault();return;}
    handOff(ctx);
   }}>{label[s][lang]}</Link></li>)}</ul>
 </nav>;
}
export const M05_LEAVE_PROMPT=leave;
