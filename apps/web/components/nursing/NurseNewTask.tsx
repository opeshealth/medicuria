"use client";
/**
 * Drawn "New task" (3-nurse.html, Tasks > New task): one card under the page head with Patient (optional), What to do, Give to, Instructions,
 * Due, How often (Once, every day, every week), First time (hour) and Number of times (when it repeats) and Priority, then Cancel and Assign.
 * No patient chosen gives a whole-ward task for the ward the nurse chose. The service repeats every 2 / 4 / 8 hours, twice a day
 * (V600), daily or weekly (V519). The markup is the drawing's form() with its own class names (.cx-form, .cx-fields, .in).
 *
 * Wiring (existing M10 directed-task command, V496, unchanged): POST encounters/{stay}/tasks through /api/nursing/proxy, built by
 * directedTaskRequest. Patient = a patient holding a bed on the nurse's ward (M04 bed board, the ward the nurse chose on her pages);
 * What to do = the task description; Give to = a colleague from the staff directory; Due = a facility-time date and time.
 * The command also needs a governed task category and a priority, which the drawing does not show: the hospital's one active task
 * policy is used, and "Kind of task" appears only when the hospital has several (CONFLICTS in FILES.md); the priority is the FHIR
 * default "routine". The server decides who may assign (nursing_task:assign); a refusal is said in words. One command id per intent,
 * so a retry after a lost answer is a replay, never a second task.
 */
import {DateInput} from "../ui/DateInput";
import {useEffect,useMemo,useRef,useState} from "react";
import {Check,X} from "lucide-react";
import {WordIcon} from "../ui/WordIcon";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useFacilityProfile} from "../../lib/facility-profile";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {serverMessage,refusedWith} from "../../lib/clinical/server-message";
import {uuidV4} from "../../lib/uuid";
import {nursingCall} from "../../lib/nursing/client";
import {sendSurely} from "../../lib/nursing/lost-reply.mjs";
import {commandIds,directedTaskRequest,isId,refusal,type DirectedForm} from "../../lib/nursing/task-direction";
import {facilityInputToIso,isoToFacilityInput} from "../dashboards/kit";
import {bff} from "../../lib/clinical-bff";
import {startWard} from "../../lib/nursing/my-ward";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";

type Json=Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:"";
const rows=(v:unknown):Json[]=>Array.isArray(v)?v.filter((x):x is Json=>!!x&&typeof x==="object"):[];
const WARD_KEY="medicuria.nurse.ward";

export const NEW_TASK_TEXT={
 en:{title:"New task",patient:"Patient",what:"What to do",to:"Give to",due:"Due",kind:"Kind of task",choose:"Choose",cancel:"Cancel",save:"Save",
  bed:"Bed",noWard:"Choose your ward on Inpatients first: the patients of that ward are listed here.",noBeds:"No patient holds a bed on your ward.",noWards:"No ward has been created yet. The ward manager or the hospital administrator adds the wards and their beds on the Bed board.",wardsDown:"The wards could not be read. Close and open again.",
  bedsDown:"The ward's beds could not be read. Try again later.",staffDown:"The staff list could not be read. Try again later.",
  noPolicy:"Tasks cannot be given yet: the hospital has no active task category. An administrator sets this up.",policyDown:"The task categories could not be read. Try again later.",
  needPatient:"Choose the patient",needWhat:"Write what to do",needTo:"Choose who does it",needDue:"Enter when it is due",needKind:"Choose the kind of task",
  answerLost:"The answer did not come back, so it is not known whether this task was saved. Press Save again: nothing is saved twice.",saving:"Saving…",saved:"Task saved and given to {n}.",refused:"Not saved: ",
   ins:"Instructions",patientOpt:"Patient (optional)",noPatient:"No patient (the whole ward)",often:"How often",once:"Once",daily:"Every day",weekly:"Every week",
   hour:"First time (hour)",times:"Number of times",priority:"Priority",routine:"Routine",urgent:"Urgent",repeatBad:"Choose how many times (2 to 366) and when it is due.",assign:"Assign",
   h2:"Every 2 hours",h4:"Every 4 hours",h8:"Every 8 hours",twice:"Twice a day"},
 fr:{title:"Nouvelle tâche",patient:"Patient",what:"À faire",to:"Attribuer à",due:"Échéance",kind:"Type de tâche",choose:"Choisir",cancel:"Annuler",save:"Enregistrer",
  bed:"Lit",noWard:"Choisissez d’abord votre service dans Hospitalisés : ses patients sont listés ici.",noBeds:"Aucun patient n’occupe de lit dans votre service.",noWards:"Aucun service n’est encore créé. Le responsable du service ou l’administrateur de l’hôpital ajoute les services et leurs lits sur le tableau des lits.",wardsDown:"Les services n’ont pas pu être lus. Fermez et rouvrez.",
  bedsDown:"Les lits du service n’ont pas pu être lus. Réessayez plus tard.",staffDown:"La liste du personnel n’a pas pu être lue. Réessayez plus tard.",
  noPolicy:"Impossible de confier une tâche : l’hôpital n’a pas de type de tâche actif. Un administrateur le configure.",policyDown:"Les types de tâche n’ont pas pu être lus. Réessayez plus tard.",
  needPatient:"Choisissez le patient",needWhat:"Écrivez ce qu’il faut faire",needTo:"Choisissez qui le fait",needDue:"Indiquez l’échéance",needKind:"Choisissez le type de tâche",
  answerLost:"La réponse n’est pas revenue : on ne sait pas si cette tâche est enregistrée. Appuyez de nouveau sur Enregistrer : rien n’est enregistré deux fois.",saving:"Enregistrement…",saved:"Tâche enregistrée et confiée à {n}.",refused:"Non enregistré : ",
   ins:"Consignes",patientOpt:"Patient (facultatif)",noPatient:"Aucun patient (tout le service)",often:"Fréquence",once:"Une fois",daily:"Chaque jour",weekly:"Chaque semaine",
   hour:"Première fois (heure)",times:"Nombre de fois",priority:"Priorité",routine:"Normal",urgent:"Urgente",repeatBad:"Choisissez le nombre de fois (2 à 366) et l’échéance.",assign:"Confier",
   h2:"Toutes les 2 heures",h4:"Toutes les 4 heures",h8:"Toutes les 8 heures",twice:"Deux fois par jour"},
} as const;

/** Kinds of task that a hospital saved with their code as the name. A name the hospital wrote itself is shown as it is. */
const KINDS:Record<string,{en:string;fr:string}>={HYGIENE_AND_COMFORT:{en:"Hygiene and comfort",fr:"Hygiène et confort"},MEDICATION_SUPPORT:{en:"Help with medicines",fr:"Aide aux médicaments"},
 MOBILISATION:{en:"Moving the patient",fr:"Mobilisation"},OBSERVATION_ROUND:{en:"Observation round",fr:"Tour de surveillance"},WOUND_CARE:{en:"Wound care",fr:"Soins de plaie"}};
const kindWords=(name:string,lang:"en"|"fr")=>KINDS[name]?.[lang]??name;
/** The next full hour in the hospital's time: the usual first proposal for "Due". It can be changed. */
const nextHour=(zone?:string)=>isoToFacilityInput(new Date(Math.floor(Date.now()/3600000+1)*3600000),zone);
/**
 * initialTo: the account of the colleague already chosen (Team & roster > Assign task). initialWard and initialEncounter: the patient of the row
 * that was pressed. The nurse in charge of the chosen patient now is chosen beforehand, when there is exactly one.
 */
export function NurseNewTask({onClose,onSaved,initialTo="",initialWard="",initialEncounter="",takeFocus=true}:{onClose:()=>void;onSaved:(message:string)=>void;initialTo?:string;initialWard?:string;initialEncounter?:string;/** False when the page opened the form by itself (its own address): nobody pressed New task, so the focus is not moved. */takeFocus?:boolean}){
 const [lang]=useShellLanguage();const t=NEW_TASK_TEXT[lang];
 const profile=useFacilityProfile();
 const staff=useStaffDirectory();
 const cmds=useRef(commandIds(uuidV4)).current;
 const [ward,setWard]=useState(isId(initialWard)?initialWard.toLowerCase():"");
 /** Why no ward could be chosen: none exists yet, or the list was not read. */
 const [wardGap,setWardGap]=useState<""|"noWards"|"wardsDown">("");
 useEffect(()=>{if(isId(initialWard))return;let live=true;
  // No ward given with the row: the ward the nurse's other pages show, so nobody is sent to Inpatients first to choose it.
  try{const w=window.localStorage.getItem(WARD_KEY)??"";if(isId(w)){setWard(w.toLowerCase());return;}}catch{/* no storage */}
  void bff<{wards?:unknown}>("beds","GET","occupancy").then(r=>{if(live)setWardGap(!r.ok?"wardsDown":rows(r.data?.wards).length?"":"noWards");if(live&&r.ok)setWard(w=>w||startWard(rows(r.data?.wards).filter(x=>isId(x.wardId)) as {wardId:string;occupied?:unknown}[]));});
  return()=>{live=false;};},[initialWard]);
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
 const [f,setF]=useState({encounter:"",what:"",ins:"",to:initialTo,due:nextHour(profile.timeZone||undefined),policy:"",pri:"ROUTINE",often:"ONCE",hour:"12",times:"3"});
 // The patient of the row is chosen as soon as the beds are read.
 useEffect(()=>{const row=(beds.rows??[]).find(r=>r.encounterId.toLowerCase()===initialEncounter.toLowerCase());if(row)setF(p=>p.encounter?p:{...p,encounter:row.encounterId});},[beds.rows,initialEncounter]);
 // The nurse in charge of the chosen patient now, as the bed service names them to anyone who may read beds (name only). Two nurses, or nobody known:
 // nobody is guessed. A nurse this form chose is changed with the patient; a nurse the person chose is never changed.
 const proposed=useRef("");
 useEffect(()=>{
  if(initialTo)return;
  let live=true;const was=proposed.current;proposed.current="";
  if(was)setF(p=>p.to===was?{...p,to:""}:p);
  if(isId(f.encounter))void bff<{nursesInCharge?:{staffId?:string}[]|null}>("beds","GET","placement/"+f.encounter.toLowerCase()).then(r=>{
   if(!live||!r.ok||!Array.isArray(r.data?.nursesInCharge))return;
   const pick=r.data.nursesInCharge.map(n=>str(n?.staffId)).filter(isId);
   if(pick.length===1)setF(p=>{if(p.to)return p;proposed.current=pick[0];return {...p,to:pick[0]};});
  });
  return()=>{live=false;};
 },[f.encounter,initialTo]);
 // After a press on New task the form is ready to write: patient, nurse and time are there; what to do is the one thing to say.
 // A form that came with the page appears late, when the person may already be moving with the keyboard: it leaves the focus alone.
 useEffect(()=>{if(takeFocus)document.getElementById("nt-new-what")?.focus();},[takeFocus]);
 const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 const set=(k:keyof typeof f)=>(v:string)=>{setError("");setF(p=>({...p,[k]:v}));};
 const bed=(beds.rows??[]).find(r=>r.encounterId===f.encounter);
 const active=policies.rows??[];
 const policy=active.length===1?active[0]:active.find(p=>str(p.policyId)===f.policy);
 const people=staff.entries.filter(e=>e.userRef);
 // A repeating task: its first time is the due date at the chosen hour; the service makes the next one each time one is done or skipped.
 const repeats=f.often!=="ONCE",total=Number(f.times);
 const dueIso=f.due?facilityInputToIso(repeats?f.due.slice(0,10)+"T"+f.hour+":00":f.due,profile.timeZone||undefined):"";
 // No patient chosen: a whole-ward task for the ward the nurse chose (the drawn "Patient (optional)").
 const form:DirectedForm=useMemo(()=>({scope:bed?"patient":"ward",ward,encounter:bed?.encounterId??"",patient:bed?.patientId??"",
  policy:policy?{categorySystem:str(policy.categorySystem),categoryCode:str(policy.categoryCode)}:null,
  categoryDisplay:f.what.trim().slice(0,200),description:f.what,instructions:f.ins,priority:f.pri,
  dueAt:dueIso,assignee:f.to,...(repeats?{repeatInterval:f.often,repeatTotal:total}:{})}),[ward,bed,policy,f,dueIso,repeats,total]);
 // The drawing's order of checks: what to do, who, when (the patient is optional).
 const check=()=>!isId(ward)&&!bed?t[wardGap||"noWard"]:!f.what.trim()?t.needWhat:!isId(f.to)?t.needTo:!f.due?t.needDue:repeats&&!(Number.isInteger(total)&&total>=2&&total<=366)?t.repeatBad:!policy?(active.length>1?t.needKind:policies.failed?t.policyDown:t.noPolicy):"";
 const save=async()=>{
  const why=check();if(why){setError(why);return;}
  const req=directedTaskRequest(form);
  if(!req.ok){setError(req.missing.includes("description")?t.needWhat:req.missing.includes("dueAt")?t.needDue:req.missing.includes("repeatTotal")?t.repeatBad:t.needPatient);return;}
  setBusy(true);setError("");
  // The same command is repeated after a lost answer: the service answers with the task it saved the first time.
  const r=await sendSurely(()=>nursingCall("POST",req.route,{commandId:cmds.id("create",req),...req.body}));
  setBusy(false);
  if(!r.ok&&r.error==="answer_lost"){setError(t.answerLost);return;}
  if(!r.ok){setError(refusedWith(t.refused,r.error,refusal(r.error,lang,serverMessage)));return;}
  cmds.done("create",req);
  onSaved(t.saved.replace("{n}",staff.find(f.to)?.displayName??"—"));
 };
 const patientWhy=!isId(ward)?t[wardGap||"noWard"]:beds.failed?t.bedsDown:beds.rows&&!beds.rows.length?t.noBeds:"";
 const staffWhy=staff.phase==="failed"?t.staffDown:"";
 return <form className="cx-form" aria-labelledby="nt-new-title" noValidate data-nurse-new-task="" onSubmit={e=>{e.preventDefault();void save();}}>
  <h3 id="nt-new-title">{t.title}</h3>
  <div className="cx-fields">
   <label><WordIcon words={t.patientOpt}/>{t.patientOpt}<select className="in" id="nt-new-patient" value={f.encounter} disabled={!!patientWhy} aria-describedby={patientWhy?"nt-new-patient-why":undefined} onChange={e=>set("encounter")(e.target.value)}>
    <option value="">{t.noPatient}</option>{(beds.rows??[]).map(r=><option key={r.encounterId} value={r.encounterId}>{patientLabel(who[r.patientId],lang)} · {t.bed} {r.bed}</option>)}</select>
    {patientWhy&&<span id="nt-new-patient-why" className="visually-hidden">{patientWhy}</span>}</label>
   <label><WordIcon words={t.what}/>{t.what}<input className="in" id="nt-new-what" autoComplete="off" maxLength={500} value={f.what} onChange={e=>set("what")(e.target.value)}/></label>
   <label><WordIcon words={t.to}/>{t.to}<select className="in" id="nt-new-to" value={f.to} disabled={!!staffWhy} aria-describedby={staffWhy?"nt-new-to-why":undefined} onChange={e=>set("to")(e.target.value)}>
    <option value="">{t.choose}</option>{people.map(e=><option key={e.userRef!} value={e.userRef!}>{e.displayName}</option>)}</select>
    {staffWhy&&<span id="nt-new-to-why" className="visually-hidden">{staffWhy}</span>}</label>
   <label><WordIcon words={t.ins}/>{t.ins}<textarea className="in" id="nt-new-ins" rows={2} maxLength={2000} value={f.ins} onChange={e=>set("ins")(e.target.value)}/></label>
    <label><WordIcon words={t.due}/>{t.due}<DateInput className="in" id="nt-new-due" type="datetime-local" value={f.due} onChange={e=>set("due")(e.target.value)}/></label>
    <label><WordIcon words={t.often}/>{t.often}<select className="in" id="nt-new-often" value={f.often} onChange={e=>set("often")(e.target.value)}>
     <option value="ONCE">{t.once}</option><option value="DAILY">{t.daily}</option><option value="WEEKLY">{t.weekly}</option>
     {([["EVERY_2H",t.h2],["EVERY_4H",t.h4],["EVERY_8H",t.h8],["TWICE_DAILY",t.twice]] as const).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
    {repeats&&<>
     <label><WordIcon words={t.hour}/>{t.hour}<select className="in" id="nt-new-hour" value={f.hour} onChange={e=>set("hour")(e.target.value)}>
      {["08","10","12","14","16","18","20"].map(h=><option key={h} value={h}>{h}</option>)}</select></label>
     <label><WordIcon words={t.times}/>{t.times}<select className="in" id="nt-new-times" value={f.times} onChange={e=>set("times")(e.target.value)}>
      {["2","3","4","6","8","12"].map(n=><option key={n} value={n}>{n}</option>)}</select></label></>}
    <label><WordIcon words={t.priority}/>{t.priority}<select className="in" id="nt-new-pri" value={f.pri} onChange={e=>set("pri")(e.target.value)}>
     <option value="ROUTINE">{t.routine}</option><option value="URGENT">{t.urgent}</option></select></label>
   {/* Not drawn: shown only when the hospital has more than one active task category (the command needs one). */}
   {active.length>1&&<label><WordIcon words={t.kind}/>{t.kind}<select className="in" id="nt-new-kind" value={f.policy} onChange={e=>set("policy")(e.target.value)}>
    <option value="">{t.choose}</option>{active.map(p=><option key={str(p.policyId)} value={str(p.policyId)}>{kindWords(str(p.categoryDisplay)||str(p.categoryCode),lang)}</option>)}</select></label>}
  </div>
  {error&&<p className="cx-note urg" role="alert" data-nurse-new-task-error="">{error}</p>}
  <div className="cx-row end">
   <button type="button" className="button-secondary" onClick={onClose}><X aria-hidden="true"/>{t.cancel}</button>
   <button type="submit" className="button-primary" disabled={busy} aria-busy={busy||undefined}><Check aria-hidden="true"/>{busy?t.saving:t.assign}</button>
  </div>
 </form>;
}
