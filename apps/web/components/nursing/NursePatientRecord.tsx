"use client";
/**
 * The nurse's unified Patient record (3-nurse.html, drawn Patient record with seven tabs), assembled from
 * the reads the nurse screens already use — nothing new is invented here:
 *  - Summary: the drawn cards Today (where, reason, blood group, warning score), Latest vital signs, Medicines, Orders and samples, then the
 *    checks due today. The blood group is the one the blood bank verified, in the words of the doctor's card; a job that may not read it has no such line.
 *  - Vital signs: the longitudinal observations of the stay, grouped by taking time (the care chart's codes).
 *  - Medicines: the medication administration record (M09 MAR).
 *  - Orders and samples: the stay's nursing tasks and the laboratory orders of the patient.
 *  - Ward chart and Documents: the existing care-chart and clinical-documents screens, opened on this
 *    patient through the shared in-memory hand-over (never in the address).
 *  - Care plan: the stay's care plans with the title of their latest revision (as on Inpatients).
 * The patient and stay arrive as props from the nurse home (Inpatients "Patient record"); the route
 * wrapper below takes them from the shared patient context, like the vital-signs form.
 */
import {useBloodGroup} from "../../lib/blood-bank/use-blood-group";
import {groupWords} from "../../lib/blood-bank/blood-group-words.mjs";
import {DeceasedNote} from "../registry/DeathMark";
import {identityAge} from "../../lib/consultation/queue-row-words.mjs";
import {useEffect,useState} from "react";
import {BedMark} from "../ui/BedMark";
import {Activity,ClipboardList,FileText,HeartPulse,LayoutGrid,NotebookText,Pill,Stethoscope,TriangleAlert} from "lucide-react";
import {WordIcon} from "../ui/WordIcon";
import {useRouter} from "next/navigation";
import {takeActivePatient,handOffActivePatient} from "../../lib/patient-context/active-patient";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {bff} from "../../lib/clinical-bff";
import {nursingCall} from "../../lib/nursing/client";
import {medicationCall} from "../../lib/dose-administration/client";
import {stateLabel} from "../../lib/clinical/server-message";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../lib/allergies/allergy-reading.mjs";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {newsApplies} from "../../lib/triage-news.mjs";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {SOURCES,hasRows,parserFor,patientRef,readPhase,type TriageWaiting} from "../../lib/dashboards/nurse.mjs";
import {staffName} from "../notes/use-staff-names";
import {useWardStaff} from "./use-ward-staff";
import {OBSERVATION_CODES} from "../../lib/care-chart/care-chart.mjs";
import {ChartCard,ChartGrid,DrawnHead,listClass,kit} from "./NurseKit";
import {Dw3Page} from "./Dw3Page";
import {readWardChecks,ordersOf,listedChecks,WARD_ROUND_TEXT,type NursingCall,type Plan} from "./ward-round.mjs";
import {NurseCarePlanForm} from "./NurseCarePlanForm";
import {NursePatientDocuments,NursePatientPrintButtons} from "./NursePatientPrints";
import {VOID_STATES,lastScore,readCode,type Reading} from "./WardRound";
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
  tabs:"Patient record sections",years:"years",female:"Female",male:"Male",notRecorded:"Not recorded",allergy:"Allergy: {a}",noAllergy:"No known allergy",
  inFor:"In for",dueToday:"Checks due today",nothingDue:"Nothing listed for today.",planUnread:"The check list could not be read.",loading:"Loading…",failed:"This part could not be loaded. This does not mean there is nothing here.",
  when:"Time",by:"By",readings:"Readings",medicine:"Medicine",route:"Route",due:"Due",state:"State",orderOrSample:"Order or sample",sample:"Sample: {t}",latestVitals:"Latest vital signs",bloodGroup:"Blood group",today:"Today",where:"Where",score:"Warning score",triage:"Triage",noReadings:"No readings yet.",noMedicine:"No medicine is prescribed.",noOrder:"No order.",conscious:"Consciousness",problem:"Problem",review:"Review",
  recordVitals:"Record vital signs",wardRound:"Bedside",giveMedicines:"Give medicines",openCarePlan:"Open care plan",noPatient:"Choose the patient from Inpatients first.",backInpatients:"Inpatients",
  ordersWord:"Doctor's orders",noTitle:"No title written",newCarePlan:"New care plan"},
 fr:{title:"Dossier patient",summary:"Résumé",vitals:"Signes vitaux",medicines:"Médicaments",orders:"Prescriptions et prélèvements",chart:"Feuille du service",careplan:"Plan de soins",documents:"Documents",
  tabs:"Sections du dossier patient",years:"ans",female:"Féminin",male:"Masculin",notRecorded:"Non renseigné",allergy:"Allergie : {a}",noAllergy:"Aucune allergie connue",
  inFor:"Motif",dueToday:"Contrôles dus aujourd’hui",nothingDue:"Rien n’est listé pour aujourd’hui.",planUnread:"La liste des contrôles n’a pas pu être lue.",loading:"Chargement…",failed:"Cette partie n’a pas pu être chargée. Cela ne veut pas dire qu’il n’y a rien.",
  when:"Heure",by:"Par",readings:"Mesures",medicine:"Médicament",route:"Voie",due:"À faire",state:"État",orderOrSample:"Prescription ou prélèvement",sample:"Prélèvement : {t}",latestVitals:"Dernières constantes",bloodGroup:"Groupe sanguin",today:"Aujourd’hui",where:"Lieu",score:"Score d’alerte",triage:"Triage",noReadings:"Aucune mesure pour l’instant.",noMedicine:"Aucun médicament n’est prescrit.",noOrder:"Aucune prescription.",conscious:"Conscience",problem:"Problème",review:"Révision",
  recordVitals:"Noter les constantes",wardRound:"Au chevet",giveMedicines:"Donner les médicaments",openCarePlan:"Ouvrir le plan",noPatient:"Choisissez d’abord le patient dans Hospitalisés.",backInpatients:"Hospitalisés",
  ordersWord:"Prescriptions du médecin",noTitle:"Aucun titre écrit",newCarePlan:"Nouveau plan de soins"},
} as const;
type Tab="summary"|"vitals"|"medicines"|"orders"|"chart"|"careplan"|"documents";
const VITAL_CODES=["BODY_TEMPERATURE","BP_SYSTOLIC","BP_DIASTOLIC","HEART_RATE","RESPIRATORY_RATE","SPO2_ROOM_AIR","SPO2_ON_OXYGEN","CONSCIOUSNESS_AVPU","PAIN_SCORE"] as const;

/** partial: some of the readings could not be read, so the list may be incomplete. */
type ReadState={phase:"loading"|"ready"|"failed";rows:Json[];partial?:boolean};
const LOADING:ReadState={phase:"loading",rows:[]};
const FAIL:ReadState={phase:"failed",rows:[]};

/** One inpatient as the nurse sees them: allergies, latest readings, triage, tasks and doses. It only reads; its forms have their own components. */
export function NursePatientRecord({patientId,encounterId,backHref}:{patientId:string;encounterId:string;backHref?:string}){
 useFacilityProfile();
 const [lang]=useShellLanguage();const L:Lang=lang==="fr"?"fr":"en";const t=PATIENT_RECORD_TEXT[L];
 const w=WARD_ROUND_TEXT[L] as Record<string,string>;
 const pid=patientId.toLowerCase(),enc=encounterId.toLowerCase();
 const who=usePatientIdentities([pid])[pid];
 const allergy=usePatientAllergyStatus(pid,L),blood=useBloodGroup(pid);
 const [tab,setTab]=useState<Tab>("summary");
 const [plan,setPlan]=useState<Plan|null>(null);
 const [vitals,setVitals]=useState<ReadState>(LOADING);
 const [meds,setMeds]=useState<ReadState>(LOADING);
 const [tasks,setTasks]=useState<ReadState>(LOADING);
 const [lab,setLab]=useState<ReadState>(LOADING);
 const [showDocPlan,setShowDocPlan]=useState(false);
 const [where,setWhere]=useState("");
 // The warning score (NEWS2) of the last complete set of vital signs; null shows a dash.
 const [score,setScore]=useState<number|null>(null);
 const [waiting,setWaiting]=useState<TriageWaiting|null>(null);
 const staff=useWardStaff();
 const summary=tab==="summary";
 // Where the patient lies (the stay's bed), and whether they still wait for triage: only then is the drawn Triage button shown.
 useEffect(()=>{let live=true;
  void bff<{patientId?:string;ward?:string;bed?:string}>("beds","GET","placement/"+enc).then(async r=>{
   if(live&&r.ok&&r.data?.patientId?.toLowerCase()===pid)setWhere([str(r.data.ward),str(r.data.bed)].filter(Boolean).join(" · "));
   // Admitted, but no bed is free yet: nursing goes on, and the place says so.
   else if(live&&!r.ok&&r.status===404){const q=await bff<{items?:{encounterId?:string}[]}>("beds","GET","admission-requests");if(live&&q.ok&&q.data?.items?.some(x=>x.encounterId?.toLowerCase()===enc.toLowerCase()))setWhere("waiting-for-bed");}});
  void (async()=>{try{
   const r=await fetch(SOURCES.triageQueue.url,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
   const q=readPhase(r.status,await r.json().catch(()=>null),parserFor("triageQueue"));
   if(live&&hasRows(q))setWaiting(((q.rows??[]) as TriageWaiting[]).find(x=>x.patientId===pid)??null);
  }catch{/* the queue could not be read: no Triage button is offered */}})();
  return()=>{live=false;};},[pid,enc]);
 useEffect(()=>{let live=true;void readWardChecks(nursingCall as unknown as NursingCall,enc).then(p=>{if(live)setPlan(p);});return()=>{live=false;};},[enc]);
 useEffect(()=>{if(tab!=="vitals"&&!summary)return;let live=true;setVitals(LOADING);setScore(null);
  void (async()=>{
   // Every page of every code is read (oldest first), so the newest set is really the latest one.
   const reads=await Promise.all(VITAL_CODES.map(code=>readCode(pid,enc,code,()=>live)));
   if(!live)return;
   const found=reads.flatMap(r=>r??[]),partial=reads.some(r=>r===null);
   if(partial&&!found.length){setVitals(FAIL);return;}
   const byTime=new Map<string,Reading[]>();
   for(const r of found)byTime.set(r.measuredAt,[...(byTime.get(r.measuredAt)??[]),r]);
   setScore(partial?null:lastScore(found)?.total??null);
   setVitals({phase:"ready",partial,rows:[...byTime.entries()].sort((a,b)=>Date.parse(b[0])-Date.parse(a[0])).slice(0,20).map(([at,items])=>({at,items}))});})();
  return()=>{live=false;};},[tab,summary,pid,enc]);
 useEffect(()=>{if(tab!=="medicines"&&!summary)return;let live=true;setMeds(LOADING);
  void medicationCall<{doses?:unknown}>("GET","mar/"+pid).then(r=>{
   if(!live)return;const rows=r.ok&&Array.isArray(r.data.doses)?r.data.doses.filter((x):x is Json=>!!x&&typeof x==="object"):null;
   setMeds(rows?{phase:"ready",rows}:FAIL);});
  return()=>{live=false;};},[tab,summary,pid]);
 useEffect(()=>{if(tab!=="orders"&&!summary)return;let live=true;setTasks(LOADING);setLab(LOADING);
  void nursingCall("GET","encounters/"+enc+"/tasks",undefined,"limit=100").then(r=>{
   if(!live)return;const rows=r.ok&&Array.isArray(r.data.tasks)?r.data.tasks.filter((x):x is Json=>!!x&&typeof x==="object"&&str(x.patientId).toLowerCase()===pid):null;
   setTasks(rows?{phase:"ready",rows}:FAIL);});
  void bff<{orders?:unknown}>("lab","GET","patients/"+pid+"/orders").then(r=>{
   if(!live)return;const rows=r.ok&&Array.isArray(r.data.orders)?r.data.orders.filter((x):x is Json=>!!x&&typeof x==="object"):null;
   setLab(rows?{phase:"ready",rows}:FAIL);});
  return()=>{live=false;};},[tab,summary,pid,enc]);
 // The Care-plan tab is NurseCarePlanForm (its own list, detail and commands), so no read is kept here.
 const openTab=(next:Tab)=>{
  if(next==="chart")handOffActivePatient({patient:pid,encounter:enc,target:"M06-S04"});
  if(next==="documents")handOffActivePatient({patient:pid,encounter:enc,target:"M31-S04"});
  setTab(next);window.scrollTo(0,0);
 };
 const name=who?.name??(who?.loading?"…":t.notRecorded);
 const demo=[who?.sex?(/^f/i.test(who.sex)?t.female:t.male):"",identityAge(who,L),UUID.test(pid)?patientRef(pid):""].filter(Boolean).join(" · ");
 const ready=plan?.phase==="ready"?plan:null;
 const due=[...listedChecks(plan).values()];
 const vitLabel=(code:string)=>{const c=OBSERVATION_CODES.find(x=>x.code===code);return code==="CONSCIOUSNESS_AVPU"?t.conscious:c?(L==="fr"?c.fr:c.en):code;};
 const failedLine=(r:ReadState)=>r.phase==="failed"||r.partial?<p className={s.g} role="alert">{t.failed}</p>:null;
 // The drawn tables, shared by their own tab and the Summary. A part that failed says so; it is never shown as "nothing recorded".
 const itemsOf=(r:Json)=>(Array.isArray(r.items)?r.items.map(obj):[]);
 const vitalsTable=(rows:Json[])=>{
  if(vitals.phase==="failed")return failedLine(vitals);
  if(vitals.phase==="loading")return <p className={s.g} role="status">{t.loading}</p>;
  if(!rows.length)return failedLine(vitals)??<p className={s.g}>{t.noReadings}</p>;
  return <>{failedLine(vitals)}<div className="list-rows-wrap"><table className={listClass}><thead><tr><th scope="col"><WordIcon words={t.when}/>{t.when}</th><th scope="col"><WordIcon words={t.by}/>{t.by}</th><th scope="col"><WordIcon words={t.readings}/>{t.readings}</th></tr></thead>
   <tbody>{rows.map((r,i)=>{const authors=[...new Set(itemsOf(r).map(x=>str(x.author)).filter(Boolean))];return <tr key={i}><td data-time="" data-label={t.when}>{str(r.at)?showTime(str(r.at)):"—"}</td>
    <td data-label={t.by}>{authors.map(a=>staffName(staff,a,L)).join(", ")||"—"}</td>
    <td data-label={t.readings}>{itemsOf(r).map(x=>vitLabel(str(x.code))+" "+(str(x.code)==="CONSCIOUSNESS_AVPU"?w["opt_"+str(x.value)]??str(x.value):str(x.value)+(str(x.unit)?" "+str(x.unit):""))+(VOID_STATES.includes(str(x.status))?" ("+stateLabel(str(x.status),L)+")":"")).join(" · ")||"—"}</td></tr>;})}</tbody></table></div></>;
 };
 const medicinesTable=()=>{
  if(meds.phase==="failed")return failedLine(meds);
  if(meds.phase==="loading")return <p className={s.g} role="status">{t.loading}</p>;
  if(!meds.rows.length)return <p className={s.g}>{t.noMedicine}</p>;
  return <div className="list-rows-wrap"><table className={listClass}><thead><tr><th scope="col"><WordIcon words={t.medicine}/>{t.medicine}</th><th scope="col"><WordIcon words={t.route}/>{t.route}</th><th scope="col"><WordIcon words={t.due}/>{t.due}</th><th scope="col"><WordIcon words={t.state}/>{t.state}</th></tr></thead>
   <tbody>{meds.rows.map((r,i)=><tr key={i}><td data-label={t.medicine}><b>{str(r.medicationDisplay)||"—"}</b><small className={s.small}>{[str(r.doseValue),str(r.unit).split(" | ").pop()].filter(Boolean).join(" ")||"—"}</small></td>
    <td data-label={t.route}>{str(r.route).split(" | ").pop()||"—"}</td>
    <td data-time="" data-label={t.due}>{str(r.scheduledAt)?showTime(str(r.scheduledAt)):"—"}</td>
    <td data-label={t.state}>{stateLabel(str(r.status),L)}</td></tr>)}</tbody></table></div>;
 };
 const ordersTable=()=>{
  if(tasks.phase==="loading"||lab.phase==="loading")return <p className={s.g} role="status">{t.loading}</p>;
  const failedPart=failedLine(tasks)??failedLine(lab);
  if(!tasks.rows.length&&!lab.rows.length)return failedPart??<p className={s.g}>{t.noOrder}</p>;
  return <>{failedPart}<div className="list-rows-wrap"><table className={listClass}><thead><tr><th scope="col"><WordIcon words={t.orderOrSample}/>{t.orderOrSample}</th><th scope="col"><WordIcon words={t.by}/>{t.by}</th><th scope="col"><WordIcon words={t.state}/>{t.state}</th></tr></thead>
   <tbody>
    {tasks.rows.map((r,i)=><tr key={"t"+(str(r.taskId)||i)}><td data-label={t.orderOrSample}><b>{str(r.description)||str(r.categoryDisplay)||"—"}</b>{str(r.dueAt)?<small className={s.small}>{t.due+" "+showTime(str(r.dueAt))}</small>:null}</td>
     <td data-label={t.by}>—</td><td data-label={t.state}>{stateLabel(str(r.status),L)}</td></tr>)}
    {lab.rows.map((r,i)=><tr key={"l"+(str(r.orderId)||i)}><td data-label={t.orderOrSample}><b>{t.sample.replace("{t}",(Array.isArray(r.testCodes)?r.testCodes:[]).map(str).join(", ")||"—")}</b></td>
     <td data-label={t.by}>{str(r.orderingClinicianId)?staffName(staff,str(r.orderingClinicianId),L):"—"}</td><td data-label={t.state}>{stateLabel(str(r.status),L)}</td></tr>)}
   </tbody></table></div></>;
 };
 const tabs:[Tab,string,typeof Activity][]=[["summary",t.summary,LayoutGrid],["vitals",t.vitals,HeartPulse],["medicines",t.medicines,Pill],["orders",t.orders,ClipboardList],["chart",t.chart,Activity],["careplan",t.careplan,NotebookText],["documents",t.documents,FileText]];
 return <Dw3Page className={kit.page+" "+s.page} data-nurse-patient-record="" data-patient-id={pid}>
  <DrawnHead icon={LayoutGrid} title={t.title} sub={[name,demo].filter(Boolean).join(" · ")}>
   {backHref?<a className={"button-secondary "+s.btn} href={backHref}>{t.backInpatients}</a>:null}
  </DrawnHead>
  <DeceasedNote patient={pid} lang={L}/>
  <section className={s.card} aria-label={name} data-nurse-record-banner="">
   <b className={s.who}>{name}</b>
   {demo?<div className={s.g}>{demo}</div>:null}
   {allergy.status==="present"?<div className={s.pill+" "+s.mt8} data-tone="urg"><TriangleAlert aria-hidden="true"/>{t.allergy.replace("{a}",allergy.summary)}</div>
    :allergy.status==="none"?<div className={s.pill+" "+s.mt8} data-tone="ok">{t.noAllergy}</div>
    :<div className={s.pill+" "+s.mt8} data-tone="warn"><TriangleAlert aria-hidden="true"/>{allergyGapWords(allergy.why,L)}</div>}
   <div className={s.row}>
    {waiting&&<PatientTaskLink screen="M03-S03" patient={pid} encounter={enc} triageCase={waiting.caseId} className={"button-primary "+s.btn}><Stethoscope aria-hidden="true"/>{t.triage}</PatientTaskLink>}
    <PatientTaskLink screen="M06-S01" patient={pid} encounter={enc} className={"button-secondary "+s.btn}><HeartPulse aria-hidden="true"/>{t.recordVitals}</PatientTaskLink>
    <PatientTaskLink screen="M09-S01" patient={pid} encounter={enc} className={"button-secondary "+s.btn}><Pill aria-hidden="true"/>{t.giveMedicines}</PatientTaskLink>
    <PatientTaskLink screen="M04-S08" patient={pid} encounter={enc} className={"button-secondary "+s.btn}><ClipboardList aria-hidden="true"/>{t.wardRound}</PatientTaskLink>
    <NursePatientPrintButtons patientId={pid} encounterId={enc}/>
   </div>
  </section>
  <div className={d2.lineTabs} role="tablist" aria-label={t.tabs}>
   {tabs.map(([k,label,Icon])=><button key={k} id={"npr-tab-"+k} type="button" role="tab" aria-selected={tab===k} aria-controls="npr-panel" className={d2.lineTab} onClick={()=>openTab(k)}><Icon aria-hidden="true"/>{label}</button>)}
  </div>
  <section id="npr-panel" role="tabpanel" aria-labelledby={"npr-tab-"+tab} data-nurse-record-panel={tab}>
   {summary&&<>
    <ChartGrid data-nurse-record-summary="">
     <ChartCard title={t.today}><dl className="cx-kv"><dt>{t.where}</dt><dd>{where==="waiting-for-bed"?(lang==="fr"?"En attente d’un lit":"Waiting for a bed"):where?<><BedMark/>{where}</>:"—"}</dd>
      <dt>{t.inFor}</dt><dd>{plan===null?"…":ready?(ready.admissionReason??"—"):<span className={s.g}>{t.planUnread}</span>}</dd>
      {blood.phase!=="denied"&&<><dt>{t.bloodGroup}</dt><dd data-blood-group={blood.phase==="ready"?blood.value.kind:blood.phase}>{groupWords(blood,L).text}</dd></>}<dt>{t.score}</dt><dd>{score!==null&&newsApplies(who)?score:"—"}</dd></dl></ChartCard>
     <ChartCard title={t.latestVitals}>{vitalsTable(vitals.rows.slice(0,1))}</ChartCard>
     <ChartCard title={t.medicines}>{medicinesTable()}</ChartCard>
     <ChartCard title={t.orders}>{ordersTable()}</ChartCard>
    </ChartGrid>
    <div className={s.card}>
     <h2 className={s.h2}>{t.dueToday}</h2>
     {plan===null?<p className={s.g} role="status">{t.loading}</p>:!ready?<p className={s.g} role="alert">{t.planUnread}</p>
      :!due.length?<p className={s.g}>{t.nothingDue}</p>
      :<ul className={s.g}>{due.map((c,i)=><li key={i}>{w["check_"+c.kind]??c.kind}{c.dueAt?" · "+showTime(c.dueAt):""}{c.reason?" · "+c.reason:""}</li>)}</ul>}
     {ready&&ordersOf(plan).length?<p><b>{t.ordersWord}:</b> {ordersOf(plan).map(o=>o.reason??w["check_"+o.kind]).filter(Boolean).join(" · ")}</p>:null}
    </div>
   </>}
   {tab==="vitals"&&<div className={s.card}><h2 className={s.h2}><HeartPulse aria-hidden="true"/>{t.vitals}</h2>{vitalsTable(vitals.rows)}</div>}
   {tab==="medicines"&&<div className={s.card}><h2 className={s.h2}><Pill aria-hidden="true"/>{t.medicines}</h2>{medicinesTable()}</div>}
   {tab==="orders"&&<div className={s.card}><h2 className={s.h2}><ClipboardList aria-hidden="true"/>{t.orders}</h2>{ordersTable()}</div>}
   {tab==="chart"&&<PatientCareChart/>}
   {tab==="careplan"&&<div className={s.card}>
    <NurseCarePlanForm patientId={pid} encounterId={enc}/>
   </div>}
   {tab==="documents"&&<div>
    <div className={s.row}><button type="button" className={"button-primary "+s.btn} aria-expanded={showDocPlan} onClick={()=>setShowDocPlan(v=>!v)} data-nurse-doc-new-care-plan=""><NotebookText aria-hidden="true"/>{t.newCarePlan}</button></div>
    {showDocPlan&&<div className={s.card}><NurseCarePlanForm patientId={pid} encounterId={enc}/></div>}
    <NursePatientDocuments patientId={pid} encounterId={enc}/>
    <ClinicalDocuments role="nurse"/>
   </div>}
  </section>
 </Dw3Page>;
}

/** The record for the patient handed over from Inpatients/Patients; without one it says so. */
export function NursePatientRecordRoute(){
 const [lang]=useShellLanguage();const L:Lang=lang==="fr"?"fr":"en";const t=PATIENT_RECORD_TEXT[L];
 const router=useRouter();
 const [who,setWho]=useState<{patient:string;encounter:string}|null|undefined>(undefined);
 useEffect(()=>{const a=takeActivePatient();setWho(a&&UUID.test(a.patient)&&UUID.test(a.encounter)?{patient:a.patient.toLowerCase(),encounter:a.encounter.toLowerCase()}:null);},[]);
 if(who===undefined)return null;
 if(who===null)return <Dw3Page className={kit.page+" "+s.page} data-nurse-patient-record="none">
  <DrawnHead icon={LayoutGrid} title={t.title}/>
  <section className={s.card}><p className={s.g} role="status">{t.noPatient}</p>
   <div className={s.end}><button type="button" className={"button-primary "+s.btn} onClick={()=>router.push("/workforce/nurse?view=inpatients")}>{t.backInpatients}</button></div></section>
 </Dw3Page>;
 return <NursePatientRecord patientId={who.patient} encounterId={who.encounter}/>;
}
export default NursePatientRecord;
