"use client";
import {useCallback,useEffect,useRef,useState} from "react";

const PREFIX="medicuria.draft.v1.";

function storageKey(scope:string){return PREFIX+scope;}

function readDraft(key:string):Record<string,string>|null{
 try{
  const raw=window.sessionStorage.getItem(key);
  if(!raw)return null;
  const parsed=JSON.parse(raw) as unknown;
  if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return null;
  const clean:Record<string,string>={};
  for(const [k,v] of Object.entries(parsed)){
   if(typeof v==="string"&&v.trim())clean[k]=v;
  }
  return Object.keys(clean).length?clean:null;
 }catch{return null;}
}

/**
 * Session-scoped form draft recovery.
 * Stores non-sensitive form inputs in sessionStorage (never localStorage) and
 * wipes automatically on medicuria:session-reset or explicit clearDraft().
 */
export function useSessionDraft({
 scope,
 values,
 onRestore,
}:{
 scope:string;
 values:Record<string,string>;
 onRestore:(restored:Record<string,string>)=>void;
}){
 const [restored,setRestored]=useState(false);
 const onRestoreRef=useRef(onRestore);
 onRestoreRef.current=onRestore;
 const hydratedKey=useRef<string|null>(null);
 const activeKey=storageKey(scope);

 useEffect(()=>{
  const found=readDraft(activeKey);
  if(found){
   onRestoreRef.current(found);
   setRestored(true);
  }else{
   setRestored(false);
  }
  hydratedKey.current=activeKey;
  const onReset=()=>{
   try{
    for(let i=window.sessionStorage.length-1;i>=0;i--){
     const k=window.sessionStorage.key(i);
     if(k?.startsWith(PREFIX))window.sessionStorage.removeItem(k);
    }
   }catch{/* storage unavailable */}
   setRestored(false);
  };
  window.addEventListener("medicuria:session-reset",onReset);
  return()=>window.removeEventListener("medicuria:session-reset",onReset);
 },[activeKey]);

 useEffect(()=>{
  if(hydratedKey.current!==activeKey)return;
  const nonEmpty:Record<string,string>={};
  for(const [k,v] of Object.entries(values)){
   if(typeof v==="string"&&v.trim())nonEmpty[k]=v;
  }
  try{
   if(Object.keys(nonEmpty).length)window.sessionStorage.setItem(activeKey,JSON.stringify(nonEmpty));
   else window.sessionStorage.removeItem(activeKey);
  }catch{/* storage unavailable */}
 },[activeKey,values]);

 const clearDraft=useCallback(()=>{
  try{window.sessionStorage.removeItem(activeKey);}catch{/* storage unavailable */}
  setRestored(false);
 },[activeKey]);

 return {restored,clearDraft};
}
