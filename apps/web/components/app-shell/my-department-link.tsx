"use client";
/** Adds "My department" to the sidebar of a head or assistant head of a department. Reads the HR service at /api/hr/proxy/me/departments. A failed read
 * simply leaves the item out. */
import {useEffect,useState} from "react";
import {Building2} from "lucide-react";
import {ledDepartments,MY_DEPARTMENT_PATH,type MyDepartments} from "../../lib/hr/my-department";

/**
 * The sidebar item "My department", for whoever is head or assistant head of a department, in any job. Asked once per signed-in person; while it is
 * unknown, refused or not answered there is no item. It opens a page and grants nothing: the HR service checks every read and command there.
 */
export function useMyDepartmentLink(person:string|null,lang:"en"|"fr",active:(href:string)=>boolean){
 const [leads,setLeads]=useState<string|null>(null);
 useEffect(()=>{
  if(!person)return;
  const c=new AbortController();
  fetch("/api/hr/proxy/me/departments",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:c.signal})
   .then(r=>r.ok?r.json():null).then((d:MyDepartments|null)=>{if(!c.signal.aborted)setLeads(ledDepartments(d).length?person:null);})
   .catch(()=>{if(!c.signal.aborted)setLeads(null);});
  return()=>c.abort();
 },[person]);
 return person&&leads===person?{key:"my-department",label:lang==="fr"?"Mon service":"My department",href:MY_DEPARTMENT_PATH,active:active(MY_DEPARTMENT_PATH),icon:Building2}:null;
}
