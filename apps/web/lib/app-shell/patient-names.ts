/**
 * Patient names for lists whose service returns only patient numbers. Names are read together from the patient register.
 * The register decides who may see a name: a refused read leaves a dash and the list keeps working.
 */
"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {uuid} from "../clinical-bff";
import {patientNumber} from "../registry/patient-number.mjs";
import {readNamesTogether,rememberedName} from "../registry/names-together";

const MAX_NAMES=100,GATHER_MS=30,ASK_AGAIN_MS=30_000;
const nameOf=(v:unknown)=>typeof v==="string"?v.trim().slice(0,120):"";
/** Names for the patients on a worklist, from the M01 registry read. The server decides per session and patient: a refused read
 * leaves a dash in place and is not asked again. A name read a few minutes ago is drawn at once while it is read again.
 * unnamed: words for a patient whose name was asked for and not given, so staff can tell it from a name still on its way (a dash). Names that could
 * not be read are then asked again by themselves after half a minute, and more slowly (up to four minutes) while the register stays away. */
export function usePatientNames(ids:readonly (string|null|undefined)[],most=MAX_NAMES,unnamed=""){
 const [names,setNames]=useState<Record<string,string>>({});
 const [without,setWithout]=useState<Record<string,true>>({});
 const settled=useRef(new Set<string>()),tries=useRef(0);
 const [again,setAgain]=useState(0);
 const key=[...new Set(ids.filter((id):id is string=>typeof id==="string"&&uuid.test(id)).map(id=>id.toLowerCase()))].slice(0,most).join(",");
 useEffect(()=>{
  const queue=key?key.split(",").filter(id=>!settled.current.has(id)):[];
  if(!queue.length)return;
  const controller=new AbortController();
  let later:ReturnType<typeof setTimeout>|undefined;
  // The whole list in one read. A refused or unknown patient is settled without a name; a failed read is asked again at the next refresh.
  // The lists of a page arrive within moments of each other: their patients are asked for together, not list by list.
  const timer=setTimeout(()=>void readNamesTogether(queue,answers=>{
   const read:Record<string,string>={},none:Record<string,true>={};
   for(const [id,v] of Object.entries(answers)){
    if(v!==undefined)settled.current.add(id);
    const name=nameOf(v?.legalName);
    if(name)read[id]=name;else none[id]=true;
   }
   if(Object.keys(read).length)setNames(previous=>({...previous,...read}));
   if(Object.keys(none).length)setWithout(previous=>({...previous,...none}));
  },{signal:controller.signal,ttlMs:30_000}).then(()=>{
   if(!unnamed||controller.signal.aborted)return;
   if(queue.every(id=>settled.current.has(id))){tries.current=0;return;}
   later=setTimeout(()=>setAgain(n=>n+1),ASK_AGAIN_MS*2**Math.min(tries.current++,3));
  }),GATHER_MS); // shared with the other panels asking for the same list; refusals and errors are never kept
  return()=>{clearTimeout(timer);clearTimeout(later);controller.abort();};
 },[key,again,unnamed]);
 /** "Name · SPH-0000123", or what is known of the two; a dash when neither is known or permitted. */
 return useCallback((id:unknown)=>{
  const value=typeof id==="string"?id:"";
  if(!value)return "—";
  const key=value.toLowerCase(),name=names[key]??(settled.current.has(key)?"":nameOf(rememberedName(key)?.legalName)),number=patientNumber(value);
  return [name||(without[key]?unnamed:""),number].filter(Boolean).join(" · ")||"—";
 },[names,without,unnamed]);
}
