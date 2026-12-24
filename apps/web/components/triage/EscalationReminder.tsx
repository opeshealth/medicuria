"use client";
import {useEffect,useRef,useState} from "react";
import {Siren} from "lucide-react";
import {CriticalAlert,CriticalAlerts} from "../dashboards/kit/Kit";
import {LIMIT_REMINDER_TEXT,outsideLimits,type CriticalLimit,type Reading} from "../../lib/triage/limit-reminder.mjs";
/**
 * The reminder where triage readings are signed: signing tells the doctor on duty only of a value beyond a
 * critical limit the hospital entered, which is named here; any other worrying value is escalated or the doctor is called. No limit is known to this screen, and nothing here stops the signature.
 * onEscalate: for a screen that has no "Escalate now" of its own; answers whether the escalation is on the case.
 */
export function EscalationReminder({lang,readings,months=null,escalated=false,onEscalate,disabled=false,className}:{lang:"en"|"fr";readings:Reading[];/** Age in months, for a limit the hospital entered by age. */months?:number|null;escalated?:boolean;onEscalate?:(reason:string)=>Promise<boolean>;disabled?:boolean;className?:string}){
 const t=LIMIT_REMINDER_TEXT[lang];
 const [limits,setLimits]=useState<CriticalLimit[]|"unread"|null>(null),[state,setState]=useState<""|"busy"|"done"|"failed">("");
 const sending=useRef(false);
 useEffect(()=>{
  const c=new AbortController();
  void (async()=>{
   try{
    const r=await fetch("/api/clinical/observation-governance/critical-limits",{credentials:"same-origin",cache:"no-store",redirect:"error",signal:c.signal,headers:{Accept:"application/json"}});
    const v=r.status===200?(await r.json() as {limits?:CriticalLimit[]}).limits:null;
    if(!c.signal.aborted)setLimits(Array.isArray(v)?v:"unread");
   }catch{if(!c.signal.aborted)setLimits("unread");}
  })();
  return()=>c.abort();
 },[]);
 if(escalated||state==="done")return <p role="status" className={className} data-escalation-reminder="escalated">{t.done}</p>;
 const out=Array.isArray(limits)?outsideLimits(limits,readings,months):[];
 const list=out.map(r=>(r.label??r.code)+" "+(lang==="fr"?r.value.replace(".",","):r.value)).join(", ");
 const send=async()=>{
  if(!onEscalate||sending.current)return;
  sending.current=true;setState("busy");
  try{setState(await onEscalate(out.length?t.outside.replace("{l}",list):t.reason)?"done":"failed");}catch{setState("failed");}finally{sending.current=false;}
 };
 return <div data-escalation-reminder={out.length?"outside":limits===null?"loading":limits==="unread"?"unread":limits.length?"inside":"none"}>
  {out.length?<CriticalAlerts label={t.outside.replace("{l}",list)}><CriticalAlert id="triage-outside-limits" title={t.outside.replace("{l}",list)} detail={t.act}/></CriticalAlerts>
   :<p role="note" className={className}>{limits==="unread"?t.unread:limits?.length?t.inside:limits?t.none:t.inside}</p>}
  {state==="failed"?<p role="alert" className={className}>{t.failed}</p>:null}
  {onEscalate?<button type="button" className="button-secondary" disabled={disabled||state==="busy"} aria-busy={state==="busy"||undefined} onClick={()=>void send()}><Siren aria-hidden="true"/>{state==="busy"?t.busy:t.button}</button>:null}
 </div>;
}
