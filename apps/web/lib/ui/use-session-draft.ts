/**
 * Keeps an unfinished form in this browser tab, so that a reload or a page change does not lose what was typed.
 * Drafts belong to one person: they are kept under that person's key and removed when somebody else signs in on the same computer.
 */
"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {samePersonReset} from "./forget-on-new-person";

const PREFIX="medicuria.draft.v1.";

function storageKey(owner:string,scope:string){return PREFIX+owner+"."+scope;}
/** Removes the kept drafts; with `except`, only those of other people. */
function removeDrafts(except?:string){
 try{
  for(let i=window.sessionStorage.length-1;i>=0;i--){
   const k=window.sessionStorage.key(i);
   if(k?.startsWith(PREFIX)&&!(except&&k.startsWith(PREFIX+except+".")))window.sessionStorage.removeItem(k);
  }
 }catch{/* storage unavailable */}
}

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
 * wipes automatically when the person signs out or another person signs in, or on explicit clearDraft().
 * A draft belongs to `owner`, the signed-in person: nobody else gets it back, and while the person is not known nothing is kept or read.
 */
export function useSessionDraft({
 owner,
 scope,
 values,
 onRestore,
}:{
 owner:string|null;
 scope:string;
 values:Record<string,string>;
 onRestore:(restored:Record<string,string>)=>void;
}){
 const [restored,setRestored]=useState(false);
 const onRestoreRef=useRef(onRestore);
 onRestoreRef.current=onRestore;
 const hydratedKey=useRef<string|null>(null);
 const activeKey=owner?storageKey(owner,scope):null;

 useEffect(()=>{
  if(!owner||!activeKey){hydratedKey.current=null;return;}
  removeDrafts(owner);
  const found=readDraft(activeKey);
  if(found){
   onRestoreRef.current(found);
   setRestored(true);
  }else{
   setRestored(false);
  }
  hydratedKey.current=activeKey;
  const onReset=(event:Event)=>{
   if(samePersonReset(event))return;
   removeDrafts();
   setRestored(false);
  };
  window.addEventListener("medicuria:session-reset",onReset);
  return()=>window.removeEventListener("medicuria:session-reset",onReset);
 },[owner,activeKey]);

 useEffect(()=>{
  if(!activeKey||hydratedKey.current!==activeKey)return;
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
  try{if(activeKey)window.sessionStorage.removeItem(activeKey);}catch{/* storage unavailable */}
  setRestored(false);
 },[activeKey]);

 return {restored,clearDraft};
}
