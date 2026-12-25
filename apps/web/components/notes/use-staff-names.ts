"use client";
/** Names of the hospital's practitioners, for every screen that shows who did something. Read only. */
import {useEffect,useState} from "react";
import {bff,uuid} from "../../lib/clinical-bff";
import {mayRead} from "../../lib/app-shell/viewer-access";

export type Staff={practitionerId:string;displayName:string};
/** "unavailable" covers a refused or failed read: it is never the same as an empty staff list. */
export type StaffList={state:"loading"|"ok"|"unavailable";people:Staff[];/** Colleagues who are not registered practitioners: used to write a name, never offered in a list. */others?:Staff[]};

/** Registered practitioners of this facility (M05 practitioner registry). The server decides who may read the list. */
export function useStaffNames():StaffList{
 const [list,setList]=useState<StaffList>({state:"loading",people:[]});
 useEffect(()=>{
  // A job that may not read the staff register does not ask for it.
  if(!mayRead("staffNames")){setList({state:"unavailable",people:[]});return;}
  let live=true;
  void bff<{practitioners:Staff[]}>("diagnoses","GET","practitioners/all").then(r=>{
   if(!live)return;
   const rows=r.ok&&Array.isArray(r.data?.practitioners)?r.data.practitioners.filter(p=>p&&uuid.test(p.practitionerId)&&typeof p.displayName==="string"):null;
   setList(rows?{state:"ok",people:rows}:{state:"unavailable",people:[]});
  });
  return ()=>{live=false;};
 },[]);
 return list;
}

/** The registered name, otherwise a short staff reference so authorship stays traceable. */
export function staffName(list:StaffList,id:string|null|undefined,lang:"en"|"fr"):string{
 if(!id)return "-";
 const same=(p:Staff)=>p.practitionerId.toLowerCase()===id.toLowerCase(),found=list.people.find(same)??list.others?.find(same);
 if(found)return found.displayName;
 return (lang==="fr"?"Membre du personnel, réf. ":"Staff member, ref. ")+id.slice(0,8);
}
