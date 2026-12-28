"use client";
// Reads endpoint areas for one period, each on its own: an area that fails does not hide the others and can be read again alone.
// The totals entered from paper registers are laid over the figures here, once, so that every table, file, printout and saved report agrees.
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {readTwice} from "../../lib/read-again.mjs";
import {isModuleDisabled,loadArea} from "../../lib/statistics/client";
import type {Failure} from "../../lib/statistics/client";
import {applyPaperRegisters} from "../../lib/statistics/paper.mjs";
import {loadPaperTotals} from "../../lib/statistics/reports";
import type {PaperTotals} from "../../lib/statistics/reports";
import type {Outstanding,StatArea,StatResponse} from "../../lib/statistics/types";

export type AreaState=
 {area:StatArea;phase:"loading"}|
 {area:StatArea;phase:"ready";data:StatResponse}|
 {area:StatArea;phase:"failed";failure:Failure};
export type AreaData={
 states:AreaState[];
 /** The responses of the areas that loaded, in the order asked: what flatRows takes. */
 responses:StatResponse[];
 loading:boolean;
 failed:Extract<AreaState,{phase:"failed"}>[];
 /** Wards on a paper register whose total for the period has not been entered, among the areas that loaded. */
 outstanding:Outstanding[];
 /** Set when the list of paper-register wards or their totals could not be read: the figures of those wards are then not to be trusted. */
 paperFailure:Failure|null;
 retry:(area:StatArea)=>void;
 reload:()=>void;
 /** Reads the paper-register totals again, after one was entered or reviewed, without reading the areas again. */
 refreshPaper:()=>void;
};

/** How long an area or the paper-register totals may stay unanswered. The proxy gives up on a service well before this. */
const DEADLINE_MS=45000;
/** What an unanswered read becomes: a failure the screens show with "Try again", never an endless "Loading…". */
const UNANSWERED:Failure={ok:false,kind:"unavailable",status:0,code:"statistics_unavailable",details:[]};

/**
 * Reads several areas at once. Each area settles by itself or fails after a time limit, so one slow service does not hold up the page. Answers to an
 * earlier period are thrown away.
 */
export function useAreaData(areas:readonly StatArea[],period:{from:string;to:string}|null,zone?:string|null):AreaData{
 const list=areas.join(",");
 const key=period?list+"|"+period.from+"|"+period.to+"|"+(zone??""):"";
 const [held,setHeld]=useState<{key:string;parts:Partial<Record<StatArea,AreaState>>}>({key:"",parts:{}});
 const [tick,setTick]=useState(0);
 const current=useRef(key);current.current=key;
 const read=useCallback((area:StatArea,forKey:string,from:string,to:string,signal?:AbortSignal)=>{
  // Every read ends: with the answer, with a failure, or as unanswered after the deadline. Whichever comes first is kept.
  let settled=false;
  const settle=(next:AreaState)=>{
   if(settled)return;
   settled=true;clearTimeout(timer);
   if(signal?.aborted||current.current!==forKey)return;
   setHeld(h=>h.key===forKey?{key:forKey,parts:{...h.parts,[area]:next}}:h);
  };
  const timer=setTimeout(()=>settle({area,phase:"failed",failure:UNANSWERED}),DEADLINE_MS);
  signal?.addEventListener("abort",()=>clearTimeout(timer),{once:true});
  // The first answer of a service that just started can be too slow for the proxy: it is asked once more, inside the same time limit.
  readTwice(()=>loadArea(area,{from,to,zone:zone??undefined,signal}),{stopped:()=>settled||!!signal?.aborted,again:r=>r.ok||r.kind!=="offline"&&!isModuleDisabled(r)}).then(
   r=>settle(r.ok?{area,phase:"ready",data:r.data}:{area,phase:"failed",failure:r}),
   ()=>settle({area,phase:"failed",failure:UNANSWERED}));
 },[zone]);
 useEffect(()=>{
  if(!key||!period)return;
  const ctl=new AbortController();
  setHeld({key,parts:{}});
  for(const area of list.split(",").filter(Boolean) as StatArea[])read(area,key,period.from,period.to,ctl.signal);
  return()=>ctl.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,tick,read]);
 const retry=useCallback((area:StatArea)=>{
  if(!key||!period)return;
  setHeld(h=>h.key===key?{key,parts:{...h.parts,[area]:{area,phase:"loading"}}}:h);
  read(area,key,period.from,period.to);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,read]);
 const reload=useCallback(()=>setTick(x=>x+1),[]);
 // The paper-register wards of the hospital and the totals entered for this period. Until both are read no figure is handed out.
 const paperKey=period&&list?period.from+"|"+period.to:"";
 const [paper,setPaper]=useState<{key:string;totals:PaperTotals|null}>({key:"",totals:null});
 const [paperTick,setPaperTick]=useState(0);
 useEffect(()=>{
  if(!paperKey||!period)return;
  const ctl=new AbortController();
  setPaper(p=>p.key===paperKey?p:{key:paperKey,totals:null});
  // Unanswered totals end as a failure too: the areas that were read are then shown as the services gave them, with the warning about paper registers.
  const none:PaperTotals={wards:[],entries:[],failure:UNANSWERED};
  let settled=false;
  const settle=(totals:PaperTotals)=>{
   if(settled)return;
   settled=true;clearTimeout(timer);
   if(!ctl.signal.aborted)setPaper({key:paperKey,totals});
  };
  const timer=setTimeout(()=>settle(none),DEADLINE_MS);
  loadPaperTotals(period,{signal:ctl.signal}).then(settle,()=>settle(none));
  return()=>{clearTimeout(timer);ctl.abort();};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[paperKey,tick,paperTick]);
 const refreshPaper=useCallback(()=>setPaperTick(x=>x+1),[]);
 return useMemo(()=>{
  const names=list.split(",").filter(Boolean) as StatArea[];
  const read=names.map((area):AreaState=>(held.key===key?held.parts[area]:undefined)??{area,phase:"loading"});
  const totals=paper.key===paperKey?paper.totals:null;
  const laid=totals?applyPaperRegisters(read.flatMap(s=>s.phase==="ready"?[s.data]:[]),totals.wards,totals.entries):null;
  let next=0;
  const states=read.map((s):AreaState=>s.phase!=="ready"?s:laid?{...s,data:laid.responses[next++]}:{area:s.area,phase:"loading"});
  return {
   states,
   responses:states.flatMap(s=>s.phase==="ready"?[s.data]:[]),
   loading:states.some(s=>s.phase==="loading"),
   failed:states.flatMap(s=>s.phase==="failed"?[s]:[]),
   outstanding:laid?.outstanding??[],
   paperFailure:totals?.failure??null,
   retry,reload,refreshPaper
  };
 },[held,key,list,paper,paperKey,retry,reload,refreshPaper]);
}
