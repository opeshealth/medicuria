"use client";
// Names for screens that would otherwise show a short account reference. Read-only: id, name, position, department.
// Somebody who left the hospital keeps their name on what they wrote (find) and is no longer offered for new work (entries).
import {useEffect,useState} from "react";
import {cachedGetJson} from "../request-cache.mjs";

import {findIn,splitDirectory,type DirectoryEntry} from "./directory-split.ts";
export {findIn,splitDirectory,type DirectoryEntry};
export type StaffDirectory={
 /** "failed" must be shown as a failed lookup, never as "nobody". */
 phase:"loading"|"ready"|"failed";
 /** The people who work at the hospital now: what every list for NEW work offers (assignee, receiver, member of a team). Nobody who left. */
 entries:DirectoryEntry[];
 /** Everybody, also those who left: only to put a name on what was already written. */
 everyone:DirectoryEntry[];
 /** Looks up an account reference (requestedBy, decidedBy, actorId ...) or a staff record id, also of somebody who left. Null when unknown. */
 find:(ref:string|null|undefined)=>DirectoryEntry|null;
};

export function useStaffDirectory():StaffDirectory{
 const [state,setState]=useState<{phase:StaffDirectory["phase"];entries:DirectoryEntry[];everyone:DirectoryEntry[]}>({phase:"loading",entries:[],everyone:[]});
 useEffect(()=>{
  const control=new AbortController();
  // Several panels of one page name colleagues: those drawn together share one request. Nothing is kept, and a failed read stays a failed read.
  void cachedGetJson("/api/hr/proxy/staff-directory",{signal:control.signal,ttlMs:0,sameMoment:true}).then(r=>{
   if(control.signal.aborted)return;
   const items=r.status===200?(r.body as {items?:unknown}|null)?.items:null;
   setState(Array.isArray(items)?{phase:"ready",...splitDirectory(items as DirectoryEntry[])}:{phase:"failed",entries:[],everyone:[]});
  });
  return()=>control.abort();
 },[]);
 return {...state,find:ref=>findIn(state.everyone,ref)};
}
