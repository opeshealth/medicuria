"use client";
/** The hospital's own choices for equipment maintenance (M23, control panel), read by the maintenance panels. Reads only. */
import {useEffect,useState} from "react";

/** The number in force; undefined while it is read, null when it could not be read: the panel then keeps its usual behaviour. */
export function useMaintenanceChoice(key:string):number|null|undefined{
 const [value,setValue]=useState<number|null|undefined>(undefined);
 useEffect(()=>{
  let live=true;
  fetch("/api/operations/proxy/M23/facility-settings",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
   .then(r=>r.ok?r.json():null)
   .then((v:{settings?:{key?:string;value?:unknown}[]}|null)=>{const n=v?.settings?.find(x=>x.key===key)?.value;if(live)setValue(typeof n==="number"?n:null);})
   .catch(()=>{if(live)setValue(null);});
  return()=>{live=false;};
 },[key]);
 return value;
}
