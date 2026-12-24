"use client";
// Names for screens that would otherwise show a short account reference. Read-only: id, name, position, department.
import {useEffect,useState} from "react";
import {cachedGetJson} from "../request-cache.mjs";

export type DirectoryEntry={id:string;userRef:string|null;displayName:string;role:string;department:string};
export type StaffDirectory={
 /** "failed" must be shown as a failed lookup, never as "nobody". */
 phase:"loading"|"ready"|"failed";
 entries:DirectoryEntry[];
 /** Looks up an account reference (requestedBy, decidedBy, actorId ...) or a staff record id. Null when unknown. */
 find:(ref:string|null|undefined)=>DirectoryEntry|null;
};

export function useStaffDirectory():StaffDirectory{
 const [state,setState]=useState<{phase:StaffDirectory["phase"];entries:DirectoryEntry[]}>({phase:"loading",entries:[]});
 useEffect(()=>{
  const control=new AbortController();
  // Several panels of one page name colleagues: those drawn together share one request. Nothing is kept, and a failed read stays a failed read.
  void cachedGetJson("/api/hr/proxy/staff-directory",{signal:control.signal,ttlMs:0,sameMoment:true}).then(r=>{
   if(control.signal.aborted)return;
   const items=r.status===200?(r.body as {items?:unknown}|null)?.items:null;
   setState(Array.isArray(items)?{phase:"ready",entries:items as DirectoryEntry[]}:{phase:"failed",entries:[]});
  });
  return()=>control.abort();
 },[]);
 return {...state,find:ref=>ref?state.entries.find(e=>e.userRef===ref||e.id===ref)??null:null};
}
