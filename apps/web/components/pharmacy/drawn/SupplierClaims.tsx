"use client";
/** A claim to a supplier about one batch (drawn supplier profile, "Record a claim"): one person writes it, another one approves it. No stock or money moves. */
import {useId,useState} from "react";
import {CheckCheck,Info,MessageSquareWarning,X} from "lucide-react";
import {secondPersonWords} from "../../../lib/pharmacy/second-person";
import {useSecondPerson} from "../use-second-person";
import {refusalWords} from "./dispense";
import {B,Bar,Field,Note,Ok,isId,s,useIo,useSay,type Row} from "./kit";

/** `batches`: the batches a claim may name, one row for each; with a single one nothing is asked. */
export function ClaimForm({batches,supplier="",med,done}:{batches:Row[]|null;supplier?:string;med:(c:unknown)=>string;done:(m:string)=>void}){
 const {lang,say}=useSay();const two=useSecondPerson();const {post,busy}=useIo();const listId=useId();
 const [picked,setPicked]=useState(""),[who,setWho]=useState(supplier),[wrong,setWrong]=useState(""),[err,setErr]=useState("");
 // One batch may stand in several places: it is offered once.
 const all=[...new Map((batches??[]).filter(b=>isId(b.batchId)).map(b=>[s(b.batchId).toLowerCase(),b])).values()];
 const label=(b:Row)=>med(b.productCode)+" · "+s(b.batchNo),one=all.length===1?all[0]:undefined,batch=one??all.find(b=>label(b).toLowerCase()===picked.trim().toLowerCase());
 const go=()=>{
  if(!batch)return setErr(say("Choose the batch in the list.","Choisissez le lot dans la liste."));
  if(!who.trim()||wrong.trim().length<3)return setErr(say("Write the supplier and what is wrong (at least 3 letters).","Écrivez le fournisseur et ce qui ne va pas (au moins 3 lettres)."));
  void post("batches/"+s(batch.batchId).toLowerCase()+"/supplier-claims",{supplierRef:who.trim(),whatIsWrong:wrong.trim()}).then(r=>r.ok?done(secondPersonWords(two.supplier,say("Claim recorded, waiting for a second person","Réclamation enregistrée, en attente d’une seconde personne"),"said",lang)):setErr(refusalWords(r.error,lang)));
 };
 return <>{one?<p><b>{label(one)}</b></p>:<><Field label={say("Medicine and batch","Médicament et lot")}><input value={picked} list={listId} autoComplete="off" onChange={e=>{setPicked(e.target.value);setErr("");}}/></Field>
   <datalist id={listId}>{all.map(b=><option key={s(b.batchId)} value={label(b)}/>)}</datalist></>}
  <Field label={say("Supplier","Fournisseur")}><input value={who} maxLength={120} onChange={e=>{setWho(e.target.value);setErr("");}}/></Field>
  <Field label={say("What is wrong","Ce qui ne va pas")}><textarea rows={3} maxLength={400} value={wrong} onChange={e=>{setWrong(e.target.value);setErr("");}}/></Field>
  <Note icon={Info}>{say("The stock does not change. To send boxes back, use Return to supplier on the batch.","Le stock ne change pas. Pour renvoyer des boîtes, utilisez Retour au fournisseur sur le lot.")}</Note>
  <Ok err={err} icon={MessageSquareWarning} off={busy&&say("Working…","En cours…")} onClick={go}>{say("Record the claim","Enregistrer la réclamation")}</Ok></>;
}

/** Another person approves the claim, or refuses it with a reason. */
export function DecideClaimForm({c,med,by,done}:{c:Row;med:(c:unknown)=>string;by:string;done:(m:string)=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const [note,setNote]=useState(""),[err,setErr]=useState("");
 const wait=busy&&say("Working…","En cours…");
 const decide=(approve:boolean)=>{
  if(note.trim()&&note.trim().length<3||!approve&&!note.trim())return setErr(say("Write the reason (at least 3 letters).","Écrivez le motif (au moins 3 lettres)."));
  void post("supplier-claims/"+s(c.claimId).toLowerCase()+"/decision",{approve,note:note.trim()||null}).then(r=>r.ok?done(say("Decision recorded","Décision enregistrée")):setErr(refusalWords(r.error,lang)));
 };
 return <><p><b>{med(c.productCode)} · {s(c.batchNo)}</b><br/>{s(c.supplierRef)}: {s(c.whatIsWrong)}<br/><small>{say("Written by ","Écrite par ")}{by}</small></p>
  <Field label={say("Note (needed to reject)","Note (obligatoire pour rejeter)")}><textarea rows={3} maxLength={400} value={note} onChange={e=>{setNote(e.target.value);setErr("");}}/></Field>
  <Ok err={err} icon={CheckCheck} off={wait} onClick={()=>decide(true)}>{say("Approve","Approuver")}</Ok>
  <Bar><B icon={X} off={wait} onClick={()=>decide(false)}>{say("Reject","Rejeter")}</B></Bar></>;
}
