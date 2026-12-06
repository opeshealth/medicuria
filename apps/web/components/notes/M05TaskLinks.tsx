"use client";
import Link from "next/link";
import {useCallback,useEffect,useRef} from "react";
import {ArrowRight} from "lucide-react";
import {handOff,dropContext,M05_ROUTE,type M05Context,type M05Screen} from "../../lib/m05/task-context";
import {handoffScreenId} from "../../lib/app-shell/workforce-routes.mjs";
import {handoffToObservationCapture,clearObservationCaptureHandoff,observationSessionBoundary} from "../../lib/m05/observation-handoff";
import {confirmAccessible} from "../dashboards/kit";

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

/** Worklist → record → next-task links between the M05 screens. Only rendered with a loaded, server-verified encounter;
 * identifiers travel in one-use session-bound memory (see lib/m05/task-context), never in the href or storage. */
export function M05TaskLinks({from,targets,ctx,lang,dirty=false}:{from:M05Screen;targets:M05Screen[];ctx:M05Context|null;lang:"en"|"fr";dirty?:boolean}){
 const send=useM05NavigationHandoff(ctx);
 if(!ctx)return null;
 return <nav aria-label={heading[lang]} data-m05-task-links={from}>
  <h2>{heading[lang]}</h2>
  <ul className="syn-note-actions" style={{listStyle:"none",margin:0,padding:0}}>{targets.filter(s=>s!==from).map(s=><li key={s}>
   <Link className="button" href={M05_ROUTE(s)} data-m05-target={s} onClick={e=>{
    if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    clearObservationCaptureHandoff();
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
