"use client";
import {useCallback,useEffect,useState} from "react";
import {CircleCheck,CircleHelp,Clock,CreditCard,RefreshCw,Send,Stethoscope} from "lucide-react";
import {Badge,StateMessage} from "../dashboards/kit";
import {showTime} from "../../lib/facility-profile";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {fill,readOrder,signedRowStep,type SignedStanding} from "../../lib/triage-handoff.mjs";
import {PatientBackButton} from "./QueueSteps";
import {loadSignedCases,type SignedCases} from "./signed-cases";

/**
 * Triage queue, after signing: each signed assessment with where the patient is now, as a state and not a button ("Waiting for the doctor
 * at …", "With the doctor at …", "Waiting for payment at the cashier"). The place is the patient's live ticket, else what the service's
 * handoff read says. Only a patient who is in no doctor's queue and for whom nothing is held carries an action, "Send to the doctor",
 * which opens the assessment screen on that patient (the patient travels in memory, never in the address). When the handoff could not be
 * read, the wording is true of both "never sent" and "waiting for payment" and the action is not the filled one. A place that could not
 * be read at all offers "Check again". A list that cannot be read says so; it is never shown as empty.
 */
const TEXT={
 en:{title:"Signed assessments: where each patient is",patient:"Patient",arrived:"Arrival",where:"Where the patient is",next:"Next step",emergency:"Emergency",
  waiting:"Waiting for the doctor at {point}",waitingAny:"Waiting for the doctor",withDoctor:"With the doctor at {point}",withDoctorAny:"With the doctor",
  consulted:"Seen by the doctor at {point}",consultedAny:"Seen by the doctor",
  heldPayment:"Waiting for payment at the cashier",heldVitals:"Waiting for the triage record to be checked",heldTriage:"Waiting for the triage record to be read",
  notSent:"Not in a doctor's queue",notInQueue:"Not in a doctor's queue: not sent, or waiting for payment",
  unsure:"For a patient shown as not sent or waiting for payment, the reason could not be read just now. A patient who was sent joins the doctor's queue once payment is confirmed.",
  unknown:"Could not be checked just now",
  send:"Send to the doctor",check:"Check again",noAction:"Nothing to do",noRight:"No step available for your role",
  failed:"The signed assessments could not be loaded. This does not mean every patient has been sent.",truncated:"The list is long; not every signed assessment is shown."},
 fr:{title:"Évaluations signées\u00a0: où se trouve chaque patient",patient:"Patient",arrived:"Arrivée",where:"Où se trouve le patient",next:"Étape suivante",emergency:"Urgence",
  waiting:"En attente du médecin\u00a0: {point}",waitingAny:"En attente du médecin",withDoctor:"Avec le médecin\u00a0: {point}",withDoctorAny:"Avec le médecin",
  consulted:"Vu par le médecin\u00a0: {point}",consultedAny:"Vu par le médecin",
  heldPayment:"En attente de paiement à la caisse",heldVitals:"En attente de la vérification du dossier de triage",heldTriage:"En attente de la lecture du dossier de triage",
  notSent:"Dans la file d'aucun médecin",notInQueue:"Dans la file d'aucun médecin\u00a0: pas envoyé, ou en attente de paiement",
  unsure:"Pour un patient indiqué comme pas envoyé ou en attente de paiement, la raison n'a pas pu être lue pour l'instant. Un patient envoyé rejoint la file du médecin dès que le paiement est confirmé.",
  unknown:"Vérification impossible pour l'instant",
  send:"Envoyer au médecin",check:"Vérifier de nouveau",noAction:"Rien à faire",noRight:"Aucune étape possible pour votre rôle",
  failed:"Les évaluations signées n'ont pas pu être chargées. Cela ne signifie pas que tous les patients ont été envoyés.",truncated:"La liste est longue\u00a0; toutes les évaluations signées ne sont pas affichées."}
} as const;
/** The heading of the list: the count at the top of the triage queue jumps to it. */
export const SIGNED_LIST_ID="m03-signed-patients";

export type SignedRead={read:SignedCases|null;reload:()=>Promise<void>};
/**
 * The signed assessments, read once for the page that shows them: the triage queue uses the same read for the count at its top and for
 * the list. Read again every 30 s while the page is visible. Only the newest read started is shown, so a slow older answer cannot
 * replace a newer one.
 */
export function useSignedCases(enabled:boolean,listsOnly=false):SignedRead{
 const [read,setRead]=useState<SignedCases|null>(null);
 const [order]=useState(readOrder);
 const reload=useCallback(async()=>{const turn=order.start();const next=await loadSignedCases(listsOnly);if(order.newest(turn))setRead(next);},[order,listsOnly]);
 useEffect(()=>{if(enabled)void reload();},[enabled,reload]);
 useAutoRefresh(reload,enabled&&read?.state!=="hidden");
 return {read,reload};
}

/** Signed assessments and where each patient is now. A place that could not be read is "unknown", never "not sent". */
export function SignedPatients({lang,canSend,signed}:{lang:"en"|"fr";
 /** Whether this session may send a patient to a consultation point, as the triage queue read says. */
 canSend:boolean;
 /** The signed assessments as the page read them (useSignedCases). */
 signed:SignedRead}){
 const t=TEXT[lang];
 const {read,reload}=signed;
 const [checking,setChecking]=useState(false);
 const check=async()=>{if(checking)return;setChecking(true);try{await reload();}finally{setChecking(false);}};
 const rows=read?.state==="ready"?read.rows:[];
 const who=usePatientIdentities(rows.map(r=>r.patientId));
 if(!read||read.state==="hidden")return null;
 if(read.state!=="ready")return <section aria-labelledby={SIGNED_LIST_ID} data-m03-signed="failed">
  <h2 id={SIGNED_LIST_ID} tabIndex={-1}>{t.title}</h2>
  <StateMessage kind="unavailable" message={t.failed} onRetry={()=>void reload()} lang={lang}/>
 </section>;
 if(rows.length===0)return null;
 const place=(standing:SignedStanding|undefined,point:string)=>!standing?<Badge icon={CircleHelp}>{t.unknown}</Badge>
  :standing.kind==="waiting"?<Badge tone="good" icon={CircleCheck}>{point?fill(t.waiting,{point}):t.waitingAny}</Badge>
  :standing.kind==="withDoctor"?<Badge tone="info" icon={Stethoscope}>{point?fill(t.withDoctor,{point}):t.withDoctorAny}</Badge>
  :standing.kind==="consulted"?<Badge tone="good" icon={CircleCheck}>{point?fill(t.consulted,{point}):t.consultedAny}</Badge>
  :standing.kind==="heldPayment"?<Badge tone="warning" icon={CreditCard}>{t.heldPayment}</Badge>
  :standing.kind==="heldVitals"?<Badge tone="warning" icon={Clock}>{t.heldVitals}</Badge>
  :standing.kind==="heldTriage"?<Badge tone="warning" icon={Clock}>{t.heldTriage}</Badge>
  :<Badge tone="warning" icon={Clock}>{standing.kind==="notSent"?t.notSent:t.notInQueue}</Badge>;
 return <section aria-labelledby={SIGNED_LIST_ID} data-m03-signed="">
  <h2 id={SIGNED_LIST_ID} tabIndex={-1}>{t.title}</h2>
  {read.truncated&&<p role="note" className="form-note">{t.truncated}</p>}
  {rows.some(r=>read.standings[r.caseId]?.kind==="notInQueue")&&<p role="note" className="form-note">{t.unsure}</p>}
  <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{t.title}</caption>
   <thead><tr><th scope="col">{t.patient}</th><th scope="col">{t.arrived}</th><th scope="col">{t.where}</th><th scope="col">{t.next}</th></tr></thead>
   <tbody>{rows.map(r=>{
    const standing=read.standings[r.caseId];
    const point=standing&&"pointId" in standing?(lang==="fr"?standing.nameFr:standing.nameEn):"";
    const step=signedRowStep(standing?.kind,canSend);
    return <tr key={r.caseId} data-emergency={r.emergency||undefined} data-m03-standing={standing?.kind??"unknown"}>
     <td data-primary="" data-label={t.patient}><span>{r.emergency&&<Badge tone="urgent">{t.emergency}</Badge>} {patientLabel(who[r.patientId],lang)}</span></td>
     <td data-time="" data-label={t.arrived}><time dateTime={r.arrivedAt}>{showTime(r.arrivedAt)}</time></td>
     <td data-label={t.where}>{place(standing,point)}</td>
     {/* "Nothing to do" is said only when it is known to be true: waiting, with the doctor, or held until something clears. */}
     <td data-label={t.next}>{step==="send"||step==="sendUnsure"
      ?<PatientTaskLink screen="M03-S03" patient={r.patientId} triageCase={r.caseId} className={step==="send"?"button-primary":"button-secondary"}><Send aria-hidden="true"/>{t.send}</PatientTaskLink>
      :standing?.kind==="consulted"&&canSend?<PatientBackButton patientId={r.patientId} name={patientLabel(who[r.patientId],lang)} lang={lang} onDone={()=>void reload()}/>
      :step==="check"?<button type="button" className="button-secondary" aria-busy={checking||undefined} onClick={()=>void check()}><RefreshCw aria-hidden="true"/>{t.check}</button>
      :step==="noRight"?<><span aria-hidden="true">—</span><span className="visually-hidden">{t.noRight}</span></>
      :t.noAction}</td>
    </tr>;})}</tbody></table></div>
 </section>;
}
export default SignedPatients;
