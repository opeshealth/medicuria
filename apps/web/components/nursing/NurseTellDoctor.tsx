"use client";
/**
 * "Tell the doctor" with a record, as drawn (3-nurse.html: "Tell the doctor now and record who you told").
 * The doctor is told through the observation service's own escalate command (the same one the ward round
 * sends): POST /api/clinical/observation-governance/alerts/{alertId}/escalate with the alert's version and
 * one command id per alert, kept while the answer is unknown. What the server answers is read back and
 * shown: when it was sent (escalatedAt), to whom (the route and, when named, the recipient), and whether
 * the notification service took the message (the handoff state). That is never proof that a person read it,
 * so the words say "sent", not "told" (safety audit HAZ-17, 22 December 2026). Nothing here decides who the doctor is.
 * Without a patient id it works from the observation ids just saved (the vital-signs form).
 * A reading outside the range does not always raise a hospital alert. Then there is nothing to escalate, and the doctor is told through the
 * nurse's own report instead (nurse-doctor-report.ts, V1165). `direct` sends that report at once, for readings known to have no alert.
 */
import {useEffect,useRef,useState} from "react";
import {Phone} from "lucide-react";
import {csrfHeader} from "../../lib/clinical-bff";
import {showTime} from "../../lib/facility-profile";
import {uuidV4} from "../../lib/uuid";
import {readOpenAlerts} from "../../lib/nursing/patient-alerts.mjs";
import {DOCTOR_REPORT_TEXT,tellTheDoctor} from "./nurse-doctor-report";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import c from "./nurse-carry-out.module.css";
import s from "./nurse-triage.module.css";

type Lang="en"|"fr";
type Alert={alertId:string;patientId:string|null;kind:string;version:number;resolved:boolean;escalatedAt:string|null;route:string;recipientId:string|null;handoff:string};
export const TELL_DOCTOR_TEXT={
 en:{tell:"Tell doctor",telling:"Sending…",told:"Alert sent to the doctor at {t} ({who}).",whoResp:"responsible clinician",whoDuty:"on-duty team",
  handoffPending:"The message is still on its way. If it is urgent, call the doctor directly.",handoffAccepted:"This is not yet an answer from a person. If it is urgent, call the doctor directly.",handoffNotSent:"Not sent yet.",
  refused:"Your role cannot send this alert. Call the doctor directly.",failed:"Not sent. Call the doctor directly, then try again.",
  none:"No open critical alert to send.",readbackFailed:"Sent, but the answer could not be read back. Call the doctor to be sure."},
 fr:{tell:"Prévenir le médecin",telling:"Envoi…",told:"Alerte envoyée au médecin à {t} ({who}).",whoResp:"médecin responsable",whoDuty:"équipe de garde",
  handoffPending:"Le message est en cours d’envoi. En cas d’urgence, appelez directement le médecin.",handoffAccepted:"Ce n’est pas encore la réponse d’une personne. En cas d’urgence, appelez directement le médecin.",handoffNotSent:"Pas encore envoyé.",
  refused:"Votre rôle ne permet pas d’envoyer cette alerte. Appelez directement le médecin.",failed:"Non envoyé. Appelez directement le médecin, puis réessayez.",
  none:"Aucune alerte critique ouverte à envoyer.",readbackFailed:"Envoyé, mais la réponse n’a pas pu être relue. Appelez le médecin pour être sûr."},
} as const;
const str=(v:unknown)=>typeof v==="string"?v:"";
const listOf=(v:unknown):Alert[]=>Array.isArray(v)?v.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object"&&typeof x.alertId==="string"&&Number.isSafeInteger(x.version))
 .map(x=>({alertId:x.alertId as string,patientId:typeof x.patientId==="string"?x.patientId:null,kind:str(x.kind),version:x.version as number,resolved:x.resolved===true,
  escalatedAt:typeof x.escalatedAt==="string"?x.escalatedAt:null,route:str(x.route),recipientId:typeof x.recipientId==="string"?x.recipientId:null,handoff:str(x.handoff)})):null as unknown as Alert[];
async function readAlerts(url:string):Promise<Alert[]|null>{
 try{const r=await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
  if(r.status!==200)return null;const j=await r.json() as {items?:unknown};
  const rows=listOf(j.items);return Array.isArray(rows)?rows:null;}catch{return null;}
}

/**
 * Escalates the open alerts of a patient or of the readings just saved, then reads them again, so the nurse sees that the doctor was really told and
 * when.
 */
export function NurseTellDoctor({patientId,observationIds,direct,className}:{patientId?:string|null;observationIds?:string[];/** Readings without a hospital alert: what to tell the doctor, and the stay. */direct?:{note:string;encounterId?:string|null};className?:string}){
 const [lang]=useShellLanguage();const L:Lang=lang==="fr"?"fr":"en";const t=TELL_DOCTOR_TEXT[L];
 const staff=useStaffDirectory();
 const [state,setState]=useState<"idle"|"busy"|"done"|"refused"|"failed"|"none"|"unread"|"reported"|"kept"|"unsure">("idle");
 const [toldAt,setToldAt]=useState(""),[who,setWho]=useState(""),[handoff,setHandoff]=useState("");
 const keys=useRef<Record<string,string>>({});
 const mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const keyFor=(id:string)=>{const k=keys.current[id];if(k)return k;const v=uuidV4();keys.current[id]=v;return v;};
 async function tell(){
  if(state==="busy"||state==="done"||state==="reported")return;
  setState("busy");
  try{
   if(direct&&patientId){await report(patientId,direct.note,direct.encounterId);return;}
   let alerts:Alert[]|null=null;
   if(observationIds?.length){
    const reads=await Promise.all(observationIds.map(id=>readAlerts("/api/clinical/observation-governance/alerts?observationId="+encodeURIComponent(id))));
    alerts=reads.some(r=>r===null)?null:reads.flatMap(r=>r??[]);
   }else if(patientId){
    const all=listOf(await readOpenAlerts()) as Alert[]|null;
    alerts=all?all.filter(a=>a.patientId?.toLowerCase()===patientId.toLowerCase()):null;
   }
   if(!alerts){if(mounted.current)setState("failed");return;}
   const pending=alerts.filter(a=>a.kind==="CRITICAL"&&!a.resolved&&!a.escalatedAt);
   if(!pending.length){
    const sent=alerts.find(a=>a.escalatedAt);
    if(sent){show(sent);}else if(patientId)await report(patientId);else if(mounted.current)setState("none");
    return;
   }
   let outcome:"done"|"refused"|"failed"|"unsure"="done";
   for(const a of pending){
    const r=await fetch("/api/clinical/observation-governance/alerts/"+encodeURIComponent(a.alertId)+"/escalate",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
     headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify({commandId:keyFor(a.alertId),version:a.version})}).catch(()=>null);
    // No usable answer: the doctor may have been told. The alert keeps its command id for the next press.
    if(!r||r.status>=500){outcome="unsure";break;}
    if(r.status===401||r.status===403){outcome="refused";break;}
    if(!r.ok){outcome="failed";break;}
   }
   if(!mounted.current)return;
   if(outcome!=="done"){setState(outcome);return;}
   // Read back what the server recorded: when, to whom, taken or not.
   let back:Alert[]|null=null;
   if(patientId)back=listOf(await readOpenAlerts()) as Alert[]|null;
   else if(observationIds?.length){const reads=await Promise.all(observationIds.map(id=>readAlerts("/api/clinical/observation-governance/alerts?observationId="+encodeURIComponent(id))));back=reads.some(r=>r===null)?null:reads.flatMap(r=>r??[]);}
   const ids=new Set(pending.map(a=>a.alertId));
   // Without the time of sending in the answer, no time is claimed.
   const sent=back?.find(a=>ids.has(a.alertId)&&a.escalatedAt);
   if(sent)show(sent);else if(mounted.current)setState("unread");
  }catch{if(mounted.current)setState("failed");}
 }
 /** The nurse's own report to the doctor on duty; one command id per report, kept while the answer is unknown. */
 async function report(patient:string,note?:string,encounterId?:string|null){
  const key="report|"+patient+"|"+(note??"");
  const r=await tellTheDoctor(keyFor(key),{kind:"VITAL_SIGN",patientId:patient,encounterId,note});
  if(r==="delivered"||r==="kept")delete keys.current[key];
  if(mounted.current)setState(r==="delivered"?"reported":r);
 }
 function show(a:Alert){
  const routeWord=a.route==="ON_DUTY_TEAM"?t.whoDuty:t.whoResp;
  const named=a.recipientId?staff.find(a.recipientId)?.displayName:"";
  if(!mounted.current)return;
  setWho(named?named+" · "+routeWord:routeWord);
  setToldAt(a.escalatedAt?showTime(a.escalatedAt):"");
  setHandoff(a.handoff==="ACCEPTED"?t.handoffAccepted:a.handoff==="PENDING"?t.handoffPending:t.handoffNotSent);
  setState("done");
 }
 const status=state==="done"?t.told.replace("{t}",toldAt).replace("{who}",who)+(handoff?" "+handoff:"")
  :state==="reported"?DOCTOR_REPORT_TEXT[L].delivered:state==="kept"?DOCTOR_REPORT_TEXT[L].kept:state==="unsure"?DOCTOR_REPORT_TEXT[L].unsure
  :state==="refused"?t.refused:state==="failed"?t.failed:state==="none"?t.none:state==="unread"?t.readbackFailed:"";
 return <span className={className}>
  <button type="button" className={"button-primary "+s.btn} disabled={state==="busy"||state==="done"||state==="reported"||state==="kept"} aria-busy={state==="busy"||undefined} onClick={()=>void tell()} data-nurse-tell-doctor="">
   <Phone aria-hidden="true"/>{state==="busy"?t.telling:t.tell}</button>
  <span className={c.sr} role="status" aria-live="polite" data-nurse-tell-doctor-status="">{status}</span>
  {status&&state!=="busy"?<span className={s.small} role="status">{status}</span>:null}
 </span>;
}
export default NurseTellDoctor;
