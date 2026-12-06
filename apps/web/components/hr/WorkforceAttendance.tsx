"use client";
import {useEffect,useState} from "react";
import {call} from "../../lib/hr/client";
import type {Lang} from "../../lib/hr/i18n";
import {GateAttendance} from "./GateAttendance";
import {MyWorkday} from "./MyWorkday";

type Access={self:boolean;attendant:boolean;workday:boolean};
export function WorkforceAttendance({lang}:{lang:Lang}){
 const [access,setAccess]=useState<Access|null>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();
  void call<Access>("GET","gate/access",{signal:controller.signal}).then(r=>{
   if(controller.signal.aborted)return;
   if(r.ok)setAccess(r.data);
   else if(r.kind==="unavailable"||r.kind==="offline")setFailed(true);
  });
  return ()=>controller.abort();
 },[]);
 if(failed)return <p role="status">{lang==="fr"?"Le pointage n’a pas pu être chargé. Rechargez la page pour réessayer.":"Attendance scanning could not be loaded. Reload the page to try again."}</p>;
 if(!access||!(access.self||access.attendant||access.workday))return null;
 return <section aria-label={lang==="fr"?"Présence du personnel":"Staff attendance"}>
  {access.workday===true?<MyWorkday lang={lang} selfScan={access.self===true}/>:
   access.self===true&&<GateAttendance lang={lang} kind="GATE"/>}
  {access.attendant===true&&<GateAttendance lang={lang} kind="BADGE"/>}
 </section>;
}
