"use client";
/**
 * The stock office as the owner drew it (7-stock-office.html, 13 December 2026): the role homes (storekeeper, procurement officer), Scan,
 * Help, and every drawn page whose data no service gives yet. Those pages keep their drawn head, count tiles, chips, filters, columns and
 * cards, with one honest line naming what is missing and, where the work is already done on an existing stores or procurement screen, a
 * link to that screen under the drawn list. Request figures come only from the stock request service; nothing is made up.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import "../drawn/Dw7";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState,type ReactNode} from "react";
import {CirclePlus,Activity,ArrowLeftRight,ArrowRight,ArrowRightLeft,BookOpen,Box,BriefcaseMedical,Calculator,CalendarClock,ChartColumn,CircleHelp,ClipboardCheck,Diff,FileBadge,FileOutput,
 FilePlus,FileSpreadsheet,GitCompare,HeartHandshake,History,Inbox,Layers,ListOrdered,Lock,LockKeyhole,MessageSquareWarning,OctagonAlert,PackageMinus,PiggyBank,Play,ReceiptText,
 Replace,RotateCcw,Route,Scale,ScanBarcode,Search,Settings,Shapes,ShoppingBasket,ShoppingCart,SlidersHorizontal,SquareCheck,Store,Thermometer,Trash2,Truck,Undo2,Warehouse,X} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import type {StockRequestSummary} from "../../lib/stock-requests/api";

import {CriticalAlert,CriticalAlerts,StateMessage} from "../dashboards/kit";
import {Bars,Card,Cols,Empty,GoButton,Head,Kpis,Line,SpecPage,Table,Tabs,cx,drawnCss as css,glassClass,type Icon,type Lang} from "../drawn-work/DrawnWork";
import {StockShell} from "./StockShell";
import {StockFormBar} from "./StockDrawnForms";
import {HOME_QUEUES,HomeQueue,QueueHead,RoleHomeFigures,StockAgainstMovements,TAB_ICONS,IssuedToDepartments,useQueueCounts} from "./StockHomeQueues";
import {PROCUREMENT_PAGES,STOCK_EXISTING,STOCK_HELP_STEPS,STOCK_SPEC,lastStockRecord,lastStockRole,rememberStockRecord,rememberStockRole,type StockHomeRole,type StockSpecPage} from "./stock-office-text";
import {OFFICE_BASE} from "../stores/StockRequestQueue";
import {stepHref} from "./open-step";
import {staleWords} from "./stock-start";
import {OfficePriorityTag,OfficeStatusTag} from "../stores/OfficeTags";
import {useHomeSeal} from "../../lib/nursing/home-seal";
import {useFacilityProfile} from "../../lib/facility-profile";
import {StockFindDialog,StockRing,stockActionWords,stockClassName,stockMoney,useStockDisplay,useStockUnitNames} from "./StockOfficeShared";
import {HOME_WAIT,ask,askOnce,listRows,requestsOnce,unreadWords,type Unread} from "./stock-lists";
import {useCurrencyNames} from "../../lib/currency-names";
import {OFFICE_STATUS} from "../../lib/stock-requests/labels";
import {isOpenOrder,stillToServe} from "../../lib/print-lists/stores";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {DrawnDialog} from "../drawn-work/DrawnKit";

/** The drawn menu icons (Tabler in the drawing, the closest Lucide here). */
export const STOCK_ICON:Record<StockSpecPage,Icon>={"issue-notes":FileOutput,"ward-par-levels":Layers,transfers:ArrowLeftRight,returns:Undo2,"loans-and-consignment":Replace,
 items:Box,"batches-and-expiry":CalendarClock,"stores-and-bins":Warehouse,"cold-chain":Thermometer,kits:BriefcaseMedical,"receiving-queue":Truck,suppliers:Store,
 "supplier-returns":PackageMinus,donations:HeartHandshake,"stock-counts":ListOrdered,adjustments:SlidersHorizontal,"recall-and-quarantine":OctagonAlert,disposal:Trash2,
 "quality-complaints":MessageSquareWarning,"store-inspections":ClipboardCheck,"count-reconciliation":Diff,"issued-vs-received":ArrowRightLeft,"controlled-register":LockKeyhole,
 "batch-trace":Route,reports:ChartColumn,reorder:ShoppingCart,"purchase-requisitions":FilePlus,"purchase-orders":ReceiptText,"supplier-categories":Shapes,"stock-ledger":BookOpen,
 "period-close":Lock,"three-way-match":GitCompare,"ward-consumption":Activity,"supplier-statements":FileSpreadsheet,"stock-and-accounts":Calculator,settings:Settings,
 quotations:Scale,"invoice-matching":ReceiptText,contracts:FileBadge,budgets:PiggyBank,"audit-trail":History};
export const isStockSpecPage=(v:string):v is StockSpecPage=>Object.hasOwn(STOCK_SPEC,v);
export const stockHref=(page:StockSpecPage|"scan"|"help"|"request-queue"|"picking-queue"|"approval-queue")=>(PROCUREMENT_PAGES as readonly string[]).includes(page)?"/workforce/procurement/"+page:"/workforce/stores/"+page;

function useLang():Lang{const [raw]=useShellLanguage();return raw==="fr"?"fr":"en";}
const NOT_BUILT={en:"Not available yet.",fr:"Pas encore disponible."};

/** One drawn stock office page with no service yet. */
export function StockSpecRoute({page}:{page:StockSpecPage}){
 const lang=useLang();const existing=STOCK_EXISTING[page];
 // Setting stock_show_other_screen_links (M22): the "Today this work is done on" link, shown as shipped.
 const display=useStockDisplay();
 const link=existing&&display("stock_show_other_screen_links")?<p className={css.line}><Link className={css.link} href={screenPath(existing)}>{(lang==="fr"?"Aujourd’hui, ce travail se fait sur : ":"Today this work is done on: ")+screenLabel(existing,lang)}<ArrowRight aria-hidden="true"/></Link></p>:null;
 return <StockShell><SpecPage variant="stock" lang={lang} notBuilt={NOT_BUILT[lang]} spec={{icon:STOCK_ICON[page],...STOCK_SPEC[page]}} extra={<>{link}<StockFormBar page={page} lang={lang}/><StockFormBar page={page} lang={lang} record/></>}/></StockShell>;
}

/** A drawn pop-up (the drawing's #box form), on the shared DrawnDialog: focus stays inside, Escape closes it, focus returns after. */
function StockDialog({open,title,onClose,lang,children}:{open:boolean;title:string;onClose:()=>void;lang:Lang;children:ReactNode}){
 return open?<DrawnDialog label={title} onClose={onClose}><div className={css.cardHead}><h2>{title}</h2>
  <button type="button" className={cx("button-secondary",css.rowBtn)} onClick={onClose}><X aria-hidden="true"/><span>{lang==="fr"?"Fermer":"Close"}</span></button></div>{children}</DrawnDialog>:null;
}

/** Drawn Scan page: head button "Enter a barcode" opens a pop-up; one typed/scanned code is matched against SKU or lot (M22 office barcode read).
 * S354 (round 3): the always-open box became the drawn pop-up, and the sample codes a table Item, Barcode, Open (the item's code is its barcode). */
type ScanRow=Record<string,unknown>;
/** Finds an item or batch by its bar code. */
export function StockScan(){
 const lang=useLang();const fr=lang==="fr";
 const [code,setCode]=useState("");const [rows,setRows]=useState<ScanRow[]|null>(null);const [failed,setFailed]=useState(false);const [busy,setBusy]=useState(false);
 const [asking,setAsking]=useState(false);
 const go=async(typed?:string)=>{const c=(typed??code).trim();if(!c)return;setBusy(true);setFailed(false);
  try{const {call}=await import("../../lib/facility-configuration/api");const found=await call<ScanRow[]>("M22/stores/office/barcode?code="+encodeURIComponent(c));setRows(found);}
  catch{setRows(null);setFailed(true);}finally{setBusy(false);}};
 // The item codes a scanner reads: the stores item list (GET M22/stores/office/items-overview, m22:read). null = could not be read.
 const [codes,setCodes]=useState<ScanRow[]|null|undefined>(undefined);
 useEffect(()=>{let live=true;(async()=>{try{const r=await listRows("M22/stores/office/items-overview?limit=20");if(live)setCodes(r);}catch{if(live)setCodes(null);}})();return ()=>{live=false;};},[]);
 const str=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
 const label=fr?"Code-barres, code article ou lot":"Barcode, item code or batch";
 const withCode=(codes??[]).filter(r=>str(r.sku));
 return <StockShell>
  <Head variant="stock" icon={ScanBarcode} title={fr?"Scanner":"Scan"} sub={fr?"Scannez ou saisissez un code-barres, un code article ou un numéro de lot. Un lecteur USB écrit dans cette case.":"Scan or type a barcode, item code or batch number. A USB scanner types into this box."}
   actions={<button type="button" className={cx("button-primary",css.btn)} onClick={()=>setAsking(true)}><ScanBarcode aria-hidden="true"/>{fr?"Saisir un code-barres":"Enter a barcode"}</button>}/>
  <StockDialog open={asking} title={fr?"Scanner":"Scan"} lang={lang} onClose={()=>setAsking(false)}>
   <form onSubmit={e=>{e.preventDefault();if(!code.trim())return;setAsking(false);void go();}}>
    <label className={css.field}>{label}<input autoFocus value={code} onChange={e=>setCode(e.target.value)} autoComplete="off"/></label>
    <button type="submit" className={cx("button-primary",css.btn)} disabled={busy||!code.trim()}><Search aria-hidden="true"/>{fr?"Rechercher":"Find"}</button>
   </form>
  </StockDialog>
  {(failed||rows!==null)&&<section className={cx(css.card,css.flush)} aria-label={fr?"Résultat":"Result"}>
   {failed?<StateMessage kind="unavailable" lang={lang} message={fr?"Cette recherche n’a pas pu être lue.":"This lookup could not be read."} onRetry={()=>void go()}/>
    :rows!==null&&rows.length===0?<Empty>{fr?"Rien ne correspond à ce code.":"Nothing matches this code"}</Empty>
    :<Table caption={fr?"Scanner":"Scan"} cols={[fr?"Article":"Item",fr?"Lot":"Batch",fr?"Casier":"Bin",fr?"Disponible":"Available",fr?"Péremption":"Expiry",""]}
     rows={(rows??[]).map((r,i)=>({key:str(r.itemId)+str(r.lot)+i,cells:[<span key="t"><b>{str(r.title)}</b><small className={css.sub}>{str(r.sku)}</small></span>,str(r.lot),str(r.bin),typeof r.available==="number"?r.available:"—",str(r.expiryDate)||"—",
      <Link key="o" className={cx("button-secondary",css.rowBtn)} href={"/workforce/stores/items/"+str(r.itemId)} onClick={()=>rememberStockRecord("/workforce/stores/items/"+str(r.itemId),str(r.title))}>{fr?"Ouvrir":"Open"}</Link>]}))}/>}
  </section>}
  <Card id="stock-scan-samples" title={fr?"Articles avec code-barres":"Items with a barcode"}>{codes===undefined?<Line>{fr?"Chargement…":"Loading…"}</Line>
   :codes===null?<Line>{fr?"La liste des codes des articles n’a pas pu être lue. Utilisez « Saisir un code-barres ».":"The item code list could not be read. Use \"Enter a barcode\"."}</Line>
   :withCode.length===0?<Line>{fr?"Aucun article n’a encore de code.":"No item has a code yet."}</Line>
   :<><Table caption={fr?"Articles avec code-barres":"Items with a barcode"} cols={[fr?"Article":"Item",fr?"Code-barres":"Barcode",""]} rows={withCode.slice(0,6).map(r=>({key:str(r.itemId),cells:[
     <b key="t">{str(r.title)||str(r.sku)}</b>,<span key="c" className="cx-code">{str(r.sku)}</span>,
     <button key="o" type="button" className={cx("button-secondary",css.rowBtn)} onClick={()=>{setCode(str(r.sku));void go(str(r.sku));}}><ArrowRight aria-hidden="true"/>{fr?"Ouvrir":"Open"}</button>]}))}/>
    {/* The first 6 codes, as drawn; the line says there are more, so nothing is cut silently. */}
    {withCode.length>6&&<Line>{fr?"Les 6 premiers articles avec un code. Tout code se lit avec « Saisir un code-barres ».":"The first 6 items with a code. Any code is read with \"Enter a barcode\"."}</Line>}</>}</Card>
 </StockShell>;
}

/** Drawn Help page ("Your day"). S355: the steps of the role the person's home showed (remembered for the tab), or the role passed in. */
export function StockHelp({role}:{role?:StockHomeRole}={}){
 const lang=useLang();const fr=lang==="fr";
 const [shown,setShown]=useState<StockHomeRole>(role??"storekeeper");
 useEffect(()=>{if(!role)setShown(lastStockRole());},[role]);
 const help=STOCK_HELP_STEPS[shown];
 return <StockShell>
  <Head variant="stock" icon={CircleHelp} title={fr?"Aide":"Help"} sub={help.title[fr?1:0]}/>
  <Card id="stock-help-day" title={fr?"Votre journée":"Your day"}><ol className="help">{help.steps.map(s=><li key={s[0]}>{s[fr?1:0]}</li>)}</ol></Card>
 </StockShell>;
}

/** S349: one drawn alert row (icon, sentence, "See"), as alerts() of the drawing. */
type Alert={key:string;tone:"urg"|"warn";icon:Icon;text:string;href:string};
function AlertRows({items,lang,none}:{items:Alert[];lang:Lang;none:string}){
 if(!items.length)return <Empty>{none}</Empty>;
 return <ul className="alerts">{items.map(a=>{const I=a.icon;return <li key={a.key} className={a.tone}><I aria-hidden="true"/><span>{a.text}</span>
  <Link className={cx("button-secondary",css.rowBtn)} href={a.href}><ArrowRight aria-hidden="true"/><span>{lang==="fr"?"Voir":"See"}</span></Link></li>;})}</ul>;
}

// ---------------- the role homes (My work) ----------------
type HomeRole=StockHomeRole;
const HOME={
 en:{welcome:"Welcome back,",takeNext:"Take next request",find:"Find",resume:"Resume",resumeNone:"Nothing to resume yet: open a record first.",
  storekeeper:"Storekeeper",procurement:"Procurement officer",manager:"Stores manager",auditor:"Auditor / approver",requester:"Requester",record:"Record",state:"State",when:"When",who:"Who",what:"What",alerts:"Alerts",latest:"Latest activity",
  kpis:{manager:[],auditor:[],requester:[],storekeeper:[["To pick","approved requests"],["To issue","picked"],["Deliveries due","purchase orders"],["Low stock","items"],["Expiring or expired","batches"]],
   procurement:[["To buy","low and not ordered"],["Orders open",""],["Invoices to match",""],["Budget left","all categories"]]},
  tabs:{manager:["Approval queue","Request queue","Inspection queue"],auditor:["Approval queue","Sign-off queue"],requester:["Request queue","Delivery queue","Top-up queue"],storekeeper:["Request queue","Picking queue","Receiving queue","Return queue","Transfer queue","Count and disposal queue"],procurement:["Buying queue","Quotation queue","Order queue","Delivery queue","Invoice queue"]},
  cards:{manager:[],auditor:[],requester:[],storekeeper:["Stock value by category","Issued to departments"],procurement:["Budget used, %","Supplier on-time delivery"]},
  missing:"Not available yet: ",noList:"no list of this exists yet.",noFigure:"this figure is not given by any service yet.",noActivity:"no activity list exists yet.",noAlerts:"no stock alerts exist yet.",
  unread:"This could not be read. This does not mean it is empty.",noAlertsNow:"No alerts",someone:"Staff member",
  nothing:"Nothing waiting.",pick:"Pick",issue:"Issue",open:"Open",waitingTime:"Waiting",adjQ:(n:number)=>`${n} adjustment(s) waiting for approval.`,quarQ:(n:number)=>`${n} quarantined batch(es) held.`,coldQ:(n:number)=>`${n} cold-chain alarm(s) in the log.`,vitalOut:(t:string)=>`Vital stock out: ${t}`,
  findLabel:"Item, request, batch, order or supplier",findLabelDept:"Item or request",result:"Result",found:"Nothing found",
  outQ:(n:number)=>`${n} item(s) out of stock`,lowQ:(n:number)=>`${n} item(s) at or below reorder point`,expQ:(n:number)=>`${n} batch(es) expired or expiring`,invQ:(n:number)=>`${n} order(s) waiting for an invoice`,confirmQ:(n:number)=>`${n} deliveries to confirm`,
  waitingFor:(n:number)=>`${n} decision(s) waiting for you`},
 fr:{welcome:"Bon retour,",takeNext:"Prendre la demande suivante",find:"Trouver",resume:"Reprendre",resumeNone:"Rien à reprendre : ouvrez d’abord un dossier.",
  storekeeper:"Magasinier",procurement:"Responsable des achats",manager:"Responsable des magasins",auditor:"Auditeur / approbateur",requester:"Demandeur",record:"Dossier",state:"État",when:"Quand",who:"Qui",what:"Objet",alerts:"Alertes",latest:"Activité récente",
  kpis:{manager:[],auditor:[],requester:[],storekeeper:[["À prélever","demandes approuvées"],["À sortir","préparées"],["Livraisons attendues","bons de commande"],["Stock bas","articles"],["Périmé ou bientôt périmé","lots"]],
   procurement:[["À acheter","bas et non commandés"],["Commandes ouvertes",""],["Factures à rapprocher",""],["Budget restant","toutes catégories"]]},
  tabs:{manager:["File d’approbation","File des demandes","File d’inspection"],auditor:["File d’approbation","File des visas"],requester:["File des demandes","File des livraisons","File de réapprovisionnement"],storekeeper:["File des demandes","File de prélèvement","File de réception","File des retours","File des transferts","File des inventaires et destructions"],procurement:["File des achats","File des devis","File des commandes","File des livraisons","File des factures"]},
  cards:{manager:[],auditor:[],requester:[],storekeeper:["Valeur du stock par catégorie","Servi aux services"],procurement:["Budget utilisé, %","Livraisons des fournisseurs à temps"]},
  missing:"Pas encore disponible : ",noList:"aucune liste n’existe encore.",noFigure:"aucun service ne donne encore ce chiffre.",noActivity:"aucune liste d’activité n’existe encore.",noAlerts:"aucune alerte du magasin n’existe encore.",
  unread:"Ceci n’a pas pu être lu. Cela ne signifie pas que c’est vide.",noAlertsNow:"Aucune alerte",someone:"Membre du personnel",
  nothing:"Rien en attente.",pick:"Prélever",issue:"Sortie",open:"Ouvrir",waitingTime:"Attente",adjQ:(n:number)=>`${n} ajustement(s) en attente d’approbation.`,quarQ:(n:number)=>`${n} lot(s) en quarantaine bloqués.`,coldQ:(n:number)=>`${n} alarme(s) de chaîne du froid dans le journal.`,vitalOut:(t:string)=>`Rupture vitale : ${t}`,
  findLabel:"Article, demande, lot, commande ou fournisseur",findLabelDept:"Article ou demande",result:"Résultat",found:"Rien trouvé",
  outQ:(n:number)=>`${n} article(s) en rupture`,lowQ:(n:number)=>`${n} article(s) au seuil de commande ou en dessous`,expQ:(n:number)=>`${n} lot(s) périmé(s) ou bientôt périmé(s)`,invQ:(n:number)=>`${n} commande(s) en attente de facture`,confirmQ:(n:number)=>`${n} livraison(s) à confirmer`,
  waitingFor:(n:number)=>`${n} décision(s) vous attendent`},
};
const KPI_ICONS:Record<HomeRole,Icon[]>={manager:[],auditor:[],requester:[],storekeeper:[ShoppingBasket,FileOutput,Truck,Box,CalendarClock],procurement:[ShoppingCart,ReceiptText,ReceiptText,PiggyBank]};

/** Home of each stock and purchasing job. Amounts in different currencies are never added together. */
export function StockOfficeHome({user,area,profile}:{user:string|null;area:"M21"|"M22";profile?:string|null}){
 useCurrencyNames();
 const lang=useLang();const w=HOME[lang];const role:HomeRole=area==="M21"?"procurement":profile==="R29M"?"manager":profile==="R29A"?"auditor":profile==="R29D"?"requester":"storekeeper";const seal=useHomeSeal();
 const staff=useStaffNames(),directory=useStaffDirectory();
 // S342/S355: remember the role for Help, and read the last record opened in this tab for Resume (after mount: sessionStorage).
 const [resume,setResume]=useState<{href:string;label:string}|null>(null);
 useEffect(()=>{rememberStockRole(role);setResume(lastStockRecord());},[role]);
 const [finding,setFinding]=useState(false);
 const [rows,setRows]=useState<StockRequestSummary[]|null|undefined>(undefined);
 const [older,setOlder]=useState(false);
 // A list already shown stays when one later reading does not come through, and the page says that it is older; a refusal replaces it.
 const load=useCallback(()=>{if(role!=="storekeeper")return;requestsOnce("queue").then(v=>{setRows(v);setOlder(false);},(e:unknown)=>{const refused=[401,403].includes(Number((e as {status?:unknown}|null)?.status));setRows(o=>refused?null:o??null);setOlder(!refused);});},[role]);
 useEffect(load,[load]);
 useEffect(()=>{const id=setInterval(()=>{if(document.visibilityState==="visible")load();},30000);return ()=>clearInterval(id);},[load]);
 // S344: a requester's title line names their department: the unit of their own requests (stock request service, scope=mine).
 const [mine,setMine]=useState<StockRequestSummary[]|null>(null);const [mineWhy,setMineWhy]=useState<Unread|null>(null);
 useEffect(()=>{if(role!=="requester")return;let live=true;ask(requestsOnce("mine")).then(r=>{if(live){setMine(r.value);setMineWhy(r.value?null:r.why??"failed");}});return ()=>{live=false;};},[role]);
 // Departments by name, never by their code.
 const unitName=useStockUnitNames(role!=="requester",lang);
 const department=mine&&mine.length?unitName(mine[0].unitCode):null;
 // S344: a storekeeper's title line names their store: the latest keeper assignment naming them (forms/my-store). None: role alone.
 const [myStore,setMyStore]=useState<string|null>(null);
 useEffect(()=>{if(role!=="storekeeper"&&role!=="manager")return;let live=true;(async()=>{const {call}=await import("../../lib/facility-configuration/api");
  try{const r=await call<{storeRef?:string|null}>("M22/stores/office/forms/my-store");if(live)setMyStore(r&&typeof r.storeRef==="string"&&r.storeRef?r.storeRef:null);}catch{if(live)setMyStore(null);}})();
  return ()=>{live=false;};},[role]);
 const [tab,setTab]=useState(0);const queueCounts=useQueueCounts(role);
 // Alerts, buying figures, charts and latest activity from the recorded reads (reorder/expiry for stores, orders/three-way/budgets/delivery
 // performance for buying, ward consumption for issues, audit trail for both). Each address is asked once for the whole page (stock-lists.ts).
 // why: null while a figure is on its way, then the reason it is missing; a card never says "could not be read" while it still loads.
 type R0=Record<string,unknown>;
 type Extra={low:number|null;expiring:number|null;orders:number|null;ordersValue:string|null;waiting:number|null;adjPending:number|null;quarantine:number|null;coldAlarms:number|null;outOfStock:number|null;
  vitalOut:{itemId:string;title:string}[]|null;stockValue:string|null;stockValueCurrency:string;byClass:[string,number][]|null;
  activity:{at:string;who:string;ref?:string;what:string}[]|null;toBuy:number|null;budgetLeft:string|null;budgetsKept:number|null;budgetUsed:[string,number][]|null;onTime:[string,number][]|null;onTimeAll:number|null;issued:R0|null;approvals:number|null;
  why:Partial<Record<"stock"|"issued"|"budgets"|"delivery"|"activity"|"low"|"expiring"|"waiting"|"orders"|"toBuy",Unread>>};
 const [extra,setExtra]=useState<Extra>(()=>({low:null,expiring:null,orders:null,ordersValue:null,waiting:null,adjPending:null,quarantine:null,coldAlarms:null,outOfStock:null,vitalOut:null,stockValue:null,stockValueCurrency:"",byClass:null,activity:null,toBuy:null,budgetLeft:null,budgetsKept:null,budgetUsed:null,onTime:null,onTimeAll:null,issued:null,approvals:null,why:{}}));
 useEffect(()=>{if(role==="requester")return;let live=true;
  type R=Record<string,unknown>;
  const buying=role==="procurement",deciding=role==="manager"||role==="auditor",store=!buying;
  // Each answer fills its own figures as it comes: a slow read holds back nothing else.
  const put=<T,>(read:Promise<T>,then:(value:T)=>Partial<Extra>,why?:keyof Extra["why"])=>void ask(read).then(a=>{if(!live)return;
   setExtra(e=>a.value===null?why?{...e,why:{...e.why,[why]:a.why??"failed"}}:e:{...e,...then(a.value as T)});});
  // A money sum is shown only when every row shares one currency: amounts in two currencies are never added together.
  const sumMoney=(list:R[],field:string):string|null=>{const cur=new Set(list.map(x=>String(x.currency??"").trim()));if(cur.size>1)return null;
   return stockMoney(list.reduce((n,x)=>n+Number(x[field]??0),0),[...cur][0]||null,lang);};
  put(listRows("M22/stores/reports/reorder?limit=100"),r=>({low:r.filter(x=>x.belowReorderPoint===true).length}),"low");
  put(listRows("M22/stores/office/audit?limit=5"),a=>({activity:a.map(x=>({at:String(x.occurredAt??""),who:String(x.actor??""),ref:String(x.actorRef??""),
   what:stockActionWords(String(x.action??""),lang)+(x.itemTitle&&!/\(audit subject\)$/.test(String(x.itemTitle))?(lang==="fr"?" : ":": ")+String(x.itemTitle):"")}))}),"activity");
  put(askOnce<R>("M22/stores/office/kpis"),k=>({outOfStock:k.outOfStockItems==null?null:Number(k.outOfStockItems),
   vitalOut:Array.isArray(k.vitalOut)?(k.vitalOut as R[]).map(x=>({itemId:String(x.itemId??""),title:String(x.title??"")})):null,
   stockValue:k.stockValueMinor==null?null:String(k.stockValueMinor),stockValueCurrency:String(k.stockValueCurrency??""),
   byClass:Array.isArray(k.stockValueByCategory)?(k.stockValueByCategory as R[]).map(x=>[stockClassName(String(x.category??""),lang),Number(x.valueMinor??0)] as [string,number]):[]}),"stock");
  put(listRows("M21/procurement/office/orders?limit=100"),o=>{const ordered=o.filter(isOpenOrder);return {orders:ordered.length,ordersValue:ordered.length?sumMoney(ordered,"amountMinor"):null};},"orders");
  if(store){
   put(listRows("M22/stores/reports/expiry?limit=100"),e=>({expiring:e.length}),"expiring");
   put(listRows("M22/stores/adjustments?state=PENDING&limit=100"),x=>({adjPending:x.length}));
   put(listRows("M22/stores/office/held-batches?limit=100"),x=>({quarantine:x.length}));
   put(listRows("M22/stores/office/temperature?limit=100"),x=>({coldAlarms:x.filter(y=>y.result==="ALARM").length}));
  }
  if(role==="storekeeper")put(askOnce<R>("M22/stores/office/reports/usage"),x=>({issued:x}),"issued");
  if(deciding)put(askOnce<R>("M22/stores/office/approvals"),x=>({approvals:typeof x.total==="number"?x.total:null}));
  if(buying){
   // S345/S346: reorder suggestions not yet bought, orders waiting for an invoice, budgets, supplier delivery performance.
   put(listRows("M21/procurement/office/three-way?limit=100"),x=>({waiting:x.filter(y=>y.state==="WAITING").length}),"waiting");
   put(askOnce<R>("M22/stores/office/reorder-suggestions?limit=1"),x=>({toBuy:x.counts&&typeof x.counts==="object"?Number((x.counts as R).NOT_YET_BOUGHT??0):null}),"toBuy");
   put(listRows("M21/procurement/office/budgets?limit=100"),b=>({budgetsKept:b.length,budgetLeft:b.length?sumMoney(b,"remainingMinor"):null,
    budgetUsed:b.filter(x=>Number(x.limitMinor??0)>0).slice(0,7).map(x=>[String(x.costCentre??""),Math.round((Number(x.limitMinor)-Number(x.remainingMinor??x.limitMinor))/Number(x.limitMinor)*100)] as [string,number])}),"budgets");
   put(askOnce<R>("M21/procurement/office/delivery-performance"),d=>({onTimeAll:d.onTimePercent!=null?Number(d.onTimePercent):null,
    onTime:Array.isArray(d.bySupplier)?(d.bySupplier as R[]).filter(x=>x.onTimePercent!=null).map(x=>[String(x.supplierTitle||x.supplierRef||""),Math.round(Number(x.onTimePercent))] as [string,number]).slice(0,10):[]}),"delivery");
  }
  return ()=>{live=false;};},[role,lang]);
 const facilityZone=useFacilityProfile().timeZone;
 // S351: date and time of each activity line in the hospital time zone (setting), the person's name, and a phrase.
 const atText=(iso:string)=>{const d=new Date(iso);return isNaN(d.getTime())?iso:new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{dateStyle:"short",timeStyle:"short",timeZone:facilityZone||undefined}).format(d);};
 const nameOf=(id:string)=>{if(!id)return "—";const p=colleague(staff,id);return p?.displayName||directory.find(id)?.displayName||w.someone;};
 // The day is written only on the hospital's clock. Without the zone the server wrote its own day and the browser another one between midnight and one
 // o'clock (React error 418); the line then waits for the zone instead.
 const today=useMemo(()=>facilityZone?new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:facilityZone}).format(new Date()):"",[lang,facilityZone]);
 const rank=(r:StockRequestSummary)=>r.priority==="EMERGENCY"?0:r.priority==="URGENT"?1:2;
 const urgentFirst=(list:StockRequestSummary[]|null)=>list?[...list].sort((x,y)=>rank(x)-rank(y)||String(x.createdAt).localeCompare(String(y.createdAt))):null;
 const toPick=urgentFirst(rows?rows.filter(r=>r.status==="APPROVED"||r.status==="PART_ISSUED"):null),toIssue=urgentFirst(rows?rows.filter(r=>r.status==="PICKED"):null);
 const open=urgentFirst(rows?rows.filter(stillToServe):null);
 const waitingText=(iso:string)=>{const ms=Date.now()-new Date(iso).getTime();if(!Number.isFinite(ms)||ms<0)return "—";
  const mins=Math.floor(ms/60000),h=Math.floor(mins/60),d=Math.floor(h/24);
  if(d>0)return lang==="fr"?`${d} j ${h%24} h`:`${d}d ${h%24}h`;
  if(h>0)return lang==="fr"?`${h} h ${mins%60} min`:`${h}h ${mins%60}m`;
  return lang==="fr"?`${mins} min`:`${mins}m`;};
 const stockValueText=extra.stockValue!==null?stockMoney(Number(extra.stockValue),/^[A-Z]{3}$/.test(extra.stockValueCurrency)?extra.stockValueCurrency:null,lang):null;
 const next=(toPick??[])[0]??(toIssue??[])[0];
 const value=(n:StockRequestSummary[]|null|undefined)=>n?n.length:rows===undefined?"…":lang==="fr"?"Non lu":"Not read";
 // A figure that cannot be shown says why in words, never a bare dash: still loading, not given to this job, or not read.
 const missing=(why:Unread|undefined)=>why==="denied"?(lang==="fr"?"Non ouvert":"Not open"):why?(lang==="fr"?"Non lu":"Not read"):"…";
 const budgetText=extra.budgetLeft??(extra.budgetsKept===null?missing(extra.why.budgets):extra.budgetsKept===0?(lang==="fr"?"Aucun budget":"No budget"):lang==="fr"?"Plusieurs devises":"Several currencies");
 const kpis=w.kpis[role].map(([label,sub],i)=>({key:label,icon:KPI_ICONS[role][i],label,
  value:role==="storekeeper"&&i===0?value(toPick):role==="storekeeper"&&i===1?value(toIssue)
   :role==="storekeeper"&&i===2?(extra.orders??missing(extra.why.orders))
   :role==="storekeeper"&&i===3?(extra.low??missing(extra.why.low)):role==="storekeeper"&&i===4?(extra.expiring??missing(extra.why.expiring))
   :role==="procurement"&&i===0?(extra.toBuy??missing(extra.why.toBuy))
   :role==="procurement"&&i===1?(extra.orders??missing(extra.why.orders)):role==="procurement"&&i===2?(extra.waiting??missing(extra.why.waiting))
   :role==="procurement"&&i===3?budgetText:"—",
  // S345: the drawn value of the open orders under "Orders open".
  sub:(role==="procurement"&&i===1?extra.ordersValue??"":sub)||undefined,
  href:role==="storekeeper"&&i<2?stockHref("picking-queue"):role==="storekeeper"&&i===2?stockHref("receiving-queue"):role==="storekeeper"&&i===3?stockHref("reorder"):role==="storekeeper"&&i===4?stockHref("batches-and-expiry")
   :role==="procurement"&&i===0?stockHref("reorder"):role==="procurement"&&i===1?stockHref("purchase-orders"):role==="procurement"&&i===2?stockHref("invoice-matching"):role==="procurement"&&i===3?stockHref("budgets"):undefined}));
 // Drawn tabs (queueCard() of 7-stock-office.html): an icon and a count on every tab (W4, 18 Dec).
 const tabs=w.tabs[role].map((label,i)=>({key:String(i),label,icon:TAB_ICONS[role][i],count:role==="storekeeper"&&rows&&i===0?open!.length:role==="storekeeper"&&rows&&i===1?toPick!.length+toIssue!.length:queueCounts[i]}));
 const list=role==="storekeeper"&&tab===0?open:role==="storekeeper"&&tab===1&&toPick&&toIssue?[...toPick,...toIssue]:undefined;
 // S349: the drawn alert rows, each read only where the person's job may read it (a refused read gives null and no row).
 const alertRows:Alert[]=[];
 const push=(n:number|null,key:string,tone:"urg"|"warn",icon:Icon,text:string,href:string)=>{if(n!==null&&n>0)alertRows.push({key,tone,icon,text,href});};
 if(role==="requester"){const c=mine?mine.filter(r=>r.status==="ISSUED").length:null;push(c,"confirm","warn",Truck,w.confirmQ(c??0),"/workforce/stores/deliveries-to-confirm");}
 else{
  push(extra.outOfStock,"out","urg",OctagonAlert,w.outQ(extra.outOfStock??0),stockHref("items"));
  push(extra.expiring,"exp","warn",CalendarClock,w.expQ(extra.expiring??0),stockHref("batches-and-expiry"));
  push(extra.low,"low","warn",ShoppingCart,w.lowQ(extra.low??0),role==="storekeeper"?stockHref("items"):stockHref("reorder"));
  if(role!=="procurement"){
   push(extra.approvals,"appr","warn",SquareCheck,w.waitingFor(extra.approvals??0),stockHref("approval-queue"));
   push(extra.adjPending,"adj","warn",SlidersHorizontal,w.adjQ(extra.adjPending??0),stockHref("adjustments"));
   push(extra.quarantine,"quar","urg",OctagonAlert,w.quarQ(extra.quarantine??0),stockHref("recall-and-quarantine"));
   push(extra.coldAlarms,"cold","urg",Thermometer,w.coldQ(extra.coldAlarms??0),stockHref("cold-chain"));}
  else push(extra.waiting,"inv","warn",ReceiptText,w.invQ(extra.waiting??0),stockHref("invoice-matching"));
 }
 // The alerts card waits for its two main reads, then says why when neither could be read.
 const alertsMain:[number|null,Unread|undefined][]=role==="procurement"?[[extra.low,extra.why.low],[extra.waiting,extra.why.waiting]]:[[extra.low,extra.why.low],[extra.expiring,extra.why.expiring]];
 const alertsWait=alertRows.length?null:role==="requester"?(mine===null?{why:mineWhy}:null)
  :alertsMain.every(([v,why])=>v===null&&!why)?{why:null}:alertsMain.every(([v,why])=>v===null&&!!why)?{why:alertsMain[0][1]??null}:null;
 const fr=lang==="fr";
 const wait=(why:Unread|null|undefined)=><div style={HOME_WAIT}><Line>{unreadWords(why??null,fr)}</Line></div>;
 const activity=role==="requester"?mine?.slice(0,5).map(x=>({at:x.submittedAt??x.createdAt,who:x.requestedBy,ref:x.requestedByName??"",what:x.requestNo+" · "+(OFFICE_STATUS[lang][x.status as keyof (typeof OFFICE_STATUS)["en"]]??x.status)}))??null:extra.activity;
 const activityWhy=role==="requester"?mineWhy:extra.why.activity;
 const takeNextHref=next?stepHref(OFFICE_BASE+"/"+next.requestNo,"next"):null; // opens the form, not only the record
 return <div className={seal.on?glassClass:undefined} style={seal.style}><StockShell><div data-stock-home={role}>
  <h1 id="my-work" className="visually-hidden">{lang==="fr"?"Mon travail":"My work"}</h1>
  <div className={css.homeTop}>
   <div className={css.welcome}><span>{w.welcome}</span><b>{user??""}</b><span>{w[role]}{role==="requester"&&department?" · "+department:""}{role!=="requester"&&myStore?" · "+myStore:""}{today&&" · "+today}</span></div>
   {role==="requester"?<Link className={cx("button-primary",css.big)} href="/workforce/stock-requests/new"><CirclePlus aria-hidden="true"/>{lang==="fr"?"Nouvelle demande":"New request"}</Link>
    :role==="manager"||role==="auditor"?<Link className={cx("button-primary",css.big)} href={stepHref(stockHref("approval-queue"),"next")}><Play aria-hidden="true"/>{lang==="fr"?"Prendre la prochaine approbation":"Take next approval"}</Link>
    :role==="procurement"?<Link className={cx("button-primary",css.big)} href={stepHref(stockHref("reorder"),"requisition")}><Play aria-hidden="true"/>{lang==="fr"?"Prendre le prochain achat":"Take next purchase"}</Link>
    :takeNextHref?<Link className={cx("button-primary",css.big)} href={takeNextHref} onClick={()=>rememberStockRecord(OFFICE_BASE+"/"+next!.requestNo,next!.requestNo)}><Play aria-hidden="true"/>{w.takeNext}</Link>
    :<button type="button" className={cx("button-primary",css.big)} disabled title={w.nothing}><Play aria-hidden="true"/>{w.takeNext}</button>}
   <button type="button" className={cx("button-secondary",css.big)} onClick={()=>setFinding(true)}><Search aria-hidden="true"/>{w.find}</button>
   {resume?<Link className={cx("button-secondary",css.big)} href={resume.href}><History aria-hidden="true"/>{w.resume+(resume.label?" "+resume.label:"")}</Link>
    :<button type="button" className={cx("button-secondary",css.big)} disabled title={w.resumeNone}><RotateCcw aria-hidden="true"/>{w.resume}</button>}
  </div>
  {finding&&<StockFindDialog lang={lang} department={role==="requester"} onClose={()=>setFinding(false)} onOpen={(href,label)=>{rememberStockRecord(href,label);setResume({href,label});}}/>}
  {/* S350: one critical line naming every vital item that is out, for every office role but the requester (drawing). The full list is named, never cut. */}
  {role!=="requester"&&extra.vitalOut&&extra.vitalOut.length>0&&<CriticalAlerts label={w.alerts}><CriticalAlert id="vital-out" title={w.vitalOut(extra.vitalOut.map(v=>v.title).join(", "))} href={stockHref("items")} actionLabel={w.open}/></CriticalAlerts>}
  {(role==="storekeeper"||role==="manager"||role==="auditor")&&<StockAgainstMovements lang={lang}/>}
  {role==="manager"||role==="auditor"||role==="requester"?<RoleHomeFigures role={role} lang={lang}/>:<Kpis label={w[role]} items={kpis}/>}
  <div className={css.split}>
   <section className={cx(css.card,css.flush)} aria-label={w.tabs[role][tab]}>
    <Tabs label={w[role]} items={tabs} active={String(tab)} onChange={k=>setTab(+k)}/>
    {older&&!!rows&&list!==undefined&&<Line>{staleWords(fr)}</Line>}
    {list===undefined?(HOME_QUEUES[role][tab]?<HomeQueue key={role+tab} q={HOME_QUEUES[role][tab]} lang={lang} caption={w.tabs[role][tab]}/>:<Empty>{w.missing+w.noList}</Empty>)
     :rows===null?<StateMessage kind="unavailable" lang={lang} message={lang==="fr"?"Cette liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.":"This list could not be read. This does not mean it is empty."} onRetry={load}/>
     :list===null?<StateMessage kind="loading" lang={lang} message={lang==="fr"?"Chargement…":"Loading…"}/>
     :list.length===0?<><QueueHead caption={w.tabs[role][tab]} n={0} lang={lang}/><Empty>{w.nothing}</Empty></>
     // S352: drawn head "N waiting, urgent first", the first 10 rows, and the waiting time under the request number (no separate column).
     :<><QueueHead caption={w.tabs[role][tab]} n={list.length} lang={lang}/><Table caption={w.tabs[role][tab]} cols={[w.record,w.state,""]} rows={list.slice(0,10).map(r=>({key:r.requestNo,cells:[
      <span key="r"><Link className={css.link} href={OFFICE_BASE+"/"+r.requestNo} onClick={()=>rememberStockRecord(OFFICE_BASE+"/"+r.requestNo,r.requestNo)}>{r.requestNo}</Link><small className={css.sub}>{unitName(r.unitCode)} · {waitingText(r.createdAt)}</small></span>,
      <span key="st" className={css.pills}><OfficeStatusTag status={r.status} lang={lang}/><OfficePriorityTag priority={r.priority} lang={lang}/></span>,
      <GoButton key="a" row primary={r.status!=="SUBMITTED"} href={r.status==="SUBMITTED"?OFFICE_BASE+"/"+r.requestNo:stepHref(OFFICE_BASE+"/"+r.requestNo,"next")} icon={r.status==="PICKED"?FileOutput:r.status==="SUBMITTED"?Inbox:ShoppingBasket}
       label={r.status==="PICKED"?w.issue:r.status==="SUBMITTED"?w.open:w.pick} onClick={()=>rememberStockRecord(OFFICE_BASE+"/"+r.requestNo,r.requestNo)}/>]}))}/></>}
   </section>
   <Card id="stock-home-alerts" title={w.alerts}>{alertsWait?wait(alertsWait.why):<AlertRows items={alertRows} lang={lang} none={w.noAlertsNow}/>}</Card>
  </div>
  <div className={css.grid}>
   {w.cards[role].map((c,i)=><Card key={c} id={"stock-home-card-"+i} title={c}>{
    role==="storekeeper"&&i===0?(extra.byClass===null?wait(extra.why.stock):stockValueText?<><Line>{stockValueText}</Line>{extra.byClass.length>0&&<StockRing label={c} data={extra.byClass.slice(0,8)} show={n=>stockMoney(n,/^[A-Z]{3}$/.test(extra.stockValueCurrency)?extra.stockValueCurrency:null,lang)}/>}</>:<Line>{fr?"Aucun article en stock n’a encore de coût enregistré.":"No item in stock has a recorded cost yet."}</Line>)
    :role==="storekeeper"&&i===1?(extra.issued===null?wait(extra.why.issued):<IssuedToDepartments label={c} answer={extra.issued} lang={lang}/>)
    :role==="procurement"&&i===0?(extra.budgetUsed===null?wait(extra.why.budgets):extra.budgetUsed.length?<Bars label={c} data={extra.budgetUsed}/>:<Line>{fr?"Aucun budget n’est encore fixé.":"No budget is set yet."}</Line>)
    :role==="procurement"&&i===1?(extra.onTime===null?wait(extra.why.delivery):extra.onTime.length?<><Line>{(fr?"À temps : ":"On time: ")+(extra.onTimeAll!==null?Math.round(extra.onTimeAll)+" %":"—")}</Line><Cols label={c} data={extra.onTime}/></>
      :<Line>{fr?"Aucune livraison avec une date prévue n’est encore reçue.":"No delivery with a due date has been received yet."}</Line>)
    :<Line>{w.missing+w.noFigure}</Line>}</Card>)}
   <Card id="stock-home-latest" title={w.latest}>{activity===null?wait(activityWhy):activity.length===0?<Line>{w.nothing}</Line>:
    <Table caption={w.latest} cols={[w.when,w.who,w.what]} rows={activity.map((a,i)=>({key:String(i),cells:[atText(a.at),/* A staff ID stands in for a name that cannot be read; a technical account reference tells staff nothing. */ (()=>{const n=nameOf(a.who);return n===w.someone&&a.ref&&!/SYNTHETIC|ROSTER|[0-9a-f]{8}-/i.test(a.ref)?a.ref:n;})(),a.what]}))}/>}</Card>
  </div>
   </div></StockShell></div>;
}
