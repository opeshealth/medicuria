"use client";
/**
 * "Resume a consultation (n)" as drawn (2-doctor.html <RES> resumeList): one card per consultation in progress with the person, name,
 * sex · age · MRN, the reason it is waiting, the five progress chips (Notes, Tests sent, Results, Diagnosis, Prescription) and
 * "Resume · since 09:40". The list is the server's own (consultations in progress this clinician started); the chips are read from the
 * visit itself (note index, laboratory orders and results, diagnoses, prescriptions). Nothing is kept in the browser.
 */
import {useEffect,useState} from "react";
import {Circle,CircleCheck,Pause,Play,User} from "lucide-react";
import d from "../drawing.module.css";
import {DrawnSidePanel} from "../DrawnSidePanel";
import {WORDS,fill,type Lang} from "./consultation-words";
import type {OwnConsultation} from "../../../lib/consultation/queue-commands.mjs";
import type {OwnPhase} from "../../encounters/OwnConsultations";
import {usePatientIdentities} from "../../shared-pickers/pickers";
import {showTime} from "../../../lib/facility-profile";
import {bff} from "../../../lib/clinical-bff";
import {medicationCall} from "../../../lib/medication/client";

const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");
type Progress={notes:boolean;sent:boolean;results:boolean;dx:boolean;rx:boolean}|null;
const obj=(v:unknown)=>(v&&typeof v==="object"&&!Array.isArray(v)?v:{}) as Record<string,unknown>;
const arr=(v:unknown,k:string)=>Array.isArray(v)?v.map(obj):Array.isArray(obj(v)[k])?(obj(v)[k] as unknown[]).map(obj):[];
async function json(url:string){try{const r=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});return r.status===200?await r.json():null;}catch{return null;}}

/** What each consultation already has, read from its own records. A failed read leaves the chip open (grey); it never claims progress. */
function useProgress(c:OwnConsultation):Progress{
 const [p,setP]=useState<Progress>(null);
 useEffect(()=>{let live=true;void (async()=>{
  const e=c.encounterId.toLowerCase(),base=`/api/clinical/longitudinal/${c.patientId}/${c.encounterId}/`;
  const [sum,orders,dx,rx]=await Promise.all([json(base+"summary"),json("/api/lab/proxy/patients/"+c.patientId+"/orders"),bff<unknown>("diagnoses","GET","lineage/"+e),medicationCall<unknown>("GET","patientOrders/"+c.patientId)]);
  const mine=arr(orders,"orders").filter(o=>String(o.encounterId??"").toLowerCase()===e);
  const results=mine.some(o=>["VERIFIED","RESULTED","COMPLETED","REPORTED"].includes(String(o.status)));
  if(live)setP({notes:Number(obj(obj(sum).data).notes)>0,sent:mine.length>0,results,dx:dx.ok&&arr(dx.data,"diagnoses").length>0,
   rx:rx.ok&&arr(rx.data,"items").concat(arr(rx.data,"orders")).some(o=>String(o.encounterId??"").toLowerCase()===e)});
 })();return()=>{live=false;};},[c.patientId,c.encounterId]);
 return p;
}

function Card({c,lang,onResume}:{c:OwnConsultation;lang:Lang;onResume:(c:OwnConsultation)=>void}){
 const t=WORDS[lang],who=usePatientIdentities([c.patientId])[c.patientId],p=useProgress(c);
 const sex=who?.sex==="female"||who?.sex==="F"?t.female:who?.sex==="male"||who?.sex==="M"?t.male:t.sexNotRecorded;
 const why=p&&p.sent&&!p.results?t.waitingLab:t.paused;
 const chips:[boolean,string][]=[[!!p?.notes,t.notes],[!!p?.sent,t.testsSent],[!!p?.results,t.results],[!!p?.dx,t.diagnosis],[!!p?.rx,t.prescription]];
 const since=c.startedAt?showTime(c.startedAt):"";
 return <button type="button" className={d.resumeItem} onClick={()=>onResume(c)} data-resume={c.entryId}>
  <span className={d.f} style={{gap:10}}><span className={d.resumeFace}><User aria-hidden="true"/></span>
   <span className={d.resumeName}><b className={d.n}>{who?.name??"—"}</b><small className={d.small}>{[sex,who?.age!=null?who.age+" "+t.years:null,t.mrn+" —",lang==="fr"?c.pointNameFr:c.pointNameEn].filter(Boolean).join(" · ")}</small></span>
   <span className={cx(d.pill,d.warn)}><Pause aria-hidden="true"/>{why}</span></span>
  <span className={d.f} style={{justifyContent:"space-between",marginTop:8,gap:8,flexWrap:"wrap"}}>
   <span>{chips.map(([ok,x])=><span key={x} className={cx(d.pill,d.progPill,ok?d.ok:d.progTodo)}>{ok?<CircleCheck aria-hidden="true"/>:<Circle aria-hidden="true"/>}{x}<span className="visually-hidden">{ok?" ✓":""}</span></span>)}</span>
   <span className={cx(d.sm,d.p,d.resumeGo)}><Play aria-hidden="true"/>{t.resume}{since?" · "+fill(t.since2,{t:since}):""}</span></span>
 </button>;
}

export function ResumeDialog({open,lang,own,phase,onRetry,onClose,onResume}:{open:boolean;lang:Lang;own:OwnConsultation[]|null;phase:OwnPhase;onRetry:()=>void;onClose:()=>void;onResume:(c:OwnConsultation)=>void}){
 const t=WORDS[lang],list=own??[];
 return <DrawnSidePanel open={open} title={fill(t.resumeTitle,{n:list.length})} closeLabel={t.close} onClose={onClose} width={720}>
  {phase==="reading"&&<p className={d.g} role="status">…</p>}
  {phase==="failed"&&<><p className={d.g} role="alert">{t.resumeReadFailed}</p><button type="button" className={d.sm} onClick={onRetry}>{t.retry}</button></>}
  {phase==="ready"&&(list.length?list.map(c=><Card key={c.entryId} c={c} lang={lang} onResume={onResume}/>):<p className={d.g}>{t.noPaused}</p>)}
 </DrawnSidePanel>;
}

/** One-use request from the consultation's Pause: the doctor's home opens this list when it next shows (the drawing: go("My work"); resumeList()). */
let resumeRequested=false;
export function requestResumeList(){resumeRequested=true;}
export function takeResumeRequest(){const v=resumeRequested;resumeRequested=false;return v;}
