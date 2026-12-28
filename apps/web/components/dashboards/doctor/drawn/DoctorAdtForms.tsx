"use client";
/**
 * The drawn admission, transfer and discharge forms (2-doctor.html: "Admission assessment",
 * "Transfer coordination" under Inpatients; "Discharge planning", "Discharge authorisation" under
 * Follow-ups), wired to the M04 ADT commands the encounter workbenches use
 * (POST /api/clinical/longitudinal/{patient}/{encounter}/adt-commands, fenced on the summary
 * revision; see encounter-commands.ts). The doctor's request approves the admission and accepts the transfer at once,
 * unless the hospital asks for a second person (rules encounter.admission_second_person and encounter.transfer_second_person); a discharge is
 * only authorised after a plan. Refusals are said in words.
 *
 * Fields the ADT commands do not carry are written into the text they do carry, under their own
 * words (the same folding the nurse handover uses): the condition on admission and the plan go into
 * the admission reason; the expected date, needs at home, follow-up and medicines to take home go
 * into the discharge plan. The transfer reason, care during the move and escort are saved after the request to clinical-core
 * transfer-details (V801, through /api/beds/proxy/transfer-details/{encounter}).
 * The discharge summary is written as a note draft on the visit (M05) before the
 * discharge is authorised.
 */
import {DateInput} from "../../../ui/DateInput";
import {useEffect,useRef,useState} from "react";
import {BedDouble,Check,ClipboardPlus,LogOut,RefreshCw,Send,X} from "lucide-react";
import {confirmAccessible} from "../../kit";
import {takeActivePatient} from "../../../../lib/patient-context/active-patient";
import {BedPicker,EncounterPicker,PatientPicker,WardPicker} from "../../../shared-pickers/pickers";
import {Acts,Btn,Field,cx,useLang,type Lang} from "./Kit";
import {OpenOrdersNotice} from "../../../encounters/OpenOrdersNotice";
import {StayOpenWork} from "../../../encounters/StayOpenWork";
import {CareConsentNotice} from "../../../privacy/CareConsentNotice";
import {mayBeSaved,sendSave} from "../../../../lib/answer-lost";
import {colleague,useStaffNames} from "../../../notes/use-staff-names";
import {useCurrentStaff} from "../../../app-shell/CurrentStaff";
import {oneLine} from "../../../../lib/one-line.mjs";
import {adtCommand,commandLedger,createNoteDraft,readEncounterSummary,refusedWords,type EncounterSummary} from "./encounter-commands";
import {DISCHARGE_PLAN_MAX,STAY_REASON_MAX,leftNear,shortCopy,tooLong} from "../../../../lib/clinical/kept-text.mjs";
import {isDischargeWait} from "../../../../lib/beds/discharge-payment.mjs";
import {readTwice} from "../../../../lib/read-again.mjs";
import {answerLostText,refusedWith,serverMessage,stateLabel} from "../../../../lib/clinical/server-message";
import {confirmStayOutcome,proposeStayOutcome,sendAdmissionDetails} from "./ward-handoffs";

const TEXT={
 en:{admissionTitle:"Admission assessment",transferTitle:"Transfer coordination",planningTitle:"Discharge planning",authorTitle:"Discharge authorisation",
  patient:"Patient",encounter:"Visit",choosePatient:"Choose a patient first.",reason:"Reason for admission *",breathing:"Breathing /min",oxygen:"Oxygen %",temperature:"Temperature °C",consented:"The patient or family consented to admission",condNow:"Condition now and care during the move *",ward:"Ward",condition:"Condition on admission",stable:"Stable",unstable:"Unstable",plan:"Plan",
  admit:"Admit",approve:"Approve admission",proposeBed:"Propose bed",bed:"Bed",chooseBed:"Choose a free bed in this ward.",
  from:"From",to:"To",transferReason:"Reason for transfer *",escort:"Escort needed",escortNo:"No",escortYes:"Yes",transferWhy:"Not available: the transfer service keeps only the destination ward; the reason, the condition and care during the move, and an escort cannot be sent with the request.",
  trfNeedReason:"Write the reason for the transfer and the care during the move.",trfDetailsSaved:"Transfer requested; reason, care and escort saved.",trfDetailsFailed:"Transfer requested, but the reason, care and escort were not saved. Save them again.",trfDetailsUnread:"The saved reason, care and escort could not be read.",
  requestTransfer:"Request transfer",acceptTransfer:"Accept transfer",cancelTransfer:"Cancel transfer",recordTransfer:"Record completed transfer",
  expectedDate:"Expected date",needsHome:"Needs at home",followVisit:"Follow-up visit",medsHome:"Medicines to take home",savePlan:"Save plan",
  dischargeCondition:"Condition at discharge",improved:"Improved",unchanged:"Unchanged",against:"Against advice",summary:"Summary",authority:"Authorised by (name and title)",
  authorise:"Authorise discharge",planFirst:"Submit the discharge plan first; the discharge can only be authorised after it.",
  needReason:"Enter the reason for admission.",needPlan:"Write the discharge plan.",needSummary:"Write the summary.",needAuthority:"Enter who authorises the discharge.",
  needWard:"Choose the destination ward.",needBed:"Choose a ward and a free bed first.",
  saved:"Saved.",requested:"Admission requested. It now waits for approval.",approved:"Admission approved.",bedProposed:"Bed proposed.",
  transferRequested:"Transfer requested.",transferAccepted:"Transfer accepted.",transferRecorded:"Transfer recorded.",planSaved:"Discharge plan saved.",
  authorised:"Discharge authorised. The visit has ended.",outcomeWaits:"Your hospital asks another person to confirm the discharge. The bed is freed then.",outcomeNotConfirmed:"The discharge is signed, but the bed is not free yet. ",noteSaved:"The discharge summary was saved as a note on the visit.",
  readFail:"The visit could not be read. Nothing was changed.",again:"Try again",placeUnread:"Could not be read",notStarted:"The consultation of this visit has not started. Start it first; then the patient can be admitted.",leaving:"A discharge is already planned for this visit, so no new admission can be asked for on it.",ended:"This visit has ended. Open a new visit to admit the patient.",
  stage:"Visit stage:",pendingAdmission:"Admission requested, waiting for approval.",approvedAdmission:"Admission approved.",
  pendingTransfer:"Transfer requested, waiting for acceptance.",acceptedTransfer:"Transfer accepted, waiting to be recorded.",
  noAdmission:"No admission is requested for this visit.",noTransfer:"No transfer is requested for this visit.",confirmApprove:"Approve this admission?",
  confirmAccept:"Accept this transfer?",confirmCancel:"Cancel this transfer request?",confirmRecord:"Record that the patient has moved?",confirmAuthorise:"Authorise this discharge? Authorising ends the visit."},
 fr:{admissionTitle:"Évaluation à l’admission",transferTitle:"Coordination du transfert",planningTitle:"Planification de sortie",authorTitle:"Autorisation de sortie",
  patient:"Patient",encounter:"Visite",choosePatient:"Choisissez d’abord un patient.",reason:"Motif d’admission *",breathing:"Respiration /min",oxygen:"Oxygène %",temperature:"Température °C",consented:"Le patient ou la famille a consenti à l’admission",condNow:"État actuel et soins pendant le déplacement *",ward:"Service",condition:"État à l’admission",stable:"Stable",unstable:"Instable",plan:"Plan",
  admit:"Admettre",approve:"Approuver l’admission",proposeBed:"Proposer le lit",bed:"Lit",chooseBed:"Choisissez un lit libre dans ce service.",
  from:"De",to:"Vers",transferReason:"Motif du transfert *",escort:"Escorte nécessaire",escortNo:"Non",escortYes:"Oui",transferWhy:"Non disponible : le service des transferts ne garde que le service de destination ; le motif, l’état et les soins pendant le déplacement, et une escorte ne peuvent pas être envoyés avec la demande.",
  trfNeedReason:"Écrivez le motif du transfert et les soins pendant le déplacement.",trfDetailsSaved:"Transfert demandé ; motif, soins et escorte enregistrés.",trfDetailsFailed:"Transfert demandé, mais le motif, les soins et l’escorte n’ont pas été enregistrés. Enregistrez-les de nouveau.",trfDetailsUnread:"Le motif, les soins et l’escorte enregistrés n’ont pas pu être lus.",
  requestTransfer:"Demander le transfert",acceptTransfer:"Accepter le transfert",cancelTransfer:"Annuler le transfert",recordTransfer:"Enregistrer le transfert effectué",
  expectedDate:"Date prévue",needsHome:"Besoins à la maison",followVisit:"Visite de suivi",medsHome:"Médicaments à emporter",savePlan:"Enregistrer le plan",
  dischargeCondition:"État à la sortie",improved:"Amélioré",unchanged:"Inchangé",against:"Contre avis médical",summary:"Résumé",authority:"Autorisée par (nom et fonction)",
  authorise:"Autoriser la sortie",planFirst:"Soumettez d’abord le plan de sortie ; la sortie ne peut être autorisée qu’ensuite.",
  needReason:"Saisissez le motif d’admission.",needPlan:"Écrivez le plan de sortie.",needSummary:"Écrivez le résumé.",needAuthority:"Indiquez qui autorise la sortie.",
  needWard:"Choisissez le service de destination.",needBed:"Choisissez d’abord un service et un lit libre.",
  saved:"Enregistré.",requested:"Admission demandée. Elle attend une approbation.",approved:"Admission approuvée.",bedProposed:"Lit proposé.",
  transferRequested:"Transfert demandé.",transferAccepted:"Transfert accepté.",transferRecorded:"Transfert enregistré.",planSaved:"Plan de sortie enregistré.",
  authorised:"Sortie autorisée. La visite est terminée.",outcomeWaits:"Votre hôpital demande qu’une autre personne confirme la sortie. Le lit sera alors libéré.",outcomeNotConfirmed:"La sortie est signée, mais le lit n’est pas encore libre. ",noteSaved:"Le résumé de sortie a été enregistré comme note sur la visite.",
  readFail:"La visite n’a pas pu être lue. Rien n’a été modifié.",again:"Réessayer",placeUnread:"Lecture impossible",notStarted:"La consultation de cette visite n’a pas commencé. Commencez-la d’abord ; le patient pourra ensuite être hospitalisé.",leaving:"Une sortie est déjà prévue pour cette visite : aucune nouvelle admission ne peut y être demandée.",ended:"Cette visite est terminée. Ouvrez une nouvelle visite pour hospitaliser le patient.",
  stage:"Étape de la visite :",pendingAdmission:"Admission demandée, en attente d’approbation.",approvedAdmission:"Admission approuvée.",
  pendingTransfer:"Transfert demandé, en attente d’acceptation.",acceptedTransfer:"Transfert accepté, en attente d’enregistrement.",
  noAdmission:"Aucune admission n’est demandée pour cette visite.",noTransfer:"Aucun transfert n’est demandé pour cette visite.",confirmApprove:"Approuver cette admission ?",
  confirmAccept:"Accepter ce transfert ?",confirmCancel:"Annuler cette demande de transfert ?",confirmRecord:"Enregistrer que le patient a rejoint le service ?",confirmAuthorise:"Autoriser cette sortie ? L’autorisation met fin à la visite."}
} as const;

/** `clear` empties the fields of the form. It runs whenever another patient, or another visit, is chosen: what was written about one patient
 *  is never left on the form of the next. */
/** The visit a form was opened from (the patient's chart): it is not asked for again. */
type Start={patient:string;encounter:string};
function useEncounterForms(lang:Lang,clear:()=>void,start?:Start){
 const t=TEXT[lang];
 const [patient,setPatient]=useState(start?.patient??""),[encounter,setEncounter]=useState(start?.encounter??"");
 const [summary,setSummary]=useState<EncounterSummary|null>(null);
 const [summaryError,setSummaryError]=useState(""),[consentStops,setConsentStops]=useState(false),[attempt,setAttempt]=useState(0);
 const [message,setMessage]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const ledger=useRef(commandLedger()).current;
 // Opened with "Admit", "Transfer" or "New discharge summary" of a patient: that patient, and the visit when it is known, is not asked for again.
 useEffect(()=>{const handed=start?null:takeActivePatient();if(handed){setPatient(handed.patient);setEncounter(handed.encounter);}
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 useEffect(()=>{setSummary(null);setSummaryError("");setMessage("");setError("");
  if(!patient||!encounter)return;
  let live=true;
  void readEncounterSummary(patient,encounter).then(r=>{if(!live)return;
   if("revision" in r)setSummary(r);
   // No answer is not a refusal: said as such, with a button to read again.
   else{setSummaryError(r.status===0||r.status>=500?TEXT[lang].readFail:refusedWords(r.code,lang));}});
  return()=>{live=false;};},[patient,encounter,lang,attempt]);
 // The visit on the form now, so that an answer arriving late for the previous patient is not shown under this one.
 const now=useRef("");now.current=patient+"|"+encounter;
 const pickPatient=(v:string)=>{if(v!==patient)clear();setConsentStops(false);setPatient(v);setEncounter("");};
 // Choosing the first visit of the same patient keeps what is already written; changing from one visit to another clears it.
 const pickEncounter=(v:string)=>{if(encounter&&v!==encounter)clear();setEncounter(v);};
 /** Runs one ADT command; true when it was accepted, false otherwise. */
 const run=async(operation:string,inputs:Record<string,string>,okWords:string,confirm?:string):Promise<boolean>=>{
  if(!patient||!encounter){setError(t.choosePatient);return false;}
  if(busy)return false;
  if(confirm&&!(await confirmAccessible(confirm,lang,{title:okWords,confirmLabel:okWords})))return false;
  setBusy(true);setError("");setMessage("");
  const asked=patient+"|"+encounter;
  const r=await adtCommand(patient,encounter,operation,inputs,ledger);
  setBusy(false);
  if(now.current!==asked)return r.ok;
  if(!r.ok){setError(refusedWords(r.code,lang));return false;}
  setMessage(okWords);
  const fresh=await readEncounterSummary(patient,encounter);
  if(now.current!==asked)return true;
  if("revision" in fresh){setSummary(fresh);
   // The request can already be the decision (no second person at this hospital): say what the record now says, not what usually follows.
   if(operation==="encounter.request_admission"&&fresh.adt?.admissionApproved)setMessage(t.approvedAdmission);
   if(operation==="encounter.request_transfer"&&fresh.adt?.transferAccepted)setMessage(t.acceptedTransfer);}
  return true;
 };
 const status=summary?.adt?.admissionRequested?(summary.adt.admissionApproved?t.approvedAdmission:t.pendingAdmission):
  summary?.adt?.transferRequested?(summary.adt.transferAccepted?t.acceptedTransfer:t.pendingTransfer):"";
 const pickers=<>
  {!start&&<PatientPicker id="adt-patient" lang={lang} label={t.patient} value={patient} onChange={pickPatient}/>}
  {!start&&patient&&<EncounterPicker id="adt-encounter" lang={lang} label={t.encounter} patient={patient} value={encounter} onChange={pickEncounter}/>}
  {summary&&<p role="status">{t.stage} {stateLabel(summary.stage,lang)}{status?" · "+status:""}</p>}
  {patient&&summaryError&&<CareConsentNotice patientId={patient} lang={lang} source="CONSULTATION" onStop={setConsentStops} onSaved={()=>setAttempt(n=>n+1)}/>}
  {summaryError&&!consentStops&&<><p role="alert">{summaryError}</p>{summaryError===t.readFail&&<Btn icon={RefreshCw} onClick={()=>setAttempt(n=>n+1)}>{t.again}</Btn>}</>}
 </>;
 return {t,patient,encounter,summary,ledger,pickers,message,error,busy,run,setError,setMessage};
}

/* ---------- Admission assessment ---------- */
export function AdmissionAssessmentDrawn({lang:asked}:{lang?:Lang}){
 const lang=useLang(asked),e=useEncounterForms(lang,()=>{setReason("");setWard("");setBed("");setCondition("Stable");setPlan("");setRr("");setSpo2("");setTemp("");setConsent(false);}),t=e.t;
 const [reason,setReason]=useState(""),[ward,setWard]=useState(""),[bed,setBed]=useState(""),[condition,setCondition]=useState("Stable"),[plan,setPlan]=useState("");
 const [rr,setRr]=useState(""),[spo2,setSpo2]=useState(""),[temp,setTemp]=useState(""),[consent,setConsent]=useState(false);
 // The drawn vital signs travel inside the admission reason: one text of at most 1000 characters, so the two boxes below are shorter than that.
 const vitals=[[t.breathing,rr],[t.oxygen,spo2],[t.temperature,temp]].filter(([,v])=>v.trim()).map(([l,v])=>l+": "+v.trim()).join(" · ");
 const folded=[reason.trim(),vitals,t.condition+": "+(condition==="Stable"?t.stable:t.unstable),plan.trim()?t.plan+": "+plan.trim():"",consent?t.consented:""].filter(Boolean).join("\n");
 const active=e.summary&&e.summary.stage==="ACTIVE";
 /** Why this visit cannot be admitted now, in words anybody sees: the button alone was grey without a reason. */
 const stopped=!e.summary||active?null:e.summary.stage==="PLANNED"?t.notStarted:e.summary.stage==="DISCHARGE_PLANNED"?t.leaving:t.ended;
 return <form className={cx.card} aria-label={t.admissionTitle} onSubmit={ev=>{ev.preventDefault();if(!reason.trim()){e.setError(t.needReason);return;}
  // The consent tick is optional (owner, 22 December 2026): when ticked it is written with the reason, and it never stops the admission.
  // The request, then the ward asked and the reason for "Waiting for a bed" (V1163). Pressing again after a failure sends only the details.
  void (async()=>{const ok=e.summary?.adt?.admissionRequested?true:await e.run("encounter.request_admission",{reason:folded},t.requested);if(!ok)return;
   const sent=await sendAdmissionDetails({patientId:e.patient,encounterId:e.encounter},ward,reason,e.ledger);
   e.setError(sent.ok?"":refusedWords(sent.code,lang));if(sent.ok&&e.summary?.adt?.admissionRequested)e.setMessage(e.summary.adt.admissionApproved?t.approvedAdmission:t.requested);})();}}>
  {e.pickers}
  <div className={cx.formGrid}>
   <div className={cx.full}><Field id="adm-reason" label={t.reason}><textarea id="adm-reason" className={cx.in} maxLength={600} value={reason} onChange={ev=>setReason(ev.target.value)}/></Field></div>
   <Field id="adm-condition" label={t.condition}><select id="adm-condition" className={cx.in} value={condition} onChange={ev=>setCondition(ev.target.value)}><option value="Stable">{t.stable}</option><option value="Unstable">{t.unstable}</option></select></Field>
   <Field id="adm-rr" label={t.breathing}><input id="adm-rr" type="number" inputMode="numeric" min={0} max={80} className={cx.in} value={rr} onChange={ev=>setRr(ev.target.value)}/></Field>
   <Field id="adm-spo2" label={t.oxygen}><input id="adm-spo2" type="number" inputMode="numeric" min={0} max={100} className={cx.in} value={spo2} onChange={ev=>setSpo2(ev.target.value)}/></Field>
   <Field id="adm-temp" label={t.temperature}><input id="adm-temp" type="number" inputMode="decimal" step="0.1" min={25} max={45} className={cx.in} value={temp} onChange={ev=>setTemp(ev.target.value)}/></Field>
   <div className={cx.full}><Field id="adm-plan" label={t.plan}><textarea id="adm-plan" className={cx.in} maxLength={250} value={plan} onChange={ev=>setPlan(ev.target.value)}/></Field></div>
  </div>
  <label><input type="checkbox" checked={consent} onChange={ev=>setConsent(ev.target.checked)}/> {t.consented}</label>
  <p>{t.chooseBed}</p>
  <WardBedFields lang={lang} ward={ward} setWard={v=>{setWard(v);setBed("");}} bed={bed} setBed={setBed}/>
  {stopped&&<p role="note">{stopped}</p>}
  {e.error&&<p role="alert">{e.error}</p>}{e.message&&<p role="status">{e.message}</p>}
  <Acts>
   <Btn primary icon={ClipboardPlus} type="submit" busy={e.busy} why={!e.patient||!e.encounter?t.choosePatient:stopped}>{t.admit}</Btn>
   <Btn icon={Check} busy={e.busy} why={!e.summary||!e.summary.adt?.admissionRequested||e.summary.adt.admissionApproved?(e.summary?.adt?.admissionApproved?t.approvedAdmission:t.noAdmission):null}
    onClick={()=>void e.run("encounter.approve_admission",{},t.approved,t.confirmApprove)}>{t.approve}</Btn>
   <Btn icon={BedDouble} busy={e.busy} why={!bed?t.needBed:!e.summary?.adt?.admissionRequested?t.noAdmission:!e.summary.adt.admissionApproved?t.pendingAdmission:e.summary.adt.bedProposed?t.bedProposed:null}
    onClick={()=>void e.run("encounter.propose_bed",{bedId:bed},t.bedProposed)}>{t.proposeBed}</Btn>
  </Acts>
 </form>;
}

function WardBedFields({lang,ward,setWard,bed,setBed}:{lang:Lang;ward:string;setWard:(v:string)=>void;bed:string;setBed:(v:string)=>void}){
 return <div className={cx.formGrid}>
  <WardField lang={lang} value={ward} onChange={setWard}/>
  <BedPicker id="adm-bedpick" lang={lang} ward={ward} value={bed} onChange={setBed}/>
 </div>;
}
function WardField({lang,value,onChange}:{lang:Lang;value:string;onChange:(v:string)=>void}){
 return <WardPicker id="adm-wardpick" lang={lang} value={value} onChange={onChange}/>;
}

/* ---------- Transfer coordination ---------- */
type Placement={ward:string|null;bed:string|null}|null|"unread"|"reading";
/** The drawn transfer form: asks for the move, then keeps its reason, care during the move and escort on the visit. The bed service checks the right,
 * the stage and the revision. */
export function TransferCoordinationDrawn({lang:asked}:{lang?:Lang}){
 const lang=useLang(asked),e=useEncounterForms(lang,()=>{setWard("");setReason("");setCare("");setEscort(false);setDetailsNote(null);}),t=e.t;
 const [ward,setWard]=useState(""),[place,setPlace]=useState<Placement>(null);
 const [reason,setReason]=useState(""),[care,setCare]=useState(""),[escort,setEscort]=useState(false),[detailsNote,setDetailsNote]=useState<string|null>(null);
 const detailsCmd=useRef<{key:string;id:string}|null>(null);
 const detailsUrl=(enc:string)=>"/api/beds/proxy/transfer-details/"+encodeURIComponent(enc);
 // The saved reason, care during the move and escort of this visit (clinical-core V801), so a reopened form shows what was written.
 useEffect(()=>{
  setReason("");setCare("");setEscort(false);setDetailsNote(null);
  if(!e.encounter)return;
  let live=true;
  void readTwice(()=>fetch(detailsUrl(e.encounter),{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error"}),{stopped:()=>!live})
   .then(async r=>{if(!live)return;if(r.status===404)return;if(r.status!==200){setDetailsNote(t.trfDetailsUnread);return;}
    const b=await r.json() as {details?:{reason?:unknown;careDuringMove?:unknown;escortNeeded?:unknown}|null};const d=b?.details;
    if(d){if(typeof d.reason==="string")setReason(d.reason);if(typeof d.careDuringMove==="string")setCare(d.careDuringMove);setEscort(d.escortNeeded===true);}})
   .catch(()=>{if(live)setDetailsNote(t.trfDetailsUnread);});
  return()=>{live=false;};},[e.encounter,t.trfDetailsUnread]);
 /** Saves the reason, care and escort; one command id per distinct content, so a retry after a lost reply makes no second revision. */
 const saveDetails=async()=>{
  if(!e.encounter)return;
  const body={reason:oneLine(reason),careDuringMove:care.trim(),escortNeeded:escort,...(ward?{destinationWardId:ward}:{})};
  const key=e.encounter+"|"+JSON.stringify(body);
  if(detailsCmd.current?.key!==key)detailsCmd.current={key,id:crypto.randomUUID()};
  try{
   const r=await sendSave("beds",detailsUrl(e.encounter),{body:{commandId:detailsCmd.current.id,...body},key:detailsCmd.current.id,noKeyHeader:true});
   // A lost answer may be saved: "Save them again" is only said when they were certainly not (lib/answer-lost.ts).
   setDetailsNote(r.ok?t.trfDetailsSaved:mayBeSaved(r)?answerLostText(lang):t.trfDetailsFailed);
  }catch{setDetailsNote(t.trfDetailsFailed);}
 };
 useEffect(()=>{
  if(!e.encounter){setPlace(null);return;}
  let live=true;setPlace("reading");
  void readTwice(()=>fetch("/api/beds/proxy/placement/"+encodeURIComponent(e.encounter),{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error"}),{stopped:()=>!live})
   .then(async r=>{if(!live)return;if(r.status===404){setPlace(null);return;}const b=r.status===200?await r.json() as Record<string,unknown>:null;
    setPlace(b?{ward:typeof b.ward==="string"?b.ward:null,bed:typeof b.bed==="string"?b.bed:null}:"unread");})
   .catch(()=>{if(live)setPlace("unread");});
  return()=>{live=false;};},[e.encounter]);
 const from=place==="reading"?"…":place==="unread"?t.placeUnread:place&&typeof place==="object"?[place.ward,place.bed].filter(Boolean).join(" · ")||"—":"—";
 return <form className={cx.card} aria-label={t.transferTitle} onSubmit={ev=>{ev.preventDefault();if(!ward){e.setError(t.needWard);return;}if(!reason.trim()||!care.trim()){e.setError(t.trfNeedReason);return;}
  void (async()=>{const ok=await e.run("encounter.request_transfer",{destinationId:ward},t.transferRequested);if(ok)await saveDetails();})();}}>
  {e.pickers}
  <div className={cx.formGrid}>
   <Field id="trf-from" label={t.from}><input id="trf-from" className={cx.in} value={from} readOnly/></Field>
   <div><WardPicker id="trf-to" lang={lang} label={t.to} value={ward} onChange={setWard}/></div>
   <div className={cx.full}><Field id="trf-reason" label={t.transferReason}><textarea id="trf-reason" className={cx.in} required maxLength={500} value={reason} onChange={ev=>setReason(ev.target.value)}/></Field></div>
   <div className={cx.full}><Field id="trf-cond" label={t.condNow}><textarea id="trf-cond" className={cx.in} required maxLength={1000} value={care} onChange={ev=>setCare(ev.target.value)}/></Field></div>
   <Field id="trf-escort" label={t.escort}><select id="trf-escort" className={cx.in} value={escort?"yes":"no"} onChange={ev=>setEscort(ev.target.value==="yes")}><option value="no">{t.escortNo}</option><option value="yes">{t.escortYes}</option></select></Field>
  </div>
  {detailsNote&&<p role="status">{detailsNote}</p>}
  {/* The transfer itself is requested, so its button is closed: the details have their own button for the second press. */}
  {(detailsNote===t.trfDetailsFailed||detailsNote===answerLostText(lang))&&<Btn icon={Send} busy={e.busy} onClick={()=>void saveDetails()}>{lang==="fr"?"Enregistrer de nouveau les détails":"Save the details again"}</Btn>}
  {e.error&&<p role="alert">{e.error}</p>}{e.message&&<p role="status">{e.message}</p>}
  <Acts>
   <Btn primary icon={Send} type="submit" busy={e.busy} why={!ward?t.needWard:e.summary?.adt?.transferRequested?(e.summary.adt.transferAccepted?t.acceptedTransfer:t.pendingTransfer):null}>{t.requestTransfer}</Btn>
   <Btn icon={Check} busy={e.busy} why={!e.summary?.adt?.transferRequested?t.noTransfer:e.summary.adt.transferAccepted?t.transferAccepted:null}
    onClick={()=>void e.run("encounter.accept_transfer",{},t.transferAccepted,t.confirmAccept)}>{t.acceptTransfer}</Btn>
   <Btn icon={BedDouble} busy={e.busy} why={!e.summary?.adt?.transferRequested?t.noTransfer:!e.summary.adt.transferAccepted?t.pendingTransfer:null}
    onClick={()=>void e.run("encounter.record_accepted_transfer",{},t.transferRecorded,t.confirmRecord)}>{t.recordTransfer}</Btn>
   <Btn red icon={X} busy={e.busy} why={!e.summary?.adt?.transferRequested?t.noTransfer:null}
    onClick={()=>void e.run("encounter.cancel_transfer",{},t.saved,t.confirmCancel)}>{t.cancelTransfer}</Btn>
  </Acts>
 </form>;
}

/** Under a box, near its limit or past it: how much is left, or how much is too much. */
function Left({id,lang,length,max}:{id:string;lang:Lang;length:number;max:number}){return <small id={id} role="status">{leftNear(lang,length,max)}</small>;}
/** What a note keeps (the same as a doctor document). */
const NOTE_MAX=8000;

/* ---------- Discharge planning ---------- */
export function DischargePlanningDrawn({lang:asked,start,medicines="",onPlanned}:{lang?:Lang;start?:Start;/** Proposed text of the medicines to take home. */medicines?:string;/** The plan was recorded. */onPlanned?:()=>void}){
 const lang=useLang(asked),e=useEncounterForms(lang,()=>{setDate("");setNeeds("");setFollow("");setMeds("");},start),t=e.t;
 const [date,setDate]=useState(""),[needs,setNeeds]=useState(""),[follow,setFollow]=useState(""),[meds,setMeds]=useState(medicines);
 // The service keeps one plan of 4096 characters for all the boxes together. A longer one is refused and stays in the boxes: no medicine is ever cut off.
 const folded=[[t.expectedDate+": "+date,date],[t.needsHome+": "+needs.trim(),needs.trim()],[t.followVisit+": "+follow.trim(),follow.trim()],[t.medsHome+": "+meds.trim(),meds.trim()]].filter(([,v])=>v).map(([l])=>l).join("\n");
 return <form className={cx.card} aria-label={t.planningTitle} onSubmit={ev=>{ev.preventDefault();if(!folded){e.setError(t.needPlan);return;}const long=tooLong(lang,t.planningTitle,folded,DISCHARGE_PLAN_MAX);if(long){e.setMessage("");e.setError(long);document.getElementById("dp-meds")?.focus();return;}void e.run("encounter.submit_discharge_plan",{plan:folded},t.planSaved).then(ok=>{if(ok)onPlanned?.();});}}>
  {e.pickers}
  <div className={cx.formGrid}>
   <Field id="dp-date" label={t.expectedDate}><DateInput id="dp-date" type="date" className={cx.in} value={date} onChange={ev=>setDate(ev.target.value)}/></Field>
   <Field id="dp-follow" label={t.followVisit}><input id="dp-follow" className={cx.in} value={follow} onChange={ev=>setFollow(ev.target.value)}/></Field>
   <div className={cx.full}><Field id="dp-needs" label={t.needsHome}><textarea id="dp-needs" className={cx.in} value={needs} onChange={ev=>setNeeds(ev.target.value)}/></Field></div>
   <div className={cx.full}><Field id="dp-meds" label={t.medsHome}><textarea id="dp-meds" className={cx.in} value={meds} aria-describedby="dp-left" aria-invalid={folded.length>DISCHARGE_PLAN_MAX||undefined} onChange={ev=>setMeds(ev.target.value)}/></Field></div>
  </div>
  <Left id="dp-left" lang={lang} length={folded.length} max={DISCHARGE_PLAN_MAX}/>
  {e.error&&<p role="alert">{e.error}</p>}{e.message&&<p role="status">{e.message}</p>}
  <Acts><Btn primary icon={Send} type="submit" busy={e.busy}>{t.savePlan}</Btn></Acts>
 </form>;
}

/* ---------- Discharge authorisation ---------- */
export function DischargeAuthorisationDrawn({lang:asked,start}:{lang?:Lang;start?:Start}){
 const lang=useLang(asked),e=useEncounterForms(lang,()=>{setCondition("Improved");setSummary("");setAuthority("");},start),t=e.t;
 const staff=useStaffNames(),me=useCurrentStaff(),mine=colleague(staff,me)?.displayName??"",named=useRef(false);
 /** The summary note already written: a press after a later step failed goes on with that step and writes no second note. */
 const noted=useRef("");
 const [condition,setCondition]=useState("Improved"),[summary,setSummary]=useState(""),[authority,setAuthority]=useState("");
 // Opened from the chart, the person signed in is proposed once as the one who authorises; the field stays theirs to change.
 useEffect(()=>{if(start&&mine&&!named.current){named.current=true;setAuthority(a=>a||mine);}},[start,mine]);
 const condWord=condition==="Improved"?t.improved:condition==="Unchanged"?t.unchanged:t.against;
 const planned=e.summary?.stage==="DISCHARGE_PLANNED",summaryRoom=NOTE_MAX-(t.dischargeCondition+": "+condWord+"\n").length;
 const submit=async()=>{
  if(!e.patient||!e.encounter){e.setError(t.choosePatient);return;}
  if(!summary.trim()){e.setError(t.needSummary);return;}
  const long=tooLong(lang,t.summary,summary.trim(),summaryRoom);if(long){e.setMessage("");e.setError(long);document.getElementById("da-summary")?.focus();return;}
  if(!authority.trim()){e.setError(t.needAuthority);return;}
  if(!planned){e.setError(t.planFirst);return;}
  if(!(await confirmAccessible(t.confirmAuthorise,lang,{title:t.authorise,confirmLabel:t.authorise,tone:"danger"})))return;
  e.setError("");e.setMessage("");
  const text=t.dischargeCondition+": "+condWord+"\n"+summary.trim(),written=e.encounter+"|"+text;
  if(noted.current!==written){
   const note=await createNoteDraft(e.patient,e.encounter,text,e.ledger);
   if(!note.ok){e.setError(refusedWords(note.code,lang));return;}
   noted.current=written;
  }
  // The ward's "To authorise" list shows a proposed outcome: against advice is proposed while the visit is open, otherwise after the authorisation.
  const stay={patientId:e.patient,encounterId:e.encounter},why=shortCopy(lang,condWord+": "+summary.trim(),STAY_REASON_MAX,"note"),against=condition==="Against advice";
  if(against){const left=await proposeStayOutcome(stay,"LEFT_AGAINST_ADVICE",why,e.ledger);if(!left.ok){e.setError(refusedWords(left.code,lang));return;}}
  const ok=await e.run("encounter.authorize_discharge",{authority:authority.trim()},t.noteSaved+" "+t.authorised);
  if(!ok)return;
  if(!against){const told=await proposeStayOutcome(stay,"DISCHARGED",why,e.ledger);if(!told.ok){e.setError(refusedWords(told.code,lang));return;}}
  // The doctor finishes the discharge: the outcome is confirmed at once and the bed is free, unless the hospital asks for a second person.
  const end=await confirmStayOutcome(stay,e.ledger);
  // Waiting for the cashier is no failure: the medical discharge is signed.
  if(!end.ok&&isDischargeWait(end.code))e.setMessage(t.noteSaved+" "+t.authorised+" "+serverMessage(end.code,lang));
  else if(!end.ok)e.setError(end.waiting?t.outcomeWaits:refusedWith(t.outcomeNotConfirmed,end.code,refusedWords(end.code,lang)));
 };
 return <form className={cx.card} aria-label={t.authorTitle} onSubmit={ev=>{ev.preventDefault();void submit();}} noValidate>
  {e.pickers}
  <div className={cx.formGrid}>
   <div className={cx.full}><Field id="da-summary" label={t.summary}><textarea id="da-summary" className={cx.in} value={summary} aria-describedby="da-summary-left" aria-invalid={summary.trim().length>summaryRoom||undefined} onChange={ev=>setSummary(ev.target.value)}/><Left id="da-summary-left" lang={lang} length={summary.trim().length} max={summaryRoom}/></Field></div>
   <Field id="da-condition" label={t.dischargeCondition}><select id="da-condition" className={cx.in} value={condition} onChange={ev=>setCondition(ev.target.value)}><option value="Improved">{t.improved}</option><option value="Unchanged">{t.unchanged}</option><option value="Against advice">{t.against}</option></select></Field>
   <Field id="da-authority" label={t.authority}><input id="da-authority" className={cx.in} maxLength={256} autoComplete="off" value={authority} onChange={ev=>setAuthority(ev.target.value)}/></Field>
  </div>
  <OpenOrdersNotice patient={e.patient} encounter={e.encounter} lang={lang}/>
  <StayOpenWork patient={e.patient} encounter={e.encounter} lang={lang}/>
  {e.summary&&!planned&&<p role="note">{t.planFirst}</p>}
  {e.error&&<p role="alert">{e.error}</p>}{e.message&&<p role="status">{e.message}</p>}
  <Acts><Btn primary icon={LogOut} type="submit" busy={e.busy}>{t.authorise}</Btn></Acts>
 </form>;
}
export default AdmissionAssessmentDrawn;
