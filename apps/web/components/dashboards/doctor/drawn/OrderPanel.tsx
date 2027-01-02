"use client";
/**
 * One order, as drawn (2-doctor.html W.order): the patient, what was ordered and when, the four steps, then Cancel (or Stop) with a coded reason,
 * "Ask the department", "View result", "Order again" and "Full record", and a link to the screen that did this work before.
 *
 * Each action is the owner's own command: a prescription goes through the M08 transition (hold or cancel, D299), a laboratory order and an imaging
 * request through their cancel commands, a blood request through its decision. The services check the right, the state and the version; a refusal is
 * said in words. "Ask the department" is an internal message to the role the hospital set (doctorDesk.*Role); nothing is ever sent to the patient.
 */
import {useRef,useState} from "react";
import {AlertTriangle,Circle,CircleCheck,Eye,ExternalLink,MessageSquare,OctagonX,Printer,Repeat,Send,User,X} from "lucide-react";
import {bff} from "../../../../lib/clinical-bff";
import {imaging} from "../../../../lib/imaging/client";
import {medicationCall} from "../../../../lib/medication/client";
import {api as bloodApi} from "../../../../lib/blood-bank/client";
import {EmergencySignature} from "./TransfusionRequestForm";
import {intentIds} from "../../../../lib/uuid";
import {refusedMessage} from "../../../../lib/clinical/server-message";
import {recordNumber} from "../../../../lib/registry/patient-search";
import {showTime} from "../../../../lib/facility-profile";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {usePatientAllergyStatus} from "../../../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../../../lib/allergies/allergy-reading.mjs";
import type {PatientIdentity} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {STEP_WORDS,askDepartment,fill,progressOf,type Desk,type Kind} from "../desk";
import {holdReasons} from "./DoctorOrderForms";
import {Acts,Btn,Drawer,Field,Ic,PatientWho,Pill,cx,type Lang} from "./Kit";
import {confirmEnding} from "../../../ui/confirm-ending";

/** One row of the Orders list. `status` is the owner's state; `dispense` is the pharmacy's newest state of a prescription, when it could be read. */
export type Order={key:string;kind:Kind;id:string;patientId:string;what:string|null;status:string;at:string|null;version?:number|null;by?:string|null;note?:string|null;/** An emergency blood request whose release nobody has signed. */toSign?:boolean;dispense?:string|null};

const TEXT={
 en:{kinds:{rx:"Prescriptions",lab:"Laboratory",img:"Imaging",blood:"Blood"},title:"{k} · {n}",byYou:"Ordered by you at {t}",byOther:"Ordered at {t}",allergy:"Allergy: ",noAllergy:"No known allergy",
  cancelled:"Cancelled",done:"done",reason:"Reason, needed to cancel",stopReason:"Reason, needed to stop",choose:"Choose…",cancel:"Cancel this order",stop:"Stop this medicine",hold:"Hold this medicine",ask:"Ask the department",
  message:"Message",send:"Send",sent:"Message sent to the department.",notSent:"The message was not sent: ",askTitle:"Question about an order",again:"Order again",print:"Print prescription",record:"Full record",result:"View result",full:"Open in its own screen",
  needReason:"Choose the reason first.",needMessage:"Write the message first.",refused:"Not recorded: ",cancelDone:"Order cancelled.",holdDone:"Medicine on hold.",tooLate:"The department has already started, so it can no longer be cancelled here. Ask the department.",
  noReason:"The blood bank keeps no reason with a cancellation.",notYours:"Only the doctor who asked for the blood can cancel it.",why:"Reason: ",elsewhere:"To cancel this order, open it in its own screen."},
 fr:{kinds:{rx:"Prescriptions",lab:"Laboratoire",img:"Imagerie",blood:"Sang"},title:"{k} · {n}",byYou:"Demandé par vous à {t}",byOther:"Demandé à {t}",allergy:"Allergie : ",noAllergy:"Aucune allergie connue",
  cancelled:"Annulée",done:"fait",reason:"Motif, obligatoire pour annuler",stopReason:"Motif, obligatoire pour arrêter",choose:"Choisir…",cancel:"Annuler cette demande",stop:"Arrêter ce médicament",hold:"Suspendre ce médicament",ask:"Interroger le service",
  message:"Message",send:"Envoyer",sent:"Message envoyé au service.",notSent:"Le message n’a pas été envoyé : ",askTitle:"Question sur une demande",again:"Demander à nouveau",print:"Imprimer l’ordonnance",record:"Dossier complet",result:"Voir le résultat",full:"Ouvrir dans son écran",
  needReason:"Choisissez d’abord le motif.",needMessage:"Écrivez d’abord le message.",refused:"Non enregistré : ",cancelDone:"Demande annulée.",holdDone:"Médicament suspendu.",tooLate:"Le service a déjà commencé : la demande ne peut plus être annulée ici. Interrogez le service.",
  noReason:"La banque de sang ne conserve pas de motif d’annulation.",notYours:"Seul le médecin qui a demandé le sang peut annuler la demande.",why:"Motif : ",elsewhere:"Pour annuler cette demande, ouvrez-la dans son écran."},
} as const;
/** The states in which each owner still accepts a cancellation; the service decides, this only avoids offering a refused button. */
const CANCELLABLE:Record<Kind,readonly string[]>={rx:["DRAFT","AUTHORIZED","HELD"],lab:["REQUESTED","ACCEPTED","RECOLLECT_REQUIRED"],img:["REQUESTED","RETURNED","SCHEDULED","DECLINED"],blood:["REQUESTED","ACKNOWLEDGED","CROSSMATCHED","RESERVED"]};
/** The screen each order was opened on before this panel. */
const SCREEN:Record<Kind,string>={rx:"M08-S05",lab:"M11-S01",img:"M12-S01",blood:"M15-S03"};

export function OrderPanel({lang,order,what,who,mine,desk,onClose,onChanged,onOrderBlood,onAgain,onPrint}:{lang:Lang;order:Order;what:string;who:PatientIdentity|undefined;mine:boolean;desk:Desk;
 onClose:()=>void;/** After a recorded change: the list is read again and the words are shown. */onChanged:(message:string)=>void;onOrderBlood:()=>void;/** Opens the ordering form of this patient, filled from this order. */onAgain:()=>void;/** Opens the paper of this signed prescription. */onPrint:()=>void}){
 const t=TEXT[lang],kind=order.kind;
 const [why,setWhy]=useState(""),[err,setErr]=useState(""),[said,setSaid]=useState(""),[busy,setBusy]=useState(false),[asking,setAsking]=useState(false),[msg,setMsg]=useState("");
 const ids=useRef(intentIds()),/** The time of one intent: a retry must send the very same command. */times=useRef(new Map<string,string>());
 const allergy=usePatientAllergyStatus(order.patientId,lang);
 const step=progressOf(kind,kind==="rx"&&order.status==="AUTHORIZED"&&order.dispense?order.dispense:order.status),words=STEP_WORDS[kind][lang];
 const finished=step.reached===3,rx=kind==="rx",open=CANCELLABLE[kind].includes(order.status)&&!(kind==="blood"&&!mine),/** The owner checks the version, so an order found only by the search has no change button. */canCancel=open&&typeof order.version==="number";
 const reasons=holdReasons(lang).filter(([code])=>rx||code!=="ADVERSE_REACTION");
 /** Cancels or holds the order at the service that owns it. The time of the change is kept with the command id: a retry must send the very same command,
  * or the service refuses it as another one. */
 const change=async(action:"CANCEL"|"HOLD")=>{
  if(kind!=="blood"&&!why){setErr(t.needReason);return;}
  // The other orders ask for a reason first; a blood request has none, so the press itself is asked again.
  if(kind==="blood"&&!await confirmEnding(lang,t.cancel,(who?.name??"—")+" · "+what,lang==="fr"?"La banque de sang ne prépare plus ce sang. Pour l’obtenir, il faut le demander de nouveau.":"The blood bank stops preparing this blood. To have it, it must be ordered again."))return;
  const intent=order.key+action+why,commandId=ids.current.id(intent),version=order.version??undefined;
  const effectiveAt=times.current.get(commandId)??new Date().toISOString();times.current.set(commandId,effectiveAt);
  setBusy(true);setErr("");setSaid("");
  const r=rx?await medicationCall<unknown>("POST","transition/"+order.id,{commandId,ifVersion:version,action,reasonCode:why,effectiveAt})
   :kind==="lab"?await bff<unknown>("lab","POST","orders/"+order.id+"/cancel",{body:{commandId,reasonCode:why,...(version!==undefined?{expectedVersion:version}:{})},idempotencyKey:commandId})
   :kind==="img"?await imaging<unknown>("POST","requests/"+order.id+"/cancel",{commandId,reasonCode:why,expectedVersion:version})
   :await bloodApi<unknown>("POST","request-decision/"+order.id,{body:{commandId,expectedVersion:version,action:"CANCEL"}});
  ids.current.settle(intent,r.status);
  setBusy(false);
  if(!r.ok){setErr(refusedMessage(t.refused,r.error,lang));return;}
  onChanged(action==="HOLD"?t.holdDone:t.cancelDone);
 };
 /** The record number, never the name, goes into the message: a message list is read by more people than a record is. */
 const ask=async()=>{
  if(!msg.trim()){setErr(t.needMessage);return;}
  setBusy(true);setErr("");setSaid("");
  const r=await askDepartment(desk.roles[kind],t.askTitle+" · "+what,recordNumber(order.patientId)+" · "+what.slice(0,150)/* 1000 characters in all: the name of the order gives way, never the message */+"\n"+msg.trim(),lang);
  setBusy(false);
  if(!r.ok){setErr(refusedMessage(t.notSent,r.error,lang));return;}
  setMsg("");setAsking(false);setSaid(t.sent);
 };
 return <Drawer title={fill(t.title,{k:t.kinds[kind],n:who?.name??"—"})} onClose={onClose} width={860} lang={lang}>
  <PatientWho who={who} lang={lang}/>
  <p><Pill tone={allergy.status==="present"?"urg":allergy.status==="none"?"ok":"warn"} icon={AlertTriangle}>{allergy.status==="present"?t.allergy+allergy.summary:allergy.status==="none"?t.noAllergy:allergyGapWords(allergy.why,lang)}</Pill></p>
  <p><b>{what}</b>{order.at&&<><br/><small>{fill(mine?t.byYou:t.byOther,{t:showTime(order.at)})}</small></>}</p>
  <div className={cx.acts}>{words.map((w,i)=><Pill key={w} tone={!step.stopped&&i<=step.reached?"ok":"grey"} icon={!step.stopped&&i<=step.reached?CircleCheck:Circle}>{w}{!step.stopped&&i<=step.reached&&<span className={cx.why}>{" "+t.done}</span>}</Pill>)}</div>
  {step.stopped?<p><Pill tone="urg" icon={X}>{step.word?.[lang==="fr"?1:0]??t.cancelled}</Pill></p>:step.word&&<p><Pill tone="warn">{step.word[lang==="fr"?1:0]}</Pill></p>}
  {order.note&&<p>{t.why+order.note}</p>}
  {kind==="blood"&&order.toSign&&<EmergencySignature lang={lang} requestId={order.id} onSigned={()=>onChanged(lang==="fr"?"Délivrance en urgence vitale signée.":"Emergency release signed.")}/>}
  {canCancel&&<>
   {kind==="blood"?<p className={cx.note}>{t.noReason}</p>
    :<Field id="op-why" label={rx?t.stopReason:t.reason}><select id="op-why" className={cx.in} value={why} onChange={e=>setWhy(e.target.value)}><option value="">{t.choose}</option>{reasons.map(([code,words])=><option key={code} value={code}>{words}</option>)}</select></Field>}
   <Acts><Btn icon={rx?OctagonX:X} busy={busy} onClick={()=>void change("CANCEL")}>{rx?t.stop:t.cancel}</Btn>
    {rx&&order.status==="AUTHORIZED"&&<Btn icon={Circle} busy={busy} onClick={()=>void change("HOLD")}>{t.hold}</Btn>}</Acts></>}
  {!canCancel&&!finished&&!step.stopped&&<p className={cx.note}>{open?t.elsewhere:kind==="blood"&&!mine?t.notYours:t.tooLate}</p>}
  {err&&<p className={cx.note} role="alert">{err}</p>}
  <p className={cx.note} role="status">{said}</p>
  {asking&&<><Field id="op-msg" label={t.message}><textarea id="op-msg" className={cx.in} maxLength={800} value={msg} onChange={e=>setMsg(e.target.value)}/></Field>
   <Acts><Btn primary icon={Send} busy={busy} onClick={()=>void ask()}>{t.send}</Btn></Acts></>}
  <Acts>
   {finished&&kind==="lab"&&<PatientTaskLink screen="M11-S09" patient={order.patientId} order={order.id} className={cx.sm+" "+cx.p}><Ic icon={Eye}/>{t.result}</PatientTaskLink>}
   {finished&&kind==="img"&&<PatientTaskLink screen="M12-S01" patient={order.patientId} className={cx.sm+" "+cx.p}><Ic icon={Eye}/>{t.result}</PatientTaskLink>}
   {!step.stopped&&<Btn icon={MessageSquare} onClick={()=>setAsking(v=>!v)}>{t.ask}</Btn>}
   {rx&&order.status==="AUTHORIZED"&&<Btn icon={Printer} onClick={onPrint}>{t.print}</Btn>}
   <Btn icon={Repeat} onClick={kind==="blood"?onOrderBlood:onAgain}>{t.again}</Btn>
   <PatientTaskLink screen="M01-S03" patient={order.patientId} className={cx.sm}><Ic icon={User}/>{t.record}</PatientTaskLink>
   {kind==="blood"?<Btn icon={ExternalLink} href={screenPath(SCREEN.blood)}>{t.full}</Btn>
    :<PatientTaskLink screen={SCREEN[kind]} patient={order.patientId} order={kind==="img"?undefined:order.id} className={cx.sm}><Ic icon={ExternalLink}/>{t.full}</PatientTaskLink>}
  </Acts>
 </Drawer>;
}
