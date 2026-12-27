"use client";
/**
 * The stores' side of the pharmacy's "Request from stores" (5-pharmacy.html, Procurement: "The stores approve and deliver. The pharmacy
 * records the delivery under Inventory."). Shown on the request queue, under the department requests. Medicines are never stock office
 * items: this list only answers the request. The server refuses an answer from the person who asked, unless the hospital allows it.
 */
import {useCallback,useEffect,useState} from "react";
import {Check,Pill as PillIcon,X} from "lucide-react";
import {decideMedicineRequest,failure,listMedicineRequests,type MedicineRequest} from "../../lib/stock-requests/api";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {ActionProblem,LoadProblem,useCommand,useDates,useStockText,type Loaded} from "../stock-requests/shared";
import {Card,Empty,Table,cx,drawnCss as css,type PillTone} from "../drawn-work/DrawnWork";
import {OfficeTag} from "./OfficeTags";

const WORDS={
 en:{title:"Medicine requests from the pharmacy",cols:["Request","Medicine","Quantity","Status",""],empty:"No medicine requests",approve:"Approve",refuse:"Refuse",
  why:"Reason for refusing (at least 5 characters)",cancel:"Cancel",unknown:"Name not available",received:(n:number)=>`${n} received`,
  status:{WAITING:"Waiting for stores",APPROVED:"Approved",REJECTED:"Refused",RECEIVED:"Received"}},
 fr:{title:"Demandes de médicaments de la pharmacie",cols:["Demande","Médicament","Quantité","Statut",""],empty:"Aucune demande de médicament",approve:"Approuver",refuse:"Refuser",
  why:"Motif du refus (5 caractères au moins)",cancel:"Annuler",unknown:"Nom indisponible",received:(n:number)=>`${n} reçus`,
  status:{WAITING:"En attente du magasin",APPROVED:"Approuvée",REJECTED:"Refusée",RECEIVED:"Reçue"}},
};
const TONE:Record<MedicineRequest["status"],PillTone>={WAITING:"waiting",APPROVED:"done",REJECTED:"urgent",RECEIVED:"done"};

/** Medicines the pharmacy asks for: approve, or refuse with a reason. */
export function MedicineRequests(){
 const {lang,t}=useStockText();const w=WORDS[lang];const {when}=useDates();const staff=useStaffDirectory();
 const {run,busy,problem}=useCommand();
 const [rows,setRows]=useState<Loaded<MedicineRequest[]>>({state:"loading"});
 const [refusing,setRefusing]=useState<string|null>(null),[why,setWhy]=useState("");
 const load=useCallback(()=>{listMedicineRequests("queue").then(value=>setRows({state:"ok",value}),e=>setRows({state:"failed",f:failure(e)}));},[]);
 useEffect(load,[load]);
 // Queues update: read again every 30 seconds while the page is visible.
 useEffect(()=>{const id=setInterval(()=>{if(document.visibilityState==="visible")load();},30000);return ()=>clearInterval(id);},[load]);
 const decide=(r:MedicineRequest,decision:"APPROVE"|"REJECT")=>void run(decision+"-"+r.requestNo,commandId=>decideMedicineRequest(r.requestNo,
  {decision,note:decision==="REJECT"?why.trim():null,expectedVersion:r.version,commandId})).then(done=>{if(done){setRefusing(null);setWhy("");}load();});
 return <Card title={w.title} icon={PillIcon} id="medicine-requests" flush>
  <ActionProblem f={problem} lang={lang} t={t} onReload={load}/>
  {rows.state==="failed"?<LoadProblem f={rows.f} lang={lang} t={t} onRetry={load}/>:rows.state==="loading"?<Empty>{t.loading}</Empty>:rows.value.length===0?<Empty>{w.empty}</Empty>:
   <Table caption={w.title} cols={w.cols} numeric={[2]} rows={rows.value.map(r=>({key:r.requestNo,cells:[
    <span key="r"><b>{r.requestNo}</b><small className={css.sub}>{staff.find(r.requestedBy)?.displayName??w.unknown} · {when(r.requestedAt)}</small></span>,
    r.medicineName,
    <span key="q">{r.quantity}{r.unit?" "+r.unit:""}</span>,
    <span key="s"><OfficeTag tone={TONE[r.status]}>{w.status[r.status]}</OfficeTag>{r.status==="RECEIVED"&&r.quantityReceived!==null&&<small className={css.sub}>{w.received(r.quantityReceived)}</small>}{(r.receiptNote??r.decisionNote)&&<small className={css.sub}>{r.receiptNote??r.decisionNote}</small>}</span>,
    r.status!=="WAITING"?null:refusing===r.requestNo
     ?<span key="a" className={css.fields}><label>{w.why}<input className={css.select} value={why} maxLength={500} onChange={e=>setWhy(e.target.value)}/></label>
       <button type="button" className={cx("button-primary",css.rowBtn)} disabled={busy!==null||why.trim().length<5} onClick={()=>decide(r,"REJECT")}><X aria-hidden="true"/>{w.refuse}</button>
       <button type="button" className={cx("button-secondary",css.rowBtn)} onClick={()=>{setRefusing(null);setWhy("");}}>{w.cancel}</button></span>
     :<span key="a" className={css.pills}><button type="button" className={cx("button-primary",css.rowBtn)} disabled={busy!==null} onClick={()=>decide(r,"APPROVE")}><Check aria-hidden="true"/>{w.approve}</button>
       <button type="button" className={cx("button-secondary",css.rowBtn)} disabled={busy!==null} onClick={()=>{setRefusing(r.requestNo);setWhy("");}}><X aria-hidden="true"/>{w.refuse}</button></span>,
   ]}))}/>}
 </Card>;
}
