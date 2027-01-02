"use client";
/** Adds "For the director" to the sidebar of whoever stands in for the hospital director today. Reads the person's own periods from the sign-in service. */
import {useEffect,useState} from "react";
import {ArrowLeftRight} from "lucide-react";
import {runningFor,STAND_IN_PATH} from "../../lib/hr/stand-in-pages.mjs";

/**
 * Asked once per signed-in person and again when a page is opened, so the item comes and goes with the period. While it is unknown or not answered there
 * is no item. It opens a page and grants nothing: every service checks each step there.
 */
export function useStandInLink(person:string|null,lang:"en"|"fr",path:string,active:(href:string)=>boolean){
 const [running,setRunning]=useState<string|null>(null);
 useEffect(()=>{
  if(!person)return;
  const c=new AbortController();
  fetch("/api/identity-and-access/workforce/director-stand-ins",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:c.signal})
   .then(r=>r.ok?r.json():null).then(d=>{if(!c.signal.aborted)setRunning(runningFor(d,person).length?person:null);})
   .catch(()=>{if(!c.signal.aborted)setRunning(null);});
  return()=>c.abort();
 },[person,path]);
 return person&&running===person?{key:"stand-in",label:lang==="fr"?"À la place du directeur":"For the director",href:STAND_IN_PATH,active:active(STAND_IN_PATH),icon:ArrowLeftRight}:null;
}
