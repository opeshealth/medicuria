"use client";
/** Reading the drawn lists: rows from the HR service where it serves them, and how a value is shown. */
import {useCallback,useEffect,useState} from "react";
import {COLLECTIONS,type Collection,type Field,type Role} from "../../../lib/hr/people/catalogue";
import {fieldOpt,isWaitingAction,listed,offersFor,statusOf,type Lang} from "../../../lib/hr/people/model";
import {isConnected,mayReadList,loadManyRows,loadOrg,loadRows,type Loaded,type Org,type Row} from "../../../lib/hr/people/source";
import type {Failure} from "../../../lib/hr/client";
import {localiseCurrency,useCurrencyCode} from "../../../lib/facility-currency";
import {facilityCurrencyCode} from "../../../lib/facility-profile";

export type Phase="loading"|"ready"|"none"|"failed";
export type RowsState={phase:Phase;rows:Row[];total:number;capped:boolean;failure:Failure|null;reload:()=>void};
export function useRows(key:string,opts?:{staffId?:string}):RowsState{
 const [st,setSt]=useState<{phase:Phase;data?:Loaded;failure:Failure|null}>({phase:isConnected(key)?"loading":"none",failure:null});
 const [tick,setTick]=useState(0);
 const reload=useCallback(()=>setTick(x=>x+1),[]);
 useEffect(()=>{
  if(!isConnected(key)){setSt({phase:"none",failure:null});return;}
  const c=new AbortController();
  setSt(s=>({...s,phase:"loading"}));
  void loadRows(key,c.signal,opts).then(r=>{if(c.signal.aborted)return;setSt(r.ok?{phase:"ready",data:r.data,failure:null}:r.code==="aborted"?{phase:"loading",failure:null}:{phase:"failed",failure:r});});
  return()=>c.abort();
 },[key,opts?.staffId,tick]);// eslint-disable-line react-hooks/exhaustive-deps
 return {phase:st.phase,rows:st.data?.rows??[],total:st.data?.total??0,capped:st.data?.capped??false,failure:st.failure,reload};
}

let orgCache:Promise<Org|null>|null=null;
/** The hospital's organisation. Every screen that shows cellValue calls it, so it also renders again when the hospital's currency arrives (a drawn option such as "Bonus ({currency})"). */
export function useOrg():Org|null{
 useCurrencyCode();
 const [org,setOrg]=useState<Org|null>(null);
 useEffect(()=>{
  let live=true;
  orgCache??=loadOrg().then(r=>r.ok?r.data:(orgCache=null));
  void orgCache.then(o=>{if(live)setOrg(o);});
  return()=>{live=false;};
 },[]);
 return org;
}

export type Waiting={c:Collection;r:Row};
/** Everything waiting for this role in the lists the HR service serves, oldest first. Lists it does not serve are counted, not guessed.
 * A list this job may not read is not asked, and one the service refuses is counted apart (notAllowed): neither is a list that did not answer. */
export function useWaiting(role:Role,ready=true){
 const [st,setSt]=useState<{phase:"loading"|"ready";items:Waiting[];failed:Collection[];notAllowed:number}>({phase:"loading",items:[],failed:[],notAllowed:0});
 const [tick,setTick]=useState(0);
 useEffect(()=>{
  // The role is only final once the person's rights are known: reading before that sent every list twice.
  if(!ready)return;
  const ctl=new AbortController();
  const connected=COLLECTIONS.filter(c=>isConnected(c.key)&&listed(c,role)),open=connected.filter(c=>mayReadList(c.key));
  // A list whose steps this role never takes cannot hold work for it, so it is not read here (it is read when it is opened).
  const lists=open.filter(c=>c.actions.some(a=>a.roles.includes(role)&&(!a.own||role==="self")&&isWaitingAction(a)));
  setSt(s=>({...s,phase:"loading"}));
  void loadManyRows(lists.map(c=>c.key),ctl.signal).then(answers=>{
   if(ctl.signal.aborted)return;
   const all=lists.map(c=>({c,res:answers.get(c.key)!}));
   const items=all.flatMap(({c,res})=>res.ok?res.data.rows.filter(r=>offersFor(c,r.status,role,role==="self").some(isWaitingAction)).map(r=>({c,r})):[]);
   items.sort((a,b)=>a.r.createdAt.localeCompare(b.r.createdAt));
   const refused=all.filter(x=>!x.res.ok&&x.res.kind==="forbidden").length;
   setSt({phase:"ready",items,failed:all.filter(x=>!x.res.ok&&x.res.kind!=="forbidden").map(x=>x.c),notAllowed:connected.length-open.length+refused});
  });
  return()=>ctl.abort();
 },[role,ready,tick]);
 const unconnected=COLLECTIONS.filter(c=>!isConnected(c.key)&&listed(c,role)).length;
 return {...st,unconnected,reload:()=>setTick(x=>x+1)};
}

export function fmtDate(v:string|undefined,lang:Lang){
 if(!v)return "—";
 const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(v);
 return m?`${m[3]}/${m[2]}/${m[1]}`:v;
}
export function cellValue(f:Field,v:string|undefined,lang:Lang,org:Org|null):string{
 if(v===undefined||v==="")return "—";
 if(f.type==="date")return fmtDate(v,lang);
 if(f.type==="dept")return org?.departments.find(d=>d.code===v||d.id===v)?.name??v;
 if(f.opts)return localiseCurrency(fieldOpt(f,v,lang),facilityCurrencyCode());
 return v;
}
export const statusLabel=(c:Collection,k:string,lang:Lang)=>statusOf(c,k).l[lang==="fr"?1:0];
export const rowTitle=(r:Row,fallback:string)=>r.staffName||fallback||r.ref;

export function exportCsv(name:string,rows:string[][]){
 const esc=(x:string)=>/[",\n;]/.test(x)?`"${x.replace(/"/g,'""')}"`:x;
 const blob=new Blob(["\uFEFF"+rows.map(r=>r.map(esc).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"});
 const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name+".csv";document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
