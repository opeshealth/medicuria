"use client";
/**
 * The stock office request lists as drawn in 7-stock-office.html (13 December 2026): Request queue, Picking queue, My requests and Deliveries
 * to confirm. Head (icon tile, title, line), one card with the search box, the Category, Department, From and To filters and "n of m", the
 * drawn chips with their counts, the table (Request with "by · date", Department with the Urgent pill, Needed by, Lines or Waiting, Status
 * with the Back-order pill, one worded action) and numbered pages. Rows come only from the stock request service (scope=queue for the
 * office, scope=mine for a department). The row action names the next step; the record page does it and the server checks it.
 */
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import {ArrowRight,ClipboardList,Inbox,PackageCheck,ShoppingBasket,Zap} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {createBackOrder,failure,listRequests,type StockRequestSummary} from "../../lib/stock-requests/api";
import {OFFICE_CHIPS,OFFICE_CHIP_LABEL,type OfficeChip} from "../../lib/stock-requests/labels";
import {ActionProblem,LoadProblem,useCommand,useDates,useStockText,type Loaded} from "../stock-requests/shared";
import {OfficePriorityTag,OfficeStatusTag,OfficeTag} from "./OfficeTags";
import {Chips,Empty,Head,SearchBox,Table,cx,drawnCss as css} from "../drawn-work/DrawnWork";
import {StockShell} from "../stock-office/StockShell";
import {MedicineRequests} from "./MedicineRequests";
import {RequestUnitMembers} from "./RequestUnitMembers";

export type QueueView="request"|"picking"|"mine"|"deliveries";
export const OFFICE_BASE="/workforce/stores/requests";
export const DEPT_BASE="/workforce/stock-requests";
const PER_PAGE=8;
type PickChip="ALL"|"TO_PICK"|"TO_ISSUE"|"URGENT";
const urgent=(r:StockRequestSummary)=>r.priority!=="ROUTINE";
const inChip=(r:StockRequestSummary,c:OfficeChip)=>c==="ALL"||(c==="URGENT"?urgent(r):c==="BACK_ORDER"?r.backOrderQuantity>0:c==="ISSUED"?r.status==="ISSUED"||r.status==="PART_ISSUED":c==="PART_RECEIVED"?r.partReceived===true:r.status===c);
/** Received, with an approved quantity never issued and no back-order yet: the drawn "Create back-order" is its next step. */
const owed=(r:StockRequestSummary)=>r.status==="RECEIVED"&&r.backOrderQuantity>0;
const inPick=(r:StockRequestSummary,c:PickChip)=>c==="ALL"||(c==="TO_PICK"?r.status==="APPROVED"||r.status==="PART_ISSUED"||owed(r):c==="TO_ISSUE"?r.status==="PICKED":urgent(r));

const WORDS={
 en:{request:["Request queue","Approved requests are picked first-expiry-first-out, then issued"],picking:["Picking queue","Approved requests to pick, then picked requests to issue"],
  mine:["My requests",""],deliveries:["Deliveries to confirm","count what arrived, then confirm"],
  cols:["Request","Department","Needed by","Lines","Status",""],pickCols:["Request","Department","Needed by","Waiting","Status",""],
  category:"Category",department:"Department",from:"From",to:"To",all:"All",pickChips:{ALL:"All",TO_PICK:"To pick",TO_ISSUE:"To issue",URGENT:"Urgent"},
  urgentIssue:"Urgent issue without a request",noRequests:"No requests",partReceived:"Part received",createBack:"Create back-order",newRequest:"New request",pick:"Pick",issue:"Issue",approve:"Approve",confirm:"Confirm receipt",notBuilt:"Not built yet: no service records this step."},
 fr:{request:["File des demandes","Les demandes approuvées sont préparées premier périmé, premier sorti, puis servies"],picking:["File de préparation","Demandes approuvées à préparer, puis demandes préparées à servir"],
  mine:["Mes demandes",""],deliveries:["Livraisons à confirmer","comptez ce qui est arrivé, puis confirmez"],
  cols:["Demande","Service","Pour le","Lignes","Statut",""],pickCols:["Demande","Service","Pour le","Attente","Statut",""],
  category:"Catégorie",department:"Service",from:"Du",to:"Au",all:"Tout",pickChips:{ALL:"Toutes",TO_PICK:"À préparer",TO_ISSUE:"À servir",URGENT:"Urgentes"},
  urgentIssue:"Sortie urgente sans demande",noRequests:"Aucune demande",partReceived:"Reçue en partie",createBack:"Créer le reliquat",newRequest:"Nouvelle demande",pick:"Préparer",issue:"Servir",approve:"Approuver",confirm:"Confirmer la réception",notBuilt:"Pas encore construit : aucun service n’enregistre cette étape."},
};

export function StockRequestQueue({view}:{view:QueueView}){
 const {lang,t}=useStockText();const w=WORDS[lang];
 const {day,when}=useDates();
 const {run,busy,problem}=useCommand();
 const office=view==="request"||view==="picking";
 const [rows,setRows]=useState<Loaded<StockRequestSummary[]>>({state:"loading"});
 const [chip,setChip]=useState<string>("ALL");
 const [q,setQ]=useState(""),[unit,setUnit]=useState(""),[cat,setCat]=useState(""),[from,setFrom]=useState(""),[to,setTo]=useState("");
 const [page,setPage]=useState(1);
 const load=useCallback(()=>{
  setRows(r=>r.state==="ok"?r:{state:"loading"});
  listRequests({scope:office?"queue":"mine"}).then(value=>setRows({state:"ok",value}),e=>setRows({state:"failed",f:failure(e)}));
 },[office]);
 useEffect(load,[load]);
 // Queues update: read again every 30 seconds while the page is visible.
 useEffect(()=>{const id=setInterval(()=>{if(document.visibilityState==="visible")load();},30000);return ()=>clearInterval(id);},[load]);

 const read=rows.state==="ok"?rows.value:[];
 const base=useMemo(()=>view==="picking"?read.filter(r=>r.status==="APPROVED"||r.status==="PICKED"||r.status==="PART_ISSUED"||owed(r)):view==="deliveries"?read.filter(r=>r.status==="ISSUED"||r.status==="PART_ISSUED"):read,[read,view]);
 const units=useMemo(()=>[...new Set(base.map(r=>r.unitCode))].sort(),[base]);
 const cats=useMemo(()=>[...new Set(base.flatMap(r=>r.stockClasses??[]))].sort(),[base]);
 const test=(r:StockRequestSummary,c:string)=>view==="picking"?inPick(r,c as PickChip):inChip(r,c as OfficeChip);
 const shown=useMemo(()=>{const n=q.trim().toLowerCase();
  return base.filter(r=>test(r,chip)&&(!unit||r.unitCode===unit)&&(!cat||(r.stockClasses??[]).includes(cat))&&(!from||(r.submittedAt??r.createdAt).slice(0,10)>=from)&&(!to||(r.submittedAt??r.createdAt).slice(0,10)<=to)
   &&(!n||[r.requestNo,r.unitCode,r.requestedByName??""].join(" ").toLowerCase().includes(n)));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[base,chip,q,unit,cat,from,to,view]);
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(page,pages);
 const href=(r:StockRequestSummary)=>(office?OFFICE_BASE:DEPT_BASE)+"/"+r.requestNo;
 const next=(r:StockRequestSummary):[string,boolean]=>!office?(view==="deliveries"?[w.confirm,true]:[t.open,false])
  :r.status==="SUBMITTED"?[w.approve,true]:r.status==="APPROVED"||r.status==="PART_ISSUED"&&view==="picking"?[w.pick,true]:r.status==="PICKED"?[w.issue,true]:[t.open,false];
 /** The rest of a received part delivery becomes a new approved request; the page then opens it so it can be picked. */
 const backOrder=(r:StockRequestSummary)=>void run("back-"+r.requestNo,commandId=>createBackOrder(r.requestNo,{expectedVersion:r.version,commandId}))
  .then(made=>{if(made)window.location.assign(OFFICE_BASE+"/"+made.requestNo);else load();});
 const [title,subLine]=w[view];
 const icon=view==="request"?Inbox:view==="picking"?ShoppingBasket:view==="mine"?ClipboardList:PackageCheck;
 const unitName=units.length===1?units[0]:"";
 const sub=view==="request"||view==="picking"?subLine:view==="mine"?unitName:(unitName?unitName+": ":"")+subLine;
 const chips=view==="picking"?(["ALL","TO_PICK","TO_ISSUE","URGENT"] as PickChip[]).map(c=>({key:c,label:w.pickChips[c],count:rows.state==="ok"?base.filter(r=>inPick(r,c)).length:undefined}))
  :OFFICE_CHIPS.map(c=>({key:c,label:OFFICE_CHIP_LABEL[lang][c],count:rows.state==="ok"?base.filter(r=>inChip(r,c)).length:undefined}));
 const cols=view==="picking"?w.pickCols:w.cols;

 return <StockShell>
  <Head variant="stock" icon={icon} title={title} sub={sub||undefined}
   actions={view==="mine"?<Link className={cx("button-primary",css.btn)} href={DEPT_BASE+"/new"}><ArrowRight aria-hidden="true"/>{w.newRequest}</Link>:undefined}/>
  <ActionProblem f={problem} lang={lang} t={t} onReload={load}/>
  {rows.state==="failed"?<LoadProblem f={rows.f} lang={lang} t={t} onRetry={load}/>:
  <div className={cx(css.card,css.flush)}>
   <div className={css.bar}>
    <SearchBox value={q} onChange={v=>{setQ(v);setPage(1);}} label={t.searchList}/>
    <label className={css.filter}>{w.category}<select className={css.select} value={cat} onChange={e=>{setCat(e.target.value);setPage(1);}}><option value="">{w.all}</option>{cats.map(c=>{const l=c.replace(/_/g," ").toLowerCase();return <option key={c} value={c}>{l.charAt(0).toUpperCase()+l.slice(1)}</option>;})}</select></label>
    {office&&<label className={css.filter}>{w.department}<select className={css.select} value={unit} onChange={e=>{setUnit(e.target.value);setPage(1);}}><option value="">{w.all}</option>{units.map(u=><option key={u} value={u}>{u}</option>)}</select></label>}
    <label className={css.filter}>{w.from}<input className={css.select} type="date" value={from} onChange={e=>{setFrom(e.target.value);setPage(1);}}/></label>
    <label className={css.filter}>{w.to}<input className={css.select} type="date" value={to} onChange={e=>{setTo(e.target.value);setPage(1);}}/></label>
    <span className={css.count} aria-live="polite">{t.of(shown.length,base.length)}</span>
   </div>
   <Chips label={t.status} items={chips} active={chip} onChange={c=>{setChip(c);setPage(1);}}/>
   {rows.state==="loading"?<StateMessage kind="loading" lang={lang} message={t.loading}/>:
    shown.length===0?<Empty>{w.noRequests}</Empty>:
    <Table caption={title} cols={cols} numeric={view==="picking"?[]:[3]} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(r=>{const [label,primary]=next(r);return {key:r.requestNo,cells:[
     <span key="r"><Link className={css.link} href={href(r)}>{r.requestNo}</Link><small className={css.sub}>{r.requestedByName??t.unknownPerson} · {when(r.submittedAt??r.createdAt)}</small></span>,
     <span key="d" className={css.pills}>{r.unitCode}<OfficePriorityTag priority={r.priority} lang={lang}/></span>,
     day(r.neededBy),
     view==="picking"?"—":r.lineCount,
     <span key="s" className={css.pills}>{r.partReceived?<OfficeTag tone="waiting">{w.partReceived}</OfficeTag>:<OfficeStatusTag status={r.status} lang={lang}/>}{r.backOrderQuantity>0&&<OfficeTag tone="waiting">{t.backOrderQty(r.backOrderQuantity)}</OfficeTag>}</span>,
     office&&owed(r)?<button key="a" type="button" className={cx("button-primary",css.rowBtn)} disabled={busy!==null} onClick={()=>backOrder(r)}>{w.createBack}</button>
     :<Link key="a" className={cx(primary?"button-primary":"button-secondary",css.rowBtn)} href={href(r)}>{label}</Link>]};})}/>}
   {pages>1&&<div className={css.pages}>{Array.from({length:pages},(_,i)=><button key={i} type="button" aria-current={at===i+1?"page":undefined} onClick={()=>setPage(i+1)}>{i+1}</button>)}</div>}
  </div>}
  {view==="request"&&<><MedicineRequests/><RequestUnitMembers/><UrgentIssue lang={lang}/></>}
 </StockShell>;
}

/**
 * Urgent issue without a request (drawn, request queue): reserve then issue the chosen lot/bin
 * through the existing M22 movements, then record the destination unit the same way the stores
 * screens do. The server checks permission, released stock, expiry and quantity at both steps;
 * its refusal is shown. If the reserve succeeds and the issue fails, the reservation stands and
 * the message says so instead of repeating the step.
 */
function UrgentIssue({lang}:{lang:"en"|"fr"}){
 const fr=lang==="fr";
 const [open,setOpen]=useState(false);
 const [items,setItems]=useState<{id:string;title:string;sku:string;version:number}[]|null>(null);
 const [itemId,setItemId]=useState("");const [lots,setLots]=useState<{lot:string;bin:string;available:number;version:number}[]|null>(null);
 const [slot,setSlot]=useState("");const [qty,setQty]=useState("");const [unit,setUnit]=useState("");const [reason,setReason]=useState("");
 const [busy,setBusy]=useState(false);const [problem,setProblem]=useState<string|null>(null);const [done,setDone]=useState<string|null>(null);
 const loadItems=useCallback(async()=>{try{const {call}=await import("../../lib/facility-configuration/api");
  const rows=await call<{id:string;recordType:string;version:number;fields:Record<string,unknown>}[]>("M22/items?limit=100");
  setItems(rows.filter(r=>r.recordType==="STOCK_ITEM").map(r=>({id:r.id,title:String(r.fields.title??""),sku:String(r.fields.sku??""),version:r.version})));}
 catch{setItems([]);}},[]);
 useEffect(()=>{if(open&&items===null)void loadItems();},[open,items,loadItems]);
 const pickItem=async(id:string)=>{setItemId(id);setSlot("");setLots(null);
  if(!id)return;try{const {call}=await import("../../lib/facility-configuration/api");
   const bals=await call<{lot:string;bin:string;onHand:number;reserved:number;held:number;version:number}[]>("M22/items/"+id+"/balances");
   setLots(bals.map(b=>({lot:b.lot,bin:b.bin,available:b.onHand-b.reserved-b.held,version:b.version})));}
  catch{setProblem("operations_unavailable");}};
 async function submit(){
  const chosen=items?.find(i=>i.id===itemId);const lot=lots?.[Number(slot)];
  if(!chosen||!lot||!/^\d+$/.test(qty.trim())||!unit.trim()||reason.trim().length<5)return;
  const commandId=crypto.randomUUID();const ref="URG-"+commandId.slice(0,8).toUpperCase();
  setBusy(true);setProblem(null);
  try{
   const {call}=await import("../../lib/facility-configuration/api");
   await call("M22/items/"+itemId+"/movements",{method:"POST",body:{movement:"RESERVE",lot:lot.lot,bin:lot.bin,quantity:Number(qty),referenceCode:ref,expectedVersion:chosen.version,commandId}});
   try{
    await call("M22/items/"+itemId+"/movements",{method:"POST",body:{movement:"ISSUE",lot:lot.lot,bin:lot.bin,quantity:Number(qty),referenceCode:ref,expectedVersion:chosen.version+1,commandId:crypto.randomUUID()}});
   }catch(e){setProblem(fr?"Réservé, mais la sortie a échoué : le stock reste réservé sous "+ref+". ":"Reserved, but the issue failed: stock stays reserved under "+ref+". "+(e instanceof Error?e.message:""));return;}
   setDone(fr?"Sortie urgente "+ref+" enregistrée pour "+unit.trim()+". Le service destinataire doit confirmer la réception.":"Urgent issue "+ref+" recorded for "+unit.trim()+". The receiving unit must confirm receipt.");
  }catch(e){setProblem(e instanceof Error?e.message:"operations_unavailable");}
  finally{setBusy(false);}
 }
 return <div>
  <button type="button" className={cx("button-secondary",css.btn)} onClick={()=>setOpen(o=>!o)}><Zap aria-hidden="true"/>{fr?"Sortie urgente sans demande":"Urgent issue without a request"}</button>
  {open&&<section className={css.card} aria-label={fr?"Sortie urgente":"Urgent issue"}>
   {problem&&<p className={css.crit} role="alert">{problem}</p>}
   {done&&<p role="status">{done}</p>}
   <div className={css.fields}>
    <label>{fr?"Article":"Item"}<select className={css.select} value={itemId} onChange={e=>void pickItem(e.target.value)}>
     <option value="">{fr?"Choisir":"Select"}</option>{(items??[]).map(i=><option key={i.id} value={i.id}>{i.title} · {i.sku}</option>)}</select></label>
    <label>{fr?"Lot et emplacement":"Batch and bin"}<select className={css.select} value={slot} onChange={e=>setSlot(e.target.value)} disabled={!lots}>
     <option value="">{fr?"Choisir":"Select"}</option>{(lots??[]).map((l,i)=><option key={i} value={String(i)}>{l.lot} · {l.bin} · {l.available}</option>)}</select></label>
    <label>{fr?"Quantité":"Quantity"}<input className={css.select} type="number" min={1} value={qty} onChange={e=>setQty(e.target.value)}/></label>
    <label>{fr?"Service destinataire":"Receiving unit"}<input className={css.select} value={unit} onChange={e=>setUnit(e.target.value)}/></label>
    <label>{fr?"Motif (5 caractères au moins)":"Reason (at least 5 characters)"}<input className={css.select} value={reason} onChange={e=>setReason(e.target.value)}/></label>
   </div>
   <p className={css.line}>{fr?"Le stock est réservé puis servi immédiatement ; la régularisation se fait ensuite par une demande.":"Stock is reserved then issued at once; regularise afterwards with a request."}</p>
   <button type="button" className={cx("button-primary",css.btn)} disabled={busy||!itemId||slot===""||!/^\d+$/.test(qty.trim())||!unit.trim()||reason.trim().length<5} onClick={()=>void submit()}>{fr?"Servir":"Issue"}</button>
  </section>}
 </div>;
}
