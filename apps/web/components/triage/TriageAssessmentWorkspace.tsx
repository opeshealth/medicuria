"use client";
import {uuidV4} from "../../lib/uuid";
import {useCallback,useEffect,useMemo,useRef,useState,type MouseEvent} from "react";
import Link from "next/link";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {csrfHeader,uuid} from "../../lib/clinical-bff";
import {Badge,FacilityDateTimeInput,PatientBanner,StateMessage,calculateNews2,useConfirmDialog,type AvpuLevel} from "../dashboards/kit";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {setPatientHandoff,takePatientHandoff} from "../encounters/patient-handoff";
import {isEncounterNavigation} from "../encounters/encounter-context";
import {usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {Activity,BedDouble,CircleAlert,CircleCheck,ClipboardList,FileText,HeartPulse,Info,MessagesSquare,PenLine,Play,RefreshCw,Save,Stethoscope,Users} from "lucide-react";
import {VITAL_FIELDS,AVPU,bodyMassIndex,buildObservations,readDeepLink} from "../../lib/triage-vitals.mjs";
import {SecondClinicianStep} from "./TriagePriorityPanel";
import {ConsultationAssignStep} from "./ConsultationAssignStep";
import {AcuityPolicyGovernance} from "./AcuityPolicyGovernance";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import styles from "./TriageAssessmentWorkspace.module.css";

/**
 * M03-S03 triage assessment for the nurse: pick a case from the care-scope facility queue, start the assessment,
 * record the presenting complaint and vital signs, then sign. Uses only existing triage commands
 * (ASSESSMENT_BEGIN, ASSESSMENT_NARRATIVE, OBSERVATION_RECORD, ASSESSMENT_ATTEST). Priority is set by a second
 * clinician (maker-checker) and is never offered here.
 */
type Locale="en"|"fr";
type Row={patientId:string;caseId:string;stage:string;revision:number;arrivedAt:string;paused:boolean;safetyHold:boolean;manualEscalation:boolean};
type VitalKey=typeof VITAL_FIELDS[number]["key"];
type Form={complaint:string;redFlags:string;takenAt:string;oxygen:string;avpu:string}&Record<VitalKey,string>;
const blank=():Form=>({complaint:"",redFlags:"",takenAt:"",oxygen:"",avpu:"",systolic:"",diastolic:"",heartRate:"",respRate:"",spo2:"",temperature:"",gcs:"",pain:"",glucose:"",weight:"",height:"",oxygenFlow:""});
const SCREEN="M03-S03";

const parseNum=(v:string)=>{
 const clean=v.trim().replace(",",".");
 if(!clean)return null;
 const n=Number(clean);
 return Number.isFinite(n)?n:null;
};

export const ASSESSMENT_TEXT={
 en:{title:"Triage assessment",lead:"Choose a patient from your triage queue, start the assessment, record the complaint and vital signs, then sign.",language:"Language",
  queue:"Your triage queue",pick:"Patient",pickNone:"Select a patient",arrived:"Arrived",retry:"Try again",
  loading:"Loading the triage queue…",empty:"No patient is waiting for triage.",signin:"Your session has ended. Sign in again.",denied:"You do not have access to the triage queue.",failed:"The triage queue could not be loaded. This does not mean nobody is waiting.",stale:"The queue could not be updated just now. The list below may be out of date.",
  hold:"Safety hold",paused:"Queue paused",escalated:"Escalated",
  stageCalled:"The patient has been called. Start the assessment to record findings.",begin:"Start assessment",
  stageOther:"This patient is not at the assessment step. Assessment opens once the patient is called from the queue.",
  stageSigned:"The assessment is signed. A second clinician now sets the priority.",
  complaintHeading:"Presenting complaint",complaint:"Presenting complaint and symptoms",complaintHint:"In the patient's words where possible. Up to 2000 characters.",
  vitalsHeading:"Vital signs",vitalsHint:"Fill in the measurements you took. Leave a field empty if it was not measured.",
  takenAt:"Time taken",takenAtHint:"Leave empty to use the current time.",
  systolic:"Blood pressure, systolic",diastolic:"Blood pressure, diastolic",heartRate:"Heart rate",respRate:"Respiratory rate",spo2:"Oxygen saturation (SpO2)",
  oxygen:"Breathing",oxygenNone:"Select",roomAir:"On room air",onOxygen:"On oxygen",
  temperature:"Temperature",gcs:"Glasgow Coma Scale (GCS)",avpu:"Consciousness (AVPU)",avpuNone:"Not assessed",avpuA:"A: Alert",avpuV:"V: Responds to voice",avpuP:"P: Responds to pain",avpuU:"U: Unresponsive",
  pain:"Pain score (0 none, 10 worst)",glucose:"Blood glucose",weight:"Weight",height:"Height",oxygenFlow:"Oxygen flow rate",range:"Accepted range",
  redFlags:"Red flags observed",redFlagsHint:"Danger signs you saw or were told about. Up to 500 characters. Saving again replaces the earlier complaint and red flags.",redFlagsPrefix:"Red flags: ",
  groupCirculation:"Circulation and breathing",groupNeuro:"Temperature, consciousness and pain",groupBody:"Glucose and body measurements",bmi:"Body mass index (calculated, not saved)",bmiNone:"Enter weight and height",
  newsHeading:"NEWS2 early-warning score, shown as a guide only. A second clinician sets the priority.",newsExtreme:"Single parameter score ≥ 3",newsBands:{low:"Low risk",["low-medium"]:"Low-medium risk",medium:"Medium risk",high:"High risk"} as Record<string,string>,
  handoffLabel:"Next steps for this patient",toHandover:"Handover",toChart:"Consultation chart",toBeds:"Bed board",stageUnknown:"In triage",
  errFlow:"A flow rate applies only when the patient is on oxygen.",errArrival:"The time is before the patient arrived.",errComplaint:"Enter the presenting complaint with the red flags (2000 characters in total at most).",
  errRange:"Outside the accepted range. Check the value.",errNumber:"Enter a number.",errInteger:"Enter a whole number.",errPair:"Enter both systolic and diastolic, with diastolic lower than systolic.",
  errOxygen:"Say whether the patient is on room air or on oxygen.",errTime:"Enter a valid time that is not in the future.",errEmpty:"Enter the complaint or at least one vital sign.",
  save:"Save complaint and vital signs",saving:"Saving…",saved:"Saved to the patient's triage record.",
  signHeading:"Sign the assessment",signHint:"Signing confirms the documented complaint and vital signs. After signing, entries can only be added as an addendum.",sign:"Sign assessment",signing:"Signing…",signed:"Assessment signed.",signConfirm:"Sign the triage assessment for {name}? After signing, entries can only be added as an addendum.",
  checker:"Priority is set by a second clinician. The nurse who signs this assessment cannot also set the priority.",
  e401:"Your session has ended. Sign in again.",e404:"Your role cannot perform this step, or the patient is no longer in your care area.",e409:"The patient's record is not at a step that allows this. The queue has been updated.",
  e412:"Someone else updated this record. The queue has been updated; review before retrying.",e422:"The values were refused. Check them and try again.",e503:"The service is unavailable. Your entries are kept; try again.",
  partial:"Some entries were saved before the error. Review the updated queue before retrying.",
  stages:{ARRIVED:"Arrived",WAITING:"Waiting",CALLED:"Called",ASSESSING:"Being assessed",ASSESSED:"Assessment signed",PRIORITIZED:"Priority set",ASSIGNED:"Assigned",HANDED_OVER:"Handed over",CLOSED:"Closed"} as Record<string,string>},
 fr:{title:"Évaluation de triage",lead:"Choisissez un patient dans votre file de triage, commencez l'évaluation, saisissez le motif et les signes vitaux, puis signez.",language:"Langue",
  queue:"Votre file de triage",pick:"Patient",pickNone:"Sélectionner un patient",arrived:"Arrivé",retry:"Réessayer",
  loading:"Chargement de la file de triage…",empty:"Aucun patient n'attend le triage.",signin:"Votre session a expiré. Reconnectez-vous.",denied:"Vous n'avez pas accès à la file de triage.",failed:"La file de triage n'a pas pu être chargée. Cela ne signifie pas que personne n'attend.",stale:"La file n'a pas pu être mise à jour à l'instant. La liste ci-dessous peut être périmée.",
  hold:"Blocage de sécurité",paused:"File suspendue",escalated:"Escaladé",
  stageCalled:"Le patient a été appelé. Commencez l'évaluation pour saisir les constats.",begin:"Commencer l'évaluation",
  stageOther:"Ce patient n'est pas à l'étape d'évaluation. L'évaluation s'ouvre dès que le patient est appelé depuis la file.",
  stageSigned:"L'évaluation est signée. Un second clinicien définit maintenant la priorité.",
  complaintHeading:"Motif de consultation",complaint:"Motif de consultation et symptômes",complaintHint:"Avec les mots du patient si possible. 2000 caractères maximum.",
  vitalsHeading:"Signes vitaux",vitalsHint:"Saisissez les mesures effectuées. Laissez vide ce qui n'a pas été mesuré.",
  takenAt:"Heure de la mesure",takenAtHint:"Laisser vide pour utiliser l'heure actuelle.",
  systolic:"Pression artérielle systolique",diastolic:"Pression artérielle diastolique",heartRate:"Fréquence cardiaque",respRate:"Fréquence respiratoire",spo2:"Saturation en oxygène (SpO2)",
  oxygen:"Respiration",oxygenNone:"Sélectionner",roomAir:"À l'air ambiant",onOxygen:"Sous oxygène",
  temperature:"Température",gcs:"Score de Glasgow (GCS)",avpu:"Conscience (AVPU)",avpuNone:"Non évaluée",avpuA:"A : Alerte",avpuV:"V : Réagit à la voix",avpuP:"P : Réagit à la douleur",avpuU:"U : Aréactif",
  pain:"Score de douleur (0 aucune, 10 maximale)",glucose:"Glycémie",weight:"Poids",height:"Taille",oxygenFlow:"Débit d'oxygène",range:"Plage acceptée",
  redFlags:"Signes d'alarme observés",redFlagsHint:"Signes de danger observés ou rapportés. 500 caractères maximum. Un nouvel enregistrement remplace le motif et les signes d'alarme précédents.",redFlagsPrefix:"Signes d'alarme : ",
  groupCirculation:"Circulation et respiration",groupNeuro:"Température, conscience et douleur",groupBody:"Glycémie et mesures corporelles",bmi:"Indice de masse corporelle (calculé, non enregistré)",bmiNone:"Saisissez le poids et la taille",
  newsHeading:"Score d'alerte précoce NEWS2, affiché à titre indicatif. Un second clinicien définit la priorité.",newsExtreme:"Paramètre isolé ≥ 3",newsBands:{low:"Risque faible",["low-medium"]:"Risque faible-modéré",medium:"Risque modéré",high:"Risque élevé"} as Record<string,string>,
  handoffLabel:"Étapes suivantes pour ce patient",toHandover:"Transmission",toChart:"Dossier consultation",toBeds:"Tableau des lits",stageUnknown:"Au triage",
  errFlow:"Un débit ne s'applique que si le patient est sous oxygène.",errArrival:"L'heure précède l'arrivée du patient.",errComplaint:"Saisissez le motif de consultation avec les signes d'alarme (2000 caractères au total au maximum).",
  errRange:"Hors de la plage acceptée. Vérifiez la valeur.",errNumber:"Saisissez un nombre.",errInteger:"Saisissez un nombre entier.",errPair:"Saisissez la systolique et la diastolique, la diastolique étant inférieure.",
  errOxygen:"Indiquez si le patient est à l'air ambiant ou sous oxygène.",errTime:"Saisissez une heure valide qui n'est pas dans le futur.",errEmpty:"Saisissez le motif ou au moins un signe vital.",
  save:"Enregistrer le motif et les signes vitaux",saving:"Enregistrement…",saved:"Enregistré dans le dossier de triage du patient.",
  signHeading:"Signer l'évaluation",signHint:"La signature confirme le motif et les signes vitaux saisis. Après signature, seul un addendum est possible.",sign:"Signer l'évaluation",signing:"Signature…",signed:"Évaluation signée.",signConfirm:"Signer l'évaluation de triage de {name} ? Après signature, seul un addendum est possible.",
  checker:"La priorité est définie par un second clinicien. L'infirmier ou l'infirmière qui signe cette évaluation ne peut pas aussi définir la priorité.",
  e401:"Votre session a expiré. Reconnectez-vous.",e404:"Votre rôle ne permet pas cette étape, ou le patient n'est plus dans votre secteur de soins.",e409:"Le dossier du patient n'est pas à une étape qui permet cette action. La file a été mise à jour.",
  e412:"Quelqu'un d'autre a modifié ce dossier. La file a été mise à jour ; vérifiez avant de réessayer.",e422:"Les valeurs ont été refusées. Vérifiez-les et réessayez.",e503:"Le service est indisponible. Vos saisies sont conservées ; réessayez.",
  partial:"Certaines saisies ont été enregistrées avant l'erreur. Vérifiez la file mise à jour avant de réessayer.",
  stages:{ARRIVED:"Arrivé",WAITING:"En attente",CALLED:"Appelé",ASSESSING:"Évaluation en cours",ASSESSED:"Évaluation signée",PRIORITIZED:"Priorité définie",ASSIGNED:"Attribué",HANDED_OVER:"Transféré",CLOSED:"Clôturé"} as Record<string,string>}
} as const;

type T=typeof ASSESSMENT_TEXT.en|typeof ASSESSMENT_TEXT.fr;
const errText=(t:T,code?:string)=>!code?null:code==="range"?t.errRange:code==="integer"?t.errInteger:code==="pair"?t.errPair:code==="oxygen"?t.errOxygen:code==="time"?t.errTime:code==="flow"?t.errFlow:code==="arrival"?t.errArrival:code==="complaint"?t.errComplaint:code==="empty"?t.errEmpty:t.errNumber;
const statusText=(t:T,s:number)=>s===401?t.e401:s===403||s===404?t.e404:s===409?t.e409:s===412?t.e412:s===422||s===400?t.e422:t.e503;
const fmt=(n:number,lang:Locale)=>lang==="fr"?String(n).replace(".",","):String(n);
const OPEN=["ARRIVED","WAITING","CALLED","ASSESSING","ASSESSED"];

export function TriageAssessmentWorkspace(){
 const [lang,setLang]=useShellLanguage();const locale=(lang==="fr"?"fr":"en") as Locale;const t=ASSESSMENT_TEXT[locale];
 useFacilityProfile();
 const [rows,setRows]=useState<Row[]|null>(null),[queueState,setQueueState]=useState<""|"login"|"denied"|"error">(""),[stale,setStale]=useState(false);
 /** Once the queue has been read, a failed refresh keeps the rows and the selected patient on screen and says the list may be out of date. */
 const loaded=useRef(false);
 const {ask,dialog}=useConfirmDialog(locale);
 const [caseId,setCaseId]=useState("");
 const [form,setForm]=useState<Form>(blank);
 const [errors,setErrors]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState<""|"begin"|"save"|"sign">("");
 const [notice,setNotice]=useState<{kind:"ok"|"error";text:string}|null>(null);
 const noticeRef=useRef<HTMLDivElement>(null);
 const ids=useRef(new Map<string,string>());
 /** An unchanged measurement keeps its id and time across retries, so a retry replays instead of recording it twice. */
 const measured=useRef(new Map<string,Record<string,string>>());
 const [signedCount,setSignedCount]=useState(0);

 const loadQueue=useCallback(async()=>{
  const fail=(state:"login"|"denied"|"error")=>{if(loaded.current)setStale(true);else{setRows([]);setQueueState(state);}return null;};
  try{
   const r=await fetch("/api/clinical/triage/facility-queue?view=FACILITY_QUEUE",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   if(r.status!==200)return fail(r.status===401?"login":r.status===403||r.status===404?"denied":"error");
   const v=await r.json() as {items?:Row[]};
   if(!Array.isArray(v.items))return fail("error");
   const open=v.items.filter(x=>OPEN.includes(x.stage));
   loaded.current=true;setRows(open);setQueueState("");setStale(false);return open;
  }catch{return fail("error");}
 },[]);
 useEffect(()=>{void (async()=>{
  const open=await loadQueue();
  if(!open||!open.length)return;
  // Deep link from queue, intake and home: ?patient=<uuid>&case=<uuid>, or ?patientId=<uuid>, or in-memory patient handoff.
  const search=typeof window==="undefined"?"":window.location.search;
  const q=readDeepLink(search);
  let matched=q?open.find(r=>r.caseId===q.caseId&&r.patientId===q.patientId):undefined;
  if(!matched){
   const params=new URLSearchParams(search);
   const rawPid=params.get("patientId")??params.get("patient")??takePatientHandoff()??"";
   const pid=rawPid.trim().toLowerCase();
   if(uuid.test(pid))matched=open.find(r=>r.patientId.toLowerCase()===pid);
  }
  if(matched){
   setCaseId(matched.caseId);
   if(typeof window!=="undefined"&&window.location.search){
    window.history.replaceState(null,"",window.location.pathname);
   }
  }
 })();},[loadQueue]);

 useAutoRefresh(loadQueue,!busy);
 const row=rows?.find(r=>r.caseId===caseId)??null;
 const allergy=usePatientAllergyStatus(row?.patientId,locale);
 const set=(k:keyof Form)=>(e:{target:{value:string}})=>setForm(f=>({...f,[k]:e.target.value}));
 const say=(kind:"ok"|"error",text:string)=>{setNotice({kind,text});requestAnimationFrame(()=>noticeRef.current?.focus());};

 const newsPreview=useMemo(()=>{
  const respiratoryRate=parseNum(form.respRate);
  const spo2=parseNum(form.spo2);
  const systolicBp=parseNum(form.systolic);
  const heartRate=parseNum(form.heartRate);
  const temperatureC=parseNum(form.temperature);
  const onSupplementalOxygen=form.oxygen==="SUPPLEMENTAL_OXYGEN";
  const avpu=form.avpu?(form.avpu as AvpuLevel):undefined;
  const hasAny=respiratoryRate!==null||spo2!==null||systolicBp!==null||heartRate!==null||temperatureC!==null||onSupplementalOxygen||Boolean(avpu);
  if(!hasAny)return null;
  return calculateNews2({respiratoryRate,spo2,onSupplementalOxygen,systolicBp,heartRate,temperatureC,avpu});
 },[form.respRate,form.spo2,form.oxygen,form.systolic,form.heartRate,form.temperature,form.avpu]);

 /** Sends commands in order; each uses the revision returned by the previous one. Identical retries reuse their commandId. */
 async function run(steps:{action:string;extra?:Record<string,unknown>;fields?:(keyof Form)[]}[]):Promise<boolean>{
  if(!row)return false;
  let rev=row.revision,sent=0;
  for(const s of steps){
   const body={screen:SCREEN,expectedRevision:rev,action:s.action,...(s.extra??{})};
   const key=JSON.stringify([row.caseId,s.action,s.extra??null]);
   const commandId=ids.current.get(key)??uuidV4();ids.current.set(key,commandId);
   let status=503,v:{revision?:number}|null=null;
   try{
    const res=await fetch("/api/clinical/triage/commands/"+encodeURIComponent(row.patientId)+"/"+encodeURIComponent(row.caseId),{method:"POST",
     headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",body:JSON.stringify({commandId,...body})});
    status=res.status;try{v=await res.json();}catch{v=null;}
   }catch{status=503;}
   if(status!==200||!v||typeof v.revision!=="number"){say("error",sent?t.partial+" "+statusText(t,status):statusText(t,status));await loadQueue();return false;}
   ids.current.delete(key);rev=v.revision;sent++;
   // Clear what is already on the record, so saving again after a later failure does not duplicate it.
   if(s.fields){const done=s.fields;setForm(f=>({...f,...Object.fromEntries(done.map(k=>[k,""]))}));}
  }
  await loadQueue();return true;
 }
 async function begin(){if(busy)return;setBusy("begin");setNotice(null);try{await run([{action:"ASSESSMENT_BEGIN"}]);}finally{setBusy("");}}
 async function save(e:React.FormEvent){
  e.preventDefault();if(busy)return;setNotice(null);
  const built=buildObservations(form,new Date(),()=>uuidV4(),row?.arrivedAt) as {errors:Record<string,string>;observations:Record<string,string>[]};
  const complaint=form.complaint.trim(),flags=form.redFlags.trim();
  const narrative=flags?complaint+"\n"+t.redFlagsPrefix+flags:complaint;
  const errs={...built.errors};
  if(errs.form==="empty"&&complaint)delete errs.form;
  if(flags&&(!complaint||narrative.length>2000))errs.complaint="complaint";
  setErrors(errs);
  if(Object.keys(errs).length){say("error",errs.form?t.errEmpty:t.e422);return;}
  setBusy("save");
  try{
   const stable=built.observations.map(o=>{const key=[row?.caseId,o.code,o.value,form.takenAt].join("|");const kept=measured.current.get(key)??o;measured.current.set(key,kept);return kept;});
   const fieldsOf=(code:string):(keyof Form)[]=>code==="AVPU"?["avpu"]:code.startsWith("SPO2")?["spo2"]:VITAL_FIELDS.filter(f=>f.code===code).map(f=>f.key as keyof Form);
   const steps=[...(narrative?[{action:"ASSESSMENT_NARRATIVE",extra:{text:narrative},fields:["complaint","redFlags"] as (keyof Form)[]}]:[]),...stable.map(o=>({action:"OBSERVATION_RECORD",extra:{observation:o},fields:fieldsOf(o.code)}))];
   if(await run(steps)){measured.current.clear();setForm(blank());setErrors({});say("ok",t.saved);}
  }finally{setBusy("");}
 }
 async function sign(){if(busy||!row)return;
  if(!await ask({title:t.sign,message:t.signConfirm.replace("{name}",patientLabel(who[row.patientId],locale)),confirmLabel:t.sign,tone:"primary"}))return;
  setBusy("sign");setNotice(null);try{if(await run([{action:"ASSESSMENT_ATTEST"}])){setSignedCount(n=>n+1);say("ok",t.signed);}}finally{setBusy("");}}

 const who=usePatientIdentities((rows??[]).map(r=>r.patientId));
 const label=(r:Row)=>patientLabel(who[r.patientId],locale)+" · "+(t.stages[r.stage]??t.stageUnknown)+" · "+t.arrived+" "+showTime(r.arrivedAt)+(r.safetyHold?" · "+t.hold:"")+(r.manualEscalation?" · "+t.escalated:"");
 const vital=(key:VitalKey)=>{const f=VITAL_FIELDS.find(x=>x.key===key)!;const id="m03-s03-"+key;const err=errText(t,errors[key]);
  return <div className={styles.field} key={key}>
   <label htmlFor={id}>{(t as unknown as Record<string,string>)[key]}</label>
   <div className={styles.measure}><input id={id} inputMode="decimal" autoComplete="off" value={form[key]} onChange={set(key)} aria-invalid={err?true:undefined} aria-describedby={id+"-hint"+(err?" "+id+"-err":"")}/>
    <span className={styles.unit} aria-hidden="true">{f.unit}</span></div>
   <span id={id+"-hint"} className={styles.hint}>{t.range}: {fmt(f.min,locale)}–{fmt(f.max,locale)} {f.unit}</span>
   {err&&<span id={id+"-err"} className={styles.error}>{err}</span>}
  </div>;};
 const bmi=bodyMassIndex(form.weight,form.height);
 const calm=(Icon:typeof Info,text:string,role:"status"|"alert"="status")=><p className={styles.calm} role={role}><Icon aria-hidden="true"/>{text}</p>;
 const handoffClick=(patientId:string)=>(e:MouseEvent<HTMLAnchorElement>)=>{if(isEncounterNavigation(e))setPatientHandoff(patientId);};
 const caseQs=(r:Row)=>new URLSearchParams({patient:r.patientId,case:r.caseId}).toString();
 const retry=<button type="button" className={styles.secondary} onClick={()=>void loadQueue()}><RefreshCw aria-hidden="true"/>{t.retry}</button>;

 return <section className={styles.root} lang={locale} aria-label={t.title} data-m03-assessment="M03-S03">
  <OutsideShell><label className={styles.lang}>{t.language}<select value={locale} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell>

  <header className={styles.pageHead}><h1 className="page-title">{t.title}</h1><p className={styles.lead}>{t.lead}</p></header>

  <div className={styles.card} id="m03-s03-queue">
   <h2><Users aria-hidden="true"/>{t.queue}</h2>
   {stale&&<StateMessage kind="unavailable" message={t.stale} action={retry}/>}
   {rows===null?<StateMessage kind="loading" message={t.loading}/>:
    queueState?<StateMessage kind={queueState} message={queueState==="login"?t.signin:queueState==="denied"?t.denied:t.failed} action={queueState==="error"?retry:undefined}/>:
    rows.length===0?<StateMessage kind="empty" message={t.empty}/>:
    <div className={styles.field}><label htmlFor="m03-s03-case">{t.pick}</label>
     <select id="m03-s03-case" value={caseId} onChange={e=>{setCaseId(e.target.value);setForm(blank());setErrors({});setNotice(null);}}>
      <option value="">{t.pickNone}</option>{rows.map(r=><option key={r.caseId} value={r.caseId}>{label(r)}</option>)}</select></div>}
  </div>

  <div aria-live="polite" ref={noticeRef} tabIndex={-1}>{notice&&<p role={notice.kind==="error"?"alert":"status"} className={notice.kind==="error"?styles.alert:styles.ok}>{notice.kind==="error"?<CircleAlert aria-hidden="true"/>:<CircleCheck aria-hidden="true"/>}{notice.text}</p>}</div>

  {row&&<>
   <PatientBanner
    name={patientLabel(who[row.patientId],locale)}
    demographics={`${t.arrived} ${showTime(row.arrivedAt)}`}
    allergy={allergy}
    lang={locale}
   />
   <nav className={styles.handoffBar} aria-label={t.handoffLabel}>
    <Link className={styles.handoffLink} href={`${screenPath("M03-S05")}?${caseQs(row)}`} onClick={handoffClick(row.patientId)}><MessagesSquare aria-hidden="true"/>{t.toHandover}</Link>
    <Link className={styles.handoffLink} href={`${screenPath("M05-S01")}?${new URLSearchParams({patientId:row.patientId}).toString()}`} onClick={handoffClick(row.patientId)}><FileText aria-hidden="true"/>{t.toChart}</Link>
    <Link className={styles.handoffLink} href={`${screenPath("M04-S04")}?${new URLSearchParams({patientId:row.patientId}).toString()}`} onClick={handoffClick(row.patientId)}><BedDouble aria-hidden="true"/>{t.toBeds}</Link>
   </nav>
   <div className={styles.badges}><Badge tone="info">{t.stages[row.stage]??t.stageUnknown}</Badge>{row.safetyHold&&<Badge tone="urgent">{t.hold}</Badge>}{row.paused&&<Badge tone="warning">{t.paused}</Badge>}{row.manualEscalation&&<Badge tone="urgent">{t.escalated}</Badge>}</div>
   {row.stage==="CALLED"&&<div className={styles.card}><p className={styles.calm}><Info aria-hidden="true"/>{t.stageCalled}</p>
    <div className={styles.actions}><button type="button" className={styles.primary} disabled={!!busy} onClick={()=>void begin()}><Play aria-hidden="true"/>{busy==="begin"?t.saving:t.begin}</button></div></div>}
   {(row.stage==="ARRIVED"||row.stage==="WAITING")&&calm(Info,t.stageOther)}
   {row.stage==="ASSESSED"&&calm(CircleCheck,t.stageSigned)}
   {row.stage==="ASSESSING"&&<>
    <form className={styles.root} onSubmit={e=>void save(e)} noValidate>
     <div className={styles.card}><h2><ClipboardList aria-hidden="true"/>{t.complaintHeading}</h2>
      <div className={styles.field}><label htmlFor="m03-s03-complaint">{t.complaint}</label>
       <textarea id="m03-s03-complaint" rows={3} maxLength={2000} value={form.complaint} onChange={set("complaint")} aria-describedby="m03-s03-complaint-hint"/>
       <span id="m03-s03-complaint-hint" className={styles.hint}>{t.complaintHint}</span>{errors.complaint&&<span role="alert" className={styles.error}>{errText(t,errors.complaint)}</span>}</div>
      <div className={styles.field}><label htmlFor="m03-s03-redflags">{t.redFlags}</label>
       <textarea id="m03-s03-redflags" rows={2} maxLength={500} value={form.redFlags} onChange={set("redFlags")} aria-describedby="m03-s03-redflags-hint"/>
       <span id="m03-s03-redflags-hint" className={styles.hint}>{t.redFlagsHint}</span></div></div>
     <div className={styles.card}><h2><Activity aria-hidden="true"/>{t.vitalsHeading}</h2><p className={styles.hint}>{t.vitalsHint}</p>
      {newsPreview&&(
       <aside className={styles.newsBox} data-band={newsPreview.band} aria-live="polite">
        <div className={styles.newsTop}>
         <strong>NEWS2: {newsPreview.total} · {t.newsBands[newsPreview.band]??newsPreview.band}</strong>
         {newsPreview.hasExtremeSingleParameter&&<Badge tone="urgent">{t.newsExtreme}</Badge>}
        </div>
        <p className={styles.newsCue}>{newsPreview.clinicalResponse[locale]}</p>
        <p className={styles.hint}>{t.newsHeading}</p>
       </aside>
      )}
      <div className={styles.grid}>
       <div className={styles.field}><label htmlFor="m03-s03-time">{t.takenAt}</label>
        <FacilityDateTimeInput id="m03-s03-time" lang={locale} value={form.takenAt} onChange={v=>setForm(prev=>({...prev,takenAt:v}))}/>
        <span id="m03-s03-time-hint" className={styles.hint}>{t.takenAtHint}</span>{errors.takenAt&&<span id="m03-s03-time-err" className={styles.error}>{errText(t,errors.takenAt)}</span>}</div>
      </div>
      <fieldset className={styles.group}><legend><HeartPulse aria-hidden="true"/>{t.groupCirculation}</legend><div className={styles.grid}>
       {vital("systolic")}{vital("diastolic")}{vital("heartRate")}{vital("respRate")}{vital("spo2")}
       <div className={styles.field}><label htmlFor="m03-s03-oxygen">{t.oxygen}</label>
        <select id="m03-s03-oxygen" value={form.oxygen} onChange={set("oxygen")} aria-invalid={errors.oxygen?true:undefined} aria-describedby={errors.oxygen?"m03-s03-oxygen-err":undefined}>
         <option value="">{t.oxygenNone}</option><option value="ROOM_AIR">{t.roomAir}</option><option value="SUPPLEMENTAL_OXYGEN">{t.onOxygen}</option></select>
        {errors.oxygen&&<span id="m03-s03-oxygen-err" className={styles.error}>{errText(t,errors.oxygen)}</span>}</div>
       {(form.oxygen==="SUPPLEMENTAL_OXYGEN"||form.oxygenFlow!=="")&&vital("oxygenFlow")}
      </div></fieldset>
      <fieldset className={styles.group}><legend><Activity aria-hidden="true"/>{t.groupNeuro}</legend><div className={styles.grid}>
       {vital("temperature")}
       <div className={styles.field}><label htmlFor="m03-s03-avpu">{t.avpu}</label>
        <select id="m03-s03-avpu" value={form.avpu} onChange={set("avpu")}><option value="">{t.avpuNone}</option>
         {AVPU.map(a=><option key={a} value={a}>{t[("avpu"+a) as "avpuA"]}</option>)}</select></div>
       {vital("gcs")}{vital("pain")}
      </div></fieldset>
      <fieldset className={styles.group}><legend><ClipboardList aria-hidden="true"/>{t.groupBody}</legend><div className={styles.grid}>
       {vital("glucose")}{vital("weight")}{vital("height")}
       <div className={styles.field}><span id="m03-s03-bmi-label">{t.bmi}</span>
        <output className={styles.derived} aria-labelledby="m03-s03-bmi-label">{bmi===null?t.bmiNone:fmt(bmi,locale)+" kg/m²"}</output></div>
      </div></fieldset>
      <div className={styles.actions}><button type="submit" className={styles.primary} disabled={!!busy} aria-busy={busy==="save"||undefined}><Save aria-hidden="true"/>{busy==="save"?t.saving:t.save}</button></div>
     </div>
    </form>
    <div className={styles.card}><h2><PenLine aria-hidden="true"/>{t.signHeading}</h2><p className={styles.hint}>{t.signHint}</p>
     <p className={styles.note} role="note"><Stethoscope aria-hidden="true"/>{t.checker}</p>
     <div className={styles.actions}><button type="button" className={styles.secondary} disabled={!!busy||row.safetyHold} onClick={()=>void sign()}><PenLine aria-hidden="true"/>{busy==="sign"?t.signing:t.sign}</button></div></div>
   </>}
   {row.stage!=="ASSESSING"&&<p className={styles.note} role="note"><Stethoscope aria-hidden="true"/>{t.checker}</p>}
  </>}
  <SecondClinicianStep lang={locale} refreshKey={signedCount} onChanged={()=>setSignedCount(n=>n+1)}/>
  <ConsultationAssignStep lang={locale} refreshKey={signedCount}/>
  {/* Governed acuity policy (maker/checker). Hidden for roles that cannot read the policy history. */}
  <AcuityPolicyGovernance lang={locale}/>
  {dialog}
 </section>;
}
export default TriageAssessmentWorkspace;
