import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {observationSessionBoundary} from "./observation-handoff.ts";

/** M05 task-to-task context is a one-use, session-bound navigation hint only.
 * The next screen independently reauthorizes through its existing BFF.
 * Nothing is persisted or added to the URL. Reload/new-tab navigation asks staff to select the record again.
 */
export const M05_CONTEXT_KEY="medicuria.m05.taskContext";
export const LEGACY_START_NOTE_KEY="medicuria.m05.startNote";
export const TTL_MS=15*60*1000;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export type M05Screen="M05-S01"|"M05-S02"|"M05-S03"|"M05-S04"|"M05-S05";
export type M05Context={patient:string;encounter:string;note?:string};
export const M05_ROUTE=(screen:M05Screen)=>screenPath(screen);

/** Pure validation, exported for the contract test. Returns null for anything that is not a fresh, well-formed context. */
export function parseContext(raw:string|null,now:number,requireFresh=true):M05Context|null{
 if(!raw)return null;
 let v:unknown;
 try{v=JSON.parse(raw);}catch{return null;}
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 const o=v as Record<string,unknown>;
 const p=typeof o.patient==="string"?o.patient.toLowerCase():"",e=typeof o.encounter==="string"?o.encounter.toLowerCase():"";
 if(!uuid.test(p)||!uuid.test(e))return null;
 if(requireFresh&&(typeof o.at!=="number"||!Number.isFinite(o.at)||o.at>now+5000||now-o.at>TTL_MS))return null;
 const n=typeof o.note==="string"?o.note.toLowerCase():"";
 return n&&uuid.test(n)?{patient:p,encounter:e,note:n}:{patient:p,encounter:e};
}

type Pending={context:M05Context;at:number;boundary:string};
let pending:Pending|null=null;

/** Purge older cleartext keys without restoring their unbound contents. */
function purgeLegacyContext():void{
 if(typeof window==="undefined")return;
 try{window.sessionStorage.removeItem(M05_CONTEXT_KEY);window.sessionStorage.removeItem(LEGACY_START_NOTE_KEY);}catch{/* storage disabled */}
}

/** An invalid context or changed session never preserves an older hint. */
export function handOff(ctx:M05Context,boundary=observationSessionBoundary(),now=Date.now()):boolean{
 pending=null;purgeLegacyContext();
 if(typeof window==="undefined"||!boundary||boundary!==observationSessionBoundary()||!Number.isFinite(now))return false;
 try{
  const clean=parseContext(JSON.stringify(ctx),now,false);
  if(!clean)return false;
  pending={context:clean,at:now,boundary};return true;
 }catch{return false;}
}

/** Consume before checking; refused/expired hints cannot be recovered by a later session. */
export function takeContext(now=Date.now()):M05Context|null{
 const value=pending;pending=null;purgeLegacyContext();
 if(!value||!Number.isFinite(now)||value.at>now+5000||now-value.at>TTL_MS||observationSessionBoundary()!==value.boundary)return null;
 return {...value.context};
}

export function dropContext():void{pending=null;purgeLegacyContext();}

if(typeof window!=="undefined"){
 purgeLegacyContext();
 window.addEventListener?.("pagehide",dropContext);
}
