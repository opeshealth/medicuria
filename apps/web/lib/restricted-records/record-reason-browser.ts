"use client";
/** The question on screen (components/restricted-records/RecordReasonDialog.tsx) and the reads that wait for it. */
import {useSyncExternalStore} from "react";
import {csrfHeader,newIntentKey} from "../clinical-bff";
import {READS_BACK} from "../steady-reads.mjs";
import {createReasonReads} from "./record-reason.mjs";

export type Question={patient:string;/** One key for one reason: sent again after a lost answer it is written once; another choice gets its own key. */command:string;sent?:string;answer:(given:boolean)=>void};
let waiting:readonly Question[]=[],stale=false;
const listeners=new Set<()=>void>();
const say=()=>{for(const f of [...listeners])f();};
const subscribe=(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f);};};
/** The question to show now; another patient's waits behind it. */
export function useQuestion():Question|null{return useSyncExternalStore(subscribe,()=>waiting[0]??null,()=>null);}
/** True when a reason was saved after a part of the page had stopped waiting. */
export function useStalePage():boolean{return useSyncExternalStore(subscribe,()=>stale,()=>false);}
export function closeStalePage():void{stale=false;say();}
function ask(patient:string):Promise<boolean>{
 return new Promise(resolve=>{
  const q:Question={patient,command:newIntentKey(),answer:given=>{waiting=waiting.filter(x=>x!==q);say();resolve(given);}};
  waiting=[...waiting,q];say();
 });
}
export async function saveReason(q:Question,reasonCode:string,note:string):Promise<boolean>{
 const chosen=reasonCode+"|"+note;
 if(q.sent!==undefined&&q.sent!==chosen)q.command=newIntentKey();
 q.sent=chosen;
 try{
  const res=await fetch("/api/restricted-records/proxy/"+q.patient+"/reasons",{method:"POST",credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(12_000),
   headers:{"Accept":"application/json","Content-Type":"application/json",...csrfHeader()},body:JSON.stringify({commandId:q.command,reasonCode,...(note?{note}:{})})});
  return res.ok;
 }catch{return false;}
}
/** In front of the browser's reads (steady-reads-browser.ts). */
export function withReasons(read:typeof fetch):typeof fetch{
 return createReasonReads({fetch:read,origin:window.location.origin,ask,place:()=>window.location.pathname,pressed:()=>navigator.userActivation?.isActive===true,
  onRecorded:gone=>{if(gone){stale=true;say();}window.dispatchEvent(new Event(READS_BACK));}}).fetch;
}
