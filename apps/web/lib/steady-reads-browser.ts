"use client";
/** Puts lib/steady-reads.mjs in front of the browser's fetch, once, before any page starts to read; and keeps what the small note says. */
import {useEffect,useSyncExternalStore} from "react";
import {READS_BACK,createSteadyReads} from "./steady-reads.mjs";
import {withReasons} from "./restricted-records/record-reason-browser";

type Note={waiting:number;slow:number;oldFrom:number|null};
const QUIET:Note={waiting:0,slow:0,oldFrom:null};
let note:Note=QUIET;
const listeners=new Set<()=>void>(),old=new Map<symbol,number>();
function say(next:Partial<Note>){
 const merged={...note,...next};
 if(merged.waiting===note.waiting&&merged.slow===note.slow&&merged.oldFrom===note.oldFrom)return;
 note=merged;for(const f of [...listeners])f();
}
const sayOld=()=>say({oldFrom:old.size?Math.min(...old.values()):null});

const MARK="__medicuriaSteadyReads";
if(typeof window!=="undefined"&&!(MARK in window)){
 Object.defineProperty(window,MARK,{value:true});
 const reads=createSteadyReads({fetch:window.fetch.bind(window),origin:window.location.origin,visible:()=>document.visibilityState==="visible",
  onBack:()=>window.dispatchEvent(new Event(READS_BACK)),onChange:s=>say({waiting:s.waiting,slow:s.slow}),place:()=>window.location.pathname});
 window.fetch=withReasons(reads.fetch); // a marked record asks for a reason first
}
const subscribe=(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f);};};
export function useReadingNote():Note{return useSyncExternalStore(subscribe,()=>note,()=>QUIET);}
/** A page that shows lists read before (keepLast) says from when: the time of the oldest one, or null. */
export function useOldLists(from:number|null):void{
 useEffect(()=>{
  if(from===null)return;
  const id=Symbol();old.set(id,from);sayOld();
  return()=>{old.delete(id);sayOld();};
 },[from]);
}
