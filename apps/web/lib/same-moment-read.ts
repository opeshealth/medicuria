/**
 * One GET for the panels of a page that ask for the same address in the same instant (a register and the figures above it, for example).
 * Nothing is kept: a read that starts later, and so every refresh after a save, always asks the service again. The answer keeps its status and
 * its body, so each caller still tells a refusal from a failure. A caller that leaves stops waiting; the others still get their answer.
 */
export type Answer={ok:boolean;status:number;json:unknown};
const now=new Map<string,Promise<Answer>>();

/** Shares one request between panels that ask for the same address at the same moment. One panel that leaves does not stop the others. */
export function readTogether(url:string,signal?:AbortSignal):Promise<Answer>{
 const stopped=()=>Object.assign(new Error("aborted"),{name:"AbortError"});
 if(signal?.aborted)return Promise.reject(stopped());
 let one=now.get(url);
 if(!one){
  one=fetch(url,{method:"GET",headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store"}).then(async res=>{
   let json:unknown=null;
   try{json=await res.json();}catch{/* a body that is not JSON: the caller decides by the status */}
   return {ok:res.ok,status:res.status,json};
  });
  now.set(url,one);
  // The panels of one page start their reads in one go, before any microtask runs.
  queueMicrotask(()=>now.delete(url));
 }
 if(!signal)return one;
 const shared=one;
 return new Promise((resolve,reject)=>{
  const leave=()=>reject(stopped());
  signal.addEventListener("abort",leave,{once:true});
  shared.then(resolve,reject).finally(()=>signal.removeEventListener("abort",leave));
 });
}
