"use client";
import {useEffect,useState} from "react";
import {csrfHeader} from "../clinical-bff";
/** When each patient is due to be measured again: worked out by the service from the hospital's own priority policy, never here. */
export type MeasureAgain={dueAt:string;overdue:boolean};
const MOST=40,TOGETHER=5,EVERY_MS=120_000;
/** The due times of prioritised cases, by case id. A case without a policy time, or one that could not be read, is simply absent. */
export function useMeasureAgain(rows:readonly {patientId:string;caseId:string}[]):ReadonlyMap<string,MeasureAgain>{
 const [due,setDue]=useState<ReadonlyMap<string,MeasureAgain>>(new Map());
 const key=rows.slice(0,MOST).map(r=>r.patientId+"/"+r.caseId).join(",");
 useEffect(()=>{
  if(!key)return;
  const c=new AbortController();
  const read=async()=>{
   const found=new Map<string,MeasureAgain>(),wanted=key.split(",").map(x=>x.split("/"));
   for(let i=0;i<wanted.length&&!c.signal.aborted;i+=TOGETHER)await Promise.all(wanted.slice(i,i+TOGETHER).map(async([patient,caseId])=>{
    try{
     const r=await fetch("/api/clinical/triage/annotations/"+encodeURIComponent(patient),{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",signal:c.signal,
      headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify({caseIds:[caseId]})});
     if(r.status!==200)return;
     const one=(await r.json() as {cases?:{caseId:string;reassessmentDueAt:string|null;overdue:boolean}[]}).cases?.find(x=>x.caseId===caseId);
     if(one?.reassessmentDueAt)found.set(caseId,{dueAt:one.reassessmentDueAt,overdue:one.overdue});
    }catch{/* no mark for this patient */}
   }));
   if(!c.signal.aborted)setDue(found);
  };
  void read();
  const timer=window.setInterval(()=>{if(document.visibilityState==="visible")void read();},EVERY_MS);
  return()=>{c.abort();window.clearInterval(timer);};
 },[key]);
 return due;
}
