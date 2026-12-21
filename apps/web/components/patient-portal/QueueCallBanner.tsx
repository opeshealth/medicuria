"use client";
import {useCallback,useEffect,useState} from "react";
import {BellRing,Ticket} from "lucide-react";
import {pcall} from "../../lib/patient-portal/patient-client";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {callText,readPatientStatus} from "../../lib/queue-calls/queue-call-text.mjs";
import styles from "./patient-portal.module.css";

type Status={queueNumber:number|null;call:{queueNumber:number|null;door:string|null;outcome:"CALLED"|"RECALLED";stage:"TRIAGE"|"CONSULTATION"|"LABORATORY";calledAt:string}|null};
const TEXT={
 en:{number:"Your queue number today",called:"You are being called"},
 fr:{number:"Votre numéro de file aujourd’hui",called:"Vous êtes appelé"}
} as const;

/**
 * The patient's live queue status in the portal (M03 calling): "Queue number N, please go to door X" while they are called, otherwise the number
 * they hold today. Renders nothing when the portal has no queue-call source (queue_status_unavailable) or the patient holds no number:
 * a missing status is never shown as "not called".
 */
export function QueueCallBanner({lang,subject}:{lang:"en"|"fr";subject:string}){
 const t=TEXT[lang];
 const [status,setStatus]=useState<Status|null>(null),[live,setLive]=useState(true);
 const load=useCallback(async()=>{
  const r=await pcall<unknown>("GET","queue-status",{query:{subject:subject||undefined}});
  // Not configured for this hospital: stop asking. Any other failure keeps the last answer off screen and asks again later.
  if(!r.ok){if(r.code==="queue_status_unavailable")setLive(false);setStatus(null);return;}
  setStatus(readPatientStatus(r.data) as Status|null);
 },[subject]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load,live,15_000);
 if(!status)return null;
 if(status.call)return <p className={styles.note} role="alert"><span><BellRing aria-hidden="true"/> <strong>{t.called}</strong> · {callText(lang,status.call)}</span></p>;
 if(status.queueNumber)return <p className={styles.note} role="status"><span><Ticket aria-hidden="true"/> {t.number}: <strong>{status.queueNumber}</strong></span></p>;
 return null;
}
