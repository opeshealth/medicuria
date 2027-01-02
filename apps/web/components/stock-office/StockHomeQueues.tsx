"use client";
/**
 * The drawn home queue tabs that are not request lists (7-stock-office.html, queues()): storekeeper Receiving, Return, Transfer and
 * Count and disposal queues, and the procurement officer's Buying, Quotation, Order, Delivery and Invoice queues. Each reads the
 * existing stores/procurement office read and keeps the drawn columns (Record, State, worded action). A queue with no read, or a
 * failed read, says so on one line: never an invented row or a zero.
 */
import Link from "next/link";
import {useEffect,useState} from "react";
import {ArrowLeftRight,CalendarClock,ClipboardList,Coins,Layers,PiggyBank,Repeat,ShoppingCart,TrendingDown,CheckCheck,FilePlus,FolderOpen,GitCompare,Inbox,ListOrdered,PackageCheck,ReceiptText as Receipt,Scale,Send,ShoppingBasket,Signature,SquareCheck,Truck,Undo2,ZoomIn,type LucideIcon} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {Bars,Card,Empty,Kpis,Line,Table,cx,drawnCss as css,type Icon,type Lang} from "../drawn-work/DrawnWork";
import {StockRing,stockClassName,stockMoney,useStockUnitNames} from "./StockOfficeShared";
import {HOME_WAIT,ask,askOnce,askTogether,listRows,requestsOnce,unreadWords,type Asked,type Unread} from "./stock-lists";
import {barMoney,barsOf,issuedToDepartments,sumLines,type ReportRow} from "./stock-report";
import {rememberStockRecord} from "./stock-office-text";
import {stepHref} from "./open-step";
import {codeWord} from "./stock-words";
import {WAITING,isOpenOrder,stillToServe} from "../../lib/print-lists/stores";
import {OrderSentButton} from "./OrderSentButton";
import narrow from "./stock-narrow.module.css";

type Row=Record<string,unknown>;
const s=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
type Q={paths:string[];load?:()=>Promise<Row[]>;why?:[string,string];keep:(r:Row)=>boolean;ref:(r:Row)=>string;sub:(r:Row,unit:(code:string)=>string,lang:Lang)=>string;state:(r:Row)=>string;act:[string,string];icon:LucideIcon;href:(r:Row)=>string;/** The order of the row is sent from the row itself. */send?:boolean};
const OFFICE="M22/stores/office/",BUY="M21/procurement/office/";
// Statuses checked against operations-core: M22 requests (REQUEST_STATUSES, stock-requests contract), transfers IN_TRANSIT
// (StockControlService), counts PENDING|REVIEWED|REJECTED and adjustments PENDING|APPROVED|REJECTED (V011/V025), disposals
// REQUESTED|APPROVED|COMPLETED|REJECTED (V520), receipts only against ORDERED orders (ProcurementService), invoice match WAITING|MATCHED.
const match=(r:Row)=>s(r.matchState??r.matchstate);
const reqs=(scope:"mine"|"queue",st:string[])=>async()=>(await requestsOnce(scope)).filter(r=>st.includes(r.status)) as unknown as Row[];
const reqQ=(scope:"mine"|"queue",st:string[],act:[string,string]):Q=>({paths:[],load:reqs(scope,st),keep:()=>true,ref:r=>s(r.requestNo),sub:(r,unit,lang)=>unit(s(r.unitCode))+(s(r.priority)&&s(r.priority)!=="ROUTINE"?" · "+codeWord(r.priority,lang):""),
 state:r=>s(r.status),act,icon:Inbox,href:r=>(scope==="mine"?"/workforce/stock-requests/":"/workforce/stores/requests/")+s(r.requestNo)});
// A button that names a step opens the form of that very row on the next page (open-step.ts), never the list again.
const approvals:Q={paths:["M22/stores/adjustments?state=PENDING&limit=100",OFFICE+"disposals?limit=100"],keep:r=>s(r.state)==="PENDING"||s(r.status)==="REQUESTED",
 ref:r=>s(r.referenceCode)||s(r.lot)||s(r.sku),sub:r=>s(r.title)||s(r.reasonCode)||s(r.reason),state:r=>s(r.state)||s(r.status),act:["Approve","Approuver"],icon:SquareCheck,
 href:r=>r.disposalId?stepHref("/workforce/stores/disposal","open",s(r.disposalId)):stepHref("/workforce/stores/adjustments","open",s(r.adjustmentId))};
/** Index = the tab's place in StockOfficeHome's drawn tab list. */
export const HOME_QUEUES:Record<"storekeeper"|"procurement"|"manager"|"auditor"|"requester",Record<number,Q>>={
 manager:{},auditor:{},requester:{},
 storekeeper:{
  2:{paths:[BUY+"orders?limit=100"],keep:isOpenOrder,ref:r=>s(r.purchaseRef),sub:r=>s(r.supplierTitle)||s(r.title),state:r=>s(r.status),act:["Receive","Recevoir"],icon:Truck,href:r=>stepHref("/workforce/stores/receiving-queue","receive",s(r.itemId))},
  3:{paths:["M22/stores/reports/returns-review?limit=100"],keep:r=>!s(r.conditionCode),ref:r=>s(r.referenceCode),sub:(r,unit)=>unit(s(r.unitRef))+" · "+s(r.lot),state:r=>s(r.result)||"WAITING",act:["Inspect","Inspecter"],icon:Undo2,href:r=>stepHref("/workforce/stores/returns","open",s(r.movementId)||s(r.formId))},
  4:{paths:[OFFICE+"transfers?limit=100"],keep:r=>s(r.state)==="IN_TRANSIT",ref:r=>s(r.referenceCode),sub:r=>s(r.fromBin)+" → "+s(r.toBin),state:r=>s(r.state),act:["Accept","Accepter"],icon:ArrowLeftRight,href:r=>stepHref("/workforce/stores/transfers","open",s(r.transferId))},
  5:{paths:[OFFICE+"counts?limit=100",OFFICE+"disposals?limit=100"],keep:r=>s(r.state)==="PENDING"||s(r.status)==="APPROVED",ref:r=>s(r.referenceCode)||s(r.lot),sub:r=>s(r.title)||s(r.bin),state:r=>s(r.state)||s(r.status),
   act:["Open","Ouvrir"],icon:ListOrdered,href:r=>r.disposalId?stepHref("/workforce/stores/disposal","open",s(r.disposalId)):"/workforce/stores/stock-counts/"+s(r.countId)}},
 procurement:{
  0:{paths:["M22/stores/reports/reorder?limit=100"],keep:r=>r.belowReorderPoint===true,ref:r=>s(r.sku),sub:r=>s(r.title),state:()=>"LOW",act:["Requisition","Demande d’achat"],icon:FilePlus,href:r=>stepHref("/workforce/procurement/reorder","requisition",s(r.itemId))},
  1:{paths:[BUY+"requisitions?limit=100"],keep:r=>s(r.status)==="APPROVED",ref:r=>s(r.purchaseRef),sub:r=>s(r.title),state:r=>s(r.status),act:["Compare","Comparer"],icon:Scale,href:r=>"/workforce/procurement/quotations/"+s(r.itemId)},
  // An order exists only once it is sent (ORDER step): what waits here are the approved requisitions.
  2:{paths:[BUY+"requisitions?limit=100"],keep:r=>s(r.status)==="APPROVED",ref:r=>s(r.purchaseRef)||s(r.title),sub:r=>s(r.purchaseRef)?s(r.title):s(r.costCentre),state:r=>s(r.status),act:["Open","Ouvrir"],icon:Send,send:true,href:r=>"/workforce/procurement/purchase-requisitions/"+s(r.itemId)},
  3:{paths:[BUY+"orders?limit=100"],keep:isOpenOrder,ref:r=>s(r.purchaseRef),sub:r=>s(r.supplierTitle),state:r=>s(r.status),act:["Open","Ouvrir"],icon:Truck,href:r=>"/workforce/procurement/purchase-orders/"+s(r.itemId)},
  4:{paths:[BUY+"invoices?limit=100"],keep:r=>match(r)!=="MATCHED",ref:r=>s(r.invoiceRef),sub:r=>s(r.supplierTitle),state:r=>match(r),act:["Match","Rapprocher"],icon:GitCompare,href:r=>stepHref("/workforce/procurement/invoice-matching","match",s(r.itemId))}}};

HOME_QUEUES.manager={0:approvals,1:reqQ("queue",[...WAITING],["Open","Ouvrir"]),
 2:{paths:[OFFICE+"held-batches?limit=100"],keep:()=>true,ref:r=>s(r.lot),sub:r=>s(r.title)+" · "+s(r.bin),state:()=>"HELD",act:["Inspect","Inspecter"],icon:ZoomIn,href:()=>stepHref("/workforce/stores/receiving-queue","inspect")}};
HOME_QUEUES.auditor={0:{...approvals,paths:[...approvals.paths,BUY+"orders?limit=100",BUY+"requisitions?limit=100"],keep:r=>approvals.keep(r)||s(r.status)==="SUBMITTED",
  ref:r=>s(r.purchaseRef)||approvals.ref(r),href:r=>r.purchaseRef?"/workforce/procurement/purchase-orders/"+s(r.itemId):approvals.href(r)},
 1:{paths:[],why:["no report waits for a signature here.","aucun rapport n’attend une signature ici."],keep:()=>true,ref:()=>"",sub:()=>"",state:()=>"",act:["Review","Examiner"],icon:Signature,href:()=>"/workforce/stores/reports"}};
HOME_QUEUES.requester={0:reqQ("mine",["DRAFT","HEAD_APPROVAL","SUBMITTED","APPROVED","PICKED"],["Follow","Suivre"]),
 1:{...reqQ("mine",["ISSUED","PART_ISSUED"],["Confirm receipt","Confirmer la réception"]),icon:CheckCheck,href:r=>stepHref("/workforce/stock-requests/"+s(r.requestNo),"next")},
 2:{paths:[OFFICE+"par-levels?limit=100"],keep:r=>Number(r.toTopUp??0)>0,ref:r=>s(r.title)||s(r.sku),sub:(r,unit)=>unit(s(r.unitCode))+" · "+s(r.cupboardQuantity)+" / "+s(r.parQuantity),state:()=>"BELOW_PAR",act:["Request","Demander"],icon:PackageCheck,href:r=>stepHref("/workforce/stores/ward-par-levels","open",s(r.parId))}};

const rowsOf=(q:Q):Promise<Asked<Row[]>&{part?:boolean}>=>q.load?ask(q.load()):askTogether(q.paths);
/** One work queue on the stores home; a queue the person may not read says so. */
export function HomeQueue({q,lang,caption}:{q:Q;lang:Lang;caption:string}){
 const unitName=useStockUnitNames(true,lang);
 const fr=lang==="fr";const [rows,setRows]=useState<Row[]|null|undefined>(undefined);const [denied,setDenied]=useState(false);const [part,setPart]=useState(false);const [tick,setTick]=useState(0);
 useEffect(()=>{let live=true;setRows(undefined);setDenied(false);if(!q.load&&!q.paths.length){setRows(null);return;}
  void rowsOf(q).then(a=>{if(!live)return;setDenied(a.why==="denied");setPart(a.part===true);setRows(a.value?a.value.filter(q.keep):null);});return ()=>{live=false;};},[q,tick]);
 const cols=fr?["Dossier","État",""]:["Record","State",""];
 if(rows===undefined)return <StateMessage kind="loading" lang={lang} message={fr?"Chargement…":"Loading…"}/>;
 if(rows===null&&denied)return <StateMessage kind="denied" lang={lang} message={fr?"Votre fonction ne donne pas accès à cette file.":"Your job does not include this queue."}/>;
 if(rows===null)return <><Table caption={caption} cols={cols} rows={[]}/><StateMessage kind="unavailable" lang={lang} message={q.why?(fr?"Pas encore disponible : ":"Not available yet: ")+q.why[fr?1:0]:fr?"Cette file n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.":"This queue could not be read. This does not mean it is empty."} onRetry={()=>setTick(t=>t+1)}/></>;
 // The drawn panel keeps its heading ("Buying queue", 0 waiting) when nothing is in it.
 // One of the lists of this queue did not answer: the others are shown, and it is said that some work may be missing.
 const partly=part?<Line>{fr?"Une partie de cette file n’a pas pu être lue : il peut y avoir d’autres dossiers.":"Part of this queue could not be read: there may be more records."}</Line>:null;
 if(!rows.length)return <><QueueHead caption={caption} n={0} lang={lang}/>{partly}<Empty>{fr?"Rien dans cette file.":"Nothing in this queue."}</Empty></>;
 const I=q.icon;
 // S352: the drawn card head "N waiting, urgent first" (queueCard() of the drawing) and its first 10 rows; the count names every row
 // waiting, so nothing is cut silently: the rest is on the queue's own page behind each row action.
 return <><QueueHead caption={caption} n={rows.length} lang={lang}/>{partly}<Table caption={caption} cols={cols} rows={rows.slice(0,10).map((r,i)=>({key:q.ref(r)+i,cells:[
  <span key="r"><b>{q.ref(r)||"—"}</b><small className={css.sub}>{q.sub(r,unitName,lang)}</small></span>,codeWord(q.state(r),lang),
  <span key="a" className={css.actions}>{q.send&&<OrderSentButton itemId={s(r.itemId)} name={q.ref(r)} lang={lang}/>}<Link className={cx(q.send?"button-secondary":"button-primary",css.rowBtn,narrow.keep)} href={q.href(r)} onClick={()=>rememberStockRecord(q.href(r).replace(/[?&]do=.*$/,""),q.ref(r))}>{q.send?<FolderOpen aria-hidden="true"/>:<I aria-hidden="true"/>}{q.act[fr?1:0]}</Link></span>]}))}/></>;
}

/**
 * The stock on record against the sum of its movements, for every batch. The two are kept side by side, so a difference means that stock changed
 * without a movement: the people who answer for the stores are told on their first page, with the way to the batches. Nothing is said when they
 * agree, and a read that failed says so.
 */
export function StockAgainstMovements({lang}:{lang:Lang}){
 const fr=lang==="fr";const [n,setN]=useState<number|"failed"|null>(null);
 useEffect(()=>{let live=true;void ask(askOnce<{counts?:Record<string,number>}>(OFFICE+"reconciliations/batch-trace?state=DIFFERENCE&limit=1")).then(a=>{if(live)setN(a.value?Number(a.value.counts?.DIFFERENCE??0):a.why==="denied"?null:"failed");});return()=>{live=false;};},[]);
 if(n===null||n===0)return null;
 if(n==="failed")return <Line>{fr?"La comparaison du stock avec ses mouvements n’a pas pu être lue.":"The comparison of stock with its movements could not be read."}</Line>;
 return <p role="alert" data-stock-difference={n}><b>{fr?`${n} ${n===1?"lot dont le stock enregistré ne correspond pas":"lots dont le stock enregistré ne correspond pas"} à ses mouvements.`:`${n} ${n===1?"batch has":"batches have"} a recorded stock that does not match the movements.`}</b> <Link href="/workforce/stores/batch-trace">{fr?"Voir les lots":"See the batches"}</Link></p>;
}
/** The drawn queue card head: the queue name and "N waiting, urgent first" (S352). */
export function QueueHead({caption,n,lang}:{caption:string;n:number;lang:Lang}){
 return <div className={css.cardHead}><h2>{caption}</h2><small>{lang==="fr"?`${n} en attente, urgentes d’abord`:`${n} waiting, urgent first`}</small></div>;
}
/** The drawn "Issued to departments" card of every office home: what each department received since the first day of last month, by value
 * (GET office/reports/usage, m22:read); by units while no item issued has a recorded cost. */
export function IssuedToDepartments({answer,label,lang}:{answer:Row;label:string;lang:Lang}){
 const fr=lang==="fr",{valued,rows:found}=issuedToDepartments(answer),unitName=useStockUnitNames(true,lang);
 // The report gives the department by its code; staff read its name.
 const rows=found.map(r=>({...r,label:r.label?unitName(String(r.label)):r.label}));
 if(!rows.length)return <Line>{fr?"Rien n’a encore été servi aux services.":"Nothing has been issued to departments yet."}</Line>;
 return valued?<Bars label={label} data={barsOf(rows,"valueMinor")} show={barMoney(rows,(n,c)=>stockMoney(n,c,lang))}/>
  :<><Line>{fr?"En unités : aucun coût n’est encore enregistré.":"In units: no cost is recorded yet."}</Line><Bars label={label} data={rows.map(r=>[String(r.label??"—"),Number(r.units??0)] as [string,number])}/></>;
}

/** Drawn KPI tiles and chart cards of the stores manager, auditor/approver and department requester homes (drawing 7, PAGES["My work"] tiles).
 * Figures come from the same reads as the queues; a figure no service gives (stock value, losses) is "—" with a Not connected line. */
export function RoleHomeFigures({role,lang}:{role:"manager"|"auditor"|"requester";lang:Lang}){
 const fr=lang==="fr";const [f,setF]=useState<Record<string,number|null>>({});const [mine,setMine]=useState<Row[]|null>(null);const [par,setPar]=useState<Row[]|null>(null);const [kpi,setKpi]=useState<Record<string,unknown>|null>(null);const [ward,setWard]=useState<Row|null>(null);const [lost,setLost]=useState<Row|null>(null);
 // why: null while a figure is on its way, then the reason it is missing. Every address is shared with the queues above (asked once).
 const [why,setWhy]=useState<Record<string,Unread|undefined>>({});
 useEffect(()=>{let live=true;
  const put=<T,>(key:string,read:Promise<T>,then:(v:T)=>void)=>void ask(read).then(a=>{if(!live)return;if(a.value===null)setWhy(x=>({...x,[key]:a.why??"failed"}));else then(a.value as T);});
  const n=(x:Record<string,number|null>)=>setF(o=>({...o,...x}));
  const requests=requestsOnce(role==="requester"?"mine":"queue").then(r=>r as unknown as Row[]);
  if(role==="requester"){
   put("mine",requests,m=>{setMine(m);n({open:m.filter(stillToServe).length,confirm:m.filter(r=>["ISSUED","PART_ISSUED"].includes(s(r.status))).length,back:m.filter(r=>s(r.status)==="PART_ISSUED").length});});
   put("par",listRows(OFFICE+"par-levels?limit=100"),p=>{setPar(p);n({below:p.filter(r=>Number(r.toTopUp??0)>0).length});});
   return ()=>{live=false;};
  }
  const deciding=[listRows("M22/stores/adjustments?state=PENDING&limit=100"),listRows(OFFICE+"disposals?limit=100"),...(role==="auditor"?[listRows(BUY+"orders?limit=100"),listRows(BUY+"requisitions?limit=100")]:[])];
  put("waiting",Promise.all(deciding),([adj,dsp,...buying])=>n({waiting:adj.length+dsp.filter(r=>s(r.status)==="REQUESTED").length+buying.flat().filter(r=>s(r.status)==="SUBMITTED").length}));
  // Stock value at weighted-average cost and issues per department (GET office/kpis, office/reports/usage, m22:read).
  put("kpi",askOnce<Record<string,unknown>>(OFFICE+"kpis"),k=>{setKpi(k);n({value:k.stockValueMinor!=null?Number(k.stockValueMinor):null});});
  put("ward",askOnce<Row>(OFFICE+"reports/usage"),setWard);
  if(role==="manager"){
   put("open",requests,q=>n({open:q.filter(stillToServe).length,confirm:q.filter(r=>s(r.status)==="ISSUED").length}));
   put("low",listRows("M22/stores/reports/reorder?limit=100"),r=>n({low:r.filter(x=>x.belowReorderPoint===true).length}));
   put("expiring",listRows("M22/stores/reports/expiry?limit=100"),e=>n({expiring:e.length}));
  }else{
   // Losses this month: stock written down (adjustments, disposals, destroyed returns) at recorded cost, worked out by the service.
   put("losses",askOnce<Row>(OFFICE+"losses"),setLost);
   put("budget",listRows(BUY+"budgets?limit=100"),b=>n({budget:b.reduce((m,r)=>m+Number(r.remainingMinor??0),0)}));
  }
  return ()=>{live=false;};},[role]);
 const wait=(key:string)=><div style={HOME_WAIT}><Line>{unreadWords(why[key]??null,fr)}</Line></div>;
 const v=(k:string)=>f[k]==null?"—":new Intl.NumberFormat(fr?"fr-FR":"en-GB").format(f[k] as number);
 const T=(key:string,label:[string,string],sub:[string,string],icon:Icon,href?:string)=>({key,icon,label:label[fr?1:0],value:v(key),sub:sub[fr?1:0]||undefined,href});
 const lostText=lost?sumLines(Array.isArray(lost.values)?lost.values as ReportRow[]:[],(n,c)=>stockMoney(n,c,lang)):"";
 const items=role==="requester"?[T("open",["Open requests","Demandes ouvertes"],["",""],ClipboardList,"/workforce/stores/my-requests"),T("confirm",["To confirm","À confirmer"],["deliveries","livraisons"],PackageCheck,"/workforce/stores/deliveries-to-confirm"),
   T("below",["Below par","Sous le niveau"],["cupboard items","articles de l’armoire"],Layers,"/workforce/stores/ward-par-levels"),T("back",["Back-orders","Reliquats"],["still owed to you","encore dus"],Repeat,"/workforce/stores/my-requests")]
  :role==="manager"?[T("waiting",["Waiting for you","En attente de vous"],["approvals and inspections","approbations et inspections"],CheckCheck,"/workforce/stores/approval-queue"),T("open",["Open requests","Demandes ouvertes"],f.confirm?[`and ${v("confirm")} to confirm on receipt`,`et ${v("confirm")} à confirmer à la réception`]:["all departments","tous les services"],ClipboardList,"/workforce/stores/approval-queue"),
   T("low",["Low stock","Stock bas"],["items","articles"],ShoppingCart,"/workforce/procurement/reorder"),T("expiring",["Expiring or expired","Périmés ou bientôt"],["batches","lots"],CalendarClock,"/workforce/stores/batches-and-expiry"),T("value",["Stock value","Valeur du stock"],["at batch cost","au coût du lot"],Coins,"/workforce/stores/reports")]
  :[T("waiting",["Waiting for you","En attente de vous"],["decisions","décisions"],CheckCheck,"/workforce/stores/approval-queue"),T("value",["Stock value","Valeur du stock"],["at batch cost","au coût du lot"],Coins,"/workforce/stores/reports"),
   {...T("losses",["Losses this month","Pertes du mois"],lostText||!lost||!Number(lost.units??0)?["counts, damage, disposal","inventaires, dommages, destruction"]:["units, no cost recorded","unités, sans coût enregistré"],TrendingDown,"/workforce/stores/stock-ledger"),value:lost?lostText||String(lost.units??0):"—"},T("budget",["Budget left","Budget restant"],["all categories","toutes catégories"],PiggyBank,"/workforce/procurement/budgets")];
 const byCat=kpi&&Array.isArray(kpi.stockValueByCategory)?kpi.stockValueByCategory as Row[]:null;
 const statuses=["DRAFT","SUBMITTED","APPROVED","PICKED","ISSUED","PART_ISSUED","RECEIVED"];
 return <><Kpis label={fr?"Chiffres":"Figures"} items={items}/>
  <div className={css.grid}>{role==="requester"?<>
   <Card id="req-by-status" title={fr?"Vos demandes par état":"Your requests by status"}>{mine?<StockRing label={fr?"Vos demandes par état":"Your requests by status"} data={statuses.map(x=>[codeWord(x,lang),mine.filter(r=>s(r.status)===x).length] as [string,number])}/>:wait("mine")}</Card>
   <Card id="req-par" title={fr?"Armoire par rapport au niveau":"Cupboard against par"}>{par&&par.length?<Bars label={fr?"Armoire par rapport au niveau":"Cupboard against par"} data={par.slice(0,10).map(r=>[s(r.title)||s(r.sku),Math.round(Number(r.cupboardQuantity??0)/Math.max(1,Number(r.parQuantity??1))*100)] as [string,number])}/>:par?<Line>{fr?"Aucun niveau d’armoire.":"No cupboard par levels."}</Line>:wait("par")}</Card></>
   :<><Card id="mgr-value" title={fr?"Valeur du stock par catégorie":"Stock value by category"}>{byCat&&byCat.length?<StockRing label={fr?"Valeur du stock par catégorie":"Stock value by category"} data={byCat.slice(0,8).map(r=>[stockClassName(s(r.category),lang),Math.round(Number(r.valueMinor??0))] as [string,number])} show={x=>stockMoney(x,kpi?.stockValueCurrency?String(kpi.stockValueCurrency):null,lang)}/>:byCat?<Line>{fr?"Aucun article en stock n’a de coût enregistré.":"No item in stock has a recorded cost."}</Line>:wait("kpi")}</Card>
    <Card id="mgr-issued" title={fr?"Servi aux services":"Issued to departments"}>{ward?<IssuedToDepartments label={fr?"Servi aux services":"Issued to departments"} answer={ward} lang={lang}/>:wait("ward")}</Card></>}
  </div>
  {(role!=="requester")&&kpi&&<Line>{(fr?"Valeur du stock : quantité en stock × coût moyen pondéré":"Stock value: quantity on hand × weighted-average cost")+(kpi.stockValueCurrency?" ("+String(kpi.stockValueCurrency)+")":"")+(Number(kpi.stockValueUncostedItems??0)>0?(fr?" ; articles en stock sans coût, non comptés : ":"; items in stock with no cost, not counted: ")+String(kpi.stockValueUncostedItems):"")+(Number(kpi.inTransitTransfers??0)>0?(fr?" ; en transit entre deux emplacements, en plus : ":"; in transit between two places, on top: ")+(kpi.stockValueInTransitMinor!=null?stockMoney(Number(kpi.stockValueInTransitMinor),kpi.stockValueCurrency?String(kpi.stockValueCurrency):null,lang):String(kpi.inTransitTransfers)+(fr?" transfert(s) sans coût":" transfer(s) with no cost")):"")+"."}</Line>}
  {role==="auditor"&&<Line>{fr?"Pertes du mois : stock sorti par ajustement négatif, destruction ou retour détruit, au coût enregistré.":"Losses this month: stock written down by negative adjustments, disposal or destroyed returns, at recorded cost."}</Line>}</>;
}

/** The drawn icon of each home queue tab (queues() in 7-stock-office.html, Tabler icons drawn with their Lucide counterparts). */
export const TAB_ICONS:Record<"storekeeper"|"procurement"|"manager"|"auditor"|"requester",LucideIcon[]>={
 storekeeper:[Inbox,ShoppingBasket,Truck,Undo2,ArrowLeftRight,ListOrdered],requester:[Inbox,PackageCheck,Layers],
 procurement:[ShoppingCart,Scale,Send,Truck,Receipt],manager:[SquareCheck,Inbox,ZoomIn],auditor:[SquareCheck,Signature]};
/** The count on every tab, as drawn (each tab shows how many rows wait in it); undefined while unread or when the queue has no service. */
export function useQueueCounts(role:keyof typeof HOME_QUEUES):Record<number,number|undefined>{
 const [n,setN]=useState<Record<number,number|undefined>>({});
 useEffect(()=>{let live=true;
  for(const [k,q] of Object.entries(HOME_QUEUES[role])){if(!q.load&&!q.paths.length)continue;
   void rowsOf(q).then(a=>{if(live&&a.value&&!a.part)setN(m=>({...m,[+k]:a.value!.filter(q.keep).length}));});/* unread: no count */}
  return ()=>{live=false;};},[role]);
 return n;
}
