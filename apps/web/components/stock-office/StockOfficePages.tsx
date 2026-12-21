"use client";
/**
 * The stock office as the owner drew it (7-stock-office.html, 13 December 2026): the role homes (storekeeper, procurement officer), Scan,
 * Help, and every drawn page whose data no service gives yet. Those pages keep their drawn head, count tiles, chips, filters, columns and
 * cards, with one honest line naming what is missing and, where the work is already done on an existing stores or procurement screen, a
 * link to that screen under the drawn list. Request figures come only from the stock request service; nothing is made up.
 */
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import {CirclePlus,Activity,ArrowLeftRight,ArrowRight,ArrowRightLeft,BookOpen,Box,BriefcaseMedical,Calculator,CalendarClock,ChartColumn,CircleHelp,ClipboardCheck,Diff,FileBadge,FileOutput,
 FilePlus,FileSpreadsheet,GitCompare,HeartHandshake,History,Inbox,Layers,ListOrdered,Lock,LockKeyhole,MessageSquareWarning,OctagonAlert,PackageMinus,PiggyBank,Play,ReceiptText,
 Replace,RotateCcw,Route,Scale,ScanBarcode,Search,Settings,Shapes,ShoppingBasket,ShoppingCart,SlidersHorizontal,Store,Thermometer,Trash2,Truck,Undo2,Warehouse} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {failure,listRequests,type StockRequestSummary} from "../../lib/stock-requests/api";

import {CriticalAlert,CriticalAlerts,StateMessage} from "../dashboards/kit";
import {Bars,Card,Empty,GoButton,Head,Kpis,Line,SpecPage,Table,Tabs,cx,drawnCss as css,glassClass,type Icon,type Lang} from "../drawn-work/DrawnWork";
import {StockShell} from "./StockShell";
import {StockFormBar} from "./StockDrawnForms";
import {HOME_QUEUES,HomeQueue,RoleHomeFigures,TAB_ICONS,useQueueCounts} from "./StockHomeQueues";
import {PROCUREMENT_PAGES,STOCK_EXISTING,STOCK_SPEC,type StockSpecPage} from "./stock-office-text";
import {OFFICE_BASE} from "../stores/StockRequestQueue";
import {OfficePriorityTag,OfficeStatusTag} from "../stores/OfficeTags";
import {useHomeSeal} from "../../lib/nursing/home-seal";
import {useFacilityProfile} from "../../lib/facility-profile";
import {useStockDisplay} from "./StockOfficeShared";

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

/** Drawn Scan page: one typed/scanned code against SKU or lot (M22 office barcode read). */
type ScanRow=Record<string,unknown>;
export function StockScan(){
 const lang=useLang();const fr=lang==="fr";
 const [code,setCode]=useState("");const [rows,setRows]=useState<ScanRow[]|null>(null);const [failed,setFailed]=useState(false);const [busy,setBusy]=useState(false);
 const go=async(typed?:string)=>{const c=(typed??code).trim();if(!c)return;setBusy(true);setFailed(false);
  try{const {call}=await import("../../lib/facility-configuration/api");const found=await call<ScanRow[]>("M22/stores/office/barcode?code="+encodeURIComponent(c));setRows(found);}
  catch{setRows(null);setFailed(true);}finally{setBusy(false);}};
 // The item codes a scanner reads: the stores item list (GET M22/stores/office/items-overview, m22:read). null = could not be read.
 const [codes,setCodes]=useState<ScanRow[]|null|undefined>(undefined);
 useEffect(()=>{let live=true;(async()=>{try{const {call}=await import("../../lib/facility-configuration/api");const r=await call<ScanRow[]>("M22/stores/office/items-overview?limit=100");if(live)setCodes(r);}catch{if(live)setCodes(null);}})();return ()=>{live=false;};},[]);
 const str=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
 return <StockShell>
  <Head variant="stock" icon={ScanBarcode} title={fr?"Scanner":"Scan"} sub={fr?"Scannez ou saisissez un code article ou un numéro de lot. Un lecteur USB écrit dans cette case. La lecture par caméra reste à construire":"Scan or type an item code or batch number. A USB scanner types into this box. Camera scanning is to be built"}/>
  <section className={cx(css.card,css.flush)} aria-label={fr?"Saisir un code":"Enter a code"}>
   <div className={css.bar}><label className={css.search}><ScanBarcode aria-hidden="true"/><input type="search" value={code} onChange={e=>setCode(e.target.value)}
    onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();void go();}}} placeholder={fr?"Saisir un code article ou un lot":"Enter an item code or batch"} aria-label={fr?"Saisir un code article ou un lot":"Enter an item code or batch"}/></label>
    <button type="button" className={cx("button-primary",css.btn)} disabled={busy||!code.trim()} onClick={()=>void go()}>{fr?"Rechercher":"Look up"}</button></div>
   {failed?<StateMessage kind="unavailable" lang={lang} message={fr?"Cette recherche n’a pas pu être lue.":"This lookup could not be read."} onRetry={()=>void go()}/>
    :rows===null?<Empty>{fr?"Scannez un code pour voir le stock correspondant.":"Scan a code to see matching stock."}</Empty>
    :rows.length===0?<><Table caption={fr?"Scanner":"Scan"} cols={[fr?"Article":"Item",fr?"Lot":"Batch",fr?"Casier":"Bin",fr?"Disponible":"Available",""]}rows={[]}/><Empty>{fr?"Aucun stock pour ce code.":"No stock for this code."}</Empty></>
    :<Table caption={fr?"Scanner":"Scan"} cols={[fr?"Article":"Item",fr?"Lot":"Batch",fr?"Casier":"Bin",fr?"Disponible":"Available",fr?"Péremption":"Expiry",""]}
     rows={rows.map((r,i)=>({key:str(r.itemId)+str(r.lot)+i,cells:[<span key="t"><b>{str(r.title)}</b><small className={css.sub}>{str(r.sku)}</small></span>,str(r.lot),str(r.bin),typeof r.available==="number"?r.available:"—",str(r.expiryDate)||"—",
      <Link key="o" className={cx("button-secondary",css.rowBtn)} href={"/workforce/stores/items/"+str(r.itemId)}>{fr?"Ouvrir":"Open"}</Link>]}))}/>}
     </section>
  <Card id="stock-scan-samples" title={fr?"Codes-barres":"Sample barcodes"}>{codes===undefined?<Line>{fr?"Chargement…":"Loading…"}</Line>
   :codes===null?<Line>{fr?"La liste des codes des articles n’a pas pu être lue. Saisissez ou scannez un code ci-dessus.":"The item code list could not be read. Type or scan a code above."}</Line>
   :codes.filter(r=>str(r.sku)).length===0?<Line>{fr?"Aucun article n’a encore de code.":"No item has a code yet."}</Line>
   :<div className={css.bar}>{codes.filter(r=>str(r.sku)).slice(0,24).map(r=><button key={str(r.itemId)} type="button" className={cx("button-secondary",css.rowBtn)} title={str(r.title)}
     onClick={()=>{setCode(str(r.sku));void go(str(r.sku));}}><ScanBarcode aria-hidden="true"/>{str(r.sku)}</button>)}</div>}</Card>
 </StockShell>;
}

/** Drawn Help page ("Your day"). */
export function StockHelp(){
 const lang=useLang();const fr=lang==="fr";
 const steps=fr?["Ouvrez la file des demandes. Les urgentes sont en tête.","Préparez : le lot qui périme en premier est proposé.","Servez. Le service confirme ce qui est arrivé.","Recevez les livraisons sur le bon de commande.","Comptez sans regarder les chiffres du système."]
  :["Open Request queue. Urgent ones are first.","Pick: the batch that expires first is offered.","Issue. The department confirms what arrived.","Receive deliveries against the purchase order.","Count without looking at system figures."];
 return <StockShell>
  <Head variant="stock" icon={CircleHelp} title={fr?"Aide":"Help"} sub={fr?"Magasinier":"Storekeeper"}/>
  <Card id="stock-help-day" title={fr?"Votre journée":"Your day"}><ol className="help">{steps.map(s=><li key={s}>{s}</li>)}</ol></Card>
 </StockShell>;
}

// ---------------- the role homes (My work) ----------------
type HomeRole="storekeeper"|"procurement"|"manager"|"auditor"|"requester";
const HOME={
 en:{welcome:"Welcome back,",takeNext:"Take next request",find:"Find",resume:"Resume",resumeNone:"Nothing to resume yet: open a record first.",
  storekeeper:"Storekeeper",procurement:"Procurement officer",manager:"Stores manager",auditor:"Auditor / approver",requester:"Requester",record:"Record",state:"State",when:"When",who:"Who",what:"What",alerts:"Alerts",latest:"Latest activity",
  kpis:{manager:[],auditor:[],requester:[],storekeeper:[["To pick","approved requests"],["To issue","picked"],["Deliveries due","purchase orders"],["Low stock","items"],["Expiring or expired","batches"]],
   procurement:[["To buy","low and not ordered"],["Orders open",""],["Invoices to match",""],["Budget left","all categories"]]},
  tabs:{manager:["Approval queue","Request queue","Inspection queue"],auditor:["Approval queue","Sign-off queue"],requester:["Request queue","Delivery queue","Top-up queue"],storekeeper:["Request queue","Picking queue","Receiving queue","Return queue","Transfer queue","Count and disposal queue"],procurement:["Buying queue","Quotation queue","Order queue","Delivery queue","Invoice queue"]},
  cards:{manager:[],auditor:[],requester:[],storekeeper:["Stock value by category","Issued to departments"],procurement:["Budget used, %","Supplier on-time delivery"]},
  missing:"Not available yet: ",noList:"no list of this exists yet.",noFigure:"this figure is not given by any service yet.",noActivity:"no activity list exists yet.",noAlerts:"no stock alerts exist yet.",
  nothing:"Nothing waiting.",pick:"Pick",issue:"Issue",open:"Open",waitingTime:"Waiting",adjQ:(n:number)=>`${n} adjustment(s) waiting for approval.`,quarQ:(n:number)=>`${n} quarantined batch(es) held.`,coldQ:(n:number)=>`${n} cold-chain alarm(s) in the log.`,vitalOut:(t:string)=>`Vital stock out: ${t}`},
 fr:{welcome:"Bon retour,",takeNext:"Prendre la demande suivante",find:"Trouver",resume:"Reprendre",resumeNone:"Rien à reprendre : ouvrez d’abord un dossier.",
  storekeeper:"Magasinier",procurement:"Responsable des achats",manager:"Responsable des magasins",auditor:"Auditeur / approbateur",requester:"Demandeur",record:"Dossier",state:"État",when:"Quand",who:"Qui",what:"Objet",alerts:"Alertes",latest:"Activité récente",
  kpis:{manager:[],auditor:[],requester:[],storekeeper:[["À prélever","demandes approuvées"],["À sortir","préparées"],["Livraisons attendues","bons de commande"],["Stock bas","articles"],["Périmé ou bientôt périmé","lots"]],
   procurement:[["À acheter","bas et non commandés"],["Commandes ouvertes",""],["Factures à rapprocher",""],["Budget restant","toutes catégories"]]},
  tabs:{manager:["File d’approbation","File des demandes","File d’inspection"],auditor:["File d’approbation","File des visas"],requester:["File des demandes","File des livraisons","File de réapprovisionnement"],storekeeper:["File des demandes","File de prélèvement","File de réception","File des retours","File des transferts","File des inventaires et destructions"],procurement:["File des achats","File des devis","File des commandes","File des livraisons","File des factures"]},
  cards:{manager:[],auditor:[],requester:[],storekeeper:["Valeur du stock par catégorie","Servi aux services"],procurement:["Budget utilisé, %","Livraisons des fournisseurs à temps"]},
  missing:"Pas encore disponible : ",noList:"aucune liste n’existe encore.",noFigure:"aucun service ne donne encore ce chiffre.",noActivity:"aucune liste d’activité n’existe encore.",noAlerts:"aucune alerte du magasin n’existe encore.",
  nothing:"Rien en attente.",pick:"Prélever",issue:"Sortie",open:"Ouvrir",waitingTime:"Attente",adjQ:(n:number)=>`${n} ajustement(s) en attente d’approbation.`,quarQ:(n:number)=>`${n} lot(s) en quarantaine bloqués.`,coldQ:(n:number)=>`${n} alarme(s) de chaîne du froid dans le journal.`,vitalOut:(t:string)=>`Rupture vitale : ${t}`},
};
const KPI_ICONS:Record<HomeRole,Icon[]>={manager:[],auditor:[],requester:[],storekeeper:[ShoppingBasket,FileOutput,Truck,Box,CalendarClock],procurement:[ShoppingCart,ReceiptText,ReceiptText,PiggyBank]};

export function StockOfficeHome({user,area,profile}:{user:string|null;area:"M21"|"M22";profile?:string|null}){
 const lang=useLang();const w=HOME[lang];const role:HomeRole=area==="M21"?"procurement":profile==="R29M"?"manager":profile==="R29A"?"auditor":profile==="R29D"?"requester":"storekeeper";const seal=useHomeSeal();
 const [rows,setRows]=useState<StockRequestSummary[]|null|undefined>(undefined);
 const load=useCallback(()=>{if(role!=="storekeeper")return;listRequests({scope:"queue"}).then(setRows,e=>{void failure(e);setRows(null);});},[role]);
 useEffect(load,[load]);
 useEffect(()=>{const id=setInterval(()=>{if(document.visibilityState==="visible")load();},30000);return ()=>clearInterval(id);},[load]);
 const [tab,setTab]=useState(0);const queueCounts=useQueueCounts(role);
 // Alerts and latest activity from the recorded reads (reorder/expiry for stores, orders/three-way
 // for buying, audit trail for both). A failed read shows the honest line, never a zero figure.
 const [extra,setExtra]=useState<{low:number|null;expiring:number|null;orders:number|null;waiting:number|null;adjPending:number|null;quarantine:number|null;coldAlarms:number|null;vitalOut:{itemId:string;title:string}[]|null;stockValue:string|null;stockValueCurrency:string;byClass:[string,number][]|null;activity:{at:string;who:string;what:string}[]|null}>(()=>({low:null,expiring:null,orders:null,waiting:null,adjPending:null,quarantine:null,coldAlarms:null,vitalOut:null,stockValue:null,stockValueCurrency:"",byClass:null,activity:null}));
 useEffect(()=>{let live=true;(async()=>{
  const {call}=await import("../../lib/facility-configuration/api");
  const get=async(p:string)=>{try{return await call<Record<string,unknown>[]>(p);}catch{return null;}};
  const [reorder,expiry,orders,threeWay,audit,adj,held,temps,items]=role==="procurement"?[null,null,get("M21/procurement/office/orders?limit=100"),get("M21/procurement/office/three-way?limit=100"),get("M22/stores/office/audit?limit=5"),null,null,null,get("M22/stores/office/items-overview?limit=100")]
   :[get("M22/stores/reports/reorder?limit=100"),get("M22/stores/reports/expiry?limit=100"),get("M21/procurement/office/orders?limit=100"),null,get("M22/stores/office/audit?limit=5"),
     get("M22/stores/adjustments?state=PENDING&limit=100"),get("M22/stores/office/held-batches?limit=100"),
     get("M22/stores/office/temperature?limit=100"),get("M22/stores/office/items-overview?limit=100")];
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
  setExtra({low:r?r.filter(x=>x.belowReorderPoint===true).length:null,expiring:e?e.length:null,
   orders:o?o.filter(x=>x.state==="ORDERED").length:null,waiting:t?t.filter(x=>x.state==="WAITING").length:null,
   adjPending:adjRows?adjRows.length:null,quarantine:heldRows?heldRows.length:null,
   coldAlarms:tempRows?tempRows.filter(x=>x.result==="ALARM").length:null,
   vitalOut,stockValue,stockValueCurrency,byClass,
   activity:a?a.map(x=>({at:String(x.occurredAt??""),who:String(x.actor??"").slice(0,8),what:String(x.action??"")})):null});
 })();return ()=>{live=false;};},[role]);
 const facilityZone=useFacilityProfile().timeZone;
 // S351: date and time of each activity line in the hospital time zone (setting), not the raw date.
 const atText=(iso:string)=>{const d=new Date(iso);return isNaN(d.getTime())?iso:new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{dateStyle:"short",timeStyle:"short",timeZone:facilityZone||undefined}).format(d);};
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
 const stockValueText=extra.stockValue!==null?(()=>{const n=Number(extra.stockValue);
  if(/^[A-Z]{3}$/.test(extra.stockValueCurrency)){try{return new Intl.NumberFormat(lang==="fr"?"fr-FR":"en-GB",{style:"currency",currency:extra.stockValueCurrency,currencyDisplay:"code"}).format(n);}catch{/* plain */}}
  return new Intl.NumberFormat(lang==="fr"?"fr-FR":"en-GB").format(n);})():null;
 const next=(toPick??[])[0]??(toIssue??[])[0];
 const value=(n:StockRequestSummary[]|null|undefined)=>n?n.length:"—";
 const kpis=w.kpis[role].map(([label,sub],i)=>({key:label,icon:KPI_ICONS[role][i],label,
  value:role==="storekeeper"&&i===0?value(toPick):role==="storekeeper"&&i===1?value(toIssue)
   :role==="storekeeper"&&i===2?stockHref("reorder")&&extra.orders!==null?extra.orders:"—"
   :role==="storekeeper"&&i===3?(extra.low!==null?extra.low:"—"):role==="storekeeper"&&i===4?(extra.expiring!==null?extra.expiring:"—")
   :role==="procurement"&&i===1?(extra.orders!==null?extra.orders:"—"):role==="procurement"&&i===2?(extra.waiting!==null?extra.waiting:"—"):"—",sub:sub||undefined,
  href:role==="storekeeper"&&i<2?stockHref("picking-queue"):role==="storekeeper"&&i===2?stockHref("receiving-queue"):role==="storekeeper"&&i===3?stockHref("reorder"):role==="storekeeper"&&i===4?stockHref("batches-and-expiry"):role==="procurement"&&i===1?stockHref("purchase-orders"):role==="procurement"&&i===2?stockHref("invoice-matching"):undefined}));
 // Drawn tabs (queueCard() of 7-stock-office.html): an icon and a count on every tab (W4, 18 Dec).
 const tabs=w.tabs[role].map((label,i)=>({key:String(i),label,icon:TAB_ICONS[role][i],count:role==="storekeeper"&&rows&&i===0?open!.length:role==="storekeeper"&&rows&&i===1?toPick!.length+toIssue!.length:queueCounts[i]}));
 const list=role==="storekeeper"&&tab===0?open:role==="storekeeper"&&tab===1&&toPick&&toIssue?[...toPick,...toIssue]:undefined;
 return <div className={seal.on?glassClass:undefined} style={seal.style}><StockShell><div data-stock-home={role}>
  <div className={css.homeTop}>
   <div className={css.welcome}><span>{w.welcome}</span><b role="heading" aria-level={1}>{user??""}</b><span>{w[role]} · {today}</span></div>
   {role==="requester"?<Link className={cx("button-primary",css.big)} href="/workforce/stock-requests/new"><CirclePlus aria-hidden="true"/>{lang==="fr"?"Nouvelle demande":"New request"}</Link>
    :role==="manager"||role==="auditor"?<Link className={cx("button-primary",css.big)} href={stockHref("approval-queue")}><Play aria-hidden="true"/>{lang==="fr"?"Prendre la prochaine approbation":"Take next approval"}</Link>
    :role==="procurement"?<Link className={cx("button-primary",css.big)} href={stockHref("reorder")}><Play aria-hidden="true"/>{lang==="fr"?"Prendre le prochain achat":"Take next purchase"}</Link>
    :next?<Link className={cx("button-primary",css.big)} href={OFFICE_BASE+"/"+next.requestNo}><Play aria-hidden="true"/>{w.takeNext}</Link>
    :<button type="button" className={cx("button-primary",css.big)} disabled title={w.nothing}><Play aria-hidden="true"/>{w.takeNext}</button>}
   <Link className={cx("button-secondary",css.big)} href={stockHref("scan")}><Search aria-hidden="true"/>{w.find}</Link>
   <button type="button" className={cx("button-secondary",css.big)} disabled title={w.resumeNone}><RotateCcw aria-hidden="true"/>{w.resume}</button>
  </div>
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
     :<Table caption={w.tabs[role][tab]} cols={[w.record,w.state,w.waitingTime,""]} rows={list.slice(0,8).map(r=>({key:r.requestNo,cells:[
      <span key="r"><Link className={css.link} href={OFFICE_BASE+"/"+r.requestNo}>{r.requestNo}</Link><small className={css.sub}>{r.unitCode}</small></span>,
      <span key="st" className={css.pills}><OfficeStatusTag status={r.status} lang={lang}/><OfficePriorityTag priority={r.priority} lang={lang}/></span>,waitingText(r.createdAt),
      <GoButton key="a" row primary={r.status!=="SUBMITTED"} href={OFFICE_BASE+"/"+r.requestNo} icon={r.status==="PICKED"?FileOutput:r.status==="SUBMITTED"?Inbox:ShoppingBasket}
       label={r.status==="PICKED"?w.issue:r.status==="SUBMITTED"?w.open:w.pick}/>]}))}/>}
   </section>
   <Card id="stock-home-alerts" title={w.alerts}>{role==="storekeeper"&&extra.low!==null&&extra.low>0?<Line>{lang==="fr"?`${extra.low} article(s) au seuil de commande ou en dessous.`:`${extra.low} item(s) at or below reorder.`}</Line>:null}
    {role==="storekeeper"&&extra.expiring!==null&&extra.expiring>0?<Line>{lang==="fr"?`${extra.expiring} lot(s) périmé(s) ou bientôt périmé(s).`:`${extra.expiring} batch(es) expired or expiring.`}</Line>:null}
    {role==="storekeeper"&&extra.adjPending!==null&&extra.adjPending>0?<Line><Link className={css.link} href={stockHref("adjustments")}>{w.adjQ(extra.adjPending)}</Link></Line>:null}
    {role==="storekeeper"&&extra.quarantine!==null&&extra.quarantine>0?<Line><Link className={css.link} href={stockHref("recall-and-quarantine")}>{w.quarQ(extra.quarantine)}</Link></Line>:null}
    {role==="storekeeper"&&extra.coldAlarms!==null&&extra.coldAlarms>0?<Line><Link className={css.link} href={stockHref("cold-chain")}>{w.coldQ(extra.coldAlarms)}</Link></Line>:null}
    {role==="procurement"&&extra.waiting!==null&&extra.waiting>0?<Line>{lang==="fr"?`${extra.waiting} commande(s) en attente de facture.`:`${extra.waiting} order(s) waiting for an invoice.`}</Line>:null}
    {((role==="storekeeper"&&extra.low===null)||(role==="procurement"&&extra.waiting===null))&&<Line>{w.missing+w.noAlerts}</Line>}
    {(extra.low===0&&extra.expiring===0)||(role==="procurement"&&extra.waiting===0&&extra.orders===0)?<Line>{w.nothing}</Line>:null}</Card>
  </div>
  <div className={css.grid}>
   {w.cards[role].map((c,i)=><Card key={c} id={"stock-home-card-"+i} title={c}>{role==="storekeeper"&&i===0&&stockValueText?<><Line>{stockValueText}</Line>{extra.byClass&&extra.byClass.length>1&&<Bars label={c} data={extra.byClass}/>}</>:<Line>{w.missing+w.noFigure}</Line>}</Card>)}
   <Card id="stock-home-latest" title={w.latest}>{extra.activity===null?<Line>{w.missing+w.noActivity}</Line>:extra.activity.length===0?<Line>{w.nothing}</Line>:
    <Table caption={w.latest} cols={[w.when,w.who,w.what]} rows={extra.activity.map((a,i)=>({key:String(i),cells:[atText(a.at),a.who,a.what]}))}/>}</Card>
  </div>
   </div></StockShell></div>;
}
