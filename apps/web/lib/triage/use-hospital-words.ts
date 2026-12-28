"use client";
import {useEffect,useState} from "react";
import {hospitalWords,type HospitalList,type HospitalWord} from "./hospital-words";
/** One read of the settings serves every list on the page for a minute. */
let shared:{at:number;value:Promise<unknown>}|null=null;
function settings():Promise<unknown>{
 if(!shared||Date.now()-shared.at>60000)shared={at:Date.now(),value:fetch("/api/clinical/triage/arrivals/settings",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}})
  .then(r=>r.status===200?r.json() as Promise<unknown>:null).catch(()=>null)};
 return shared.value;
}
/** The hospital's own words of one list. Until they are read, or when they cannot be, only the standard list stands. */
export function useHospitalWords(list:HospitalList):readonly HospitalWord[]{
 const [words,setWords]=useState<readonly HospitalWord[]>([]);
 useEffect(()=>{let live=true;void settings().then(v=>{if(live)setWords(hospitalWords(v,list));});return()=>{live=false;};},[list]);
 return words;
}
