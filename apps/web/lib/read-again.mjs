/**
 * A GET that got no answer (status 0: network, time limit) or an unavailable service (502, 503, 504) is asked once more after a short wait.
 * Reads only: never use it for a command. A refusal (401, 403, 404) is an answer and is not asked again. `stopped` says the page was left.
 *
 * One read is repeated ONCE in total, however many layers stand on each other (page, client, lib/steady-reads.mjs in front of fetch): a layer that
 * repeated a read, or gave it up, says so with noteRepeated(), and the layers around it then hand the failure on. Two reads that fail at the same
 * moment may share that word: one of them is then asked once instead of twice, never more.
 */
export async function readTwice(read,{wait=800,stopped=()=>false,again=()=>true}={}){
 if(once)return read();
 const before=repeated,first=await read();
 if(![0,502,503,504].includes(first.status)||repeated!==before||!again(first)||stopped())return first;
 await new Promise(resolve=>setTimeout(resolve,wait));
 if(stopped())return first;
 noteRepeated();
 return asRefresh(read);
}
let repeated=0,once=false;
/** Said by the layer that repeated a read or gave it up. */
export function noteRepeated(){repeated++;}
/** True while a read starts that must be asked once only. Look at it before the first await. */
export const isRefresh=()=>once;
/** Starts reads that are asked once only: a timed refresh (the next one follows anyway) or the second question. Counts for what `run` starts at once. */
export function asRefresh(run){
 const before=once;once=true;
 try{return run();}finally{once=before;}
}
/** readTwice for a read that throws when it fails. `late(error)` is true only for a lost answer, a 502, 503, 504 or a time limit. */
export async function readAgain(ask,late,options){
 const r=await readTwice(async()=>{try{return {status:200,value:await ask()};}catch(error){return {status:late(error)?0:400,error,failed:true};}},options);
 if(r.failed)throw r.error;
 return r.value;
}
/** False for an answer that a second question cannot change: no connection, a page that was left, a module that is off or a set-up that is missing. */
export const unanswered=r=>!/^(?:offline|aborted)$|not_authorized|not_configured|unconfigured|not_integrated|not_deployed/.test(typeof r?.error==="string"?r.error:"");
/** One GET with its JSON body, asked twice as above. Status 0: no answer; body null: none that could be read. */
export function fetchTwice(url,init){
 const once=async()=>{
  try{const r=await fetch(url,init);const body=await r.json().catch(()=>null);return {status:r.status,body,error:body?.code??body?.error};}
  catch{return {status:0,body:null};}
 };
 return readTwice(once,{stopped:()=>!!init?.signal?.aborted,again:unanswered});
}
