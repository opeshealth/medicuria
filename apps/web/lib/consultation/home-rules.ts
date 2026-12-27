import {useEffect,useSyncExternalStore} from "react";
import {cachedGetJson} from "../request-cache.mjs";

/** Hospital settings the doctor's pages count with (clinical-core, answer of home-settings). The defaults are the registered ones. */
export type HomeRules=Readonly<{/** Hours before a ticket of an earlier day is passed over. */oldTicketHours:number;/** Days the home and the report look back for a follow-up's reason. */reasonLookbackDays:number;/** Days the Missed and Done lists go back. */followUpLookbackDays:number}>;
export const HOME_RULES:HomeRules=Object.freeze({oldTicketHours:6,reasonLookbackDays:90,followUpLookbackDays:365});
export const HOME_RULES_URL="/api/clinical/triage/consultation/queue/home-settings";
/** An older service sends none of the three, or a value is not a number: the default stays. */
export function parseHomeRules(body:unknown):HomeRules{
 const b=(body&&typeof body==="object"?body:{}) as Record<string,unknown>,n=(k:keyof HomeRules,min:number,max:number)=>{const v=b[k];return typeof v==="number"&&Number.isInteger(v)&&v>=min&&v<=max?v:HOME_RULES[k];};
 return {oldTicketHours:n("oldTicketHours",1,72),reasonLookbackDays:n("reasonLookbackDays",7,365),followUpLookbackDays:n("followUpLookbackDays",30,1095)};
}
const STALE_MS=5*60_000;
let current=HOME_RULES,readAt=0,reading=false;
const listeners=new Set<()=>void>();
const subscribe=(f:()=>void)=>{listeners.add(f);return ()=>{listeners.delete(f);};};
async function load(){
 if(reading||Date.now()-readAt<STALE_MS)return;
 reading=true;
 try{
  const r=await cachedGetJson(HOME_RULES_URL,{signal:AbortSignal.timeout(10_000),ttlMs:0,sameMoment:true});
  if(r.status!==200)return;
  readAt=Date.now();
  const next=parseHomeRules(r.body);
  if((Object.keys(next) as (keyof HomeRules)[]).some(k=>next[k]!==current[k])){current=next;listeners.forEach(f=>f());}
 }catch{/* not read: the values in use stay, and the next page asks again */}
 finally{reading=false;}
}
/** The values in use, for what is not a component. A page that needs them calls useHomeRules once. */
export const homeRules=():HomeRules=>current;
export function useHomeRules():HomeRules{
 const rules=useSyncExternalStore(subscribe,homeRules,()=>HOME_RULES);
 useEffect(()=>{void load();},[]);
 return rules;
}
