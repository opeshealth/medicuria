"use client";
import {useCallback,useEffect,useMemo,useState} from "react";
import {call,readVia} from "../../../lib/programmes/client";
import {connectorOf,type Item,type Read as ReadDef} from "../../../lib/programmes/drawn/connectors.ts";

export type Phase="loading"|"ready"|"login"|"denied"|"off"|"offline"|"unavailable"|"none";
export type Read={phase:Phase;items:Item[]};
const GATE=/not_authorized|not_enabled|gate|programmes_not_configured|real_data_not_authorized|module_not_authorized|billing_not_configured/;

/** Reads one drawn register through the programmes BFF. A read that failed is never shown as an empty list. "none" means no service gives the list yet. */
async function readOne(read:ReadDef):Promise<Read>{
 const r=read.via?await readVia<unknown>(read.via,read.path):await call<unknown>("GET",read.path);
 if(r.ok){const rows=read.list(r.data);return rows?{phase:"ready",items:rows.map(read.row)}:{phase:"unavailable",items:[]};}
 const phase:Phase=r.code==="offline"?"offline":r.status===401?"login":r.status===403||r.status===404?"denied":GATE.test(r.code)?"off":"unavailable";
 return {phase,items:[]};
}
/** A merged page (connector "also") lists the rows of every source that answered; it fails only when none did (the first source's reason). */
export async function readRegister(id:string):Promise<Read>{
 const conn=connectorOf(id);
 if(!conn)return {phase:"none",items:[]};
 const all=await Promise.all([conn.read,...(conn.also??[]).map(a=>a.read)].map(readOne));
 const ok=all.filter(x=>x.phase==="ready");
 return ok.length?{phase:"ready",items:ok.flatMap(x=>x.items)}:all[0];
}

export function useRegisterRead(id:string|null){
 const [state,setState]=useState<Read>({phase:id&&connectorOf(id)?"loading":"none",items:[]});
 const [turn,setTurn]=useState(0);
 useEffect(()=>{
  if(!id||!connectorOf(id)){setState({phase:"none",items:[]});return;}
  let live=true;setState({phase:"loading",items:[]});
  void readRegister(id).then(r=>{if(live)setState(r);});
  return()=>{live=false;};
 },[id,turn]);
 return {...state,reload:useCallback(()=>setTurn(n=>n+1),[])};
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
 return {all,reload:useCallback(()=>setTurn(n=>n+1),[])};
}
