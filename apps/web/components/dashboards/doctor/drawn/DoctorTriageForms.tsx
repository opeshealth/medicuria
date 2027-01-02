"use client";
/**
 * The Patient queue's three drawn forms (2-doctor.html, menu "Patient queue", 13 Dec 2026):
 * Emergency intake ("Register an arrival"), Triage assessment ("Sign triage") and Triage
 * reassessment ("Save reassessment"), wired to the same M03 services the nurse screens use.
 *
 *  - Emergency intake: a registered patient (the typed record number is a patient UUID) goes through
 *    POST /api/clinical/triage/intake; a name registers a provisional emergency arrival through
 *    POST /api/clinical/triage/emergency-intake (the arrival modes are the hospital's own, setting
 *    emergency.arrival_modes; the four drawn ones when it cannot be read). The complaint and the immediate danger signs are then
 *    recorded on the case with ARRIVAL_REASON, exactly as EmergencyIntakeWorkbench saves its concern.
 *    The drawn Priority is not sent at intake: the priority is set after the signed assessment.
 *  - Triage assessment: the case is picked from the facility queue; ASSESSMENT_BEGIN (when not yet
 *    assessing), ASSESSMENT_NARRATIVE and OBSERVATION_SET (all readings together) steps run in order on the case revision
 *    (sendTriageSteps, one command id per step), then ASSESSMENT_ATTEST signs. The drawn Acuity is
 *    shown from the hospital's acuity policy but disabled: it is set after signing (by a second clinician only when the hospital asks for that).
 *  - Triage reassessment: REASSESSMENT_REQUESTED / STARTED / DOCUMENTED / COMPLETED in order (the
 *    nurse panel's sequence, lib/nursing/carry-out againSteps), the typed readings written in the
 *    findings text, and CLINICIAN_PRIORITY_REVISED when a new acuity is chosen for a prioritised case.
 * Every refusal is the service's answer, said in words; nothing is recorded locally as done.
 */
import {useEffect,useRef,useState} from "react";
import {Check,ClipboardPlus,Save} from "lucide-react";
import {serverMessage} from "../../../../lib/clinical/server-message";
import {csrfHeader} from "../../../../lib/clinical-bff";
import {uuidV4} from "../../../../lib/uuid";
import {buildObservations} from "../../../../lib/triage-vitals.mjs";
import {commandLedger,observationSteps,sendTriageSteps} from "../../../../lib/triage-handoff.mjs";
import {againSteps} from "../../../../lib/nursing/carry-out.mjs";
import {TriageCasePicker,type TriageRow} from "../../../shared-pickers/pickers";
import {deriveProgress} from "../../../triage/TriageCommandPanel";
import {StandardValuesNote} from "../../../triage/StandardValuesNote";
import {noteServiceTime,serviceNow} from "../../../triage/service-clock";
import {MODE_WORDS,useEdSettings,word} from "../../triage/emergency/ed-events";
import {tooLong} from "../../../../lib/clinical/kept-text.mjs";
import {Btn,Field,cx,useLang,type Lang} from "./Kit";

const TEXT={
 en:{intakeTitle:"Emergency intake",patientRef:"Patient name or MRN",patientRefHint:"A registered patient's record number, or a name for a person not yet registered. An unknown person is registered provisionally; a name or number that is not a record number is registered as the name.",
  arrivalMode:"Arrival mode",walkIn:"Walk-in",referred:"Referred",transfer:"Transfer",appointment:"Appointment",complaint:"Main complaint",danger:"Immediate danger signs",
  priority:"Priority",urgent:"Urgent",stat:"STAT",priorityWhy:"The priority is set after the signed triage assessment, by a clinician. It is not sent with the arrival.",
  register:"Register arrival",registered:"Arrival registered. The patient is in the triage queue.",alreadyRegistered:"This arrival was already registered; the original result is shown.",
  intakeDenied:"Your role cannot register this arrival, or the patient is not open at this facility.",intakeFailed:"The arrival was not confirmed. Nothing was recorded twice: press the button again to finish it.",
  needPatient:"Type the patient's name or record number first.",complaintSaved:"The complaint was saved on the case.",complaintLost:"The arrival is registered, but it is not confirmed that the complaint was saved. Check it in the triage assessment.",complaintFailed:"The arrival is registered, but the complaint was not saved. Record it in the triage assessment.",
  assessTitle:"Triage assessment",patient:"Patient",temp:"Temperature (°C)",bp:"Blood pressure",bpHint:"Systolic/diastolic, for example 118/76.",pulse:"Pulse",resp:"Respiratory rate",spo2:"SpO₂ (%)",pain:"Pain (0–10)",
  oxygen:"Breathing",oxygenNone:"Select",roomAir:"On room air",onOxygen:"On oxygen",notes:"Triage notes and answers",acuity:"Acuity",signTriage:"Sign triage",
  acuityWhy:"Acuity comes from the hospital's priority policy and is set after signing.",noPolicy:"The hospital has not published its priority levels yet.",
  reassessTitle:"Triage reassessment",changed:"What changed",newAcuity:"New acuity",saveReassessment:"Save reassessment",saved:"Reassessment saved.",signed:"Triage assessment signed.",
  needCase:"Choose a patient first.",needChanged:"Write what changed first.",needVitals:"Enter the complaint or at least one reading.",badBp:"Blood pressure needs both numbers, the lower one second.",
  breathFirst:"Say whether the patient is breathing room air or oxygen before saving SpO₂.",e401:"Your session has ended. Sign in again.",e404:"Your role cannot do this, or the patient is no longer open here.",
  e409:"The case is not at a step that allows this. The queue was read again.",e412:"Someone else updated this case. Nothing from this press was recorded; check, then try again.",
  e422:"The values were refused. Check them and try again.",e503:"The service did not answer. Your entries are kept; press again and nothing is recorded twice.",
  partial:"Some entries were saved before the error. Check the case before pressing again.",reassessHint:"The readings you type are written in the reassessment findings, with what changed."},
 fr:{intakeTitle:"Admission en urgence",patientRef:"Nom du patient ou n° de dossier",patientRefHint:"Le numéro de dossier d’un patient enregistré, ou un nom pour une personne pas encore enregistrée. Une personne inconnue est enregistrée provisoirement ; un nom ou numéro qui n’est pas un numéro de dossier est enregistré comme nom.",
  arrivalMode:"Mode d’arrivée",walkIn:"Sans rendez-vous",referred:"Orienté",transfer:"Transfert",appointment:"Rendez-vous",complaint:"Plainte principale",danger:"Signes de danger immédiat",
  priority:"Priorité",urgent:"Urgent",stat:"STAT",priorityWhy:"La priorité est définie après l’évaluation de triage signée, par un clinicien. Elle n’est pas envoyée avec l’arrivée.",
  register:"Enregistrer l’arrivée",registered:"Arrivée enregistrée. Le patient est dans la file de triage.",alreadyRegistered:"Cette arrivée était déjà enregistrée ; le résultat initial est affiché.",
  intakeDenied:"Votre rôle ne peut pas enregistrer cette arrivée, ou le patient n’est pas ouvert ici.",intakeFailed:"L’arrivée n’a pas été confirmée. Rien n’a été enregistré deux fois : appuyez à nouveau pour terminer.",
  needPatient:"Saisissez d’abord le nom du patient ou son numéro de dossier.",complaintSaved:"La plainte a été enregistrée sur le dossier.",complaintLost:"L’arrivée est enregistrée, mais rien ne confirme que la plainte l’est. Vérifiez-la dans l’évaluation de triage.",complaintFailed:"L’arrivée est enregistrée, mais la plainte n’a pas été enregistrée. Notez-la dans l’évaluation de triage.",
  assessTitle:"Évaluation de triage",patient:"Patient",temp:"Température (°C)",bp:"Tension artérielle",bpHint:"Systolique/diastolique, par exemple 118/76.",pulse:"Pouls",resp:"Fréquence respiratoire",spo2:"SpO₂ (%)",pain:"Douleur (0–10)",
  oxygen:"Respiration",oxygenNone:"Sélectionner",roomAir:"À l’air ambiant",onOxygen:"Sous oxygène",notes:"Notes et réponses du triage",acuity:"Priorité",signTriage:"Signer le triage",
  acuityWhy:"La gravité vient de la politique de priorité de l’hôpital et se définit après la signature.",noPolicy:"L’hôpital n’a pas encore publié ses niveaux de priorité.",
  reassessTitle:"Réévaluation du triage",changed:"Ce qui a changé",newAcuity:"Nouvelle gravité",saveReassessment:"Enregistrer la réévaluation",saved:"Réévaluation enregistrée.",signed:"Évaluation de triage signée.",
  needCase:"Choisissez d’abord un patient.",needChanged:"Écrivez d’abord ce qui a changé.",needVitals:"Saisissez le motif ou au moins une mesure.",badBp:"La tension demande les deux chiffres, le plus petit en second.",
  breathFirst:"Indiquez si le patient respire à l’air ambiant ou sous oxygène avant d’enregistrer la SpO₂.",e401:"Votre session est terminée. Reconnectez-vous.",e404:"Votre rôle ne permet pas cette action, ou le patient n’est plus ouvert ici.",
  e409:"Le dossier n’est pas à une étape qui permet cette action. La file a été relue.",e412:"Quelqu’un d’autre a modifié ce dossier. Rien de cet appui n’a été enregistré ; vérifiez, puis réessayez.",
  e422:"Les valeurs ont été refusées. Vérifiez-les et réessayez.",e503:"Le service n’a pas répondu. Vos saisies sont conservées ; appuyez à nouveau, rien n’est enregistré deux fois.",
  partial:"Certaines saisies ont été enregistrées avant l’erreur. Vérifiez le dossier avant de réappuyer.",reassessHint:"Les mesures saisies sont écrites dans les constats de réévaluation, avec ce qui a changé."}
} as const;
type W=(typeof TEXT)[Lang];
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const triageError=(t:W,status:number)=>status===401?t.e401:status===403||status===404?t.e404:status===409?t.e409:status===412?t.e412:status===422?t.e422:t.e503;

/** Sends one triage command step sequence on a case, fenced step by step on the returned revision. */
type TriageTarget={patientId:string;caseId:string;revision:number};
/** The triage command sender of these forms: one ledger of command ids, and a bounded POST for one triage case. */
function useTriagePost(){
 const ledger=useRef(commandLedger(uuidV4)).current;
 const postFor=(target:TriageTarget)=>(text:string)=>fetch("/api/clinical/triage/commands/"+encodeURIComponent(target.patientId)+"/"+encodeURIComponent(target.caseId),
  {method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",body:text,signal:AbortSignal.timeout(20000)});
 return {ledger,postFor};
}
async function runSteps(target:TriageTarget,screen:string,steps:{action:string;extra?:Record<string,unknown>}[],
 ledger:ReturnType<typeof useTriagePost>["ledger"],postFor:ReturnType<typeof useTriagePost>["postFor"]){
 return sendTriageSteps({ledger,caseId:target.caseId,revision:target.revision,screen,steps,post:postFor(target)});
}

type AcuityLabel={code:string;labelEn:string;labelFr:string};
function useAcuityLabels(){
 const [labels,setLabels]=useState<AcuityLabel[]|null|undefined>(undefined),[standard,setStandard]=useState(false);
 useEffect(()=>{let live=true;void (async()=>{
  try{const r=await fetch("/api/clinical/triage/acuity-labels",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});noteServiceTime(r);
   const v=r.status===200?await r.json() as {active?:{standard?:boolean;labels?:AcuityLabel[]}|null}:null;
   if(live)setStandard(v?.active?.standard===true);
   if(live)setLabels(v?.active&&Array.isArray(v.active.labels)?v.active.labels:null);
  }catch{if(live)setLabels(null);}
 })();return()=>{live=false;};},[]);
 return {labels,standard};
}

/* ---------- Emergency intake ---------- */
const ARRIVALS=[["WALK_IN","walkIn"],["REFERRAL","referred"],["TRANSFER","transfer"],["APPOINTMENT","appointment"]] as const;
/** Registers an arrival in the emergency queue for a known patient or a new provisional one. The ids of the intent are kept, so a retry after a lost
 * answer continues with the same patient and case. */
export function EmergencyIntakeDrawn({lang:asked}:{lang?:Lang}){
 const lang=useLang(asked),t=TEXT[lang];
 const [ref,setRef]=useState(""),[mode,setMode]=useState<string>("WALK_IN"),[complaint,setComplaint]=useState(""),[danger,setDanger]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState("");
 const intent=useRef<{key:string;caseId:string;commandId:string;patientId:string;revision:number}|null>(null);
 const {ledger,postFor}=useTriagePost();
 const set=useEdSettings().value,own=set&&typeof set==="object"&&set.arrivalModes.length?set.arrivalModes:null;
 const ways=own?own.map(v=>[v,word(MODE_WORDS,v,lang==="fr")]):ARRIVALS.map(([v,k])=>[v,t[k]]);
 // The way chosen first stays valid when the hospital does not use it.
 const way=ways.some(([v])=>v===mode)?mode:ways[0][0];
 const submit=async()=>{
  if(busy)return;
  const who=ref.trim();
  if(!who){setError(t.needPatient);return;}
  // The arrival reason keeps 500 characters for both boxes: said before the patient is registered, so that a danger sign is never lost.
  const text=[complaint.trim(),danger.trim()?((lang==="fr"?"Signes de danger immédiat : ":"Immediate danger signs: ")+danger.trim()):""].filter(Boolean).join("\n");
  const long=tooLong(lang,t.complaint+" + "+t.danger,text,500);if(long){setError(long);return;}
  setBusy(true);setError("");setDone("");
  const existing=UUID.test(who);
  try{
   let patientId="",caseId="",revision=0,replay=false;
   if(existing){
    intent.current??={key:who,caseId:uuidV4(),commandId:uuidV4(),patientId:who,revision:0};
    if(intent.current.key!==who)intent.current={key:who,caseId:uuidV4(),commandId:uuidV4(),patientId:who,revision:0};
    const r=await fetch("/api/clinical/triage/intake",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",
     body:JSON.stringify({patientId:who,caseId:intent.current.caseId,commandId:intent.current.commandId})});
    let v:{patientId?:unknown;caseId?:unknown;revision?:unknown;replay?:unknown;code?:unknown}|null=null;try{v=await r.json();}catch{v=null;}
    if(v?.code==="patient_deceased"){setError(serverMessage("patient_deceased",lang));return;}
    if(r.status!==200||!v||typeof v.patientId!=="string"||typeof v.caseId!=="string"){setError(r.status===401||r.status===403||r.status===404?t.intakeDenied:t.intakeFailed);return;}
    patientId=v.patientId;caseId=v.caseId;revision=typeof v.revision==="number"?v.revision:0;replay=v.replay===true;
   }else{
    const key=who+"|"+way;
    intent.current??={key,caseId:"",commandId:uuidV4(),patientId:"",revision:0};
    if(intent.current.key!==key)intent.current={key,caseId:"",commandId:uuidV4(),patientId:"",revision:0};
    const body:Record<string,unknown>={commandId:intent.current.commandId,arrivalMode:way,birthInformation:"UNKNOWN"}; // no language: this form does not ask the patient's, and the language of the screen is not theirs
    if(who)body.legalName=who;
    const r=await fetch("/api/clinical/triage/emergency-intake",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",body:JSON.stringify(body)});
    let v:{patientId?:unknown;caseId?:unknown;revision?:unknown;replay?:unknown}|null=null;try{v=await r.json();}catch{v=null;}
    if(r.status!==200||!v||typeof v.patientId!=="string"||typeof v.caseId!=="string"||typeof v.revision!=="number"){setError(r.status===401||r.status===403||r.status===404?t.intakeDenied:t.intakeFailed);return;}
    patientId=v.patientId;caseId=v.caseId;revision=v.revision;replay=v.replay===true;
   }
   setDone(replay?t.alreadyRegistered:t.registered);
   // Recorded: the form is emptied, because a second press would register the same person as another patient.
   intent.current=null;setRef("");
   if(text&&revision>0){
    const result=await runSteps({patientId,caseId,revision},"M03-S02",[{action:"ARRIVAL_REASON",extra:{text}}],ledger,postFor);
    // Words that were not saved stay in the boxes, so nobody has to remember them for the triage assessment.
    if(result.kind==="done"){setComplaint("");setDanger("");}
    setDone(d=>result.kind==="done"?d+" "+t.complaintSaved:d+" "+(result.kind==="unreachable"?t.complaintLost:t.complaintFailed));
   }
  }catch{setError(t.intakeFailed);}
  finally{setBusy(false);}
 };
 return <form className={cx.card} onSubmit={e=>{e.preventDefault();void submit();}} aria-label={t.intakeTitle} noValidate>
  <div className={cx.formGrid}>
   <div className={cx.full}><Field id="ti-ref" label={t.patientRef}><input id="ti-ref" className={cx.in} value={ref} onChange={e=>setRef(e.target.value)} aria-describedby="ti-ref-hint"/><small id="ti-ref-hint">{t.patientRefHint}</small></Field></div>
   <Field id="ti-mode" label={t.arrivalMode}><select id="ti-mode" className={cx.in} value={way} onChange={e=>setMode(e.target.value)}>{ways.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></Field>
   <Field id="ti-priority" label={t.priority}><select id="ti-priority" className={cx.in} disabled aria-describedby="ti-priority-why"><option>{t.urgent}</option><option>{t.stat}</option></select><small id="ti-priority-why">{t.priorityWhy}</small></Field>
   <div className={cx.full}><Field id="ti-complaint" label={t.complaint}><textarea id="ti-complaint" className={cx.in} maxLength={500} value={complaint} onChange={e=>setComplaint(e.target.value)}/></Field></div>
   <div className={cx.full}><Field id="ti-danger" label={t.danger}><textarea id="ti-danger" className={cx.in} maxLength={500} value={danger} onChange={e=>setDanger(e.target.value)}/></Field></div>
  </div>
  {error&&<p role="alert">{error}</p>}{done&&<p role="status">{done}</p>}
  <div className={cx.formActs}><Btn primary icon={ClipboardPlus} type="submit" busy={busy}>{t.register}</Btn></div>
 </form>;
}

/* ---------- Triage assessment ---------- */
const blankForm=()=>({complaint:"",redFlags:"",takenAt:"",oxygen:"",avpu:"",systolic:"",diastolic:"",heartRate:"",respRate:"",spo2:"",temperature:"",gcs:"",pain:"",glucose:"",weight:"",height:"",oxygenFlow:""});
/** The triage assessment of one waiting case; the priority names are the hospital's own. */
export function TriageAssessmentDrawn({lang:asked}:{lang?:Lang}){
 const lang=useLang(asked),t=TEXT[lang];
 const [row,setRow]=useState<TriageRow|null>(null);
 const [f,setF]=useState(blankForm);
 const [bp,setBp]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState("");
 const {labels,standard}=useAcuityLabels();
 const {ledger,postFor}=useTriagePost();
 const set=(k:keyof typeof f)=>(e:{target:{value:string}})=>setF(s=>({...s,[k]:e.target.value}));
 const submit=async()=>{
  if(busy)return;
  if(!row){setError(t.needCase);return;}
  const parts=bp.split("/").map(x=>x.trim());
  const form={...f,systolic:parts[0]??"",diastolic:parts[1]??""};
  if(parts.length===2&&(parts[0]&&!parts[1]||parts[1]&&!parts[0])){setError(t.badBp);return;}
  const built=buildObservations(form,serviceNow(),uuidV4,row.arrivedAt) as {errors:Record<string,string>;observations:Record<string,string>[]};
  const complaint=f.complaint.trim(),flags=f.redFlags.trim();
  const errs={...built.errors};
  if(errs.form==="empty"&&complaint)delete errs.form;
  if(errs.oxygen){setError(t.breathFirst);return;}
  if(Object.keys(errs).length&&!(Object.keys(errs).length===1&&errs.form==="empty"&&complaint)){setError(Object.values(errs)[0]==="pair"?t.badBp:Object.keys(errs).length&&!complaint&&built.observations.length===0?t.needVitals:t.e422);return;}
  if(!complaint&&built.observations.length===0){setError(t.needVitals);return;}
  setBusy(true);setError("");setDone("");
  const target={patientId:row.patientId,caseId:row.caseId,revision:row.revision};
  const narrative=flags?complaint+"\n"+(lang==="fr"?"Signes d’alarme : ":"Red flags: ")+flags:complaint;
  const steps:{action:string;extra?:Record<string,unknown>}[]=[
   ...(row.stage!=="ASSESSING"?[{action:"ASSESSMENT_BEGIN"}]:[]),
   ...(narrative?[{action:"ASSESSMENT_NARRATIVE",extra:{text:narrative}}]:[]),
   ...observationSteps(built.observations)];
  try{
   const saved=await runSteps(target,"M03-S03",steps,ledger,postFor);
   if(saved.kind!=="done"){setError((saved.sent?t.partial+" ":"")+triageError(t,saved.kind==="refused"?saved.status:503));return;}
   const signed=await runSteps({patientId:row.patientId,caseId:row.caseId,revision:saved.revision},"M03-S03",[{action:"ASSESSMENT_ATTEST"}],ledger,postFor);
   if(signed.kind!=="done"){setError((signed.sent?t.partial+" ":"")+triageError(t,signed.kind==="refused"?signed.status:503));return;}
   setDone(t.signed);setF(blankForm());setBp("");
  }catch{setError(t.e503);}
  finally{setBusy(false);}
 };
 const fld=(id:string,label:string,value:string,onChange:(e:{target:{value:string}})=>void,extra?:Record<string,unknown>)=>(
  <Field id={id} label={label}><input id={id} className={cx.in} value={value} onChange={onChange} {...extra}/></Field>);
 return <form className={cx.card} onSubmit={e=>{e.preventDefault();void submit();}} aria-label={t.assessTitle} noValidate>
  <TriageCasePicker id="ta-case" lang={lang} label={t.patient} value={row?.caseId??""} onChange={r=>{setRow(r);setError("");setDone("");}}/>
  <div className={cx.formGrid}>
   <div className={cx.full}><Field id="ta-complaint" label={t.complaint}><textarea id="ta-complaint" className={cx.in} maxLength={2000} value={f.complaint} onChange={set("complaint")}/></Field></div>
   {fld("ta-temp",t.temp,f.temperature,set("temperature"),{inputMode:"decimal"})}
   <Field id="ta-bp" label={t.bp}><input id="ta-bp" className={cx.in} value={bp} onChange={e=>setBp(e.target.value)} aria-describedby="ta-bp-hint"/><small id="ta-bp-hint">{t.bpHint}</small></Field>
   {fld("ta-pulse",t.pulse,f.heartRate,set("heartRate"),{inputMode:"numeric"})}
   {fld("ta-resp",t.resp,f.respRate,set("respRate"),{inputMode:"numeric"})}
   {fld("ta-spo2",t.spo2,f.spo2,set("spo2"),{inputMode:"numeric"})}
   <Field id="ta-oxygen" label={t.oxygen}><select id="ta-oxygen" className={cx.in} value={f.oxygen} onChange={set("oxygen")}><option value="">{t.oxygenNone}</option><option value="ROOM_AIR">{t.roomAir}</option><option value="SUPPLEMENTAL_OXYGEN">{t.onOxygen}</option></select></Field>
   {fld("ta-pain",t.pain,f.pain,set("pain"),{inputMode:"numeric"})}
   <Field id="ta-acuity" label={t.acuity}><select id="ta-acuity" className={cx.in} disabled aria-describedby="ta-acuity-why">
    {labels===null?<option>{t.noPolicy}</option>:labels===undefined?<option>—</option>:labels.map(l=><option key={l.code} value={l.code}>{lang==="fr"?l.labelFr:l.labelEn}</option>)}</select>
    <small id="ta-acuity-why">{t.acuityWhy}</small></Field>
   <div className={cx.full}><StandardValuesNote show={standard} lang={lang}/></div>
   <div className={cx.full}><Field id="ta-notes" label={t.notes}><textarea id="ta-notes" className={cx.in} maxLength={500} value={f.redFlags} onChange={set("redFlags")}/></Field></div>
  </div>
  {error&&<p role="alert">{error}</p>}{done&&<p role="status">{done}</p>}
  <div className={cx.formActs}><Btn primary icon={Check} type="submit" busy={busy}>{t.signTriage}</Btn></div>
 </form>;
}

/* ---------- Triage reassessment ---------- */
type CaseInfo={patientId:string;caseId:string;revision:number;stage:string};
async function readCaseInfo(patient:string,caseId:string):Promise<CaseInfo|null>{
 try{
  const r=await fetch("/api/clinical/triage/annotations/"+encodeURIComponent(patient),{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",body:JSON.stringify({caseIds:[caseId]})});
  const v=r.status===200?await r.json() as {cases?:CaseInfo[]}:null;
  const row=v?.cases?.[0];
  return row&&UUID.test(row.patientId)&&UUID.test(row.caseId)&&Number.isSafeInteger(row.revision)?row:null;
 }catch{return null;}
}
async function readEvents(patient:string,caseId:string){
 const out:{revision:number;operation:string;occurredAt:string}[]=[];
 try{
  let cursor=0;
  for(let page=0;page<20;page++){
   const r=await fetch("/api/clinical/triage/"+encodeURIComponent(patient)+"/"+encodeURIComponent(caseId)+"/history?afterRevision="+cursor,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   const v=r.status===200?await r.json() as {caseId?:unknown;history?:unknown;nextAfterRevision?:unknown}:null;
   if(!v||v.caseId!==caseId||!Array.isArray(v.history))return null;
   for(const e of v.history as Record<string,unknown>[])if(e&&Number.isSafeInteger(e.revision)&&typeof e.operation==="string"&&typeof e.occurredAt==="string")
    out.push({revision:Number(e.revision),operation:e.operation,occurredAt:e.occurredAt});
   if(v.nextAfterRevision===null)return out;
   if(!Number.isSafeInteger(v.nextAfterRevision)||Number(v.nextAfterRevision)<=cursor)return null;
   cursor=Number(v.nextAfterRevision);
  }
  return null;
 }catch{return null;}
}
/** Assesses a waiting patient again, with what changed. */
export function TriageReassessmentDrawn({lang:asked}:{lang?:Lang}){
 const lang=useLang(asked),t=TEXT[lang];
 const [row,setRow]=useState<TriageRow|null>(null);
 const [changed,setChanged]=useState(""),[temp,setTemp]=useState(""),[bp,setBp]=useState(""),[pulse,setPulse]=useState(""),[acuity,setAcuity]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState("");
 const {labels,standard}=useAcuityLabels();
 const {ledger,postFor}=useTriagePost();
 const submit=async()=>{
  if(busy)return;
  if(!row){setError(t.needCase);return;}
  if(!changed.trim()){setError(t.needChanged);return;}
  // The note keeps 2000 characters with the readings, whole or refused; the reason of the step is its first 500 characters.
  const readings=[[t.temp,temp],[t.bp,bp],[t.pulse,pulse]].filter(([,v])=>v.trim()).map(([k,v])=>k+": "+v.trim()).join("; "),findings=[changed.trim(),readings].filter(Boolean).join("\n");
  const long=tooLong(lang,t.changed,findings,2000);if(long){setError(long);return;}
  setBusy(true);setError("");setDone("");
  try{
   const info=await readCaseInfo(row.patientId,row.caseId);
   if(!info){setError(t.e404);return;}
   const events=await readEvents(row.patientId,row.caseId);
   const prog=events?deriveProgress(events):null;
   const all=againSteps(findings,changed.trim().slice(0,500));
   const steps:{action:string;extra?:Record<string,unknown>}[]=[];
   if(!prog||prog.reassessment==="NONE")steps.push(all[0],all[1]);
   if(steps.length===0&&(!prog||prog.reassessment==="REQUESTED"))steps.push(all[1]);
   steps.push(all[2],all[3]);
   if(acuity&&["PRIORITIZED","ASSIGNED"].includes(info.stage))steps.push({action:"CLINICIAN_PRIORITY_REVISED",extra:{text:acuity,rationale:changed.trim().slice(0,500)}});
   const result=await runSteps({patientId:info.patientId,caseId:info.caseId,revision:info.revision},"M03-S04",steps,ledger,postFor);
   if(result.kind!=="done"){setError((result.sent?t.partial+" ":"")+triageError(t,result.kind==="refused"?result.status:503));return;}
   setDone(t.saved);
  }catch{setError(t.e503);}
  finally{setBusy(false);}
 };
 return <form className={cx.card} onSubmit={e=>{e.preventDefault();void submit();}} aria-label={t.reassessTitle} noValidate>
  <TriageCasePicker id="tr-case" lang={lang} label={t.patient} value={row?.caseId??""} onChange={r=>{setRow(r);setError("");setDone("");}}/>
  <div className={cx.formGrid}>
   <div className={cx.full}><Field id="tr-changed" label={t.changed}><textarea id="tr-changed" className={cx.in} maxLength={2000} value={changed} onChange={e=>setChanged(e.target.value)}/></Field></div>
   <Field id="tr-temp" label={t.temp}><input id="tr-temp" className={cx.in} inputMode="decimal" value={temp} onChange={e=>setTemp(e.target.value)}/></Field>
   <Field id="tr-bp" label={t.bp}><input id="tr-bp" className={cx.in} value={bp} onChange={e=>setBp(e.target.value)}/></Field>
   <Field id="tr-pulse" label={t.pulse}><input id="tr-pulse" className={cx.in} inputMode="numeric" value={pulse} onChange={e=>setPulse(e.target.value)}/></Field>
   <Field id="tr-acuity" label={t.newAcuity}><select id="tr-acuity" className={cx.in} value={acuity} onChange={e=>setAcuity(e.target.value)} disabled={labels===null||labels===undefined}>
    <option value="">{labels===null?t.noPolicy:"—"}</option>{(labels??[]).map(l=><option key={l.code} value={l.code}>{lang==="fr"?l.labelFr:l.labelEn}</option>)}</select>
    <small>{t.reassessHint}</small></Field>
   <div className={cx.full}><StandardValuesNote show={standard} lang={lang}/></div>
  </div>
  {error&&<p role="alert">{error}</p>}{done&&<p role="status">{done}</p>}
  <div className={cx.formActs}><Btn primary icon={Save} type="submit" busy={busy}>{t.saveReassessment}</Btn></div>
 </form>;
}
export default TriageAssessmentDrawn;
