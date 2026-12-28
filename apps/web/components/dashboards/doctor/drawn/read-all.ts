"use client";
/**
 * One list read page after page, so a count on a doctor's page is never the first page passed off as the whole (D290).
 * `rows` is the field that holds the rows, `next` the field of the answer that holds the next cursor, `param` the query name it is sent back
 * with. At most 20 pages are read; when the list is longer `complete` is false and the page says so.
 */
import {useEffect,useState} from "react";
import {readTwice} from "../../../../lib/read-again.mjs";
import type {ReadPhase} from "../DrawnMore";

export type Row=Record<string,unknown>;
export type AllRows={phase:ReadPhase;rows:Row[];complete:boolean};
const PAGES=20;

export function useAllPages(url:string|null,rows:string,next:string,param:string,again=0):AllRows{
 const [state,setState]=useState<AllRows>({phase:url?"reading":"off",rows:[],complete:false});
 useEffect(()=>{
  if(!url){setState({phase:"off",rows:[],complete:false});return;}
  const c=new AbortController();
  setState(p=>({...p,phase:"reading"}));
  void (async()=>{
   const all:Row[]=[];let cursor:string|null=null;
   try{
    for(let page=0;page<PAGES;page++){
     const address:string=cursor?url+(url.includes("?")?"&":"?")+param+"="+encodeURIComponent(cursor):url;
     // A page without an answer is asked once more; the time limit starts again with it.
     const r=await readTwice(()=>fetch(address,{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error",signal:AbortSignal.any([c.signal,AbortSignal.timeout(10000)])}).catch(()=>new Response(null,{status:504})),{stopped:()=>c.signal.aborted});
     if(c.signal.aborted)return;
     // The same words as useJsonRead: a refusal or a failure is said as such, never as an empty list.
     if(!r.ok){setState({phase:r.status===401?"login":r.status===403||r.status===404?"denied":r.status===503?"off":"failed",rows:[],complete:false});return;}
     const body=await r.json() as Row|null,part=body?.[rows];
     if(!Array.isArray(part)){setState({phase:"failed",rows:[],complete:false});return;}
     all.push(...part.filter((x):x is Row=>!!x&&typeof x==="object"));
     const more=body?.[next];cursor=typeof more==="string"&&more?more:null;
     if(!cursor)break;
    }
    if(!c.signal.aborted)setState({phase:"ready",rows:all,complete:!cursor});
   }catch{if(!c.signal.aborted)setState({phase:"failed",rows:[],complete:false});}
  })();
  return()=>c.abort();
 },[url,rows,next,param,again]);
 return state;
}
