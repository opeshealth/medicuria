"use client";
import {TriageCasePicker,usePatientIdentities,patientLabel} from "../../../components/shared-pickers/pickers";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState,type MouseEvent} from "react";
import Link from "next/link";
import {BedDouble,ChevronRight,ClipboardCheck,Eraser,FileText,History,ListOrdered,MessagesSquare} from "lucide-react";
import {triageWord} from "../../../components/triage/TriageCommandPanel";
import "./triage-review.css";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {PatientBanner,RefreshNotice,useSafeVisibilityRefresh} from "../../../components/dashboards/kit";
import {usePatientAllergyStatus} from "../../../lib/allergies/use-patient-allergy";
import {setPatientHandoff} from "../../../components/encounters/patient-handoff";
import {isEncounterNavigation} from "../../../components/encounters/encounter-context";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/i;
type RecordEntry={revision:number;operation:string;occurredAt:string;digest:string};
type Page={patientId:string;caseId:string;facilityId:string;currentCaseRevision:number;history:RecordEntry[];nextAfterRevision:number|null};
type Phase="idle"|"invalid"|"loading"|"ready"|"login"|"denied"|"unavailable";
const strings={
 en:{load:"Show case timeline",more:"Show earlier events",clear:"Clear",intro:"What was recorded on this triage case. Record the reassessment in the panel below.",idle:"Choose a patient to see the case timeline.",invalid:"Choose a patient first.",loading:"Loading the case timeline…",ready:"Case timeline loaded.",login:"Your session has ended. Sign in again.",denied:"You cannot view this patient's timeline.",unavailable:"The case timeline is unavailable. Try again.",history:"Case timeline",operation:"Event",occurred:"Time",empty:"No events recorded yet.",total:"Events shown",complete:"All events are shown.",
  handoffNav:"Direct patient handoffs",toQueue:"Triage queue",toAssess:"Assessment",toHandover:"Handover",toChart:"Consultation chart",toBeds:"Bed board"},
 fr:{load:"Afficher la chronologie du dossier",more:"Afficher les événements suivants",clear:"Effacer",intro:"Ce qui a été enregistré sur ce dossier de triage. Enregistrez la réévaluation dans le panneau ci-dessous.",idle:"Choisissez un patient pour voir la chronologie du dossier.",invalid:"Choisissez d'abord un patient.",loading:"Chargement de la chronologie…",ready:"Chronologie du dossier chargée.",login:"Votre session a expiré. Reconnectez-vous.",denied:"Vous ne pouvez pas voir la chronologie de ce patient.",unavailable:"La chronologie du dossier est indisponible. Réessayez.",history:"Chronologie du dossier",operation:"Événement",occurred:"Heure",empty:"Aucun événement enregistré.",total:"Événements affichés",complete:"Tous les événements sont affichés.",
  handoffNav:"Orientations directes du patient",toQueue:"File de triage",toAssess:"Évaluation",toHandover:"Transmission",toChart:"Dossier consultation",toBeds:"Tableau des lits"}
};
function validPage(v:unknown,patientId:string,caseId:string,previous:number):v is Page{
 if(!v||typeof v!=="object"||Array.isArray(v))return false;
 const x=v as Record<string,unknown>;
 if(x.patientId!==patientId||x.caseId!==caseId||typeof x.facilityId!=="string"||!uuid.test(x.facilityId)||
  !Number.isSafeInteger(x.currentCaseRevision)||Number(x.currentCaseRevision)<1||
  !Array.isArray(x.history)||x.history.length>100)return false;
 let last=previous;
 for(const item of x.history){
  if(!item||typeof item!=="object"||Array.isArray(item))return false;
  const e=item as Record<string,unknown>;
  if(!Number.isSafeInteger(e.revision)||Number(e.revision)<=last||typeof e.operation!=="string"||
     !/^[A-Z_]{2,80}$/.test(e.operation)||typeof e.occurredAt!=="string"||
     !Number.isFinite(Date.parse(e.occurredAt))||typeof e.digest!=="string"||!/^[0-9a-f]{64}$/.test(e.digest))return false;
  last=Number(e.revision);
 }
 if(x.nextAfterRevision!==null&&(!Number.isSafeInteger(x.nextAfterRevision)||x.nextAfterRevision!==last||x.history.length!==100))return false;
 return true;
}
export default function TriageReassessmentReview(){
 const [locale]=useShellLanguage();
 useFacilityProfile();
 const [patientId,setPatientId]=useState(""),[caseId,setCaseId]=useState("");
 const [records,setRecords]=useState<RecordEntry[]>([]),[phase,setPhase]=useState<Phase>("idle");
 const [next,setNext]=useState<number|null>(null);
 const abort=useRef<AbortController|null>(null),t=strings[locale];
 const statusRef=useRef<HTMLDivElement>(null);
 const hydrated=useRef(false);
 const clear=useCallback(()=>{abort.current?.abort();abort.current=null;setPatientId("");setCaseId("");setPhase("idle");setRecords([]);setNext(null);},[]);
 useEffect(()=>{window.addEventListener("medicuria:session-reset",clear);return()=>{abort.current?.abort();window.removeEventListener("medicuria:session-reset",clear);};},[clear]);
 const readIds=useCallback(async(pid:string,cid:string,cursor=0)=>{
  abort.current?.abort();const controller=new AbortController();abort.current=controller;
  if(!uuid.test(pid)||!uuid.test(cid)||!Number.isInteger(cursor)||cursor<0){setPhase("invalid");return;}
  setPhase("loading");
  try{
   const path="/api/clinical/triage/"+encodeURIComponent(pid)+"/"+encodeURIComponent(cid)+"/history?afterRevision="+cursor;
   const response=await fetch(path,{method:"GET",headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:controller.signal});
   if(controller.signal.aborted)return;
   if(response.status===401){setRecords([]);setPhase("login");return;}
   if(response.status===404||response.status===403){setRecords([]);setPhase("denied");return;}
   if(response.status!==200||!response.headers.get("content-type")?.includes("application/json")){setRecords([]);setPhase("unavailable");return;}
   const result:unknown=await response.json();
   if(controller.signal.aborted)return;
   if(!validPage(result,pid,cid,cursor)){setRecords([]);setPhase("unavailable");return;}
   const page=result as Page;
   setRecords(previous=>cursor===0?page.history:[...previous,...page.history]);
   setNext(page.nextAfterRevision);setPhase("ready");requestAnimationFrame(()=>statusRef.current?.focus());
  }catch{if(!controller.signal.aborted){setRecords([]);setPhase("unavailable");}}
 },[]);
 const read=useCallback((cursor=0)=>readIds(patientId,caseId,cursor),[patientId,caseId,readIds]);
 useEffect(()=>{
  if(hydrated.current||typeof window==="undefined")return;
  hydrated.current=true;
  const params=new URLSearchParams(window.location.search);
  const p=(params.get("patient")??"").trim().toLowerCase();
  const c=(params.get("case")??"").trim().toLowerCase();
  if(uuid.test(p)&&uuid.test(c)){
   setPatientId(p);setCaseId(c);
   void readIds(p,c,0);
  }
 },[readIds]);
 const who=usePatientIdentities(patientId?[patientId]:[]);
 const allergy=usePatientAllergyStatus(patientId||null,locale);
 const handoff=(pid:string)=>(e:MouseEvent<HTMLAnchorElement>)=>{if(isEncounterNavigation(e))setPatientHandoff(pid);};
 const caseQs=patientId&&caseId?new URLSearchParams({patient:patientId,case:caseId}).toString():"";
 const {stale,dismiss}=useSafeVisibilityRefresh({isDirty:!!(patientId||caseId||records.length),onPassiveRefresh:()=>{if(patientId&&caseId)void read(0);}});
 return <section className="syn-audit" data-real-screen-id="M03-S04" lang={locale} aria-label={t.history}>
  <div id="audit-content" className="syn-audit-panel">
   <RefreshNotice visible={stale} lang={locale} onRefresh={()=>{dismiss();if(patientId&&caseId)void read(0);}} onDismiss={dismiss}/>
   <p>{t.intro}</p>
   <form noValidate onSubmit={e=>{e.preventDefault();setRecords([]);setNext(null);void read(0);}} className="syn-audit-form">
    <TriageCasePicker id="tr-case" lang={locale} value={caseId} onChange={r=>{setPatientId(r?.patientId??"");setCaseId(r?.caseId??"");}}/>
    <div className="syn-audit-actions"><button type="submit" disabled={phase==="loading"}><History size={20} aria-hidden="true"/>{t.load}</button><button type="button" onClick={clear}><Eraser size={20} aria-hidden="true"/>{t.clear}</button></div>
   </form>
   {patientId&&caseId&&(
    <div className="syn-audit-context">
     <PatientBanner
      name={patientLabel(who[patientId],locale)}
      identifier={caseId.slice(0,8).toUpperCase()}
      allergy={allergy}
      lang={locale}
     />
     <nav className="syn-audit-handoff" aria-label={t.handoffNav}>
      <Link href={`${screenPath("M03-S01")}?${caseQs}`} onClick={handoff(patientId)}><ListOrdered size={16} aria-hidden="true"/>{t.toQueue}</Link>
      <Link href={`${screenPath("M03-S03")}?${caseQs}`} onClick={handoff(patientId)}><ClipboardCheck size={16} aria-hidden="true"/>{t.toAssess}</Link>
      <Link href={`${screenPath("M03-S05")}?${caseQs}`} onClick={handoff(patientId)}><MessagesSquare size={16} aria-hidden="true"/>{t.toHandover}</Link>
      <Link href={`${screenPath("M05-S01")}?${new URLSearchParams({patientId}).toString()}`} onClick={handoff(patientId)}><FileText size={16} aria-hidden="true"/>{t.toChart}</Link>
      <Link href={`${screenPath("M04-S04")}?${new URLSearchParams({patientId}).toString()}`} onClick={handoff(patientId)}><BedDouble size={16} aria-hidden="true"/>{t.toBeds}</Link>
     </nav>
    </div>
   )}
   <div role="status" aria-live="polite" tabIndex={-1} ref={statusRef} className="syn-audit-status" data-audit-status={phase}>{t[phase]}</div>
   {phase==="ready"&&<>
    {records.length?<div className="syn-audit-scroll"><table><caption>{t.history} · {t.total}: {records.length}</caption><thead><tr><th scope="col">{t.occurred}</th><th scope="col">{t.operation}</th></tr></thead><tbody>{records.map(e=><tr key={e.revision}><td><time dateTime={e.occurredAt}>{showTime(e.occurredAt)}</time></td><td>{triageWord(e.operation,locale)}</td></tr>)}</tbody></table></div>:<p>{t.empty}</p>}
    {next!==null?<button type="button" className="syn-audit-next" onClick={()=>void read(next)}><ChevronRight size={20} aria-hidden="true"/>{t.more}</button>:<p className="syn-audit-meta">{t.complete}</p>}
   </>}
  </div>
 </section>;
}
