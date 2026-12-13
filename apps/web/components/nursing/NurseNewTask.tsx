"use client";
/**
 * Drawn "New task" (3-nurse.html, Tasks > New task, 13 Dec 2026): one card under the page head with Patient, What to do, Give to and
 * Due, then Cancel and Save. The markup and nurse-new-task.module.css copy the drawing's form().
 *
 * Wiring (existing M10 directed-task command, V496, unchanged): POST encounters/{stay}/tasks through /api/nursing/proxy, built by
 * directedTaskRequest. Patient = a patient holding a bed on the nurse's ward (M04 bed board, the ward the nurse chose on her pages);
 * What to do = the task description; Give to = a colleague from the staff directory; Due = a facility-time date and time.
 * The command also needs a governed task category and a priority, which the drawing does not show: the hospital's one active task
 * policy is used, and "Kind of task" appears only when the hospital has several (CONFLICTS in FILES.md); the priority is the FHIR
 * default "routine". The server decides who may assign (nursing_task:assign); a refusal is said in words. One command id per intent,
 * so a retry after a lost answer is a replay, never a second task.
 */
import {useEffect,useMemo,useRef,useState} from "react";
import {Check,X} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useFacilityProfile} from "../../lib/facility-profile";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {serverMessage} from "../../lib/clinical/server-message";
import {uuidV4} from "../../lib/uuid";
import {nursingCall} from "../../lib/nursing/client";
import {commandIds,directedTaskRequest,isId,refusal,type DirectedForm} from "../../lib/nursing/task-direction";
import {facilityInputToIso} from "../dashboards/kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import s from "./nurse-new-task.module.css";

type Json=Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:"";
const rows=(v:unknown):Json[]=>Array.isArray(v)?v.filter((x):x is Json=>!!x&&typeof x==="object"):[];
const WARD_KEY="medicuria.nurse.ward";

export const NEW_TASK_TEXT={
 en:{title:"New task",patient:"Patient",what:"What to do",to:"Give to",due:"Due",kind:"Kind of task",choose:"Choose",cancel:"Cancel",save:"Save",
  bed:"Bed",noWard:"Choose your ward on Inpatients first: the patients of that ward are listed here.",noBeds:"No patient holds a bed on your ward.",
  bedsDown:"The ward's beds could not be read. Try again later.",staffDown:"The staff list could not be read. Try again later.",
  noPolicy:"Tasks cannot be given yet: the hospital has no active task category. An administrator sets this up.",policyDown:"The task categories could not be read. Try again later.",
  needPatient:"Choose the patient",needWhat:"Write what to do",needTo:"Choose who does it",needDue:"Enter when it is due",needKind:"Choose the kind of task",
  saving:"Saving…",saved:"Task saved and given to {n}.",refused:"Not saved: "},
 fr:{title:"Nouvelle tâche",patient:"Patient",what:"À faire",to:"Confier à",due:"Échéance",kind:"Type de tâche",choose:"Choisir",cancel:"Annuler",save:"Enregistrer",
  bed:"Lit",noWard:"Choisissez d’abord votre service dans Hospitalisés : ses patients sont listés ici.",noBeds:"Aucun patient n’occupe de lit dans votre service.",
  bedsDown:"Les lits du service n’ont pas pu être lus. Réessayez plus tard.",staffDown:"La liste du personnel n’a pas pu être lue. Réessayez plus tard.",
  noPolicy:"Impossible de confier une tâche : l’hôpital n’a pas de type de tâche actif. Un administrateur le configure.",policyDown:"Les types de tâche n’ont pas pu être lus. Réessayez plus tard.",
  needPatient:"Choisissez le patient",needWhat:"Écrivez ce qu’il faut faire",needTo:"Choisissez qui le fait",needDue:"Indiquez l’échéance",needKind:"Choisissez le type de tâche",
  saving:"Enregistrement…",saved:"Tâche enregistrée et confiée à {n}.",refused:"Non enregistré : "},
} as const;

export function NurseNewTask({onClose,onSaved}:{onClose:()=>void;onSaved:(message:string)=>void}){
 const [lang]=useShellLanguage();const t=NEW_TASK_TEXT[lang];
 const profile=useFacilityProfile();
 const staff=useStaffDirectory();
 const cmds=useRef(commandIds(uuidV4)).current;
 const [ward,setWard]=useState("");
 useEffect(()=>{try{const w=window.localStorage.getItem(WARD_KEY)??"";if(isId(w))setWard(w.toLowerCase());}catch{/* no storage */}},[]);
 const [beds,setBeds]=useState<{rows:{bed:string;patientId:string;encounterId:string}[]|null;failed:boolean}>({rows:null,failed:false});
 useEffect(()=>{
  let live=true;setBeds({rows:null,failed:false});
  if(!isId(ward))return;
  void (async()=>{
   try{
    const r=await fetch("/api/beds/proxy/board/"+encodeURIComponent(ward),{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error"});
    const body=r.ok?await r.json() as {beds?:unknown}:null;
    if(!live)return;
    if(!body||!Array.isArray(body.beds)){setBeds({rows:null,failed:true});return;}
    setBeds({failed:false,rows:rows(body.beds).filter(b=>isId(b.patientId)&&isId(b.encounterId)).map(b=>({bed:str(b.bed),patientId:str(b.patientId),encounterId:str(b.encounterId)}))});
   }catch{if(live)setBeds({rows:null,failed:true});}
  })();
  return()=>{live=false;};
 },[ward]);
 const [policies,setPolicies]=useState<{rows:Json[]|null;failed:boolean}>({rows:null,failed:false});
 useEffect(()=>{let live=true;
  void nursingCall("GET","policies").then(r=>{if(!live)return;const p=r.ok?r.data.policies:null;setPolicies(Array.isArray(p)?{rows:rows(p).filter(x=>x.status==="ACTIVE"),failed:false}:{rows:null,failed:true});});
  return()=>{live=false;};},[]);
 const who=usePatientIdentities((beds.rows??[]).map(r=>r.patientId));
 const [f,setF]=useState({encounter:"",what:"",to:"",due:"",policy:""});
 const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 const set=(k:keyof typeof f)=>(v:string)=>{setError("");setF(p=>({...p,[k]:v}));};
 const bed=(beds.rows??[]).find(r=>r.encounterId===f.encounter);
 const active=policies.rows??[];
 const policy=active.length===1?active[0]:active.find(p=>str(p.policyId)===f.policy);
 const people=staff.entries.filter(e=>e.userRef);
 const form:DirectedForm=useMemo(()=>({scope:"patient",ward,encounter:bed?.encounterId??"",patient:bed?.patientId??"",
  policy:policy?{categorySystem:str(policy.categorySystem),categoryCode:str(policy.categoryCode)}:null,
  categoryDisplay:f.what.trim().slice(0,200),description:f.what,instructions:"",priority:"ROUTINE",
  dueAt:f.due?facilityInputToIso(f.due,profile.timeZone||undefined):"",assignee:f.to}),[ward,bed,policy,f,profile.timeZone]);
 // The drawing's order of checks: patient, what to do, who, when.
 const check=()=>!bed?t.needPatient:!f.what.trim()?t.needWhat:!isId(f.to)?t.needTo:!f.due?t.needDue:!policy?(active.length>1?t.needKind:policies.failed?t.policyDown:t.noPolicy):"";
 const save=async()=>{
  const why=check();if(why){setError(why);return;}
  const req=directedTaskRequest(form);
  if(!req.ok){setError(req.missing.includes("description")?t.needWhat:req.missing.includes("dueAt")?t.needDue:t.needPatient);return;}
  setBusy(true);setError("");
  const r=await nursingCall("POST",req.route,{commandId:cmds.id("create",req),...req.body});
  setBusy(false);
  if(!r.ok){setError(t.refused+refusal(r.error,lang,serverMessage));return;}
  cmds.done("create",req);
  onSaved(t.saved.replace("{n}",staff.find(f.to)?.displayName??"—"));
 };
 const patientWhy=!isId(ward)?t.noWard:beds.failed?t.bedsDown:beds.rows&&!beds.rows.length?t.noBeds:"";
 const staffWhy=staff.phase==="failed"?t.staffDown:"";
 return <form className={s.form} aria-labelledby="nt-new-title" noValidate data-nurse-new-task="" onSubmit={e=>{e.preventDefault();void save();}}>
  <h3 id="nt-new-title" className={s.h3}>{t.title}</h3>
  <div className={s.fields}>
   <label className={s.label}>{t.patient}<select className={s.in} id="nt-new-patient" value={f.encounter} disabled={!!patientWhy} aria-describedby={patientWhy?"nt-new-patient-why":undefined} onChange={e=>set("encounter")(e.target.value)}>
    <option value="">{t.choose}</option>{(beds.rows??[]).map(r=><option key={r.encounterId} value={r.encounterId}>{patientLabel(who[r.patientId],lang)} · {t.bed} {r.bed}</option>)}</select>
    {patientWhy&&<span id="nt-new-patient-why" className={s.sr}>{patientWhy}</span>}</label>
   <label className={s.label}>{t.what}<input className={s.in} id="nt-new-what" autoComplete="off" maxLength={500} value={f.what} onChange={e=>set("what")(e.target.value)}/></label>
   <label className={s.label}>{t.to}<select className={s.in} id="nt-new-to" value={f.to} disabled={!!staffWhy} aria-describedby={staffWhy?"nt-new-to-why":undefined} onChange={e=>set("to")(e.target.value)}>
    <option value="">{t.choose}</option>{people.map(e=><option key={e.userRef!} value={e.userRef!}>{e.displayName}</option>)}</select>
    {staffWhy&&<span id="nt-new-to-why" className={s.sr}>{staffWhy}</span>}</label>
   <label className={s.label}>{t.due}<input className={s.in} id="nt-new-due" type="datetime-local" value={f.due} onChange={e=>set("due")(e.target.value)}/></label>
   {/* Not drawn: shown only when the hospital has more than one active task category (the command needs one). */}
   {active.length>1&&<label className={s.label}>{t.kind}<select className={s.in} id="nt-new-kind" value={f.policy} onChange={e=>set("policy")(e.target.value)}>
    <option value="">{t.choose}</option>{active.map(p=><option key={str(p.policyId)} value={str(p.policyId)}>{str(p.categoryDisplay)||str(p.categoryCode)}</option>)}</select></label>}
  </div>
  {error&&<p className={s.alert} role="alert" data-nurse-new-task-error="">{error}</p>}
  <div className={s.row}>
   <button type="button" className="button-secondary" onClick={onClose}><X aria-hidden="true"/>{t.cancel}</button>
   <button type="submit" className="button-primary" disabled={busy} aria-busy={busy||undefined}><Check aria-hidden="true"/>{busy?t.saving:t.save}</button>
  </div>
 </form>;
}
