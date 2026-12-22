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
import {failure,listRequests,type StockRequestSummary} from "../../lib/stock-requests/api";

import {CriticalAlert,CriticalAlerts,StateMessage} from "../dashboards/kit";
import {Bars,Card,Cols,Empty,GoButton,Head,Kpis,Line,SpecPage,Table,Tabs,cx,drawnCss as css,glassClass,type Icon,type Lang} from "../drawn-work/DrawnWork";
import {StockShell} from "./StockShell";
import {StockFormBar} from "./StockDrawnForms";
import {HOME_QUEUES,HomeQueue,QueueHead,RoleHomeFigures,TAB_ICONS,issuedByDepartment,useQueueCounts} from "./StockHomeQueues";
import {PROCUREMENT_PAGES,STOCK_EXISTING,STOCK_HELP_STEPS,STOCK_SPEC,lastStockRecord,lastStockRole,rememberStockRecord,rememberStockRole,type StockHomeRole,type StockSpecPage} from "./stock-office-text";
import {OFFICE_BASE} from "../stores/StockRequestQueue";
import {OfficePriorityTag,OfficeStatusTag} from "../stores/OfficeTags";
import {useHomeSeal} from "../../lib/nursing/home-seal";
import {useFacilityProfile} from "../../lib/facility-profile";
import {StockRing,stockMoney,useStockDisplay} from "./StockOfficeShared";
import {useStaffNames} from "../notes/use-staff-names";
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
const NOT_BUILT={en:"Not built yet: no service records this step.",fr:"Pas encore construit : aucun service n’enregistre cette étape."};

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
export function StockScan(){
 const lang=useLang();const fr=lang==="fr";
 const [code,setCode]=useState("");const [rows,setRows]=useState<ScanRow[]|null>(null);const [failed,setFailed]=useState(false);const [busy,setBusy]=useState(false);
 const [asking,setAsking]=useState(false);
 const go=async(typed?:string)=>{const c=(typed??code).trim();if(!c)return;setBusy(true);setFailed(false);
  try{const {call}=await import("../../lib/facility-configuration/api");const found=await call<ScanRow[]>("M22/stores/office/barcode?code="+encodeURIComponent(c));setRows(found);}
  catch{setRows(null);setFailed(true);}finally{setBusy(false);}};
 // The item codes a scanner reads: the stores item list (GET M22/stores/office/items-overview, m22:read). null = could not be read.
 const [codes,setCodes]=useState<ScanRow[]|null|undefined>(undefined);
 useEffect(()=>{let live=true;(async()=>{try{const {call}=await import("../../lib/facility-configuration/api");const r=await call<ScanRow[]>("M22/stores/office/items-overview?limit=100");if(live)setCodes(r);}catch{if(live)setCodes(null);}})();return ()=>{live=false;};},[]);
 const str=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
 const label=fr?"Code-barres, code article ou lot":"Barcode, item code or batch";
 const withCode=(codes??[]).filter(r=>str(r.sku));
 return <StockShell>
  <Head variant="stock" icon={ScanBarcode} title={fr?"Scanner":"Scan"} sub={fr?"Scannez ou saisissez un code-barres, un code article ou un numéro de lot. Un lecteur USB écrit dans cette case. La lecture par caméra reste à construire":"Scan or type a barcode, item code or batch number. A USB scanner types into this box. Camera scanning is to be built"}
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
  <Card id="stock-scan-samples" title={fr?"Exemples de codes-barres":"Sample barcodes"}>{codes===undefined?<Line>{fr?"Chargement…":"Loading…"}</Line>
   :codes===null?<Line>{fr?"La liste des codes des articles n’a pas pu être lue. Utilisez « Saisir un code-barres ».":"The item code list could not be read. Use \"Enter a barcode\"."}</Line>
   :withCode.length===0?<Line>{fr?"Aucun article n’a encore de code.":"No item has a code yet."}</Line>
   :<><Table caption={fr?"Exemples de codes-barres":"Sample barcodes"} cols={[fr?"Article":"Item",fr?"Code-barres":"Barcode",""]} rows={withCode.slice(0,6).map(r=>({key:str(r.itemId),cells:[
     <b key="t">{str(r.title)||str(r.sku)}</b>,<span key="c" className="cx-code">{str(r.sku)}</span>,
     <button key="o" type="button" className={cx("button-secondary",css.rowBtn)} onClick={()=>{setCode(str(r.sku));void go(str(r.sku));}}><ArrowRight aria-hidden="true"/>{fr?"Ouvrir":"Open"}</button>]}))}/>
    {/* The first 6 codes, as drawn; the count says how many items carry a code, so nothing is cut silently. */}
    {withCode.length>6&&<Line>{fr?`6 sur ${withCode.length} articles avec un code. Tout code se lit avec « Saisir un code-barres ».`:`6 of ${withCode.length} items with a code. Any code is read with "Enter a barcode".`}</Line>}</>}</Card>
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

/** S351: the audit action code said as a short phrase ("STOCK_REQUEST_ISSUED" → "Stock request issued"), with the item it concerns. */
function activityPhrase(action:string,item:string,from:string,to:string,fr:boolean):string{
 const plain=action.replace(/_/g," ").toLowerCase();const head=plain.charAt(0).toUpperCase()+plain.slice(1);
 const move=from&&to?` (${from.replace(/_/g," ").toLowerCase()} → ${to.replace(/_/g," ").toLowerCase()})`:"";
 return head+move+(item?(fr?" : ":": ")+item:"");
}

/** S343: the drawn "Find" pop-up: one search over items (name or code) and batches/barcodes (office barcode read) and the person's
 * requests. Results open the record; nothing is invented when a read fails, the line says so. */
function FindDialog({open,onClose,lang,role}:{open:boolean;onClose:()=>void;lang:Lang;role:HomeRole}){
 const w=HOME[lang];const fr=lang==="fr";
 const [q,setQ]=useState("");const [items,setItems]=useState<Record<string,unknown>[]|null|undefined>(undefined);
 const [reqs,setReqs]=useState<StockRequestSummary[]|null|undefined>(undefined);const [hits,setHits]=useState<Record<string,unknown>[]|null>(null);
 useEffect(()=>{if(!open||items!==undefined)return;let live=true;(async()=>{const {call}=await import("../../lib/facility-configuration/api");
  try{const r=await call<Record<string,unknown>[]>("M22/stores/office/items-overview?limit=100");if(live)setItems(r);}catch{if(live)setItems(null);}
  listRequests({scope:role==="requester"?"mine":"queue"}).then(r=>{if(live)setReqs(r);},()=>{if(live)setReqs(null);});})();return ()=>{live=false;};},[open,items,role]);
 const str=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
 const run=async()=>{const c=q.trim();if(!c){setHits(null);return;}
  try{const {call}=await import("../../lib/facility-configuration/api");setHits(await call<Record<string,unknown>[]>("M22/stores/office/barcode?code="+encodeURIComponent(c)));}catch{setHits([]);}};
 const n=q.trim().toLowerCase();
 const found:{key:string;label:string;kind:string;href:string}[]=!n?[]:[
  ...(reqs??[]).filter(r=>(r.requestNo+" "+r.unitCode).toLowerCase().includes(n)).map(r=>({key:"R"+r.requestNo,label:r.requestNo+" · "+r.unitCode,kind:fr?"Demande":"Request",href:(role==="requester"?"/workforce/stock-requests/":OFFICE_BASE+"/")+r.requestNo})),
  ...(items??[]).filter(r=>(str(r.title)+" "+str(r.sku)).toLowerCase().includes(n)).map(r=>({key:"I"+str(r.itemId),label:str(r.title)+(str(r.sku)?" · "+str(r.sku):""),kind:fr?"Article":"Item",href:"/workforce/stores/items/"+str(r.itemId)})),
  ...(hits??[]).filter(r=>str(r.lot)).map((r,i)=>({key:"B"+str(r.itemId)+str(r.lot)+i,label:str(r.lot)+" · "+str(r.title),kind:fr?"Lot":"Batch",href:"/workforce/stores/items/"+str(r.itemId)}))];
 const unique=found.filter((f,i)=>found.findIndex(x=>x.key===f.key)===i);
 return <StockDialog open={open} title={w.find} lang={lang} onClose={onClose}>
  <form onSubmit={e=>{e.preventDefault();void run();}}>
   <label className={css.field}>{role==="requester"?w.findLabelDept:w.findLabel}<input autoFocus value={q} onChange={e=>{setQ(e.target.value);setHits(null);}} autoComplete="off"/></label>
  </form>
  {items===null&&reqs===null&&<Line>{w.unread}</Line>}
  {n&&(unique.length?<Table caption={w.result} cols={[w.result,""]} rows={unique.map(f=>({key:f.key,cells:[<span key="l"><b>{f.label}</b><small className={css.sub}>{f.kind}</small></span>,
    <Link key="o" className={cx("button-secondary",css.rowBtn)} href={f.href} onClick={()=>rememberStockRecord(f.href,f.label)}><ArrowRight aria-hidden="true"/>{w.open}</Link>]}))}/>
   :<Empty>{w.found}</Empty>)}
 </StockDialog>;
}

export function StockOfficeHome({user,area,profile}:{user:string|null;area:"M21"|"M22";profile?:string|null}){
 const lang=useLang();const w=HOME[lang];const role:HomeRole=area==="M21"?"procurement":profile==="R29M"?"manager":profile==="R29A"?"auditor":profile==="R29D"?"requester":"storekeeper";const seal=useHomeSeal();
 const staff=useStaffNames();
 // S342/S355: remember the role for Help, and read the last record opened in this tab for Resume (after mount: sessionStorage).
 const [resume,setResume]=useState<{href:string;label:string}|null>(null);
 useEffect(()=>{rememberStockRole(role);setResume(lastStockRecord());},[role]);
 const [finding,setFinding]=useState(false);
 const [rows,setRows]=useState<StockRequestSummary[]|null|undefined>(undefined);
 const load=useCallback(()=>{if(role!=="storekeeper")return;listRequests({scope:"queue"}).then(setRows,e=>{void failure(e);setRows(null);});},[role]);
 useEffect(load,[load]);
 useEffect(()=>{const id=setInterval(()=>{if(document.visibilityState==="visible")load();},30000);return ()=>clearInterval(id);},[load]);
 // S344: a requester's title line names their department: the unit of their own requests (stock request service, scope=mine).
 const [mine,setMine]=useState<StockRequestSummary[]|null>(null);
 useEffect(()=>{if(role!=="requester")return;let live=true;listRequests({scope:"mine"}).then(r=>{if(live)setMine(r);},()=>{if(live)setMine(null);});return ()=>{live=false;};},[role]);
 const department=mine&&mine.length?mine[0].unitCode:null;
 // S344: a storekeeper's title line names their store: the latest keeper assignment naming them (forms/my-store). None: role alone.
 const [myStore,setMyStore]=useState<string|null>(null);
 useEffect(()=>{if(role!=="storekeeper"&&role!=="manager")return;let live=true;(async()=>{const {call}=await import("../../lib/facility-configuration/api");
  try{const r=await call<{storeRef?:string|null}>("M22/stores/office/forms/my-store");if(live)setMyStore(r&&typeof r.storeRef==="string"&&r.storeRef?r.storeRef:null);}catch{if(live)setMyStore(null);}})();
  return ()=>{live=false;};},[role]);
 const [tab,setTab]=useState(0);const queueCounts=useQueueCounts(role);
 // Alerts, buying figures, charts and latest activity from the recorded reads (reorder/expiry for stores, orders/three-way/budgets/delivery
 // performance for buying, ward consumption for issues, audit trail for both). A failed read shows the honest line, never a zero figure.
 type Extra={low:number|null;expiring:number|null;orders:number|null;ordersValue:string|null;waiting:number|null;adjPending:number|null;quarantine:number|null;coldAlarms:number|null;outOfStock:number|null;
  vitalOut:{itemId:string;title:string}[]|null;stockValue:string|null;stockValueCurrency:string;byClass:[string,number][]|null;
  activity:{at:string;who:string;ref?:string;what:string}[]|null;toBuy:number|null;budgetLeft:string|null;budgetUsed:[string,number][]|null;onTime:[string,number][]|null;onTimeAll:number|null;issued:[string,number][]|null;approvals:number|null};
 const [extra,setExtra]=useState<Extra>(()=>({low:null,expiring:null,orders:null,ordersValue:null,waiting:null,adjPending:null,quarantine:null,coldAlarms:null,outOfStock:null,vitalOut:null,stockValue:null,stockValueCurrency:"",byClass:null,activity:null,toBuy:null,budgetLeft:null,budgetUsed:null,onTime:null,onTimeAll:null,issued:null,approvals:null}));
 useEffect(()=>{let live=true;(async()=>{
  const {call}=await import("../../lib/facility-configuration/api");
  const get=async(p:string)=>{try{return await call<Record<string,unknown>[]>(p);}catch{return null;}};
  const one=async(p:string)=>{try{return await call<Record<string,unknown>>(p);}catch{return null;}};
  const buying=role==="procurement";
  const [reorder,expiry,orders,threeWay,audit,adj,held,temps,items]=buying?[get("M22/stores/reports/reorder?limit=100"),null,get("M21/procurement/office/orders?limit=100"),get("M21/procurement/office/three-way?limit=100"),get("M22/stores/office/audit?limit=5"),null,null,null,get("M22/stores/office/items-overview?limit=100")]
   :[get("M22/stores/reports/reorder?limit=100"),get("M22/stores/reports/expiry?limit=100"),get("M21/procurement/office/orders?limit=100"),null,get("M22/stores/office/audit?limit=5"),
     get("M22/stores/adjustments?state=PENDING&limit=100"),get("M22/stores/office/held-batches?limit=100"),
     get("M22/stores/office/temperature?limit=100"),get("M22/stores/office/items-overview?limit=100")];
  // S345/S346: buying reads (reorder suggestions not yet bought, budgets, supplier delivery performance); S347: issues per department.
  const [suggest,budgets,delivery,ward,approvals]=await Promise.all([buying?one("M22/stores/office/reorder-suggestions?limit=1"):null,buying||role==="auditor"?get("M21/procurement/office/budgets?limit=100"):null,
   buying?one("M21/procurement/office/delivery-performance"):null,role==="storekeeper"?get("M22/stores/office/ward-consumption?limit=100"):null,
   role==="manager"||role==="auditor"?one("M22/stores/office/approvals"):null]);
  const [r,e,o,t,a,adjRows,heldRows,tempRows,itemRows]=await Promise.all([reorder,expiry,orders,threeWay,audit,adj,held,temps,items]);
  if(!live)return;
  const vitalOut=itemRows?itemRows.filter(x=>x.venClass==="V"&&Number(x.available??0)===0).map(x=>({itemId:String(x.itemId??""),title:String(x.title??x.sku??"")})):null;
  let stockValue:string|null=null,stockValueCurrency="",byClass:[string,number][]|null=null;
  if(itemRows){
   const priced=itemRows.filter(x=>x.stockValueMinor!=null&&x.stockValueMinor!==""&&Number(x.stockValueMinor)>0);
   if(priced.length){stockValue=String(priced.reduce((s,x)=>s+Number(x.stockValueMinor),0));stockValueCurrency=String(priced.find(x=>x.costCurrency)?.costCurrency??"");
    const sums=new Map<string,number>();priced.forEach(x=>{const k=String(x.stockClass||"—").replace(/_/g," ");sums.set(k,(sums.get(k)??0)+Number(x.stockValueMinor));});
    byClass=[...sums].sort((x,y)=>y[1]-x[1]);}
  }
  // A money sum is shown only when every row shares one currency: amounts in two currencies are never added together.
  const sumMoney=(list:Record<string,unknown>[],field:string):string|null=>{const cur=new Set(list.map(x=>String(x.currency??"").trim()));if(cur.size>1)return null;
   return stockMoney(list.reduce((n,x)=>n+Number(x[field]??0),0),[...cur][0]||null,lang);};
  const ordered=o?o.filter(x=>x.state==="ORDERED"):null;
  const counts=suggest&&typeof suggest.counts==="object"&&suggest.counts?suggest.counts as Record<string,unknown>:null;
  const perf=delivery&&Array.isArray(delivery.bySupplier)?(delivery.bySupplier as Record<string,unknown>[]).filter(x=>x.onTimePercent!=null).map(x=>[String(x.supplierTitle||x.supplierRef||""),Math.round(Number(x.onTimePercent))] as [string,number]).slice(0,10):null;
  setExtra({low:r?r.filter(x=>x.belowReorderPoint===true).length:null,expiring:e?e.length:null,
   orders:ordered?ordered.length:null,ordersValue:ordered&&ordered.length?sumMoney(ordered,"amountMinor"):null,waiting:t?t.filter(x=>x.state==="WAITING").length:null,
   adjPending:adjRows?adjRows.length:null,quarantine:heldRows?heldRows.length:null,
   coldAlarms:tempRows?tempRows.filter(x=>x.result==="ALARM").length:null,outOfStock:itemRows?itemRows.filter(x=>x.available!=null&&Number(x.available)<=0).length:null,
   vitalOut,stockValue,stockValueCurrency,byClass,
   toBuy:counts?Number(counts.NOT_YET_BOUGHT??0):null,budgetLeft:budgets&&budgets.length?sumMoney(budgets,"remainingMinor"):null,
   budgetUsed:budgets?budgets.filter(x=>Number(x.limitMinor??0)>0).slice(0,7).map(x=>[String(x.costCentre??""),Math.round((Number(x.limitMinor)-Number(x.remainingMinor??x.limitMinor))/Number(x.limitMinor)*100)] as [string,number]):null,
   onTime:perf,onTimeAll:delivery&&delivery.onTimePercent!=null?Number(delivery.onTimePercent):null,issued:issuedByDepartment(ward),
   approvals:approvals&&typeof approvals.total==="number"?approvals.total:null,
   activity:a?a.map(x=>({at:String(x.occurredAt??""),who:String(x.actor??""),ref:String(x.actorRef??""),what:activityPhrase(String(x.action??""),String(x.itemTitle??""),String(x.fromStatus??""),String(x.toStatus??""),lang==="fr")})):null});
 })();return ()=>{live=false;};},[role,lang]);
 const facilityZone=useFacilityProfile().timeZone;
 // S351: date and time of each activity line in the hospital time zone (setting), the person's name, and a phrase.
 const atText=(iso:string)=>{const d=new Date(iso);return isNaN(d.getTime())?iso:new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{dateStyle:"short",timeStyle:"short",timeZone:facilityZone||undefined}).format(d);};
 const nameOf=(id:string)=>{if(!id)return "—";const p=staff.people.find(x=>x.practitionerId.toLowerCase()===id.toLowerCase());return p?.displayName??w.someone;};
 const today=useMemo(()=>new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:facilityZone||undefined}).format(new Date()),[lang,facilityZone]);
 const rank=(r:StockRequestSummary)=>r.priority==="EMERGENCY"?0:r.priority==="URGENT"?1:2;
 const urgentFirst=(list:StockRequestSummary[]|null)=>list?[...list].sort((x,y)=>rank(x)-rank(y)||String(x.createdAt).localeCompare(String(y.createdAt))):null;
 const toPick=urgentFirst(rows?rows.filter(r=>r.status==="APPROVED"||r.status==="PART_ISSUED"):null),toIssue=urgentFirst(rows?rows.filter(r=>r.status==="PICKED"):null);
 const open=urgentFirst(rows?rows.filter(r=>r.status==="SUBMITTED"||r.status==="APPROVED"||r.status==="PICKED"||r.status==="PART_ISSUED"):null);
 const waitingText=(iso:string)=>{const ms=Date.now()-new Date(iso).getTime();if(!Number.isFinite(ms)||ms<0)return "—";
  const mins=Math.floor(ms/60000),h=Math.floor(mins/60),d=Math.floor(h/24);
  if(d>0)return lang==="fr"?`${d} j ${h%24} h`:`${d}d ${h%24}h`;
  if(h>0)return lang==="fr"?`${h} h ${mins%60} min`:`${h}h ${mins%60}m`;
  return lang==="fr"?`${mins} min`:`${mins}m`;};
 const stockValueText=extra.stockValue!==null?stockMoney(Number(extra.stockValue),/^[A-Z]{3}$/.test(extra.stockValueCurrency)?extra.stockValueCurrency:null,lang):null;
 const next=(toPick??[])[0]??(toIssue??[])[0];
 const value=(n:StockRequestSummary[]|null|undefined)=>n?n.length:"—";
 const kpis=w.kpis[role].map(([label,sub],i)=>({key:label,icon:KPI_ICONS[role][i],label,
  value:role==="storekeeper"&&i===0?value(toPick):role==="storekeeper"&&i===1?value(toIssue)
   :role==="storekeeper"&&i===2?(extra.orders!==null?extra.orders:"—")
   :role==="storekeeper"&&i===3?(extra.low!==null?extra.low:"—"):role==="storekeeper"&&i===4?(extra.expiring!==null?extra.expiring:"—")
   :role==="procurement"&&i===0?(extra.toBuy!==null?extra.toBuy:"—")
   :role==="procurement"&&i===1?(extra.orders!==null?extra.orders:"—"):role==="procurement"&&i===2?(extra.waiting!==null?extra.waiting:"—")
   :role==="procurement"&&i===3?(extra.budgetLeft??"—"):"—",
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
 const alertsUnread=role==="requester"?mine===null:role==="procurement"?extra.low===null&&extra.waiting===null:extra.low===null&&extra.expiring===null;
 const takeNextHref=next?OFFICE_BASE+"/"+next.requestNo:null;
 return <div className={seal.on?glassClass:undefined} style={seal.style}><StockShell><div data-stock-home={role}>
  <div className={css.homeTop}>
   <div className={css.welcome}><span>{w.welcome}</span><b role="heading" aria-level={1}>{user??""}</b><span>{w[role]}{role==="requester"&&department?" · "+department:""}{role!=="requester"&&myStore?" · "+myStore:""} · {today}</span></div>
   {role==="requester"?<Link className={cx("button-primary",css.big)} href="/workforce/stock-requests/new"><CirclePlus aria-hidden="true"/>{lang==="fr"?"Nouvelle demande":"New request"}</Link>
    :role==="manager"||role==="auditor"?<Link className={cx("button-primary",css.big)} href={stockHref("approval-queue")}><Play aria-hidden="true"/>{lang==="fr"?"Prendre la prochaine approbation":"Take next approval"}</Link>
    :role==="procurement"?<Link className={cx("button-primary",css.big)} href={stockHref("reorder")}><Play aria-hidden="true"/>{lang==="fr"?"Prendre le prochain achat":"Take next purchase"}</Link>
    :takeNextHref?<Link className={cx("button-primary",css.big)} href={takeNextHref} onClick={()=>rememberStockRecord(takeNextHref,next!.requestNo)}><Play aria-hidden="true"/>{w.takeNext}</Link>
    :<button type="button" className={cx("button-primary",css.big)} disabled title={w.nothing}><Play aria-hidden="true"/>{w.takeNext}</button>}
   <button type="button" className={cx("button-secondary",css.big)} onClick={()=>setFinding(true)}><Search aria-hidden="true"/>{w.find}</button>
   {resume?<Link className={cx("button-secondary",css.big)} href={resume.href}><History aria-hidden="true"/>{w.resume+(resume.label?" "+resume.label:"")}</Link>
    :<button type="button" className={cx("button-secondary",css.big)} disabled title={w.resumeNone}><RotateCcw aria-hidden="true"/>{w.resume}</button>}
  </div>
  <FindDialog open={finding} onClose={()=>setFinding(false)} lang={lang} role={role}/>
  {/* S350: one critical line naming every vital item that is out, for every office role but the requester (drawing). The full list is named, never cut. */}
  {role!=="requester"&&extra.vitalOut&&extra.vitalOut.length>0&&<CriticalAlerts label={w.alerts}><CriticalAlert id="vital-out" title={w.vitalOut(extra.vitalOut.map(v=>v.title).join(", "))} href={stockHref("items")} actionLabel={w.open}/></CriticalAlerts>}
  {role==="manager"||role==="auditor"||role==="requester"?<RoleHomeFigures role={role} lang={lang}/>:<Kpis label={w[role]} items={kpis}/>}
  <div className={css.split}>
   <section className={cx(css.card,css.flush)} aria-label={w.tabs[role][tab]}>
    <Tabs label={w[role]} items={tabs} active={String(tab)} onChange={k=>setTab(+k)}/>
    {list===undefined?(HOME_QUEUES[role][tab]?<HomeQueue key={role+tab} q={HOME_QUEUES[role][tab]} lang={lang} caption={w.tabs[role][tab]}/>:<Empty>{w.missing+w.noList}</Empty>)
     :rows===null?<StateMessage kind="unavailable" lang={lang} message={lang==="fr"?"Cette liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.":"This list could not be read. This does not mean it is empty."} onRetry={load}/>
     :list===null?<StateMessage kind="loading" lang={lang} message={lang==="fr"?"Chargement…":"Loading…"}/>
     :list.length===0?<Empty>{w.nothing}</Empty>
     // S352: drawn head "N waiting, urgent first", the first 10 rows, and the waiting time under the request number (no separate column).
     :<><QueueHead caption={w.tabs[role][tab]} n={list.length} lang={lang}/><Table caption={w.tabs[role][tab]} cols={[w.record,w.state,""]} rows={list.slice(0,10).map(r=>({key:r.requestNo,cells:[
      <span key="r"><Link className={css.link} href={OFFICE_BASE+"/"+r.requestNo} onClick={()=>rememberStockRecord(OFFICE_BASE+"/"+r.requestNo,r.requestNo)}>{r.requestNo}</Link><small className={css.sub}>{r.unitCode} · {waitingText(r.createdAt)}</small></span>,
      <span key="st" className={css.pills}><OfficeStatusTag status={r.status} lang={lang}/><OfficePriorityTag priority={r.priority} lang={lang}/></span>,
      <GoButton key="a" row primary={r.status!=="SUBMITTED"} href={OFFICE_BASE+"/"+r.requestNo} icon={r.status==="PICKED"?FileOutput:r.status==="SUBMITTED"?Inbox:ShoppingBasket}
       label={r.status==="PICKED"?w.issue:r.status==="SUBMITTED"?w.open:w.pick} onClick={()=>rememberStockRecord(OFFICE_BASE+"/"+r.requestNo,r.requestNo)}/>]}))}/></>}
   </section>
   <Card id="stock-home-alerts" title={w.alerts}>{alertsUnread?<Line>{w.unread}</Line>:<AlertRows items={alertRows} lang={lang} none={w.noAlertsNow}/>}</Card>
  </div>
  <div className={css.grid}>
   {w.cards[role].map((c,i)=><Card key={c} id={"stock-home-card-"+i} title={c}>{
    role==="storekeeper"&&i===0?(stockValueText?<><Line>{stockValueText}</Line>{extra.byClass&&extra.byClass.length>0&&<StockRing label={c} data={extra.byClass.slice(0,8)} show={n=>stockMoney(n,/^[A-Z]{3}$/.test(extra.stockValueCurrency)?extra.stockValueCurrency:null,lang)}/>}</>:<Line>{w.unread}</Line>)
    :role==="storekeeper"&&i===1?(extra.issued&&extra.issued.length?<Bars label={c} data={extra.issued}/>:<Line>{extra.issued?(lang==="fr"?"Rien n’a encore été servi aux services.":"Nothing has been issued to departments yet."):w.unread}</Line>)
    :role==="procurement"&&i===0?(extra.budgetUsed&&extra.budgetUsed.length?<Bars label={c} data={extra.budgetUsed}/>:<Line>{extra.budgetUsed?(lang==="fr"?"Aucun budget n’est encore fixé.":"No budget is set yet."):w.unread}</Line>)
    :role==="procurement"&&i===1?(extra.onTime&&extra.onTime.length?<><Line>{(lang==="fr"?"À temps : ":"On time: ")+(extra.onTimeAll!==null?Math.round(extra.onTimeAll)+" %":"—")}</Line><Cols label={c} data={extra.onTime}/></>
      :<Line>{extra.onTime?(lang==="fr"?"Aucune livraison avec une date prévue n’est encore reçue.":"No delivery with a due date has been received yet."):w.unread}</Line>)
    :<Line>{w.missing+w.noFigure}</Line>}</Card>)}
   <Card id="stock-home-latest" title={w.latest}>{extra.activity===null?<Line>{w.unread}</Line>:extra.activity.length===0?<Line>{w.nothing}</Line>:
    <Table caption={w.latest} cols={[w.when,w.who,w.what]} rows={extra.activity.map((a,i)=>({key:String(i),cells:[atText(a.at),/* S351: staff ID from the audit read when the name list has no match */ (()=>{const n=nameOf(a.who);return n===w.someone&&a.ref?a.ref:n;})(),a.what]}))}/>}</Card>
  </div>
   </div></StockShell></div>;
}
