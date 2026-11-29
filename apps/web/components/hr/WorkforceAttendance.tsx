"use client";
import {useEffect,useState} from "react";
import {call} from "../../lib/hr/client";
import type {Lang} from "../../lib/hr/i18n";
import {GateAttendance} from "./GateAttendance";
import {MyWorkday} from "./MyWorkday";

type Access={self:boolean;attendant:boolean;workday:boolean};
export function WorkforceAttendance({lang}:{lang:Lang}){
 const [access,setAccess]=useState<Access|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  void call<Access>("GET","gate/access",{signal:controller.signal}).then(r=>{
   if(!controller.signal.aborted&&r.ok)setAccess(r.data);
  });
  return ()=>controller.abort();
 },[]);
 if(!access||!(access.self||access.attendant||access.workday))return null;
 return <section aria-label={lang==="fr"?"Présence du personnel":"Staff attendance"}>
  {access.workday===true?<MyWorkday lang={lang} selfScan={access.self===true}/>:
   access.self===true&&<GateAttendance lang={lang} kind="GATE"/>}
  {access.attendant===true&&<GateAttendance lang={lang} kind="BADGE"/>}
 </section>;
}
