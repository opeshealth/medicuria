"use client";
/** How the settings pages read the services, and how they name a setting and a stored entry. Apart from SettingsRegister.tsx, because the list of waiting
 * approvals on the director's desk needs only this: with the register came every form of the control panel. */
import {useCallback,useEffect,useRef,useState} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {TEXT,describe} from "../../lib/facility-configuration/facility-settings";
import type {Setting} from "../../lib/facility-configuration/facility-settings";
import {showTime} from "../../lib/facility-profile";
import {programmeDisplayText} from "../../lib/programmes/pages";
import {isId,type Locale} from "./text";

export type Read={state:"loading"|"ready"|"denied"|"failed";/** Failed because this part is not installed on this server: asking again gives the same answer. */off?:boolean;data?:unknown;/** X-Referral-Scope of the answer: a referral setting is changed for the scope it was read in. */scope?:string};
export type Reads=Record<string,Read>;
/** The reads under way, by address: two lists that need the same address at the same time share one request. Nothing is kept after the answer. */
const underWay=new Map<string,Promise<Read>>();
/** What a service or its web door answers when a part is not installed here (the same codes as control-panel/Links.tsx). */
const NOT_SET_UP=/_not_configured$|^module_not_authorized$|^cell_not_integrated$/;
const refusal=async(res:Response)=>{const said=await res.json().catch(()=>null) as {code?:unknown;error?:unknown}|null;return String(said?.code??said?.error??"");};
async function readOnce(url:string):Promise<Read>{
 try{
  const res=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{"Accept":"application/json"}});
  if(!res.ok)return res.status===401||res.status===403?{state:"denied"}:res.status===503&&NOT_SET_UP.test(await refusal(res))?{state:"failed",off:true}:{state:"failed"};
  return {state:"ready",data:await res.json(),scope:res.headers.get("X-Referral-Scope")??undefined};
 }catch{return {state:"failed"};}
}
/** Reads an address. `again`: after a save or a refresh the answer under way may be older than the change, so the service is asked anew. */
function readShared(url:string,again:boolean):Promise<Read>{
 const same=again?undefined:underWay.get(url);
 if(same)return same;
 const mine=readOnce(url);
 underWay.set(url,mine);
 void mine.then(()=>{if(underWay.get(url)===mine)underWay.delete(url);});
 return mine;
}
/** Reads each address once for the settings on screen; an address that joins later is read alone. A failed read is reported as failed, never as an empty value. */
export function useReads(urls:string[]){
 const key=[...new Set(urls)].sort().join("\n");
 const [reads,setReads]=useState<Reads>({});
 const asked=useRef(new Map<string,number>());
 const load=useCallback(async(url:string,again=true,quiet=false)=>{
  const turn=(asked.current.get(url)??0)+1;
  asked.current.set(url,turn);
  // What was read stays while it is read again: a change started on another setting of the same address is not lost.
  setReads(old=>quiet||old[url]?.state==="ready"?old:{...old,[url]:{state:"loading"}});
  const next=await readShared(url,again);
  // An older answer that comes late does not replace a newer one.
  if(asked.current.get(url)===turn)setReads(old=>({...old,[url]:next}));
 },[]);
 const reload=useCallback(()=>{if(key)key.split("\n").forEach(url=>void load(url));},[key,load]);
 useEffect(()=>{if(key)key.split("\n").forEach(url=>{if(!asked.current.has(url))void load(url,false);});},[key,load]);
 // An address that did not answer is asked again by itself, so that one slow first answer does not stay on the screen as an error.
 const lost=Object.keys(reads).filter(url=>reads[url].state==="failed"&&!reads[url].off&&key.split("\n").includes(url));
 useAutoRefresh(()=>Promise.all(lost.map(url=>load(url,true,true))),lost.length>0);
 return {reads,load,reload};
}
export const when=(v:string)=>!v?"":/^\d{4}-\d{2}-\d{2}T/.test(v)&&!Number.isNaN(Date.parse(v))?showTime(v):v;
/** One line for a stored entry, without identifiers, review state, author or dates (those have their own columns). */
export function plain(row:Record<string,unknown>,locale:Locale):string{
 const words=TEXT[locale];
 const kept=Object.fromEntries(Object.entries(row).filter(([k,v])=>!isId(v)&&!/(^id$|Id$|_id$|status$|state$|version$|(by|at)$)/i.test(k)&&v!==null&&v!==""));
 return describe(Object.keys(kept).length?kept:row,words)||words.notSet;
}
export const settingName=(s:Setting,locale:Locale)=>programmeDisplayText(locale==="fr"?s.labelFr:s.labelEn,locale);
