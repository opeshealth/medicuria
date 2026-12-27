"use client";
/** Reads a long list page by page: the first page again on every new search, the next one when it is asked for. */
import {useCallback,useEffect,useRef,useState} from "react";
import type {Row} from "../../../../lib/facility-configuration/money-lists";
import type {Answer} from "./governed";

export async function get<T>(path:string):Promise<Answer<T>>{
 try{
  const r=await fetch(path,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}),d=await r.json().catch(()=>null) as (T&{code?:unknown;error?:unknown})|null;
  return r.ok&&d!==null?{ok:true,data:d}:{ok:false,status:r.ok?503:r.status,code:String(d?.code??d?.error??"request_failed")};
 }catch{return {ok:false,status:0,code:typeof navigator!=="undefined"&&navigator.onLine===false?"offline":"request_failed"};}
}
/** One page: its rows, where the next one starts (empty: there is none), and how many lines are in each state when the service says it. */
export type Page={rows:Row[];next:string;byState?:Record<string,number>};
/** first: the address of the first page, with its search. next: the address of the page after it, from the mark of the last page or the number of rows read. */
export function usePages(first:string,next:(from:string,mark:string,read:number)=>string,open:(answer:unknown)=>Page){
 const [state,setState]=useState<{answer:Answer<unknown>|undefined;page:Page}>({answer:undefined,page:{rows:[],next:""}});
 const turn=useRef(0),how=useRef({open,next});how.current={open,next};
 const load=useCallback(async()=>{
  const mine=++turn.current,answer=await get<unknown>(first);
  // A slower answer to an older search never replaces the newer one.
  if(mine===turn.current)setState({answer,page:answer.ok?how.current.open(answer.data):{rows:[],next:""}});
 },[first]);
 useEffect(()=>{setState(s=>({...s,answer:undefined}));void load();},[load]);
 const more=async()=>{
  const mine=++turn.current,answer=await get<unknown>(how.current.next(first,state.page.next,state.page.rows.length));
  if(mine!==turn.current)return;
  if(!answer.ok){setState(s=>({...s,answer}));return;}
  const page=how.current.open(answer.data);setState(s=>({answer,page:{...page,rows:[...s.page.rows,...page.rows]}}));
 };
 return {answer:state.answer,page:state.page,load,more:state.page.next?()=>void more():undefined};
}
