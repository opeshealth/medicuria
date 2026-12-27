"use client";
/** The triage queue and priority names of the emergency workspace. A read without an answer ends as failed, so that staff never wait on a board that no
 * longer moves. */
import {notePriorityRight,usePriorityRight} from "../../../../lib/triage/priority-names";
import {useCallback,useEffect,useRef,useState} from "react";
import {REFRESH_MS,SOURCES,SOURCE_KEYS,hasRows,mergeDepartment,parseAcuityLabels,readPhase,type AcuityLabel,type Phase,type Read,type SourceKey} from "../../../../lib/dashboards/triage.mjs";

export type Loaded=Partial<Record<SourceKey,Read>>;

/** The proxy gives up after 25 s; a read without any answer after this time is a failed read, so the page never says "Loading…" for ever. */
const READ_LIMIT_MS=30000;
async function readQueue(url:string,signal:AbortSignal):Promise<Read>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {phase:"unavailable"};
 const own=new AbortController(),stop=()=>own.abort();
 const timer=window.setTimeout(stop,READ_LIMIT_MS);
 signal.addEventListener("abort",stop,{once:true});
 try{
  const res=await fetch(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:own.signal});
  let body:unknown=null;try{body=await res.json();}catch{body=null;}
  if(res.status===200)notePriorityRight(body);
  return readPhase(res.status,body);
 }catch{return {phase:"unavailable"};}
 finally{window.clearTimeout(timer);signal.removeEventListener("abort",stop);}
}

/**
 * The facility queue view ends when the assessment is signed. The patients waiting for a priority, for a doctor and at a consultation point are three
 * further views of the same service; the emergency lists need all four, or "Waiting for doctor" would stay empty. A case is listed once. When one of
 * the further views cannot be read, the list is marked as incomplete rather than shown as complete. The queue itself is read first and shown at
 * once (onQueue): the service reads only a few lists at a time, and a triage nurse must not wait for the lists of the steps after triage.
 */
const LATER_VIEWS=["AWAITING_PRIORITY","AWAITING_ASSIGNMENT","CONSULTATION_WAITING"];
async function readDepartment(signal:AbortSignal,onQueue:(queue:Read)=>void):Promise<Read>{
 const url=SOURCES.queue.url;
 const first=await readQueue(url,signal);
 if(!hasRows(first))return first;
 onQueue(mergeDepartment(first,LATER_VIEWS.map(()=>undefined)));
 return mergeDepartment(first,await Promise.all(LATER_VIEWS.map(v=>readQueue(url.replace("FACILITY_QUEUE",v),signal))));
}

/**
 * The reads behind every list of the drawn emergency workspace: the four existing views of the M03 facility queue (queue, due reassessments,
 * safety holds, pending hand-overs), the queue with the waits after the assessment, and the hospital's own priority names. Nothing is added up or re-sorted here: the server decides who is
 * listed, in what order, and which of them this person may see (a refusal is a "denied" phase, never an empty list). Refreshes every 30 s while the
 * page is visible; a read that fails keeps the rows of the last good read.
 */
export function useEmergencyReads(){
 const [loaded,setLoaded]=useState<Loaded>({});
 const [labels,setLabels]=useState<AcuityLabel[]|null|undefined>(undefined);
 const [lastOk,setLastOk]=useState<number|null>(null);
 const [online,setOnline]=useState(true);
 const [tick,setTick]=useState(0);
 const busy=useRef(false);

 useEffect(()=>{
  const c=new AbortController();busy.current=true;
  // Each list is shown as soon as it is read: one slow list never keeps the others on "Loading…".
  const show=(k:SourceKey,r:Read)=>{
   if(c.signal.aborted)return;
   setLoaded(prev=>({...prev,[k]:hasRows(r)||!hasRows(prev[k])?r:{...prev[k]!,failed:r.phase}}));
   if(hasRows(r))setLastOk(Date.now());
  };
  // On a refresh the full list of the read before stays until the new one is complete, so patients waiting for a doctor do not flicker away.
  const queueFirst=(r:Read)=>{if(!c.signal.aborted)setLoaded(prev=>hasRows(prev.queue)&&!prev.queue!.waiting?prev:{...prev,queue:r});};
  void Promise.all(SOURCE_KEYS.map(async k=>show(k,await (k==="queue"?readDepartment(c.signal,queueFirst):readQueue(SOURCES[k].url,c.signal))))).then(()=>{
   if(!c.signal.aborted)busy.current=false;
  });
  return ()=>{c.abort();busy.current=false;};
 },[tick]);

 const may=usePriorityRight();
 // The lists stand in the hospital's order of priorities: a failed read of it is asked again at each refresh until it is answered.
 const answered=useRef(false);
 useEffect(()=>{answered.current=false;},[may]);
 useEffect(()=>{
  if(may===undefined||answered.current)return;// the queue read says whether this job may read the names
  if(!may){setLabels(null);return;}
  const c=new AbortController();
  void (async()=>{
   try{
    const res=await fetch("/api/clinical/triage/acuity-labels",{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:c.signal});
    let body:unknown=null;try{body=await res.json();}catch{body=null;}
    if(c.signal.aborted)return;
    const read=res.status===200?parseAcuityLabels(body):null;
    answered.current=!!read||[403,404].includes(res.status);// a refusal is an answer too
    setLabels(read);
   }catch{if(!c.signal.aborted)setLabels(null);}
  })();
  return ()=>c.abort();
 },[may,tick]);

 useEffect(()=>{
  setOnline(typeof navigator==="undefined"||navigator.onLine!==false);
  const bump=()=>{if((typeof document==="undefined"||document.visibilityState!=="hidden")&&!busy.current)setTick(n=>n+1);};
  const id=window.setInterval(bump,REFRESH_MS);
  const onOnline=()=>{setOnline(true);bump();};
  const onOffline=()=>setOnline(false);
  document.addEventListener("visibilitychange",bump);window.addEventListener("online",onOnline);window.addEventListener("offline",onOffline);
  return ()=>{window.clearInterval(id);document.removeEventListener("visibilitychange",bump);window.removeEventListener("online",onOnline);window.removeEventListener("offline",onOffline);};
 },[]);

 const reload=useCallback(()=>setTick(n=>n+1),[]);
 return {loaded,labels,lastOk,online,reload};
}
export type {Phase};
