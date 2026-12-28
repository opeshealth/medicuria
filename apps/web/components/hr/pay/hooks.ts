"use client";
/** Reads shared by the payroll screens (/workforce/hr/payroll): changes of the month, staff choices, the newest runs. Uses the payroll service through lib/hr/client. A
 * list that is only partly read is a failure, because pay is counted from it. */
import {useCallback,useEffect,useState} from "react";
import {allPages} from "../../../lib/hr/all-pages";
import {call} from "../../../lib/hr/client";
import type {Failure,Page} from "../../../lib/hr/client";
import {readSettings} from "../../../lib/settings/client";
import type {Adjustment,Line,PaySettings,Period,Run} from "./data";

/** The number settings of the payroll service, or null until (or unless) they are read: the forms then use neutral words. */
export function usePaySettings(on=true):PaySettings{
 const [found,setFound]=useState<PaySettings>(null);
 useEffect(()=>{
  if(!on)return;
  let live=true;
  void readSettings("/api/hr/proxy/facility-settings").then(r=>{
   if(live&&r.ok)setFound(Object.fromEntries(r.view.settings.flatMap(x=>typeof x.value==="number"?[[x.key,x.value]]:[])));});
  return()=>{live=false;};
 },[on]);
 return found;
}

/** Every change of the month the service holds, read period by period (the service lists them per period). A failed period is a failure, never "none". */
export function useAllAdjustments(limit=12,on=true){
 const [state,setState]=useState<{phase:"loading"|"ready"|"failed";items:Adjustment[];periods:Period[];failure?:Failure}>({phase:"loading",items:[],periods:[]});
 const [tick,setTick]=useState(0);
 useEffect(()=>{
  const ctl=new AbortController();
  if(!on)return()=>ctl.abort();
  setState(s=>({...s,phase:"loading"}));
  void (async()=>{
   const per=await call<{items:Period[]}>("GET","periods",{signal:ctl.signal});
   if(ctl.signal.aborted)return;
   if(!per.ok){setState({phase:"failed",items:[],periods:[],failure:per});return;}
   const periods=[...per.data.items].sort((a,b)=>b.periodEnd.localeCompare(a.periodEnd)).slice(0,limit);
   const all=await Promise.all(periods.map(p=>call<{items:Adjustment[]}>("GET",`periods/${p.id}/adjustments`,{signal:ctl.signal})));
   if(ctl.signal.aborted)return;
   const bad=all.find(x=>!x.ok);
   if(bad&&!bad.ok){setState({phase:"failed",items:[],periods,failure:bad});return;}
   setState({phase:"ready",periods,items:all.flatMap((x,i)=>x.ok?x.data.items.map(a=>({...a,periodId:periods[i].id})):[])});
  })();
  return()=>ctl.abort();
 },[tick,limit,on]);
 return {...state,reload:useCallback(()=>setTick(x=>x+1),[])};
}

export type StaffOption={id:string;staffNumber:string;givenName:string;familyName:string};
/** Every active member of staff, for an Employee select. */
/** on false: a form about oneself asks for no list of people. */
export function useStaffOptions(on=true){
 const [state,setState]=useState<{phase:"loading"|"ready"|"failed";items:StaffOption[];failure?:Failure}>({phase:"loading",items:[]});
 useEffect(()=>{
  if(!on)return;
  const ctl=new AbortController();
  void allPages<StaffOption>((page,size)=>call<Page<StaffOption>>("GET","staff",{signal:ctl.signal,query:{status:"ACTIVE",page,size}})).then(r=>{
   if(ctl.signal.aborted)return;
   setState(r.ok?{phase:"ready",items:r.data}:{phase:"failed",items:[],failure:r});
  });
  return()=>ctl.abort();
 },[]);
 return state;
}

export type RunLine={run:Run;line:Line};
/** The newest runs (not reversed) with the full lines, so a screen can show one person's pay or every payslip. `staffId` narrows to that person. */
export function useRunLines(staffId?:string,limit=6,on=true){
 const [state,setState]=useState<{phase:"loading"|"ready"|"failed";runs:Run[];items:RunLine[];failure?:Failure}>({phase:"loading",runs:[],items:[]});
 const [tick,setTick]=useState(0);
 useEffect(()=>{
  const ctl=new AbortController();
  if(!on)return()=>ctl.abort();
  setState(s=>({...s,phase:"loading"}));
  void (async()=>{
   const list=await call<Page<Run>>("GET","runs",{signal:ctl.signal,query:{page:0,size:24}});
   if(ctl.signal.aborted)return;
   if(!list.ok){setState({phase:"failed",runs:[],items:[],failure:list});return;}
   const runs=[...list.data.items].filter(r=>r.status!=="REVERSED"&&r.status!=="REJECTED").sort((a,b)=>b.periodEnd.localeCompare(a.periodEnd)||b.runNo-a.runNo).slice(0,limit);
   const full=await Promise.all(runs.map(r=>call<Run>("GET",`runs/${r.id}`,{signal:ctl.signal})));
   if(ctl.signal.aborted)return;
   const bad=full.find(x=>!x.ok);
   if(bad&&!bad.ok){setState({phase:"failed",runs,items:[],failure:bad});return;}
   const items:RunLine[]=[];
   for(const x of full)if(x.ok)for(const line of x.data.lines??[])if(!staffId||line.staffId===staffId)items.push({run:x.data,line});
   setState({phase:"ready",runs,items});
  })();
  return()=>ctl.abort();
 },[tick,staffId,limit,on]);
 return {...state,reload:useCallback(()=>setTick(x=>x+1),[])};
}