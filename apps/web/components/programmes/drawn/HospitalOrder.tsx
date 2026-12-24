"use client";
/**
 * The hospital's own order behind a malaria line: the laboratory order, the prescription or the stay of the chosen patient. It is chosen here and made in
 * the patient record, with the rights and the safety checks of that page. A person whose job does not order is told to ask the doctor.
 */
import Link from "next/link";
import {useEffect,useState} from "react";
import {UserRound} from "lucide-react";
import {ORDER_WORDS,orderList,orderRows,type OrderKind,type OrderRow} from "../../../lib/programmes/drawn/hospital-orders.ts";
import type {Raw} from "../../../lib/programmes/drawn/connectors.ts";
import type {Lang} from "../../../lib/programmes/drawn/logic.ts";
import {W} from "../../../lib/programmes/drawn/words";
import {orderTests,testLabel,testNameMap} from "../../../lib/consultation/lab-test-names.mjs";
import {handOffActivePatient} from "../../../lib/patient-context/active-patient";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {showTime} from "../../../lib/facility-profile";

const RECORD="/workforce/patients/record";
type State={phase:"reading"|"denied"|"failed";rows:null}|{phase:"ready";rows:OrderRow[]};
const get=(path:string)=>fetch(path,{cache:"no-store",credentials:"same-origin",headers:{Accept:"application/json"}});

export function HospitalOrder({kind,patient,value,onChange,lang}:{kind:OrderKind;patient:string;value:string;onChange:(id:string)=>void;lang:Lang}){
 const t=ORDER_WORDS[kind][lang],w=W[lang],[state,setState]=useState<State>({phase:"reading",rows:null}),[turn,setTurn]=useState(0);
 useEffect(()=>{
  let live=true;setState({phase:"reading",rows:null});
  void (async()=>{
   let next:State={phase:"failed",rows:null};
   try{
    const r=await get(orderList(kind,patient));
    if(r.status===401||r.status===403)next={phase:"denied",rows:null};
    else if(r.ok){
     // The laboratory gives its tests by code: their names are read from its own list.
     const names=kind==="test"?await get("/api/lab/proxy/config/TEST").then(async x=>x.ok?testNameMap((await x.json() as {versions?:unknown}).versions):{}).catch(()=>({})):{};
     const rows=orderRows(kind,await r.json(),(row:Raw)=>orderTests(row).map(x=>testLabel(x,names)).join(", "));
     if(rows)next={phase:"ready",rows};
    }
   }catch{/* no answer: said as not read, with Try again */}
   if(live)setState(next);
  })();
  return()=>{live=false;};
 },[kind,patient,turn]);
 return <>
  {state.phase==="reading"?<p className="fnote" role="status">{w.loading}</p>
   :state.phase==="denied"?<p className="fnote" role="status">{t.denied}</p>
   :state.rows===null?<p className="fnote" role="alert">{w.unread} <button type="button" className="button-secondary b" onClick={()=>setTurn(n=>n+1)}>{w.retry}</button></p>
   :state.rows.length===0?<p className="fnote" role="status">{t.none}</p>
   :<label><span>{t.label}</span><select name="ownerRef" value={value} onChange={e=>onChange(e.target.value)}><option value="">{t.missing}</option>
     {state.rows.map(r=><option key={r.id} value={r.id}>{[r.what,r.at?showTime(r.at):""].filter(Boolean).join(" · ")||t.label}</option>)}</select></label>}
  {state.phase==="ready"&&<Link className="button-secondary b" href={RECORD} onClick={e=>{workspaceNavigationIntent(e,RECORD);handOffActivePatient({patient,target:"record"});}}><UserRound aria-hidden="true"/><span>{t.go}</span></Link>}
 </>;
}
