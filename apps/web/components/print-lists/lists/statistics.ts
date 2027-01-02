/** Printable reports of the hospital statistics. The sheets are made in lib/print-lists/statistics.ts from figures the statistics service counted. */
import {ChartColumn,HeartPulse} from "lucide-react";
import {icd10Of,type CodeSystem,type Concept} from "../../../lib/print-lists/administration";
import {ALL,CAUSES,OUTSIDE,SPANS,causesOf,mortalitySheet,periodOf} from "../../../lib/print-lists/statistics";
import {byWords,say,wardName,type Ward} from "../../../lib/print-lists/wards";
import {loadPaperWards} from "../../../lib/statistics/reports";
import type {StatResponse} from "../../../lib/statistics/types";
import {ListReadError,readExtra,readJson} from "../read";
import type {Lang,PrintGroup} from "../types";
import {hospitalClock} from "./wards";

const area=(name:string,p:{from:string;to:string},zone:string)=>"/api/statistics/"+name+"?"+new URLSearchParams({...p,zone});
const readWardNames=async(signal?:AbortSignal)=>new Map(((await readExtra<{wards:Ward[]}>("/api/beds/proxy/occupancy",signal))?.wards??[]).map(w=>[w.ward,wardName(w)] as const));
/** The names of these codes in the hospital's ICD-10 list, six at a time. Without the list, or for a code it does not hold, the code stands alone. */
async function readCauses(codes:readonly string[],lang:Lang,signal?:AbortSignal):Promise<Map<string,string>>{
 const out=new Map<string,string>();if(!codes.length)return out;
 const system=icd10Of((await readExtra<{items:CodeSystem[]}>("/api/content/proxy/code-systems?size=100",signal))?.items??[]);if(!system)return out;
 let next=0;
 await Promise.all(Array.from({length:Math.min(6,codes.length)},async()=>{while(next<codes.length){const code=codes[next++];
  const hit=(await readExtra<{items:Concept[]}>("/api/content/proxy/concepts?"+new URLSearchParams({systemId:system.id,q:code,size:"50"}),signal))?.items?.find(x=>x.code.toUpperCase()===code.toUpperCase());
  if(hit)out.set(code,(lang==="fr"&&hit.displayFr?.trim())||hit.displayEn);}}));
 return out;
}

export const STATISTICS:PrintGroup={id:"statistics",title:["Hospital statistics","Statistiques de l’hôpital"],icon:ChartColumn,lists:[
 {id:"hospital-mortality",read:"statistics",title:["Hospital mortality report","Rapport de mortalité hospitalière"],say:["Deaths by age, sex, department, time since admission and cause","Décès par âge, sexe, service, délai depuis l’admission et cause"],icon:HeartPulse,ref:"MORT",landscape:true,signs:true,
  params:[{key:"month",label:["Month","Mois"],kind:"month"},{key:"span",label:["Period","Période"],kind:"choice",options:({lang})=>SPANS.map(s=>({value:s.value,label:say(lang,s.label)}))},
   {key:"department",label:["Department","Service"],kind:"choice",options:async({lang,signal})=>{
    // The wards come with the statistics; their names only where this job may read the beds.
    const c=await hospitalClock();if(!c.zone)throw new ListReadError("unavailable");
    const today=new Intl.DateTimeFormat("en-CA",{timeZone:c.zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(c.now));
    const [stays,names]=await Promise.all([readJson<StatResponse>(area("inpatient",{from:today,to:today},c.zone),signal),readWardNames(signal)]);
    const codes=[...new Set(stays.rows.flatMap(r=>r.breakdown.ward?[r.breakdown.ward]:[]))];
    return [{value:ALL,label:lang==="fr"?"Tout l’hôpital":"Whole hospital"},...codes.map(k=>({value:k,label:names.get(k)??k})).sort((a,b)=>byWords(lang)(a.label,b.label)),
     {value:OUTSIDE,label:lang==="fr"?"Hors des services (urgences et autres)":"Outside the wards (emergency and other)"}];}}],
  load:async({lang,param,signal})=>{
   const c=await hospitalClock(),p=periodOf(param.month,param.span);if(!c.zone||!p)throw new ListReadError("unavailable");
   const department=param.department||ALL;
   const [mortality,maternity,wards,paper]=await Promise.all([readJson<StatResponse>(area("mortality",p,c.zone),signal),department===ALL?readExtra<StatResponse>(area("maternity",p,c.zone),signal):null,readWardNames(signal),loadPaperWards({signal})]);
   const causes=await readCauses(causesOf(mortality,department).slice(0,CAUSES).map(x=>x.code),lang,signal);
   return mortalitySheet({department,mortality,maternity,wards,causes,paperWards:paper.ok?paper.data:null},lang,c);}},
]};
