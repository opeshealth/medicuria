"use client";
/**
 * Small pieces the stock office pages share (7-stock-office.html): the drawn pager ("Previous", "Page x of y", "Next"), the drawn ring chart
 * with its legend, the names of units, item classes and audit actions in the reader's language, the "Find" pop-up, "Resume" (the last record
 * opened in this browser session) and the hospital's choices about blocks the drawing does not have. Nothing here decides a stock rule.
 */
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import {ArrowRight,ChevronLeft,ChevronRight,Plus,X} from "lucide-react";
import {call} from "../../lib/facility-configuration/api";
import {STOCK_CLASSES} from "../../lib/stores-stock-class";
import {getCatalogue,getRequestUnits,getUnitDirectory,listRequests} from "../../lib/stock-requests/api";
import {text} from "../../lib/stock-requests/labels";
import {facilityDayOf,facilityToday} from "../../lib/facility-profile";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {DrawnDialog} from "../drawn-work/DrawnKit";
import {Empty,Table,cx,drawnCss as css,type Lang} from "../drawn-work/DrawnWork";

type Row=Record<string,unknown>;
const s=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";

// ---------- pager and ring ----------
/** The drawn page buttons: "Previous" and "Next" only where there is a page to go to. */
export function StockPager({page,pages,onPage,lang}:{page:number;pages:number;onPage:(n:number)=>void;lang:Lang}){
 if(pages<2)return null;
 const t=text(lang);
 return <div className={css.pages}>
  {page>1&&<button type="button" className="button-secondary b" onClick={()=>onPage(page-1)}><ChevronLeft aria-hidden="true"/>{t.previous}</button>}
  <span aria-live="polite">{t.page(page,pages)}</span>
  {page<pages&&<button type="button" className="button-secondary b" onClick={()=>onPage(page+1)}>{t.next}<ChevronRight aria-hidden="true"/></button>}
 </div>;
}
/** Colours of the drawn ring, in the drawn order (HUES of the drawing). */
const HUES=["#073656","#1F6F94","#7FA7C9","#14934B","#B7791F","#B42318","#6B4E9B","#526174","#0E7C7B","#8A5A44","#3D6A86","#9AA5B1"];
/** The drawn ring chart: slices above zero, and a legend with the figure and its share. The words carry the values, never the colour alone. */
export function StockRing({data,label,show=String}:{data:[string,number][];label:string;show?:(n:number)=>string}){
 const d=data.filter(x=>x[1]>0),total=d.reduce((n,x)=>n+x[1],0);
 let offset=25;
 return <div className="cx-donut"><svg viewBox="0 0 42 42" width="160" height="160" role="img" aria-label={label+": "+d.map(x=>x[0]+" "+show(x[1])).join(", ")}>
   {d.map(([name,v],i)=>{const p=v/total*100,at=offset;offset-=p;
    return <circle key={name} cx="21" cy="21" r="15.9155" fill="none" stroke={HUES[i%12]} strokeWidth="7" strokeDasharray={`${p} ${100-p}`} strokeDashoffset={at}/>;})}</svg>
  <ul>{d.map(([name,v],i)=><li key={name}><i style={{background:HUES[i%12]}} aria-hidden="true"/><span>{name}</span><b>{show(v)}</b><em>{Math.round(v/total*100)}%</em></li>)}</ul></div>;
}
/** A stored amount in the hospital's currency; without a currency only the figure, never a guessed code. */
export function stockMoney(n:number,currency:string|null|undefined,lang:Lang):string{
 const locale=lang==="fr"?"fr-FR":"en-GB";
 if(currency&&/^[A-Z]{3}$/.test(currency)){try{return new Intl.NumberFormat(locale,{style:"currency",currency,currencyDisplay:"code"}).format(n);}catch{/* plain figure */}}
 return new Intl.NumberFormat(locale).format(n);
}

// ---------- words ----------
/** The name of an item class. A class outside the shipped word list (one the hospital added) is shown in plain words. */
export function stockClassName(code:string,lang:Lang):string{
 const known=STOCK_CLASSES.find(c=>c.id===code);if(known)return known[lang];
 if(code==="MEDICAL_CONSUMABLES")return lang==="fr"?"Consommables médicaux":"Medical consumables";
 const l=code.replace(/_/g," ").toLowerCase();return l.charAt(0).toUpperCase()+l.slice(1);
}
/** Whole hospital days since a moment; null until the hospital time zone is known. */
export function daysWaiting(iso:string|null|undefined):number|null{
 const day=iso?facilityDayOf(iso):null;if(!day)return null;
 return Math.max(0,Math.round((Date.parse(facilityToday()+"T00:00:00Z")-Date.parse(day+"T00:00:00Z"))/86_400_000));
}
export const daysWords=(n:number,lang:Lang)=>lang==="fr"?`${n} ${n<2?"jour":"jours"}`:`${n} ${n===1?"day":"days"}`;
export const linesWords=(n:number,lang:Lang)=>lang==="fr"?`${n} ${n<2?"ligne":"lignes"}`:`${n} ${n===1?"line":"lines"}`;

const ACTION:Record<string,[string,string]>={
 STOCK_REQUEST_CREATED:["Created a department request","A créé une demande de service"],STOCK_REQUEST_CREATED_BY_OFFICE:["Created a request for a department","A créé une demande pour un service"],
 STOCK_REQUEST_DRAFT_SAVED:["Saved a request draft","A enregistré un brouillon de demande"],STOCK_REQUEST_SUBMITTED:["Sent a department request","A envoyé une demande de service"],
 STOCK_REQUEST_HEAD_APPROVED:["Approved a request as head of department","A approuvé une demande comme chef de service"],STOCK_REQUEST_HEAD_REJECTED:["Rejected a request as head of department","A rejeté une demande comme chef de service"],
 STOCK_REQUEST_APPROVED:["Approved a department request","A approuvé une demande de service"],STOCK_REQUEST_REJECTED:["Rejected a department request","A rejeté une demande de service"],
 STOCK_REQUEST_PICKED:["Picked a department request","A préparé une demande de service"],STOCK_REQUEST_PICK_UNDONE:["Undid a pick","A annulé une préparation"],
 STOCK_REQUEST_ISSUED:["Issued stock to a department","A servi un service"],STOCK_REQUEST_RECEIVED:["Confirmed a receipt","A confirmé une réception"],
 STOCK_REQUEST_CANCELLED:["Cancelled a department request","A annulé une demande de service"],STOCK_REQUEST_BACK_ORDER_CREATED:["Created a back-order","A créé un reliquat"],
 STOCK_SHORT_DELIVERY_CLOSED:["Closed a short delivery enquiry","A clos une enquête de livraison incomplète"],STOCK_UNIT_MEMBER_ASSIGNED:["Added a person to a department","A ajouté une personne à un service"],
 STOCK_MEDICINE_REQUESTED:["Asked the stores for a medicine","A demandé un médicament au magasin"],STOCK_MEDICINE_REQUEST_APPROVED:["Approved a medicine request","A approuvé une demande de médicament"],
 STOCK_MEDICINE_REQUEST_REJECTED:["Rejected a medicine request","A rejeté une demande de médicament"],STOCK_MEDICINE_REQUEST_RECEIVED:["Received a medicine request","A reçu une demande de médicament"],
 STOCK_ADJUSTMENT_REQUESTED:["Requested an adjustment","A demandé un ajustement"],STOCK_ADJUSTMENT_APPROVED:["Approved an adjustment","A approuvé un ajustement"],STOCK_ADJUSTMENT_REJECTED:["Rejected an adjustment","A rejeté un ajustement"],
 STOCK_TRANSFERRED:["Moved stock between bins","A déplacé du stock entre casiers"],STOCK_TRANSFER_DISPATCHED:["Sent a transfer","A envoyé un transfert"],STOCK_TRANSFER_RECEIVED:["Received a transfer","A reçu un transfert"],
 STOCK_CUSTODY_RECORDED:["Recorded where stock went","A enregistré la destination du stock"],STOCK_REORDER_LEVEL_SET:["Set a reorder point","A fixé un seuil de commande"],
 STOCK_VARIANCE_REASON_RECORDED:["Recorded the reason for a difference","A noté le motif d’un écart"],STORES_JOURNAL_POSTED:["Sent the stores journal to finance","A envoyé le journal du magasin à la comptabilité"],
 STORE_INSPECTION_RECORDED:["Recorded a store inspection","A enregistré une inspection du magasin"],TEMPERATURE_RECORDED:["Recorded a temperature","A enregistré une température"],
 COUNT_FREEZE_STARTED:["Froze stock movements for a count","A gelé les mouvements pour un inventaire"],COUNT_FREEZE_ENDED:["Ended the movement freeze","A mis fin au gel des mouvements"],COUNT_SIGNED:["Signed a stock count","A signé un inventaire"],
 DISPOSAL_REQUESTED:["Requested a disposal","A demandé une élimination"],DISPOSAL_APPROVED:["Approved a disposal","A approuvé une élimination"],DISPOSAL_REJECTED:["Rejected a disposal","A rejeté une élimination"],DISPOSAL_COMPLETED:["Completed a disposal","A terminé une élimination"],
 DONATION_RECEIVED:["Recorded a donation","A enregistré un don"],DONATION_APPROVED:["Accepted a donation","A accepté un don"],DONATION_REFUSED:["Refused a donation","A refusé un don"],
 EXCURSION_QUARANTINED:["Held a batch after a temperature out of range","A bloqué un lot après une température hors plage"],EXCURSION_DECIDED:["Decided on a batch held for temperature","A décidé pour un lot bloqué pour température"],
 GOODS_RECEIPT_RECORDED:["Received a delivery","A reçu une livraison"],INTAKE_RELEASED:["Released a delivery after inspection","A libéré une livraison après inspection"],INTAKE_REJECTED:["Rejected a delivery at inspection","A refusé une livraison à l’inspection"],
 ITEM_CREATED:["Created an item","A créé un article"],STOCK_ITEM_RETIRED:["Took an item out of use","A désactivé un article"],STOCK_ITEM_BROUGHT_BACK:["Brought an item back into use","A réactivé un article"],
 STOCK_STORE_RETIRED:["Took a store out of use","A désactivé un magasin"],STOCK_STORE_BROUGHT_BACK:["Brought a store back into use","A réactivé un magasin"],
 STOCK_BIN_RETIRED:["Took a bin out of use","A désactivé un casier"],STOCK_BIN_BROUGHT_BACK:["Brought a bin back into use","A réactivé un casier"],
 SUPPLIER_APPROVED:["Approved a supplier","A approuvé un fournisseur"],SUPPLIER_SUSPENDED:["Suspended a supplier","A suspendu un fournisseur"],SUPPLIER_REINSTATED:["Reinstated a supplier","A réintégré un fournisseur"],
 ITEM_PROFILE_SAVED:["Changed an item","A modifié un article"],ITEM_COST_CENTRE_SET:["Set the budget category of an item","A fixé la catégorie de budget d’un article"],
 KIT_CREATED:["Created a kit","A créé un kit"],KIT_RETIRED:["Retired a kit","A retiré un kit"],LINES_RECORDED:["Recorded order lines","A enregistré les lignes d’achat"],
 LOAN_REQUESTED:["Recorded a loan","A enregistré un prêt"],LOAN_APPROVED:["Approved a loan","A approuvé un prêt"],LOAN_CANCELLED:["Cancelled a loan","A annulé un prêt"],LOAN_RETURNED:["Recorded a loan as returned","A enregistré le retour d’un prêt"],
 LOT_USE_FIRST:["Marked a batch to use first","A marqué un lot à utiliser en premier"],ORDER_DELIVERY_DATE_SET:["Set a delivery date","A fixé une date de livraison"],ORDER_DELIVERY_DATE_CHANGED:["Changed a delivery date","A changé une date de livraison"],
 PAR_LEVEL_SET:["Set a ward par level","A fixé un niveau de service"],PAR_LEVEL_RETIRED:["Retired a ward par level","A retiré un niveau de service"],PAR_CUPBOARD_REPORTED:["Counted a ward cupboard","A compté une armoire de service"],
 PERIOD_CLOSED:["Closed a month","A clôturé un mois"],PERIOD_SIGNED:["Signed a month close","A signé la clôture d’un mois"],PROCUREMENT_FORM_SIGNED:["Signed a buying form","A signé un formulaire d’achat"],PROCUREMENT_FORM_REFUSED:["Refused a buying form","A refusé un formulaire d’achat"],
 STOCK_FORM_SIGNED:["Signed a stock office form","A signé un formulaire du magasin"],STOCK_FORM_REFUSED:["Refused a stock office form","A refusé un formulaire du magasin"],STOCK_FORM_URGENT_ISSUE:["Recorded an urgent issue","A enregistré une sortie urgente"],
 QUALITY_COMPLAINT_RECORDED:["Recorded a quality complaint","A enregistré une réclamation qualité"],QUALITY_COMPLAINT_REPORTED:["Reported a quality complaint","A signalé une réclamation qualité"],QUALITY_COMPLAINT_CLOSED:["Closed a quality complaint","A clos une réclamation qualité"],
 QUOTATION_RECORDED:["Recorded a quotation","A enregistré un devis"],RECALL_STARTED:["Started a recall","A lancé un rappel"],RECALL_CLOSED:["Closed a recall","A clos un rappel"],RETURN_TO_SUPPLIER_RECORDED:["Returned stock to a supplier","A retourné du stock à un fournisseur"],
 SUPPLIER_CREDIT_RECORDED:["Recorded a supplier credit","A enregistré un avoir fournisseur"],SUPPLIER_INVOICE_RECORDED:["Recorded a supplier invoice","A enregistré une facture fournisseur"],
 SUPPLIER_PAYMENT_RECORDED:["Recorded a supplier payment","A enregistré un paiement fournisseur"],SUPPLIER_PAYMENT_REVERSED:["Reversed a supplier payment","A annulé un paiement fournisseur"],BUDGET_RELEASED:["Released a budget amount","A libéré un montant de budget"]};
/** An audit action as a phrase. An action not in the list is shown as it was recorded, in plain letters: never hidden. */
export function stockActionWords(code:string,lang:Lang):string{
 const a=ACTION[code];if(a)return a[lang==="fr"?1:0];
 const l=code.replace(/_/g," ").toLowerCase();return l.charAt(0).toUpperCase()+l.slice(1);
}

/** Department names in the reader's language: the stock office reads every unit, a department its own. The code stays when it cannot be read. */
export function useStockUnitNames(office:boolean,lang:Lang):(code:string)=>string{
 const [names,setNames]=useState<Record<string,{en:string;fr:string}>>({});
 useEffect(()=>{let live=true;
  void (office?getUnitDirectory():getRequestUnits()).then(v=>{if(live)setNames(Object.fromEntries(v.map(u=>[u.unitCode,{en:u.en,fr:u.fr}])));},()=>{/* the code stays */});
  return()=>{live=false;};},[office]);
 return useCallback((code:string)=>names[code]?.[lang]||code,[names,lang]);
}
/** The signed-in person's own account reference and department, from their staff record; null when it cannot be told (the server still checks). */
export function useOwnStaffRecord():{actorId:string|null;department:string|null}{
 const [mine,setMine]=useState<{id:string;department:string|null}|null>(null);const {find}=useStaffDirectory();
 useEffect(()=>{const c=new AbortController();
  fetch("/api/hr/proxy/me/profile",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:c.signal}).then(r=>r.ok?r.json():null)
   .then((b:{linked?:boolean;employment?:{id?:unknown;departmentName?:unknown}}|null)=>{if(!c.signal.aborted&&b?.linked&&b.employment)setMine({id:s(b.employment.id),department:s(b.employment.departmentName)||null});})
   .catch(()=>{/* unknown: nothing is claimed */});
  return()=>c.abort();},[]);
 return {actorId:mine?.id?find(mine.id)?.userRef??null:null,department:mine?.department??null};
}

// ---------- what the hospital shows beyond the drawing ----------
/**
 * Blocks that work but are not in the approved drawing, each an M22 facility setting (1 = shown, 0 = hidden). The values here are the shipped
 * ones, used until the service answers. The stock freeze ships shown: it is a safety tool and the owner is told before it is hidden.
 */
export const STOCK_DISPLAY={stock_show_other_screen_links:0,stock_show_count_freeze:1,stock_show_count_plan:0,stock_show_batch_quick_actions:0,
 stock_show_expiry_windows:0,stock_show_send_to_finance:0} as const;
export type StockDisplayKey=keyof typeof STOCK_DISPLAY;
export function useStockDisplay():(key:StockDisplayKey)=>boolean{
 const [saved,setSaved]=useState<Record<string,unknown>>({});
 useEffect(()=>{let live=true;
  void call<{settings?:{key?:string;value?:unknown}[]}>("M22/facility-settings").then(v=>{if(live)setSaved(Object.fromEntries((v.settings??[]).map(x=>[String(x.key),x.value])));},()=>{/* the shipped values stay */});
  return()=>{live=false;};},[]);
 return useCallback((key:StockDisplayKey)=>Number(saved[key]??STOCK_DISPLAY[key])===1,[saved]);
}
/** One M22 on/off setting (1 or 0) as the service holds it; false until it is read. */
export function useStockSwitch(key:string):boolean{
 const [on,setOn]=useState(false);
 useEffect(()=>{let live=true;
  void call<{settings?:{key?:string;value?:unknown}[]}>("M22/facility-settings").then(v=>{if(live)setOn(Number((v.settings??[]).find(x=>x.key===key)?.value??0)===1);},()=>{/* off */});
  return()=>{live=false;};},[key]);
 return on;
}

// ---------- Resume ----------
const LAST="mc.stock.last-record";
/** Addresses of one stock office record (a list page is not a record). */
const RECORD=/^\/workforce\/(?:stores\/(?:items|batch-trace|requests|stock-counts|issue-notes|receiving-queue|loans-and-consignment|quality-complaints)|procurement\/(?:purchase-requisitions|purchase-orders|quotations|suppliers)|stock-requests)\/(?!new(?:$|\/))[^?#]+$/;
/** Remembers the record that is open, for this browser session only. Only the address is kept; the page checks permission again. */
export function rememberStockRecord(path:string|null|undefined):void{
 if(!path||!RECORD.test(path)||/\/(?:print|edit)$/.test(path))return;
 try{sessionStorage.setItem(LAST,path);}catch{/* storage switched off: Resume stays off */}
}
/** The last record opened in this session, with a short name when its address carries one. */
export function useLastStockRecord():{href:string;name:string}|null{
 const [last,setLast]=useState<{href:string;name:string}|null>(null);
 useEffect(()=>{let v:string|null=null;try{v=sessionStorage.getItem(LAST);}catch{v=null;}
  if(!v||!RECORD.test(v))return;
  let name=v.split("/").pop()??"";try{name=decodeURIComponent(name);}catch{/* as it is */}
  setLast({href:v,name:/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(name)?"":name});},[]);
 return last;
}

// ---------- Find ----------
type Hit={key:string;title:string;kind:string;text:string;href:string;ask?:boolean};
const FIND_LIMIT=100,FIND_SHOWN=15;
/** The drawn "Find" pop-up: items, requests, batches, orders and suppliers the person may read, filtered while typing. */
export function StockFindDialog({lang,department,onClose}:{lang:Lang;department:boolean;onClose:()=>void}){
 const fr=lang==="fr";const [q,setQ]=useState("");
 const [lists,setLists]=useState<Hit[]|null>(null);const [partial,setPartial]=useState(false);const [asked,setAsked]=useState<Hit[]>([]);const [looking,setLooking]=useState(false);
 const w=useMemo(()=>fr?{title:"Trouver",field:department?"Article ou demande":"Article, demande, lot, commande ou fournisseur",cols:["Résultat",""],none:"Rien trouvé",open:"Ouvrir",ask:"Demander",close:"Fermer",loading:"Chargement…",
   item:"Article",store:"Article du magasin",request:"Demande",batch:"Lot",order:"Bon de commande",receipt:"Réception",supplier:"Fournisseur",more:(n:number)=>`${FIND_SHOWN} résultats sur ${n} : précisez la recherche.`,
   limited:`Une liste contient plus de ${FIND_LIMIT} éléments : seuls les ${FIND_LIMIT} premiers sont cherchés ici. Un code article ou un lot saisi en entier est toujours trouvé.`}
  :{title:"Find",field:department?"Item or request":"Item, request, batch, order or supplier",cols:["Result",""],none:"Nothing found",open:"Open",ask:"Request",close:"Close",loading:"Loading…",
   item:"Item",store:"Store item",request:"Request",batch:"Batch",order:"Purchase order",receipt:"Goods received",supplier:"Supplier",more:(n:number)=>`${FIND_SHOWN} of ${n} results: type more to narrow the search.`,
   limited:`A list holds more than ${FIND_LIMIT} records: only the first ${FIND_LIMIT} are searched here. A full item code or batch number is always found.`},[fr,department]);
 const itemHref=(id:string)=>"/workforce/stores/items/"+encodeURIComponent(id),batchHref=(lot:string)=>"/workforce/stores/batch-trace/"+encodeURIComponent(lot);
 // The lists are read once when the pop-up opens. A list this person may not read is simply not searched.
 useEffect(()=>{if(department){setLists([]);return;}
  let live=true;const get=(p:string)=>call<Row[]>(p).then(v=>Array.isArray(v)?v:[],()=>[] as Row[]);
  void Promise.all([get("M22/stores/office/items-overview?limit="+FIND_LIMIT),get("M22/stores/office/batch-reconciliation?limit="+FIND_LIMIT),get("M21/procurement/office/orders?limit="+FIND_LIMIT),get("M21/procurement/office/suppliers?limit="+FIND_LIMIT)])
   .then(([items,batches,orders,suppliers])=>{if(!live)return;
    setPartial([items,batches,orders,suppliers].some(x=>x.length>=FIND_LIMIT));
    setLists([...items.map(r=>({key:"i"+s(r.itemId),title:s(r.title)||s(r.sku),kind:w.item+" · "+s(r.sku),text:[r.title,r.titleFr,r.sku,r.barcode].map(s).join(" "),href:itemHref(s(r.itemId))})),
     ...batches.map((r,i)=>({key:"b"+s(r.lot)+i,title:s(r.lot),kind:w.batch+" · "+s(r.title),text:[r.lot,r.title,r.sku].map(s).join(" "),href:batchHref(s(r.lot))})),
     ...orders.map(r=>({key:"o"+s(r.itemId),title:s(r.purchaseRef),kind:w.order+" · "+(s(r.supplierTitle)||s(r.title)),text:[r.purchaseRef,r.supplierTitle,r.title].map(s).join(" "),href:"/workforce/procurement/purchase-orders/"+encodeURIComponent(s(r.itemId))})),
     ...orders.filter(r=>s(r.receiptRef)).map(r=>({key:"g"+s(r.itemId),title:s(r.receiptRef),kind:w.receipt+" · "+s(r.supplierTitle),text:[r.receiptRef,r.supplierTitle].map(s).join(" "),href:"/workforce/stores/receiving-queue/"+encodeURIComponent(s(r.itemId))+"/"+encodeURIComponent(s(r.receiptRef))})),
     ...suppliers.map(r=>({key:"s"+s(r.supplierId),title:s(r.title),kind:w.supplier,text:s(r.title),href:"/workforce/procurement/suppliers/"+encodeURIComponent(s(r.supplierId))}))]);});
  return()=>{live=false;};},[department,w]);
 // Requests, the store catalogue (a department) and a whole code are asked of the server for the typed words.
 useEffect(()=>{const words=q.trim();if(!words){setAsked([]);setLooking(false);return;}
  let live=true;setLooking(true);
  const wait=setTimeout(()=>{void Promise.all([
    listRequests({scope:department?"mine":"queue",q:words}).then(v=>v.map(r=>({key:"r"+r.requestNo,title:r.requestNo,kind:w.request+(r.firstTitle?" · "+r.firstTitle:""),text:"",href:(department?"/workforce/stock-requests/":"/workforce/stores/requests/")+r.requestNo} as Hit)),()=>[] as Hit[]),
    department?getCatalogue(words).then(v=>v.map(e=>({key:"c"+e.stockItemId,title:e.title,kind:w.store+" · "+e.sku,text:"",href:"/workforce/stock-requests/new",ask:true} as Hit)),()=>[] as Hit[])
     :/^[A-Za-z0-9_.:/-]{1,160}$/.test(words)?call<Row[]>("M22/stores/office/barcode?code="+encodeURIComponent(words)).then(v=>v.slice(0,1).map(r=>({key:"k"+s(r.itemId),title:s(r.title),kind:w.item+" · "+s(r.sku),text:"",href:itemHref(s(r.itemId))} as Hit)),()=>[] as Hit[]):Promise.resolve([] as Hit[])])
   .then(([a,b])=>{if(live){setAsked([...a,...b]);setLooking(false);}});},300);
  return()=>{live=false;clearTimeout(wait);};},[q,department,w]);
 const needle=q.trim().toLowerCase();
 const local=needle?(lists??[]).filter(h=>h.text.toLowerCase().includes(needle)):[];
 const hits=[...asked.filter(h=>!local.some(l=>l.href===h.href&&!h.ask)),...local];
 return <DrawnDialog label={w.title} onClose={onClose}><div>
  <div className="ch"><h2>{w.title}</h2><button type="button" className="button-secondary b" onClick={onClose}><X aria-hidden="true"/><span>{w.close}</span></button></div>
  <label className="ff">{w.field}<input type="search" value={q} onChange={e=>setQ(e.target.value)} autoComplete="off"/></label>
  {needle&&(hits.length?<Table caption={w.title} cols={w.cols} rows={hits.slice(0,FIND_SHOWN).map(h=>({key:h.key,cells:[<span key="t"><b>{h.title}</b><small className={css.sub}>{h.kind}</small></span>,
    <Link key="o" className={cx("button-secondary",css.rowBtn)} href={h.href} onClick={onClose}>{h.ask?<Plus aria-hidden="true"/>:<ArrowRight aria-hidden="true"/>}<span>{h.ask?w.ask:w.open}</span></Link>]}))}/>
   :looking||lists===null?<p className={css.line} role="status">{w.loading}</p>:<Empty>{w.none}</Empty>)}
  {hits.length>FIND_SHOWN&&<p className={css.line} role="status">{w.more(hits.length)}</p>}
  {needle&&partial&&<p className={css.line} role="status">{w.limited}</p>}
 </div></DrawnDialog>;
}
