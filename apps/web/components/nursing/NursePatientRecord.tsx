"use client";
/**
 * The nurse's unified Patient record (3-nurse.html, drawn Patient record with seven tabs), assembled from
 * the reads the nurse screens already use — nothing new is invented here:
 *  - Summary: identity and allergy, the ward-round plan of the stay (admission reason, checks due).
 *  - Vital signs: the longitudinal observations of the stay, grouped by taking time (the care chart's codes).
 *  - Medicines: the medication administration record (M09 MAR).
 *  - Orders and samples: the stay's nursing tasks and the laboratory orders of the patient.
 *  - Ward chart and Documents: the existing care-chart and clinical-documents screens, opened on this
 *    patient through the shared in-memory hand-over (never in the address).
 *  - Care plan: the stay's care plans with the title of their latest revision (as on Inpatients).
 * The patient and stay arrive as props from the nurse home (Inpatients "Patient record"); the route
 * wrapper below takes them from the shared patient context, like the vital-signs form.
 */
import {useEffect,useState} from "react";
import {Activity,ClipboardList,FileText,HeartPulse,LayoutGrid,NotebookText,Pill,TestTube,TriangleAlert} from "lucide-react";
import {useRouter} from "next/navigation";
import {takeActivePatient,handOffActivePatient} from "../../lib/patient-context/active-patient";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {bff} from "../../lib/clinical-bff";
import {nursingCall} from "../../lib/nursing/client";
import {medicationCall} from "../../lib/dose-administration/client";
import {stateLabel} from "../../lib/clinical/server-message";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {patientRef} from "../../lib/dashboards/nurse.mjs";
import {OBSERVATION_CODES} from "../../lib/care-chart/care-chart.mjs";
import {DrawnHead,listClass,drawnStyles} from "./NursePage";
import {readWardChecks,ordersOf,listedChecks,WARD_ROUND_TEXT,type NursingCall,type Plan} from "./ward-round.mjs";
import ClinicalDocuments from "../clinical-documents/ClinicalDocuments";
import PatientCareChart from "../care-chart/PatientCareChart";
import d2 from "./nurse-drawn-2.module.css";
import s from "./nurse-triage.module.css";

type Lang="en"|"fr";
type Json=Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:"";
const obj=(v:unknown):Json=>v&&typeof v==="object"&&!Array.isArray(v)?v as Json:{};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const PATIENT_RECORD_TEXT={
 en:{title:"Patient record",summary:"Summary",vitals:"Vital signs",medicines:"Medicines",orders:"Orders and samples",chart:"Ward chart",careplan:"Care plan",documents:"Documents",
  tabs:"Patient record sections",years:"years",female:"Female",male:"Male",notRecorded:"Not recorded",allergy:"Allergy: {a}",noAllergy:"No known allergy",allergyUnknown:"Allergies not checked yet",
  inFor:"In for",dueToday:"Checks due today",nothingDue:"Nothing listed for today.",planUnread:"The check list could not be read.",loading:"Loading…",failed:"This part could not be loaded. This does not mean there is nothing here.",
  when:"When",readings:"Readings",medicine:"Medicine",dose:"Dose",route:"Route",due:"Due",state:"State",task:"Task",tests:"Tests",problem:"Problem",review:"Review",
  none:"Nothing recorded yet.",recordVitals:"Record vital signs",wardRound:"Ward round",giveMedicines:"Medicines",openCarePlan:"Open care plan",noPatient:"Choose the patient from Inpatients first.",backInpatients:"Inpatients",
  ordersWord:"Doctor's orders",noTitle:"No title written"},
 fr:{title:"Dossier patient",summary:"Résumé",vitals:"Signes vitaux",medicines:"Médicaments",orders:"Prescriptions et prélèvements",chart:"Feuille de service",careplan:"Plan de soins",documents:"Documents",
  tabs:"Sections du dossier patient",years:"ans",female:"Femme",male:"Homme",notRecorded:"Non renseigné",allergy:"Allergie : {a}",noAllergy:"Aucune allergie connue",allergyUnknown:"Allergies pas encore vérifiées",
  inFor:"Motif",dueToday:"Contrôles dus aujourd’hui",nothingDue:"Rien n’est listé pour aujourd’hui.",planUnread:"La liste des contrôles n’a pas pu être lue.",loading:"Chargement…",failed:"Cette partie n’a pas pu être chargée. Cela ne veut pas dire qu’il n’y a rien.",
  when:"Heure",readings:"Mesures",medicine:"Médicament",dose:"Dose",route:"Voie",due:"À faire",state:"État",task:"Tâche",tests:"Examens",problem:"Problème",review:"Révision",
  none:"Rien n’est encore enregistré.",recordVitals:"Saisir les signes vitaux",wardRound:"Tour de salle",giveMedicines:"Médicaments",openCarePlan:"Ouvrir le plan",noPatient:"Choisissez d’abord le patient dans Hospitalisés.",backInpatients:"Hospitalisés",
  ordersWord:"Prescriptions du médecin",noTitle:"Aucun titre écrit"},
} as const;
type Tab="summary"|"vitals"|"medicines"|"orders"|"chart"|"careplan"|"documents";
const VITAL_CODES=["BODY_TEMPERATURE","BP_SYSTOLIC","BP_DIASTOLIC","HEART_RATE","RESPIRATORY_RATE","SPO2_ROOM_AIR","SPO2_ON_OXYGEN","CONSCIOUSNESS_AVPU","PAIN_SCORE"] as const;

type ReadState={phase:"loading"|"ready"|"failed";rows:Json[]};
const LOADING:ReadState={phase:"loading",rows:[]};
const FAIL:ReadState={phase:"failed",rows:[]};

export function NursePatientRecord({patientId,encounterId,backHref}:{patientId:string;encounterId:string;backHref?:string}){
 useFacilityProfile();
 const [lang]=useShellLanguage();const L:Lang=lang==="fr"?"fr":"en";const t=PATIENT_RECORD_TEXT[L];
 const w=WARD_ROUND_TEXT[L] as Record<string,string>;
 const pid=patientId.toLowerCase(),enc=encounterId.toLowerCase();
 const who=usePatientIdentities([pid])[pid];
 const allergy=usePatientAllergyStatus(pid,L);
 const [tab,setTab]=useState<Tab>("summary");
 const [plan,setPlan]=useState<Plan|null>(null);
 const [vitals,setVitals]=useState<ReadState>(LOADING);
 const [meds,setMeds]=useState<ReadState>(LOADING);
 const [tasks,setTasks]=useState<ReadState>(LOADING);
 const [lab,setLab]=useState<ReadState>(LOADING);
 const [plans,setPlans]=useState<ReadState>(LOADING);
 useEffect(()=>{let live=true;void readWardChecks(nursingCall as unknown as NursingCall,enc).then(p=>{if(live)setPlan(p);});return()=>{live=false;};},[enc]);
 useEffect(()=>{if(tab!=="vitals")return;let live=true;setVitals(LOADING);
  void (async()=>{const byTime=new Map<string,Json[]>();
   const reads=await Promise.all(VITAL_CODES.map(async code=>{
    try{const r=await fetch("/api/clinical/longitudinal/"+encodeURIComponent(pid)+"/"+encodeURIComponent(enc)+"/observations?code="+encodeURIComponent(code)+"&limit=100",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
     if(r.status!==200)return false;const j=await r.json() as {patientId?:string;encounterId?:string;data?:{observations?:unknown}};
     if(j.patientId!==pid||j.encounterId!==enc||!Array.isArray(j.data?.observations))return false;
     for(const row of j.data.observations.filter((x):x is Json=>!!x&&typeof x==="object")){
      const at=str(row.measuredAt);if(!at)continue;const list=byTime.get(at)??[];list.push(row);byTime.set(at,list);}return true;
    }catch{return false;}}));
   if(!live)return;
   if(reads.every(x=>!x)){setVitals(FAIL);return;}
   setVitals({phase:"ready",rows:[...byTime.entries()].sort((a,b)=>b[0].localeCompare(a[0])).slice(0,20).map(([at,items])=>({at,items}))});})();
  return()=>{live=false;};},[tab,pid,enc]);
 useEffect(()=>{if(tab!=="medicines")return;let live=true;setMeds(LOADING);
  void medicationCall<{doses?:unknown}>("GET","mar/"+pid).then(r=>{
   if(!live)return;const rows=r.ok&&Array.isArray(r.data.doses)?r.data.doses.filter((x):x is Json=>!!x&&typeof x==="object"):null;
   setMeds(rows?{phase:"ready",rows}:FAIL);});
  return()=>{live=false;};},[tab,pid]);
 useEffect(()=>{if(tab!=="orders")return;let live=true;setTasks(LOADING);setLab(LOADING);
  void nursingCall("GET","encounters/"+enc+"/tasks",undefined,"limit=100").then(r=>{
   if(!live)return;const rows=r.ok&&Array.isArray(r.data.tasks)?r.data.tasks.filter((x):x is Json=>!!x&&typeof x==="object"&&str(x.patientId).toLowerCase()===pid):null;
   setTasks(rows?{phase:"ready",rows}:FAIL);});
  void bff<{orders?:unknown}>("lab","GET","patients/"+pid+"/orders").then(r=>{
   if(!live)return;const rows=r.ok&&Array.isArray(r.data.orders)?r.data.orders.filter((x):x is Json=>!!x&&typeof x==="object"):null;
   setLab(rows?{phase:"ready",rows}:FAIL);});
  return()=>{live=false;};},[tab,pid,enc]);
 useEffect(()=>{if(tab!=="careplan")return;let live=true;setPlans(LOADING);
  void (async()=>{const list=await nursingCall("GET","encounters/"+enc+"/care-plans");
   if(!live)return;if(!list.ok||!Array.isArray(list.data.carePlans)){setPlans(FAIL);return;}
   const rows:Json[]=[];
   for(const p of (list.data.carePlans as Json[])){
    const detail=await nursingCall("GET","care-plans/"+str(p.planId).toLowerCase());
    const revs=detail.ok&&Array.isArray(detail.data.revisions)?detail.data.revisions.map(obj):[];
    const content=obj(revs[revs.length-1]?.content);
    rows.push({...p,_title:str(content.title),_reviewDate:typeof content.reviewDate==="string"?content.reviewDate:null});
   }
   if(live)setPlans({phase:"ready",rows});})();
  return()=>{live=false;};},[tab,enc]);
 const openTab=(next:Tab)=>{
  if(next==="chart")handOffActivePatient({patient:pid,encounter:enc,target:"M06-S04"});
  if(next==="documents")handOffActivePatient({patient:pid,encounter:enc,target:"M31-S04"});
  setTab(next);window.scrollTo(0,0);
 };
 const name=who?.name??(who?.loading?"…":t.notRecorded);
 const demo=[who?.sex?(/^f/i.test(who.sex)?t.female:t.male):"",who?.age!=null?who.age+" "+t.years:"",UUID.test(pid)?patientRef(pid):""].filter(Boolean).join(" · ");
 const ready=plan?.phase==="ready"?plan:null;
 const due=[...listedChecks(plan).values()];
 const vitLabel=(code:string)=>{const c=OBSERVATION_CODES.find(x=>x.code===code);return c?(L==="fr"?c.fr:c.en):code;};
 const failedLine=(r:ReadState)=>r.phase==="failed"?<p className={s.g} role="alert">{t.failed}</p>:null;
 const tabs:[Tab,string,typeof Activity][]=[["summary",t.summary,LayoutGrid],["vitals",t.vitals,HeartPulse],["medicines",t.medicines,Pill],["orders",t.orders,ClipboardList],["chart",t.chart,Activity],["careplan",t.careplan,NotebookText],["documents",t.documents,FileText]];
 return <div className={drawnStyles.page+" "+s.page} data-nurse-patient-record="" data-patient-id={pid}>
  <DrawnHead icon={LayoutGrid} title={t.title} sub={[name,demo].filter(Boolean).join(" · ")}>
   {backHref?<a className={"button-secondary "+s.btn} href={backHref}>{t.backInpatients}</a>:null}
  </DrawnHead>
  <section className={s.card} aria-label={name} data-nurse-record-banner="">
   <b className={s.who}>{name}</b>
   {demo?<div className={s.g}>{demo}</div>:null}
   {allergy.status==="present"?<div className={s.pill+" "+s.mt8} data-tone="urg"><TriangleAlert aria-hidden="true"/>{t.allergy.replace("{a}",allergy.summary)}</div>
    :allergy.status==="none"?<div className={s.pill+" "+s.mt8} data-tone="ok">{t.noAllergy}</div>
    :<div className={s.pill+" "+s.mt8} data-tone="warn">{t.allergyUnknown}</div>}
   <div className={s.row}>
    <PatientTaskLink screen="M06-S01" patient={pid} encounter={enc} className={"button-secondary "+s.btn}><HeartPulse aria-hidden="true"/>{t.recordVitals}</PatientTaskLink>
    <PatientTaskLink screen="M09-S01" patient={pid} encounter={enc} className={"button-secondary "+s.btn}><Pill aria-hidden="true"/>{t.giveMedicines}</PatientTaskLink>
    <PatientTaskLink screen="M04-S08" patient={pid} encounter={enc} className={"button-secondary "+s.btn}><ClipboardList aria-hidden="true"/>{t.wardRound}</PatientTaskLink>
   </div>
  </section>
  <div className={d2.lineTabs} role="tablist" aria-label={t.tabs}>
   {tabs.map(([k,label,Icon])=><button key={k} id={"npr-tab-"+k} type="button" role="tab" aria-selected={tab===k} aria-controls="npr-panel" className={d2.lineTab} onClick={()=>openTab(k)}><Icon aria-hidden="true"/>{label}</button>)}
  </div>
  <section id="npr-panel" role="tabpanel" aria-labelledby={"npr-tab-"+tab} data-nurse-record-panel={tab}>
   {tab==="summary"&&<div className={s.card}>
    <p><b>{t.inFor}:</b> {plan===null?"…":ready?(ready.admissionReason??"—"):<span className={s.g}>{t.planUnread}</span>}</p>
    <h2 className={s.h2}>{t.dueToday}</h2>
    {plan===null?<p className={s.g} role="status">{t.loading}</p>:!ready?<p className={s.g} role="alert">{t.planUnread}</p>
     :!due.length?<p className={s.g}>{t.nothingDue}</p>
     :<ul className={s.g}>{due.map((c,i)=><li key={i}>{w["check_"+c.kind]??c.kind}{c.dueAt?" · "+showTime(c.dueAt):""}{c.reason?" · "+c.reason:""}</li>)}</ul>}
    {ready&&ordersOf(plan).length?<p><b>{t.ordersWord}:</b> {ordersOf(plan).map(o=>o.reason??w["check_"+o.kind]).filter(Boolean).join(" · ")}</p>:null}
   </div>}
   {tab==="vitals"&&<div className={s.card}>
    {failedLine(vitals)}
    {vitals.phase==="loading"?<p className={s.g} role="status">{t.loading}</p>:vitals.phase==="ready"&&!vitals.rows.length?<p className={s.g}>{t.none}</p>
     :vitals.phase==="ready"?<div className="list-rows-wrap"><table className={listClass}><thead><tr><th scope="col">{t.when}</th><th scope="col">{t.readings}</th></tr></thead>
      <tbody>{vitals.rows.map((r,i)=><tr key={i}><td data-time="" data-label={t.when}>{str(r.at)?showTime(str(r.at)):"—"}</td>
       <td data-label={t.readings}>{(Array.isArray(r.items)?r.items.map(obj):[]).map(x=>vitLabel(str(x.code))+" "+str(x.value)+(str(x.unit)?" "+str(x.unit):"")).join(" · ")||"—"}</td></tr>)}</tbody></table></div>:null}
   </div>}
   {tab==="medicines"&&<div className={s.card}>
    {failedLine(meds)}
    {meds.phase==="loading"?<p className={s.g} role="status">{t.loading}</p>:meds.phase==="ready"&&!meds.rows.length?<p className={s.g}>{t.none}</p>
     :meds.phase==="ready"?<div className="list-rows-wrap"><table className={listClass}><thead><tr><th scope="col">{t.medicine}</th><th scope="col">{t.dose}</th><th scope="col">{t.route}</th><th scope="col">{t.due}</th><th scope="col">{t.state}</th></tr></thead>
      <tbody>{meds.rows.map((r,i)=><tr key={i}><td data-label={t.medicine}><b>{str(r.medicationDisplay)||"—"}</b></td>
       <td data-label={t.dose}>{[str(r.doseValue),str(r.unit).split(" | ").pop()].filter(Boolean).join(" ")||"—"}</td>
       <td data-label={t.route}>{str(r.route).split(" | ").pop()||"—"}</td>
       <td data-time="" data-label={t.due}>{str(r.scheduledAt)?showTime(str(r.scheduledAt)):"—"}</td>
       <td data-label={t.state}>{stateLabel(str(r.status),L)}</td></tr>)}</tbody></table></div>:null}
   </div>}
   {tab==="orders"&&<div className={s.card}>
    <h2 className={s.h2}>{t.task}</h2>
    {failedLine(tasks)}
    {tasks.phase==="loading"?<p className={s.g} role="status">{t.loading}</p>:tasks.phase==="ready"&&!tasks.rows.length?<p className={s.g}>{t.none}</p>
     :tasks.phase==="ready"?<div className="list-rows-wrap"><table className={listClass}><thead><tr><th scope="col">{t.task}</th><th scope="col">{t.due}</th><th scope="col">{t.state}</th></tr></thead>
      <tbody>{tasks.rows.map((r,i)=><tr key={str(r.taskId)||i}><td data-label={t.task}><b>{str(r.description)||str(r.categoryDisplay)||"—"}</b></td>
       <td data-time="" data-label={t.due}>{str(r.dueAt)?showTime(str(r.dueAt)):"—"}</td><td data-label={t.state}>{stateLabel(str(r.status),L)}</td></tr>)}</tbody></table></div>:null}
    <h2 className={s.h2}><TestTube aria-hidden="true"/> {t.orders}</h2>
    {failedLine(lab)}
    {lab.phase==="ready"&&lab.rows.length?<div className="list-rows-wrap"><table className={listClass}><thead><tr><th scope="col">{t.tests}</th><th scope="col">{t.state}</th></tr></thead>
     <tbody>{lab.rows.map((r,i)=><tr key={str(r.orderId)||i}><td data-label={t.tests}>{(Array.isArray(r.testCodes)?r.testCodes:[]).map(str).join(", ")||"—"}</td>
      <td data-label={t.state}>{stateLabel(str(r.status),L)}</td></tr>)}</tbody></table></div>:lab.phase==="ready"?<p className={s.g}>{t.none}</p>:null}
   </div>}
   {tab==="chart"&&<PatientCareChart/>}
   {tab==="careplan"&&<div className={s.card}>
    {failedLine(plans)}
    {plans.phase==="loading"?<p className={s.g} role="status">{t.loading}</p>:plans.phase==="ready"&&!plans.rows.length?<p className={s.g}>{t.none}</p>
     :plans.phase==="ready"?<div className="list-rows-wrap"><table className={listClass}><thead><tr><th scope="col">{t.problem}</th><th scope="col">{t.review}</th><th scope="col">{t.state}</th><th scope="col">{t.documents}</th></tr></thead>
      <tbody>{plans.rows.map((r,i)=><tr key={str(r.planId)||i}><td data-label={t.problem}><b>{str(r._title)||t.noTitle}</b></td>
       <td data-label={t.review}>{str(r._reviewDate)||"—"}</td><td data-label={t.state}>{stateLabel(str(r.status),L)}</td>
       <td data-action=""><PatientTaskLink screen="M10-S02" patient={pid} encounter={enc} className={"button-secondary "+s.btn}><NotebookText aria-hidden="true"/>{t.openCarePlan}</PatientTaskLink></td></tr>)}</tbody></table></div>:null}
   </div>}
   {tab==="documents"&&<ClinicalDocuments role="nurse"/>}
  </section>
 </div>;
}

/** The record for the patient handed over from Inpatients/Patients; without one it says so. */
export function NursePatientRecordRoute(){
 const [lang]=useShellLanguage();const L:Lang=lang==="fr"?"fr":"en";const t=PATIENT_RECORD_TEXT[L];
 const router=useRouter();
 const [who,setWho]=useState<{patient:string;encounter:string}|null|undefined>(undefined);
 useEffect(()=>{const a=takeActivePatient();setWho(a&&UUID.test(a.patient)&&UUID.test(a.encounter)?{patient:a.patient.toLowerCase(),encounter:a.encounter.toLowerCase()}:null);},[]);
 if(who===undefined)return null;
 if(who===null)return <div className={drawnStyles.page+" "+s.page} data-nurse-patient-record="none">
  <DrawnHead icon={LayoutGrid} title={t.title}/>
  <section className={s.card}><p className={s.g} role="status">{t.noPatient}</p>
   <div className={s.end}><button type="button" className={"button-primary "+s.btn} onClick={()=>router.push("/workforce/nurse?view=inpatients")}>{t.backInpatients}</button></div></section>
 </div>;
 return <NursePatientRecord patientId={who.patient} encounterId={who.encounter}/>;
}
export default NursePatientRecord;
