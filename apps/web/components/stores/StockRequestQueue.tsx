"use client";
/**
 * The stock office request lists as drawn in 7-stock-office.html (13 December 2026): Request queue, Picking queue, My requests and Deliveries
 * to confirm. Head (icon tile, title, line), one card with the search box, the Category, Department, From and To filters and "n of m", the
 * drawn chips with their counts, the table (Request with "by · date", Department with the Urgent pill, Needed by, Lines or Waiting, Status
 * with the Back-order pill, one worded action with its icon) and the drawn page buttons. Rows come only from the stock request service (scope=queue for the
 * office, scope=mine for a department). The row action names the next step; the record page does it and the server checks it.
 */
import {DateInput} from "../ui/DateInput";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {ArrowRight,Check,CheckCheck,CirclePlus,ClipboardList,Inbox,PackageCheck,Repeat,ShoppingBasket,Truck,X,Zap,type LucideIcon} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {getRequestUnits,OperationsError,createBackOrder,failure,getUnitDirectory,listRequests,newCommandId,type StockRequestSummary,type UnitDirectoryEntry} from "../../lib/stock-requests/api";
import {call} from "../../lib/facility-configuration/api";
import {listRows} from "../stock-office/stock-lists";
import {facilityDayOf,facilityToday,useFacilityProfile} from "../../lib/facility-profile";
import {OFFICE_CHIPS,OFFICE_CHIP_LABEL,OFFICE_STATUS,officeRefusal,type OfficeChip} from "../../lib/stock-requests/labels";
import {NoUnit,ActionProblem,LoadProblem,useCommand,useDates,useStockText,type Loaded} from "../stock-requests/shared";
import {OfficePriorityTag,OfficeStatusTag,OfficeTag} from "./OfficeTags";
import {Chips,Empty,Head,SearchBox,Table,cx,drawnCss as css} from "../drawn-work/DrawnWork";
import {DrawnDialog} from "../drawn-work/DrawnKit";
import {useCapabilities} from "../ui/ActionButton";
import {StockShell} from "../stock-office/StockShell";
import {StockListPreview} from "../stock-office/StockHeadActions";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {stepHref} from "../stock-office/open-step";
import {staleWords} from "../stock-office/stock-start";
import {StockPager,daysWaiting,daysWords,linesWords,stockClassName,useStockSwitch,useStockUnitNames} from "../stock-office/StockOfficeShared";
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
  urgentIssue:"Urgent or after-hours issue",noRequests:"No requests",partReceived:"Part received",createBack:"Create back-order",newRequest:"New request",pick:"Pick",issue:"Issue",approve:"Approve",confirm:"Confirm receipt",notBuilt:"Not available yet: no service records this step."},
 fr:{request:["File des demandes","Les demandes approuvées sont prélevées au premier périmé, puis sorties"],picking:["File de prélèvement","Demandes approuvées à préparer, puis demandes préparées à servir"],
  mine:["Mes demandes",""],deliveries:["Livraisons à confirmer","comptez ce qui est arrivé, puis confirmez"],
  cols:["Demande","Département","Requis pour le","Lignes","État",""],pickCols:["Demande","Département","Requis pour le","Attente","État",""],
  category:"Catégorie",department:"Département",from:"De",to:"Au",all:"Tout",pickChips:{ALL:"Tout",TO_PICK:"À prélever",TO_ISSUE:"À sortir",URGENT:"Urgent"},
  urgentIssue:"Sortie urgente ou hors heures",noRequests:"Aucune demande",partReceived:"Reçue en partie",createBack:"Créer le reliquat",newRequest:"Nouvelle demande",pick:"Prélever",issue:"Sortie",approve:"Approuver",confirm:"Confirmer la réception",notBuilt:"Pas encore disponible : aucun service n’enregistre cette étape."},
};

/** Requests of the wards, as the store or the ward sees them. */
export function StockRequestQueue({view}:{view:QueueView}){
 const {lang,t}=useStockText();const w=WORDS[lang];
 const {day,when}=useDates();
 const {run,busy,problem}=useCommand();
 const office=view==="request"||view==="picking";
 const unitLabel=useStockUnitNames(office,lang);
 // A department page needs a department: none given yet shows who can give one, and no button that cannot work.
 const [ownUnits,setOwnUnits]=useState<number|null>(null);
 const loadUnits=useCallback(()=>{if(!office)getRequestUnits().then(v=>setOwnUnits(v.length),()=>setOwnUnits(null));},[office]);
 useEffect(loadUnits,[loadUnits]);
 // The hospital setting "Head of department approves requests" (request_head_approval_required) adds the "Head approval" chip.
 const headApproval=useStockSwitch("request_head_approval_required");
 const [rows,setRows]=useState<Loaded<StockRequestSummary[]>>({state:"loading"});
 const [chip,setChip]=useState<string>("ALL");
 const [q,setQ]=useState(""),[unit,setUnit]=useState(""),[cat,setCat]=useState(""),[from,setFrom]=useState(""),[to,setTo]=useState("");
 const [page,setPage]=useState(1);
 const [older,setOlder]=useState(false);
 const load=useCallback((again=false)=>{
  setRows(r=>r.state==="ok"?r:{state:"loading"});
  listRequests({scope:office?"queue":"mine"}).then(value=>{setRows({state:"ok",value});setOlder(false);},e=>{const f=failure(e),keep=again===true&&f.kind==="unavailable";
   // A later reading that did not come through leaves the list as it was, and the page says so.
   setOlder(keep);setRows(o=>keep&&o.state==="ok"?o:{state:"failed",f});});
 },[office]);
 useEffect(()=>load(),[load]);
 // Queues update: read again every 30 seconds while the page is visible.
 useEffect(()=>{const id=setInterval(()=>{if(document.visibilityState==="visible")load(true);},30000);return ()=>clearInterval(id);},[load]);

 // The service sends no names: who asked comes from the staff directory, for the list and for its search.
 const staff=useStaffDirectory();
 // Approving belongs to the stores supervisor: the row of anybody else opens the record, which says whom it waits for.
 const mayApprove=useCapabilities("operations",office?["m22:approve"]:[]).can("m22:approve")!==false;
 const read=useMemo(()=>rows.state==="ok"?rows.value.map(r=>({...r,requestedByName:r.requestedByName??staff.find(r.requestedBy)?.displayName??null})):[],[rows,staff.entries]);
 const base=useMemo(()=>view==="picking"?read.filter(r=>r.status==="APPROVED"||r.status==="PICKED"||r.status==="PART_ISSUED"||owed(r)):view==="deliveries"?read.filter(r=>r.status==="ISSUED"||r.status==="PART_ISSUED"):read,[read,view]);
 const units=useMemo(()=>[...new Set(base.map(r=>r.unitCode))].sort(),[base]);
 const cats=useMemo(()=>[...new Set(base.flatMap(r=>r.stockClasses??[]))].sort(),[base]);
 const test=(r:StockRequestSummary,c:string)=>c==="HEAD_APPROVAL"?r.status==="HEAD_APPROVAL":view==="picking"?inPick(r,c as PickChip):inChip(r,c as OfficeChip);
 // The two dates of the filter are days of the hospital.
 const zone=useFacilityProfile().timeZone;
 const dayOf=(r:StockRequestSummary)=>{const x=r.submittedAt??r.createdAt;return facilityDayOf(x)??x.slice(0,10);};
 const shown=useMemo(()=>{const n=q.trim().toLowerCase();
  return base.filter(r=>test(r,chip)&&(!unit||r.unitCode===unit)&&(!cat||(r.stockClasses??[]).includes(cat))&&(!from||dayOf(r)>=from)&&(!to||dayOf(r)<=to)
   &&(!n||[r.requestNo,r.unitCode,r.requestedByName??""].join(" ").toLowerCase().includes(n)||unitLabel(r.unitCode).toLowerCase().includes(n)));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[base,chip,q,unit,cat,from,to,view,unitLabel,zone]);
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(page,pages);
 const href=(r:StockRequestSummary)=>(office?OFFICE_BASE:DEPT_BASE)+"/"+r.requestNo;
 // A row button that names a step opens the form of that step; "Open" and the request number show the record.
 // The drawn icon of each row button: check, basket, truck, double check, arrow.
 const next=(r:StockRequestSummary):[string,boolean,LucideIcon]=>!office?(view==="deliveries"?[w.confirm,true,CheckCheck]:[t.open,false,ArrowRight])
  :r.status==="SUBMITTED"?(mayApprove?[w.approve,true,Check]:[t.open,false,ArrowRight]):r.status==="APPROVED"||r.status==="PART_ISSUED"&&view==="picking"?[w.pick,true,ShoppingBasket]:r.status==="PICKED"?[w.issue,true,Truck]:[t.open,false,ArrowRight];
 const waited=(r:StockRequestSummary)=>{const n=daysWaiting(r.submittedAt??r.createdAt);return n===null?"—":daysWords(n,lang);};
 /** The rest of a received part delivery becomes a new approved request; the page then opens it so it can be picked. */
 const backOrder=(r:StockRequestSummary)=>void run("back-"+r.requestNo,commandId=>createBackOrder(r.requestNo,{expectedVersion:r.version,commandId}))
  .then(made=>{if(made)window.location.assign(stepHref(OFFICE_BASE+"/"+made.requestNo,"next"));else load();});
 const [title,subLine]=w[view];
 const icon=view==="request"?Inbox:view==="picking"?ShoppingBasket:view==="mine"?ClipboardList:PackageCheck;
 const unitName=units.length===1?unitLabel(units[0]):"";
 const sub=view==="request"||view==="picking"?subLine:view==="mine"?unitName:(unitName?unitName+": ":"")+subLine;
 const chips=view==="picking"?(["ALL","TO_PICK","TO_ISSUE","URGENT"] as PickChip[]).map(c=>({key:c,label:w.pickChips[c],count:rows.state==="ok"?base.filter(r=>inPick(r,c)).length:undefined}))
  :OFFICE_CHIPS.map(c=>({key:c as string,label:OFFICE_CHIP_LABEL[lang][c],count:rows.state==="ok"?base.filter(r=>inChip(r,c)).length:undefined}))
   // After "Draft", as the status it follows; also when the setting was switched off while a request still waits for its head of department.
   .flatMap(c=>c.key==="DRAFT"&&(headApproval||base.some(r=>r.status==="HEAD_APPROVAL"))
    ?[c,{key:"HEAD_APPROVAL",label:OFFICE_STATUS[lang].HEAD_APPROVAL,count:rows.state==="ok"?base.filter(r=>r.status==="HEAD_APPROVAL").length:undefined}]:[c]);
 const cols=view==="picking"?w.pickCols:w.cols;

 const printed=<StockListPreview label={lang==="fr"?"Imprimer la liste":"Print list"} title={title} lang={lang} cols={cols.filter(c=>c!=="")} rows={shown.map(r=>({key:r.requestNo,cells:[
  <span key="r"><b>{r.requestNo}</b><small>{view==="picking"?linesWords(r.lineCount,lang)+" · ":""}{r.requestedByName??t.unknownPerson} · {when(r.submittedAt??r.createdAt)}</small></span>,
  <span key="d">{unitLabel(r.unitCode)} <OfficePriorityTag priority={r.priority} lang={lang}/></span>,day(r.neededBy),view==="picking"?waited(r):r.lineCount,
  <span key="s">{r.partReceived?w.partReceived:OFFICE_STATUS[lang][r.status]}{r.backOrderQuantity>0&&<small>{t.backOrderQty(r.backOrderQuantity)}</small>}</span>]}))}/>;
 return <StockShell>
  <Head variant="stock" icon={icon} title={title} sub={sub||undefined}
   actions={<>{view==="mine"?ownUnits!==0&&<Link className={cx("button-primary",css.btn)} href={DEPT_BASE+"/new"}><CirclePlus aria-hidden="true"/>{w.newRequest}</Link>:view==="request"?<UrgentIssue lang={lang}/>:undefined}{printed}</>}/>
  <ActionProblem f={problem} lang={lang} t={t} onReload={load}/>
  {!office&&ownUnits===0?<NoUnit lang={lang} t={t} onRetry={()=>{loadUnits();load();}}/>:rows.state==="failed"?<LoadProblem f={rows.f} lang={lang} t={t} onRetry={load}/>:
  <div className={cx(css.card,css.flush)}>
   {older&&<p className={css.line} role="status">{staleWords(lang==="fr")}</p>}
   <div className={css.bar}>
    <SearchBox value={q} onChange={v=>{setQ(v);setPage(1);}} label={t.searchList}/>
    <label className={css.filter}>{w.category}<select className={css.select} value={cat} onChange={e=>{setCat(e.target.value);setPage(1);}}><option value="">{w.all}</option>{cats.map(c=><option key={c} value={c}>{stockClassName(c,lang)}</option>)}</select></label>
    {office&&<label className={css.filter}>{w.department}<select className={css.select} value={unit} onChange={e=>{setUnit(e.target.value);setPage(1);}}><option value="">{w.all}</option>{units.map(u=><option key={u} value={u}>{unitLabel(u)}</option>)}</select></label>}
    <label className={css.filter}>{w.from}<DateInput className={css.select} type="date" value={from} onChange={e=>{setFrom(e.target.value);setPage(1);}}/></label>
    <label className={css.filter}>{w.to}<DateInput className={css.select} type="date" value={to} onChange={e=>{setTo(e.target.value);setPage(1);}}/></label>
    <span className={css.count} aria-live="polite">{t.of(shown.length,base.length)}</span>
   </div>
   <Chips label={t.status} items={chips} active={chip} onChange={c=>{setChip(c);setPage(1);}}/>
   {rows.state==="loading"?<StateMessage kind="loading" lang={lang} message={t.loading}/>:
    shown.length===0?<Empty>{w.noRequests}</Empty>:
    <Table caption={title} cols={cols} numeric={view==="picking"?[]:[3]} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(r=>{const [label,primary,StepIcon]=next(r);return {key:r.requestNo,cells:[
     <span key="r"><Link className={css.link} href={href(r)}>{r.requestNo}</Link><small className={css.sub}>{view==="picking"?linesWords(r.lineCount,lang)+" · ":""}{r.requestedByName??t.unknownPerson} · {when(r.submittedAt??r.createdAt)}</small></span>,
     <span key="d" className={css.pills}>{unitLabel(r.unitCode)}<OfficePriorityTag priority={r.priority} lang={lang}/></span>,
     day(r.neededBy),
     view==="picking"?waited(r):r.lineCount,
     <span key="s" className={css.pills}>{r.partReceived?<OfficeTag tone="waiting">{w.partReceived}</OfficeTag>:<OfficeStatusTag status={r.status} lang={lang}/>}{r.backOrderQuantity>0&&<OfficeTag tone="waiting">{t.backOrderQty(r.backOrderQuantity)}</OfficeTag>}</span>,
     office&&owed(r)?<button key="a" type="button" className={cx("button-primary",css.rowBtn)} disabled={busy!==null} onClick={()=>backOrder(r)}><Repeat aria-hidden="true"/>{w.createBack}</button>
     :<Link key="a" className={cx(primary?"button-primary":"button-secondary",css.rowBtn)} href={primary?stepHref(href(r),"next"):href(r)}><StepIcon aria-hidden="true"/>{label}</Link>]};})}/>}
   <StockPager page={at} pages={pages} onPage={setPage} lang={lang}/>
  </div>}
  {view==="request"&&<><MedicineRequests/><RequestUnitMembers/></>}
 </StockShell>;
}

/** Command ids of one urgent issue: kept while its inputs stay the same, so a retry after a lost reply never moves the stock twice. */
type UrgentIds={key:string;version:number;ref:string;reserve:string;issue:string;custody:string;form:string};
type UrgentLot={lot:string;bin:string;available:number;expiryDate:string|null};
/**
 * The drawn "Urgent or after-hours issue": stock leaves at once and the stores manager regularises it afterwards. The steps are the existing
 * ones, in order: reserve and issue the batch (M22 stock movements), record which department has it and who collected it (custody), then the
 * urgent issue form with its reason, which waits for a second person. The batch that expires first is offered (a batch marked "use first"
 * before it); expired batches and controlled items are never offered. The server checks permission, released stock, expiry and quantity at
 * every step; its refusal is shown. A step that failed is finished by pressing the button again, it is never repeated.
 */
export function UrgentIssue({lang,onDone}:{lang:"en"|"fr";onDone?:()=>void}){
 const [open,setOpen]=useState(false);const w=WORDS[lang];
 return <><button type="button" className={cx("button-secondary",css.btn)} onClick={()=>setOpen(true)}><Zap aria-hidden="true"/>{w.urgentIssue}</button>
  {open&&<UrgentIssueDialog lang={lang} onClose={()=>{setOpen(false);onDone?.();}}/>}</>;
}
/**
 * Issues an item at once without a request: reserve, issue, name the receiving unit, then record it. Each step has its own command id, so a repeat
 * goes on at the step that failed.
 */
function UrgentIssueDialog({lang,onClose}:{lang:"en"|"fr";onClose:()=>void}){
 const fr=lang==="fr";const {day}=useDates();
 const [units,setUnits]=useState<UnitDirectoryEntry[]|null>(null);
 const [items,setItems]=useState<{id:string;title:string;sku:string;available:number}[]|null>(null);
 const [itemId,setItemId]=useState("");const [lots,setLots]=useState<UrgentLot[]|null>(null);
 const [slot,setSlot]=useState("");const [qty,setQty]=useState("");const [unit,setUnit]=useState("");const [who,setWho]=useState("");const [reason,setReason]=useState("");
 const [busy,setBusy]=useState(false);const [problem,setProblem]=useState<string|null>(null);const [done,setDone]=useState<string|null>(null);
 /** 0 nothing moved, 1 reserved, 2 issued, 3 custody recorded. From 1 on the inputs are locked: the same issue is finished, not a new one. */
 const [stage,setStage]=useState(0);const ids=useRef<UrgentIds|null>(null);
 useEffect(()=>{let live=true;
  getUnitDirectory().then(v=>{if(live)setUnits(v);},()=>{if(live)setUnits([]);});
  listRows("M22/stores/office/items-overview?limit=100").then(rows=>{if(live)setItems(rows.filter(r=>String(r.controlled)!=="true"&&Number(r.available??0)>0)
   .map(r=>({id:String(r.itemId??""),title:String(r.title??""),sku:String(r.sku??""),available:Number(r.available)})));},()=>{if(live){setItems([]);setProblem("operations_unavailable");}});
  return()=>{live=false;};},[]);
 const pickItem=async(id:string)=>{setItemId(id);setSlot("");setLots(null);setProblem(null);
  const item=items?.find(i=>i.id===id);if(!item)return;
  try{const rows=await call<Record<string,unknown>[]>("M22/stores/office/barcode?code="+encodeURIComponent(item.sku));const today=facilityToday();
   const usable=rows.filter(r=>String(r.itemId)===id&&r.lot&&r.bin&&Number(r.available??0)>0&&(!r.expiryDate||String(r.expiryDate)>=today))
    .map(r=>({lot:String(r.lot),bin:String(r.bin),available:Number(r.available),expiryDate:r.expiryDate?String(r.expiryDate):null}))
    .sort((a,b)=>(a.expiryDate??"9999").localeCompare(b.expiryDate??"9999"));
   setLots(usable);setSlot(usable.length?"0":"");
  }catch(e){setProblem(e instanceof OperationsError?e.message:"operations_unavailable");}};
 const lot=slot===""?undefined:lots?.[Number(slot)];const amount=/^\d+$/.test(qty.trim())?Number(qty):0;
 const tooMany=!!lot&&amount>lot.available;
 const ready=!!itemId&&!!lot&&amount>0&&!tooMany&&!!unit&&!!who.trim()&&!!reason.trim();
 async function submit(){
  if(!ready||!lot||busy)return;
  setBusy(true);setProblem(null);
  try{
   const key=[itemId,lot.lot,lot.bin,amount,unit,who.trim(),reason.trim()].join("|");
   if(!ids.current||ids.current.key!==key){
    const item=await call<{version:number}>("M22/items/"+itemId);const reserve=newCommandId();
    ids.current={key,version:item.version,ref:"URG-"+reserve.slice(0,8).toUpperCase(),reserve,issue:newCommandId(),custody:newCommandId(),form:newCommandId()};
   }
   const c=ids.current;const move=(movement:"RESERVE"|"ISSUE",expectedVersion:number,commandId:string)=>
    call("M22/items/"+itemId+"/movements",{method:"POST",body:{movement,lot:lot.lot,bin:lot.bin,quantity:amount,referenceCode:c.ref,expectedVersion,commandId}});
   if(stage<1){try{await move("RESERVE",c.version,c.reserve);}
    // Refused: nothing moved, so the next try starts afresh. No answer: the same command is sent again.
    catch(e){if(e instanceof OperationsError&&e.status>=400&&e.status<500&&e.status!==401)ids.current=null;throw e;}setStage(1);}
   if(stage<2){await move("ISSUE",c.version+1,c.issue);setStage(2);}
   if(stage<3){
    const moved=(await listRows("M22/stores/office/ledger?limit=100",c.ref)).find(r=>r.referenceCode===c.ref&&r.movement==="ISSUE");
    if(!moved)throw new OperationsError("not_found",404);
    await call("M22/stores/movements/"+String(moved.movementId)+"/custody",{method:"POST",body:{unitRef:unit,note:(who.trim()+" — "+reason.trim()).slice(0,500),commandId:c.custody}});setStage(3);
   }
   await call("M22/stores/office/forms",{method:"POST",body:{kind:"URGENT_ISSUE",page:"issue-notes",subjectRef:lot.lot,fields:{dept:unit,item:itemId,q:String(amount),who:who.trim(),why:reason.trim(),bin:lot.bin,ref:c.ref},commandId:c.form}});
   setDone(fr?`Sorti, à régulariser (${c.ref}).`:`Issued, to be regularised (${c.ref}).`);
  }catch(e){setProblem(e instanceof OperationsError?e.message:"operations_unavailable");}
  finally{setBusy(false);}
 }
 const locked=stage>0||busy;const title=fr?"Sortie urgente ou hors heures":"Urgent or after-hours issue";
 return <DrawnDialog label={title} onClose={onClose}><div className="cx-form">
  <div className="ch"><h2>{title}</h2><button type="button" className="button-secondary b" onClick={onClose}><X aria-hidden="true"/><span>{fr?"Fermer":"Close"}</span></button></div>
  <p className={css.line}>{fr?"Le responsable des magasins régularise ensuite. Un article contrôlé demande une demande normale.":"The stores manager regularises it afterwards. Controlled items need a normal request."}</p>
  {done?<p role="status">{done}</p>:<>
   <label><span>{fr?"Département":"Department"} *</span><select value={unit} disabled={locked} onChange={e=>setUnit(e.target.value)}><option value="">-</option>{(units??[]).map(u=><option key={u.unitCode} value={u.unitCode}>{u[lang]}</option>)}</select></label>
   <label><span>{fr?"Article":"Item"} *</span><select value={itemId} disabled={locked||!items} onChange={e=>void pickItem(e.target.value)}><option value="">-</option>{(items??[]).map(i=><option key={i.id} value={i.id}>{fr?`${i.title} (${i.available} disponibles)`:`${i.title} (${i.available} available)`}</option>)}</select>
    {items&&items.length>=100&&<small>{fr?"Les 100 premiers articles en stock. Un autre article passe par une demande.":"The first 100 items in stock. Any other item needs a request."}</small>}</label>
   {itemId&&<label><span>{fr?"Lot et casier (premier périmé d’abord)":"Batch and bin (first to expire first)"} *</span><select value={slot} disabled={locked||!lots} onChange={e=>setSlot(e.target.value)}>{!slot&&<option value="">-</option>}
    {(lots??[]).map((l,i)=><option key={l.lot+l.bin} value={String(i)}>{[l.lot,l.bin,l.expiryDate?day(l.expiryDate):fr?"sans péremption":"no expiry",String(l.available)].join(" · ")}</option>)}</select>
    {lots&&lots.length===0&&<small>{fr?"Aucun stock utilisable.":"No usable stock."}</small>}</label>}
   <label><span>{fr?"Quantité":"Quantity"} *</span><input type="number" min={1} step={1} inputMode="numeric" value={qty} disabled={locked} onChange={e=>setQty(e.target.value)}/>
    {tooMany&&<small role="alert">{fr?`Pas assez de stock utilisable dans ce lot : ${lot?.available}.`:`Not enough usable stock in this batch: ${lot?.available}.`}</small>}</label>
   <label><span>{fr?"Retiré par":"Collected by"} *</span><input maxLength={160} value={who} disabled={locked} onChange={e=>setWho(e.target.value)}/></label>
   <label><span>{fr?"Motif":"Reason"} *</span><textarea rows={3} maxLength={300} value={reason} disabled={locked} onChange={e=>setReason(e.target.value)}/></label>
   {problem&&<p className={css.crit} role="alert">{(stage===1?(fr?"Le stock est réservé mais pas encore sorti. Appuyez de nouveau pour terminer. ":"The stock is reserved but not issued yet. Press again to finish. ")
     :stage>=2?(fr?"Le stock est sorti ; l’enregistrement n’est pas terminé. Appuyez de nouveau pour terminer. ":"The stock has left; its record is not finished. Press again to finish. "):"")+officeRefusal(lang,problem)}</p>}
   <button type="button" className="button-primary b wide" disabled={busy||!ready} onClick={()=>void submit()}><Zap aria-hidden="true"/><span>{stage>0?(fr?"Terminer la sortie":"Finish the issue"):(fr?"Sortir maintenant":"Issue now")}</span></button></>}
 </div></DrawnDialog>;
}
