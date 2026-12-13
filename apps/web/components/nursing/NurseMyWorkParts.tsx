"use client";
/**
 * <total-nurse-2> Parts of the nurse's drawn "My work" (3-nurse.html, 13 Dec 2026) that the shared NurseDashboard (R06, R07, R57) does not have:
 * the drawn "Why" of a triage row (what the patient said at reception, read from the triage record) and the drawn "Latest activity" table.
 * Rendered for the nurse (R06) only, from the marked block in NurseDashboard.tsx.
 */
import {useEffect,useState} from "react";
import {readRecordedAssessment} from "../triage/signed-cases";
import styles from "../dashboards/nurse/nurse.module.css";

type Lang="en"|"fr";
export const MY_WORK_TEXT={
 en:{time:"Time",patient:"Patient",what:"What",activityTitle:"Latest activity",activitySub:"What was recorded on this shift",
  activityNone:"Not available yet: no service lists what was recorded on this shift. The table fills when one is connected."},
 fr:{time:"Heure",patient:"Patient",what:"Quoi",activityTitle:"Activité récente",activitySub:"Ce qui a été noté pendant ce poste",
  activityNone:"Pas encore disponible : aucun service ne liste ce qui a été noté pendant ce poste. Le tableau se remplit quand il sera connecté."},
} as const;

/** What each waiting patient said at reception (the arrival reason on the triage record); null while unread or when the record has none. */
export function useArrivalReasons(rows:{patientId:string;caseId:string}[]){
 const [said,setSaid]=useState<Record<string,string|null>>({});
 const wanted=rows.map(r=>r.patientId+"|"+r.caseId).filter(k=>!(k.split("|")[1] in said)).join(",");
 useEffect(()=>{
  if(!wanted)return;let live=true;
  void (async()=>{for(const k of wanted.split(",")){const [p,c]=k.split("|");const r=await readRecordedAssessment(p,c);if(!live)return;
   setSaid(m=>({...m,[c]:r.state==="ready"?(r.record.arrivalReason?.trim()||null):null}));}})();
  return()=>{live=false;};
 },[wanted]);
 return (caseId:string)=>said[caseId]??null;
}

/** Drawn "Latest activity": section.cx-card, h2, small, table.list-rows.cx-tb Time | Patient | What. No service lists a shift's records yet,
 *  so the table keeps its drawn head and says so in place (no sample rows). */
export function LatestActivity({lang}:{lang:Lang}){
 const t=MY_WORK_TEXT[lang];
 return <section className={`${styles.card} ${styles.activity}`} aria-labelledby="nurse-activity" data-nurse-activity="">
  <h2 id="nurse-activity">{t.activityTitle}</h2><small>{t.activitySub}</small>
  <table className={`list-rows ${styles.tb}`} aria-labelledby="nurse-activity" aria-describedby="nurse-activity-none">
   <thead><tr><th scope="col">{t.time}</th><th scope="col">{t.patient}</th><th scope="col">{t.what}</th></tr></thead>
   <tbody/>
  </table>
  <p id="nurse-activity-none" className={styles.quietEmpty} role="status">{t.activityNone}</p>
 </section>;
}
