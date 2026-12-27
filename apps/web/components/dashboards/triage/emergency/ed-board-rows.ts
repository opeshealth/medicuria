"use client";
/**
 * Emergency patients that are no longer open triage work. Once the doctor takes a patient over, the triage queue drops the case, but the patient is
 * still in the department: in treatment, in observation, or leaving. The emergency board (V710 case events) still names the case; this hook reads its
 * triage summary and record, so the lists and the file keep showing the patient until the outcome is dealt with. Only cases with a recorded stage or
 * outcome are read, one time each; the server decides which of them this person may see (a refused case is simply not added).
 */
import {useEffect,useRef,useState} from "react";
import type {QueueRow} from "../../../../lib/dashboards/triage.mjs";
import type {EdCaseState} from "./ed-events";
import {complaintOf} from "../../../../lib/consultation/triage-rows.mjs";

/** More cases than any department holds at once; the newest are read first. */
const MAX_CASES=200;
async function getJson(url:string):Promise<Record<string,unknown>|null>{
 try{const r=await fetch(url,{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error"});
  return r.status===200?await r.json() as Record<string,unknown>:null;}catch{return null;}
}
async function readRow(c:EdCaseState):Promise<QueueRow|null>{
 const url="/api/clinical/triage/"+c.patientId+"/"+c.caseId;
 const [sum,rec]=await Promise.all([getJson(url),getJson(url+"/assessment")]);
 const s=sum?.case as Record<string,unknown>|undefined;
 if(!s||s.caseId!==c.caseId||typeof s.stage!=="string"||typeof s.arrivedAt!=="string")return null;
 return {caseId:c.caseId,patientId:c.patientId,stage:s.stage,arrivedAt:s.arrivedAt,emergency:false,firstLook:null,paymentState:null,paymentCheckedAt:null,
  safetyHold:s.safetyHold===true,paused:s.paused===true,manualEscalation:s.manualEscalation===true,assigned:!!s.assignee,stationSet:!!s.station,
  priorityCode:typeof rec?.priorityCode==="string"?rec.priorityCode:null,consultationPoint:null,
  concern:complaintOf(rec as {arrivalReason?:string|null;narrative?:string|null}|null)};
}

/** How many cases of the board the page leaves out: those past the newest MAX_CASES. */
export const boardRowsCut=(states:Map<string,EdCaseState>,known:Set<string>|null):number=>
 known?Math.max(0,[...states.values()].filter(c=>(c.stage||c.outcome)&&!known.has(c.caseId)).length-MAX_CASES):0;
/** `known` is null until the triage queue was read, so nothing is read twice. */
export function useBoardRows(states:Map<string,EdCaseState>,known:Set<string>|null):QueueRow[]{
 const [rows,setRows]=useState<Map<string,QueueRow>>(new Map());
 const busy=useRef(new Set<string>());
 const wanted=known?[...states.values()].filter(c=>(c.stage||c.outcome)&&!known.has(c.caseId)).sort((a,b)=>b.lastAt.localeCompare(a.lastAt)).slice(0,MAX_CASES):[];
 const missing=wanted.filter(c=>!rows.has(c.caseId)).map(c=>c.caseId).sort().join(",");
 useEffect(()=>{
  const todo=wanted.filter(c=>!rows.has(c.caseId)&&!busy.current.has(c.caseId));
  if(!todo.length)return;
  let live=true;
  todo.forEach(c=>busy.current.add(c.caseId));
  void (async()=>{
   const got:QueueRow[]=[];
   // A few at a time: the list must not flood the triage service.
   for(let i=0;i<todo.length&&live;i+=6)for(const r of await Promise.all(todo.slice(i,i+6).map(readRow)))if(r)got.push(r);
   todo.forEach(c=>busy.current.delete(c.caseId));
   if(live&&got.length)setRows(p=>{const n=new Map(p);got.forEach(r=>n.set(r.caseId,r));return n;});
  })();
  return()=>{live=false;todo.forEach(c=>busy.current.delete(c.caseId));};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[missing]);
 return wanted.flatMap(c=>{const r=rows.get(c.caseId);
  // The triage record is closed for this case, so a second opinion recorded since is the priority in force (10-H9).
  return r?[c.secondOpinion?{...r,priorityCode:c.secondOpinion}:r]:[];});
}
