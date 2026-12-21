"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {REFRESH_MS,SOURCES,SOURCE_KEYS,hasRows,parseAcuityLabels,readPhase,type AcuityLabel,type Phase,type Read,type SourceKey} from "../../../../lib/dashboards/triage.mjs";

export type Loaded=Partial<Record<SourceKey,Read>>;

async function readQueue(url:string,signal:AbortSignal):Promise<Read>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {phase:"unavailable"};
 try{
  const res=await fetch(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal});
  let body:unknown=null;try{body=await res.json();}catch{body=null;}
  return readPhase(res.status,body);
 }catch{return {phase:"unavailable"};}
}

/**
 * The facility queue view ends when the assessment is signed. The patients waiting for a priority, for a doctor and at a consultation point are three
 * further views of the same service; the emergency lists need all four, or "Waiting for doctor" would stay empty. A case is listed once. When one of
 * the further views cannot be read, the list is marked as incomplete rather than shown as complete.
 */
const LATER_VIEWS=["AWAITING_PRIORITY","AWAITING_ASSIGNMENT","CONSULTATION_WAITING"];
async function readDepartment(signal:AbortSignal):Promise<Read>{
 const url=SOURCES.queue.url;
 const [first,...later]=await Promise.all([url,...LATER_VIEWS.map(v=>url.replace("FACILITY_QUEUE",v))].map(u=>readQueue(u,signal)));
 if(!hasRows(first)&&first.phase!=="empty")return first;
 const rows=[...(first.rows??[])],seen=new Set(rows.map(r=>r.caseId));let more=!!first.more;
 for(const l of later){
  if(l.phase!=="ready"&&l.phase!=="empty"){more=true;continue;}
  if(l.more)more=true;
  for(const r of l.rows??[])if(!seen.has(r.caseId)){seen.add(r.caseId);rows.push(r);}
 }
 return rows.length||more?{phase:"ready",rows,more}:first;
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
  void Promise.all(SOURCE_KEYS.map(async k=>[k,await (k==="queue"?readDepartment(c.signal):readQueue(SOURCES[k].url,c.signal))] as const)).then(results=>{
   busy.current=false;
   if(c.signal.aborted)return;
   const fresh=Object.fromEntries(results) as Loaded;
   setLoaded(prev=>{const next:Loaded={};for(const k of SOURCE_KEYS){const r=fresh[k]!;next[k]=hasRows(r)||!hasRows(prev[k])?r:{...prev[k]!,failed:r.phase} as Read;}return next;});
   if(results.some(([,r])=>hasRows(r)))setLastOk(Date.now());
  });
  return ()=>{c.abort();busy.current=false;};
 },[tick]);

 useEffect(()=>{
  const c=new AbortController();
  void (async()=>{
   try{
    const res=await fetch("/api/clinical/triage/acuity-labels",{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:c.signal});
    let body:unknown=null;try{body=await res.json();}catch{body=null;}
    if(!c.signal.aborted)setLabels(res.status===200?parseAcuityLabels(body):null);
   }catch{if(!c.signal.aborted)setLabels(null);}
  })();
  return ()=>c.abort();
 },[]);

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
