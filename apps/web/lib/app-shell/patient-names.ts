"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {uuid} from "../clinical-bff";
import {cachedGetJson} from "../request-cache.mjs";

const MAX_NAMES=100,PARALLEL=4;
/** Names for the patients on a worklist, from the M01 registry read. The server decides per session and patient: a refused read
 * leaves the short reference in place and is not asked again. Nothing is stored outside this component. */
export function usePatientNames(ids:readonly (string|null|undefined)[]){
 const [names,setNames]=useState<Record<string,string>>({});
 const settled=useRef(new Set<string>());
 const key=[...new Set(ids.filter((id):id is string=>typeof id==="string"&&uuid.test(id)).map(id=>id.toLowerCase()))].slice(0,MAX_NAMES).join(",");
 useEffect(()=>{
  const queue=key?key.split(",").filter(id=>!settled.current.has(id)):[];
  if(!queue.length)return;
  const controller=new AbortController();
  // A job that may not read patient records is refused for everyone: after four refusals and no name, the rest are not asked.
  let refused=0,named=false;
  const worker=async()=>{
   for(let id=queue.shift();id&&!controller.signal.aborted;id=queue.shift()){
    try{
     // Shared with the other panels asking for the same patient; a 200 answer is reused for 30 s, refusals and errors never are.
     const r=await cachedGetJson("/api/registry/proxy/read/"+id,{signal:controller.signal,ttlMs:30_000});
     if(r.status===401||r.status===403||r.status===404){settled.current.add(id);if(r.status===403&&++refused>=PARALLEL&&!named)queue.length=0;continue;}
     named=named||r.status===200;
     if(r.status!==200||!r.body)continue;
     const body=r.body as {patientId?:unknown;legalName?:unknown};
     if(controller.signal.aborted||String(body.patientId).toLowerCase()!==id)continue;
     settled.current.add(id);
     const name=typeof body.legalName==="string"?body.legalName.trim().slice(0,120):"",found=id;
     if(name)setNames(previous=>({...previous,[found]:name}));
    }catch{/* asked again at the next refresh */}
   }
  };
  for(let i=0;i<PARALLEL;i++)void worker();
  return()=>controller.abort();
 },[key]);
 /** "Name · 1a2b3c4d", or the short reference alone while the name is unknown or not permitted. */
 return useCallback((id:unknown)=>{
  const value=typeof id==="string"?id:"";
  if(!value)return "—";
  const name=names[value.toLowerCase()],short=value.slice(0,8);
  return name?name+" · "+short:short;
 },[names]);
}
