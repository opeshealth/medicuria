/** M09 task-to-task hand-off (navigation only, no authority). The record, verification, recording and outcome screens pass references through a one-use,
 * 15-minute sessionStorage entry instead of the URL. No medication, dose, unit or route value is ever carried: those are entered again at the bedside.
 * Every command is still checked by the server, so a stale or foreign reference only produces its refusal. */
export const M09_CONTEXT_KEY="medicuria.m09.taskContext";
export const TTL_MS=15*60*1000;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export type M09Context={patient?:string;dose?:string;orderVersion?:string;checkId?:string;safetyRev?:string};
export function parseContext(raw:string|null,now:number):M09Context|null{
 if(!raw)return null;
 let v:unknown;
 try{v=JSON.parse(raw);}catch{return null;}
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 const o=v as Record<string,unknown>;
 if(typeof o.at!=="number"||!Number.isFinite(o.at)||o.at>now+5000||now-o.at>TTL_MS)return null;
 const out:M09Context={};
 for(const k of ["patient","dose","checkId"] as const){const x=o[k];if(typeof x==="string"&&uuid.test(x.toLowerCase()))out[k]=x.toLowerCase();}
 for(const k of ["orderVersion","safetyRev"] as const){const x=o[k];if(typeof x==="string"&&/^[1-9][0-9]{0,11}$/.test(x))out[k]=x;}
 return out.patient?out:null;
}
export function handOff(ctx:M09Context){
 try{
  const clean=parseContext(JSON.stringify({...ctx,at:0}),0);
  if(!clean){window.sessionStorage.removeItem(M09_CONTEXT_KEY);return;}
  window.sessionStorage.setItem(M09_CONTEXT_KEY,JSON.stringify({...clean,at:Date.now()}));
 }catch{/* storage blocked: the destination asks again */}
}
/** Reads and removes the hand-off (one use). */
export function takeContext():M09Context|null{
 try{
  const raw=window.sessionStorage.getItem(M09_CONTEXT_KEY);
  window.sessionStorage.removeItem(M09_CONTEXT_KEY);
  return parseContext(raw,Date.now());
 }catch{return null;}
}
