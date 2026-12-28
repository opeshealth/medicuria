"use client";
/**
 * The drawing's drawers (5-pharmacy.html dispense(), More, Scan barcode, Ask the doctor, Put on hold, Receive delivery, Adjust stock,
 * Register batch) opened in place, on the pharmacist's home and on the prescription, medicine and batch pages. Nothing is written twice:
 * the forms and the rules are those of the queue and stock pages (PharmacyDrawnPages), so a prescription behaves the same wherever it is
 * opened. The services check every permission again. A caller mounts this only once somebody asks for a drawer (React.lazy), so a home that
 * is only read makes no extra call.
 */
import {useEffect,useRef,useState} from "react";
import {Info,PlusCircle,ShieldCheck} from "lucide-react";
import {Line,Note,PharmacyFrame,s,useDrawer,useIo,useSay,type Row} from "./kit";
import {useMedicineNames} from "./data";
import {PatientOf} from "./dispense";
import {ClaimForm} from "./SupplierClaims";
import {batchCodes} from "../../../lib/pharmacy/medicine-codes.mjs";
import {AskForm,HoldForm,LabelPreview,More,MoveForm,ReceiveForm,RegisterForm,GivenDetail,ScanForm,StoresRequestForm,useQueue,useStock} from "./PharmacyDrawnPages";

/** What to open. `n` grows by one for each press, so the same drawer opens again after it was closed. */
export type DrawerAsk={n:number;kind:"act"|"more"|"scan"|"ask"|"hold";order?:string;/** Used only for a question or a hold on a prescription that has already left the queue. */row?:Row}
 |{n:number;kind:"receive"|"adjust"|"register";codes:string[];batch?:string}
 /** One medicine asked from the medicine store. The general stock office never holds medicines. */
 |{n:number;kind:"request";code:string}
 /** One supply already handed over: its label, a return, given in error, reconcile. */
 |{n:number;kind:"given";row:Row}
 /** A claim to the supplier about one batch. */
 |{n:number;kind:"claim";batch:Row;supplier:string}
 |{n:number;kind:"cover";lines:[string,string][];active:boolean};

export default function PharmacyDrawers({ask,onChanged}:{ask:DrawerAsk;onChanged:()=>void}){
 return <PharmacyFrame bare title={["Pharmacy","Pharmacie"]}>
  {ask.kind==="given"?<GivenPanel ask={ask} onChanged={onChanged}/>:ask.kind==="claim"?<ClaimPanel ask={ask} onChanged={onChanged}/>:ask.kind==="request"?<RequestPanel ask={ask} onChanged={onChanged}/>:ask.kind==="receive"||ask.kind==="adjust"||ask.kind==="register"?<StockPanel ask={ask} onChanged={onChanged}/>
   :ask.kind==="cover"?<CoverPanel ask={ask}/>:<OrderPanel ask={ask as Extract<DrawerAsk,{kind:"act"|"more"|"scan"|"ask"|"hold"}>} onChanged={onChanged}/>}
 </PharmacyFrame>;
}

/** True once the medicine names are there, or after a short wait: a drawer opened before them would show no medicine name. */
function useNamesReady(names:ReturnType<typeof useMedicineNames>){
 const [waited,setWaited]=useState(false);
 useEffect(()=>{const t=setTimeout(()=>setWaited(true),2500);return()=>clearTimeout(t);},[]);
 return waited||names.list.length>0;
}

/** Every drawer of one prescription: the next step, More, the scan, a question, a hold. */
function OrderPanel({ask,onChanged}:{ask:Extract<DrawerAsk,{kind:"act"|"more"|"scan"|"ask"|"hold"}>;onChanged:()=>void}){
 const {say}=useSay();const {toast,fail}=useIo();const q=useQueue();
 const named=useNamesReady(q.med),opened=useRef(0),seen=useRef(false),changing=useRef(false);
 useEffect(()=>{
  if(q.raw===null||!named||opened.current===ask.n)return;
  opened.current=ask.n;
  if(ask.kind==="scan"){q.drawer.open({title:say("Scan barcode","Scanner le code-barres"),body:<ScanForm q={q}/>});return;}
  if(q.raw==="failed"){fail(say("The queue could not be read. Try again.","La file n’a pas pu être lue. Réessayez."));return;}
  const r=q.rows?.find(x=>s(x.orderRef).toLowerCase()===s(ask.order).toLowerCase())??(ask.kind==="ask"||ask.kind==="hold"?ask.row:undefined);
  if(!r){fail(say("This prescription is no longer in the queue.","Cette ordonnance n’est plus dans la file."));return;}
  // The names of the queue may still be on their way: the title reads the name itself and shows it when it arrives.
  const done=(m:string)=>{q.drawer.close();toast(m);q.refresh();};
  if(ask.kind==="more")q.drawer.open({title:<PatientOf r={r}/>,body:<More r={r} q={q}/>});
  else if(ask.kind==="ask")q.drawer.open({title:<>{say("Ask the doctor","Demander au médecin")} · <PatientOf r={r}/></>,body:<AskForm r={r} done={done}/>});
  else if(ask.kind==="hold"){const held=s(r.holdStatus)==="ACTIVE";q.drawer.open({title:<>{held?say("On hold","Suspendue"):say("Put on hold","Mettre en attente")} · <PatientOf r={r}/></>,body:<HoldForm r={r} release={held} done={done}/>});}
  else q.disp(r);
 });
 // A finished drawer reads the queue again; the page under it is told, so its own rows follow.
 useEffect(()=>{
  if(q.raw===null){if(seen.current)changing.current=true;return;}
  if(changing.current){changing.current=false;onChanged();}
  seen.current=true;
 // eslint-disable-next-line react-hooks/exhaustive-deps -- only the queue read decides
 },[q.raw]);
 return <>{q.drawer.node}<LabelPreview id={q.labelFor} onClose={()=>q.setLabelFor("")} med={q.med}/></>;
}

function GivenPanel({ask,onChanged}:{ask:Extract<DrawerAsk,{kind:"given"}>;onChanged:()=>void}){
 const {lang}=useSay();const {toast}=useIo();const med=useMedicineNames(lang),drawer=useDrawer(),opened=useRef(0),named=useNamesReady(med),[label,setLabel]=useState("");
 useEffect(()=>{
  if(!named||opened.current===ask.n)return;opened.current=ask.n;
  drawer.open({title:<PatientOf r={ask.row}/>,body:<GivenDetail d={ask.row} med={med} label={()=>setLabel(s(ask.row.dispenseId))} done={m=>{drawer.close();toast(m);onChanged();}}/>});
 });
 return <>{drawer.node}<LabelPreview id={label} onClose={()=>setLabel("")} med={med}/></>;
}
function ClaimPanel({ask,onChanged}:{ask:Extract<DrawerAsk,{kind:"claim"}>;onChanged:()=>void}){
 const {lang,say}=useSay();const {toast}=useIo();const med=useMedicineNames(lang),drawer=useDrawer(),opened=useRef(0),named=useNamesReady(med);
 useEffect(()=>{
  if(!named||opened.current===ask.n)return;opened.current=ask.n;
  drawer.open({title:say("Record a claim","Enregistrer une réclamation"),body:<ClaimForm batches={[ask.batch]} supplier={ask.supplier} med={med} done={m=>{drawer.close();toast(m);onChanged();}}/>});
 });
 return <>{drawer.node}</>;
}
/** Receive delivery, Adjust stock and Register batch for one medicine: the batches offered are only this medicine's (or this one batch). */
/** "Request from stores" of the medicine, batch and out of stock pages: the same form as in Inventory. */
function RequestPanel({ask,onChanged}:{ask:Extract<DrawerAsk,{kind:"request"}>;onChanged:()=>void}){
 const {lang,say}=useSay();const {toast}=useIo();const med=useMedicineNames(lang),drawer=useDrawer(),opened=useRef(0),named=useNamesReady(med);
 useEffect(()=>{
  if(!named||opened.current===ask.n)return;opened.current=ask.n;
  drawer.open({title:say("Request from stores","Demander au magasin"),body:<StoresRequestForm code={ask.code} med={med} done={m=>{drawer.close();toast(m);onChanged();}}/>});
 });
 return <>{drawer.node}</>;
}
function StockPanel({ask,onChanged}:{ask:Extract<DrawerAsk,{kind:"receive"|"adjust"|"register"}>;onChanged:()=>void}){
 const {say}=useSay();const {toast}=useIo();const x=useStock(),drawer=useDrawer(),opened=useRef(0);
 const named=useNamesReady(x.med),[waited,setWaited]=useState(false);
 useEffect(()=>{const t=setTimeout(()=>setWaited(true),5000);return()=>clearTimeout(t);},[]);
 useEffect(()=>{
  if(!named||(x.stock===null&&!waited)||opened.current===ask.n)return;
  opened.current=ask.n;
  const codes=new Set(ask.codes.map(c=>c.toUpperCase()));
  const rows:Row[]=(x.stock??[]).filter(b=>ask.batch?s(b.batchId).toLowerCase()===ask.batch.toLowerCase():batchCodes(b).some(c=>codes.has(c)));
  const done=(m:string)=>()=>{drawer.close();toast(m);x.refresh();onChanged();};
  if(ask.kind==="register"){
   const own=x.med.entries.filter(m=>codes.has(m.id)||codes.has(m.code));
   // Only this medicine in the list; the whole list when its code is not known to the formulary read.
   const med=Object.assign((c:unknown)=>x.med(c),{state:x.med.state,ids:x.med.ids,list:x.med.list,entries:own.length?own:x.med.entries,detailOf:x.med.detailOf,packs:x.med.packs});
   drawer.open({title:say("Register batch","Enregistrer un lot"),body:<RegisterForm med={med} stock={x.stock??null} done={done(say("Batch registered","Lot enregistré"))}/>});
   return;
  }
  if(ask.kind==="receive"){
   drawer.open({title:say("Receive delivery","Réceptionner la livraison"),body:<ReceiveForm codes={ask.codes} batch={ask.batch} done={done(say("Delivery recorded. Another person approves.","Livraison enregistrée. Une autre personne approuve."))}/>});
   return;
  }
  drawer.open({title:say("Adjust stock","Ajuster le stock"),body:<>
   {!rows.length&&<Note icon={PlusCircle}>{say("This medicine has no batch yet. Register the batch first.","Ce médicament n’a pas encore de lot. Enregistrez d’abord le lot.")}</Note>}
   <MoveForm stock={rows} med={x.med} done={done(say("Proposed. Another person approves.","Proposé. Une autre personne approuve."))}/></>});
 });
 return <>{drawer.node}</>;
}

/** The cover pop-up of the home's chip: what the cashier has approved for this patient, in words. */
function CoverPanel({ask}:{ask:Extract<DrawerAsk,{kind:"cover"}>}){
 const {say}=useSay();const drawer=useDrawer(),opened=useRef(0);
 useEffect(()=>{
  if(opened.current===ask.n)return;opened.current=ask.n;
  drawer.open({title:say("Cover","Couverture"),body:<>{ask.lines.map(([k,v])=><Line key={k}><span>{k}</span><b>{v}</b></Line>)}
   <Note tone={ask.active?"ok":""} icon={ask.active?ShieldCheck:Info}>{ask.active?say("Cover active. The cashier applies it to the bill.","Couverture active. Le caissier l’applique à la facture."):say("No approved cover. This never stops dispensing; the charge goes to the cashier.","Aucune couverture approuvée. Cela n’arrête jamais la dispensation ; les frais vont à la caisse.")}</Note></>});
 });
 return <>{drawer.node}</>;
}
