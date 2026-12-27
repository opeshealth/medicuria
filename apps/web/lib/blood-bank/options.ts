"use client";
import {useEffect,useSyncExternalStore} from "react";
import {api} from "./client";

/**
 * What this hospital's blood bank offers on its forms (M15 settings, V1690): the products a doctor may ask for, the largest number of units of one
 * request, and how many days a blood sample may be used. The service refuses anything else, so the forms only have to show the same list.
 */
export type BloodProduct={code:string;en:string;fr:string};
export type BloodOptions={products:readonly BloodProduct[];maxUnits:number;sampleValidityDays:number;
 /** After those days: warn and go on with a reason, or refuse. */
 sampleAfterValidity:"WARN"|"REFUSE";
 /** Left out until the service has answered: the pages then speak of the rule in neutral words (byRule) and of no test they do not know. */
 screeningTests?:readonly BloodProduct[];bedsideNeedsSecondPerson?:boolean;reviewNeedsSecondPerson?:boolean};
/** The sentence that fits the hospital's rule: two people, one person, or the neutral words while the rule is not known. */
export const byRule=(second:boolean|undefined,two:string,one:string,neutral:string)=>second===undefined?neutral:second?two:one;
/** The registered starting values: used until the answer comes, and with an earlier service that has no such answer. */
export const DEFAULT_OPTIONS:BloodOptions={products:[{code:"PACKED_RED_CELLS",en:"Packed red cells",fr:"Culot globulaire"},{code:"WHOLE_BLOOD",en:"Whole blood",fr:"Sang total"},
 {code:"PLATELETS",en:"Platelets",fr:"Plaquettes"},{code:"PLASMA",en:"Plasma",fr:"Plasma"}],maxUnits:20,sampleValidityDays:3,sampleAfterValidity:"WARN"};
const whole=(v:unknown,fallback:number)=>typeof v==="number"&&Number.isInteger(v)&&v>=1?v:fallback;
/** Reads the service's answer; a part that is missing or cannot be read keeps its starting value. */
export function optionsOf(answer:unknown):BloodOptions{
 const a=(answer??{}) as {products?:unknown;maxUnits?:unknown;sampleValidityDays?:unknown;sampleAfterValidity?:unknown;screeningTests?:unknown;bedsideNeedsSecondPerson?:unknown;reviewNeedsSecondPerson?:unknown};
 const named=(v:unknown)=>(Array.isArray(v)?v:[]).filter((x):x is BloodProduct=>!!x&&typeof x.code==="string"&&typeof x.en==="string"&&typeof x.fr==="string").map(x=>({code:x.code,en:x.en,fr:x.fr}));
 const products=named(a.products);
 return {products:products.length?products:DEFAULT_OPTIONS.products,maxUnits:whole(a.maxUnits,DEFAULT_OPTIONS.maxUnits),sampleValidityDays:whole(a.sampleValidityDays,DEFAULT_OPTIONS.sampleValidityDays),sampleAfterValidity:a.sampleAfterValidity==="REFUSE"?"REFUSE":"WARN",
  ...(Array.isArray(a.screeningTests)?{screeningTests:named(a.screeningTests)}:{}),...(typeof a.bedsideNeedsSecondPerson==="boolean"?{bedsideNeedsSecondPerson:a.bedsideNeedsSecondPerson}:{}),
  ...(typeof a.reviewNeedsSecondPerson==="boolean"?{reviewNeedsSecondPerson:a.reviewNeedsSecondPerson}:{})};
}
/** Is this end later than the hospital's days for a sample? The last day counts to its end, as in the service. */
export const pastValidity=(until:string,days:number,now=Date.now())=>Date.parse(until)>now+(days+1)*86_400_000;
/** What the laboratory reads when the chosen end is later than those days. */
export const validityWarning=(o:BloodOptions):{en:string;fr:string}=>o.sampleAfterValidity==="REFUSE"
 ?{en:`This hospital uses a sample for ${o.sampleValidityDays} days: a later end is refused, except for an emergency request.`,fr:`Cet hôpital utilise un échantillon pendant ${o.sampleValidityDays} jours : une fin plus tardive est refusée, sauf pour une demande en urgence vitale.`}
 :{en:`This is longer than the ${o.sampleValidityDays} days this hospital uses a sample. You may go on: say why.`,fr:`Cela dépasse les ${o.sampleValidityDays} jours pendant lesquels cet hôpital utilise un échantillon. Vous pouvez continuer : dites pourquoi.`};
/** A changed setting reaches an open browser within a minute. */
const FRESH_MS=60_000;
let current=DEFAULT_OPTIONS,readAt=0,reading:Promise<BloodOptions>|null=null;
const listeners=new Set<()=>void>();
/** One read at a time, at most one a minute; a failed one keeps the last known values. */
export function readBloodOptions():Promise<BloodOptions>{
 if(reading)return reading;
 if(readAt&&Date.now()-readAt<FRESH_MS)return Promise.resolve(current);
 reading=api<unknown>("GET","request-options").then(r=>{
  if(r.ok){
   const next=optionsOf(r.data);readAt=Date.now();
   if(JSON.stringify(next)!==JSON.stringify(current)){current=next;listeners.forEach(f=>f());}
  }
  return current;
 }).catch(()=>current).finally(()=>{reading=null;});
 return reading;
}
/**
 * Must the laboratory still say why the sample is used longer? Only where the hospital warns, and never for a patient whose emergency request is open
 * (nor when that cannot be read): emergency blood is not held for a reason.
 */
export async function reasonMissing(patientRef:string,until:string,reason:string,o:BloodOptions):Promise<boolean>{
 if(o.sampleAfterValidity!=="WARN"||reason.trim().length>=3||!pastValidity(until,o.sampleValidityDays))return false;
 const r=await api<{urgency?:string;status?:string}[]>("GET","requests",{query:{patientRef:patientRef.toLowerCase(),limit:200}});
 return r.ok&&Array.isArray(r.data)&&!r.data.some(x=>x.urgency==="EMERGENCY"&&!["CLOSED","CANCELLED","REFUSED"].includes(String(x.status)));
}
export const bloodOptionsNow=():BloodOptions=>current;
const subscribe=(f:()=>void)=>{listeners.add(f);return ()=>{listeners.delete(f);};};
export function useBloodOptions():BloodOptions{
 useEffect(()=>{const read=()=>{void readBloodOptions();};read();const again=setInterval(read,FRESH_MS);return()=>clearInterval(again);},[]);
 return useSyncExternalStore(subscribe,bloodOptionsNow,()=>DEFAULT_OPTIONS);
}
