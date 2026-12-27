"use client";
/** Reads for the emergency workspace from the bed service and the patient registry: outcomes waiting, length of stay, provisional identities. Reads
 * only; "refused" and "unavailable" are kept apart from an empty list. */
import {useEffect,useState} from "react";
import {bff,uuid} from "../../../../lib/clinical-bff";

/**
 * Reads of the drawn emergency workspace that come from services other than the triage queue:
 *  - outcomes proposed and waiting for a second person (M04 adt/outcomes, through the beds proxy),
 *  - how stays ended over a window of days (M04 adt/throughput/{days}),
 *  - provisional identities left to complete (M01 registry provisional-worklist).
 * The server decides who may read each; a refusal is "denied" and a failure "unavailable", never an empty list or a zero.
 */
export type EdRead<T>=T|"denied"|"unavailable"|null;
export type PendingOutcome={outcomeId:string;encounterId:string;patientId:string;outcome:string;reason:string;proposedAt:string;ownProposal:boolean};
export type Throughput={admissions:number|null;discharged:number|null;deceased:number|null;transfersOut:number|null;sentElsewhere:number|null};
export type Provisional={patientId:string;reason:string;recordedAt:string};

const phaseOf=(status:number)=>status===401||status===403?"denied" as const:"unavailable" as const;
const int=(v:unknown)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0?v:null;

export function usePendingOutcomes(on:boolean):EdRead<PendingOutcome[]>{
 const [v,setV]=useState<EdRead<PendingOutcome[]>>(null);
 useEffect(()=>{
  if(!on)return;let live=true;
  void bff<{items:PendingOutcome[]}>("beds","GET","outcomes-pending").then(r=>{
   if(!live)return;
   if(!r.ok){setV(phaseOf(r.status));return;}
   setV(Array.isArray(r.data?.items)&&r.data.items.every(x=>uuid.test(x.patientId)&&uuid.test(x.encounterId))?r.data.items:"unavailable");
  });
  return()=>{live=false;};
 },[on]);
 return v;
}

export function useThroughput(on:boolean,days:number):EdRead<Throughput>{
 const [v,setV]=useState<EdRead<Throughput>>(null);
 useEffect(()=>{
  if(!on||!Number.isInteger(days)||days<1||days>90)return;let live=true;
  void bff<{facility?:Record<string,unknown>}>("beds","GET","throughput/"+days).then(r=>{
   if(!live)return;
   if(!r.ok){setV(phaseOf(r.status));return;}
   const f=r.data?.facility;
   setV(f&&typeof f==="object"?{admissions:int(f.admissions),discharged:int(f.discharged),deceased:int(f.deceased),transfersOut:int(f.transfersOut),sentElsewhere:int(f.sentElsewhere)}:"unavailable");
  });
  return()=>{live=false;};
 },[on,days]);
 return v;
}

/** The emergency accesses to records and how far their review is (identity service). It names no patient and no reason. */
export type AccessUsed={grantId:string;actorName?:string;actorRef:string;grantedAt:string;reviewStatus:string;overdue:boolean};
export function useAccessUsed(on:boolean):EdRead<AccessUsed[]>{
 const [v,setV]=useState<EdRead<AccessUsed[]>>(null);
 useEffect(()=>{
  if(!on)return;let live=true;
  void fetch("/api/identity-and-access/emergency-access-overview",{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error"}).then(async r=>{
   const items=r.ok?(await r.json() as {items?:unknown}).items:null;
   if(live)setV(Array.isArray(items)?items as AccessUsed[]:r.status===404?"denied":phaseOf(r.status));
  }).catch(()=>{if(live)setV("unavailable");});
  return()=>{live=false;};
 },[on]);
 return v;
}

/** The first page of provisional identities; total is the server's uncapped count (the page holds at most 200). */
export function useProvisional(on:boolean):EdRead<Provisional[]&{total?:number}>{
 const [v,setV]=useState<EdRead<Provisional[]&{total?:number}>>(null);
 useEffect(()=>{
  if(!on)return;let live=true;
  void bff<{items:Provisional[];total?:number}>("registry","GET","provisional-worklist").then(r=>{
   if(!live)return;
   if(!r.ok){setV(phaseOf(r.status));return;}
   setV(Array.isArray(r.data?.items)&&r.data.items.every(x=>uuid.test(x.patientId))?Object.assign([...r.data.items],{total:Number.isSafeInteger(r.data.total)?r.data.total:undefined}):"unavailable");
  });
  return()=>{live=false;};
 },[on]);
 return v;
}
