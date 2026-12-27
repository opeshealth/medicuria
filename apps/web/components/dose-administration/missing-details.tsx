"use client";
/** Doses kept without the batch, expiry or place that the hospital asks for (V1572). The phone app in use cannot write them; the dose is never refused there, it carries this mark. */
import {TriangleAlert} from "lucide-react";
import {useEffect,useState} from "react";
import {medicationCall} from "../../lib/dose-administration/client";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {facilityInstant,facilityToday,showTime} from "../../lib/facility-profile";
import {useStaffDirectory} from "../../lib/hr/staff-directory";

type Lang="en"|"fr";
type Marked={missingDetails?:unknown;missingReason?:unknown;enteredOn?:unknown};
type Row={doseId:string;patientId:string;medicationDisplay:string|null;occurredAt:string;actorId:string;enteredOn:string|null;missingDetails:string[];missingReason?:string|null};
const WORD:Record<string,[string,string]>={BATCH:["batch","lot"],EXPIRY:["expiry","péremption"],SITE:["place on the body","site d’administration"]};
/** "Not given on the phone: batch, expiry", or "" when nothing is missing. */
export function missingWords(d:Marked|null|undefined,lang:Lang):string{
 const what=(Array.isArray(d?.missingDetails)?d.missingDetails:[]).flatMap(k=>WORD[String(k)]?[WORD[String(k)][lang==="fr"?1:0]]:[]);
 if(!what.length)return "";
 return (d?.enteredOn==="PHONE"?(lang==="fr"?"Non indiqué au téléphone : ":"Not given on the phone: "):(lang==="fr"?"Non indiqué : ":"Not given: "))+what.join(", ")+(typeof d?.missingReason==="string"&&d.missingReason?" ("+d.missingReason+")":"");
}
/** For the ward manager: today's doses with something missing. Nothing is shown when there is none or when this job may not read the doses. */
export function DosesToComplete({lang}:{lang:Lang}){
 const [rows,setRows]=useState<Row[]|"failed">([]);
 const load=async()=>{
  const day=facilityToday(),from=facilityInstant(day,"00:00");
  if(!from)return;
  const start=new Date(from),z=(d:Date)=>encodeURIComponent(d.toISOString().replace(/\.\d{3}Z$/,"Z"));
  const r=await medicationCall<{incomplete?:Row[]}>("GET","daySummary?from="+z(start)+"&to="+z(new Date(start.getTime()+86_400_000)));
  setRows(r.ok?Array.isArray(r.data.incomplete)?r.data.incomplete:[]:r.status===401||r.status===403?[]:"failed");
 };
 // eslint-disable-next-line react-hooks/exhaustive-deps
 useEffect(()=>{void load();},[]);
 useAutoRefresh(load);
 const nameOf=usePatientNames(rows==="failed"?[]:rows.map(r=>r.patientId)),staff=useStaffDirectory();
 if(rows==="failed")return <p className="fnote" role="status">{lang==="fr"?"Les doses à compléter n’ont pas pu être lues.":"The doses to complete could not be read."}</p>;
 if(!rows.length)return null;
 return <section className="cx-card" aria-labelledby="doses-to-complete">
  <h2 id="doses-to-complete"><TriangleAlert aria-hidden="true"/> {lang==="fr"?"Doses à compléter aujourd’hui":"Doses to complete today"} ({rows.length})</h2>
  <ul>{rows.map(r=><li key={r.doseId}><b>{nameOf(r.patientId)}</b> · {r.medicationDisplay??"—"} · {showTime(r.occurredAt)} · {staff.find(r.actorId)?.displayName??"—"} · {missingWords(r,lang)}</li>)}</ul>
 </section>;
}
