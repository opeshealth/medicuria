"use client";
/**
 * Four drawn stock office pages that already have a read in the stores service (operations M22, existing proxy routes):
 * Reorder (reports/reorder, items at or below their reorder point), Batches and expiry (reports/expiry, expired and expiring lots within the
 * hospital's warning setting), Adjustments (adjustments) and Stock counts (stock-counts, counts still waiting for someone). Each keeps the drawn
 * head, chips, filters, columns and empty line; a chip or column the service does not give stays with no count or "—". Nothing is computed
 * here except counting the rows that were read. The decisions stay on the existing stores screens, which the service re-authorises.
 */
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState,type ReactNode} from "react";
import {ArrowRight,Check,ClipboardList,Eye,Flag,Printer,Snowflake,Trash2} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {call,OperationsError} from "../../lib/facility-configuration/api";
import {commandOnce} from "../../lib/operations/command-once";
import {uuidV4} from "../../lib/uuid";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {facilityDayOf,facilityToday,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {batchChips,codeWord,shelfBatches,stockDay} from "./stock-words";
import {recordHref} from "./purchase-words";
import {Chips,Empty,Head,Kpis,SearchBox,Table,cx,drawnCss as css,type Lang} from "../drawn-work/DrawnWork";
import {StockShell} from "./StockShell";
import {askOnce,listRows} from "./stock-lists";
import {keepShown,staleWords,startWords} from "./stock-start";
import {ShortDeliveries} from "../stores/ShortDeliveries";
import {StockFormBar,StockFormButton} from "./StockDrawnForms";
import {countWaits} from "./count-decision";
import {StockListPreview} from "./StockHeadActions";
import {STOCK_EXISTING,STOCK_SPEC,stockRecordName} from "./stock-office-text";
import {STOCK_ICON} from "./StockOfficePages";
import {ownReasons} from "./stock-settings";
import {useStockFilters} from "./StockFilterBar";
import {StockPager,useOwnStaffRecord,useStockDisplay,useStockSettings} from "./StockOfficeShared";
import {DECIDES,useStockRights} from "./stock-who-may";
import {officeRefusal} from "../../lib/stock-requests/labels";
import {useCurrencyCode} from "../../lib/facility-currency";
import {amountText,useCurrencyNames} from "../../lib/currency-names";
import {stepHref,useOpenOnce,useOpenStep} from "./open-step";

export type LivePage="reorder"|"batches-and-expiry"|"adjustments"|"stock-counts";
type Row=Record<string,unknown>;
const ROUTE:Record<LivePage,string>={reorder:"M22/stores/reports/reorder?limit=100","batches-and-expiry":"M22/stores/office/batch-reconciliation?limit=100",
 adjustments:"M22/stores/adjustments?limit=100","stock-counts":"M22/stores/stock-counts?limit=100"};
const OFFICE="M22/stores/office/";
/** The drawn head button that opens a form; the other two pages have a printable list there. */
const HEAD_FORM:Partial<Record<LivePage,string>>={adjustments:"newadj","stock-counts":"newcount"};
/** What is on order and what to buy, by item (GET office/reorder-suggestions, 200 at a time). An unread page leaves "—" in the two columns. */
async function suggestions():Promise<Map<string,Row>>{
 const out=new Map<string,Row>();
 try{for(let offset=0;offset<5000;offset+=200){
  const got=await askOnce<{items?:Row[];total?:number}>(OFFICE+"reorder-suggestions?limit=200"+(offset?"&offset="+offset:""));
  for(const r of got.items??[])out.set(str(r.itemId),{onOrder:r.onOrder,suggestedQuantity:r.suggestedQuantity,suggestedPacks:r.suggestedPacks,suggestedValueMinor:r.suggestedValueMinor,currency:r.currency,beingBought:r.beingBought});
  if(offset+200>=Number(got.total??0))break;
 }}catch{/* the two columns keep "—" */}
 return out;
}
const moneyMinor:(minor:number|null,currency:string,lang:Lang)=>string=amountText;
// Rows per page as drawn (7-stock-office.html): 10 for batches and the ledger-like lists, 8 for the rest.
const timeOf=(r:Row)=>str(r.requestedAt)?showTime(str(r.requestedAt)):"";
const PER_PAGE_OF:Record<LivePage,number>={reorder:8,"batches-and-expiry":10,adjustments:8,"stock-counts":8};
const str=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
const num=(v:unknown)=>typeof v==="number"?v:typeof v==="string"&&v.trim()!==""&&Number.isFinite(Number(v))?Number(v):null;
type Read={state:"loading"}|{state:"ok";rows:Row[];stale?:boolean}|{state:"failed";status:number;code:string};

async function read(route:string):Promise<Read>{
 try{
  return {state:"ok",rows:await listRows(route)};
 }catch(e){return e instanceof OperationsError?{state:"failed",status:e.status,code:e.message}:{state:"failed",status:0,code:"operations_unavailable"};}
}

const W={
 en:{status:{AVAILABLE:"Available",EXPIRED:"Expired",EXPIRING:"Expiring",PENDING:"Waiting",APPROVED:"Approved",REJECTED:"Rejected",COUNT_WAITING:"Waiting approval",BELOW:"At or below reorder",TO_COUNT:"To count",CLOSED:"Closed"},
  countKind:{FULL:"Full count",CYCLE:"Cycle count"},everyCategory:"All categories",countNow:"Count",
  dir:{INCREASE:"+",DECREASE:"−"},open:"Open",notBuilt:"Not available yet.",noRead:"This list could not be read. This does not mean it is empty.",
  denied:"Your job does not include this list.",off:"Stores is not switched on for this hospital.",login:"Sign in again to continue.",
  partial:"Not available yet.",days:(n:number)=>n<0?`${-n} days ago`:`in ${n} days`,today:"Today this work is done on: ",
  useFirst:"Use first",dispose:"Dispose",approve:"Approve",reject:"Reject",createReq:"Create requisition",reqCreated:"Purchase requisition recorded.",beingBought:"Already being bought",reqWhy:(point:unknown)=>`Stock is at or below its reorder point (${point}).`,print:"Print",buckets:(a:number,b:number,c:number)=>`Expiring within 30d: ${a} · 90d: ${b} · 180d: ${c}`,ven:(v:string)=>`VEN ${v}`,recount:"Recount suggested",
  search:"Search this list",reasons:{DAMAGED:"Damaged",EXPIRED_WRITE_OFF:"Expired write-off",LOST:"Lost",FOUND:"Found",DATA_CORRECTION:"Data correction",COUNT_VARIANCE:"Count variance"} as Record<string,string>},
 fr:{status:{AVAILABLE:"Disponible",EXPIRED:"Périmé",EXPIRING:"Bientôt périmé",PENDING:"En attente",APPROVED:"Approuvé",REJECTED:"Refusé",COUNT_WAITING:"En attente d’approbation",BELOW:"Au seuil de commande ou en dessous",TO_COUNT:"À compter",CLOSED:"Clos"},
  countKind:{FULL:"Inventaire complet",CYCLE:"Inventaire tournant"},everyCategory:"Toutes les catégories",countNow:"Compter",
  dir:{INCREASE:"+",DECREASE:"−"},open:"Ouvrir",notBuilt:"Pas encore disponible : aucun service n’enregistre cette étape.",noRead:"Cette liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.",
  denied:"Votre fonction ne donne pas accès à cette liste.",off:"Le magasin n’est pas activé pour cet hôpital.",login:"Reconnectez-vous pour continuer.",
  partial:"Pas encore disponible : le service du magasin ne donne pas cette vue.",days:(n:number)=>n<0?`il y a ${-n} jours`:`dans ${n} jours`,today:"Aujourd’hui, ce travail se fait sur : ",
  useFirst:"À utiliser en premier",dispose:"Détruire",approve:"Approuver",reject:"Refuser",createReq:"Créer la demande d’achat",reqCreated:"Demande d’achat enregistrée.",beingBought:"Achat déjà en cours",reqWhy:(point:unknown)=>`Le stock est au seuil de commande ou en dessous (${point}).`,print:"Imprimer",buckets:(a:number,b:number,c:number)=>`Expire sous 30 j : ${a} · 90 j : ${b} · 180 j : ${c}`,ven:(v:string)=>`VEN ${v}`,recount:"Recomptage conseillé",
  search:"Rechercher dans cette liste",reasons:{DAMAGED:"Abîmé",EXPIRED_WRITE_OFF:"Mise au rebut pour péremption",LOST:"Perdu",FOUND:"Retrouvé",DATA_CORRECTION:"Correction de saisie",COUNT_VARIANCE:"Écart d’inventaire"} as Record<string,string>},
};
type Words=(typeof W)["en"];

/** Every batch on the shelf with what is held, recalled, expired or near its end. The days before expiry are the hospital's setting (the service
 * uses it when no number is sent). One list that cannot be read is no list: a recalled batch must never look free. */
async function batches():Promise<Read>{
 const [all,held,ends]=await Promise.all([read(ROUTE["batches-and-expiry"]),read(OFFICE+"held-batches?limit=100"),read("M22/stores/reports/expiry?limit=100")]);
 const bad=[all,held,ends].find(x=>x.state!=="ok");if(bad)return bad;
 return {state:"ok",rows:shelfBatches(...[all,held,ends].map(x=>x.state==="ok"?x.rows:[]) as [Row[],Row[],Row[]],facilityToday())};
}
/** Planned and closed count sheets (GET office/count-sheets). A planned count has no count line yet, so the list of open counts cannot show it. */
async function countSheets():Promise<Row[]>{
 try{const got=await askOnce<{items?:Row[]}>(OFFICE+"count-sheets?limit=100");
  return (got.items??[]).filter(r=>r.planned===true||str(r.state)==="CLOSED").map(r=>({sheetId:r.sheetId,recordNo:r.reference,kind:r.kind,scope:r.scope,bin:r.store,lines:r.lines,counted:r.counted,state:r.state,requestedAt:r.plannedAt,requestedBy:r.plannedBy}));
 }catch{return [];/* the open counts are still listed */}
}
/** Which drawn chip a row belongs to (the first chip, All, holds every row read). Chips not listed here have no server view. */
function chipOf(page:LivePage,r:Row):number[]{
 switch(page){
  case "reorder":return [r.beingBought===true?2:r.beingBought===false?1:-1];/* unread: in neither list, never called "not yet bought" */
  case "batches-and-expiry":return batchChips(r);
  case "adjustments":return [str(r.state)==="PENDING"?1:str(r.state)==="APPROVED"?3:str(r.state)==="REJECTED"?4:-1];
  case "stock-counts":return !str(r.sheetId)?[2]:[str(r.state)==="TO_COUNT"?1:str(r.state)==="CLOSED"?3:2,str(r.kind)==="FULL"?5:4];
 }
}
/** Drawn chips that the read covers (others show no count and the "not available" line). */
const KNOWN:Record<LivePage,number[]>={reorder:[0,1,2],"batches-and-expiry":[0,1,2,3,4,5],adjustments:[0,1,3,4],"stock-counts":[0,1,2,3,4,5]};

// quick: setting stock_show_batch_quick_actions ("Use first" and "Dispose" on batch rows), shown as shipped.
type RowActions={/** The hospital's own words for its reasons. */reasonOf:(code:string)=>string|undefined;/** A recount is worth it, and this person did not count it themselves: a counter never learns of a difference here. */recount:(r:Row)=>boolean;useFirst:(r:Row)=>void;decide:(r:Row,accept:boolean)=>void;/** A refusal needs its reason: it goes through the drawn form. */lang:Lang;reload:()=>void;/** Another person's adjustment, and a job that decides on them: only then Approve and Reject are offered. */mayDecide:(r:Row)=>boolean;/** The hospital currency: a recorded price in another one is not proposed. */currency:string;reqSaved:()=>void;/** The row whose form another page asked to open. */startId:string;busy:boolean;quick?:boolean};
/** A quantity in stock: one below zero is marked, so the paper prints it in red. */
const stockQty=(v:unknown):ReactNode=>{const n=num(v);return n!=null&&n<0?<span data-critical="">{n}</span>:n??"—";};
/** The cells of one row on each page. */
function cells(page:LivePage,r:Row,w:Words,href:string,acts:RowActions):ReactNode[]{
 // "Open" leads to the record of the row: the batch, or the item to order. The other lists open their page.
 const to=page==="batches-and-expiry"&&str(r.lot)?recordHref.batch(r.lot):page==="reorder"&&str(r.itemId)?recordHref.item(r.itemId):href;
 const open=<Link key="o" className={cx("button-secondary",css.rowBtn)} href={to}><Eye aria-hidden="true"/>{w.open}</Link>;
 const item=<span key="i"><b>{str(r.title)||"—"}</b>{str(r.sku)&&<small className={css.sub}>{str(r.sku)}</small>}{str(r.venClass)&&<small className={css.sub}>{w.ven(str(r.venClass))}</small>}</span>;
 switch(page){
  // On order and suggested come from the service's reorder suggestions (what is already on order is taken off).
  case "reorder":{const start=acts.startId!==""&&acts.startId===str(r.itemId);
   // One press opens the requisition of this item, filled in: item, packs to buy, recorded price, reason. Saving sends it to its approver.
   const known:Row={...r,reorderWhy:w.reqWhy(r.reorderPoint??"—"),...(str(r.currency)&&str(r.currency)!==acts.currency?{suggestedValueMinor:null}:{})};
   return [<span key="i"><b>{str(r.title)||"—"}</b>{str(r.sku)&&<small className={css.sub}>{str(r.sku)}</small>}{r.beingBought===true&&<small className={css.sub}>{w.beingBought}</small>}</span>,stockQty(r.usableAvailable),num(r.reorderPoint)??"—",num(r.onOrder)??"—",num(r.suggestedQuantity)??"—",
   <span key="a" className={css.actions}>{open}<StockFormButton key={"req"+start} start={start} page="purchase-requisitions" id="newpr" lang={acts.lang} label={w.createReq} primary={r.beingBought!==true} row={known} onSaved={acts.reqSaved}/></span>];}
  case "batches-and-expiry":{const d=num(r.daysToExpiry);const st=str(r.status);
   return [item,<span key="b">{str(r.lot)}<small className={css.sub}>{str(r.bin)}</small></span>,<span key="e">{stockDay(r.expiryDate,acts.lang,facilityDayOf)}{d!==null&&<small className={css.sub}>{w.days(d)}</small>}</span>,
    stockQty(r.onHand),<span key="s"><span className={cx(css.opill,st==="EXPIRED"||str(r.hold)==="RECALLED"?css.urg:st==="AVAILABLE"&&!str(r.hold)?css.ok:css.warn)}>{str(r.hold)?codeWord(r.hold,acts.lang):w.status[st as "EXPIRED"]??st}</span>
     {/* Held and near its end at once: both are said. */}{str(r.hold)&&<small className={css.sub}>{[acts.lang==="fr"?`${num(r.held)??0} bloqué(s)`:`${num(r.held)??0} held`,st!=="AVAILABLE"?w.status[st as "EXPIRED"]??"":""].filter(Boolean).join(" · ")}</small>}</span>,
    <span key="a" className={css.actions}>{open}{acts.quick!==false&&r.useFirst!==true&&!str(r.hold)&&<button type="button" className={cx("button-secondary",css.rowBtn)} disabled={acts.busy} onClick={()=>acts.useFirst(r)}><Flag aria-hidden="true"/>{w.useFirst}</button>}
     {acts.quick!==false&&<Link className={cx("button-secondary",css.rowBtn)} href={stepHref("/workforce/stores/disposal","new",[str(r.itemId),str(r.bin),str(r.lot)].join("|"))}><Trash2 aria-hidden="true"/>{w.dispose}</Link>}</span>];}
  case "adjustments":{const st=str(r.state);const reason=str(r.reasonCode);
   return [<span key="a"><b>{stockRecordName(r,timeOf(r))}</b><small className={css.sub}>{[str(r.recordNo)?timeOf(r):"",str(r.askedBy)].filter(Boolean).join(" · ")}</small></span>,
    <span key="i">{str(r.lot)}<small className={css.sub}>{str(r.bin)}</small></span>,(w.dir[str(r.direction) as "INCREASE"]??"")+(num(r.quantity)??"—"),
    acts.reasonOf(reason)??w.reasons[reason]??reason,<span key="s" className={cx(css.opill,st==="APPROVED"?css.ok:st==="REJECTED"?css.urg:css.warn)}>{w.status[st as "PENDING"]??st}{str(r.reviewNote)&&<small className={css.sub}>{str(r.reviewNote)}</small>}</span>,
    <span key="a" className={css.actions}>{open}<Link key="p" className={cx("button-secondary",css.rowBtn)} href={"/workforce/stores/adjustments/"+str(r.adjustmentId)+"/print"}><Printer aria-hidden="true"/>{w.print}</Link>{st==="PENDING"&&acts.mayDecide(r)&&<><button type="button" data-approve={str(r.adjustmentId)} className={cx("button-primary",css.rowBtn)} disabled={acts.busy} onClick={()=>acts.decide(r,true)}>{w.approve}</button>
     <StockFormButton page="adjustments" id="adjno" lang={acts.lang} label={w.reject} row={r} refText={stockRecordName(r,timeOf(r))} onSaved={acts.reload}/></>}</span>];}
  case "stock-counts":if(str(r.sheetId)){const st=str(r.state);
   // A planned sheet: what to count and how far it is. Counting is one press from here.
   return [<span key="c"><b>{stockRecordName(r,timeOf(r))}</b><small className={css.sub}>{[str(r.recordNo)?timeOf(r):"",str(r.askedBy)].filter(Boolean).join(" · ")}</small></span>,
    <span key="w">{w.countKind[str(r.kind) as "FULL"]??"—"}<small className={css.sub}>{str(r.scope)||w.everyCategory}</small></span>,str(r.bin)||"—",`${num(r.counted)??0} / ${num(r.lines)??0}`,
    <span key="s" className={cx(css.opill,st==="CLOSED"?css.ok:css.warn)}>{w.status[st as "TO_COUNT"]??w.status.COUNT_WAITING}</span>,
    <span key="a" className={css.actions}>{st==="TO_COUNT"&&<StockFormButton page="stock-counts" id="docount" lang={acts.lang} label={w.countNow} onSaved={acts.reload}/>}</span>];}
   return [<span key="c"><b>{stockRecordName(r,timeOf(r))}</b><small className={css.sub}>{[str(r.recordNo)?timeOf(r):"",str(r.askedBy)].filter(Boolean).join(" · ")}</small></span>,
   <span key="w">{str(r.title)||"—"}<small className={css.sub}>{str(r.lot)}</small></span>,str(r.bin)||"—",1,<span key="s"><span className={cx(css.opill,css.warn)}>{w.status.COUNT_WAITING}</span>{acts.recount(r)&&<small className={css.sub}>{w.recount}</small>}</span>,
   // The sheet of this very count, where another person reads and signs it.
   <Link key="o" className={cx("button-secondary",css.rowBtn)} href={"/workforce/stores/stock-counts/"+str(r.countId)}><Eye aria-hidden="true"/>{w.open}</Link>];
 }
}

/** The stock pages with live lists: items, batches and expiry, counts, movements, reorder. */
export function StockLivePage({page}:{page:LivePage}){
 useCurrencyNames();
 useFacilityProfile();// drawn again when the hospital's time zone has been read
 const [raw]=useShellLanguage();const lang:Lang=raw==="fr"?"fr":"en";const w=W[lang];
 const spec=STOCK_SPEC[page][lang];const existing=STOCK_EXISTING[page];
 // Hospital display settings of M22 (stock-office-display.json): blocks not in the drawing, each shown as shipped and hideable by an administrator.
 const display=useStockDisplay();
 const [data,setData]=useState<Read>({state:"loading"});
 const [chip,setChip]=useState(0),[q,setQ]=useState(""),[pg,setPg]=useState(1);
 const [problem,setProblem]=useState<string|null>(null);
 // The plain "Done" line after a requisition is made (never the red problem line).
 const [done,setDone]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const currency=useCurrencyCode()||"";const [startId,setStartId]=useState("");
 /** Selected count or adjustment: its drawn record forms (Count, Approve count, Approve, Reject) act on this row from the service. */
 const [sel,setSel]=useState<Row|null>(null);
 const selectable=page==="stock-counts"||page==="adjustments";
 const selId=(r:Row)=>str(r.adjustmentId)||str(r.countId);
 /** Days before expiry when a batch counts as expiring: the hospital's setting; null until it is read. */
 const [warnDays,setWarnDays]=useState<number|null>(null);
 /** The hospital lets the person who asked for an adjustment, or counted, also decide it (settings adjustment_ and stock_count_needs_second_person = 0). False until it is read. */
 const [alone,setAlone]=useState(false);
 useEffect(()=>{if(page!=="batches-and-expiry"&&page!=="adjustments"&&page!=="stock-counts")return;let live=true;
  void call<{settings?:{key?:string;value?:unknown}[]}>("M22/facility-settings").then(v=>{const of=(key:string)=>num((v.settings??[]).find(x=>x.key===key)?.value);
   if(live){setWarnDays(of("expiry_warning_days"));setAlone(of(page==="stock-counts"?"stock_count_needs_second_person":"adjustment_needs_second_person")===0);}},()=>{/* the heading then names no number, and another person decides */});
  return ()=>{live=false;};},[page]);
 const fetched=useCallback(async():Promise<Read>=>{const got=await(page==="batches-and-expiry"?batches():read(ROUTE[page]));
   // The list of open counts carries no number and no name: both come from the office list of the same counts.
   if(page==="stock-counts"&&got.state==="ok"){const [all,sheets]=await Promise.all([read(OFFICE+"counts?limit=100"),countSheets()]);
    const known=new Map((all.state==="ok"?all.rows:[]).map(c=>[str(c.countId),c] as const));
    return {state:"ok",rows:[...sheets,...got.rows.map(r=>{const c=known.get(str(r.countId));return c?{...r,recordNo:c.recordNo,requestedBy:c.requestedBy,recountSuggested:c.recountSuggested}:r;})]};}
   if(page!=="reorder"||got.state!=="ok")return got;
   const more=await suggestions();return {state:"ok",rows:got.rows.map(r=>({...r,...more.get(str(r.itemId))}))};},[page]);
 const load=useCallback(()=>{void fetched().then(setData);},[fetched]);
 const act=useCallback(async(fn:()=>Promise<unknown>)=>{setBusy(true);setProblem(null);setDone(null);
  try{await fn();load();}catch(e){setProblem(e instanceof OperationsError?e.message:"operations_unavailable");}finally{setBusy(false);}},[load]);
 const signedIn=useCurrentStaff(),linked=useOwnStaffRecord().actorId,mine=signedIn??linked,rights=useStockRights([page==="adjustments"?DECIDES:null]);
 const own=ownReasons(useStockSettings(),lang==="fr");
 const rowActs:RowActions={
  reasonOf:code=>own?.find(o=>o[0]===code)?.[1],
  recount:r=>r.recountSuggested===true&&(alone||!!mine&&str(r.requestedBy).toLowerCase()!==mine.toLowerCase()),
  mayDecide:r=>rights.can(DECIDES)!==false&&(alone||!mine||str(r.requestedBy).toLowerCase()!==mine.toLowerCase()),
  quick:display("stock_show_batch_quick_actions"),
  useFirst:r=>void act(async()=>{await commandOnce(OFFICE+"lots/use-first",{itemId:str(r.itemId),lot:str(r.lot),commandId:uuidV4()});}),
  decide:(r,accept)=>void act(async()=>{await call("M22/stores/adjustments/"+str(r.adjustmentId)+"/decision",{method:"POST",body:{accept}});}),
  currency,startId,reqSaved:()=>{setProblem(null);setDone(w.reqCreated);load();},
  busy,lang,reload:load};
 useEffect(load,[load]);
 useEffect(()=>{const id=setInterval(()=>{if(document.visibilityState==="visible")void fetched().then(r=>setData(o=>keepShown(o,r)));},/* the whole shelf is a long read */page==="batches-and-expiry"?120000:30000);return ()=>clearInterval(id);},[fetched,page]);
 const staff=useStaffNames();
 const rows=useMemo<Row[]>(()=>data.state!=="ok"?[]:page==="reorder"?data.rows.filter(r=>r.belowReorderPoint===true)
  :data.rows.map(r=>str(r.requestedBy)?{...r,askedBy:colleague(staff,str(r.requestedBy))?.displayName??""}:r),[data,page,staff]);
 const flt=useStockFilters({labels:spec.filters??[],enLabels:STOCK_SPEC[page].en.filters??[],rows,lang,partial:w.partial,onChange:()=>setPg(1)});
 const chips=(spec.chips??[]).map((label,i)=>({key:String(i),label,count:data.state==="ok"&&KNOWN[page].includes(i)?(i===0?rows.length:rows.filter(r=>chipOf(page,r).includes(i)).length):undefined}));
 const known=chip===0||KNOWN[page].includes(chip);
 const n=q.trim().toLowerCase();
 const shown=known?flt.shown.filter(r=>(chip===0||chipOf(page,r).includes(chip))&&(!n||[r.recordNo,r.askedBy,r.title,r.sku,r.lot,r.bin,r.reasonCode].map(str).join(" ").toLowerCase().includes(n))):[];
 const PER_PAGE=PER_PAGE_OF[page];
 // A button of another page brought the person here for one record (see open-step.ts): "Requisition" opens its form, the first one to buy when no
 // item is named; "Approve" shows the record's page of the list with the cursor on its button.
 useOpenOnce(useOpenStep(),data.state==="ok"&&(page!=="reorder"||currency!==""),({step,on})=>{
  const i=rows.findIndex(r=>on?str(r.itemId)===on||str(r.adjustmentId)===on||str(r.countId)===on:r.beingBought!==true);if(i<0)return;
  setPg(Math.floor(i/PER_PAGE)+1);
  if(page==="reorder"&&step==="requisition")setStartId(str(rows[i].itemId));
  if(page==="adjustments")setTimeout(()=>{const b=document.querySelector<HTMLElement>(`[data-approve="${CSS.escape(on)}"]`);b?.scrollIntoView({block:"nearest"});b?.focus();},0);
 });
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(pg,pages);
 const href=existing?screenPath(existing):"#";
 const cols=spec.lists?.[0]?.cols??[];
 const kpis=page==="batches-and-expiry"&&spec.kpis?spec.kpis.map((label,i)=>({key:label,icon:STOCK_ICON[page],label,
  value:data.state!=="ok"?"—":i===0?rows.filter(r=>str(r.status)==="EXPIRED").length:i===1?rows.filter(r=>str(r.status)==="EXPIRING").length
   :i===2?(()=>{const priced=rows.filter(r=>str(r.status)!=="AVAILABLE"&&num(r.unitCostMinor)!==null);if(!priced.length)return "—";
     const cur=priced.map(r=>str(r.costCurrency)).find(c=>c)||"";
     return moneyMinor(priced.reduce((s,r)=>s+(num(r.onHand)??0)*(num(r.unitCostMinor)??0),0),cur,lang);})()
   :i===3?rows.filter(r=>str(r.hold)).length:"—"})):null;
 const buckets=page==="batches-and-expiry"&&data.state==="ok"
  ?w.buckets(rows.filter(r=>{const d=num(r.daysToExpiry);return d!==null&&d>=0&&d<=30;}).length,
     rows.filter(r=>{const d=num(r.daysToExpiry);return d!==null&&d>=0&&d<=90;}).length,
     rows.filter(r=>{const d=num(r.daysToExpiry);return d!==null&&d>=0&&d<=180;}).length):null;
 const failed=data.state==="failed"?data:null;
 // The drawn heading carries an example number: the hospital's own number stands there, or none while it is not known.
 const sub=page==="adjustments"&&alone?(lang==="fr"?"Dommages, pertes et articles retrouvés. Rien ne change avant l’approbation":"Damage, loss and found stock. Nothing changes until it is approved")
  :page==="stock-counts"&&alone?(lang==="fr"?"Les compteurs ne voient pas le chiffre du système. La différence est approuvée ensuite":"Counters never see the system figure. The difference is approved afterwards")
  :page!=="batches-and-expiry"?spec.sub:warnDays!==null?spec.sub?.replace(/\d+/,String(warnDays)):lang==="fr"?"L’alerte commence avant péremption (réglage)":"Warning starts before expiry (setting)";
 const preview=(label:string)=><StockListPreview label={label} title={spec.title} lang={lang} cols={cols.filter(c=>c!=="")} rows={(page==="batches-and-expiry"&&chip===0?shown.filter(r=>str(r.status)!=="AVAILABLE")/* the expiry list on paper */:shown).map((r,i)=>({key:str(r.itemId)+str(r.lot)+i,cells:cells(page,r,w,href,rowActs)}))}/>;
 return <StockShell>
  <Head variant="stock" icon={STOCK_ICON[page]} title={spec.title} sub={sub} actions={spec.actions?.length?HEAD_FORM[page]?<>{page==="stock-counts"&&<StockFormButton page={page} id="docount" lang={lang} label={lang==="fr"?"Compter le stock":"Count stock"} title={lang==="fr"?"Compter le stock":"Count stock"} onSaved={load}/>}<StockFormButton page={page} id={HEAD_FORM[page]!} lang={lang} label={spec.actions[0]} primary onSaved={load}/>{preview(lang==="fr"?"Imprimer la liste":"Print list")}</>
   :preview(spec.actions[0]):undefined}/>
  {kpis&&<Kpis label={spec.title} items={kpis}/>}
  {done&&<p className={css.line} role="status">{done}</p>}
  {problem&&<p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}
  {buckets&&display("stock_show_expiry_windows")&&<p className={css.line} role="status">{buckets}</p>}
  <section className={cx(css.card,css.flush)} aria-label={spec.title}>
   <div className={css.bar}>
    <SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={w.search}/>
    {flt.controls}
    {data.state==="ok"&&<span className={css.count} aria-live="polite">{lang==="fr"?`${shown.length} sur ${rows.length}`:`${shown.length} of ${rows.length}`}</span>}
   </div>
   {chips.length>0&&<Chips label={spec.title} items={chips} active={String(chip)} onChange={k=>{setChip(+k);setPg(1);}}/>}
   {data.state==="ok"&&data.stale&&<p className={css.line} role="status">{staleWords(lang==="fr")}</p>}
   {data.state==="loading"?<StateMessage kind="loading" lang={lang} message={lang==="fr"?"Chargement…":"Loading…"}/>
    :failed?<StateMessage kind={failed.status===401?"login":failed.status===403?"denied":"unavailable"} lang={lang}
      message={failed.status===401?w.login:failed.code==="module_not_authorized"?w.off:failed.status===403?w.denied:w.noRead} onRetry={failed.status===401||failed.status===403?undefined:load}/>
    :!known?<><Table caption={spec.title} cols={cols} rows={[]}/><Empty>{w.partial}</Empty></>
    :shown.length===0?<><Table caption={spec.title} cols={cols} rows={[]}/><Empty>{(rows.length===0?startWords(page,lang==="fr"):null)??spec.empty??(lang==="fr"?"Rien ne correspond.":"Nothing matches.")}</Empty></>
    :<Table caption={spec.title} cols={cols} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map((r,i)=>{const c=cells(page,r,w,href,rowActs);
     const picked=!!sel&&selId(sel)===selId(r);
     return {key:str(r.sheetId)||str(r.adjustmentId)||str(r.countId)||(str(r.itemId)+str(r.lot)+str(r.bin))||String(i),
      cells:selectable&&!str(r.sheetId)?[...c.slice(0,-1),<span key="sel" className={css.actions}>{c[c.length-1]}<button type="button" className={cx("button-secondary",css.rowBtn)} aria-pressed={picked} onClick={()=>setSel(picked?null:r)}><ClipboardList aria-hidden="true"/>{lang==="fr"?"Formulaires":"Forms"}</button></span>]:c};})}/>}
   <StockPager page={at} pages={pages} onPage={setPg} lang={lang}/>
  </section>
  {page==="adjustments"&&<ShortDeliveries/>}
  {/* The freeze panel always shows while a freeze is active, whatever the setting (FreezePanel hideIdle). */}
  {page==="stock-counts"&&<><FreezePanel lang={lang} hideIdle={!display("stock_show_count_freeze")}/>{display("stock_show_count_plan")&&<CountPlanPanel lang={lang}/>}</>}
  {(spec.lists?.length??0)>1&&spec.lists!.slice(1).map((l,i)=><section key={i} className={cx(css.card,css.flush)} aria-label={l.title??spec.title}>
   {l.title&&<div className={css.bar}><h2 className={css.cardTitle}>{l.title}</h2></div>}
   <Table caption={l.title??spec.title} cols={l.cols} rows={[]}/><Empty>{page==="batches-and-expiry"?lang==="fr"?"Les médicaments contrôlés sont suivis par la pharmacie, pas ici.":"Controlled medicines are followed by the pharmacy, not here.":w.partial}</Empty></section>)}
  {existing&&display("stock_show_other_screen_links")&&<p className={css.line}><Link className={css.link} href={href}>{w.today+screenLabel(existing,lang)}<ArrowRight aria-hidden="true"/></Link></p>}
  <StockFormBar page={page} lang={lang} row={sel??undefined} omit={HEAD_FORM[page]?[HEAD_FORM[page]!]:undefined}/>
  {/* Counting sits in the page head: a count that waits is already counted. */}
  {/* The forms of one record show once a row is chosen (its "Forms" button): without a record they could not be saved. A signed or refused count has none. */}
  {sel&&<StockFormBar page={page} lang={lang} record omit={page==="stock-counts"&&!countWaits(sel)?["docount","countok"]:["docount"]} onSaved={load} row={sel} refText={stockRecordName(sel,timeOf(sel),str(sel.askedBy))}/>}
 </StockShell>;
}

/** Count freeze (start needs a reason; ending needs another person) and the cycle-count due list. */
/** hideIdle: setting stock_show_count_freeze is off; the panel then shows only while a freeze is active, so an active freeze is never hidden. */
function FreezePanel({lang,hideIdle=false}:{lang:Lang;hideIdle?:boolean}){
 const staff=useStaffNames();
 const fr=lang==="fr";
 const L=fr?{title:"Gel des mouvements pendant l’inventaire",reason:"Motif du gel",start:"Démarrer le gel",end:"Terminer le gel",active:"Gel actif — les sorties et réceptions sont bloquées.",none:"Aucun gel actif.",by:"Démarré par",at:"le"}:{title:"Movement freeze during a count",reason:"Reason for the freeze",start:"Start freeze",end:"End freeze",active:"Freeze active — nothing can be issued or received.",none:"No active freeze.",by:"Started by",at:"at"};
 const [rows,setRows]=useState<Row[]|null|"failed">(null);const [reason,setReason]=useState("");const [problem,setProblem]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const load=useCallback(async()=>{try{setRows(await call<Row[]>(OFFICE+"count-freezes?limit=20"));}catch{setRows("failed");}},[]);
 useEffect(()=>{void load();},[load]);
 const active=(rows==="failed"?null:rows)?.find(r=>!r.endedAt)??null,me=useCurrentStaff();
 /** Who started the freeze ends it only where the hospital lets one person do both. */
 const mine=!!active&&active.ownDecisionAllowed!==true&&!!me&&str(active.startedBy).toLowerCase()===me.toLowerCase();
 const run=async(fn:()=>Promise<unknown>)=>{setBusy(true);setProblem(null);try{await fn();setReason("");await load();}catch(e){setProblem(e instanceof OperationsError?e.message:"operations_unavailable");}finally{setBusy(false);}};
 if(hideIdle&&!active&&rows!=="failed")return null;
 return <section className={cx(css.card,css.flush)} aria-label={L.title}>
  <div className={css.bar}><h2 className={css.cardTitle}>{L.title}</h2></div>
  {problem&&<p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}
  {rows===null?<StateMessage kind="loading" lang={lang} message={fr?"Chargement…":"Loading…"}/>
   :rows==="failed"?<StateMessage kind="unavailable" lang={lang} message={fr?"Nous n’avons pas pu lire si les mouvements sont gelés.":"We could not read whether stock movements are frozen."} onRetry={()=>void load()}/>
   :active?<><p className={css.line} role="status">{L.active} {L.by} {colleague(staff,str(active.startedBy))?.displayName??(fr?"un membre du personnel":"a member of staff")} {L.at} {showTime(str(active.startedAt))} — {str(active.reason)}</p>
    {mine?<p className={css.line}>{fr?"Vous avez démarré ce gel : une autre personne le termine.":"You started this freeze: another person ends it."}</p>
    :<div className={css.bar}><button type="button" className={cx("button-primary",css.rowBtn)} disabled={busy} onClick={()=>void run(async()=>{await commandOnce(OFFICE+"count-freezes/"+str(active.freezeId)+"/end",{commandId:uuidV4()});})}><Check aria-hidden="true"/>{L.end}</button></div>}</>
   :<><div className={css.bar}><p className={css.line} role="status">{L.none}</p></div>
    <div className={css.bar}><label className={css.filter}>{L.reason}<input className={css.select} value={reason} onChange={e=>setReason(e.target.value)}/></label>
    <button type="button" className={cx("button-secondary",css.rowBtn)} disabled={busy||reason.trim().length<5} onClick={()=>void run(async()=>{await commandOnce(OFFICE+"count-freezes",{reason:reason.trim(),commandId:uuidV4()});})}><Snowflake aria-hidden="true"/>{L.start}</button></div></>}
 </section>;
}
/** Which items are due for a count, by value and importance. */
function CountPlanPanel({lang}:{lang:Lang}){
 const fr=lang==="fr";
 const L=fr?{title:"Plan d’inventaire tournant (ABC/VEN)",item:"Article",ven:"VEN",abc:"ABC",bin:"Emplacement par défaut",last:"Dernier comptage",never:"Jamais compté",every:"Compter tous les",days:"jours",plan:"À planifier",due:"À recompter"}:{title:"Cycle count plan (ABC/VEN)",item:"Item",ven:"VEN",abc:"ABC",bin:"Default bin",last:"Last counted",never:"Never counted",every:"Count every",days:"days",plan:"To plan",due:"Due again"};
 const [rows,setRows]=useState<Row[]|null|"failed">(null);
 useEffect(()=>{let live=true;(async()=>{try{const r=await call<Row[]>(OFFICE+"count-plan?limit=100");if(live)setRows(r);}catch{if(live)setRows("failed");}})();return ()=>{live=false;};},[]);
 return <section className={cx(css.card,css.flush)} aria-label={L.title}>
  <div className={css.bar}><h2 className={css.cardTitle}>{L.title}</h2></div>
  {rows===null?<StateMessage kind="loading" lang={lang} message={fr?"Chargement…":"Loading…"}/>
   :rows==="failed"?<Empty>{fr?"Cette liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.":"This list could not be read. This does not mean it is empty."}</Empty>
   :rows.length===0?<Empty>{fr?"Aucun article.":"No items."}</Empty>
   :<Table caption={L.title} cols={[L.item,L.ven,L.abc,L.bin,L.every,L.last,""]} rows={rows.slice(0,20).map((r,i)=>({key:str(r.itemId)+i,cells:[
    <span key="t"><b>{str(r.title)||"—"}</b><small className={css.sub}>{str(r.sku)}</small></span>,str(r.venClass)||"—",str(r.abcClass)||"—",str(r.defaultBin)||"—",
    num(r.frequencyDays)===null?"—":`${num(r.frequencyDays)} ${L.days}`,
    r.everCounted===true?showTime(str(r.lastCountedAt)):L.never,
    // Due follows the hospital's days for the class of the item; the service puts what is due first.
    r.everCounted===true&&r.due!==true?"":<span key="d" className={cx(css.opill,css.warn)}>{r.everCounted===true?L.due:L.plan}</span>]}))}/>}
 </section>;
}
