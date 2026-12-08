"use client";
import {useEffect,useRef} from "react";

const QUEUE_REFRESH_MS=30_000;
/** Re-runs a queue read every 30 s while the page is visible and online, and again when it becomes visible or reconnects.
 * The reader must keep the rows and the selection on screen while it reads.
 * In-flight guard: when the reader returns a promise, no new read starts until it settles, so a slow older read can never land
 * after a newer one started by this hook. A reader that never settles is released after two intervals so the queue cannot freeze. */
export function useAutoRefresh(refresh:()=>unknown,enabled=true,everyMs=QUEUE_REFRESH_MS){
 const latest=useRef(refresh);latest.current=refresh;
 useEffect(()=>{
  if(!enabled)return;
  let inFlightSince=0;
  const run=()=>{
   if(document.visibilityState!=="visible"||!navigator.onLine)return;
   if(inFlightSince&&Date.now()-inFlightSince<everyMs*2)return;
   const result=latest.current();
   if(result&&typeof (result as PromiseLike<unknown>).then==="function"){
    const started=Date.now();inFlightSince=started;
    const done=()=>{if(inFlightSince===started)inFlightSince=0;};
    (result as PromiseLike<unknown>).then(done,done);
   }
  };
  const id=window.setInterval(run,everyMs);
  document.addEventListener("visibilitychange",run);window.addEventListener("online",run);
  return()=>{window.clearInterval(id);document.removeEventListener("visibilitychange",run);window.removeEventListener("online",run);};
 },[enabled,everyMs]);
}
