"use client";
/**
 * Names of the staff, for every screen that shows who did something. Read only. The practitioner register gives the people a list may offer; the names
 * read of the HR service (name and job only, open to every member of staff) gives the name of everybody else.
 */
import {useEffect,useState} from "react";
import {uuid} from "../../lib/clinical-bff";
import {cachedGetJson} from "../../lib/request-cache.mjs";
import {mayRead} from "../../lib/app-shell/viewer-access";
import {readStaffNames} from "../../lib/hr/staff-names";

export type Staff={practitionerId:string;displayName:string};
/** "unavailable" covers a refused or failed read: it is never the same as an empty staff list. */
export type StaffList={state:"loading"|"ok"|"unavailable";people:Staff[];/** Colleagues who are not registered practitioners: used to write a name, never offered in a list. */others?:Staff[]};

/** Registered practitioners of this facility (M05 practitioner registry), and in "others" everybody with an account. The servers decide who may read each. */
export function useStaffNames():StaffList{
 const [list,setList]=useState<StaffList>({state:"loading",people:[]});
 useEffect(()=>{
  let live=true;
  // The names first or last: each read fills its own part and never empties the other.
  void readStaffNames().then(named=>{if(live&&named.length)setList(l=>({...l,others:named.map(n=>({practitionerId:n.userRef,displayName:n.displayName}))}));});
  // A job that may not read the practitioner register does not ask for it.
  if(!mayRead("staffNames"))setList(l=>({...l,state:"unavailable",people:[]}));
  else
  // Panels drawn together share this one read; nothing is kept, so a later panel always reads the register again.
  void cachedGetJson("/api/diagnoses/proxy/practitioners/all",{ttlMs:0,sameMoment:true}).then(r=>{
   if(!live)return;
   const all=r.status===200?(r.body as {practitioners?:Staff[]}|null)?.practitioners:null;
   const rows=Array.isArray(all)?all.filter(p=>p&&uuid.test(p.practitionerId)&&typeof p.displayName==="string"):null;
   setList(l=>rows?{...l,state:"ok",people:rows}:{...l,state:"unavailable",people:[]});
  });
  return ()=>{live=false;};
 },[]);
 return list;
}

/** The person behind an account reference: the practitioner register has the last word, then the names of the staff. */
export function colleague(list:StaffList,id:string|null|undefined):Staff|undefined{
 const key=id?.toLowerCase();if(!key)return undefined;
 const same=(p:Staff)=>p.practitionerId.toLowerCase()===key;
 return list.people.find(same)??list.others?.find(same);
}
/** The registered name, otherwise a short staff reference so authorship stays traceable. */
export function staffName(list:StaffList,id:string|null|undefined,lang:"en"|"fr"):string{
 if(!id)return "-";
 const found=colleague(list,id);
 if(found)return found.displayName;
 return (lang==="fr"?"Membre du personnel, réf. ":"Staff member, ref. ")+id.slice(0,8);
}
