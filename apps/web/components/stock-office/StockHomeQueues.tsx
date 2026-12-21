"use client";
/**
 * The drawn home queue tabs that are not request lists (7-stock-office.html, queues()): storekeeper Receiving, Return, Transfer and
 * Count and disposal queues, and the procurement officer's Buying, Quotation, Order, Delivery and Invoice queues. Each reads the
 * existing stores/procurement office read and keeps the drawn columns (Record, State, worded action). A queue with no read, or a
 * failed read, says so on one line: never an invented row or a zero.
 */
import Link from "next/link";
import {useEffect,useState} from "react";
import {ArrowLeftRight,CalendarClock,ClipboardList,Coins,Layers,PiggyBank,Repeat,ShoppingCart,TrendingDown,CheckCheck,FilePlus,GitCompare,Inbox,ListOrdered,PackageCheck,Receipt,Scale,Send,ShoppingBasket,Signature,SquareCheck,Truck,Undo2,ZoomIn,type LucideIcon} from "lucide-react";
import {listRequests} from "../../lib/stock-requests/api";
import {StateMessage} from "../dashboards/kit";
import {Bars,Card,Empty,Kpis,Line,Table,cx,drawnCss as css,type Icon,type Lang} from "../drawn-work/DrawnWork";
import {StockRing} from "./StockOfficeShared";
import {rememberStockRecord} from "./stock-office-text";

type Row=Record<string,unknown>;
const s=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
type Q={paths:string[];load?:()=>Promise<Row[]>;why?:[string,string];keep:(r:Row)=>boolean;ref:(r:Row)=>string;sub:(r:Row)=>string;state:(r:Row)=>string;act:[string,string];icon:LucideIcon;href:(r:Row)=>string};
const OFFICE="M22/stores/office/",BUY="M21/procurement/office/";
// Statuses checked against operations-core: M22 requests (REQUEST_STATUSES, stock-requests contract), transfers IN_TRANSIT
// (StockControlService), counts PENDING|REVIEWED|REJECTED and adjustments PENDING|APPROVED|REJECTED (V011/V025), disposals
// REQUESTED|APPROVED|COMPLETED|REJECTED (V520), receipts only against ORDERED orders (ProcurementService), invoice match WAITING|MATCHED.
const match=(r:Row)=>s(r.matchState??r.matchstate);
const reqs=(scope:"mine"|"queue",st:string[])=>async()=>(await listRequests({scope})).filter(r=>st.includes(r.status)) as unknown as Row[];
const reqQ=(scope:"mine"|"queue",st:string[],act:[string,string]):Q=>({paths:[],load:reqs(scope,st),keep:()=>true,ref:r=>s(r.requestNo),sub:r=>s(r.unitCode)+(s(r.priority)&&s(r.priority)!=="ROUTINE"?" · "+s(r.priority):""),
 state:r=>s(r.status),act,icon:Inbox,href:r=>(scope==="mine"?"/workforce/stock-requests/":"/workforce/stores/requests/")+s(r.requestNo)});
const approvals:Q={paths:["M22/stores/adjustments?state=PENDING&limit=100",OFFICE+"disposals?limit=100"],keep:r=>s(r.state)==="PENDING"||s(r.status)==="REQUESTED",
 ref:r=>s(r.referenceCode)||s(r.lot)||s(r.sku),sub:r=>s(r.title)||s(r.reasonCode)||s(r.reason),state:r=>s(r.state)||s(r.status),act:["Approve","Approuver"],icon:SquareCheck,
 href:r=>r.disposalId?"/workforce/stores/disposal":"/workforce/stores/adjustments"};
/** Index = the tab's place in StockOfficeHome's drawn tab list. */
export const HOME_QUEUES:Record<"storekeeper"|"procurement"|"manager"|"auditor"|"requester",Record<number,Q>>={
 manager:{},auditor:{},requester:{},
 storekeeper:{
  2:{paths:[BUY+"orders?limit=100"],keep:r=>s(r.status)==="ORDERED",ref:r=>s(r.purchaseRef),sub:r=>s(r.supplierTitle)||s(r.title),state:r=>s(r.status),act:["Receive","Recevoir"],icon:Truck,href:()=>"/workforce/stores/receiving-queue"},
  3:{paths:["M22/stores/reports/returns-review?limit=100"],keep:r=>!s(r.conditionCode),ref:r=>s(r.referenceCode),sub:r=>s(r.unitRef)+" · "+s(r.lot),state:r=>s(r.result)||"WAITING",act:["Inspect","Inspecter"],icon:Undo2,href:()=>"/workforce/stores/returns"},
  4:{paths:[OFFICE+"transfers?limit=100"],keep:r=>s(r.state)==="IN_TRANSIT",ref:r=>s(r.referenceCode),sub:r=>s(r.fromBin)+" → "+s(r.toBin),state:r=>s(r.state),act:["Accept","Accepter"],icon:ArrowLeftRight,href:()=>"/workforce/stores/transfers"},
  5:{paths:[OFFICE+"counts?limit=100",OFFICE+"disposals?limit=100"],keep:r=>s(r.state)==="PENDING"||s(r.status)==="APPROVED",ref:r=>s(r.referenceCode)||s(r.lot),sub:r=>s(r.title)||s(r.bin),state:r=>s(r.state)||s(r.status),
   act:["Open","Ouvrir"],icon:ListOrdered,href:r=>r.disposalId?"/workforce/stores/disposal":"/workforce/stores/count-reconciliation"}},
 procurement:{
  0:{paths:["M22/stores/reports/reorder?limit=100"],keep:r=>r.belowReorderPoint===true,ref:r=>s(r.sku),sub:r=>s(r.title),state:()=>"LOW",act:["Requisition","Demande d’achat"],icon:FilePlus,href:()=>"/workforce/procurement/purchase-requisitions"},
  1:{paths:[BUY+"requisitions?limit=100"],keep:r=>s(r.status)==="APPROVED",ref:r=>s(r.purchaseRef),sub:r=>s(r.title),state:r=>s(r.status),act:["Compare","Comparer"],icon:Scale,href:r=>"/workforce/procurement/quotations/"+s(r.itemId)},
  2:{paths:[BUY+"orders?limit=100"],keep:r=>s(r.status)==="APPROVED",ref:r=>s(r.purchaseRef),sub:r=>s(r.supplierTitle),state:r=>s(r.status),act:["Mark sent","Marquer envoyé"],icon:Send,href:r=>"/workforce/procurement/purchase-orders/"+s(r.itemId)},
  3:{paths:[BUY+"orders?limit=100"],keep:r=>s(r.status)==="ORDERED",ref:r=>s(r.purchaseRef),sub:r=>s(r.supplierTitle),state:r=>s(r.status),act:["Open","Ouvrir"],icon:Truck,href:r=>"/workforce/procurement/purchase-orders/"+s(r.itemId)},
  4:{paths:[BUY+"invoices?limit=100"],keep:r=>match(r)!=="MATCHED",ref:r=>s(r.invoiceRef),sub:r=>s(r.supplierTitle),state:r=>match(r),act:["Match","Rapprocher"],icon:GitCompare,href:()=>"/workforce/procurement/invoice-matching"}}};

HOME_QUEUES.manager={0:approvals,1:reqQ("queue",["SUBMITTED","APPROVED","PICKED","ISSUED"],["Open","Ouvrir"]),
 2:{paths:[OFFICE+"held-batches?limit=100"],keep:()=>true,ref:r=>s(r.lot),sub:r=>s(r.title)+" · "+s(r.bin),state:()=>"HELD",act:["Inspect","Inspecter"],icon:ZoomIn,href:()=>"/workforce/stores/receiving-queue"}};
HOME_QUEUES.auditor={0:{...approvals,paths:[...approvals.paths,BUY+"orders?limit=100",BUY+"requisitions?limit=100"],keep:r=>approvals.keep(r)||s(r.status)==="SUBMITTED",
  ref:r=>s(r.purchaseRef)||approvals.ref(r),href:r=>r.purchaseRef?"/workforce/procurement/purchase-orders/"+s(r.itemId):approvals.href(r)},
 1:{paths:[],why:["no service records reports prepared for sign-off yet.","aucun service n’enregistre encore les rapports préparés pour visa."],keep:()=>true,ref:()=>"",sub:()=>"",state:()=>"",act:["Review","Examiner"],icon:Signature,href:()=>"/workforce/stores/reports"}};
HOME_QUEUES.requester={0:reqQ("mine",["DRAFT","HEAD_APPROVAL","SUBMITTED","APPROVED","PICKED"],["Follow","Suivre"]),
 1:{...reqQ("mine",["ISSUED","PART_ISSUED"],["Confirm receipt","Confirmer la réception"]),icon:CheckCheck},
 2:{paths:[OFFICE+"par-levels?limit=100"],keep:r=>Number(r.toTopUp??0)>0,ref:r=>s(r.title)||s(r.sku),sub:r=>s(r.unitCode)+" · "+s(r.cupboardQuantity)+" / "+s(r.parQuantity),state:()=>"BELOW_PAR",act:["Request","Demander"],icon:PackageCheck,href:()=>"/workforce/stock-requests/new"}};

export function HomeQueue({q,lang,caption}:{q:Q;lang:Lang;caption:string}){
 const fr=lang==="fr";const [rows,setRows]=useState<Row[]|null|undefined>(undefined);const [tick,setTick]=useState(0);
 useEffect(()=>{let live=true;setRows(undefined);(async()=>{const {call}=await import("../../lib/facility-configuration/api");
  if(!q.load&&!q.paths.length){if(live)setRows(null);return;}
  try{const all=q.load?await q.load():(await Promise.all(q.paths.map(p=>call<Row[]>(p)))).flat();if(live)setRows(all.filter(q.keep));}catch{if(live)setRows(null);}})();return ()=>{live=false;};},[q,tick]);
 const cols=fr?["Dossier","État",""]:["Record","State",""];
 if(rows===undefined)return <StateMessage kind="loading" lang={lang} message={fr?"Chargement…":"Loading…"}/>;
 if(rows===null)return <><Table caption={caption} cols={cols} rows={[]}/><StateMessage kind="unavailable" lang={lang} message={q.why?(fr?"Non connecté : ":"Not connected: ")+q.why[fr?1:0]:fr?"Non connecté : cette file n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.":"Not connected: this queue could not be read. This does not mean it is empty."} onRetry={()=>setTick(t=>t+1)}/></>;
 if(!rows.length)return <Empty>{fr?"Rien dans cette file.":"Nothing in this queue."}</Empty>;
 const I=q.icon;
 // S352: the drawn card head "N waiting, urgent first" (queueCard() of the drawing) and its first 10 rows; the count names every row
 // waiting, so nothing is cut silently: the rest is on the queue's own page behind each row action.
 return <><QueueHead caption={caption} n={rows.length} lang={lang}/><Table caption={caption} cols={cols} rows={rows.slice(0,10).map((r,i)=>({key:q.ref(r)+i,cells:[
  <span key="r"><b>{q.ref(r)||"—"}</b><small className={css.sub}>{q.sub(r)}</small></span>,s(q.state(r)).replace(/_/g," ").toLowerCase()||"—",
  <Link key="a" className={cx("button-primary",css.rowBtn)} href={q.href(r)} onClick={()=>rememberStockRecord(q.href(r),q.ref(r))}><I aria-hidden="true"/>{q.act[fr?1:0]}</Link>]}))}/></>;
}

/** The drawn queue card head: the queue name and "N waiting, urgent first" (S352). */
export function QueueHead({caption,n,lang}:{caption:string;n:number;lang:Lang}){
 return <div className={css.cardHead}><h2>{caption}</h2><small>{lang==="fr"?`${n} en attente, urgentes d’abord`:`${n} waiting, urgent first`}</small></div>;
}
/** Units issued per department from the ward-consumption read (GET office/ward-consumption, m22:read), largest first, top 10 (S347).
 * Shared by every office home that draws "Issued to departments". null = could not be read. */
export function issuedByDepartment(ward:Row[]|null):[string,number][]|null{
 return ward?Object.entries(ward.filter(r=>s(r.kind)==="ISSUE").reduce<Record<string,number>>((m,r)=>{const u=s(r.unitCode)||"—";m[u]=(m[u]??0)+Number(r.issued??0);return m;},{})).sort((x,y)=>y[1]-x[1]).slice(0,10) as [string,number][]:null;
}

/** Drawn KPI tiles and chart cards of the stores manager, auditor/approver and department requester homes (drawing 7, PAGES["My work"] tiles).
 * Figures come from the same reads as the queues; a figure no service gives (stock value, losses) is "—" with a Not connected line. */
export function RoleHomeFigures({role,lang}:{role:"manager"|"auditor"|"requester";lang:Lang}){
 const fr=lang==="fr";const [f,setF]=useState<Record<string,number|null>>({});const [mine,setMine]=useState<Row[]|null>(null);const [par,setPar]=useState<Row[]|null>(null);const [kpi,setKpi]=useState<Record<string,unknown>|null>(null);const [ward,setWard]=useState<Row[]|null>(null);
 useEffect(()=>{let live=true;(async()=>{const {call}=await import("../../lib/facility-configuration/api");
  const get=async(p:string)=>{try{return await call<Row[]>(p);}catch{return null;}};
  const n=(x:Row[]|null)=>x?x.length:null;
  if(role==="requester"){const m=await listRequests({scope:"mine"}).then(r=>r as unknown as Row[],()=>null);const p=await get(OFFICE+"par-levels?limit=100");if(!live)return;
   setMine(m);setPar(p);setF({open:m?m.filter(r=>["SUBMITTED","APPROVED","PICKED","ISSUED"].includes(s(r.status))).length:null,confirm:m?m.filter(r=>s(r.status)==="ISSUED").length:null,
    below:p?p.filter(r=>Number(r.toTopUp??0)>0).length:null,back:m?m.filter(r=>s(r.status)==="PART_ISSUED").length:null});return;}
  const [adj,dsp,reorder,expiry,orders,reqns,budgets,q]=await Promise.all([get("M22/stores/adjustments?state=PENDING&limit=100"),get(OFFICE+"disposals?limit=100"),get("M22/stores/reports/reorder?limit=100"),
   get("M22/stores/reports/expiry?limit=100"),role==="auditor"?get(BUY+"orders?limit=100"):null,role==="auditor"?get(BUY+"requisitions?limit=100"):null,role==="auditor"?get(BUY+"budgets?limit=100"):null,
   role==="manager"?listRequests({scope:"queue"}).then(r=>r as unknown as Row[],()=>null):null]);
  // Losses this month (auditor): units written down in the stores ledger this calendar month: decreasing adjustments and disposed returns (GET office/ledger, m22:read).
  const ledger=role==="auditor"?await get(OFFICE+"ledger?limit=100"):null;
  // Stock value at weighted-average cost and issues per department (GET office/kpis, office/ward-consumption, m22:read).
  const kp=await (async()=>{try{return await call<Record<string,unknown>>(OFFICE+"kpis");}catch{return null;}})();
  const wc=await get(OFFICE+"ward-consumption?limit=100");
  if(live){setKpi(kp);setWard(wc);}
  const month=new Date().toISOString().slice(0,7);
  const losses=ledger?ledger.filter(r=>s(r.occurredAt).slice(0,7)===month&&((s(r.movement)==="ADJUST"&&Number(r.signed??0)<0)||s(r.movement)==="RETURN_DISPOSED")).reduce((n,r)=>n+Math.abs(Number(r.signed??r.quantity??0)),0):null;
  if(!live)return;
  const waiting=adj&&dsp?adj.length+dsp.filter(r=>s(r.status)==="REQUESTED").length+(role==="auditor"?(orders&&reqns?[...orders,...reqns].filter(r=>s(r.status)==="SUBMITTED").length:0):0):null;
  setF({waiting,open:q?q.filter(r=>["SUBMITTED","APPROVED","PICKED","ISSUED"].includes(s(r.status))).length:null,low:reorder?reorder.filter(r=>r.belowReorderPoint===true).length:null,
   expiring:n(expiry),losses,value:kp&&kp.stockValueMinor!=null?Number(kp.stockValueMinor):null,budget:budgets?budgets.reduce((t,r)=>t+Number(r.remainingMinor??0),0):null});})();return ()=>{live=false;};},[role]);
 const v=(k:string)=>f[k]==null?"—":new Intl.NumberFormat(fr?"fr-FR":"en-GB").format(f[k] as number);
 const T=(key:string,label:[string,string],sub:[string,string],icon:Icon,href?:string)=>({key,icon,label:label[fr?1:0],value:v(key),sub:sub[fr?1:0]||undefined,href});
 const NC=fr?"Non connecté : aucun service ne donne encore ce chiffre.":"Not connected: no service gives this figure yet.";
 const items=role==="requester"?[T("open",["Open requests","Demandes ouvertes"],["",""],ClipboardList,"/workforce/stores/my-requests"),T("confirm",["To confirm","À confirmer"],["deliveries","livraisons"],PackageCheck,"/workforce/stores/deliveries-to-confirm"),
   T("below",["Below par","Sous le niveau"],["cupboard items","articles de l’armoire"],Layers,"/workforce/stores/ward-par-levels"),T("back",["Back-orders","Reliquats"],["still owed to you","encore dus"],Repeat,"/workforce/stores/my-requests")]
  :role==="manager"?[T("waiting",["Waiting for you","En attente de vous"],["approvals and inspections","approbations et inspections"],CheckCheck,"/workforce/stores/approval-queue"),T("open",["Open requests","Demandes ouvertes"],["all departments","tous les services"],ClipboardList,"/workforce/stores/approval-queue"),
   T("low",["Low stock","Stock bas"],["items","articles"],ShoppingCart,"/workforce/procurement/reorder"),T("expiring",["Expiring or expired","Périmés ou bientôt"],["batches","lots"],CalendarClock,"/workforce/stores/batches-and-expiry"),T("value",["Stock value","Valeur du stock"],["at batch cost","au coût du lot"],Coins,"/workforce/stores/reports")]
  :[T("waiting",["Waiting for you","En attente de vous"],["decisions","décisions"],CheckCheck,"/workforce/stores/approval-queue"),T("value",["Stock value","Valeur du stock"],["at batch cost","au coût du lot"],Coins,"/workforce/stores/reports"),
   T("losses",["Losses this month","Pertes du mois"],["units: counts, damage, disposal","unités : inventaires, dommages, destruction"],TrendingDown,"/workforce/stores/stock-ledger"),T("budget",["Budget left","Budget restant"],["all categories","toutes catégories"],PiggyBank,"/workforce/procurement/budgets")];
 const byCat=kpi&&Array.isArray(kpi.stockValueByCategory)?kpi.stockValueByCategory as Row[]:null;
 const issued=issuedByDepartment(ward);
 const statuses=["DRAFT","SUBMITTED","APPROVED","PICKED","ISSUED","PART_ISSUED","RECEIVED"];
 return <><Kpis label={fr?"Chiffres":"Figures"} items={items}/>
  <div className={css.grid}>{role==="requester"?<>
   <Card id="req-by-status" title={fr?"Vos demandes par état":"Your requests by status"}>{mine?<StockRing label={fr?"Vos demandes par état":"Your requests by status"} data={statuses.map(x=>[x.replace("_"," ").toLowerCase(),mine.filter(r=>s(r.status)===x).length] as [string,number])}/>:<Line>{NC}</Line>}</Card>
   <Card id="req-par" title={fr?"Armoire par rapport au niveau":"Cupboard against par"}>{par&&par.length?<Bars label={fr?"Armoire par rapport au niveau":"Cupboard against par"} data={par.slice(0,10).map(r=>[s(r.title)||s(r.sku),Math.round(Number(r.cupboardQuantity??0)/Math.max(1,Number(r.parQuantity??1))*100)] as [string,number])}/>:<Line>{par?(fr?"Aucun niveau d’armoire.":"No cupboard par levels."):NC}</Line>}</Card></>
   :<><Card id="mgr-value" title={fr?"Valeur du stock par catégorie":"Stock value by category"}>{byCat&&byCat.length?<StockRing label={fr?"Valeur du stock par catégorie":"Stock value by category"} data={byCat.slice(0,8).map(r=>[s(r.category).replace(/_/g," ").toLowerCase(),Math.round(Number(r.valueMinor??0))] as [string,number])}/>:<Line>{byCat?(fr?"Aucun article en stock n’a de coût enregistré.":"No item in stock has a recorded cost."):(fr?"Ces chiffres n’ont pas pu être lus. Cela ne signifie pas qu’il n’y en a pas.":"These figures could not be read. This does not mean there are none.")}</Line>}</Card>
    <Card id="mgr-issued" title={fr?"Servi aux services":"Issued to departments"}>{issued&&issued.length?<Bars label={fr?"Servi aux services":"Issued to departments"} data={issued}/>:<Line>{issued?(fr?"Rien n’a encore été servi aux services.":"Nothing has been issued to departments yet."):(fr?"Ces chiffres n’ont pas pu être lus. Cela ne signifie pas qu’il n’y en a pas.":"These figures could not be read. This does not mean there are none.")}</Line>}</Card></>}
  </div>
  {(role!=="requester")&&kpi&&<Line>{(fr?"Valeur du stock : quantité en stock × coût moyen pondéré":"Stock value: quantity on hand × weighted-average cost")+(kpi.stockValueCurrency?" ("+String(kpi.stockValueCurrency)+")":"")+(Number(kpi.stockValueUncostedItems??0)>0?(fr?" ; articles en stock sans coût, non comptés : ":"; items in stock with no cost, not counted: ")+String(kpi.stockValueUncostedItems):"")+"."}</Line>}
  {(role!=="requester")&&!kpi&&<Line>{fr?"Valeur du stock : ces chiffres n’ont pas pu être lus. Cela ne signifie pas qu’il n’y en a pas.":"Stock value: these figures could not be read. This does not mean there are none."}</Line>}
  {role==="auditor"&&<Line>{fr?"Pertes du mois : unités sorties par ajustement négatif ou retour détruit, d’après le registre du magasin (100 derniers mouvements).":"Losses this month: units written down by negative adjustments or disposed returns, from the stores ledger (last 100 movements)."}</Line>}</>;
}

/** The drawn icon of each home queue tab (queues() in 7-stock-office.html, Tabler icons drawn with their Lucide counterparts). */
export const TAB_ICONS:Record<"storekeeper"|"procurement"|"manager"|"auditor"|"requester",LucideIcon[]>={
 storekeeper:[Inbox,ShoppingBasket,Truck,Undo2,ArrowLeftRight,ListOrdered],requester:[Inbox,PackageCheck,Layers],
 procurement:[ShoppingCart,Scale,Send,Truck,Receipt],manager:[SquareCheck,Inbox,ZoomIn],auditor:[SquareCheck,Signature]};
/** The count on every tab, as drawn (each tab shows how many rows wait in it); undefined while unread or when the queue has no service. */
export function useQueueCounts(role:keyof typeof HOME_QUEUES):Record<number,number|undefined>{
 const [n,setN]=useState<Record<number,number|undefined>>({});
 useEffect(()=>{let live=true;(async()=>{const {call}=await import("../../lib/facility-configuration/api");
  await Promise.all(Object.entries(HOME_QUEUES[role]).map(async([k,q])=>{if(!q.load&&!q.paths.length)return;
   try{const all=q.load?await q.load():(await Promise.all(q.paths.map(p=>call<Row[]>(p)))).flat();if(live)setN(m=>({...m,[+k]:all.filter(q.keep).length}));}catch{/* unread: no count */}}));})();
  return ()=>{live=false;};},[role]);
 return n;
}
