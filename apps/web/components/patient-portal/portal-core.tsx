"use client";
/** Reads and shared state of the patient portal screens: one load hook, the state line, the scope-loss signal and the draft guard. */
import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from "react";
import {pcall,classify,losesScope} from "../../lib/patient-portal/patient-client";
import {pdict,type Locale} from "../../lib/patient-portal/patient-i18n";
import {humanize} from "../../lib/patient-portal/words";
import {Btn,Empty,Ico} from "./portal-kit";
import {X} from "./portal-text";

export type T=(typeof pdict)[Locale];
export type Phase="loading"|"ready"|"signin"|"forbidden"|"unavailable"|"external"|"error";
export type RescheduleDraft={serviceCode:string;locationRef:string;startsAt:string|null};
export type Errors=Record<string,string>;
export type Target={screen:string;key:string}|null;
export type Ctx={t:T;x:(typeof X)[Locale];lang:Locale;zone:string|null;subject:string;busy:boolean;offline:boolean;reschedule:RescheduleDraft|null;setReschedule:(v:RescheduleDraft|null)=>void;
 correctionTarget:string;setCorrectionTarget:(resourceRef:string)=>void;
 act:(route:string,body:object,query?:Record<string,string|undefined>)=>Promise<boolean>;go:(s:string,key?:string)=>void;guardLeave:(action:()=>void)=>void;registerDraft:(token:symbol,get:(()=>boolean)|null)=>void;scopeLost:(status:number,code?:string)=>void;
 /** The record the last navigation asked a screen to open (from My work), consumed once by that screen. */
 takeKey:(screen:string)=>string;
 index:(screen:string,rows:{key:string;text:string}[])=>void;
 /** The last action's outcome, repeated inside an open dialog because the page banner is behind it. */
 message:ReactNode;
 setMessage:(m:ReactNode)=>void;
 print:(content:{title:string;sections?:{heading:string;rows:[string,string|null|undefined][]}[];table?:{columns:string[];rows:(string|null|undefined)[][]}})=>void;
 role:"patient"|"proxy";
};

export const ScopeLossContext=createContext<(status:number,code?:string)=>void>(()=>{});
export function usePortalDraft(c:Ctx,dirty:boolean){
 const token=useRef(Symbol("portal-draft")),current=useRef(dirty);current.current=dirty;
 useEffect(()=>{c.registerDraft(token.current,()=>current.current);return()=>c.registerDraft(token.current,null);},[c.registerDraft]);
 return ()=>{current.current=false;};
}
/** The hospital has not connected what supplies this: the answer is settled, so the regular refresh does not ask again. Opening the page anew does. */
const NOT_CONNECTED=new Set(["billing_unavailable","slots_unavailable"]);
/** Reads one portal resource. reload(true) is the quiet refresh: what is on screen stays there while the new answer is fetched. */
export function useLoad<D>(route:string,subject:string,query:Record<string,string|undefined>={},enabled=true){
 const onScopeLoss=useContext(ScopeLossContext),generation=useRef(0),shown=useRef(false),settled=useRef(false);
 const [phase,setPhase]=useState<Phase>(enabled?"loading":"ready");
 const [data,setData]=useState<D|null>(null);
 const [code,setCode]=useState("");
 const qs=JSON.stringify(query);
 const reload=useCallback(async(quiet=false)=>{
  if(!enabled||(quiet&&settled.current))return;
  const keep=quiet&&shown.current,ticket=++generation.current;
  if(!keep){setData(null);setPhase("loading");}
  const r=await pcall<D>("GET",route,{query:{...JSON.parse(qs) as Record<string,string|undefined>,subject:subject||undefined}});
  if(ticket!==generation.current)return;
  settled.current=!r.ok&&NOT_CONNECTED.has(r.code);
  if(r.ok){shown.current=true;setData(r.data);setPhase("ready");setCode("");return;}
  const lost=losesScope(r);
  // A quiet refresh that fails for a passing reason leaves the last good answer on screen.
  if(keep&&!lost)return;
  shown.current=false;setData(null);setCode(r.code);setPhase(classify(r));if(lost)onScopeLoss(r.status,r.code);
 },[route,subject,qs,enabled,onScopeLoss]);
 useEffect(()=>{shown.current=false;settled.current=false;void reload();return()=>{generation.current++;};},[reload]);
 return {phase,data,code,reload};
}
/** The state of a read, in the drawing's words: a loading line, or a red alert with the reason and a retry. */
export function StateView({phase,code,t,onRetry}:{phase:Phase;code:string;t:T;onRetry:()=>void}){
 // A slow answer is said out loud after five seconds; the request itself is not changed or repeated.
 const [slow,setSlow]=useState(false);
 useEffect(()=>{
  setSlow(false);
  if(phase!=="loading")return undefined;
  const timer=window.setTimeout(()=>setSlow(true),5000);
  return()=>window.clearTimeout(timer);
 },[phase]);
 if(phase==="ready")return null;
 if(phase==="loading")return <Empty icon="clock">{slow?t.slow:t.loading}</Empty>;
 // A patient whose portal was never opened by the hospital is told what to do, not only refused.
 if(code==="account_not_found")return <Empty icon="info">{t.notOpened}</Empty>;
 // No service supplies the bills: said plainly, without a code or a button that can only fail again.
 if(code==="billing_unavailable")return <Empty icon="info">{t.billsNotHere}</Empty>;
 if(code==="portal_closed")return <Empty icon="info">{t.closed}</Empty>;
 const msg=phase==="signin"?t.signin:phase==="forbidden"?t.forbidden:phase==="external"?t.external:phase==="error"?t.error:t.unavailable;
 return <div className="crit" role="alert" data-state={phase}><Ico name="alert-triangle"/><div><b>{code?msg+" ("+t.detail+": "+code+")":msg}</b></div><Btn label={t.refresh} icon="arrow-back-up" onClick={onRetry}/></div>;
}
export function csv(v:string){return v.split(",").map(s=>s.trim()).filter(Boolean);}
export const word=(code:string|undefined)=>humanize(code);
const LOC:Record<Locale,string>={en:"en-GB",fr:"fr-FR"};
/** A moment as a day and a time of day in the hospital's zone (UTC, said so elsewhere, while no zone is set). */
export function dayTime(value:string|null|undefined,lang:Locale,zone:string|null):{day:string;time:string}{
 const d=value?new Date(value):null;
 if(!d||Number.isNaN(d.getTime()))return {day:"\u2014",time:"\u2014"};
 const tz=zone||"UTC";
 return {day:new Intl.DateTimeFormat(LOC[lang],{timeZone:tz,dateStyle:"medium"}).format(d),time:new Intl.DateTimeFormat(LOC[lang],{timeZone:tz,timeStyle:"short"}).format(d)};
}
