"use client";
/**
 * <total-nurse-2> Parts of the nurse's drawn "My work" (3-nurse.html, 13 Dec 2026) that the shared NurseDashboard (R06, R07, R57) does not have:
 * the drawn "Why" of a triage row (what the patient said at reception, read from the triage record) and the drawn "Latest activity" table.
 * Rendered for the nurse (R06) only, from the marked block in NurseDashboard.tsx.
 */
import {useEffect,useState} from "react";
import {WordIcon} from "../ui/WordIcon";
import {readRecordedAssessment} from "../triage/signed-cases";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {activityWords,parseOwnActivity,type ActivityItem} from "../../lib/clinical/own-activity";
import {facilityDayOf,facilityToday,homeTime} from "../../lib/facility-profile";
import {readMyWorkday} from "../../lib/hr/my-workday";
import {nursingCall} from "../../lib/nursing/client";
import {useNearScreen} from "../../lib/near-screen";
import {complaintOf} from "../../lib/consultation/triage-rows.mjs";

type Lang="en"|"fr";
export const MY_WORK_TEXT={
 en:{time:"Time",patient:"Patient",what:"What",activityTitle:"Latest activity",activitySub:"What was recorded on this shift",
  activityLoading:"Loading…",activityNone:"Nothing recorded yet.",
  activityFailed:"What was recorded could not be read. This does not mean nothing was recorded."},
 fr:{time:"Heure",patient:"Patient",what:"Quoi",activityTitle:"Activité récente",activitySub:"Ce qui a été noté pendant ce poste",
  activityLoading:"Chargement…",activityNone:"Rien de saisi.",
  activityFailed:"Ce qui a été noté n’a pas pu être lu. Cela ne veut pas dire que rien n’a été noté."},
} as const;

/** What each waiting patient said at reception (the arrival reason on the triage record); null while unread or when the record has none.
 *  The queue row carries it; only a row of an older service, without the member, is read singly. */
export function useArrivalReasons(rows:{patientId:string;caseId:string;visitReason?:string|null}[]){
 const [said,setSaid]=useState<Record<string,string|null>>({});
 const wanted=rows.filter(r=>r.visitReason===undefined&&!(r.caseId in said)).map(r=>r.patientId+"|"+r.caseId).join(",");
 useEffect(()=>{
  if(!wanted)return;let live=true;
  const queue=wanted.split(","),work=async()=>{for(let k=queue.shift();k&&live;k=queue.shift()){const [p,c]=k.split("|");const r=await readRecordedAssessment(p,c);if(!live)return;
   setSaid(m=>({...m,[c]:r.state==="ready"?complaintOf(r.record):null}));}};
  for(let i=0;i<4;i++)void work();
  return()=>{live=false;};
 },[wanted]);
 return (caseId:string)=>rows.find(r=>r.caseId===caseId)?.visitReason??said[caseId]??null;
}

const ACTIVITY_ROWS=6;
/** When the shift the nurse is on now began, from her own published shifts of today (M24 me/workday); null without one. */
async function shiftStart(signal:AbortSignal):Promise<number|null>{
 const r=await readMyWorkday<{shifts?:{startsAt?:string;endsAt?:string|null}[]}>(signal);
 const now=Date.now(),on=r.ok&&Array.isArray(r.data?.shifts)?r.data.shifts.find(s=>Date.parse(s.startsAt??"")<=now&&(!s.endsAt||Date.parse(s.endsAt)>=now)):undefined;
 return on?Date.parse(on.startsAt??""):null;
}
/** Drawn "Latest activity": section.cx-card, h2, small, table.list-rows.cx-tb Time | Patient | What. The nurse's own recorded actions, newest first,
 *  from the audited own-activity read (V614 my-activity) since her shift began; without a published shift, since the start of the hospital day. */
export function LatestActivity({lang}:{lang:Lang}){
 const t=MY_WORK_TEXT[lang];
 const [rows,setRows]=useState<ActivityItem[]|null|"failed">(null);
 const {ref,near}=useNearScreen();
 useEffect(()=>{if(!near)return;const c=new AbortController();
  void (async()=>{
   const [read,start]=await Promise.all([nursingCall("GET","my-activity",undefined,"limit=50"),shiftStart(c.signal).catch(()=>null)]);
   if(c.signal.aborted)return;
   const items=read.ok?parseOwnActivity(read.data):null;
   setRows(items?items.filter(x=>start!==null?Date.parse(x.at)>=start:facilityDayOf(x.at)===facilityToday()).slice(0,ACTIVITY_ROWS):"failed");
  })();
  return()=>c.abort();},[near]);
 const list=Array.isArray(rows)?rows:[];
 const who=usePatientIdentities(list.map(r=>r.patientId).filter((x):x is string=>!!x));
 const name=(id:string|null)=>id?who[id]?.name??(who[id]?.loading?"…":"—"):"—";
 const words=rows===null?t.activityLoading:rows==="failed"?t.activityFailed:!list.length?t.activityNone:"";
 return <section ref={ref} className="cx-card" aria-labelledby="nurse-activity" data-nurse-activity="">
  <h2 id="nurse-activity">{t.activityTitle}</h2><small>{t.activitySub}</small>
  {words?<p className="g" role={rows==="failed"?"alert":"status"}>{words}</p>
   :<table className="list-rows cx-tb" aria-labelledby="nurse-activity">
    <thead><tr><th scope="col"><WordIcon words={t.time}/>{t.time}</th><th scope="col"><WordIcon words={t.patient}/>{t.patient}</th><th scope="col"><WordIcon words={t.what}/>{t.what}</th></tr></thead>
    <tbody>{list.map((r,i)=><tr key={r.id||i}><td data-label={t.time}><time dateTime={r.at}>{homeTime(r.at,{part:"time"})}</time></td>
     <td data-label={t.patient}><b>{name(r.patientId)}</b></td><td data-label={t.what}>{activityWords(r,lang)}</td></tr>)}</tbody>
   </table>}
 </section>;
}
