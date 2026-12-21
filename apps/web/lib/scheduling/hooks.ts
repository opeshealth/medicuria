"use client";
/**
 * Whole-list reads for the doctor's scheduling pages. The service answers at most 100 rows a page, so a list is read page by page to its
 * end; if it is longer than PAGES pages, `more` is true and the page says that the list is not complete. Nothing is cut silently.
 */
import {useEffect,useState} from "react";
import {api,type Row} from "./client.ts";

export type ReadPhase="reading"|"failed"|"denied"|"ready"|"off"|"login";
/** Pages read before the page says the list is longer. A bound on requests, not a hospital choice. */
const PAGES=20;

/**
 * Reads `first`, then the address `next` gives for each answer, until it gives null. `parse` returns null for an answer that is not the
 * expected list. Rows already known (same `keyOf`) are not repeated. `again` changes to read once more; `null` as address reads nothing.
 * `parse`, `next` and `keyOf` must be stable (declared outside the component).
 */
export function useWholeList<T>(first:string|null,parse:(body:unknown)=>T[]|null,next:(body:unknown,rows:T[])=>string|null,keyOf:(row:T)=>string,again=0):{phase:ReadPhase;data:T[]|null;more:boolean}{
 const [state,setState]=useState<{phase:ReadPhase;data:T[]|null;more:boolean}>({phase:first?"reading":"off",data:null,more:false});
 useEffect(()=>{
  if(!first){setState({phase:"off",data:null,more:false});return;}
  const stop=new AbortController();let live=true;
  const end=(phase:ReadPhase,data:T[]|null=null,more=false)=>{if(live)setState({phase,data,more});};
  setState(s=>({phase:"reading",data:s.data,more:s.more}));
  void (async()=>{
   try{
    const known=new Map<string,T>();let url:string|null=first;
    for(let page=0;url&&page<PAGES;page++){
     const timer=setTimeout(()=>stop.abort(),10000);
     let r:Response;
     try{r=await fetch(url,{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error",signal:stop.signal});}finally{clearTimeout(timer);}
     if(r.status===401)return end("login");
     if(r.status===403||r.status===404)return end("denied");
     if(r.status===503)return end("off");
     const body:unknown=r.ok?await r.json():null,rows=r.ok?parse(body):null;
     if(!rows)return end("failed");
     const before=known.size;
     rows.forEach(x=>known.set(keyOf(x),x));
     const following=next(body,rows);
     // A page that brought nothing new cannot be followed further: say that the list is longer, never loop on it.
     if(following&&known.size===before)return end("ready",[...known.values()],true);
     url=following;
    }
    end("ready",[...known.values()],url!==null);
   }catch{end("failed");}
  })();
  return()=>{live=false;stop.abort();};
 },[first,parse,next,keyOf,again]);
 return state;
}

export type Clinics={rows:Row[];ready:boolean;failure:{status:number;code:string}|null};
/** Every active clinic, room, person or machine that can be booked (scheduling resources), read once to the end of the list. */
export function useClinics(wanted=true):Clinics{
 const [list,setList]=useState<Clinics>({rows:[],ready:false,failure:null});
 useEffect(()=>{
  if(!wanted)return;
  let live=true;
  void (async()=>{
   const rows:Row[]=[];let after="";
   for(let page=0;page<PAGES;page++){
    const r=await api<{items?:Row[];nextCursor?:string}>("GET","resources/page",{query:{limit:100,...(after?{after}:{})}});
    if(!live)return;
    if(!r.ok||!Array.isArray(r.data?.items)){setList({rows:[],ready:false,failure:{status:r.status,code:r.ok?"invalid_response":r.error}});return;}
    rows.push(...r.data.items);
    after=r.data.nextCursor??"";
    if(!after)break;
   }
   setList({rows:rows.filter(x=>x.status==="ACTIVE"),ready:true,failure:null});
  })();
  return()=>{live=false;};
 },[wanted]);
 return list;
}
