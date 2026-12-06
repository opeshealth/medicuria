"use client";
// Names for screens that would otherwise show a short account reference. Read-only: id, name, position, department.
import {useEffect,useState} from "react";
import {call} from "./client";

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
  void call<{items:DirectoryEntry[]}>("GET","staff-directory",{signal:control.signal}).then(r=>{
   if(!control.signal.aborted)setState(r.ok?{phase:"ready",entries:r.data.items}:{phase:"failed",entries:[]});
  });
  return()=>control.abort();
 },[]);
 return {...state,find:ref=>ref?state.entries.find(e=>e.userRef===ref||e.id===ref)??null:null};
}
