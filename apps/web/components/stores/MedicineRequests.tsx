"use client";
/**
 * The stores' side of the pharmacy's "Request from stores" (5-pharmacy.html, Procurement: "The stores approve and deliver. The pharmacy
 * records the delivery under Inventory."). Shown on the request queue, under the department requests. Medicines are never stock office
 * items: this list only answers the request. The server refuses an answer from the person who asked, unless the hospital allows it.
 * DepartmentMedicineRequests is the asking side for another department the hospital added to M22 medicine_request_units.
 */
import {useCallback,useEffect,useState} from "react";
import {Check,FilePlus,PackageCheck,Pill as PillIcon,Send,X} from "lucide-react";
import {PHARMACY_UNIT,createMedicineRequest,decideMedicineRequest,failure,listMedicineRequests,receiveMedicineRequest,type MedicineRequest,type RequestUnit} from "../../lib/stock-requests/api";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {ActionProblem,LoadProblem,useCommand,useDates,useStockText,type Loaded} from "../stock-requests/shared";
import {Card,Empty,Table,cx,drawnCss as css,type PillTone} from "../drawn-work/DrawnWork";
import {OfficeTag} from "./OfficeTags";
import Link from "next/link";
import {useCapabilities} from "../ui/ActionButton";
import {useStockUnitNames} from "../stock-office/StockOfficeShared";

const WORDS={
 en:{title:"Medicine requests from the pharmacy",titleAll:"Medicine requests from the departments",mine:"Medicines asked from the stores",unit:"Department",medicine:"Medicine",quantity:"Quantity",send:"Send to stores",
  got:"Quantity received",note:"Why less arrived (at least 5 letters)",confirm:"Confirm receipt",check:"Give the medicine and a whole quantity above 0.",cols:["Request","Medicine","Quantity","Status",""],empty:"No medicine requests",approve:"Approve",refuse:"Refuse",
  why:"Reason for refusing (at least 5 characters)",cancel:"Cancel",unknown:"Name not available",received:(n:number)=>`${n} received`,toBuy:"Still to be bought or delivered: approving orders nothing.",buy:"Purchase requisitions",
  status:{WAITING:"Waiting for stores",APPROVED:"Approved",REJECTED:"Refused",RECEIVED:"Received"}},
 fr:{title:"Demandes de médicaments de la pharmacie",titleAll:"Demandes de médicaments des services",mine:"Médicaments demandés au magasin",unit:"Service",medicine:"Médicament",quantity:"Quantité",send:"Envoyer au magasin",
  got:"Quantité reçue",note:"Pourquoi il en manque (au moins 5 lettres)",confirm:"Confirmer la réception",check:"Indiquez le médicament et une quantité entière supérieure à 0.",cols:["Demande","Médicament","Quantité","Statut",""],empty:"Aucune demande de médicament",approve:"Approuver",refuse:"Refuser",
  why:"Motif du refus (5 caractères au moins)",cancel:"Annuler",unknown:"Nom indisponible",received:(n:number)=>`${n} reçus`,toBuy:"Reste à acheter ou à livrer : l’approbation ne commande rien.",buy:"Demandes d’achat",
  status:{WAITING:"En attente du magasin",APPROVED:"Approuvée",REJECTED:"Refusée",RECEIVED:"Reçue"}},
};
const TONE:Record<MedicineRequest["status"],PillTone>={WAITING:"waiting",APPROVED:"done",REJECTED:"urgent",RECEIVED:"done"};

/** Medicines the pharmacy asks for: approve, or refuse with a reason. */
export function MedicineRequests(){
 const {lang,t}=useStockText();const w=WORDS[lang];const {when}=useDates();const staff=useStaffDirectory(),unitName=useStockUnitNames(true,lang);
 const {run,busy,problem}=useCommand();
 // Only a person who may write a purchase requisition is led to them.
 const rights=useCapabilities("operations",["m21:create"]),buys=rights.phase!=="loading"&&rights.can("m21:create")!==false;
 const [rows,setRows]=useState<Loaded<MedicineRequest[]>>({state:"loading"});
 const [refusing,setRefusing]=useState<string|null>(null),[why,setWhy]=useState("");
 const load=useCallback(()=>{listMedicineRequests("queue").then(value=>setRows({state:"ok",value}),e=>setRows({state:"failed",f:failure(e)}));},[]);
 useEffect(load,[load]);
 // Queues update: read again every 30 seconds while the page is visible.
 useEffect(()=>{const id=setInterval(()=>{if(document.visibilityState==="visible")load();},30000);return ()=>clearInterval(id);},[load]);
 const decide=(r:MedicineRequest,decision:"APPROVE"|"REJECT")=>void run(decision+"-"+r.requestNo,commandId=>decideMedicineRequest(r.requestNo,
  {decision,note:decision==="REJECT"?why.trim():null,expectedVersion:r.version,commandId})).then(done=>{if(done){setRefusing(null);setWhy("");}load();});
 // The hospital may let other departments ask too: then the title and each row say who asks.
 const others=rows.state==="ok"&&rows.value.some(r=>r.unitCode!==PHARMACY_UNIT),title=others?w.titleAll:w.title;
 return <Card title={title} icon={PillIcon} id="medicine-requests" flush>
  <ActionProblem f={problem} lang={lang} t={t} onReload={load}/>
  {rows.state==="failed"?<LoadProblem f={rows.f} lang={lang} t={t} onRetry={load}/>:rows.state==="loading"?<Empty>{t.loading}</Empty>:rows.value.length===0?<Empty>{w.empty}</Empty>:
   <Table caption={title} cols={w.cols} numeric={[2]} rows={rows.value.map(r=>({key:r.requestNo,cells:[
    <span key="r"><b>{r.requestNo}</b><small className={css.sub}>{others?unitName(r.unitCode)+" · ":""}{staff.find(r.requestedBy)?.displayName??w.unknown} · {when(r.requestedAt)}</small></span>,
    r.medicineName,
    <span key="q">{r.quantity}{r.unit?" "+r.unit:""}</span>,
    <span key="s"><OfficeTag tone={TONE[r.status]}>{w.status[r.status]}</OfficeTag>{r.status==="RECEIVED"&&r.quantityReceived!==null&&<small className={css.sub}>{w.received(r.quantityReceived)}</small>}{(r.receiptNote??r.decisionNote)&&<small className={css.sub}>{r.receiptNote??r.decisionNote}</small>}</span>,
    r.status==="APPROVED"?<span key="a" data-still-to-buy=""><small className={css.sub}>{w.toBuy}</small>{buys&&<Link className={cx("button-secondary",css.rowBtn)} href="/workforce/procurement/purchase-requisitions"><FilePlus aria-hidden="true"/>{w.buy}</Link>}</span>
    :r.status!=="WAITING"?null:refusing===r.requestNo
     ?<span key="a" className={css.fields}><label>{w.why}<input className={css.select} value={why} maxLength={500} onChange={e=>setWhy(e.target.value)}/></label>
       <button type="button" className={cx("button-primary",css.rowBtn)} disabled={busy!==null||why.trim().length<5} onClick={()=>decide(r,"REJECT")}><X aria-hidden="true"/>{w.refuse}</button>
       <button type="button" className={cx("button-secondary",css.rowBtn)} onClick={()=>{setRefusing(null);setWhy("");}}>{w.cancel}</button></span>
     :<span key="a" className={css.pills}><button type="button" className={cx("button-primary",css.rowBtn)} disabled={busy!==null} onClick={()=>decide(r,"APPROVE")}><Check aria-hidden="true"/>{w.approve}</button>
       <button type="button" className={cx("button-secondary",css.rowBtn)} disabled={busy!==null} onClick={()=>{setRefusing(r.requestNo);setWhy("");}}><X aria-hidden="true"/>{w.refuse}</button></span>,
   ]}))}/>}
 </Card>;
}

/** A department that is not the pharmacy asks the stores for medicines, follows its requests and confirms what arrived. */
export function DepartmentMedicineRequests({units}:{/** The person's own units that may ask, as the service says. */units:RequestUnit[]}){
 const {lang,t}=useStockText();const w=WORDS[lang];const {when}=useDates();
 const {run,busy,problem}=useCommand();
 const [rows,setRows]=useState<Loaded<MedicineRequest[]>>({state:"loading"});
 const [unit,setUnit]=useState(""),[name,setName]=useState(""),[quantity,setQuantity]=useState(""),[err,setErr]=useState("");
 const [receiving,setReceiving]=useState<string|null>(null),[got,setGot]=useState(""),[note,setNote]=useState("");
 const load=useCallback(()=>{listMedicineRequests("mine").then(value=>setRows({state:"ok",value}),e=>setRows({state:"failed",f:failure(e)}));},[]);
 useEffect(load,[load]);
 useEffect(()=>{const id=setInterval(()=>{if(document.visibilityState==="visible")load();},30000);return ()=>clearInterval(id);},[load]);
 const unitCode=unit||units[0]?.unitCode||"",unitName=(code:string)=>units.find(u=>u.unitCode===code)?.[lang]??code;
 const send=()=>{
  const medicineName=name.trim(),n=Number(quantity);
  if(medicineName.length<2||!Number.isSafeInteger(n)||n<1)return setErr(w.check);
  setErr("");
  // The words are part of the intent: a changed request after a lost reply is a new command.
  void run(["ask",unitCode,medicineName,n].join("|"),commandId=>createMedicineRequest({unitCode,medicineCode:null,medicineName,quantity:n,unit:null,commandId}))
   .then(done=>{if(done){setName("");setQuantity("");}load();});
 };
 const receive=(r:MedicineRequest)=>void run(["receive",r.requestNo,got,note.trim()].join("|"),commandId=>receiveMedicineRequest(r.requestNo,
  {quantityReceived:Number(got),note:note.trim()||null,expectedVersion:r.version,commandId})).then(done=>{if(done)setReceiving(null);load();});
 const unclear=(r:MedicineRequest)=>{const n=Number(got);return got.trim()===""||!Number.isSafeInteger(n)||n<0||n>r.quantity||(n<r.quantity&&note.trim().length<5);};
 return <Card title={w.mine} icon={PillIcon} id="department-medicines" flush>
  <ActionProblem f={problem} lang={lang} t={t} onReload={load}/>
  <div className={css.fields}>
   {units.length>1&&<label>{w.unit}<select className={css.select} value={unitCode} onChange={e=>setUnit(e.target.value)}>{units.map(u=><option key={u.unitCode} value={u.unitCode}>{u[lang]}</option>)}</select></label>}
   <label>{w.medicine}<input className={css.select} value={name} maxLength={240} onChange={e=>setName(e.target.value)}/></label>
   <label>{w.quantity}<input className={css.select} type="number" min={1} value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
   <button type="button" className={cx("button-primary",css.btn)} disabled={busy!==null} onClick={send}><Send aria-hidden="true"/>{w.send}</button>
  </div>
  {err&&<p className={css.crit} role="alert">{err}</p>}
  {rows.state==="failed"?<LoadProblem f={rows.f} lang={lang} t={t} onRetry={load}/>:rows.state==="loading"?<Empty>{t.loading}</Empty>:rows.value.length===0?<Empty>{w.empty}</Empty>:
   <Table caption={w.mine} cols={w.cols} numeric={[2]} rows={rows.value.map(r=>({key:r.requestNo,cells:[
    <span key="r"><b>{r.requestNo}</b><small className={css.sub}>{units.length>1?unitName(r.unitCode)+" · ":""}{when(r.requestedAt)}</small></span>,
    r.medicineName,
    <span key="q">{r.quantity}{r.unit?" "+r.unit:""}</span>,
    <span key="s"><OfficeTag tone={TONE[r.status]}>{w.status[r.status]}</OfficeTag>{r.status==="RECEIVED"&&r.quantityReceived!==null&&<small className={css.sub}>{w.received(r.quantityReceived)}</small>}{(r.receiptNote??r.decisionNote)&&<small className={css.sub}>{r.receiptNote??r.decisionNote}</small>}</span>,
    r.status!=="APPROVED"?null:receiving===r.requestNo
     ?<span key="a" className={css.fields}><label>{w.got}<input className={css.select} type="number" min={0} max={r.quantity} value={got} onChange={e=>setGot(e.target.value)}/></label>
       {got.trim()!==""&&Number(got)<r.quantity&&<label>{w.note}<input className={css.select} value={note} maxLength={500} onChange={e=>setNote(e.target.value)}/></label>}
       <button type="button" className={cx("button-primary",css.rowBtn)} disabled={busy!==null||unclear(r)} onClick={()=>receive(r)}><PackageCheck aria-hidden="true"/>{w.confirm}</button>
       <button type="button" className={cx("button-secondary",css.rowBtn)} onClick={()=>setReceiving(null)}><X aria-hidden="true"/>{w.cancel}</button></span>
     :<button key="a" type="button" className={cx("button-primary",css.rowBtn)} disabled={busy!==null} onClick={()=>{setReceiving(r.requestNo);setGot(String(r.quantity));setNote("");}}><PackageCheck aria-hidden="true"/>{w.confirm}</button>,
   ]}))}/>}
 </Card>;
}
