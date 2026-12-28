/**
 * Keeps lists and cards fresh: one shared timer for the whole page asks every visible list to read again.
 * Only for reads. Nothing runs while the page is hidden, offline or locked, so an unattended screen does not load the services.
 */
"use client";
import {useEffect,useRef} from "react";
import {READS_BACK} from "../steady-reads.mjs";
import {asRefresh} from "../read-again.mjs";
import {lockMarkerPresent} from "../../components/app-shell/screen-lock.mjs";

const QUEUE_REFRESH_MS=30_000;
/** A card that appeared less than this before the common beat has just read its data; it waits for the next one. */
const JUST_READ_MS=5000;
/** One timer and one pair of listeners per interval for the whole page: the cards read on the same beat, so equal reads can travel once
 * (cachedGetJson with sameMoment). Nothing runs while no card needs it; a hidden or offline page skips its beats. */
type Beat={timer:number;runs:Map<()=>void,number>;all:()=>void};
const beats=new Map<number,Beat>();
function onBeat(run:()=>void,everyMs:number):()=>void{
 let beat=beats.get(everyMs);
 if(!beat){
  const runs=new Map<()=>void,number>();
  const each=(from:number)=>{for(const [f,since] of [...runs])if(since<=from)try{f();}catch(e){reportError(e);}};// one failing card never stops the others
  const all=()=>each(Infinity);
  beat={runs,all,timer:window.setInterval(()=>{/* the next beat follows: no repeats */if(document.visibilityState==="visible")asRefresh(()=>each(Date.now()-JUST_READ_MS));},everyMs)};
  beats.set(everyMs,beat);
  document.addEventListener("visibilitychange",all);window.addEventListener("online",all);window.addEventListener(READS_BACK,all); // lost reads answer again
 }
 const own=beat;own.runs.set(run,Date.now());
 return()=>{
  own.runs.delete(run);
  if(own.runs.size)return;
  window.clearInterval(own.timer);document.removeEventListener("visibilitychange",own.all);window.removeEventListener("online",own.all);window.removeEventListener(READS_BACK,own.all);
  if(beats.get(everyMs)===own)beats.delete(everyMs);
 };
}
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
   // Behind the screen lock every read is refused: a refusal must not replace the page, and what is typed on it, under the cover.
   if(lockMarkerPresent(document.cookie))return;
   if(inFlightSince&&Date.now()-inFlightSince<everyMs*2)return;
   const result=latest.current();
   if(result&&typeof (result as PromiseLike<unknown>).then==="function"){
    const started=Date.now();inFlightSince=started;
    const done=()=>{if(inFlightSince===started)inFlightSince=0;};
    (result as PromiseLike<unknown>).then(done,done);
   }
  };
  return onBeat(run,everyMs);
 },[enabled,everyMs]);
}
