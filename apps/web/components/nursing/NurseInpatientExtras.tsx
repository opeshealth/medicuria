"use client";
/**
 * Parts of the drawn Inpatients page (3-nurse.html, menu "Inpatients") that need a read per stay:
 * - useStayPlans: each stay's ward-check list (M10 encounters/{id}/ward-checks), which carries the reason for admission ("In for") and the
 *   doctor's orders; the same read as the ward round, four at a time.
 * - InpatientCarePlans: the "Care plans" card. Each stay's plans (encounters/{id}/care-plans), then each plan (care-plans/{id}) for the problem
 *   and review date written in its latest revision. DRAFT is "Draft", REVISED (a revision waits for a second nurse) is "To review", ACTIVE is
 *   "Published". Reads only; writing and approving stay on the care plan screens.
 */
import {useEffect,useMemo,useState} from "react";
import {BedMark} from "../ui/BedMark";
import {ClipboardList,FolderOpen} from "lucide-react";
import {WordIcon} from "../ui/WordIcon";
import {nursingCall} from "../../lib/nursing/client";
import {bff} from "../../lib/clinical-bff";
import {stayReason,type StayReasonRead} from "../../lib/beds/stay-reason";
import {showDate} from "../../lib/facility-profile";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {readWardChecks,readWardChecksTogether,type NursingCall,type Plan} from "./ward-round.mjs";
import {ListTools,kit,listClass,matches} from "./NurseKit";
import d2 from "./nurse-drawn-2.module.css";

type Lang="en"|"fr";
const MAX_STAYS=40,MAX_PLANS=40;
async function pool<T>(items:T[],run:(x:T)=>Promise<void>,size=4){const queue=[...items];await Promise.all(Array.from({length:Math.min(size,queue.length)},async()=>{for(let x=queue.shift();x!==undefined;x=queue.shift())await run(x);}));}

/** Ward-check plan of each stay, keyed by encounter id; a stay not read yet is missing from the map. */
export function useStayPlans(encounterIds:readonly string[]):Record<string,Plan>{
 const key=[...new Set(encounterIds)].slice(0,MAX_STAYS).join(",");
 const [plans,setPlans]=useState<Record<string,Plan>>({});
 useEffect(()=>{
  if(!key)return;
  let live=true;
  void (async()=>{
   const ids=key.split(","),call=nursingCall as unknown as NursingCall;
   // The whole list in one read. A service that does not know that read yet is asked stay by stay.
   const all=await readWardChecksTogether(call,ids);
   if(all){if(live)setPlans(m=>({...m,...all}));return;}
   await pool(ids,async id=>{const p=await readWardChecks(call,id);if(live)setPlans(m=>({...m,[id]:p}));});
  })();
  return()=>{live=false;};
 },[key]);
 return plans;
}

/** The reason for admission the ward or the doctor wrote on the stay, for stays whose ward-check list gives none (it only knows a coded main
 *  diagnosis). The read the ward manager's list and the handover form use. "" when nobody wrote one; a stay not read yet is missing from the map. */
export function useStayReasons(encounterIds:readonly string[]):Record<string,string>{
 const key=[...new Set(encounterIds)].slice(0,MAX_STAYS).join(",");
 const [reasons,setReasons]=useState<Record<string,string>>({});
 useEffect(()=>{
  if(!key)return;
  let live=true;
  void pool(key.split(","),async id=>{if(!live)return;const r=await bff<StayReasonRead>("beds","GET","stay-details/"+id);if(live)setReasons(m=>({...m,[id]:r.ok?stayReason(r.data)??"":""}));});
  return()=>{live=false;};
 },[key]);
 return reasons;
}

export const INPATIENT_TEXT={
 en:{day:"day {n}",freeBeds:"Beds",free:"Free: {l}",noFree:"Free: none",carePlans:"Care plans",carePlansSub:"Written by nurses; a second nurse approves when the hospital asks for it",
  patient:"Patient",problem:"Problem",review:"Review",state:"State",action:"Action",openPlan:"Open plan",all:"All",published:"Published",toReview:"To review",draft:"Draft",
  noPlans:"No care plan is written for the patients on this ward.",reading:"Reading the care plans…",unread:"Some care plans could not be read.",search:"Search patient or problem"},
 fr:{day:"jour {n}",freeBeds:"Lits",free:"Libres : {l}",noFree:"Libres : aucun",carePlans:"Plans de soins",carePlansSub:"Rédigés par les infirmiers ; un second infirmier approuve si l’hôpital le demande",
  patient:"Patient",problem:"Problème",review:"Révision",state:"État",action:"Action",openPlan:"Ouvrir le plan",all:"Tous",published:"Publié",toReview:"À relire",draft:"Brouillon",
  noPlans:"Aucun plan de soins n’est rédigé pour les patients de ce service.",reading:"Lecture des plans de soins…",unread:"Certains plans de soins n’ont pas pu être lus.",search:"Chercher un patient ou un problème"},
} as const;

type Stay={patientId:string;encounterId:string;where:string};
type PlanRow={planId:string;patientId:string;encounterId:string;where:string;status:string;title:string;reviewDate:string|null};
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const kindOf=(status:string)=>status==="ACTIVE"?"published":status==="REVISED"?"toReview":status==="DRAFT"?"draft":"other";

/** Care plans of the patients in the ward, read together for the list. */
export function InpatientCarePlans({lang,stays,nameOf,refOf,initials}:{lang:Lang;stays:Stay[];nameOf:(id:string)=>string;refOf:(id:string)=>string;initials:(name:string)=>string}){
 const t=INPATIENT_TEXT[lang];
 const [rows,setRows]=useState<PlanRow[]|null>(null),[failed,setFailed]=useState(false);
 const [query,setQuery]=useState(""),[chip,setChip]=useState("all");
 const key=stays.slice(0,MAX_STAYS).map(s=>s.encounterId+"|"+s.patientId+"|"+s.where).join(",");
 useEffect(()=>{
  let live=true;setRows(null);setFailed(false);
  const list=key?key.split(",").map(x=>{const [encounterId,patientId,where]=x.split("|");return {encounterId,patientId,where} as Stay;}):[];
  void (async()=>{
   // Every stay's open plans in one read; a service that does not know that read yet is asked stay by stay.
   if(list.length){
    const together=await nursingCall("GET","care-plans",undefined,"encounters="+list.map(s=>s.encounterId).join(","));
    if(!live)return;
    if(together.ok&&Array.isArray(together.data.carePlans)){
     const stay=new Map(list.map(s=>[s.encounterId.toLowerCase(),s] as const));
     setRows(together.data.carePlans.map(obj).flatMap(p=>{const s=stay.get(String(p.encounterId).toLowerCase());return s&&typeof p.planId==="string"?[{planId:p.planId,patientId:s.patientId,encounterId:s.encounterId,where:s.where,status:String(p.status??""),
      title:typeof p.title==="string"?p.title:"",reviewDate:typeof p.reviewDate==="string"?p.reviewDate:null}]:[];}));
     return;
    }
    if(together.status!==404&&together.status!==400){setRows([]);setFailed(true);return;}
   }
   const found:PlanRow[]=[];let bad=false;
   await pool(list,async s=>{const r=await nursingCall("GET","encounters/"+s.encounterId+"/care-plans");
    if(!r.ok){bad=true;return;}
    const plans=Array.isArray(r.data.carePlans)?r.data.carePlans:[];
    for(const p of plans.map(obj))if(typeof p.planId==="string"&&p.status!=="COMPLETED"&&p.status!=="CANCELLED")found.push({planId:p.planId,patientId:s.patientId,encounterId:s.encounterId,where:s.where,status:String(p.status??""),title:"",reviewDate:null});});
   await pool(found.slice(0,MAX_PLANS),async row=>{const r=await nursingCall("GET","care-plans/"+row.planId);
    if(!r.ok){bad=true;return;}
    const revs=Array.isArray(r.data.revisions)?r.data.revisions.map(obj):[];
    const content=obj(revs[revs.length-1]?.content);
    row.title=typeof content.title==="string"?content.title:"";
    row.reviewDate=typeof content.reviewDate==="string"?content.reviewDate:null;});
   if(live){setRows(found);setFailed(bad);}
  })();
  return()=>{live=false;};
 },[key]);
 const chips=useMemo(()=>{const all=rows??[];const n=(k:string)=>all.filter(r=>kindOf(r.status)===k).length;
  return [{id:"all",label:t.all,count:all.length},{id:"published",label:t.published,count:n("published")},{id:"toReview",label:t.toReview,count:n("toReview")},{id:"draft",label:t.draft,count:n("draft")}];},[rows,t]);
 const shown=(rows??[]).filter(r=>(chip==="all"||kindOf(r.status)===chip)&&matches(query,nameOf(r.patientId),r.title,r.where));
 const word=(s:string)=>{const k=kindOf(s);return k==="other"?s:t[k as "published"|"toReview"|"draft"];};
 const tone=(s:string)=>{const k=kindOf(s);return k==="published"?"ok":k==="toReview"?"warn":undefined;};
 return <section className={kit.listCard} aria-labelledby="nurse-care-plans-h" data-nurse-care-plans="">
  <h2 id="nurse-care-plans-h"><ClipboardList aria-hidden="true"/>{t.carePlans}</h2><small>{t.carePlansSub}</small>
  {rows===null?<p className={d2.quiet} role="status">{t.reading}</p>
   :!rows.length?<p className={d2.quiet} role="status">{failed?t.unread:t.noPlans}</p>
   :<>
    <ListTools lang={lang} query={query} onQuery={setQuery} shown={shown.length} total={rows.length} chips={chips} chip={chip} onChip={setChip} label={t.search}/>
    {failed&&<p className={d2.quiet} role="status">{t.unread}</p>}
    <table className={listClass}>
     <caption className="visually-hidden">{t.carePlans}</caption>
     <thead><tr><th scope="col"><WordIcon words={t.patient}/>{t.patient}</th><th scope="col"><WordIcon words={t.problem}/>{t.problem}</th><th scope="col"><WordIcon words={t.review}/>{t.review}</th><th scope="col"><WordIcon words={t.state}/>{t.state}</th><th scope="col"><WordIcon words={t.action}/>{t.action}</th></tr></thead>
     <tbody>{shown.map(r=>{const name=nameOf(r.patientId);return <tr key={r.planId}>
      <td data-label={t.patient}><span className={d2.who}><span className={d2.avatar} aria-hidden="true">{initials(name)}</span><span><b>{name}</b><small>{refOf(r.patientId)}{r.where?<> · <BedMark/>{r.where}</>:null}</small></span></span></td>
      <td data-label={t.problem}>{r.title||"—"}</td>
      <td data-label={t.review}>{r.reviewDate?showDate(r.reviewDate,lang):"—"}</td>
      <td data-label={t.state}><span className={d2.pill} data-tone={tone(r.status)}>{word(r.status)}</span></td>
      <td data-label={t.action} data-action=""><PatientTaskLink screen="M10-S02" patient={r.patientId} encounter={r.encounterId} className={"button-secondary "+d2.rowBtn}><FolderOpen aria-hidden="true"/>{t.openPlan}</PatientTaskLink></td>
     </tr>;})}</tbody>
    </table>
   </>}
 </section>;
}
