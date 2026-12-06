"use client";
import {useEffect,useRef} from "react";

export const QUEUE_REFRESH_MS=30_000;
/** Re-runs a queue read every 30 s while the page is visible and online, and again when it becomes visible or reconnects.
 * The reader must keep the rows and the selection on screen while it reads. */
export function useAutoRefresh(refresh:()=>unknown,enabled=true,everyMs=QUEUE_REFRESH_MS){
 const latest=useRef(refresh);latest.current=refresh;
 useEffect(()=>{
  if(!enabled)return;
  const run=()=>{if(document.visibilityState==="visible"&&navigator.onLine)void latest.current();};
  const id=window.setInterval(run,everyMs);
  document.addEventListener("visibilitychange",run);window.addEventListener("online",run);
  return()=>{window.clearInterval(id);document.removeEventListener("visibilitychange",run);window.removeEventListener("online",run);};
 },[enabled,everyMs]);
}
