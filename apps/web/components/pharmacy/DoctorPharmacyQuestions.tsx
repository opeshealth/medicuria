"use client";
/**
 * What the pharmacy did with one prescription, shown to the person who treats the patient: on hold and why, a change of medicine, a stop and what
 * was done about it, and the pharmacist's questions. With `canReply` the doctor answers a question here (POST questions/{id}/reply); without it the
 * same lines are read only, for a ward screen. The pharmacy service decides who may read or answer: it asks the medication service whether this
 * person may open the prescription. A read that is refused or fails is said in words and never looks like "nothing from the pharmacy".
 */
import {useEffect,useId,useRef,useState} from "react";
import {Ban,MessageCircleQuestion,PackageCheck,PauseCircle,Replace,Send} from "lucide-react";
import {bff} from "../../lib/clinical-bff";
import {intentIds} from "../../lib/uuid";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {stateLabel,refusedMessage} from "../../lib/clinical/server-message";
import {showTime} from "../../lib/facility-profile";
import {notSuppliedWords} from "../../lib/pharmacy/not-supplied";
import {handOffReason} from "../../lib/service-links.mjs";
import {validOrderRef} from "./detail-links";

type Lang="en"|"fr";
type Row=Record<string,unknown>;
type Care={receivedAt:string;holds:Row[];substitutions:Row[];questions:Row[];stops:Row[];notSupplied:Row[];givenInError:Row[]};
const s=(v:unknown)=>v==null?"":String(v);
const rows=(v:unknown):Row[]=>Array.isArray(v)?v.filter((x):x is Row=>!!x&&typeof x==="object"):[];

const TEXT={
 en:{hold:"On hold at the pharmacy",changed:"Medicine changed by the pharmacy",proposed:"The pharmacy proposes another medicine (waiting for approval)",stopOpen:"The pharmacy has your stop and has not confirmed it yet",
  stopDone:"Stop confirmed by the pharmacy",question:"Question from the pharmacist",yourAnswer:"Answer sent",answer:"Your answer to the pharmacist",send:"Send answer",sending:"Sending…",
  need:"Write an answer of at least 3 letters.",sent:"Answer sent to the pharmacist.",waiting:"Waiting for the doctor’s answer.",refused:"Not sent: ",lost:"No answer from the service. Nothing is sure to be saved: press the button again.",
  unread:"The pharmacy’s holds and questions could not be read.",denied:"Your role cannot read the pharmacy’s holds and questions.",label:"From the pharmacy",received:"Received by the pharmacy",notReceived:"The pharmacy has not confirmed receipt yet. This line updates by itself.",
  notTaken:"The pharmacy did not receive this prescription",stopNotTaken:"The pharmacy did not receive the last change to this prescription",callThem:"Tell the pharmacist, or write the prescription again.",
  notSupplied:"Not supplied by the pharmacy",wrong:"Given in error by the pharmacy, then recorded as such"},
 fr:{hold:"En attente à la pharmacie",changed:"Médicament changé par la pharmacie",proposed:"La pharmacie propose un autre médicament (en attente d’approbation)",stopOpen:"La pharmacie a reçu votre arrêt et ne l’a pas encore confirmé",
  stopDone:"Arrêt confirmé par la pharmacie",question:"Question du pharmacien",yourAnswer:"Réponse envoyée",answer:"Votre réponse au pharmacien",send:"Envoyer la réponse",sending:"Envoi…",
  need:"Écrivez une réponse d’au moins 3 lettres.",sent:"Réponse envoyée au pharmacien.",waiting:"En attente de la réponse du médecin.",refused:"Non envoyé : ",lost:"Le service n’a pas répondu. Rien ne garantit l’enregistrement : appuyez de nouveau sur le bouton.",
  unread:"Les mises en attente et les questions de la pharmacie n’ont pas pu être lues.",denied:"Votre rôle ne peut pas lire les mises en attente et les questions de la pharmacie.",label:"De la pharmacie",received:"Reçue par la pharmacie",notReceived:"La pharmacie n’a pas encore confirmé la réception. Cette ligne se met à jour seule.",
  notTaken:"La pharmacie n’a pas reçu cette ordonnance",stopNotTaken:"La pharmacie n’a pas reçu la dernière modification de cette ordonnance",callThem:"Prévenez le pharmacien, ou refaites l’ordonnance.",
  notSupplied:"Non remis par la pharmacie",wrong:"Remis par erreur par la pharmacie, puis signalé"},
} as const;
/** The reason codes of the pharmacist's question form, in words. */
const REASONS:Record<string,readonly [string,string]>={ALLERGY:["Allergy","Allergie"],INTERACTION:["Interaction","Interaction"],DOSE:["Dose","Dose"],QUANTITY:["Quantity","Quantité"],OTHER:["Other","Autre"],REVIEW:["Medication review","Revue médicamenteuse"],
 PHARMACY_CANCELLED:["Prescription cancelled by the pharmacy","Ordonnance annulée par la pharmacie"]};

/** The pharmacy's questions about a prescription, shown to the doctor, who may answer when that is allowed. */
export function DoctorPharmacyQuestions({orderId,lang,canReply=false}:{orderId:string;lang:Lang;canReply?:boolean}){
 const t=TEXT[lang],valid=validOrderRef(orderId);
 const [care,setCare]=useState<Care|"reading"|"none"|"denied"|"failed">("reading"),[refused,setRefused]=useState<{reason:string;at:string}|null>(null),[again,setAgain]=useState(0),[done,setDone]=useState(false);
 useAutoRefresh(()=>setAgain(n=>n+1));
 // A prescription just signed reaches the pharmacy a few seconds later: it is asked again sooner while the pharmacy does not have it.
 useAutoRefresh(()=>setAgain(n=>n+1),care==="none",10_000);
 useEffect(()=>{
  if(!valid)return;
  let live=true;
  void bff<Row>("pharmacy","GET","orders/"+orderId.toLowerCase()+"/care").then(r=>{
   if(!live)return;
   if(r.ok)setCare({receivedAt:s(r.data?.receivedAt),holds:rows(r.data?.holds),substitutions:rows(r.data?.substitutions),questions:rows(r.data?.questions),stops:rows(r.data?.stops),
    notSupplied:rows(r.data?.notSupplied),givenInError:rows(r.data?.givenInError)});
   // 404: the pharmacy has not received this prescription (yet). That is said: a prescription nobody received looks like any other otherwise.
   else setCare(r.status===404?"none":r.status===403?"denied":"failed");
  });
  // Whether the pharmacy refused the newest message of this prescription (HND-02). An older pharmacy service has no such answer: then nothing is said here.
  void bff<Row>("pharmacy","GET","orders/"+orderId.toLowerCase()+"/delivery").then(r=>{
   if(live&&(r.ok||r.status===404))setRefused(r.ok&&r.data?.state==="REFUSED"?{reason:s(r.data.reason),at:s(r.data.sentAt)}:null);
  });
  return()=>{live=false;};
 },[orderId,valid,again]);
 if(!valid||care==="reading")return null;
 const lost=refused&&<p className="cvw-muted" role="alert" data-pharmacy-refused=""><Ban aria-hidden="true" size={16}/> <strong>{care==="none"?t.notTaken:t.stopNotTaken}:</strong> {handOffReason(refused.reason,lang)} {t.callThem}{refused.at?" · "+showTime(refused.at):""}</p>;
 if(care==="none"&&lost)return lost;
 if(care==="none")return <p className="cvw-muted" data-pharmacy-received="no">{t.notReceived}</p>;
 if(care==="denied"||care==="failed")return <p className="cvw-muted" role={care==="failed"?"status":undefined}>{care==="denied"?t.denied:t.unread}</p>;
 const hold=care.holds.find(h=>h.status==="ACTIVE");
 // The newest live proposal or approval; a rejected change concerns the pharmacy only.
 const swap=care.substitutions.find(v=>v.status==="PROPOSED"||v.status==="APPROVED");
 const stop=care.stops.find(x=>x.status==="OPEN"||x.status==="CONFIRMED");
 return <div role="group" aria-label={t.label} data-pharmacy-care="">
  <p className="cvw-muted" data-pharmacy-received="yes"><PackageCheck aria-hidden="true" size={16}/> {t.received}{care.receivedAt?" · "+showTime(care.receivedAt):""}</p>
  {lost}
  {hold&&<p className="cvw-muted"><PauseCircle aria-hidden="true" size={16}/> <strong>{t.hold}:</strong> {s(hold.reason)} · {showTime(s(hold.heldAt))}</p>}
  {swap&&<p className="cvw-muted"><Replace aria-hidden="true" size={16}/> <strong>{swap.status==="APPROVED"?t.changed:t.proposed}:</strong> {s(swap.originalProductCode)} → {s(swap.substituteProductCode)}. {s(swap.reason)}</p>}
  {stop&&<p className="cvw-muted"><Ban aria-hidden="true" size={16}/> <strong>{stop.status==="CONFIRMED"?t.stopDone:t.stopOpen}</strong>{stop.status==="CONFIRMED"?": "+s(stop.whatWasDone)+" · "+showTime(s(stop.closedAt)):""}</p>}
  {care.notSupplied.slice(0,1).map(n=><p key={s(n.recordId)} className="cvw-muted" data-pharmacy-not-supplied=""><Ban aria-hidden="true" size={16}/> <strong>{t.notSupplied}:</strong> {notSuppliedWords(s(n.reasonCode),lang)}{s(n.note)?". "+s(n.note):""} · {showTime(s(n.recordedAt))}</p>)}
  {care.givenInError.map(g=><p key={s(g.dispenseId)} className="cvw-muted" data-pharmacy-given-in-error=""><Ban aria-hidden="true" size={16}/> <strong>{t.wrong}:</strong> {s(g.reason)} · {showTime(s(g.recordedAt))}</p>)}
  {care.questions.map(q=><Question key={s(q.questionId)} q={q} lang={lang} canReply={canReply} onSent={()=>{setDone(true);setAgain(n=>n+1);}}/>)}
  <p role="status" className={done?"cvw-muted":"visually-hidden"}>{done?t.sent:""}</p>
 </div>;
}

/** One question with its answer, or with the box to answer it. */
function Question({q,lang,canReply,onSent}:{q:Row;lang:Lang;canReply:boolean;onSent:()=>void}){
 const t=TEXT[lang],id=useId();
 const [text,setText]=useState(""),[err,setErr]=useState(""),[busy,setBusy]=useState(false);
 const ids=useRef(intentIds()).current;
 const send=async()=>{
  const reply=text.trim();
  if(reply.length<3){setErr(t.need);return;}
  if(busy)return;
  setBusy(true);setErr("");
  // One key per answer: pressing again after a lost reply never answers twice.
  const intent=s(q.questionId)+"|"+reply;
  const r=await bff("pharmacy","POST","questions/"+s(q.questionId).toLowerCase()+"/reply",{body:{reply},idempotencyKey:ids.id(intent)});
  ids.settle(intent,r.status);
  setBusy(false);
  if(r.ok){setText("");onSent();}
  else setErr(r.status===0||r.status>=500?t.lost:refusedMessage(t.refused,r.error,lang));
 };
 const code=s(q.reasonCode),why=REASONS[code]?.[lang==="fr"?1:0]??stateLabel(code,lang);
 return <div>
  <p className="cvw-muted"><MessageCircleQuestion aria-hidden="true" size={16}/> <strong>{t.question} ({why}):</strong> {s(q.message)} · {showTime(s(q.askedAt))}</p>
  {q.status==="REPLIED"?<p className="cvw-muted"><strong>{t.yourAnswer}:</strong> {s(q.replyText)} · {showTime(s(q.repliedAt))}</p>
   :!canReply?<p className="cvw-muted">{t.waiting}</p>
   :<div className="cvw-form cvw-noprint">
    <label htmlFor={id}>{t.answer}</label>
    <textarea id={id} rows={2} maxLength={1000} value={text} aria-invalid={err?true:undefined} aria-describedby={err?id+"-e":undefined} onChange={e=>{setText(e.target.value);setErr("");}}/>
    {err&&<p id={id+"-e"} role="alert">{err}</p>}
    <button type="button" className="cvw-secondary" disabled={busy} onClick={()=>void send()}><Send aria-hidden="true"/>{busy?t.sending:t.send}</button>
   </div>}
 </div>;
}
