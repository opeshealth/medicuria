"use client";
/**
 * The stock office as the owner drew it (7-stock-office.html, 13 December 2026): the role homes (storekeeper, procurement officer), Scan,
 * Help, and every drawn page whose data no service gives yet. Those pages keep their drawn head, count tiles, chips, filters, columns and
 * cards, with one honest line naming what is missing and, where the work is already done on an existing stores or procurement screen, a
 * link to that screen under the drawn list. Request figures come only from the stock request service; nothing is made up.
 */
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import {Activity,ArrowLeftRight,ArrowRight,ArrowRightLeft,BookOpen,Box,BriefcaseMedical,Calculator,CalendarClock,ChartColumn,CircleHelp,ClipboardCheck,Diff,FileBadge,FileOutput,
 FilePlus,FileSpreadsheet,GitCompare,HeartHandshake,History,Inbox,Layers,ListOrdered,Lock,LockKeyhole,MessageSquareWarning,OctagonAlert,PackageMinus,PiggyBank,Play,ReceiptText,
 Replace,RotateCcw,Route,Scale,ScanBarcode,Search,Settings,Shapes,ShoppingBasket,ShoppingCart,SlidersHorizontal,Store,Thermometer,Trash2,Truck,Undo2,Warehouse} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {failure,listRequests,type StockRequestSummary} from "../../lib/stock-requests/api";
import {OFFICE_STATUS} from "../../lib/stock-requests/labels";
import {StateMessage} from "../dashboards/kit";
import {Card,Chips,Empty,GoButton,Head,Kpis,Line,SearchBox,Table,Tabs,cx,drawnCss as css,type Icon,type Lang} from "../drawn-work/DrawnWork";
import {NOT_CONNECTED,StockFormHost,useStockForm} from "./StockForms";
import {STOCK_HEAD,StockHeadActions,exampleRow} from "./StockHeadActions";
import {PROCUREMENT_PAGES,STOCK_SPEC,type StockSpecPage} from "./stock-office-text";
import {OFFICE_BASE} from "../stores/StockRequestQueue";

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
const NOT_YET={en:"Not connected yet: ",fr:"Pas encore relié : "};
const isDateFilter=(f:string)=>/^(From|To|Du|Au|De|À)$/i.test(f.trim());

/** One drawn stock office page with no service yet: every drawn control is on; the lists say they are not connected yet. */
export function StockSpecRoute({page}:{page:StockSpecPage}){
 const lang=useLang();return <StockFormHost lang={lang}><StockSpecBody page={page} lang={lang}/></StockFormHost>;
}
function StockSpecBody({page,lang}:{page:StockSpecPage;lang:Lang}){
 const t=STOCK_SPEC[page][lang];const fr=lang==="fr";
 const [q,setQ]=useState("");const [chip,setChip]=useState(t.chips?.[0]??"");const [tab,setTab]=useState(t.tabs?.[0]??"");const [flt,setFlt]=useState<Record<string,string>>({});
 const missing=NOT_YET[lang]+t.missing;
 return <div className={css.page} data-stock-page={page}>
  <Head variant="stock" icon={STOCK_ICON[page]} title={t.title} sub={t.sub} actions={STOCK_HEAD[page]?<StockHeadActions page={page} lang={lang}/>:undefined}/>
  {t.kpis&&<Kpis label={t.title} items={t.kpis.map(k=>({key:k,icon:STOCK_ICON[page],label:k,value:"—"}))}/>}
  {t.tabs&&<Tabs label={t.title} items={t.tabs.map(c=>({key:c,label:c}))} active={tab} onChange={setTab}/>}
  {(t.lists??[{cols:[]}]).map((l,i)=><section key={i} className={cx(css.card,css.flush)} aria-label={l.title??t.title}>
   {l.title&&<div className={css.bar}><h2 className={css.cardTitle}>{l.title}</h2></div>}
   {i===0&&(t.chips||t.filters)&&<div className={css.bar}>
    {t.chips&&<SearchBox value={q} onChange={setQ} label={fr?"Rechercher dans cette liste":"Search this list"}/>}
    {t.filters?.map(f=><label key={f} className={css.filter}>{f}{isDateFilter(f)
     ?<input className={css.select} type="date" value={flt[f]??""} onChange={e=>setFlt({...flt,[f]:e.target.value})}/>
     :<select className={css.select} value={flt[f]??""} onChange={e=>setFlt({...flt,[f]:e.target.value})}><option value="">{fr?"Tout":"All"}</option></select>}</label>)}
    <span className={css.count} aria-live="polite">{fr?"0 sur 0":"0 of 0"}</span>
   </div>}
   {i===0&&t.chips&&<Chips label={t.title} items={t.chips.map(c=>({key:c,label:c}))} active={chip} onChange={setChip}/>}
   {l.cols.length>0&&<Table caption={l.title??t.title} cols={l.cols.at(-1)?l.cols:[...l.cols]} rows={i===0?exampleRow(page,l.cols,lang):[]}/>}
   <Empty>{i===0&&t.empty?t.empty+". ":""}{missing}</Empty>
  </section>)}
  {t.cards?.length?<div className={css.grid2}>{t.cards.map((c,i)=><Card key={c} id={"drawn-card-"+i} title={c}><Line>{missing}</Line></Card>)}</div>:null}
 </div>;
}

/** Drawn Scan page: the box and its button are on; the lookup is not connected yet. */
export function StockScan(){
 const lang=useLang();const fr=lang==="fr";const [c,setC]=useState("");const [done,setDone]=useState(false);
 return <div className={css.page}>
  <Head variant="stock" icon={ScanBarcode} title={fr?"Scanner":"Scan"} sub={fr?"Scannez ou saisissez un code-barres, un code article ou un numéro de lot. Un lecteur USB écrit dans cette case. La lecture par caméra reste à construire":"Scan or type a barcode, item code or batch number. A USB scanner types into this box. Camera scanning is to be built"}/>
  <section className={css.card} aria-label={fr?"Saisir un code-barres":"Enter a barcode"}>
   <form className={css.bar} onSubmit={e=>{e.preventDefault();if(c.trim())setDone(true);}}>
    <label className={css.search}><ScanBarcode aria-hidden="true"/><input type="search" value={c} onChange={e=>{setC(e.target.value);setDone(false);}} placeholder={fr?"Saisir un code-barres":"Enter a barcode"} aria-label={fr?"Saisir un code-barres":"Enter a barcode"}/></label>
    <button type="submit" className={cx("button-primary",css.btn)}><Search aria-hidden="true"/><span>{fr?"Ouvrir":"Open"}</span></button>
   </form>
   {done?<Empty>{NOT_CONNECTED[lang]}</Empty>:<Line>{fr?"Pas encore relié : la recherche par code-barres ou numéro de lot.":"Not connected yet: lookup by barcode or batch number."}</Line>}
  </section>
 </div>;
}

/** Drawn Help page ("Your day"). */
export function StockHelp(){
 const lang=useLang();const fr=lang==="fr";
 const steps=fr?["Ouvrez la file des demandes. Les urgentes sont en tête.","Préparez : le lot qui périme en premier est proposé.","Servez. Le service confirme ce qui est arrivé.","Recevez les livraisons sur le bon de commande.","Comptez sans regarder les chiffres du système."]
  :["Open Request queue. Urgent ones are first.","Pick: the batch that expires first is offered.","Issue. The department confirms what arrived.","Receive deliveries against the purchase order.","Count without looking at system figures."];
 return <div className={css.page}>
  <Head variant="stock" icon={CircleHelp} title={fr?"Aide":"Help"} sub={fr?"Magasinier":"Storekeeper"}/>
  <Card id="stock-help-day" title={fr?"Votre journée":"Your day"}><ol>{steps.map(s=><li key={s}>{s}</li>)}</ol></Card>
 </div>;
}

// ---------------- the role homes (My work) ----------------
type HomeRole="storekeeper"|"procurement";
const HOME={
 en:{welcome:"Welcome back,",takeNext:"Take next request",find:"Find",resume:"Resume",resumeNone:"Nothing to resume yet: open a record first.",
  storekeeper:"Storekeeper",procurement:"Procurement officer",record:"Record",state:"State",when:"When",who:"Who",what:"What",alerts:"Alerts",latest:"Latest activity",
  kpis:{storekeeper:[["To pick","approved requests"],["To issue","picked"],["Deliveries due","purchase orders"],["Low stock","items"],["Expiring or expired","batches"]],
   procurement:[["To buy","low and not ordered"],["Orders open",""],["Invoices to match",""],["Budget left","all categories"]]},
  tabs:{storekeeper:["Request queue","Picking queue","Receiving queue","Return queue","Transfer queue","Count and disposal queue"],procurement:["Buying queue","Quotation queue","Order queue","Delivery queue","Invoice queue"]},
  cards:{storekeeper:["Stock value by category","Issued to departments, FCFA"],procurement:["Budget used, %","Supplier on-time delivery"]},
  missing:"Not connected yet: ",noList:"no list of this exists yet.",noFigure:"this figure is not given by any service yet.",noActivity:"no activity list exists yet.",noAlerts:"no stock alerts exist yet.",
  nothing:"Nothing waiting.",pick:"Pick",issue:"Issue",open:"Open"},
 fr:{welcome:"Bon retour,",takeNext:"Prendre la demande suivante",find:"Rechercher",resume:"Reprendre",resumeNone:"Rien à reprendre : ouvrez d’abord un dossier.",
  storekeeper:"Magasinier",procurement:"Responsable des achats",record:"Dossier",state:"État",when:"Quand",who:"Qui",what:"Objet",alerts:"Alertes",latest:"Activité récente",
  kpis:{storekeeper:[["À préparer","demandes approuvées"],["À servir","préparées"],["Livraisons attendues","bons de commande"],["Stock bas","articles"],["Périmés ou bientôt","lots"]],
   procurement:[["À acheter","bas et non commandés"],["Commandes ouvertes",""],["Factures à rapprocher",""],["Budget restant","toutes catégories"]]},
  tabs:{storekeeper:["File des demandes","File de préparation","File de réception","File des retours","File des transferts","File des inventaires et destructions"],procurement:["File des achats","File des devis","File des commandes","File des livraisons","File des factures"]},
  cards:{storekeeper:["Valeur du stock par catégorie","Servi aux services, FCFA"],procurement:["Budget utilisé, %","Livraisons des fournisseurs à temps"]},
  missing:"Pas encore relié : ",noList:"aucune liste n’existe encore.",noFigure:"aucun service ne donne encore ce chiffre.",noActivity:"aucune liste d’activité n’existe encore.",noAlerts:"aucune alerte du magasin n’existe encore.",
  nothing:"Rien en attente.",pick:"Préparer",issue:"Servir",open:"Ouvrir"},
};
const KPI_ICONS:Record<HomeRole,Icon[]>={storekeeper:[ShoppingBasket,FileOutput,Truck,Box,CalendarClock],procurement:[ShoppingCart,ReceiptText,ReceiptText,PiggyBank]};

export function StockOfficeHome(p:{user:string|null;area:"M21"|"M22"}){const lang=useLang();return <StockFormHost lang={lang}><StockOfficeHomeBody {...p}/></StockFormHost>;}
function StockOfficeHomeBody({user,area}:{user:string|null;area:"M21"|"M22"}){
 const lang=useLang();const {open:openForm,toast}=useStockForm();const w=HOME[lang];const role:HomeRole=area==="M21"?"procurement":"storekeeper";
 const [rows,setRows]=useState<StockRequestSummary[]|null|undefined>(undefined);
 const load=useCallback(()=>{if(role!=="storekeeper")return;listRequests({scope:"queue"}).then(setRows,e=>{void failure(e);setRows(null);});},[role]);
 useEffect(load,[load]);
 useEffect(()=>{const id=setInterval(()=>{if(document.visibilityState==="visible")load();},30000);return ()=>clearInterval(id);},[load]);
 const [tab,setTab]=useState(0);
 const today=useMemo(()=>new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"Africa/Douala"}).format(new Date()),[lang]);
 const toPick=rows?rows.filter(r=>r.status==="APPROVED"||r.status==="PART_ISSUED"):null,toIssue=rows?rows.filter(r=>r.status==="PICKED"):null;
 const open=rows?rows.filter(r=>r.status==="SUBMITTED"||r.status==="APPROVED"||r.status==="PICKED"||r.status==="PART_ISSUED"):null;
 const next=(toPick??[])[0]??(toIssue??[])[0];
 const value=(n:StockRequestSummary[]|null|undefined)=>n?n.length:"—";
 const kpis=w.kpis[role].map(([label,sub],i)=>({key:label,icon:KPI_ICONS[role][i],label,value:role==="storekeeper"&&i===0?value(toPick):role==="storekeeper"&&i===1?value(toIssue):"—",sub:sub||undefined,
  href:role==="storekeeper"&&i<2?stockHref("picking-queue"):undefined}));
 const tabs=w.tabs[role].map((label,i)=>({key:String(i),label,count:role==="storekeeper"&&rows&&i===0?open!.length:role==="storekeeper"&&rows&&i===1?toPick!.length+toIssue!.length:undefined}));
 const list=role==="storekeeper"&&tab===0?open:role==="storekeeper"&&tab===1&&toPick&&toIssue?[...toPick,...toIssue]:undefined;
 return <div className={css.page} data-stock-home={role}>
  <div className={css.homeTop}>
   <div className={css.welcome}><p>{w.welcome}</p><h1>{user??""}</h1><small>{w[role]} · {today}</small></div>
   {next?<Link className={cx("button-primary",css.big)} href={OFFICE_BASE+"/"+next.requestNo}><Play aria-hidden="true"/>{w.takeNext}</Link>
    :<button type="button" className={cx("button-primary",css.big)} onClick={()=>toast(w.nothing)}><Play aria-hidden="true"/>{w.takeNext}</button>}
   <button type="button" className={cx("button-secondary",css.big)} onClick={()=>openForm("find")}><Search aria-hidden="true"/>{w.find}</button>
   <button type="button" className={cx("button-secondary",css.big)} onClick={()=>toast(w.resumeNone)}><RotateCcw aria-hidden="true"/>{w.resume}</button>
  </div>
  <Kpis label={w[role]} items={kpis}/>
  <div className={css.split}>
   <section className={cx(css.card,css.flush)} aria-label={w.tabs[role][tab]}>
    <Tabs label={w[role]} items={tabs} active={String(tab)} onChange={k=>setTab(+k)}/>
    {list===undefined?<Empty>{w.missing+w.noList}</Empty>
     :rows===null?<StateMessage kind="unavailable" lang={lang} message={lang==="fr"?"Cette liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.":"This list could not be read. This does not mean it is empty."} onRetry={load}/>
     :list===null?<StateMessage kind="loading" lang={lang} message={lang==="fr"?"Chargement…":"Loading…"}/>
     :list.length===0?<Empty>{w.nothing}</Empty>
     :<Table caption={w.tabs[role][tab]} cols={[w.record,w.state,""]} rows={list.slice(0,8).map(r=>({key:r.requestNo,cells:[
      <span key="r"><Link className={css.link} href={OFFICE_BASE+"/"+r.requestNo}>{r.requestNo}</Link><small className={css.sub}>{r.unitCode}</small></span>,
      OFFICE_STATUS[lang][r.status],
      <GoButton key="a" row primary={r.status!=="SUBMITTED"} href={OFFICE_BASE+"/"+r.requestNo} icon={r.status==="PICKED"?FileOutput:r.status==="SUBMITTED"?Inbox:ShoppingBasket}
       label={r.status==="PICKED"?w.issue:r.status==="SUBMITTED"?w.open:w.pick}/>]}))}/>}
   </section>
   <Card id="stock-home-alerts" title={w.alerts}><Line>{w.missing+w.noAlerts}</Line></Card>
  </div>
  <div className={css.grid}>
   {w.cards[role].map((c,i)=><Card key={c} id={"stock-home-card-"+i} title={c}><Line>{w.missing+w.noFigure}</Line></Card>)}
   <Card id="stock-home-latest" title={w.latest}><Table caption={w.latest} cols={[w.when,w.who,w.what]} rows={[]}/><Line>{w.missing+w.noActivity}</Line></Card>
  </div>
 </div>;
}
