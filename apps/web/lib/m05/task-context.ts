import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
/** M05 task-to-task context hand-off (navigation only, no authority).
 * Carries opaque patient / encounter / note UUIDs between the five M05 screens through sessionStorage, never the URL,
 * so no identifier reaches history, logs, analytics or the Referer header. The values are one-use and expire after
 * TTL_MS. The destination screen still loads everything through its BFF, which re-checks session, role, consent and cell scope:
 * a stale or foreign identifier only produces the destination's own denied state.
 */
export const M05_CONTEXT_KEY="medicuria.m05.taskContext";
/** Written by the M05-S01 "Start clinical note" link (shared LongitudinalReadWorkspace); still honoured. */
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

/** Stores the context for the next M05 screen. A missing or invalid encounter clears any earlier hand-off. */
export function handOff(ctx:M05Context){
 try{
  const clean=parseContext(JSON.stringify(ctx),0,false);
  if(!clean){window.sessionStorage.removeItem(M05_CONTEXT_KEY);return;}
  window.sessionStorage.setItem(M05_CONTEXT_KEY,JSON.stringify({...clean,at:Date.now()}));
 }catch{/* storage blocked: the destination asks for the identifiers */}
}

/** Reads and removes the hand-off (one use). The legacy M05-S01 key has no timestamp and is also consumed once. */
export function takeContext():M05Context|null{
 try{
  const raw=window.sessionStorage.getItem(M05_CONTEXT_KEY),legacy=window.sessionStorage.getItem(LEGACY_START_NOTE_KEY);
  window.sessionStorage.removeItem(M05_CONTEXT_KEY);window.sessionStorage.removeItem(LEGACY_START_NOTE_KEY);
  return parseContext(raw,Date.now())??parseContext(legacy,Date.now(),false);
 }catch{return null;}
}

/** Clears any pending hand-off, used on "Clear patient context" so a patient switch never resurfaces the previous patient. */
export function dropContext(){
 try{window.sessionStorage.removeItem(M05_CONTEXT_KEY);window.sessionStorage.removeItem(LEGACY_START_NOTE_KEY);}catch{/* nothing stored */}
}
