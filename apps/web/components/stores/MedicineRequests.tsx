"use client";
/**
 * The stores' side of the pharmacy's "Request from stores" (5-pharmacy.html, Procurement: "The stores approve and deliver. The pharmacy
 * records the delivery under Inventory."). Shown on the request queue, under the department requests. Medicines are never stock office
 * items: this list only answers the request. The server refuses an answer from the person who asked, unless the hospital allows it.
 * DepartmentMedicineRequests is the asking side for another department (M22 every_department_requests_medicines, or medicine_request_units): the
 * medicine is chosen in the hospital's approved medicine list, so the stock of the department knows it again when a dose is given; when the list
 * cannot be read, or the medicine is not in it, the name is written by hand.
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
import {fetchTwice} from "../../lib/read-again.mjs";
import {sellingUnitLabel} from "../../lib/pharmacy/selling-unit.mjs";

const WORDS={
 en:{title:"Medicine requests from the pharmacy",titleAll:"Medicine requests from the departments",mine:"Medicines asked from the stores",unit:"Department",medicine:"Medicine",quantity:"Quantity",send:"Send to stores",
  got:"Quantity received",note:"Why less arrived (at least 5 letters)",confirm:"Confirm receipt",check:"Give the medicine and a whole quantity above 0.",cols:["Request","Medicine","Quantity","Status",""],empty:"No medicine requests",approve:"Approve",refuse:"Refuse",
  why:"Reason for refusing (at least 5 characters)",cancel:"Cancel",unknown:"Name not available",received:(n:number)=>`${n} received`,toBuy:"Still to be bought or delivered: approving orders nothing.",buy:"Purchase requisitions",
  status:{WAITING:"Waiting for stores",APPROVED:"Approved",REJECTED:"Refused",RECEIVED:"Received"},
  search:"Search the medicine list",pick:"Medicine from the hospital's list",choose:"Select",byHand:"Not in the list: write the name",fromList:"Choose from the list",
  noList:"The medicine list could not be read. Write the name of the medicine.",noMatch:"No medicine of the list matches.",more:"More medicines match: search to narrow the list."},
 fr:{title:"Demandes de médicaments de la pharmacie",titleAll:"Demandes de médicaments des services",mine:"Médicaments demandés au magasin",unit:"Service",medicine:"Médicament",quantity:"Quantité",send:"Envoyer au magasin",
  got:"Quantité reçue",note:"Pourquoi il en manque (au moins 5 lettres)",confirm:"Confirmer la réception",check:"Indiquez le médicament et une quantité entière supérieure à 0.",cols:["Demande","Médicament","Quantité","Statut",""],empty:"Aucune demande de médicament",approve:"Approuver",refuse:"Refuser",
  why:"Motif du refus (5 caractères au moins)",cancel:"Annuler",unknown:"Nom indisponible",received:(n:number)=>`${n} reçus`,toBuy:"Reste à acheter ou à livrer : l’approbation ne commande rien.",buy:"Demandes d’achat",
  status:{WAITING:"En attente du magasin",APPROVED:"Approuvée",REJECTED:"Refusée",RECEIVED:"Reçue"},
  search:"Chercher dans la liste des médicaments",pick:"Médicament de la liste de l’hôpital",choose:"Choisir",byHand:"Absent de la liste : écrire le nom",fromList:"Choisir dans la liste",
  noList:"La liste des médicaments n’a pas pu être lue. Écrivez le nom du médicament.",noMatch:"Aucun médicament de la liste ne correspond.",more:"D’autres médicaments correspondent : cherchez pour réduire la liste."},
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

type ListedMedicine={id:string;productCode:string;productDisplayEn?:string;formulation:string};
/** Approved entries of the hospital's medicine list (content service, the reader's own sign-in). failed: the list could not be read, which never means it is empty. */
function useMedicineList(q:string){
 const [list,setList]=useState<{rows:ListedMedicine[];total:number;kind:"loading"|"ok"|"failed"}>({rows:[],total:0,kind:"loading"});
 useEffect(()=>{
  const controller=new AbortController();
  const timer=setTimeout(()=>{void (async()=>{
   const r=await fetchTwice("/api/content/proxy/formulary?status=APPROVED&size=100"+(q.trim()?"&q="+encodeURIComponent(q.trim()):""),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:controller.signal});
   if(controller.signal.aborted)return;
   const v=r.status===200?r.body as {items?:ListedMedicine[];total?:number}|null:null;
   setList(v&&Array.isArray(v.items)?{rows:v.items,total:Number(v.total??v.items.length),kind:"ok"}:{rows:[],total:0,kind:"failed"});
  })();},q?300:0);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[q]);
 return list;
}

/** A department that is not the pharmacy asks the stores for medicines, follows its requests and confirms what arrived. */
export function DepartmentMedicineRequests({units}:{/** The person's own units that may ask, as the service says. */units:RequestUnit[]}){
 const {lang,t}=useStockText();const w=WORDS[lang];const {when}=useDates();
 const {run,busy,problem}=useCommand();
 const [rows,setRows]=useState<Loaded<MedicineRequest[]>>({state:"loading"});
 const [unit,setUnit]=useState(""),[name,setName]=useState(""),[quantity,setQuantity]=useState(""),[err,setErr]=useState("");
 // The medicine of the hospital's list (its entry is the code the dose given later carries), or a name written by hand.
 const [q,setQ]=useState(""),[picked,setPicked]=useState<ListedMedicine|null>(null),[byHand,setByHand]=useState(false);
 const list=useMedicineList(q),written=byHand||list.kind==="failed";
 const label=(m:ListedMedicine)=>(m.productDisplayEn??m.productCode)+" · "+sellingUnitLabel(m.formulation,lang);
 const [receiving,setReceiving]=useState<string|null>(null),[got,setGot]=useState(""),[note,setNote]=useState("");
 const load=useCallback(()=>{listMedicineRequests("mine").then(value=>setRows({state:"ok",value}),e=>setRows({state:"failed",f:failure(e)}));},[]);
 useEffect(load,[load]);
 useEffect(()=>{const id=setInterval(()=>{if(document.visibilityState==="visible")load();},30000);return ()=>clearInterval(id);},[load]);
 const unitCode=unit||units[0]?.unitCode||"",unitName=(code:string)=>units.find(u=>u.unitCode===code)?.[lang]??code;
 const send=()=>{
  const chosen=written?null:picked;
  const medicineName=(chosen?chosen.productDisplayEn??chosen.productCode:written?name:"").trim().slice(0,240),n=Number(quantity);
  const medicineCode=chosen?chosen.id.toUpperCase():null;
  if(medicineName.length<2||!Number.isSafeInteger(n)||n<1)return setErr(w.check);
  setErr("");
  // The words are part of the intent: a changed request after a lost reply is a new command.
  void run(["ask",unitCode,medicineCode??"",medicineName,n].join("|"),commandId=>createMedicineRequest({unitCode,medicineCode,medicineName,quantity:n,unit:null,commandId}))
   .then(done=>{if(done){setName("");setQuantity("");setPicked(null);}load();});
 };
 const receive=(r:MedicineRequest)=>void run(["receive",r.requestNo,got,note.trim()].join("|"),commandId=>receiveMedicineRequest(r.requestNo,
  {quantityReceived:Number(got),note:note.trim()||null,expectedVersion:r.version,commandId})).then(done=>{if(done)setReceiving(null);load();});
 const unclear=(r:MedicineRequest)=>{const n=Number(got);return got.trim()===""||!Number.isSafeInteger(n)||n<0||n>r.quantity||(n<r.quantity&&note.trim().length<5);};
 return <Card title={w.mine} icon={PillIcon} id="department-medicines" flush>
  <ActionProblem f={problem} lang={lang} t={t} onReload={load}/>
  <div className={css.fields}>
   {units.length>1&&<label>{w.unit}<select className={css.select} value={unitCode} onChange={e=>setUnit(e.target.value)}>{units.map(u=><option key={u.unitCode} value={u.unitCode}>{u[lang]}</option>)}</select></label>}
   {written?<label>{w.medicine}<input className={css.select} value={name} maxLength={240} onChange={e=>setName(e.target.value)}/></label>:<>
    <label>{w.search}<input className={css.select} type="search" value={q} maxLength={100} autoComplete="off" onChange={e=>{setQ(e.target.value);setPicked(null);}}/></label>
    <label>{w.pick}<select className={css.select} value={picked?.id??""} onChange={e=>setPicked(list.rows.find(m=>m.id===e.target.value)??null)} data-department-medicine-pick>
     <option value="">{list.kind==="loading"?t.loading:w.choose}</option>{list.rows.map(m=><option key={m.id} value={m.id}>{label(m)}</option>)}</select></label>
   </>}
   <label>{w.quantity}<input className={css.select} type="number" min={1} value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
   <button type="button" className={cx("button-primary",css.btn)} disabled={busy!==null} onClick={send}><Send aria-hidden="true"/>{w.send}</button>
  </div>
  {list.kind==="failed"?<p className={css.sub} role="status">{w.noList}</p>:<p className={css.sub}>
   {!byHand&&list.kind==="ok"&&(list.rows.length===0?w.noMatch+" ":list.total>list.rows.length?w.more+" ":"")}
   <button type="button" className={cx("button-secondary",css.rowBtn)} onClick={()=>{setByHand(v=>!v);setErr("");}}>{byHand?w.fromList:w.byHand}</button></p>}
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
