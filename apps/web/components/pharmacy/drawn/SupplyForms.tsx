"use client";
/** How a prescription ends without a normal hand-over: not supplied, given to the wrong person, or brought back; and the controlled medicines register between two dates. */
import {useRef,useState} from "react";
import {AlertTriangle,BookOpen,CircleSlash,Info,Undo2} from "lucide-react";
import {DateInput} from "../../ui/DateInput";
import {askClearNumber} from "../../../lib/clear-number";
import {stateLabel} from "../../../lib/clinical/server-message";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {facilityToday} from "../../../lib/facility-profile";
import {Check,Field,Note,Ok,isId,s,qty as num,useIo,useRead,useSay,type Row} from "./kit";
import {nameOf,type MedicineNames} from "./data";
import {codesOf,refusalWords} from "./dispense";
import {NOT_SUPPLIED,notSuppliedWords} from "../../../lib/pharmacy/not-supplied";
import {DocPreview} from "./prints";

/** The state of a medicine that comes back, and what becomes of it, in words. The service refuses "back in stock" for anything but a closed, well-kept box. */
export const RETURN_STATE:Record<string,[string,string]>={SEALED_GOOD:["Closed box, kept as it should be","Boîte fermée, bien conservée"],DAMAGED:["Opened or damaged","Ouverte ou abîmée"],UNKNOWN:["Not known","Inconnu"]};
export const RETURN_FATE:Record<string,[string,string]>={BACK_TO_STOCK:["Put it back in stock","Le remettre en stock"],QUARANTINE:["Keep it apart (quarantine)","Le mettre à part (quarantaine)"],DESTROY:["Destroy it","Le détruire"]};
/** What a return sends: the choice made, or the safe one for its condition. */
export const returnFate=(state:string,chosen:string,rule?:string)=>state&&state!=="SEALED_GOOD"?(chosen==="DESTROY"?"DESTROY":"QUARANTINE"):chosen||(rule==="BACK_TO_STOCK"?"BACK_TO_STOCK":"DESTROY");
/** The two questions of every return. */
export function ReturnState({state,onState,fate,onFate}:{state:string;onState:(v:string)=>void;fate:string;onFate:(v:string)=>void}){
 const {say}=useSay();const doubtful=!!state&&state!=="SEALED_GOOD";
 return <><Field label={say("Condition of the medicine","État du médicament")}><select value={state} onChange={e=>onState(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{Object.entries(RETURN_STATE).map(([v,[en,fr]])=><option key={v} value={v}>{say(en,fr)}</option>)}</select></Field>
  <Field label={say("What happens to it","Ce qu’il devient")}><select value={fate} onChange={e=>onFate(e.target.value)}>{Object.entries(RETURN_FATE).filter(([v])=>!doubtful||v!=="BACK_TO_STOCK").map(([v,[en,fr]])=><option key={v} value={v}>{say(en,fr)}</option>)}</select></Field>
  {fate==="BACK_TO_STOCK"&&<Note tone="warn" icon={AlertTriangle}>{say("Only if the box never left the hospital, is closed and was kept as it should be.","Seulement si la boîte n’a jamais quitté l’hôpital, est fermée et a été bien conservée.")}</Note>}
  {fate==="QUARANTINE"&&<Note icon={Info}>{say("It is kept in the quarantine place. Nobody can give it from there.","Il est gardé en quarantaine. Personne ne peut le remettre depuis cet endroit.")}</Note>}</>;
}

const working=(busy:boolean,say:(en:string,fr:string)=>string)=>busy&&say("Working…","En cours…");

/** The patient does not take the medicine, or not the rest of it. The doctor reads the reason on the prescription. */
export function NotSuppliedForm({r,med,done}:{r:Row;med:MedicineNames;done:(m:string)=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const read=useRead<Row>("not-supplied-reasons");
 const [code,setCode]=useState(""),[note,setNote]=useState(""),[err,setErr]=useState("");
 const codes=read&&read!=="failed"&&Array.isArray(read.codes)?read.codes.map(String):Object.keys(NOT_SUPPLIED);
 const go=()=>{
  if(!code)return setErr(say("Choose the reason.","Choisissez le motif."));
  if(note.trim()&&note.trim().length<3)return setErr(say("Write at least 3 letters, or leave the note empty.","Écrivez au moins 3 lettres, ou laissez la note vide."));
  void post("orders/"+s(r.orderRef).toLowerCase()+"/not-supplied",{reasonCode:code,note:note.trim()||null}).then(x=>x.ok?done(say("Recorded. The doctor can read it","Enregistré. Le médecin peut le lire")):setErr(refusalWords(x.error,lang)));
 };
 return <><p><b>{med(r.productCode)}</b></p>
  <Field label={say("Why it is not supplied","Pourquoi il n’est pas remis")}><select value={code} onChange={e=>{setCode(e.target.value);setErr("");}}><option value="">{say("Choose…","Choisir…")}</option>{codes.map(c=><option key={c} value={c}>{notSuppliedWords(c,lang)}</option>)}</select></Field>
  <Field label={say("Note (if needed)","Note (si nécessaire)")}><textarea rows={2} maxLength={400} value={note} onChange={e=>{setNote(e.target.value);setErr("");}}/></Field>
  <Note icon={Info}>{say("The prescription leaves the waiting list. It can still be given later.","L’ordonnance quitte la liste d’attente. Elle peut encore être servie plus tard.")}</Note>
  <Ok err={err} icon={CircleSlash} off={working(busy,say)} onClick={go}>{say("Record not supplied","Noter comme non remis")}</Ok></>;
}

/** The medicine reached the wrong person. The hand-over stays as written; this is added to it. */
export function GivenInErrorForm({d,done}:{d:Row;done:(m:string)=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const [who,setWho]=useState(""),[why,setWhy]=useState(""),[err,setErr]=useState("");
 const go=()=>{
  if(who.trim().length<2||why.trim().length<3)return setErr(say("Write who received it and what happened.","Écrivez qui l’a reçu et ce qui s’est passé."));
  void post("dispenses/"+s(d.dispenseId).toLowerCase()+"/given-in-error",{reason:why.trim(),receivedBy:who.trim()}).then(x=>x.ok?done(say("Recorded. The medicine can be given to the right patient","Enregistré. Le médicament peut être remis au bon patient")):setErr(refusalWords(x.error,lang)));
 };
 return <><Note tone="danger" icon={AlertTriangle}>{say("Tell the doctor at once if the person may have taken it.","Prévenez tout de suite le médecin si la personne a pu le prendre.")}</Note>
  <Field label={say("Who received it","Qui l’a reçu")}><input value={who} maxLength={200} autoComplete="off" onChange={e=>{setWho(e.target.value);setErr("");}}/></Field>
  <Field label={say("What happened","Ce qui s’est passé")}><textarea rows={3} maxLength={1000} value={why} onChange={e=>{setWhy(e.target.value);setErr("");}}/></Field>
  <Note icon={Info}>{say("The cashier sees the bill to correct. The stock does not come back by itself: record a return if it does.","Le caissier voit la facture à corriger. Le stock ne revient pas tout seul : notez un retour s’il revient.")}</Note>
  <Ok err={err} icon={AlertTriangle} off={working(busy,say)} onClick={go}>{say("Record given in error","Noter une remise par erreur")}</Ok></>;
}

/** A return that starts from what was given: its batch and its place are known, and what happens to it is chosen here. */
export function ReturnGivenForm({d,x,done}:{d:Row;x:Row;done:(m:string)=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();
 const reasons=codesOf(useRead<Row[]>("config/MOVEMENT_REASONS"),"RETURN"),rule=codesOf(useRead<Row[]>("config/DISPENSING"),"RETURN_DEFAULT")?.[0];
 const [n,setN]=useState(num(d.quantity)),[code,setCode]=useState(""),[out,setOut]=useState(""),[state,setState]=useState(""),[refund,setRefund]=useState(false),[err,setErr]=useState("");
 const outcome=returnFate(state,out,rule);
 const go=()=>{
  const unclear=askClearNumber(n,lang==="fr");if(unclear)return setErr(unclear);
  if(!/^[0-9]+([.][0-9]{1,4})?$/.test(n)||Number(n)<=0||Number(n)>Number(s(d.quantity)))return setErr(say("Write a quantity above 0, not above what was given.","Écrivez une quantité supérieure à 0, sans dépasser ce qui a été remis."));
  if(!code)return setErr(say("Choose the reason.","Choisissez le motif."));
  if(!state)return setErr(say("Choose the condition of the medicine.","Choisissez l’état du médicament."));
  void post("movements",{movementType:"RETURN",batchId:s(x.batchId).toLowerCase(),locationCode:s(x.locationCode),quantity:n,sourceRef:s(d.dispenseId).slice(0,8).toUpperCase(),reasonCode:code,dispenseId:s(d.dispenseId).toLowerCase(),returnOutcome:outcome,returnCondition:state,refundAsked:refund})
   .then(r=>r.ok?done(say("Return recorded, waiting for a second person","Retour noté, en attente d’une seconde personne")):setErr(refusalWords(r.error,lang)));
 };
 return <><p>{say("Batch","Lot")} <b>{s(x.batchNo)||"—"}</b></p>
  <Field label={say("Quantity brought back","Quantité rapportée")}><input inputMode="decimal" value={n} onChange={e=>{setN(e.target.value);setErr("");}}/></Field>
  <Field label={say("Reason code","Code motif")}><select value={code} onChange={e=>{setCode(e.target.value);setErr("");}}><option value="">{say("Choose…","Choisir…")}</option>{(reasons??[]).map(c=><option key={c} value={c}>{stateLabel(c,lang)}</option>)}</select></Field>
  {reasons&&!reasons.length&&<Note tone="warn" icon={AlertTriangle}>{say("No reason for returns is set up. An authorised person adds it under Settings.","Aucun motif de retour n’est défini. Une personne autorisée l’ajoute dans Réglages.")}</Note>}
  <ReturnState state={state} onState={v=>{setState(v);setErr("");}} fate={outcome} onFate={setOut}/>
  <Check label={say("Take it off the bill, or give the money back","Le retirer de la facture, ou rendre l’argent")} checked={refund} onChange={setRefund}/>
  {refund&&<Note icon={Info}>{say("After the second person approves, the cashier sees it: an unpaid bill is reduced, a paid one is to be refunded.","Après l’approbation de la seconde personne, le caissier le voit : une facture non payée est réduite, une facture payée est à rembourser.")}</Note>}
  <Ok err={err} icon={Undo2} off={working(busy,say)} onClick={go}>{say("Record the return","Noter le retour")}</Ok></>;
}

/** The controlled medicines register between two dates: patient and staff names, the opening balance and the balance after every line. */
export function RegisterForm({med}:{med:MedicineNames}){
 const {lang,say}=useSay();const {get}=useIo();const today=facilityToday();
 const [from,setFrom]=useState(today.slice(0,8)+"01"),[to,setTo]=useState(today),[err,setErr]=useState(""),[busy,setBusy]=useState(false),[register,setRegister]=useState<Row|null>(null);const asked=useRef(0);
 const lines=register?(register.medicines as Row[]).flatMap(m=>m.lines as Row[]):[];
 const names=usePatientNames(lines.map(l=>s(l.patientRef)).filter(isId),lines.length);
 const show=async()=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)return setErr(say("Choose two dates, the first before the second.","Choisissez deux dates, la première avant la seconde."));
  const turn=++asked.current;setBusy(true);setErr("");
  const r=await get<Row>(`controlled-register/${from}/${to}`);if(turn!==asked.current)return;
  setBusy(false);if(r&&Array.isArray(r.medicines))setRegister(r);else setErr(say("The register could not be read. Choose at most one year, or try again.","Le registre n’a pas pu être lu. Choisissez un an au plus, ou réessayez."));
 };
 const label=new Map(lines.map(l=>[s(l.patientRef),l]));
 return <><Field label={say("From","Du")}><DateInput type="date" value={from} max={today} onChange={e=>setFrom(e.target.value)}/></Field>
  <Field label={say("To","Au")}><DateInput type="date" value={to} max={today} onChange={e=>setTo(e.target.value)}/></Field>
  <Ok err={err} icon={BookOpen} off={working(busy,say)} onClick={()=>void show()}>{say("Open the register","Ouvrir le registre")}</Ok>
  {register&&<DocPreview docId="controlled" lang={lang} onClose={()=>setRegister(null)} data={{register,med,person:v=>{const l=label.get(s(v));return l?nameOf(l,names):names(v);},today}}/>}</>;
}
