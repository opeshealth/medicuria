"use client";
/** Attendance page that shows only the parts this person may use: their own gate, the badge scanner, their workday. */
import {useEffect,useState} from "react";
import {call} from "../../lib/hr/client";
import type {Lang} from "../../lib/hr/i18n";
import {GateAttendance} from "./GateAttendance";
import {MyWorkday} from "./MyWorkday";
import {ArrivalDesk} from "../consultation/ArrivalDesk";
import {StateMessage} from "../dashboards/kit";
import styles from "./gate.module.css";

type Access={self:boolean;attendant:boolean;workday:boolean};
export function WorkforceAttendance({lang}:{lang:Lang}){
 const [access,setAccess]=useState<Access|null>(null);
 const [failed,setFailed]=useState(false);
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  void call<Access>("GET","gate/access",{signal:controller.signal}).then(r=>{
   if(controller.signal.aborted)return;
   if(r.ok)setAccess(r.data);
   else if(r.kind==="unavailable"||r.kind==="offline")setFailed(true);
  });
  return ()=>controller.abort();
 },[attempt]);
 if(failed)return <StateMessage kind="unavailable" lang={lang} message={lang==="fr"?"Le pointage n’a pas pu être chargé.":"Attendance scanning could not be loaded."} onRetry={()=>{setFailed(false);setAttempt(n=>n+1);}}/>;
 if(!access||!(access.self||access.attendant||access.workday))return null;
 return <section className={styles.stack} aria-label={lang==="fr"?"Présence du personnel":"Staff attendance"}>
  {access.workday===true?<MyWorkday lang={lang} selfScan={access.self===true}/>:
   access.self===true&&<GateAttendance lang={lang} kind="GATE"/>}
  {access.attendant===true&&<GateAttendance lang={lang} kind="BADGE"/>}
  {/* The gate also registers arriving patients and gives them the day's queue number (M03, V484). */}
  {access.attendant===true&&<ArrivalDesk lang={lang} hideWhenDenied/>}
 </section>;
}
