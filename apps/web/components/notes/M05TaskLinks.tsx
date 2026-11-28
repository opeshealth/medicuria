"use client";
import Link from "next/link";
import {handOff,M05_ROUTE,type M05Context,type M05Screen} from "../../lib/m05/task-context";

const label:Record<M05Screen,{en:string;fr:string}>={
 "M05-S01":{en:"Back to clinical workspace",fr:"Retour à l’espace clinique"},
 "M05-S02":{en:"Open in note editor",fr:"Ouvrir dans l’éditeur de note"},
 "M05-S03":{en:"Diagnoses for this encounter",fr:"Diagnostics de cette consultation"},
 "M05-S04":{en:"Open signing review",fr:"Ouvrir la revue de signature"},
 "M05-S05":{en:"Signed note and amendments",fr:"Note signée et amendements"}
};
const heading={en:"Next task for this encounter",fr:"Tâche suivante pour cette consultation"};
const leave={en:"You have unsaved changes. Leave this screen and discard them?",fr:"Des modifications ne sont pas enregistrées. Quitter cet écran et les abandonner ?"};

/** Worklist → record → next-task links between the M05 screens. Only rendered with a loaded, server-verified encounter;
 * identifiers travel in sessionStorage (see lib/m05/task-context), never in the href. */
export function M05TaskLinks({from,targets,ctx,lang,dirty=false}:{from:M05Screen;targets:M05Screen[];ctx:M05Context|null;lang:"en"|"fr";dirty?:boolean}){
 if(!ctx)return null;
 return <nav aria-label={heading[lang]} data-m05-task-links={from}>
  <h2>{heading[lang]}</h2>
  <ul className="syn-note-actions">{targets.filter(s=>s!==from).map(s=><li key={s}>
   <Link href={M05_ROUTE(s)} data-m05-target={s} onClick={e=>{
    if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    if(dirty&&!window.confirm(leave[lang])){e.preventDefault();return;}
    handOff(ctx);
   }}>{label[s][lang]}</Link></li>)}</ul>
 </nav>;
}
export const M05_LEAVE_PROMPT=leave;
