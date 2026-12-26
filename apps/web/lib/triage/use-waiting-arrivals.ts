"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {useAutoRefresh} from "../app-shell/auto-refresh";
import {csrfHeader} from "../clinical-bff";
import {ARRIVALS_URL,openWaitingArrival,parseWaitingArrivals,withoutQueued,type OpenedArrival,type WaitingArrival} from "./waiting-arrivals.mjs";

/**
 * Today's arrivals that wait for triage and have no case yet, read with the triage queue. `queue` is the queue as last read: a patient it shows is
 * not listed again, and stays off this list afterwards, because this read may be older than the signature that took the patient off the queue.
 * A job without the right to read arrivals (403, 404) simply has none; any other failure is said (`unread`), never shown as "nobody".
 */
export function useWaitingArrivals(queue:readonly {patientId:string}[],enabled=true){
 const [read,setRead]=useState<{rows:WaitingArrival[];hidden:number;all:unknown[]}>({rows:[],hidden:0,all:[]}),[unread,setUnread]=useState(false);
 const taken=useRef(new Set<string>()),turn=useRef(0),opening=useRef(new Map<string,Promise<OpenedArrival>>());
 const reload=useCallback(async():Promise<WaitingArrival[]|undefined>=>{
  if(!enabled)return;
  const mine=++turn.current;
  try{
   const r=await fetch(ARRIVALS_URL,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   const body:unknown=r.status===200?await r.json():null;
   if(mine!==turn.current)return;
   if(r.status===401||r.status===403||r.status===404){setRead({rows:[],hidden:0,all:[]});setUnread(false);return;}
   const parsed=parseWaitingArrivals(body);
   if(!parsed){setUnread(true);return;}
   setRead({...parsed,all:(body as {arrivals:unknown[]}).arrivals});setUnread(false);return parsed.rows;
  }catch{if(mine===turn.current)setUnread(true);}
 },[enabled]);
 useEffect(()=>{void reload();},[reload]);
 useAutoRefresh(reload,enabled);
 const waiting=useMemo(()=>{
  const left=withoutQueued(read.rows,queue),shown=new Set(left.map(w=>w.arrivalId));
  for(const w of read.rows)if(!shown.has(w.arrivalId))taken.current.add(w.arrivalId);
  return left.filter(w=>!taken.current.has(w.arrivalId));
 },[read,queue]);
 /** One request per arrival at a time: a double press waits for the first answer. */
 const open=useCallback((w:WaitingArrival):Promise<OpenedArrival>=>{
  const running=opening.current.get(w.arrivalId);if(running)return running;
  const p=openWaitingArrival(w,{headers:csrfHeader()}).finally(()=>opening.current.delete(w.arrivalId));
  opening.current.set(w.arrivalId,p);return p;
 },[]);
 return {waiting,hidden:read.hidden,unread,arrivals:read.all,reload,open};
}
