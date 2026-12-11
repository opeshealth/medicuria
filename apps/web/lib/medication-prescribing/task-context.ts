import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
/** M08 task-to-task hand-off (navigation only, no authority).
 * The worklist, editor, review, detail and hold screens pass an opaque order UUID (and, for reconciliation, a patient UUID) through a one-use,
 * 15-minute sessionStorage entry instead of the URL, so no identifier reaches history, logs, analytics or the Referer header.
 * The destination still reads the order through /api/medication/proxy, which re-checks session, role, cell scope and the Issue #71 gate:
 * a stale or foreign identifier only produces the destination's own refusal.
 */
export const M08_CONTEXT_KEY="medicuria.m08.taskContext";
export const TTL_MS=15*60*1000;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export type M08Screen="M08-S01"|"M08-S02"|"M08-S03"|"M08-S04"|"M08-S05"|"M08-S06"|"M08-S07";
export type M08Context={order?:string;patient?:string};
export const M08_ROUTE=(screen:M08Screen)=>screenPath(screen);

/** Pure validation, exported for the contract test. Unknown keys are dropped; nothing but well-formed UUIDs survives. */
export function parseContext(raw:string|null,now:number):M08Context|null{
 if(!raw)return null;
 let v:unknown;
 try{v=JSON.parse(raw);}catch{return null;}
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 const o=v as Record<string,unknown>;
 if(typeof o.at!=="number"||!Number.isFinite(o.at)||o.at>now+5000||now-o.at>TTL_MS)return null;
 const pick=(x:unknown)=>typeof x==="string"&&uuid.test(x.toLowerCase())?x.toLowerCase():undefined;
 const order=pick(o.order),patient=pick(o.patient);
 if(!order&&!patient)return null;
 return {...(order?{order}:{}),...(patient?{patient}:{})};
}
export function handOff(ctx:M08Context){
 try{
  const clean=parseContext(JSON.stringify({...ctx,at:0}),0);
  if(!clean){window.sessionStorage.removeItem(M08_CONTEXT_KEY);return;}
  window.sessionStorage.setItem(M08_CONTEXT_KEY,JSON.stringify({...clean,at:Date.now()}));
 }catch{/* storage blocked: the destination asks for the identifier */}
}
/** Reads and removes the hand-off (one use). */
export function takeContext():M08Context|null{
 try{
  const raw=window.sessionStorage.getItem(M08_CONTEXT_KEY);
  window.sessionStorage.removeItem(M08_CONTEXT_KEY);
  return parseContext(raw,Date.now());
 }catch{return null;}
}
