"use client";
import {useCallback,useEffect,useMemo,useState} from "react";
import {READS_BACK} from "../../../lib/steady-reads.mjs";
import {call,readVia} from "../../../lib/programmes/client";
import {connectorOf,type Item,type Read as ReadDef} from "../../../lib/programmes/drawn/connectors.ts";
import {reasonOf,rightFor} from "../../../lib/programmes/drawn/rights.ts";
import {mayRead} from "../../../lib/app-shell/viewer-access";

export type Phase="loading"|"ready"|"login"|"denied"|"off"|"offline"|"unavailable"|"none";
export type Read={phase:Phase;items:Item[]};
const GATE=/not_authorized|not_enabled|gate|programmes_not_configured|real_data_not_authorized|module_not_authorized|billing_not_configured/;

/** Reads one drawn register through the programmes BFF. A read that failed is never shown as an empty list. "none" means no service gives the list yet. */
async function readOne(read:ReadDef):Promise<Read>{
 // A list this job is known to have no right to is not asked for: the answer is the one a refusal gives.
 const right=rightFor(read);if(right&&!mayRead(right))return {phase:"denied",items:[]};
 const r=read.via?await readVia<unknown>(read.via,read.path):await call<unknown>("GET",read.path);
 if(r.ok){const rows=read.list(r.data);return rows?{phase:"ready",items:rows.map(read.row)}:{phase:"unavailable",items:[]};}
 const phase:Phase=r.code==="offline"?"offline":r.status===401?"login":r.status===403||r.status===404?"denied":GATE.test(r.code)?"off":"unavailable";
 return {phase,items:[]};
}
/** A merged page (connector "also") lists the rows of every source that answered; it fails only when none did (a failure is told before a refusal). */
export async function readRegister(id:string):Promise<Read>{
 const conn=connectorOf(id);
 if(!conn)return {phase:"none",items:[]};
 const all=await Promise.all([conn.read,...(conn.also??[]).map(a=>a.read)].map(readOne));
 const ok=all.filter(x=>x.phase==="ready");
 return ok.length?{phase:"ready",items:ok.flatMap(x=>x.items)}:reasonOf(all);
}

/** Reads again when the services answer again after a failure. */
function useReadsBack(again:()=>void){
 useEffect(()=>{window.addEventListener(READS_BACK,again);return()=>window.removeEventListener(READS_BACK,again);},[again]);
}

/** Reads the register behind a drawn page. A page without a service answers "none", never an empty list. */
export function useRegisterRead(id:string|null){
 const [state,setState]=useState<Read>({phase:id&&connectorOf(id)?"loading":"none",items:[]});
 const [turn,setTurn]=useState(0);
 useEffect(()=>{
  if(!id||!connectorOf(id)){setState({phase:"none",items:[]});return;}
  let live=true;setState({phase:"loading",items:[]});
  void readRegister(id).then(r=>{if(live)setState(r);});
  return()=>{live=false;};
 },[id,turn]);
 const reload=useCallback(()=>setTurn(n=>n+1),[]);useReadsBack(reload);
 return {...state,reload};
}

/** Several registers at once (the home and the reports). */
export function useMultiRead(ids:string[]){
 const key=ids.join(",");
 const list=useMemo(()=>key?key.split(","):[],[key]);
 const [all,setAll]=useState<Record<string,Read>>({});
 const [turn,setTurn]=useState(0);
 useEffect(()=>{
  let live=true;setAll({});
  list.forEach(id=>void readRegister(id).then(r=>{if(live)setAll(p=>({...p,[id]:r}));}));
  return()=>{live=false;};
 },[list,turn]);
 const reload=useCallback(()=>setTurn(n=>n+1),[]);useReadsBack(reload);
 return {all,reload};
}
