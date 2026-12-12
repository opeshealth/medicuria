"use client";
import {useCallback,useEffect,useRef,useState,type MouseEvent} from "react";
import Link from "next/link";
import {BedDouble,CircleAlert,CircleCheck,FileText,MessagesSquare,RefreshCw,Send} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {csrfHeader} from "../../lib/clinical-bff";
import {showTime} from "../../lib/facility-profile";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {isEncounterNavigation} from "../encounters/encounter-context";
import {defaultPoint,fill,sendToPoint,type SignedPlacement} from "../../lib/triage-handoff.mjs";
import {loadSignedCases,type ConsultationPoint as Point,type SignedRow as Row} from "./signed-cases";
import styles from "./TriageAssessmentWorkspace.module.css";

/**
 * M03-S03 after signing: move a signed patient to another consultation point, or send one who was signed without a point. Signing itself
 * sends the patient ("Sign and send to the doctor"), so this form is the exception path. The list is the signed assessments read by
 * loadSignedCases (a missing priority never holds a patient back), each shown with where the patient is now.
 * One patient has one live ticket: sending a waiting patient to another point moves that ticket, and a patient with the doctor is not listed.
 * Only the priority already recorded on the case is passed on; this form never lets anyone choose one. Eligibility, payment and the
 * emergency rule are decided by clinical-core; the answer is repeated here in words.
 */
const TEXT={
 en:{title:"Move to another consultation point",hint:"Signed patients. A patient who is waiting is moved to the point you choose; a patient not yet sent is sent there. The patient joins the doctor's queue once payment allows; an emergency joins at once.",patient:"Patient",point:"Consultation point",none:"Select",send:"Send to the doctor",move:"Move to this point",
  empty:"No signed patient is waiting to be sent or moved.",noPoint:"No active consultation point. Ask the administrator to create one.",failed:"The list of patients or consultation points could not be loaded. This does not mean nobody is waiting.",
  emergency:"Emergency",arrived:"arrived",doctors:"Doctors",noDoctor:"No doctor is assigned to this point yet. Ask the administrator to assign one.",unranked:"No priority is recorded yet. The patient is not held back for that.",
  atPoint:"waiting for {point}",notSent:"not in a doctor's queue yet",
  needPatient:"Select the patient.",needPoint:"Select a consultation point.",
  retry:"Try again",truncated:"The list is long; not every case is shown.",
  queued:"{patient} is now waiting for {point}.",moved:"{patient} was moved to {point}.",already:"{patient} is already waiting for {point}.",
  heldPayment:"{patient} will appear in {point}'s queue when payment is confirmed.",heldVitals:"{patient} will appear in {point}'s queue when the triage assessment is signed.",heldTriage:"{patient} will appear in {point}'s queue when triage is recorded.",held:"{patient} will appear in {point}'s queue when vital signs and payment allow.",
  inConsultation:"Already with the doctor.",alreadyConsulted:"This visit has already been seen by a doctor.",pointClosed:"That consultation point is closed. Choose another.",
  signin:"Your session has ended. Sign in again.",denied:"Your role cannot send this patient, or the patient is no longer in your care area.",refused:"The patient was not sent. Check the updated list and try again.",
  unreachable:"The answer did not arrive. Press the button again: the patient is never queued twice.",
  toHandover:"Open handover",toChart:"Open consultation chart",toBeds:"Open bed board"},
 fr:{title:"Déplacer vers un autre point de consultation",hint:"Patients dont l'évaluation est signée. Un patient en attente est déplacé vers le point choisi ; un patient pas encore envoyé y est envoyé. Le patient rejoint la file du médecin dès que le paiement le permet ; une urgence la rejoint aussitôt.",patient:"Patient",point:"Point de consultation",none:"Sélectionner",send:"Envoyer au médecin",move:"Déplacer vers ce point",
  empty:"Aucun patient signé n'est à envoyer ou à déplacer.",noPoint:"Aucun point de consultation actif. Demandez à l'administrateur d'en créer un.",failed:"La liste des patients ou des points de consultation n'a pas pu être chargée. Cela ne signifie pas que personne n'attend.",
  emergency:"Urgence",arrived:"arrivé",doctors:"Médecins",noDoctor:"Aucun médecin n'est affecté à ce point. Demandez à l'administrateur d'en affecter un.",unranked:"Aucune priorité n'est encore enregistrée. Le patient n'est pas retenu pour autant.",
  atPoint:"en attente pour {point}",notSent:"pas encore dans la file d'un médecin",
  needPatient:"Sélectionnez le patient.",needPoint:"Sélectionnez un point de consultation.",
  retry:"Réessayer",truncated:"La liste est longue ; tous les dossiers ne sont pas affichés.",
  queued:"{patient} est maintenant en attente pour {point}.",moved:"{patient} a été déplacé vers {point}.",already:"{patient} est déjà en attente pour {point}.",
  heldPayment:"{patient} apparaîtra dans la file de {point} dès que le paiement sera confirmé.",heldVitals:"{patient} apparaîtra dans la file de {point} dès que l'évaluation de triage sera signée.",heldTriage:"{patient} apparaîtra dans la file de {point} dès que le triage sera enregistré.",held:"{patient} apparaîtra dans la file de {point} dès que les signes vitaux et le paiement le permettront.",
  inConsultation:"Déjà avec le médecin.",alreadyConsulted:"Cette visite a déjà été vue par un médecin.",pointClosed:"Ce point de consultation est fermé. Choisissez-en un autre.",
  signin:"Votre session a expiré. Reconnectez-vous.",denied:"Votre rôle ne permet pas d'envoyer ce patient, ou le patient n'est plus dans votre secteur de soins.",refused:"Le patient n'a pas été envoyé. Vérifiez la liste mise à jour et réessayez.",
  unreachable:"La réponse n'est pas arrivée. Appuyez de nouveau sur le bouton : le patient n'est jamais mis deux fois en file.",
  toHandover:"Ouvrir la transmission",toChart:"Ouvrir le dossier consultation",toBeds:"Ouvrir le tableau des lits"}
} as const;
const BASE="/api/clinical/triage/consultation";
/** Longer than the web service waits for clinical-core, so its own answer normally arrives first. */
const REPLY_WAIT_MS=20_000;

export function ConsultationAssignStep({lang,refreshKey,preselect=null}:{lang:"en"|"fr";refreshKey:number;
 /** A signed case to bring into this form (the nurse pressed "Send to the doctor"); a new token asks again. */
 preselect?:{caseId:string;token:number}|null}){
 const t=TEXT[lang];
 const [rows,setRows]=useState<Row[]>([]),[points,setPoints]=useState<Point[]>([]),[state,setState]=useState<"loading"|"ready"|"failed"|"hidden">("loading"),[truncated,setTruncated]=useState(false);
 /** Where each signed case is now; no entry when that could not be read, and then nothing is said about it. */
 const [places,setPlaces]=useState<Partial<Record<string,SignedPlacement>>>({});
 const [caseId,setCaseId]=useState(""),[pointChoice,setPointChoice]=useState<string|null>(null),[busy,setBusy]=useState(false);
 const [notice,setNotice]=useState<{kind:"ok"|"error";text:string}|null>(null);
 const [lastSent,setLastSent]=useState<{patientId:string;caseId:string}|null>(null);
 const sending=useRef(false),applied=useRef(0);
 const formRef=useRef<HTMLFormElement>(null),pointRef=useRef<HTMLSelectElement>(null);
 const [missing,setMissing]=useState(false);

 const load=useCallback(async()=>{
  const read=await loadSignedCases();
  if(read.state!=="ready"){setState(read.state);return;}
  // A patient who is with the doctor cannot be moved and is not listed.
  setRows(read.rows.filter(r=>read.places[r.caseId]?.kind!=="withDoctor"));setPlaces(read.places);setTruncated(read.truncated);setPoints(read.points);setState("ready");
 },[]);
 useEffect(()=>{void load();},[load,refreshKey]);
 useAutoRefresh(load,state!=="hidden");
 // "Send to the doctor" on the signed-assessment panel brings that patient here once, as soon as the list holds the case.
 useEffect(()=>{
  if(!preselect||applied.current===preselect.token||!rows.some(r=>r.caseId===preselect.caseId))return;
  applied.current=preselect.token;setCaseId(preselect.caseId);setNotice(null);
  requestAnimationFrame(()=>{formRef.current?.scrollIntoView({block:"start"});pointRef.current?.focus();});
 },[preselect,rows]);
 const who=usePatientIdentities(rows.map(r=>r.patientId));
 const row=rows.find(r=>r.caseId===caseId)??null;
 const pointId=pointChoice!==null&&points.some(p=>p.pointId===pointChoice)?pointChoice:pointChoice===null?defaultPoint(points,null):"";
 const point=points.find(p=>p.pointId===pointId)??null;
 const doctors=point?.staff.filter(s=>s.role==="DOCTOR").map(s=>s.displayName)??[];
 const name=(p:{nameEn:string;nameFr:string})=>lang==="fr"?p.nameFr:p.nameEn;
 const place=(r:Row)=>{const where=places[r.caseId];return !where?"":where.kind==="notSent"?" · "+t.notSent:" · "+fill(t.atPoint,{point:name(where)});};
 const waitingElsewhere=!!row&&places[row.caseId]?.kind==="sent";

 async function submit(e:React.FormEvent){
  e.preventDefault();
  if(sending.current)return;
  if(!row||!point){setMissing(true);return;}
  setMissing(false);
  sending.current=true;setBusy(true);setNotice(null);
  const names={patient:who[row.patientId]?.name??patientLabel(undefined,lang),point:name(point)};
  try{
   // The same request is sent again when the reply is lost; one live ticket per patient means the repeat duplicates nothing.
   const result=await sendToPoint({patientId:row.patientId,pointId:point.pointId,source:"TRIAGE",triageCaseId:row.caseId,emergency:row.emergency===true,...(row.priorityCode?{priorityCode:row.priorityCode}:{})},
    text=>fetch(BASE+"/queue",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",body:text,signal:AbortSignal.timeout(REPLY_WAIT_MS)}));
   if(result.kind==="unreachable"){setNotice({kind:"error",text:t.unreachable});return;}
   if(result.kind==="refused"){
    setNotice({kind:"error",text:t[result.reason]});
    if(result.reason==="pointClosed")setPointChoice("");
   }else if(result.kind==="inConsultation")setNotice({kind:"error",text:t.inConsultation});
   else{
    setLastSent({patientId:row.patientId,caseId:row.caseId});
    setNotice({kind:"ok",text:fill(t[result.kind],names)});
    setCaseId("");setPointChoice(null);
   }
   await load();
  }finally{sending.current=false;setBusy(false);}
 }

 const handoffClick=(patientId:string)=>(e:MouseEvent<HTMLAnchorElement>)=>{if(isEncounterNavigation(e))setPatientHandoff(patientId);};

 if(state==="hidden"||state==="loading")return null;
 return <form ref={formRef} className={styles.card} onSubmit={e=>void submit(e)} noValidate aria-label={t.title} data-m03-move="">
  <h2><Send aria-hidden="true"/>{t.title}</h2><p className={styles.hint}>{t.hint}</p>
  {state==="failed"?<StateMessage kind="error" message={t.failed} action={<button type="button" className={styles.secondary} onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.retry}</button>}/>:
   rows.length===0?<StateMessage kind="empty" message={t.empty}/>:
   points.length===0?<StateMessage kind="unavailable" message={t.noPoint}/>:
   <><div className={styles.grid}>
     <div className={styles.field}><label htmlFor="m03-s03-waiting">{t.patient}</label>
      <select id="m03-s03-waiting" value={caseId} aria-invalid={missing&&!row?true:undefined} onChange={e=>{setCaseId(e.target.value);setNotice(null);}}><option value="">{t.none}</option>
       {rows.map(r=><option key={r.caseId} value={r.caseId}>{(r.emergency?t.emergency+" · ":"")+patientLabel(who[r.patientId],lang)+" · "+t.arrived+" "+showTime(r.arrivedAt)+place(r)}</option>)}</select>
      {missing&&!row&&<span className={styles.error} role="alert">{t.needPatient}</span>}</div>
     <div className={styles.field}><label htmlFor="m03-s03-point">{t.point}</label>
      <select id="m03-s03-point" ref={pointRef} value={pointId} aria-invalid={missing&&!point?true:undefined} onChange={e=>{setPointChoice(e.target.value);setNotice(null);}}><option value="">{t.none}</option>
       {points.map(p=><option key={p.pointId} value={p.pointId}>{name(p)}</option>)}</select>
      {point&&doctors.length>0&&<span className={styles.hint}>{t.doctors}: {doctors.join(", ")}</span>}
      {missing&&!point&&<span className={styles.error} role="alert">{t.needPoint}</span>}</div>
    </div>
    {point&&doctors.length===0&&<p className={styles.note} role="note"><CircleAlert aria-hidden="true"/>{t.noDoctor}</p>}
    {row&&!row.priorityCode&&<p className={styles.hint} role="note">{t.unranked}</p>}
    {truncated&&<p className={styles.hint} role="note">{t.truncated}</p>}
    <div className={styles.actions}><button type="submit" className={styles.secondary} disabled={busy} aria-busy={busy||undefined}><Send aria-hidden="true"/>{waitingElsewhere?t.move:t.send}</button></div></>}
  <div aria-live="polite">{notice&&<p className={notice.kind==="error"?styles.alert:styles.ok} role={notice.kind==="error"?"alert":"status"}>{notice.kind==="error"?<CircleAlert aria-hidden="true"/>:<CircleCheck aria-hidden="true"/>}{notice.text}</p>}</div>
  {lastSent&&notice?.kind==="ok"&&(
   <nav className={styles.handoffBar} aria-label={t.title}>
    <Link className={styles.handoffLink} href={`${screenPath("M03-S05")}?${new URLSearchParams({patient:lastSent.patientId,case:lastSent.caseId}).toString()}`} onClick={handoffClick(lastSent.patientId)}><MessagesSquare aria-hidden="true"/>{t.toHandover}</Link>
    <Link className={styles.handoffLink} href={`${screenPath("M05-S01")}?${new URLSearchParams({patientId:lastSent.patientId}).toString()}`} onClick={handoffClick(lastSent.patientId)}><FileText aria-hidden="true"/>{t.toChart}</Link>
    <Link className={styles.handoffLink} href={`${screenPath("M04-S04")}?${new URLSearchParams({patientId:lastSent.patientId}).toString()}`} onClick={handoffClick(lastSent.patientId)}><BedDouble aria-hidden="true"/>{t.toBeds}</Link>
   </nav>
  )}
 </form>;
}
export default ConsultationAssignStep;
