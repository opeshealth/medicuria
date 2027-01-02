"use client";
/**
 * The drawn imaging steps that V509 records, as forms on the drawn pages: vetting (accept with a protocol, or return to the
 * doctor), resend of a returned order, arrival and identity check, release of a verified result, critical-finding attempts and
 * acknowledgement, and the departmental registers (machines, maintenance/QC, dose badges, contrast stock) plus imaging settings.
 * Every command goes to the M12 service through the imaging BFF with one command id per intent (a retry after a lost answer
 * reuses it, so nothing acts twice); a refusal shows the service's own code in the shared wording. Nothing is decided here.
 */
import {DateInput} from "../ui/DateInput";
import {useRef,useState,type FormEvent,type ReactNode} from "react";
import {Banknote,Check,Phone,Save,Send,UserX} from "lucide-react";
import {imaging,reason as reasonRe,type Result} from "../../lib/imaging/client";
import {uuidV4} from "../../lib/uuid";
import {allergyCall} from "../../lib/allergies/client";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {saveToldAllergies,toldAllergies} from "../../lib/imaging/arrival-allergy.mjs";
import {allergyLeft} from "./AllergyLeftNotice";
import {mayRead,useMayChange} from "../../lib/app-shell/viewer-access";
import {findingWords,type FindingLike} from "../../lib/imaging/finding-state.mjs";
import {imagingMessage} from "../../lib/imaging/messages";
import {departmentDateTime} from "../../lib/imaging/date-format";
import {facilityZone,showTime} from "../../lib/facility-profile";
import {refusedWith,serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {PAYMENT_REFUSALS,isPaymentWait,paymentKind,type PaymentFacts} from "../../lib/payment-state";
import {call} from "../../lib/billing-and-cashier/client";
import {everyPage} from "../../lib/billing-and-cashier/price-list";
import type {PriceItem} from "../../lib/billing-and-cashier/price-list";
import {formatMinor as amountWords} from "../../lib/billing-and-cashier/format";
import {currencyNameNow,takeBillingSettings} from "../../lib/currency-words";
import {decimalsFromCurrencyList,decimalsFor,type DecimalsMap} from "../../lib/billing-and-cashier/amount";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import {useImagingSettings} from "../../lib/imaging/department-settings";
import {NO_ANSWERS,arrivalAnswers,type SafetyAnswers,type ScanFacts} from "../../lib/imaging/arrival-safety";
import {cx,imagingCss as css,imagingFormCss as fcss,type Lang} from "../drawn-work/DrawnWork";
import {EXAM_TYPES,modalityWord,type ImagingText} from "./imaging-drawn-text";
import {MoreDetails} from "../lab/MoreDetails";

/** Staff write a reason in their own words; the service stores it as a code (the old imaging screens' conversion). */
export const reasonCode=(words:string)=>words.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^[_0-9]+|_+$/g,"").slice(0,64);
export const refusalText=(code:string,lang:Lang)=>imagingMessage(code,lang)??serverMessage(code,lang);
type Notice={kind:"ok"|"err"|"wait";text:string}|null;

/** One command id per intent, kept until the service gives a definite answer: a retry after an outage cannot act twice. */
export function useImagingPost(){
 const commands=useRef<Record<string,string>>({});
 return async(route:string,body:Record<string,unknown>)=>{
  const key=route+" "+JSON.stringify(body),commandId=commands.current[key]??=uuidV4();
  const r=await imaging<Record<string,unknown>>("POST",route,{commandId,...body});
  if(r.ok||(r.status>0&&r.status<500&&r.status!==401))delete commands.current[key];
  return r;
 };
}
/** Same, for commands whose body carries no commandId (config approve/retire, modality sync): the service reads the empty body. */
export const postImagingEmpty=(route:string)=>imaging<Record<string,unknown>>("POST",route,{});

/** The service waits for the cashier: a notice, not a fault. */
function PaymentWait({text,role}:{text:string;role:"note"|"status"}){return <p className={cx(fcss.notice,fcss.wait)} role={role}><Banknote aria-hidden="true"/><span>{text}</span></p>;}
function NoticeBox({notice}:{notice:Notice}){
 if(!notice)return null;
 if(notice.kind==="wait")return <PaymentWait role="status" text={notice.text}/>;
 return <p className={cx(fcss.notice,notice.kind==="err"&&fcss.err)} role={notice.kind==="err"?"alert":"status"}>{notice.text}</p>;
}
function Field({label,hint,children}:{label:string;hint?:string;children:ReactNode}){
 return <label className={fcss.field}><span>{label}</span>{children}{hint&&<small>{hint}</small>}</label>;
}
function CheckField({label,checked,onChange}:{label:string;checked:boolean;onChange:(v:boolean)=>void}){
 return <label className={cx("chk",fcss.check)}><input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/><span>{label}</span></label>;
}
const DEC=/^[0-9]{1,8}([.][0-9]{1,4})?$/;
const decOk=(v:string)=>DEC.test(v.trim().replace(",","."));
const dec=(v:string)=>v.trim().replace(",",".");

/** A vetting, resend, check-in or release step for one order, on the drawn queue that owns it. */
export function VetForm({requestId,lang,t,onDone}:{requestId:string;lang:Lang;t:ImagingText;onDone:()=>void}){
 const post=useImagingPost(),[mode,setMode]=useState<"ACCEPT"|"RETURN">("ACCEPT"),[protocol,setProtocol]=useState(""),[priority,setPriority]=useState(""),
  [contrast,setContrast]=useState(""),[words,setWords]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const code=reasonCode(words);
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy)return;
  if(mode==="ACCEPT"&&!protocol.trim()){setNotice({kind:"err",text:t.invalidForm});return;}
  if(mode==="RETURN"&&!reasonRe.test(code)){setNotice({kind:"err",text:t.invalidForm});return;}
  setBusy(true);setNotice(null);
  const r=await post("requests/"+requestId+"/vet",mode==="ACCEPT"
   ?{decision:"ACCEPT",protocol:protocol.trim(),...(priority?{priority}:{}),...(contrast?{contrastRequired:contrast==="true"}:{})}
   :{decision:"RETURN",reasonCode:code});
  setBusy(false);
  if(!r.ok){setNotice({kind:"err",text:refusedWith(t.refused,r.error,refusalText(r.error,lang))});return;}
  setNotice({kind:"ok",text:t.saved});onDone();
 };
 return <form className={fcss.form} onSubmit={e=>void submit(e)}>
  <h3>{t.vetTitle}</h3>
  <div className={css.actions} role="group" aria-label={t.vetTitle}>
   <button type="button" className={cx("button-secondary",css.btn)} aria-pressed={mode==="ACCEPT"} onClick={()=>setMode("ACCEPT")}><Check aria-hidden="true"/>{t.acceptProtocol}</button>
   <button type="button" className={cx("button-secondary",css.btn)} aria-pressed={mode==="RETURN"} onClick={()=>setMode("RETURN")}>{t.returnToDoctorBtn}</button>
  </div>
  {mode==="ACCEPT"?<>
   <Field label={t.protocol}><input className={fcss.input} value={protocol} maxLength={120} onChange={e=>setProtocol(e.target.value)} required/></Field>
   <div className={fcss.row2}>
    <Field label={t.priority}><select className={fcss.input} value={priority} onChange={e=>setPriority(e.target.value)}>
     <option value="">{t.keepPriority}</option><option value="ROUTINE">{t.routine}</option><option value="URGENT">{t.urgent}</option><option value="ASAP">{t.urgent} (ASAP)</option><option value="STAT">{t.emergency}</option></select></Field>
    <Field label={t.contrastGivenYes}><select className={fcss.input} value={contrast} onChange={e=>setContrast(e.target.value)}>
     <option value="">{t.keepContrast}</option><option value="true">{lang==="fr"?"Oui":"Yes"}</option><option value="false">{lang==="fr"?"Non":"No"}</option></select></Field>
   </div>
  </>:<Field label={lang==="fr"?"Note ou motif du retour":"Note or reason for return"} hint={t.wordsHint}><input className={fcss.input} value={words} onChange={e=>setWords(e.target.value)} required/></Field>}
  <NoticeBox notice={notice}/>
  <button type="submit" className={cx("button-primary",css.btn)} disabled={busy}><Send aria-hidden="true"/>{mode==="ACCEPT"?t.acceptProtocol:t.returnToDoctorBtn}</button>
 </form>;
}
export function ResendForm({requestId,lang,t,onDone}:{requestId:string;lang:Lang;t:ImagingText;onDone:()=>void}){
 const post=useImagingPost(),[note,setNote]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy)return;setBusy(true);setNotice(null);
  const r=await post("requests/"+requestId+"/resend",note.trim()?{note:note.trim().slice(0,500)}:{});
  setBusy(false);
  if(!r.ok){setNotice({kind:"err",text:refusedWith(t.refused,r.error,refusalText(r.error,lang))});return;}
  setNotice({kind:"ok",text:t.saved});onDone();
 };
 return <form className={fcss.form} onSubmit={e=>void submit(e)}>
  <Field label={t.resendNote}><input className={fcss.input} value={note} maxLength={500} onChange={e=>setNote(e.target.value)}/></Field>
  <NoticeBox notice={notice}/>
  <button type="submit" className={cx("button-primary",css.btn)} disabled={busy}><Send aria-hidden="true"/>{t.resendBtn}</button>
 </form>;
}
/** Records the patient's arrival for an examination. Name, date of birth and examination must each be confirmed, so that the right patient is examined.
 * Payment rules are the service's; an unpaid request says so. */
export function CheckInForm({requestId,payment,expectedVersion,lang,t,onDone}:{requestId:string;payment?:PaymentFacts&{paymentHolds?:boolean};expectedVersion:number;lang:Lang;t:ImagingText;onDone:()=>void}){
 const post=useImagingPost(),[name,setName]=useState(false),[dob,setDob]=useState(false),[exam,setExam]=useState(false),[prep,setPrep]=useState("YES"),[receipt,setReceipt]=useState(""),[unpaidWhy,setUnpaidWhy]=useState(""),
  [busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const held=PAYMENT_REFUSALS[payment&&paymentKind(payment)==="price"?"payment_price_missing":"payment_required"][lang==="fr"?1:0];
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy)return;
  const rc=receipt.trim();
  if(!name||!dob||!exam||(rc&&!/^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,63}$/.test(rc))){setNotice({kind:"err",text:t.invalidForm});return;}
  setBusy(true);setNotice(null);
  const r=await post("requests/"+requestId+"/check-in",{expectedVersion,nameConfirmed:true,dobConfirmed:true,examConfirmed:true,preparation:prep,...(rc?{paymentReceiptRef:rc}:{}),...(unpaidWhy.trim()?{paymentOverrideReason:unpaidWhy.trim()}:{})});
  setBusy(false);
  if(!r.ok){const why=refusalText(r.error,lang),wait=isPaymentWait(why);setNotice({kind:wait?"wait":"err",text:wait?why:refusedWith(t.refused,r.error,why)});return;}
  setNotice({kind:"ok",text:t.saved});onDone();
 };
 return <form className={fcss.form} onSubmit={e=>void submit(e)}>
  <h3>{t.checkInTitle}</h3>
  <CheckField label={t.nameConfirmed} checked={name} onChange={setName}/>
  <CheckField label={t.dobConfirmed} checked={dob} onChange={setDob}/>
  <CheckField label={t.examConfirmed} checked={exam} onChange={setExam}/>
  <Field label={t.preparation}><select className={fcss.input} value={prep} onChange={e=>setPrep(e.target.value)}>
   <option value="YES">{t.prepYes}</option><option value="NO">{t.prepNo}</option><option value="NOT_NEEDED">{t.prepNa}</option></select></Field>
  {payment?.paymentHolds&&<PaymentWait role="note" text={held}/>}
  {/* Open only while the payment is not seen; otherwise the cashier has already answered. */}
  <MoreDetails lang={lang} show={!!payment?.paymentHolds}><Field label={lang==="fr"?"Numéro du reçu de caisse (si la caisse ne montre pas le paiement)":"Cashier receipt number (when the payment is not shown here)"}
   hint={lang==="fr"?"Jamais pour une urgence. L’imagerie n’encaisse pas.":"Never for an emergency. Imaging takes no money."}><input className={fcss.input} value={receipt} maxLength={64} onChange={e=>setReceipt(e.target.value)}/></Field></MoreDetails>
  {payment?.paymentHolds&&<Field label={lang==="fr"?"Recevoir sans paiement : écrivez le motif":"Let in unpaid: write the reason"}><input className={fcss.input} value={unpaidWhy} maxLength={500} onChange={e=>setUnpaidWhy(e.target.value)}/></Field>}
  <NoticeBox notice={notice}/>
  <button type="submit" className={cx("button-primary",css.btn)} disabled={busy}><Check aria-hidden="true"/>{t.checkIn}</button>
 </form>;
}
/** The safety questions, asked again when the patient is here. "Ask the radiologist" holds the patient: nobody scans before the answer. */
export function SafetyQuestionsForm({requestId,patientId,scan,expectedVersion,lang,t,onDone}:{requestId:string;patientId:string;/** The kind of scan, and why the doctor let it go ahead. */scan?:ScanFacts;expectedVersion:number;lang:Lang;t:ImagingText;onDone:()=>void}){
 const known=usePatientAllergyStatus(patientId,lang),{mriImplantNoteRequired}=useImagingSettings(),[medicines,setMedicines]=useState("");
 const post=useImagingPost(),[a,setA]=useState<SafetyAnswers>(NO_ANSWERS),[busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const fr=lang==="fr",no=["No",fr?"Non":"No"],yes=["Yes",fr?"Oui":"Yes"];
 const questions:[Exclude<keyof SafetyAnswers,"note">,string,string[][]][]=[
  ["pregnancy",fr?"Grossesse possible":"Could be pregnant",[no,yes,["Not applicable",fr?"Sans objet":"Does not apply"]]],
  ["implant",fr?"Implant ou métal dans le corps":"Implant or metal in the body",[no,yes]],
  ["contrast",fr?"Allergie au produit de contraste":"Allergy to contrast",[no,yes]],
  ["drugs",fr?"Allergie à un médicament":"Allergy to a medicine",[no,yes]],
  ["latex",fr?"Allergie au latex":"Allergy to latex",[no,yes]],
  ["kidney",fr?"Fonction rénale vérifiée":"Kidney function checked",[yes,no,["Not needed",fr?"Non requise":"Not needed"]]],
  ["goAhead",fr?"L’examen peut-il se faire ?":"Can the examination go ahead?",[["YES",fr?"Oui":"Yes"],["ASK",fr?"Demander au radiologue":"Ask the radiologist"]]]];
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy)return;
  const body=arrivalAnswers(a,expectedVersion,{...scan,implantNote:mriImplantNoteRequired});
  if(!body){setNotice({kind:"err",text:fr?"Répondez à chaque question. En cas d’allergie, de grossesse possible ou d’implant pour une IRM, écrivez pourquoi l’examen peut se faire ou demandez au radiologue.":"Answer every question. With an allergy, a possible pregnancy or an implant for an MRI, write why the examination may go ahead or ask the radiologist."});return;}
  setBusy(true);setNotice(null);
  const r=await post("requests/"+requestId+"/arrival-screening",body);
  setBusy(false);
  if(!r.ok){setNotice({kind:"err",text:refusedWith(t.refused,r.error,refusalText(r.error,lang))});return;}
  setNotice({kind:"ok",text:t.saved});
  // PATIENT SAFETY: the doctor and the medicine checks read the allergy record, not these answers.
  const told=toldAllergies(a,medicines,known.status==="present"?known.summary:"",lang);
  // What does not reach the record is said on every imaging page (AllergyLeftNotice): this form closes, and the person may leave, before the save answers.
  void allergyLeft.follow(patientId,saveToldAllergies({patientId,substances:told.save,newId:uuidV4,call:allergyCall}),told.ask,told.save);
  onDone();
 };
 return <form className={fcss.form} onSubmit={e=>void submit(e)}>
  <h3>{fr?"Questions de sécurité":"Safety questions"}</h3>
  {questions.map(([k,label,options])=><Field key={k} label={label}><select className={fcss.input} value={a[k]} onChange={e=>setA({...a,[k]:e.target.value})} required>
   <option value="">{fr?"Choisir":"Choose"}</option>{options.map(([v,w])=><option key={v} value={v}>{w}</option>)}</select></Field>)}
  {a.drugs==="Yes"&&<Field label={fr?"À quel médicament ?":"Which medicine?"} hint={fr?"Séparez plusieurs noms par une virgule. Ils vont dans le dossier d’allergies.":"Separate several names with a comma. They go to the allergy record."}><input className={fcss.input} value={medicines} maxLength={300} onChange={e=>setMedicines(e.target.value)}/></Field>}
  <Field label={fr?"Note (en cas d’allergie, de grossesse possible ou d’implant pour une IRM, pourquoi l’examen peut se faire)":"Note (with an allergy, a possible pregnancy or an implant for an MRI, why the examination may go ahead)"} hint={scan?.doctorReason?(fr?"Motif écrit par le médecin : ":"Reason written by the doctor: ")+scan.doctorReason:undefined}><input className={fcss.input} value={a.note} maxLength={500} onChange={e=>setA({...a,note:e.target.value})}/></Field>
  <NoticeBox notice={notice}/>
  <button type="submit" className={cx("button-primary",css.btn)} disabled={busy}><Check aria-hidden="true"/>{fr?"Enregistrer les réponses":"Save the answers"}</button>
 </form>;
}
/** The drawn "No show": the booked patient did not come. The service records the missed appointment and frees the room; the order stays, to be booked again. */
export function NoShowForm({requestId,expectedVersion,lang,t,onDone}:{requestId:string;expectedVersion:number;lang:Lang;t:ImagingText;onDone:()=>void}){
 const post=useImagingPost(),[code,setCode]=useState("DID_NOT_ATTEND"),[busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const options:[string,string][]=[["DID_NOT_ATTEND",t.nsDid],["NO_CONTACT",t.nsContact],["PATIENT_UNWELL",t.nsUnwell],["COST_OR_PAYMENT",t.nsCost],["TRANSPORT_PROBLEM",t.nsTransport],["OTHER_REASON",t.nsOther]];
 /** Records that the patient did not come, with a coded reason and the version read. */
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy)return;setBusy(true);setNotice(null);
  const r=await post("requests/"+requestId+"/no-show",{expectedVersion,reasonCode:code});
  setBusy(false);
  if(!r.ok){setNotice({kind:"err",text:refusedWith(t.refused,r.error,refusalText(r.error,lang))});return;}
  setNotice({kind:"ok",text:t.saved});onDone();
 };
 return <form className={fcss.form} onSubmit={e=>void submit(e)}>
  <h3>{t.noShowTitle}</h3>
  <Field label={t.noShowReason} hint={t.noShowHint}><select className={fcss.input} value={code} onChange={e=>setCode(e.target.value)}>
   {options.map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></Field>
  <NoticeBox notice={notice}/>
  <button type="submit" className={cx("button-secondary",css.btn)} disabled={busy}><UserX aria-hidden="true"/>{t.noShowBtn}</button>
 </form>;
}
/** Hands over a verified report. The receiver's identity must be checked, and anybody other than the ordering doctor is named. */
/** With `again`, the report was released before: the sentence says why, and the patient is offered first. */
export function ReleaseForm({requestId,expectedVersion,again,lang,t,onDone}:{requestId:string;expectedVersion:number;again?:string;lang:Lang;t:ImagingText;onDone:()=>void}){
 const post=useImagingPost(),[to,setTo]=useState(again===undefined?"ORDERING_DOCTOR":"ORDERING_DOCTOR_AND_PATIENT"),[collector,setCollector]=useState(""),[idOk,setIdOk]=useState(false),
  [busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const needsName=to!=="ORDERING_DOCTOR";
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy)return;
  if(!idOk||(needsName&&!collector.trim())){setNotice({kind:"err",text:t.invalidForm});return;}
  setBusy(true);setNotice(null);
  const r=await post("requests/"+requestId+"/release",{expectedVersion,releasedToCode:to,identityChecked:true,...(collector.trim()?{collectorName:collector.trim().slice(0,120)}:{})});
  setBusy(false);
  if(!r.ok){setNotice({kind:"err",text:refusedWith(t.refused,r.error,refusalText(r.error,lang))});return;}
  setNotice({kind:"ok",text:t.saved});onDone();
 };
 return <form className={fcss.form} onSubmit={e=>void submit(e)}>
  <h3>{t.releaseTitle}</h3>
  {again&&<p className={fcss.notice} role="note">{again}</p>}
  <p className={fcss.hint}>{t.cdNote}</p>
  <Field label={t.releasedTo}><select className={fcss.input} value={to} onChange={e=>setTo(e.target.value)}>
   <option value="ORDERING_DOCTOR">{t.toDoctor}</option><option value="ORDERING_DOCTOR_AND_PATIENT">{t.toDoctorPatient}</option>
   <option value="ORDERING_DOCTOR_AND_REPRESENTATIVE">{t.toDoctorRep}</option></select></Field>
  {needsName&&<Field label={t.collectorName}><input className={fcss.input} value={collector} maxLength={120} onChange={e=>setCollector(e.target.value)} required/></Field>}
  <CheckField label={t.identityChecked} checked={idOk} onChange={setIdOk}/>
  <NoticeBox notice={notice}/>
  <button type="submit" className={cx("button-primary",css.btn)} disabled={busy}><Send aria-hidden="true"/>{t.release}</button>
 </form>;
}

/** One critical-finding communication attempt and the read-back acknowledgement, as the old imaging screens do them. */
export type CriticalAlertLike={alertId:string;recipientId?:string|null;recipientName?:string|null;version:number;canAcknowledge?:boolean;dueAt?:string|null;escalatedAt?:string|null;
 attempts:{attemptId?:string;methodCode:string;outcomeCode:string;attemptedAt?:string;attemptedBy?:string|null}[]}&FindingLike;
const METHOD_W:Record<Lang,Record<string,string>>={en:{PHONE:"Telephone",PAGER:"Pager",IN_PERSON:"In person",SECURE_MESSAGE:"Secure message"},
 fr:{PHONE:"Téléphone",PAGER:"Bip",IN_PERSON:"En personne",SECURE_MESSAGE:"Message sécurisé"}};
const OUTCOME_W:Record<Lang,Record<string,string>>={en:{REACHED:"Reached",NO_ANSWER:"No answer",LEFT_MESSAGE:"Message left",WRONG_CONTACT:"Wrong contact"},
 fr:{REACHED:"Joint",NO_ANSWER:"Pas de réponse",LEFT_MESSAGE:"Message laissé",WRONG_CONTACT:"Mauvais contact"}};
/** A critical finding: each attempt to reach the doctor is recorded, and the finding stays open until it is acknowledged. */
export function CriticalActions({alert,lang,t,onDone}:{alert:CriticalAlertLike;lang:Lang;t:ImagingText;onDone:()=>void}){
 const post=useImagingPost(),staff=useStaffNames();
 const [method,setMethod]=useState("PHONE"),[outcome,setOutcome]=useState(""),[reached,setReached]=useState(""),
  [readBack,setReadBack]=useState(false),[note,setNote]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const staffName=(id:string|null|undefined)=>colleague(staff,String(id??""))?.displayName??(id?String(id).slice(0,8):"—");
 // The doctor who ordered stands first and is chosen already: the call is for them, and it can be recorded even when the staff list cannot be read.
 const doctor=alert.recipientId??"",doctorName=alert.recipientName||staff.people.find(p=>p.practitionerId.toLowerCase()===doctor.toLowerCase())?.displayName;
 const others=staff.people.filter(p=>p.practitionerId.toLowerCase()!==doctor.toLowerCase());
 const attempt=async(e:FormEvent)=>{
  e.preventDefault();if(busy)return;
  if(!outcome||(outcome==="REACHED"&&!reached)){setNotice({kind:"err",text:t.invalidForm});return;}
  setBusy(true);setNotice(null);
  const r=await post("critical-alerts/"+alert.alertId+"/attempts",{methodCode:method,outcomeCode:outcome,...(outcome==="REACHED"?{reachedStaffId:reached.toLowerCase()}:{})});
  setBusy(false);
  if(!r.ok){setNotice({kind:"err",text:refusedWith(t.refused,r.error,refusalText(r.error,lang))});return;}
  setNotice({kind:"ok",text:t.saved});setOutcome("");setReached("");onDone();
 };
 const ack=async(e:FormEvent)=>{
  e.preventDefault();if(busy)return;
  if(!readBack){setNotice({kind:"err",text:t.invalidForm});return;}
  setBusy(true);setNotice(null);
  const r=await post("critical-alerts/"+alert.alertId+"/acknowledge",{readBackConfirmed:true,expectedVersion:alert.version,...(note.trim()?{note:note.trim().slice(0,300)}:{})});
  setBusy(false);
  if(!r.ok){setNotice({kind:"err",text:refusedWith(t.refused,r.error,refusalText(r.error,lang))});return;}
  setNotice({kind:"ok",text:t.saved});onDone();
 };
 return <div className={fcss.form}>
  {findingWords(alert,lang)&&<p className={fcss.hint} role="status" data-finding-state=""><b>{findingWords(alert,lang)}</b></p>}
  <h3>{t.recordAttempt}</h3>
  {(alert.dueAt||alert.escalatedAt)&&<p className={fcss.hint}>{t.dueBy}: {alert.dueAt?showTime(alert.dueAt):"—"}{alert.escalatedAt?" · "+t.escalated:""}</p>}
  {alert.attempts.length?<ul className={fcss.attempts}>{alert.attempts.map((a,i)=><li key={a.attemptId??i}>{METHOD_W[lang][a.methodCode]??a.methodCode} — {OUTCOME_W[lang][a.outcomeCode]??a.outcomeCode}{a.attemptedAt?" · "+showTime(a.attemptedAt):""}</li>)}</ul>
   :<p className={fcss.hint}>{t.nothingWaiting}</p>}
  <form onSubmit={e=>void attempt(e)} className={fcss.form}>
   <div className={fcss.row2}>
    <Field label={t.method}><select className={fcss.input} value={method} onChange={e=>setMethod(e.target.value)}>
     {Object.entries(METHOD_W[lang]).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field>
    <Field label={t.outcome}><select className={fcss.input} value={outcome} onChange={e=>{setOutcome(e.target.value);if(!reached)setReached(doctor);}} required>
     <option value="">{t.chooseOne}</option>{Object.entries(OUTCOME_W[lang]).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field>
   </div>
   {outcome==="REACHED"&&<Field label={t.reachedClinician}><select className={fcss.input} value={reached} onChange={e=>setReached(e.target.value)} required>
    <option value="">{t.chooseOne}</option>{doctor&&<option value={doctor}>{(doctorName?doctorName+" · ":"")+(lang==="fr"?"Médecin demandeur":"Ordering doctor")}</option>}{others.map(p=><option key={p.practitionerId} value={p.practitionerId}>{p.displayName}</option>)}</select></Field>}
   <button type="submit" className={cx("button-secondary",css.btn)} disabled={busy}><Phone aria-hidden="true"/>{t.recordAttempt}</button>
  </form>
  {alert.canAcknowledge!==false&&<form onSubmit={e=>void ack(e)} className={fcss.form}>
   <h3>{t.ackAfterReadBack}</h3>
   <CheckField label={t.readBackWord} checked={readBack} onChange={setReadBack}/>
   <Field label={lang==="fr"?"Paroles dites":"Words said"}><input className={fcss.input} value={note} maxLength={300} onChange={e=>setNote(e.target.value)}/></Field>
   <button type="submit" className={cx("button-primary",css.btn)} disabled={busy||!readBack}><Check aria-hidden="true"/>{t.acknowledgeBtn}</button>
  </form>}
  <NoticeBox notice={notice}/>
 </div>;
}

/** Repeat/reject logging for one acquired examination. */
export function RepeatForm({requestId,lang,t,onDone}:{requestId:string;lang:Lang;t:ImagingText;onDone:()=>void}){
 const post=useImagingPost(),[words,setWords]=useState(""),[count,setCount]=useState("1"),[note,setNote]=useState(""),
  [busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const code=reasonCode(words);
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy)return;
  const n=Number(count);
  if(!reasonRe.test(code)||!Number.isInteger(n)||n<1){setNotice({kind:"err",text:t.invalidForm});return;}
  setBusy(true);setNotice(null);
  const r=await post("requests/"+requestId+"/repeat-reject",{reasonCode:code,count:n,...(note.trim()?{note:note.trim().slice(0,500)}:{})});
  setBusy(false);
  if(!r.ok){setNotice({kind:"err",text:refusedWith(t.refused,r.error,refusalText(r.error,lang))});return;}
  setNotice({kind:"ok",text:t.saved});setWords("");setCount("1");setNote("");onDone();
 };
 return <form className={fcss.form} onSubmit={e=>void submit(e)}>
  <h3>{t.logRepeat}</h3>
  <Field label={lang==="fr"?"Motif des rejets":"Reason for rejects"} hint={t.wordsHint}><input className={fcss.input} value={words} onChange={e=>setWords(e.target.value)} required/></Field>
  <div className={fcss.row2}>
   <Field label={lang==="fr"?"Images rejetées / répétées":"Rejected / repeated images"}><input className={fcss.input} type="number" min={1} value={count} onChange={e=>setCount(e.target.value)} required/></Field>
   <Field label={t.noteOptional}><input className={fcss.input} value={note} maxLength={500} onChange={e=>setNote(e.target.value)}/></Field>
  </div>
  <NoticeBox notice={notice}/>
  <button type="submit" className={cx("button-primary",css.btn)} disabled={busy}><Save aria-hidden="true"/>{t.logRepeat}</button>
 </form>;
}

/** Machine register: add a room machine, and change a machine's state with a reason. */
export function MachineForm({lang,t,onDone}:{lang:Lang;t:ImagingText;onDone:()=>void}){
 const post=useImagingPost(),[v,setV]=useState({code:"",name:"",room:"",modalityCode:"",model:"",serialNumber:"",aeTitle:"",nextServiceDate:""}),
  [busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const set=(k:keyof typeof v)=>(e:{target:{value:string}})=>setV(p=>({...p,[k]:e.target.value}));
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy)return;
  if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/.test(v.code.trim())||!v.name.trim()||!v.room.trim()||!/^[A-Z]{1,4}$/.test(v.modalityCode.trim())){setNotice({kind:"err",text:t.invalidForm});return;}
  setBusy(true);setNotice(null);
  const r=await post("machines",{code:v.code.trim(),name:v.name.trim().slice(0,120),room:v.room.trim().slice(0,80),modalityCode:v.modalityCode.trim().toUpperCase(),
   ...(v.model.trim()?{model:v.model.trim()}:{}),...(v.serialNumber.trim()?{serialNumber:v.serialNumber.trim()}:{}),...(v.aeTitle.trim()?{aeTitle:v.aeTitle.trim()}:{}),...(v.nextServiceDate?{nextServiceDate:v.nextServiceDate}:{})});
  setBusy(false);
  if(!r.ok){setNotice({kind:"err",text:refusedWith(t.refused,r.error,refusalText(r.error,lang))});return;}
  setNotice({kind:"ok",text:t.saved});setV({code:"",name:"",room:"",modalityCode:"",model:"",serialNumber:"",aeTitle:"",nextServiceDate:""});onDone();
 };
 return <form className={fcss.form} onSubmit={e=>void submit(e)}>
  <h3>{t.addMachine}</h3>
  <div className={fcss.row2}>
   <Field label={t.codeLabel}><input className={fcss.input} value={v.code} maxLength={32} onChange={set("code")} required/></Field>
   <Field label={lang==="fr"?"Type":"Type"}><select className={fcss.input} value={v.modalityCode} onChange={set("modalityCode")} required>
    <option value="">-</option><option value="DX">{lang==="fr"?"Radiographie (DX)":"X-ray (DX)"}</option><option value="US">{lang==="fr"?"Échographie (US)":"Ultrasound (US)"}</option>
    <option value="CT">{lang==="fr"?"Scanner (CT)":"CT scanner (CT)"}</option><option value="MG">{lang==="fr"?"Mammographie (MG)":"Mammography (MG)"}</option><option value="RF">{lang==="fr"?"Radioscopie (RF)":"Fluoroscopy (RF)"}</option></select></Field>
  </div>
  <Field label={t.nameLabel}><input className={fcss.input} value={v.name} maxLength={120} onChange={set("name")} required/></Field>
  <Field label={t.roomLabel}><input className={fcss.input} value={v.room} maxLength={80} onChange={set("room")} required/></Field>
  <div className={fcss.row2}>
   <Field label={t.modelLabel}><input className={fcss.input} value={v.model} maxLength={120} onChange={set("model")}/></Field>
   <Field label={t.serialLabel}><input className={fcss.input} value={v.serialNumber} maxLength={80} onChange={set("serialNumber")}/></Field>
  </div>
  <div className={fcss.row2}>
   <Field label={lang==="fr"?"Titre du scanner":"Scanner title"}><input className={fcss.input} value={v.aeTitle} maxLength={64} onChange={set("aeTitle")}/></Field>
   <Field label={t.nextService}><DateInput className={fcss.input} type="date" value={v.nextServiceDate} onChange={set("nextServiceDate")}/></Field>
  </div>
  <NoticeBox notice={notice}/>
  <button type="submit" className={cx("button-primary",css.btn)} disabled={busy}><Save aria-hidden="true"/>{t.addMachine}</button>
 </form>;
}
/** Changes the state of a machine (in service, out of service) with a reason. */
export function MachineStateForm({machineId,lang,t,onDone}:{machineId:string;lang:Lang;t:ImagingText;onDone:()=>void}){
 const post=useImagingPost(),[state,setState]=useState("IN_SERVICE"),[words,setWords]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const code=reasonCode(words);
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy||!reasonRe.test(code)){setNotice({kind:"err",text:t.invalidForm});return;}
  setBusy(true);setNotice(null);
  const r=await post("machines/"+machineId+"/state",{state,reasonCode:code});
  setBusy(false);
  if(!r.ok){setNotice({kind:"err",text:refusedWith(t.refused,r.error,refusalText(r.error,lang))});return;}
  setNotice({kind:"ok",text:t.saved});setWords("");onDone();
 };
 return <form className={fcss.form} onSubmit={e=>void submit(e)}>
  <h3>{t.changeState}</h3>
  <div className={fcss.row2}>
   <Field label={t.newState}><select className={fcss.input} value={state} onChange={e=>setState(e.target.value)}>
    <option value="IN_SERVICE">{t.inService}</option><option value="RESTRICTED">{t.restricted}</option><option value="OUT_OF_SERVICE">{t.outOfService}</option></select></Field>
   <Field label={t.reasonWords}><input className={fcss.input} value={words} onChange={e=>setWords(e.target.value)} required/></Field>
  </div>
  <NoticeBox notice={notice}/>
  <button type="submit" className={cx("button-primary",css.btn)} disabled={busy}><Save aria-hidden="true"/>{t.changeState}</button>
 </form>;
}

/** Maintenance and QC: report a work order or open a quality check, then update it. */
export type MachineLike={machineId:string;name:string;code:string;room:string};
/** Records maintenance or a quality check for a machine. */
export function MaintenanceForm({machines,chosen="",lang,t,onDone}:{machines:MachineLike[];/** The machine the form was opened from. */chosen?:string;lang:Lang;t:ImagingText;onDone:()=>void}){
 const post=useImagingPost(),[v,setV]=useState({machineId:chosen,kind:"WORK_ORDER",title:"",dueDate:"",resultValue:"",note:"",machineStateCode:""}),
  [busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const set=(k:keyof typeof v)=>(e:{target:{value:string}})=>setV(p=>({...p,[k]:e.target.value}));
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy)return;
  if(!v.machineId||!v.title.trim()){setNotice({kind:"err",text:t.invalidForm});return;}
  setBusy(true);setNotice(null);
  const r=await post("maintenance",{machineId:v.machineId.toLowerCase(),kind:v.kind,title:v.title.trim().slice(0,200),
   ...(v.dueDate?{dueDate:v.dueDate}:{}),...(v.resultValue.trim()?{resultValue:v.resultValue.trim().slice(0,500)}:{}),
   ...(v.note.trim()?{note:v.note.trim().slice(0,1000)}:{}),...(v.machineStateCode?{machineStateCode:v.machineStateCode}:{})});
  setBusy(false);
  if(!r.ok){setNotice({kind:"err",text:refusedWith(t.refused,r.error,refusalText(r.error,lang))});return;}
  setNotice({kind:"ok",text:t.saved});setV({machineId:chosen,kind:"WORK_ORDER",title:"",dueDate:"",resultValue:"",note:"",machineStateCode:""});onDone();
 };
 return <form className={fcss.form} onSubmit={e=>void submit(e)}>
  <h3>{t.reportRecord}</h3>
  <div className={fcss.row2}>
   <Field label={t.machineWord}><select className={fcss.input} value={v.machineId} onChange={set("machineId")} required>
    <option value="">{t.chooseOne}</option>{machines.map(m=><option key={m.machineId} value={m.machineId}>{m.name} ({m.code}) — {m.room}</option>)}</select></Field>
   <Field label={t.kindLabel}><select className={fcss.input} value={v.kind} onChange={set("kind")}>
    <option value="WORK_ORDER">{t.workOrder}</option><option value="QC_CHECK">{t.qcCheck}</option></select></Field>
  </div>
  <Field label={v.kind==="WORK_ORDER"?(lang==="fr"?"Ce qui ne va pas":"What is wrong"):t.titleWord}><input className={fcss.input} value={v.title} maxLength={200} onChange={set("title")} required/></Field>
  <div className={fcss.row2}>
   <Field label={t.dueDate}><DateInput className={fcss.input} type="date" value={v.dueDate} onChange={set("dueDate")}/></Field>
   <Field label={t.resultValue}><input className={fcss.input} value={v.resultValue} maxLength={500} onChange={set("resultValue")}/></Field>
  </div>
  <div className={fcss.row2}>
   <Field label={v.kind==="QC_CHECK"?(lang==="fr"?"Action en cas d'échec":"Action if failed"):t.noteOptional}><input className={fcss.input} value={v.note} maxLength={1000} onChange={set("note")}/></Field>
   <Field label={lang==="fr"?"L'appareil peut-il encore servir ?":"Can the machine still be used?"}><select className={fcss.input} value={v.machineStateCode} onChange={set("machineStateCode")}>
    <option value="">{t.chooseOne}</option><option value="IN_SERVICE">{t.inService}</option><option value="RESTRICTED">{t.restricted}</option><option value="OUT_OF_SERVICE">{t.outOfService}</option></select></Field>
  </div>
  <NoticeBox notice={notice}/>
  <button type="submit" className={cx("button-primary",css.btn)} disabled={busy}><Save aria-hidden="true"/>{t.reportRecord}</button>
 </form>;
}
/** Records the next state of a maintenance record: progress of a work order, or the result of a check. */
export function MaintenanceUpdateForm({recordId,kind,lang,t,onDone}:{recordId:string;kind:string;lang:Lang;t:ImagingText;onDone:()=>void}){
 const post=useImagingPost(),workOrder=kind==="WORK_ORDER",
  [state,setState]=useState(workOrder?"PLANNED":"PASSED"),[note,setNote]=useState(""),[resultValue,setResultValue]=useState(""),[back,setBack]=useState(false),
  [busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 // Only a closed work order brings the machine back; the service records both in one step.
 const returns=workOrder&&state==="CLOSED"&&back;
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy)return;
  if(!note.trim()||(!workOrder&&!resultValue.trim())){setNotice({kind:"err",text:t.invalidForm});return;}
  setBusy(true);setNotice(null);
  const r=await post("maintenance/"+recordId+"/update",{state,note:note.trim().slice(0,1000),...(resultValue.trim()?{resultValue:resultValue.trim().slice(0,500)}:{}),...(returns?{returnToService:true}:{})});
  setBusy(false);
  if(!r.ok){setNotice({kind:"err",text:refusedWith(t.refused,r.error,refusalText(r.error,lang))});return;}
  setNotice({kind:"ok",text:t.saved});setNote("");setResultValue("");onDone();
 };
 return <form className={fcss.form} onSubmit={e=>void submit(e)}>
  <h3>{t.updateRecord}</h3>
  <div className={fcss.row2}>
   <Field label={workOrder?t.stateLabel:(lang==="fr"?"Résultat":"Result")}><select className={fcss.input} value={state} onChange={e=>setState(e.target.value)}>
    {workOrder?<>{["OPEN","PLANNED","CLOSED"].map(s=><option key={s} value={s}>{stateLabel(s,lang)}</option>)}
     </>:<><option value="PASSED">{lang==="fr"?"Réussi":"Passed"}</option><option value="FAILED">{lang==="fr"?"Échoué":"Failed"}</option></>}</select></Field>
   {!workOrder&&<Field label={t.resultValue}><input className={fcss.input} value={resultValue} maxLength={500} onChange={e=>setResultValue(e.target.value)} required/></Field>}
  </div>
  {workOrder&&<label className="chk full"><input type="checkbox" checked={returns} disabled={state!=="CLOSED"} onChange={e=>setBack(e.target.checked)}/> <span>{lang==="fr"?"Remettre l’appareil en service":"Return the machine to service"}</span>{state!=="CLOSED"&&<small>{lang==="fr"?"Possible quand l’état est « "+stateLabel("CLOSED",lang)+" ».":"Possible when the state is “"+stateLabel("CLOSED",lang)+"”."}</small>}</label>}
  <Field label={lang==="fr"?"Travail fait ou étape suivante":"Work done or next step"}><input className={fcss.input} value={note} maxLength={1000} onChange={e=>setNote(e.target.value)} required/></Field>
  <NoticeBox notice={notice}/>
  <button type="submit" className={cx("button-primary",css.btn)} disabled={busy}><Save aria-hidden="true"/>{t.updateRecord}</button>
 </form>;
}

/** Staff dose badges: enter a reading; sending for reading is a row action on the page. */
export function BadgeForm({lang,t,onDone}:{lang:Lang;t:ImagingText;onDone:()=>void}){
 const post=useImagingPost(),staff=useStaffNames(),
  [v,setV]=useState({wearerId:"",badgeCode:"",periodLabel:"",monthMsv:"",yearMsv:""}),[busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const set=(k:keyof typeof v)=>(e:{target:{value:string}})=>setV(p=>({...p,[k]:e.target.value}));
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy)return;
  if(!v.wearerId||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/.test(v.badgeCode.trim())||!v.periodLabel.trim()||!decOk(v.monthMsv)||!decOk(v.yearMsv)){setNotice({kind:"err",text:t.invalidForm});return;}
  setBusy(true);setNotice(null);
  const r=await post("badges",{wearerId:v.wearerId.toLowerCase(),badgeCode:v.badgeCode.trim(),periodLabel:v.periodLabel.trim().slice(0,80),monthMsv:dec(v.monthMsv),yearMsv:dec(v.yearMsv)});
  setBusy(false);
  if(!r.ok){setNotice({kind:"err",text:refusedWith(t.refused,r.error,refusalText(r.error,lang))});return;}
  setNotice({kind:"ok",text:t.saved});setV({wearerId:"",badgeCode:"",periodLabel:"",monthMsv:"",yearMsv:""});onDone();
 };
 return <form className={fcss.form} onSubmit={e=>void submit(e)}>
  <h3>{t.enterBadge}</h3>
  <div className={fcss.row2}>
   <Field label={t.wearer}><select className={fcss.input} value={v.wearerId} onChange={set("wearerId")} required>
    <option value="">{t.chooseOne}</option>{staff.people.map(p=><option key={p.practitionerId} value={p.practitionerId}>{p.displayName}</option>)}</select></Field>
   <Field label={t.badgeCode}><input className={fcss.input} value={v.badgeCode} maxLength={32} onChange={set("badgeCode")} required/></Field>
  </div>
  <Field label={t.periodLabel}><input className={fcss.input} value={v.periodLabel} placeholder="2026-09" maxLength={80} onChange={set("periodLabel")} required/></Field>
  <div className={fcss.row2}>
   <Field label={lang==="fr"?"Lecture (mSv)":"Reading (mSv)"}><input className={fcss.input} inputMode="decimal" value={v.monthMsv} onChange={set("monthMsv")} required/></Field>
   <Field label={t.yearMsv}><input className={fcss.input} inputMode="decimal" value={v.yearMsv} onChange={set("yearMsv")} required/></Field>
  </div>
  <NoticeBox notice={notice}/>
  <button type="submit" className={cx("button-primary",css.btn)} disabled={busy}><Save aria-hidden="true"/>{t.enterBadge}</button>
 </form>;
}

/** Contrast and consumable stock: add an item, then record use, wastage or a count against it. */
export function StockItemForm({lang,t,onDone}:{lang:Lang;t:ImagingText;onDone:()=>void}){
 const post=useImagingPost(),[v,setV]=useState({name:"",kind:"CONTRAST",lot:"",expiryDate:"",onHand:"0",minimum:"0"}),
  [busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const set=(k:keyof typeof v)=>(e:{target:{value:string}})=>setV(p=>({...p,[k]:e.target.value}));
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy)return;
  const onHand=Number(v.onHand),minimum=Number(v.minimum);
  if(!v.name.trim()||!v.lot.trim()||!Number.isInteger(onHand)||onHand<0||!Number.isInteger(minimum)||minimum<0){setNotice({kind:"err",text:t.invalidForm});return;}
  setBusy(true);setNotice(null);
  const r=await post("stock-items",{name:v.name.trim().slice(0,160),kind:v.kind,lot:v.lot.trim().slice(0,80),onHand,minimum,...(v.expiryDate?{expiryDate:v.expiryDate}:{})});
  setBusy(false);
  if(!r.ok){setNotice({kind:"err",text:refusedWith(t.refused,r.error,refusalText(r.error,lang))});return;}
  setNotice({kind:"ok",text:t.saved});setV({name:"",kind:"CONTRAST",lot:"",expiryDate:"",onHand:"0",minimum:"0"});onDone();
 };
 return <form className={fcss.form} onSubmit={e=>void submit(e)}>
  <h3>{t.addStockItem}</h3>
  <div className={fcss.row2}>
   <Field label={t.itemName}><input className={fcss.input} value={v.name} maxLength={160} onChange={set("name")} required/></Field>
   <Field label={t.itemKind}><select className={fcss.input} value={v.kind} onChange={set("kind")}>
    <option value="CONTRAST">{t.contrastAgentWord}</option><option value="CONSUMABLE">{t.consumableWord}</option></select></Field>
  </div>
  <div className={fcss.row2}>
   <Field label={t.lotLabel}><input className={fcss.input} value={v.lot} maxLength={80} onChange={set("lot")} required/></Field>
   <Field label={t.expiryLabel}><DateInput className={fcss.input} type="date" value={v.expiryDate} onChange={set("expiryDate")}/></Field>
  </div>
  <div className={fcss.row2}>
   <Field label={t.onHandLabel}><input className={fcss.input} type="number" min={0} value={v.onHand} onChange={set("onHand")} required/></Field>
   <Field label={t.minimumLabel}><input className={fcss.input} type="number" min={0} value={v.minimum} onChange={set("minimum")} required/></Field>
  </div>
  <NoticeBox notice={notice}/>
  <button type="submit" className={cx("button-primary",css.btn)} disabled={busy}><Save aria-hidden="true"/>{t.addStockItem}</button>
 </form>;
}
/** Records one movement of contrast or a consumable, by default a use. */
export function StockMovementForm({itemId,lang,t,onDone}:{itemId:string;lang:Lang;t:ImagingText;onDone:()=>void}){
 const post=useImagingPost(),[kind,setKind]=useState("USED"),[qty,setQty]=useState("1"),[ref,setRef]=useState(""),
  [busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy)return;
  const q=Number(qty);
  if(!Number.isInteger(q)||q<0||(kind!=="COUNTED"&&q<1)){setNotice({kind:"err",text:t.invalidForm});return;}
  setBusy(true);setNotice(null);
  const r=await post("stock-items/"+itemId+"/movements",{movementKind:kind,quantity:q,...(ref.trim()?{reference:ref.trim().slice(0,200)}:{})});
  setBusy(false);
  if(!r.ok){setNotice({kind:"err",text:refusedWith(t.refused,r.error,refusalText(r.error,lang))});return;}
  setNotice({kind:"ok",text:t.saved});setQty("1");setRef("");onDone();
 };
 return <form className={fcss.form} onSubmit={e=>void submit(e)}>
  <h3>{t.recordMovement}</h3>
  <div className={fcss.row2}>
   <Field label={t.movementKind}><select className={fcss.input} value={kind} onChange={e=>setKind(e.target.value)}>
    <option value="USED">{t.usedWord}</option><option value="WASTED">{t.wastedWord}</option><option value="COUNTED">{t.countedWord}</option></select></Field>
   <Field label={t.quantityLabel}><input className={fcss.input} type="number" min={0} value={qty} onChange={e=>setQty(e.target.value)} required/></Field>
  </div>
  <Field label={t.referenceLabel}><input className={fcss.input} value={ref} maxLength={200} onChange={e=>setRef(e.target.value)}/></Field>
  <NoticeBox notice={notice}/>
  <button type="submit" className={cx("button-primary",css.btn)} disabled={busy}><Save aria-hidden="true"/>{t.recordMovement}</button>
 </form>;
}

/** Imaging workflow settings in force (V509), changed with a reason. */
export type ImagingSettingsLike={ackMinutes:number;escalateToRoleCode:string|null;vettingRequired:boolean;reasonCode?:string|null;/** The department's date format (V1350); empty follows the hospital and the reader's language. */dateLocale?:string;/** V1535: minutes before the doctor is told that images have no report; 0 never. */unreportedAlertMinutes?:number;/** V1620: days back an older scan is still told. */unreportedLookBackDays?:number}&Partial<WorkflowRuleValues>;
/** The four drawn workflow rules (V870), stored on the same settings version. */
export type WorkflowRuleValues={riskyScreeningSecondPerson:boolean;onlyOrderingDoctorAcknowledges:boolean;paymentBeforeScan:boolean;sonographerPreliminaryReports:boolean;scanAfterArrival:boolean;arrivalQuestionsRequired:boolean;machineRequired:boolean;mriImplantNoteRequired:boolean};
export const WORKFLOW_RULE_KEYS=["riskyScreeningSecondPerson","onlyOrderingDoctorAcknowledges","paymentBeforeScan","sonographerPreliminaryReports","scanAfterArrival","arrivalQuestionsRequired","machineRequired","mriImplantNoteRequired"] as const;
/** Said above the rules to a reader who may not change them. */
const RULES_READ_ONLY:Record<Lang,string>={en:"Your job reads these rules. The head of radiology or an administrator changes them.",fr:"Votre poste lit ces règles. Le responsable de l’imagerie ou un administrateur les modifie."};
/** Date formats offered: each is shown with today's date. */
const DATE_LOCALES=["fr-FR","en-GB","en-US","fr-CA"];
const WORKFLOW_RULE_WORDS:Record<keyof WorkflowRuleValues,[string,string]>={
 riskyScreeningSecondPerson:["A risky screening is reviewed by someone other than the requester","Un dépistage à risque est revu par une autre personne que le demandeur"],
 onlyOrderingDoctorAcknowledges:["Only the ordering doctor may acknowledge","Seul le médecin demandeur peut accuser réception"],
 paymentBeforeScan:["An outpatient pays before the scan (never an emergency or an admitted patient)","Un patient externe paie avant l’examen (jamais une urgence ni un patient hospitalisé)"],
 sonographerPreliminaryReports:["Sonographer writes preliminary echography reports","Le sonographe rédige les comptes rendus échographiques préliminaires"],
 scanAfterArrival:["The scanning queue lists a patient only after check-in","La file d’examen n’affiche un patient qu’après son arrivée enregistrée"],
 arrivalQuestionsRequired:["No scan before the safety questions are asked at arrival (off: the screen warns)","Pas d’examen avant les questions de sécurité à l’arrivée (sinon l’écran avertit)"],
 machineRequired:["The machine used must be named when a scan is recorded","L’appareil utilisé doit être indiqué lors de l’enregistrement d’un examen"],
 mriImplantNoteRequired:["An implant or metal is cleared for an MRI only with a note that says why","Un implant ou du métal n’est accepté pour une IRM qu’avec une note qui dit pourquoi"]};
/** The right that saves the imaging rules (registers/facility-settings.d/imaging-workflow.json). */
export const IMAGING_RULES_RIGHT="imaging:config-approve";
/** Imaging rules of the hospital, saved with a reason. Who may not change them reads the same values, with the reason, and no Save button. Rules the service did not send are left out, so that nothing is reset by a save. */
export function SettingsForm({initial,lang,t,onDone}:{initial:ImagingSettingsLike;lang:Lang;t:ImagingText;onDone:()=>void}){
 const post=useImagingPost(),[ack,setAck]=useState(String(initial.ackMinutes)),[role,setRole]=useState(initial.escalateToRoleCode??""),
  [vetting,setVetting]=useState(initial.vettingRequired),[words,setWords]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 // The service returns the rules from V870 on; an older service without them keeps them out of the save so nothing is reset.
 const shown=WORKFLOW_RULE_KEYS.filter(k=>typeof initial[k]==="boolean"),hasRules=shown.length>=4;
 const [rules,setRules]=useState<WorkflowRuleValues>({riskyScreeningSecondPerson:initial.riskyScreeningSecondPerson??false,onlyOrderingDoctorAcknowledges:initial.onlyOrderingDoctorAcknowledges??false,
  paymentBeforeScan:initial.paymentBeforeScan??true,sonographerPreliminaryReports:initial.sonographerPreliminaryReports??true,scanAfterArrival:initial.scanAfterArrival??true,arrivalQuestionsRequired:initial.arrivalQuestionsRequired??false,machineRequired:initial.machineRequired??false,mriImplantNoteRequired:initial.mriImplantNoteRequired??true}),
  [dateLocale,setDateLocale]=useState(initial.dateLocale??""),[unreported,setUnreported]=useState(String(initial.unreportedAlertMinutes??60)),[back,setBack]=useState(String(initial.unreportedLookBackDays??1));
 const code=reasonCode(words),mayChange=useMayChange(IMAGING_RULES_RIGHT);
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy||!mayChange)return;
  const minutes=Number(ack),roleTrim=role.trim().toUpperCase(),wait=Number(unreported),days=Number(back);
  if(!Number.isInteger(days)||days<1||days>30||!unreported.trim()||!Number.isInteger(wait)||wait<0||wait>1440||!Number.isInteger(minutes)||minutes<1||minutes>1440||(roleTrim&&!/^[A-Z][A-Z0-9_]{1,63}$/.test(roleTrim))||!reasonRe.test(code)){setNotice({kind:"err",text:t.invalidForm});return;}
  setBusy(true);setNotice(null);
  const r=await post("settings",{ackMinutes:minutes,vettingRequired:vetting,reasonCode:code,...(roleTrim?{escalateToRoleCode:roleTrim}:{}),...(hasRules?Object.fromEntries(shown.map(k=>[k,rules[k]])):{}),...(hasRules&&initial.dateLocale!==undefined?{dateLocale}:{}),...(hasRules&&initial.unreportedAlertMinutes!==undefined?{unreportedAlertMinutes:wait}:{}),...(hasRules&&initial.unreportedLookBackDays!==undefined?{unreportedLookBackDays:days}:{})});
  setBusy(false);
  if(!r.ok){setNotice({kind:"err",text:refusedWith(t.refused,r.error,refusalText(r.error,lang))});return;}
  setNotice({kind:"ok",text:t.saved});setWords("");onDone();
 };
 return <form className={fcss.form} onSubmit={e=>void submit(e)}>
  <h3>{t.workflowRules}</h3>
  {!mayChange&&<p className={fcss.notice} role="note">{RULES_READ_ONLY[lang]}</p>}
  <fieldset className={fcss.row2} disabled={!mayChange}>
  <div className={fcss.row2}>
   <Field label={t.ackMinutes}><input className={fcss.input} type="number" min={1} max={1440} value={ack} onChange={e=>setAck(e.target.value)} required/></Field>
   <Field label={t.escalateRole}><input className={fcss.input} value={role} maxLength={64} onChange={e=>setRole(e.target.value)}/></Field>
  </div>
  {hasRules&&initial.unreportedAlertMinutes!==undefined&&<Field label={lang==="fr"?"Minutes avant de signaler au médecin des images sans compte rendu (0 : jamais)":"Minutes before the doctor is told that images have no report (0: never)"}><input className={fcss.input} type="number" min={0} max={1440} value={unreported} onChange={e=>setUnreported(e.target.value)} required/></Field>}
  {hasRules&&initial.unreportedLookBackDays!==undefined&&<Field label={lang==="fr"?"Jours en arrière où un examen sans compte rendu est encore signalé":"Days back a scan without a report is still told"}><input className={fcss.input} type="number" min={1} max={30} value={back} onChange={e=>setBack(e.target.value)} required/></Field>}
  <CheckField label={t.vettingRequired} checked={vetting} onChange={setVetting}/>
  {hasRules&&shown.map(k=><CheckField key={k} label={lang==="fr"?WORKFLOW_RULE_WORDS[k][1]:WORKFLOW_RULE_WORDS[k][0]} checked={rules[k]} onChange={v=>setRules(r=>({...r,[k]:v}))}/>)}
  {hasRules&&initial.dateLocale!==undefined&&<Field label={lang==="fr"?"Format des dates des écrans d’imagerie":"Date format of imaging screens"}><select className={fcss.input} value={dateLocale} onChange={e=>setDateLocale(e.target.value)}>
   <option value="">{lang==="fr"?"Comme le reste de l’hôpital":"As in the rest of the hospital"}</option>
   {[...new Set([...DATE_LOCALES,...(initial.dateLocale?[initial.dateLocale]:[])])].map(x=><option key={x} value={x}>{x} · {departmentDateTime(new Date(),x,facilityZone())}</option>)}</select></Field>}
  </fieldset>
  {mayChange&&<Field label={t.settingsReason} hint={t.wordsHint}><input className={fcss.input} value={words} onChange={e=>setWords(e.target.value)} required/></Field>}
  <NoticeBox notice={notice}/>
  {mayChange&&<button type="submit" className={cx("button-primary",css.btn)} disabled={busy}><Save aria-hidden="true"/>{t.saveSettings}</button>}
 </form>;
}

/** Draft a governed configuration version (maker): kind, key and the clinical authority's JSON content. */
export const CONFIG_KINDS=[{route:"screening-protocols",kind:"SCREENING_PROTOCOL"},{route:"report-templates",kind:"REPORT_TEMPLATE"},
 {route:"critical-finding-definitions",kind:"CRITICAL_FINDING_DEFINITION"},{route:"scheduling-resources",kind:"SCHEDULING_RESOURCE"},
 {route:"pacs-connections",kind:"PACS_CONNECTION"}] as const;
const KIND_WORDS:Record<string,[string,string]>={SCREENING_PROTOCOL:["Safety questions","Questions de sécurité"],REPORT_TEMPLATE:["Report template","Modèle de compte rendu"],
 CRITICAL_FINDING_DEFINITION:["Critical finding","Découverte critique"],SCHEDULING_RESOURCE:["Room for bookings","Salle pour les rendez-vous"],PACS_CONNECTION:["Image system connection","Connexion au système d’images"]};
/** What a kind of imaging setting is called on screen. */
export const configKindWord=(kind:string,lang:Lang)=>KIND_WORDS[kind]?.[lang==="fr"?1:0]??kind.replaceAll("_"," ");
/** Writes a draft of an imaging setting; it waits on the approvals page. */
export function ConfigDraftForm({lang,t,onDone}:{lang:Lang;t:ImagingText;onDone:()=>void}){
 const post=useImagingPost(),[kind,setKind]=useState<string>("SCREENING_PROTOCOL"),[key,setKey]=useState(""),[content,setContent]=useState(""),
  [busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy)return;
  let parsed:unknown;
  try{parsed=JSON.parse(content);}catch{setNotice({kind:"err",text:t.invalidForm});return;}
  if(!key.trim()||!parsed||typeof parsed!=="object"||Array.isArray(parsed)||!Object.keys(parsed as object).length){setNotice({kind:"err",text:t.invalidForm});return;}
  setBusy(true);setNotice(null);
  const r=await post("config",{kind,key:key.trim(),content:parsed as Record<string,unknown>});
  setBusy(false);
  if(!r.ok){setNotice({kind:"err",text:refusedWith(t.refused,r.error,refusalText(r.error,lang))});return;}
  setNotice({kind:"ok",text:t.saved});setKey("");setContent("");onDone();
 };
 return <form className={fcss.form} onSubmit={e=>void submit(e)}>
  <h3>{t.draftNew}</h3>
  <p className={fcss.hint}>{t.approvalsNote}</p>
  <div className={fcss.row2}>
   <Field label={t.kindLabel}><select className={fcss.input} value={kind} onChange={e=>{setKind(e.target.value);setKey("");}}>
    {CONFIG_KINDS.map(k=><option key={k.kind} value={k.kind}>{configKindWord(k.kind,lang)}</option>)}</select></Field>
   {/* The service finds these two by the type of examination, so another name would never be used. */}
   {kind==="SCREENING_PROTOCOL"||kind==="REPORT_TEMPLATE"
    ?<Field label={lang==="fr"?"Type d’examen":"Type of examination"}><select className={fcss.input} value={key} onChange={e=>setKey(e.target.value)} required><option value="">-</option>{EXAM_TYPES.map(c=><option key={c} value={c}>{modalityWord(c,lang)} ({c})</option>)}</select></Field>
    :<Field label={t.codeLabel}><input className={fcss.input} value={key} onChange={e=>setKey(e.target.value)} required/></Field>}
  </div>
  <Field label={t.configContent}><textarea className={fcss.input} value={content} onChange={e=>setContent(e.target.value)} rows={4} spellCheck={false} required/></Field>
  <NoticeBox notice={notice}/>
  <button type="submit" className={cx("button-primary",css.btn)} disabled={busy}><Save aria-hidden="true"/>{t.draftBtn}</button>
 </form>;
}

// ---- read-only money reads (M19 through its own BFF; amounts only in the approved currency's own decimals) -------------------
const str=(v:unknown)=>v===null||v===undefined?"":String(v);
const rowsOf=(v:unknown):Record<string,unknown>[]=>Array.isArray(v)?v as Record<string,unknown>[]
 :v&&typeof v==="object"&&Array.isArray((v as {items?:unknown}).items)?(v as {items:Record<string,unknown>[]}).items:[];
/** The job may not read billing: nothing was asked. */
export const MONEY_NOT_FOR_JOB="money_not_for_job";
/** Why a price or an account is not shown, in words. */
export const moneyFailure=(code:string|null|undefined,lang:Lang,t:ImagingText)=>code===MONEY_NOT_FOR_JOB
 ?(lang==="fr"?"Les prix et les comptes ne sont pas montrés à votre poste. La facturation les tient.":"Prices and accounts are not shown to your job. Billing keeps them."):t.refused+(code?refusalText(code,lang):"");
export type TariffLine={sourceCode:string;chargeCode:string;name:string;currency:string;minor:number|null;priceStatus:string};
export type TariffRead={lines:TariffLine[]|null;decimals:DecimalsMap;failure:string|null};
/** Imaging tariffs as finance keeps them: IMAGING service-tariff mappings joined to the active price of their charge code. Read-only.
 * The billing service gives only the imaging part of its price list (about 1,800 lines in all), a page at a time, and every page is read. */
export async function readImagingTariffs():Promise<TariffRead>{
 if(!mayRead("billing"))return {lines:null,decimals:{},failure:MONEY_NOT_FOR_JOB};
 const [maps,prices,currencies,setup]=await Promise.all([
  everyPage<Record<string,unknown>>("config/service-tariffs/page",{q:"imaging"}),everyPage<PriceItem>("price-list",{sourceKind:"IMAGING",status:"ACTIVE"}),
  call<unknown>("GET","config/currencies"),call<unknown>("GET","settings")]);
 if(setup.ok)takeBillingSettings(setup.data);// the hospital's own names of its currencies
 if(!maps.ok||!prices.ok)return {lines:null,decimals:{},failure:!maps.ok?maps.code:!prices.ok?prices.code:""};
 const priceByCode=new Map<string,PriceItem>();
 for(const p of prices.items)if(p.chargeCode&&!priceByCode.has(p.chargeCode))priceByCode.set(p.chargeCode,p);
 const lines:TariffLine[]=[];
 for(const m of maps.items){
  if(str(m.source_kind??m.sourceKind)!=="IMAGING")continue;
  const chargeCode=str(m.charge_code??m.chargeCode),price=priceByCode.get(chargeCode);
  const minor=price?Number(price.unitPriceMinor):null;
  lines.push({sourceCode:str(m.source_code??m.sourceCode),chargeCode,name:str(m.charge_description)||chargeCode,
   currency:price?str(price.currency):"",minor:price&&Number.isFinite(minor)?minor:null,priceStatus:price?"ACTIVE":str(m.status)});
 }
 lines.sort((a,b)=>a.name.localeCompare(b.name)||a.sourceCode.localeCompare(b.sourceCode));
 return {lines,decimals:currencies.ok?decimalsFromCurrencyList(rowsOf(currencies.data)): {},failure:null};
}
/** A smallest-unit amount in its currency's approved decimals, written as at the cashier ("13 000 FCFA"); unknown decimals are never assumed. */
export function formatMinor(minor:number|null|undefined,currency:string|undefined,decimals:DecimalsMap,lang:"en"|"fr"="en"):string{
 if(minor===null||minor===undefined||!Number.isFinite(minor))return "—";
 const d=decimalsFor(decimals,currency??""),name=currency?currencyNameNow(currency,lang):"";
 if(d===null)return String(minor)+(name?" "+name+(lang==="fr"?" (unités mineures)":" (minor units)"):"");
 return amountWords(Math.trunc(minor),d,name,lang);
}
export type BillingAccount={accountId:string;patientRef:string;encounterRef:string;currency:string;status:string;chargedMinor:number|null};
export async function readBillingAccounts():Promise<{accounts:BillingAccount[]|null;failure:string|null}>{
 if(!mayRead("billing"))return {accounts:null,failure:MONEY_NOT_FOR_JOB};
 const r=await call<unknown>("GET","accounts",{query:{limit:100}});
 if(!r.ok)return {accounts:null,failure:r.code};
 return {accounts:rowsOf(r.data).map(a=>({accountId:str(a.accountId??a.account_id),patientRef:str(a.patientRef??a.patient_ref),
  encounterRef:str(a.encounterRef??a.encounter_ref),currency:str(a.currency),status:str(a.status),
  chargedMinor:a.chargedMinor!==undefined&&a.chargedMinor!==null?Number(a.chargedMinor):null})),failure:null};
}
export type ClearanceRead={state:string;cleared:boolean;currency:string;obligationMinor:number|null;confirmedMinor:number|null;
 insuredMinor:number|null;outstandingMinor:number|null;coverages:number};
export async function readClearance(accountId:string):Promise<{clearance:ClearanceRead|null;failure:string|null}>{
 const r=await call<Record<string,unknown>>("GET","accounts/"+accountId+"/clearance");
 if(!r.ok)return {clearance:null,failure:r.code};
 const d=r.data,num=(k:string)=>d[k]===null||d[k]===undefined?null:Number(d[k]);
 return {clearance:{state:str(d.state),cleared:d.cleared===true,currency:str(d.currency),obligationMinor:num("obligationMinor"),
  confirmedMinor:num("confirmedMinor"),insuredMinor:num("insuredMinor"),outstandingMinor:num("outstandingMinor"),
  coverages:Array.isArray(d.coverages)?d.coverages.length:0},failure:null};
}
export type {Result};
