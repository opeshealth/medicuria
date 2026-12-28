"use client";
/** Reads the lists of the drawn administration registers from the services named in bindings.ts. A failed read stays a failure and is never shown as an
 * empty register. */
import {useCallback,useEffect,useMemo,useState} from "react";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {BINDINGS,type Ctx} from "../../../lib/identity-and-access/admin-it/bindings";
import type {Bi} from "../../../lib/identity-and-access/admin-it/spec-types";
import type {Lang,Row} from "../../../lib/identity-and-access/admin-it/model";
import {useWho} from "../AccessFrame";
import {useActorNames} from "../../audit/use-actor-names";
import {actorLine} from "../../../lib/audit/actor-line";

export type Phase="loading"|"ready"|"signin"|"forbidden"|"error"|"offline"|"off"|"none";
export type Read={phase:Phase;raws:Record<string,unknown>[];stepsUnread?:"forbidden"|"error";cut?:boolean;/** What the page could not read beside its list. */missing?:Bi};
type Raws=Record<string,unknown>;

/**
 * Reads the lists of the given registers once, then every 30 seconds while the page is visible, and gives each as ready-made rows.
 * A register with nothing to read is "none"; a read that fails keeps its failure (never an empty list). Names come from the staff
 * and patient registers; while a name is unknown the short reference is shown.
 */
export function useAdminData(pages:string[]){
 const [shell,setLang]=useShellLanguage();
 const lang:Lang=shell==="fr"?"fr":"en";
 const who=useWho(lang);
 const key=pages.join(",");
 const [reads,setReads]=useState<Record<string,Read>>({});
 const load=useCallback(async(quiet:boolean)=>{
  const list=key?key.split(","):[];
  if(!quiet)setReads(Object.fromEntries(list.map(p=>[p,{phase:BINDINGS[p]?"loading":"none",raws:[]} as Read])));
  await Promise.all(list.map(async p=>{
   const b=BINDINGS[p];
   if(!b){setReads(prev=>({...prev,[p]:{phase:"none",raws:[]}}));return;}
   let r;
   try{r=await b.read();}catch{r={ok:false as const,kind:"error" as const,code:"unavailable"};}
   if(r.ok)setReads(prev=>({...prev,[p]:{phase:"ready",raws:r.items as Raws[],stepsUnread:r.stepsUnread,cut:r.cut,missing:r.missing}}));
   else if(!quiet)setReads(prev=>({...prev,[p]:{phase:r.kind,raws:[]}}));
  }));
 },[key]);
 useEffect(()=>{void load(false);},[load]);
 useAutoRefresh(()=>load(true),true);
 const refs=useMemo(()=>Object.entries(reads).flatMap(([p,r])=>r.raws.flatMap(raw=>BINDINGS[p]?.patientRefs?.(raw)??[])),[reads]);
 const patient=usePatientNames(refs as (string|null|undefined)[]);
 // The people on audit lines, with staff ID and job. Nothing is read for a page without such lines.
 const actorRefs=useMemo(()=>Object.entries(reads).flatMap(([p,r])=>r.raws.flatMap(raw=>BINDINGS[p]?.actorRefs?.(raw)??[])),[reads]);
 const actors=useActorNames(actorRefs);
 const ctx:Ctx=useMemo(()=>{
  const actor=(id:unknown,action?:unknown)=>{const line=actorLine(id,action,actors,lang);return line.known||!actors?line.text:who(id);};
  // A line about a member of staff (an account, a sign-in) names that person; any other line names the patient and the record number.
  const record=(id:unknown)=>{const about=patient(id);if(about!=="\u2014")return about;const staff=actorLine(id,null,actors,lang);return staff.known?staff.text:about;};
  return {lang,who,patient,actor,record};
 },[lang,who,patient,actors]);
 const rows=useMemo(()=>{
  const out:Record<string,Row[]>={};
  for(const [p,r] of Object.entries(reads))out[p]=BINDINGS[p]&&r.phase==="ready"?r.raws.map(raw=>BINDINGS[p].map(raw,ctx)):[];
  return out;
 },[reads,ctx]);
 return {lang,setLang,ctx,reads,rows,reload:()=>load(true),reloadAll:()=>load(false)};
}
export type AdminData=ReturnType<typeof useAdminData>;
