"use client";
/**
 * The calls for a caesarean whose birth is not recorded yet (14-wards-maternity.html "Send to theatre"), shown in red on the theatre page so that
 * theatre sees what the midwife was told: "Sent to theatre". Read from maternity/caesarean-calls (maternity:caesarean_calls_read, or a maternity
 * reader) and read again every 30 seconds. Nobody waiting shows nothing. A list that cannot be read says so, except to a role without the right
 * or where maternity is switched off.
 */
import {useEffect,useState} from "react";
import {BedMark} from "../ui/BedMark";
import {showTime} from "../../lib/facility-profile";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useModuleOn} from "../../lib/app-shell/viewer-access";
import {handOffActivePatient} from "../../lib/patient-context/active-patient";
import {maternity} from "../../lib/maternity/client";
import {CriticalAlert,CriticalAlerts} from "../dashboards/kit";
import {pick,type L} from "../drawn-work/DrawnKit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";

type Call={callId:string;labourId:string;patientId:string;bed:string;indication:string;calledAt:string};
const EVERY_MS=30_000;

/** Emergency caesareans that were called, read again at short intervals. */
export function CaesareanCalls({l,canBook}:{l:L;canBook?:boolean}){
 const theatreOn=useModuleOn("M14");
 const [calls,setCalls]=useState<Call[]|"failed"|null>(null);const [more,setMore]=useState(false);
 useEffect(()=>{
  let live=true;
  const read=()=>void maternity<{items:Call[];truncated?:boolean}>("GET","caesarean-calls").then(r=>{if(!live)return;
   if(r.ok&&Array.isArray(r.data?.items)){setCalls(r.data.items);setMore(r.data.truncated===true);return;}
   setCalls(!r.ok&&(r.status===401||r.status===403||r.error==="module_not_authorized")?null:"failed");});
  read();const t=setInterval(read,EVERY_MS);
  return()=>{live=false;clearInterval(t);};
 },[]);
 const list=Array.isArray(calls)?calls:[];
 const who=usePatientIdentities(list.map(x=>x.patientId));
 const label=pick(l,"Emergency caesarean requested","Césarienne demandée");
 if(calls==="failed")return <p className="fnote" role="alert">{pick(l,"The calls for a caesarean could not be read. This does not mean there is none: ask the labour ward.","Les demandes de césarienne n’ont pas pu être lues. Cela ne veut pas dire qu’il n’y en a pas : demandez à la salle de travail.")}</p>;
 if(list.length===0)return null;
 // The booking opens on this woman, as an emergency (it can be changed).
 const book=screenPath("M14-S02")+"?urgent=1";
 return <><CriticalAlerts label={label}>{list.map(x=><CriticalAlert key={x.callId} id={"caesarean-"+x.callId} title={label+": "+patientLabel(who[x.patientId],l)}
  detail={<><BedMark/>{pick(l,"Bed","Lit")+" "+x.bed+" · "+pick(l,"Indication","Indication")+": "+x.indication+" · "+showTime(x.calledAt)}</>}
  href={canBook&&theatreOn?book:undefined} actionLabel={canBook&&theatreOn?pick(l,"Book a procedure","Programmer une intervention"):undefined}
  onNavigate={()=>handOffActivePatient({patient:x.patientId,encounter:"",target:"M14-S02"})}/>)}</CriticalAlerts>
  {more&&<p className="fnote">{pick(l,"More calls are waiting than are shown here.","D’autres demandes attendent, en plus de celles affichées ici.")}</p>}</>;
}
export default CaesareanCalls;
