"use client";
/** "Admit" from the consultation: one form over the patient's page. The doctor writes why and may name the ward; one press asks for the admission and puts the
 * patient, with that reason and ward, on the ward's list "Waiting for a bed". Without this second message an approved request is on nobody's list.
 * The visit's service checks the right, keeps the approval step and writes the audit record. */
import {useEffect,useRef,useState} from "react";
import {BedDouble,ExternalLink,RefreshCw} from "lucide-react";
import {newIntentKey} from "../../lib/clinical-bff";
import {serverMessage,refusedMessage} from "../../lib/clinical/server-message";
import {Acts,Btn,Drawer,Field} from "../dashboards/doctor/drawn/Kit";
import {commandLedger} from "../dashboards/doctor/drawn/encounter-commands";
import {sendAdmissionDetails,wardKnowsAdmission} from "../dashboards/doctor/drawn/ward-handoffs";
import {WardPicker} from "../shared-pickers/pickers";
import {PatientTaskLink} from "./PatientTaskLink";
import {readVisit,sendVisitCommand,type VisitState} from "./visit-commands";

const T={
 en:{title:"Admit",why:"Reason for admission",ask:"Request admission",need:"Write the reason first.",reading:"Reading the visit.",failed:"The visit could not be read, so nothing was sent. Try again.",
  notOpen:"Admission is possible only while the visit is open.",already:"Admission is already requested for this visit.",approved:"This admission is approved.",done:"Admission requested. The ward gives the bed.",
  lost:"The answer did not arrive. Press again: it is never recorded twice.",refused:"Not requested: ",ward:"Ward asked for",notTold:"Admission requested, but the ward does not see it yet. Press again: ",full:"Ward and bed",
  untold:"The admission is requested, but the ward was not told. Write the reason and press Tell the ward.",tell:"Tell the ward",unread:"The admission is requested. The list of patients waiting for a bed could not be read, so it is not known whether the ward was told.",retry:"Try again"},
 fr:{title:"Hospitaliser",why:"Motif de l’hospitalisation",ask:"Demander l’hospitalisation",need:"Écrivez d’abord le motif.",reading:"Lecture de la consultation.",failed:"La consultation n’a pas pu être lue\u00a0: rien n’a été envoyé. Réessayez.",
  notOpen:"L’hospitalisation n’est possible que pendant une consultation ouverte.",already:"L’hospitalisation est déjà demandée pour cette consultation.",approved:"Cette hospitalisation est approuvée.",done:"Hospitalisation demandée. Le service attribue le lit.",
  lost:"La réponse n’est pas arrivée. Appuyez de nouveau\u00a0: ce n’est jamais enregistré deux fois.",refused:"Non demandée\u00a0: ",ward:"Service demandé",notTold:"Hospitalisation demandée, mais le service ne la voit pas encore. Appuyez de nouveau\u00a0: ",full:"Service et lit",
  untold:"L’hospitalisation est demandée, mais le service n’a pas été prévenu. Écrivez le motif et appuyez sur Prévenir le service.",tell:"Prévenir le service",unread:"L’hospitalisation est demandée. La liste des patients en attente d’un lit n’a pas pu être lue\u00a0: on ne sait pas si le service a été prévenu.",retry:"Réessayer"}
} as const;

export function AdmitDrawer({patient,encounter,name,lang,onClose,onAsked}:{patient:string;encounter:string;name:string;lang:"en"|"fr";onClose:()=>void;/** Told when the ward has the request, so that the page says it. */onAsked?:()=>void}){
 const t=T[lang],[visit,setVisit]=useState<VisitState|number|null>(null),[turn,setTurn]=useState(0);
 /** Only for an admission requested before this form was opened: did its reason and ward reach the ward? */
 const [known,setKnown]=useState<"told"|"not-told"|"unread"|null>(null);
 const [reason,setReason]=useState(""),[ward,setWard]=useState(""),[busy,setBusy]=useState(false),[done,setDone]=useState(false),[error,setError]=useState("");
 /** The request whose answer was lost, kept as sent: pressing again repeats it with the same command id. */
 const kept=useRef<Parameters<typeof sendVisitCommand>[3]|null>(null);
 /** The admission is recorded and only the message to the ward is missing: the next press sends that message, never a second request. */
 const recorded=useRef(false),ledger=useRef(commandLedger()).current;
 const tellWard=async(why:string)=>{
  const told=await sendAdmissionDetails({patientId:patient,encounterId:encounter},ward,why,ledger);
  if(told.ok){setDone(true);onAsked?.();}else setError(refusedMessage(t.notTold,told.code,lang));
 };
 useEffect(()=>{let live=true;setVisit(null);setKnown(null);void readVisit(patient,encounter).then(async v=>{
  // Asked before the form is shown, so that nobody reads "requested" while the patient is on no ward's list.
  const asked=typeof v==="object"&&v.stage==="ACTIVE"&&v.admissionRequested?await wardKnowsAdmission({patientId:patient,encounterId:encounter}):null;
  if(!live)return;
  if(asked)recorded.current=asked==="not-told"; // the next press then sends the ward's message only
  setKnown(asked);setVisit(v);
 });return()=>{live=false;};},[patient,encounter,turn]);
 const stands=visit===null?t.reading:typeof visit==="number"?t.failed:known==="not-told"?"":known==="unread"?t.unread:visit.admissionApproved?t.approved:visit.admissionRequested?t.already:visit.stage!=="ACTIVE"?t.notOpen:"";
 const ask=async()=>{
  const why=reason.trim();
  if(!why){setError(t.need);return;}
  if(busy||!visit||typeof visit==="number")return;
  setBusy(true);setError("");
  if(recorded.current){await tellWard(why);setBusy(false);return;}
  const same=kept.current?.inputs.reason===why?kept.current:null;
  const command=same??{commandId:newIntentKey(),expectedRevision:visit.revision,operation:"encounter.request_admission",inputs:{reason:why}};
  const answer=await sendVisitCommand(patient,encounter,"adt-commands",command);
  if(answer.kind==="done"){kept.current=null;recorded.current=true;await tellWard(why);setBusy(false);return;}
  setBusy(false);
  if(answer.kind==="unknown"){kept.current=command;setError(t.lost);return;}
  kept.current=null;
  // The visit changed meanwhile (someone else may have asked): it is read again, so the next press is decided on what is true now.
  setError(t.refused+serverMessage(answer.status===409?"conflict":answer.status===401?"unauthenticated":answer.status===403||answer.status===404?"forbidden":"invalid_request",lang));
  if(answer.status===409)setTurn(n=>n+1);
 };
 return <Drawer title={t.title+(name?" · "+name:"")} onClose={()=>{if(!busy)onClose();}} lang={lang}>
  {done?<p role="status">{t.done}</p>:<>
   {known==="not-told"&&<p role="alert">{t.untold}</p>}
   {stands?<p role={typeof visit==="number"||known==="unread"?"alert":"status"}>{stands}</p>
    :<><Field id="cw-admit-why" label={t.why}><textarea id="cw-admit-why" className="in" rows={3} maxLength={1000} required value={reason} onChange={e=>setReason(e.target.value)}/></Field>
     <WardPicker id="cw-admit-ward" lang={lang} label={t.ward} value={ward} onChange={setWard}/></>}
   {error&&<p role="alert">{error}</p>}</>}
  <Acts>
   {!done&&!stands&&<Btn primary icon={BedDouble} busy={busy} onClick={()=>void ask()}>{known==="not-told"?t.tell:t.ask}</Btn>}
   {!done&&known==="unread"&&<Btn primary icon={RefreshCw} onClick={()=>setTurn(n=>n+1)}>{t.retry}</Btn>}
   <PatientTaskLink screen="M04-S03" patient={patient} encounter={encounter} className="sm"><ExternalLink className="icon-md" aria-hidden="true"/>{t.full}</PatientTaskLink>
  </Acts>
 </Drawer>;
}
