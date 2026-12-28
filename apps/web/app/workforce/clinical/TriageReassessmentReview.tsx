"use client";
/** History of one triage case, step by step, for the reassessment review. It only reads. */
import {TriageCasePicker,usePatientIdentities,patientLabel} from "../../../components/shared-pickers/pickers";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState,type MouseEvent} from "react";
import Link from "next/link";
import {BedDouble,ChevronDown,ClipboardCheck,FileText,ListOrdered,MessagesSquare} from "lucide-react";
import {triageWord} from "../../../components/triage/TriageCommandPanel";
import "./triage-review.css";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {IfOpen} from "../../../components/app-shell/IfOpen";
import {Button,PatientBanner,RefreshNotice,WorklistTable,useSafeVisibilityRefresh,type Column,type StateProps} from "../../../components/dashboards/kit";
import {recordNumber} from "../../../lib/registry/patient-search";
import {usePatientAllergyStatus} from "../../../lib/allergies/use-patient-allergy";
import {setPatientHandoff} from "../../../components/encounters/patient-handoff";
import {fullAddress} from "../../../lib/patient-context/plain-address.ts";
import {isEncounterNavigation} from "../../../components/encounters/encounter-context";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/i;
type RecordEntry={revision:number;operation:string;occurredAt:string;digest:string};
type Page={patientId:string;caseId:string;facilityId:string;currentCaseRevision:number;history:RecordEntry[];nextAfterRevision:number|null};
type Phase="idle"|"loading"|"ready"|"login"|"denied"|"unavailable";
const strings={
 en:{more:"Show earlier events",idle:"Choose a patient to see what was recorded on the triage case.",loading:"Loading the case timeline.",login:"Your session has ended. Sign in again to continue.",denied:"You cannot see this patient's timeline. Choose another patient or ask the triage lead.",unavailable:"The case timeline could not be loaded. Check the connection and try again.",history:"Case timeline",operation:"Event",occurred:"Time",empty:"No events recorded yet.",
  handoffNav:"Next steps for this patient",toQueue:"Triage queue",toAssess:"Assessment",toHandover:"Handover",toChart:"Consultation chart",toBeds:"Bed board"},
 fr:{more:"Afficher les événements précédents",idle:"Choisissez un patient pour voir ce qui a été enregistré sur le dossier de triage.",loading:"Chargement de la chronologie.",login:"Votre session est terminée. Reconnectez-vous pour continuer.",denied:"Vous ne pouvez pas voir la chronologie de ce patient. Choisissez un autre patient ou adressez-vous au responsable du triage.",unavailable:"La chronologie n'a pas pu être chargée. Vérifiez la connexion et réessayez.",history:"Chronologie du dossier",operation:"Événement",occurred:"Heure",empty:"Aucun événement enregistré.",
  handoffNav:"Étapes suivantes pour ce patient",toQueue:"File de triage",toAssess:"Évaluation",toHandover:"Transmission",toChart:"Dossier de consultation",toBeds:"Tableau des lits"}
};
/**
 * Accepts a page of the history only when it is about the patient and case that were asked for and its revisions go up. Anything else is treated as
 * not readable, so one patient's history can never be shown under another's name.
 */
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
/** History of one triage case, page by page. It is cleared when the session changes. */
export default function TriageReassessmentReview(){
 const [locale]=useShellLanguage();
 useFacilityProfile();
 const [patientId,setPatientId]=useState(""),[caseId,setCaseId]=useState("");
 const [records,setRecords]=useState<RecordEntry[]>([]),[phase,setPhase]=useState<Phase>("idle");
 const [next,setNext]=useState<number|null>(null);
 const abort=useRef<AbortController|null>(null),t=strings[locale];
 const hydrated=useRef(false);
 const clear=useCallback(()=>{abort.current?.abort();abort.current=null;setPatientId("");setCaseId("");setPhase("idle");setRecords([]);setNext(null);},[]);
 useEffect(()=>{window.addEventListener("medicuria:session-reset",clear);return()=>{abort.current?.abort();window.removeEventListener("medicuria:session-reset",clear);};},[clear]);
 const readIds=useCallback(async(pid:string,cid:string,cursor=0)=>{
  abort.current?.abort();const controller=new AbortController();abort.current=controller;
  if(!uuid.test(pid)||!uuid.test(cid)||!Number.isInteger(cursor)||cursor<0){setRecords([]);setNext(null);setPhase("idle");return;}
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
   setNext(page.nextAfterRevision);setPhase("ready");
  }catch{if(!controller.signal.aborted){setRecords([]);setPhase("unavailable");}}
 },[]);
 const read=useCallback((cursor=0)=>readIds(patientId,caseId,cursor),[patientId,caseId,readIds]);
 useEffect(()=>{
  if(hydrated.current||typeof window==="undefined")return;
  hydrated.current=true;
  const params=new URLSearchParams(fullAddress().search);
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
 const pick=(pid:string,cid:string)=>{setPatientId(pid);setCaseId(cid);setRecords([]);setNext(null);void readIds(pid,cid,0);};
 const columns:Column<RecordEntry>[]=[
  {key:"time",label:t.occurred,render:e=><time dateTime={e.occurredAt}>{showTime(e.occurredAt)}</time>},
  {key:"event",label:t.operation,render:e=>triageWord(e.operation,locale)}
 ];
 const state:StateProps|undefined=phase==="idle"?{kind:"empty",message:t.idle}:phase==="loading"&&!records.length?{kind:"loading",message:t.loading}:phase==="login"?{kind:"login",message:t.login}
  :phase==="denied"?{kind:"denied",message:t.denied}:phase==="unavailable"?{kind:"unavailable",message:t.unavailable,onRetry:()=>void read(0),lang:locale}:records.length?undefined:{kind:"empty",message:t.empty};
 return <section className="syn-audit" data-real-screen-id="M03-S04" data-audit-status={phase} lang={locale} aria-label={t.history}>
  <RefreshNotice visible={stale} lang={locale} onRefresh={()=>{dismiss();if(patientId&&caseId)void read(0);}} onDismiss={dismiss}/>
  <TriageCasePicker id="tr-case" lang={locale} value={caseId} onChange={r=>pick(r?.patientId??"",r?.caseId??"")}/>
  {patientId&&caseId&&<>
   <PatientBanner name={patientLabel(who[patientId],locale)} identifier={recordNumber(patientId)} allergy={allergy} lang={locale}/>
   <nav className="syn-audit-next" aria-label={t.handoffNav}>
    <Link className="button-secondary" href={`${screenPath("M03-S01")}?${caseQs}`} onClick={handoff(patientId)}><ListOrdered aria-hidden="true"/>{t.toQueue}</Link>
    <Link className="button-secondary" href={`${screenPath("M03-S03")}?${caseQs}`} onClick={handoff(patientId)}><ClipboardCheck aria-hidden="true"/>{t.toAssess}</Link>
    <Link className="button-secondary" href={`${screenPath("M03-S05")}?${caseQs}`} onClick={handoff(patientId)}><MessagesSquare aria-hidden="true"/>{t.toHandover}</Link>
    <IfOpen screen="M05-S01"><Link className="button-secondary" href={screenPath("M05-S01")} onClick={handoff(patientId)}><FileText aria-hidden="true"/>{t.toChart}</Link></IfOpen>
    <IfOpen screen="M04-S04"><Link className="button-secondary" href={screenPath("M04-S04")} onClick={handoff(patientId)}><BedDouble aria-hidden="true"/>{t.toBeds}</Link></IfOpen>
   </nav>
  </>}
  <WorklistTable caption={t.history} columns={columns} rows={records} rowKey={e=>String(e.revision)} state={state}/>
  {phase==="ready"&&next!==null&&<div><Button icon={ChevronDown} onClick={()=>void read(next)}>{t.more}</Button></div>}
 </section>;
}
