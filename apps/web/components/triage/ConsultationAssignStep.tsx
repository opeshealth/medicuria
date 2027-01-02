"use client";
import {useCallback,useEffect,useRef,useState,type MouseEvent} from "react";
import Link from "next/link";
import {BedDouble,CircleAlert,CircleCheck,FileText,MessagesSquare,RefreshCw,Send,TriangleAlert} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {serverMessage} from "../../lib/clinical/server-message";
import {csrfHeader} from "../../lib/clinical-bff";
import {showTime} from "../../lib/facility-profile";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {IfOpen} from "../app-shell/IfOpen";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {isEncounterNavigation} from "../encounters/encounter-context";
import {doctorRoomsFirst,roomLabel,roomWarning} from "../../lib/consultation-rooms.mjs";
import {bringStep,defaultPoint,fill,moveAction,readOrder,sendToPoint,type SignedStanding} from "../../lib/triage-handoff.mjs";
import {loadSignedCases,type ConsultationPoint as Point,type SignedRow as Row} from "./signed-cases";
import {ConsentCheckNotice} from "./ConsentCheckNotice";
import styles from "./TriageAssessmentWorkspace.module.css";

/**
 * M03-S03 after signing: move a signed patient to another consultation point, or send one who was signed without a point. Signing itself
 * sends the patient ("Sign and send to the doctor"), so this form is the exception path. The list is the signed assessments read by
 * loadSignedCases (a missing priority never holds a patient back), each shown with where the patient is now.
 * One patient has one live ticket: sending a waiting patient to another point moves that ticket, and a patient with the doctor is not listed.
 * Only the priority already recorded on the case is passed on; this form never lets anyone choose one. Eligibility, payment and the
 * emergency rule are decided by clinical-core; the answer is repeated here in words.
 * Messages are kept as the name of their sentence, so they follow a change of language.
 */
const TEXT={
 en:{title:"Move to another consultation point",hint:"Patients whose triage assessment is signed. A patient who is waiting is moved to the point you choose; a patient not yet sent is sent there. The patient joins the doctor's queue once payment is confirmed at the cashier; an emergency joins at once.",patient:"Patient",point:"Consultation point",none:"Select",
  send:"Send to the doctor",move:"Move to this point",choose:"Send or move the patient",
  empty:"No patient with a signed assessment is waiting to be sent or moved.",noPoint:"No active consultation point. Ask the administrator to create one.",failed:"The list of patients or consultation points could not be loaded. This does not mean nobody is waiting.",
  emergency:"Emergency",arrived:"arrival",doctors:"Doctors: {names}",noDoctor:"No doctor is assigned to this point yet. Ask the administrator to assign one.",unranked:"No priority is recorded yet. The patient is not held back for that.",
  now:"Now: {place}",pWaiting:"waiting for the doctor at {point}",pWaitingAny:"waiting for the doctor",pHeldPayment:"waiting for payment at the cashier",pHeldVitals:"waiting for the triage record to be checked",pHeldTriage:"waiting for the triage record to be read",pConsulted:"seen by the doctor",
  pNotSent:"not in a doctor's queue",pNotInQueue:"not in a doctor's queue (not sent, or waiting for payment)",pUnknown:"where the patient is could not be checked just now",
  needPatient:"Select the patient.",needPoint:"Select a consultation point.",
  retry:"Try again",truncated:"The list is long; not every case is shown.",
  absent:"This patient is not in the list of signed assessments that can be sent from here; the list has just been read again. The patient may already be with a doctor, or the assessment may not be signed yet.",
  hidden:"Your role cannot read the signed assessments here, so the patient cannot be sent from this screen. Ask a colleague who sends patients to the doctor.",
  thisPatient:"This patient",thePoint:"this consultation point",
  queued:"{patient} is now waiting for {point}.",moved:"{patient} was moved to {point}.",already:"{patient} is already waiting for {point}.",
  heldPayment:"{patient} will appear in {point}'s queue when payment is confirmed at the cashier.",
  heldVitals:"{patient} will appear in {point}'s queue once the triage record has been checked. Nothing more is needed from you.",
  heldTriage:"{patient} will appear in {point}'s queue once the triage record has been read. Nothing more is needed from you.",
  held:"{patient} is not in {point}'s queue yet. The patient joins it once the triage record and payment allow.",
  inConsultation:"Already with the doctor.",alreadyConsulted:"This visit has already been seen by a doctor.",pointClosed:"That consultation point is closed. Choose another.",
  signin:"Your session has ended. Sign in again.",denied:"Your role cannot send this patient, or the patient is no longer in your care area.",refused:"The patient was not sent. Check the updated list and try again.",
  unreachable:"The answer did not arrive. Press the button again: the patient is never queued twice.",
  toHandover:"Open handover",toChart:"Open consultation chart",toBeds:"Open bed board"},
 fr:{title:"Déplacer vers un autre point de consultation",hint:"Patients dont l'évaluation de triage est signée. Un patient en attente est déplacé vers le point choisi\u00a0; un patient pas encore envoyé y est envoyé. Le patient rejoint la file du médecin dès que le paiement est confirmé à la caisse\u00a0; une urgence la rejoint aussitôt.",patient:"Patient",point:"Point de consultation",none:"Sélectionner",
  send:"Envoyer au médecin",move:"Déplacer vers ce point",choose:"Envoyer ou déplacer le patient",
  empty:"Aucun patient dont l'évaluation est signée n'est à envoyer ou à déplacer.",noPoint:"Aucun point de consultation actif. Demandez à l'administrateur d'en créer un.",failed:"La liste des patients ou des points de consultation n'a pas pu être chargée. Cela ne signifie pas que personne n'attend.",
  emergency:"Urgence",arrived:"arrivée",doctors:"Médecins\u00a0: {names}",noDoctor:"Aucun médecin n'est affecté à ce point. Demandez à l'administrateur d'en affecter un.",unranked:"Aucune priorité n'est encore enregistrée. Le patient n'est pas retenu pour autant.",
  now:"Actuellement\u00a0: {place}",pWaiting:"en attente du médecin ({point})",pWaitingAny:"en attente du médecin",pHeldPayment:"en attente de paiement à la caisse",pHeldVitals:"en attente de la vérification du dossier de triage",pHeldTriage:"en attente de la lecture du dossier de triage",pConsulted:"vu par le médecin",
  pNotSent:"dans la file d'aucun médecin",pNotInQueue:"dans la file d'aucun médecin (pas envoyé, ou en attente de paiement)",pUnknown:"l'emplacement du patient n'a pas pu être vérifié pour l'instant",
  needPatient:"Sélectionnez le patient.",needPoint:"Sélectionnez un point de consultation.",
  retry:"Réessayer",truncated:"La liste est longue\u00a0; tous les dossiers ne sont pas affichés.",
  absent:"Ce patient n'est pas dans la liste des évaluations signées qui peuvent être envoyées d'ici\u00a0; la liste vient d'être relue. Le patient est peut-être déjà avec un médecin, ou l'évaluation n'est pas encore signée.",
  hidden:"Votre rôle ne permet pas de lire ici les évaluations signées\u00a0: le patient ne peut pas être envoyé depuis cet écran. Adressez-vous à un collègue qui envoie les patients au médecin.",
  thisPatient:"Ce patient",thePoint:"ce point de consultation",
  queued:"{patient} est maintenant en attente pour {point}.",moved:"{patient} a été déplacé vers {point}.",already:"{patient} est déjà en attente pour {point}.",
  heldPayment:"{patient} apparaîtra dans la file de {point} dès que le paiement sera confirmé à la caisse.",
  heldVitals:"{patient} apparaîtra dans la file de {point} dès que le dossier de triage aura été vérifié. Vous n'avez rien d'autre à faire.",
  heldTriage:"{patient} apparaîtra dans la file de {point} dès que le dossier de triage aura été lu. Vous n'avez rien d'autre à faire.",
  held:"{patient} n'est pas encore dans la file de {point}. Le patient la rejoint dès que le dossier de triage et le paiement le permettent.",
  inConsultation:"Déjà avec le médecin.",alreadyConsulted:"Cette visite a déjà été vue par un médecin.",pointClosed:"Ce point de consultation est fermé. Choisissez-en un autre.",
  signin:"Votre session a expiré. Reconnectez-vous.",denied:"Votre rôle ne permet pas d'envoyer ce patient, ou le patient n'est plus dans votre secteur de soins.",refused:"Le patient n'a pas été envoyé. Vérifiez la liste mise à jour et réessayez.",
  unreachable:"La réponse n'est pas arrivée. Appuyez de nouveau sur le bouton\u00a0: le patient n'est jamais mis deux fois en file.",
  toHandover:"Ouvrir la transmission",toChart:"Ouvrir le dossier consultation",toBeds:"Ouvrir le tableau des lits"}
} as const;
const BASE="/api/clinical/triage/consultation";
/** Longer than the web service waits for clinical-core, so its own answer normally arrives first. */
const REPLY_WAIT_MS=20_000;
type Sentence="queued"|"moved"|"already"|"heldPayment"|"heldVitals"|"heldTriage"|"held"|"inConsultation"|"alreadyConsulted"|"deceased"|"pointClosed"|"signin"|"denied"|"refused"|"unreachable";
/** ok: the patient is in the queue. warning: recorded, but the patient is not in the queue yet. error: nothing was done. */
const TONE:Record<Sentence,"ok"|"warning"|"error">={queued:"ok",moved:"ok",already:"ok",heldPayment:"warning",heldVitals:"warning",heldTriage:"warning",held:"warning",
 inConsultation:"error",alreadyConsulted:"error",deceased:"error",pointClosed:"error",signin:"error",denied:"error",refused:"error",unreachable:"error"};
/** The answer to one press, kept as the name of its sentence with the patient and the point it speaks of. */
type Notice={key:Sentence;patientId:string;point:{nameEn:string;nameFr:string}};

/** Sends an assessed patient to a consultation point. */
export function ConsultationAssignStep({lang,refreshKey,preselect=null}:{lang:"en"|"fr";refreshKey:number;
 /**
  * A signed case to bring into this form; a new token asks again. With `focus` false (the screen brings the patient in by itself after
  * signing) the form is filled without scrolling or moving focus; otherwise the nurse pressed "Send to the doctor" and is taken here.
  */
 preselect?:{caseId:string;token:number;focus?:boolean}|null}){
 const t=TEXT[lang];
 const [rows,setRows]=useState<Row[]>([]),[points,setPoints]=useState<Point[]>([]),[state,setState]=useState<"loading"|"ready"|"failed"|"hidden">("loading"),[truncated,setTruncated]=useState(false),[unchecked,setUnchecked]=useState(0);
 /** Where each signed case stands now; no entry when that could not be read, and then the form says so. */
 const [standings,setStandings]=useState<Partial<Record<string,SignedStanding>>>({});
 /** Completed reads of the list, so that "not in the list" is said only about a list read after the request. */
 const [loads,setLoads]=useState(0);
 const [caseId,setCaseId]=useState(""),[pointChoice,setPointChoice]=useState<string|null>(null),[busy,setBusy]=useState(false);
 const [notice,setNotice]=useState<Notice|null>(null);
 const [lastSent,setLastSent]=useState<{patientId:string;caseId:string}|null>(null);
 /** The case brought in by `preselect`: its send button is the filled one. */
 const [brought,setBrought]=useState("");
 /** The token of a `preselect` whose case the freshly read list does not hold. */
 const [absent,setAbsent]=useState(0);
 const sending=useRef(false),applied=useRef(0),asked=useRef<{token:number;at:number}|null>(null);
 const formRef=useRef<HTMLFormElement>(null),patientRef=useRef<HTMLSelectElement>(null),pointRef=useRef<HTMLSelectElement>(null),absentRef=useRef<HTMLDivElement>(null);
 const [missing,setMissing]=useState(false);
 const [order]=useState(readOrder);

 const load=useCallback(async()=>{
  // Only the newest read started is shown: a slow older answer never replaces a newer one.
  const turn=order.start();
  const read=await loadSignedCases();
  if(!order.newest(turn))return;
  setLoads(n=>n+1);
  if(read.state!=="ready"){setState(read.state);return;}
  // A patient who is with the doctor cannot be moved and is not listed.
  setRows(read.rows.filter(r=>read.standings[r.caseId]?.kind!=="withDoctor"));setStandings(read.standings);setTruncated(read.truncated);setUnchecked(read.unanswered);setPoints(doctorRoomsFirst(read.points));setState("ready");
 },[order]);
 useEffect(()=>{void load();},[load,refreshKey]);
 useAutoRefresh(load,state!=="hidden");
 // A case asked for by the screen is brought in once, as soon as the list holds it. A list that does not hold it is read again first;
 // if it still does not, the nurse is told instead of the press doing nothing.
 useEffect(()=>{
  if(!preselect)return;
  const take=preselect.focus!==false;
  // A role that cannot read the lists: the form is not offered, and the press is answered once with the reason.
  if(state==="hidden"){
   if(applied.current!==preselect.token){applied.current=preselect.token;if(take)requestAnimationFrame(()=>{absentRef.current?.scrollIntoView({block:"center"});absentRef.current?.focus();});}
   return;
  }
  const step=bringStep({wanted:preselect,appliedToken:applied.current,inList:rows.some(r=>r.caseId===preselect.caseId),ready:state==="ready",loads,askedAt:asked.current?.token===preselect.token?asked.current.at:null});
  if(step==="apply"){
   applied.current=preselect.token;setCaseId(preselect.caseId);setBrought(preselect.caseId);setNotice(null);setAbsent(0);setMissing(false);
   if(take)requestAnimationFrame(()=>{formRef.current?.scrollIntoView({block:"start"});pointRef.current?.focus();});
  }else if(step==="read"){
   asked.current={token:preselect.token,at:loads};void load();
   if(take)requestAnimationFrame(()=>formRef.current?.scrollIntoView({block:"start"}));
  }else if(step==="absent"){
   applied.current=preselect.token;setAbsent(preselect.token);
   if(take)requestAnimationFrame(()=>{absentRef.current?.scrollIntoView({block:"center"});absentRef.current?.focus();});
  }
 },[preselect,rows,state,loads,load]);
 const bringAgain=()=>{if(!preselect)return;applied.current=0;asked.current={token:preselect.token,at:loads};setAbsent(0);void load();};
 const who=usePatientIdentities(rows.map(r=>r.patientId));
 const row=rows.find(r=>r.caseId===caseId)??null;
 const pointId=pointChoice!==null&&points.some(p=>p.pointId===pointChoice)?pointChoice:pointChoice===null?defaultPoint(points,null):"";
 const point=points.find(p=>p.pointId===pointId)??null;
 const doctors=point?.staff.filter(s=>s.role==="DOCTOR").map(s=>s.displayName)??[];
 const name=(p:{nameEn:string;nameFr:string})=>(lang==="fr"?p.nameFr:p.nameEn)||t.thePoint;
 /** Where the patient is now, in a few words: after the name in the list, and as a line under it for the chosen patient. */
 const place=(r:Row)=>{const s=standings[r.caseId];
  return !s?"":s.kind==="waiting"?((lang==="fr"?s.nameFr:s.nameEn)?fill(t.pWaiting,{point:name(s)}):t.pWaitingAny):s.kind==="heldPayment"?t.pHeldPayment:s.kind==="heldVitals"?t.pHeldVitals:s.kind==="heldTriage"?t.pHeldTriage:s.kind==="consulted"?t.pConsulted:s.kind==="notSent"?t.pNotSent:s.kind==="notInQueue"?t.pNotInQueue:"";};
 const action=moveAction(!!row,row?standings[row.caseId]?.kind:undefined);
 const tone=notice?TONE[notice.key]:null;
 const absentNow=!!preselect&&absent===preselect.token;

 async function submit(e:React.FormEvent){
  e.preventDefault();
  if(sending.current)return;
  if(!row||!point){setMissing(true);requestAnimationFrame(()=>(!row?patientRef:pointRef).current?.focus());return;}
  setMissing(false);
  sending.current=true;setBusy(true);setNotice(null);
  const about={patientId:row.patientId,point:{nameEn:point.nameEn,nameFr:point.nameFr}};
  try{
   // The same request is sent again when the reply is lost; one live ticket per patient means the repeat duplicates nothing.
   const result=await sendToPoint({patientId:row.patientId,pointId:point.pointId,source:"TRIAGE",triageCaseId:row.caseId,emergency:row.emergency===true,...(row.priorityCode?{priorityCode:row.priorityCode}:{})},
    text=>fetch(BASE+"/queue",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",body:text,signal:AbortSignal.timeout(REPLY_WAIT_MS)}));
   if(result.kind==="unreachable"){setNotice({key:"unreachable",...about});return;}
   if(result.kind==="refused"){
    setNotice({key:result.reason,...about});
    if(result.reason==="pointClosed")setPointChoice("");
   }else if(result.kind==="inConsultation")setNotice({key:"inConsultation",...about});
   else{
    setLastSent({patientId:row.patientId,caseId:row.caseId});
    setNotice({key:result.kind,...about});
    setCaseId("");setPointChoice(null);setBrought("");
   }
   await load();
  }finally{sending.current=false;setBusy(false);}
 }

 const handoffClick=(patientId:string)=>(e:MouseEvent<HTMLAnchorElement>)=>{if(isEncounterNavigation(e))setPatientHandoff(patientId);};

 if(state==="loading")return null;
 // A role that cannot read the lists is not offered the form; a press that asked for a patient is still answered.
 if(state==="hidden")return preselect?<div ref={absentRef} tabIndex={-1} className={styles.card} data-m03-move="hidden"><p className={styles.warn} role="note"><TriangleAlert aria-hidden="true"/>{t.hidden}</p></div>:null;
 const chosenPlace=row?(place(row)||t.pUnknown):"";
 return <form ref={formRef} className={styles.card} onSubmit={e=>void submit(e)} noValidate aria-label={t.title} data-m03-move="">
  <h2><Send aria-hidden="true"/>{t.title}</h2><p className={styles.hint}>{t.hint}</p>
  {absentNow&&<div ref={absentRef} tabIndex={-1} data-m03-move-absent=""><StateMessage kind="unavailable" message={t.absent} action={<button type="button" className={styles.secondary} onClick={bringAgain}><RefreshCw aria-hidden="true"/>{t.retry}</button>}/></div>}
  {state==="failed"?<StateMessage kind="error" message={t.failed} action={<button type="button" className={styles.secondary} onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.retry}</button>}/>:
   rows.length===0&&unchecked?<ConsentCheckNotice count={unchecked} lang={lang} onRetry={()=>void load()}/>:
   rows.length===0?<StateMessage kind="empty" message={t.empty}/>:
   points.length===0?<StateMessage kind="unavailable" message={t.noPoint}/>:
   <><div className={styles.grid}>
     <div className={styles.field}><label htmlFor="m03-s03-waiting">{t.patient}</label>
      {/* The place comes straight after the name, so that a narrow screen does not cut it off. */}
      <select id="m03-s03-waiting" ref={patientRef} value={caseId} aria-invalid={missing&&!row?true:undefined} aria-describedby={missing&&!row?"m03-s03-waiting-err":row?"m03-s03-waiting-place":undefined}
       onChange={e=>{setCaseId(e.target.value);setBrought("");setNotice(null);}}><option value="">{t.none}</option>
       {rows.map(r=>{const where=place(r);return <option key={r.caseId} value={r.caseId}>{(r.emergency?t.emergency+" · ":"")+patientLabel(who[r.patientId],lang)+(where?" · "+where:"")+" · "+t.arrived+" "+showTime(r.arrivedAt)}</option>;})}</select>
      {row&&<span id="m03-s03-waiting-place" className={styles.hint}>{fill(t.now,{place:chosenPlace})}</span>}
      {missing&&!row&&<span id="m03-s03-waiting-err" className={styles.error}>{t.needPatient}</span>}</div>
     <div className={styles.field}><label htmlFor="m03-s03-point">{t.point}</label>
      <select id="m03-s03-point" ref={pointRef} value={pointId} aria-invalid={missing&&!point?true:undefined} aria-describedby={missing&&!point?"m03-s03-point-err":point&&doctors.length>0?"m03-s03-point-doctors":undefined}
       onChange={e=>{setPointChoice(e.target.value);setNotice(null);}}><option value="">{t.none}</option>
       {points.map(p=><option key={p.pointId} value={p.pointId}>{roomLabel(p,lang)}</option>)}</select>
      {point&&doctors.length>0&&<span id="m03-s03-point-doctors" className={styles.hint}>{fill(t.doctors,{names:doctors.join(", ")})}</span>}
      {missing&&!point&&<span id="m03-s03-point-err" className={styles.error}>{t.needPoint}</span>}</div>
    </div>
    {roomWarning(points,pointId,lang)&&<p className={styles.note} role="note" data-room-without-doctor=""><CircleAlert aria-hidden="true"/>{roomWarning(points,pointId,lang)}</p>}
    {row&&!row.priorityCode&&<p className={styles.hint} role="note">{t.unranked}</p>}
    {truncated&&<p className={styles.hint} role="note">{t.truncated}</p>}
    {/* Filled only for the patient the screen brought in after signing; the label says what the press will do. */}
    <div className={styles.actions}><button type="submit" className={row&&brought===row.caseId?styles.primary:styles.secondary} disabled={busy} aria-busy={busy||undefined}><Send aria-hidden="true"/>{action==="move"?t.move:action==="send"?t.send:t.choose}</button></div></>}
  {/* The answer sits beside the button that asked for it and is announced once: a refusal as an alert, anything else as a status. */}
  {notice&&tone&&<p className={tone==="error"?styles.alert:tone==="warning"?styles.warn:styles.ok} role={tone==="error"?"alert":"status"} data-m03-move-answer={tone}>
   {tone==="error"?<CircleAlert aria-hidden="true"/>:tone==="warning"?<TriangleAlert aria-hidden="true"/>:<CircleCheck aria-hidden="true"/>}
   {notice.key==="deceased"?serverMessage("patient_deceased",lang):fill(t[notice.key],{patient:who[notice.patientId]?.name??t.thisPatient,point:name(notice.point)})}</p>}
  {lastSent&&tone&&tone!=="error"&&(
   <nav className={styles.handoffBar} aria-label={t.title}>
    <Link className={styles.handoffLink} href={`${screenPath("M03-S05")}?${new URLSearchParams({patient:lastSent.patientId,case:lastSent.caseId}).toString()}`} onClick={handoffClick(lastSent.patientId)}><MessagesSquare aria-hidden="true"/>{t.toHandover}</Link>
    <IfOpen screen="M05-S01"><Link className={styles.handoffLink} href={`${screenPath("M05-S01")}?${new URLSearchParams({patientId:lastSent.patientId}).toString()}`} onClick={handoffClick(lastSent.patientId)}><FileText aria-hidden="true"/>{t.toChart}</Link></IfOpen>
    <IfOpen screen="M04-S04"><Link className={styles.handoffLink} href={`${screenPath("M04-S04")}?${new URLSearchParams({patientId:lastSent.patientId}).toString()}`} onClick={handoffClick(lastSent.patientId)}><BedDouble aria-hidden="true"/>{t.toBeds}</Link></IfOpen>
   </nav>
  )}
 </form>;
}
export default ConsultationAssignStep;
