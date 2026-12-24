/**
 * Patient names for lists whose service returns only patient numbers. Names are read together from the patient register.
 * The register decides who may see a name: a refused read leaves a dash and the list keeps working.
 */
"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {uuid} from "../clinical-bff";
import {patientNumber} from "../registry/patient-number.mjs";
import {readNamesTogether,rememberedName} from "../registry/names-together";

const MAX_NAMES=100,GATHER_MS=30;
const nameOf=(v:unknown)=>typeof v==="string"?v.trim().slice(0,120):"";
/** Names for the patients on a worklist, from the M01 registry read. The server decides per session and patient: a refused read
 * leaves a dash in place and is not asked again. A name read a few minutes ago is drawn at once while it is read again. */
export function usePatientNames(ids:readonly (string|null|undefined)[],most=MAX_NAMES){
 const [names,setNames]=useState<Record<string,string>>({});
 const settled=useRef(new Set<string>());
 const key=[...new Set(ids.filter((id):id is string=>typeof id==="string"&&uuid.test(id)).map(id=>id.toLowerCase()))].slice(0,most).join(",");
 useEffect(()=>{
  const queue=key?key.split(",").filter(id=>!settled.current.has(id)):[];
  if(!queue.length)return;
  const controller=new AbortController();
  // The whole list in one read. A refused or unknown patient is settled without a name; a failed read is asked again at the next refresh.
  // The lists of a page arrive within moments of each other: their patients are asked for together, not list by list.
  const timer=setTimeout(()=>void readNamesTogether(queue,answers=>{
   const read:Record<string,string>={};
   for(const [id,v] of Object.entries(answers)){
    if(v!==undefined)settled.current.add(id);
    const name=nameOf(v?.legalName);
    if(name)read[id]=name;
   }
   if(Object.keys(read).length)setNames(previous=>({...previous,...read}));
  },{signal:controller.signal,ttlMs:30_000}),GATHER_MS); // shared with the other panels asking for the same list; refusals and errors are never kept
  return()=>{clearTimeout(timer);controller.abort();};
 },[key]);
 /** "Name · SPH-0000123", or what is known of the two; a dash when neither is known or permitted. */
 return useCallback((id:unknown)=>{
  const value=typeof id==="string"?id:"";
  if(!value)return "—";
  const key=value.toLowerCase(),name=names[key]??(settled.current.has(key)?"":nameOf(rememberedName(key)?.legalName)),number=patientNumber(value);
  return [name,number].filter(Boolean).join(" · ")||"—";
 },[names]);
}
