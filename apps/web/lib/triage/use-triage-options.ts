"use client";
import {useEffect,useState} from "react";
import type {GlucoseUnit} from "./vital-range.mjs";
/** The hospital's triage settings the reading cards need. Until they are read, or when they cannot be, the installation defaults apply. */
export type TriageOptions={vitalRanges:readonly string[];glucoseUnit:GlucoseUnit;/** Minutes after which a waiting time asks for attention, and after which it is late. */waitAttention:number;waitLate:number};
const DEFAULTS:TriageOptions={vitalRanges:[],glucoseUnit:"MMOL_L",waitAttention:30,waitLate:60};
const minutes=(v:unknown,fallback:number)=>typeof v==="number"&&Number.isInteger(v)&&v>0?v:fallback;
/** Reads the hospital's triage options. When they cannot be read, the defaults stay. */
export function useTriageOptions():TriageOptions{
 const [options,setOptions]=useState<TriageOptions>(DEFAULTS);
 useEffect(()=>{
  const c=new AbortController();
  void (async()=>{
   try{
    const r=await fetch("/api/clinical/triage/arrivals/settings",{credentials:"same-origin",cache:"no-store",redirect:"error",signal:c.signal,headers:{Accept:"application/json"}});
    if(r.status!==200)return;
    const v=await r.json() as {vitalRanges?:unknown;glucoseUnit?:unknown;triageWaitAttentionMinutes?:unknown;triageWaitLateMinutes?:unknown};
    setOptions({vitalRanges:Array.isArray(v.vitalRanges)?v.vitalRanges.filter((x):x is string=>typeof x==="string"):[],
     glucoseUnit:v.glucoseUnit==="G_L"||v.glucoseUnit==="MG_DL"?v.glucoseUnit:"MMOL_L",
     waitAttention:minutes(v.triageWaitAttentionMinutes,DEFAULTS.waitAttention),waitLate:minutes(v.triageWaitLateMinutes,DEFAULTS.waitLate)});
   }catch{/* the defaults stay */}
  })();
  return()=>c.abort();
 },[]);
 return options;
}
