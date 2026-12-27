"use client";
/**
 * Short deliveries on the Adjustments page (7-stock-office.html): each line a department received short opens an enquiry here. The missing
 * quantity already left the store at issue, so closing an enquiry changes no balance; it records what was found. The server refuses the
 * person who reported the shortage, unless the hospital lets one person do both.
 */
import {useCallback,useEffect,useState} from "react";
import {Check,PackageX} from "lucide-react";
import {closeShortDelivery,failure,listShortDeliveries,type ShortDelivery} from "../../lib/stock-requests/api";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {ActionProblem,LoadProblem,useCommand,useDates,useStockText,type Loaded} from "../stock-requests/shared";
import {Card,Empty,Table,cx,drawnCss as css} from "../drawn-work/DrawnWork";
import {OfficeTag} from "./OfficeTags";
import {useCurrentStaff} from "../app-shell/CurrentStaff";

const WORDS={
 en:{title:"Short deliveries",cols:["Request","Item","Missing","Reason","Status",""],empty:"No short delivery to look into",missing:(n:number)=>`${n} missing`,off:"already off stock",
  close:"Close enquiry",own:"You reported this: another person closes it",found:"What was found",save:"Save",cancel:"Cancel",unknown:"Name not available",state:{OPEN:"Open",CLOSED:"Closed"}},
 fr:{title:"Livraisons incomplètes",cols:["Demande","Article","Manquant","Motif","Statut",""],empty:"Aucune livraison incomplète à examiner",missing:(n:number)=>`${n} manquant${n>1?"s":""}`,off:"déjà sorti du stock",
  close:"Clore l’enquête",own:"Vous l’avez signalé : une autre personne clôt",found:"Ce qui a été constaté",save:"Enregistrer",cancel:"Annuler",unknown:"Nom indisponible",state:{OPEN:"Ouverte",CLOSED:"Close"}},
};

/** Deliveries with less than was issued, each closed with what was found. */
export function ShortDeliveries(){
 const {lang,t}=useStockText();const w=WORDS[lang];const {when}=useDates();const staff=useStaffDirectory(),me=useCurrentStaff();
 const {run,busy,problem}=useCommand();
 const [rows,setRows]=useState<Loaded<ShortDelivery[]>>({state:"loading"});
 const [open,setOpen]=useState<string|null>(null),[found,setFound]=useState("");
 const load=useCallback(()=>{listShortDeliveries().then(value=>setRows({state:"ok",value}),e=>setRows({state:"failed",f:failure(e)}));},[]);
 useEffect(load,[load]);
 const close=(r:ShortDelivery)=>void run("close-"+r.enquiryId,commandId=>closeShortDelivery(r.enquiryId,{finding:found.trim(),commandId}))
  .then(done=>{if(done){setOpen(null);setFound("");}load();});
 return <Card title={w.title} icon={PackageX} id="short-deliveries" flush>
  <ActionProblem f={problem} lang={lang} t={t} onReload={load}/>
  {rows.state==="failed"?<LoadProblem f={rows.f} lang={lang} t={t} onRetry={load}/>:rows.state==="loading"?<Empty>{t.loading}</Empty>:rows.value.length===0?<Empty>{w.empty}</Empty>:
   <Table caption={w.title} cols={w.cols} rows={rows.value.map(r=>({key:r.enquiryId,cells:[
    <span key="r"><b>{r.requestNo}</b><small className={css.sub}>{r.unitCode} · {staff.find(r.reportedBy)?.displayName??w.unknown} · {when(r.reportedAt)}</small></span>,
    <span key="i">{r.title??r.sku??"—"}<small className={css.sub}>{[r.lot,r.bin].filter(Boolean).join(" · ")||"—"}</small></span>,
    <span key="m">{w.missing(r.quantityMissing)}<small className={css.sub}>{w.off}</small></span>,
    <span key="y">{r.reason}{r.finding&&<small className={css.sub}>{r.finding}</small>}</span>,
    <OfficeTag key="s" tone={r.state==="OPEN"?"waiting":"idle"}>{w.state[r.state]}</OfficeTag>,
    r.state==="CLOSED"?null:r.ownDecisionAllowed!==true&&!!me&&r.reportedBy.toLowerCase()===me.toLowerCase()?<small key="a" className={css.sub}>{w.own}</small>:open===r.enquiryId
     ?<span key="a" className={css.fields}><label>{w.found}<input className={css.select} value={found} maxLength={500} onChange={e=>setFound(e.target.value)}/></label>
       <button type="button" className={cx("button-primary",css.rowBtn)} disabled={busy!==null||found.trim().length<5} onClick={()=>close(r)}><Check aria-hidden="true"/>{w.save}</button>
       <button type="button" className={cx("button-secondary",css.rowBtn)} onClick={()=>{setOpen(null);setFound("");}}>{w.cancel}</button></span>
     :<button key="a" type="button" className={cx("button-primary",css.rowBtn)} onClick={()=>{setOpen(r.enquiryId);setFound("");}}><Check aria-hidden="true"/>{w.close}</button>,
   ]}))}/>}
 </Card>;
}
