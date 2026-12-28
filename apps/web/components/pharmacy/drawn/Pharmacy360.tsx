"use client";
/**
 * The drawn "360" parts of 5-pharmacy.html that no pharmacy service serves yet (HANDOVER 18 Dec, row 5): the medicine's Suppliers,
 * Orders and receipts and Price tabs, the batch's Supplier and receipt and Price tabs, and the supplier profile page. Each keeps the
 * drawing's tab bar, card and table columns. Figures the pharmacy service already gives (approved receipt movements: date, batch,
 * quantity) are shown; everything else (supplier directory, purchase orders, goods received notes, cost, selling price) shows the
 * "Not connected" panel with its reason. No sample value from the drawing is ever shown. Contracts: docs/drawings/contracts-needed/5-pharmacy.yaml.
 */
import {belowZero} from "../../../lib/status-colours";
import Link from "next/link";
import {useEffect,useState,type ReactNode} from "react";
import {ArrowLeft,Building2,Coins,Contact,Files,FileText,History,Lock,MessageSquareWarning,Package,ReceiptText,Truck,Undo2,type LucideIcon} from "lucide-react";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {stateLabel} from "../../../lib/clinical/server-message";
import {useCurrencyCode} from "../../../lib/facility-currency";
import {amountText,useCurrencyNames} from "../../../lib/currency-names";
import {css} from "./dw-classes";
import {NotConnected} from "./NotConnected";
import {readBatchCost,showMoney,type BatchCost} from "../../../lib/pharmacy/batch-cost";
import {useMayRead} from "../../../lib/app-shell/viewer-access";
import {supplierHref} from "../detail-links";
import {followUpDay,followUpWords} from "../../../lib/pharmacy/supplier-claim";
import {ClaimForm} from "./SupplierClaims";
import {useMedicineNames} from "./data";
import {useDrawer,useIo,useRead} from "./kit";

type Lang="en"|"fr";
type Row=Record<string,unknown>;
const s=(v:unknown)=>v===null||v===undefined?"":String(v);
const list=(v:unknown):Row[]=>Array.isArray(v)?v.filter(r=>r&&typeof r==="object") as Row[]:[];
const day=(v:unknown)=>{const t=s(v);if(!t)return "—";try{return showTime(t,{part:"date"});}catch{return t;}};
type Pair=[string,string];

const SUPPLY_REASON:Pair=["Procurement orders and goods received notes do not yet record which medicine or batch they were for, and no service gives a purchase cost or selling price. The supplier profile shows the recorded suppliers, orders and receipts.",
 "Les bons de commande et de réception n’enregistrent pas encore le médicament ni le lot concerné, et aucun service ne donne de coût d’achat ni de prix de vente. La fiche fournisseur montre les fournisseurs, commandes et réceptions enregistrés."];

/** The drawing's tab bar of a record page (tabbar360): one button per tab, the current one primary. */
export function TabBar360<K extends string>({lang,label,tabs,active,onChange}:{lang:Lang;label:Pair;tabs:[K,LucideIcon,Pair][];active:K;onChange:(k:K)=>void}){
 const say=(p:Pair)=>lang==="fr"?p[1]:p[0];
 return <div className={css.bar} role="tablist" aria-label={say(label)}>{tabs.map(([k,I,name])=><button key={k} type="button" role="tab" aria-selected={active===k} className={css.b+(active===k?" "+css.p:"")} onClick={()=>onChange(k)}><I aria-hidden="true"/><span>{say(name)}</span></button>)}</div>;
}
function Card({title,children}:{title:string;children:ReactNode}){return <section className={css.sec}><h2><span>{title}</span></h2>{children}</section>;}
function Table({lang,head,rows,none}:{lang:Lang;head:Pair[];rows:ReactNode[][];none:Pair}){
 const say=(p:Pair)=>lang==="fr"?p[1]:p[0];
 return <div className={css.tWrap}><table className={"list-rows "+css.t+" "+css.tCards}><thead><tr>{head.map((h,i)=><th key={i} scope="col">{say(h)}</th>)}</tr></thead>
  <tbody>{rows.length?rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j} data-label={head[j]?say(head[j]):undefined}><div>{c}</div></td>)}</tr>):<tr><td colSpan={head.length}>{say(none)}</td></tr>}</tbody></table></div>;
}
const gap=(lang:Lang,parts:Pair[])=><NotConnected lang={lang} parts={parts} reason={SUPPLY_REASON}/>;
const dash=(lang:Lang)=><span className={css.g} title={lang==="fr"?"Non connecté":"Not connected"}>—</span>;

const BUY_HEAD:Pair[]=[["Purchase order","Bon de commande"],["Goods received note","Bon de réception"],["Batch","Lot"],["Supplier","Fournisseur"],["Received","Reçu"],["Quantity","Quantité"]];
/** Purchase orders and goods received: the approved receipts the service records for these batches. The goods-received note and
 * supplier come from the server's batch-cost read (the goods-received line that delivered the batch; head of pharmacy only); the
 * purchase order is not yet linked to a batch by procurement. */
function Buys({lang,receipts,productCode=""}:{lang:Lang;receipts:Row[];productCode?:string}){
 const costs=useBatchCosts([...new Set(receipts.map(m=>s(m.batchNo)).filter(Boolean))],productCode);
 const by=new Map(costs.map(c=>[s(c.batchNo),c]));
 const rows=receipts.map(m=>{const c=by.get(s(m.batchNo));return [dash(lang),s(c?.receiptRef)||dash(lang),s(m.batchNo)||"\u2014",s(c?.supplierRef)||dash(lang),day(m.decidedAt??m.proposedAt),s(m.quantity)||"\u2014"];});
 const linked=costs.some(c=>c.receiptRef||c.supplierRef);
 return <><Table lang={lang} head={BUY_HEAD} none={["No order recorded","Aucune commande enregistr\u00e9e"]} rows={rows}/>
  {gap(lang,linked?[["Purchase order","Bon de commande"]]:[["Purchase order","Bon de commande"],["Goods received note","Bon de r\u00e9ception"],["Supplier","Fournisseur"]])}</>;
}
/** Cost and margin of each batch, read from the goods-received line that delivered it (operations M21 batch-cost). A refused or
 * failed read (the cost is for the head of pharmacy only, enforced by the server) leaves the row out. */
export function useBatchCosts(batchNos:string[],productCode:string):BatchCost[]{
 const may=useMayRead("billing"),key=may?batchNos.join("|"):"";const [rows,setRows]=useState<BatchCost[]>([]);
 useEffect(()=>{let live=true;const nos=key?key.split("|").filter(Boolean):[];setRows([]);if(!nos.length)return;
  Promise.all(nos.map(n=>readBatchCost(n,productCode).catch(()=>null))).then(r=>{if(live)setRows(r.filter((c):c is BatchCost=>Boolean(c&&c.received)));});
  return()=>{live=false;};},[key,productCode]);
 return rows;
}
/** Sale price and stock value of a medicine, only when a price is really known. */
function Price({lang,batchNos=[],productCode="",onHand=""}:{lang:Lang;batchNos?:string[];productCode?:string;onHand?:string}){
 const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 const costs=useBatchCosts(batchNos,productCode);
 const priced=costs.find(c=>typeof c.tariffPriceMinor==="number");
 const sell=priced&&typeof priced.tariffPriceMinor==="number"?showMoney(priced.tariffPriceMinor,s(priced.tariffCurrency)):null;
 const value=priced&&typeof priced.tariffPriceMinor==="number"&&/^[0-9]+(\.[0-9]+)?$/.test(onHand)?showMoney(Math.round(Number(onHand)*priced.tariffPriceMinor),s(priced.tariffCurrency)):null;
 const rows=costs.filter(c=>!c.ambiguous).map(c=>[s(c.batchNo)||"—",s(c.supplierRef)||"—",typeof c.unitCostMinor==="number"?showMoney(c.unitCostMinor,s(c.currency)):"—",
  typeof c.marginMinor==="number"?showMoney(c.marginMinor,s(c.currency)):"—"]);
 return <><Card title={say("Price","Prix")}><div className={css.line}><span className={css.g}>{say("Selling price","Prix de vente")}</span><b>{sell??"—"}</b></div><div className={css.line}><span className={css.g}>{say("Value at selling price","Valeur au prix de vente")}</span><b>{value??"—"}</b></div></Card>
  <Card title={say("Purchase cost by batch","Coût d’achat par lot")}><Table lang={lang} head={[["Batch","Lot"],["Supplier","Fournisseur"],["Cost each","Coût unitaire"],["Margin each","Marge unitaire"]]} none={["No cost recorded","Aucun coût enregistré"]} rows={rows}/>
   <div className={css.w+" "+css.n}><Lock aria-hidden="true"/><span>{say("Purchase cost is shown to the head of pharmacy only.","Le coût d’achat n’est visible que par le chef de la pharmacie.")}</span></div></Card>
  {!sell&&!rows.length&&gap(lang,[["Selling price","Prix de vente"],["Purchase cost","Coût d’achat"]])}</>;
}
/** Suppliers of a medicine: the supplier of each batch's goods-received line (same server read as the Price tab), one row per supplier with its batches and Open supplier. */
function MedicineSuppliers({lang,batchNos,productCode}:{lang:Lang;batchNos:string[];productCode:string}){
 const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 const costs=useBatchCosts(batchNos,productCode);
 const by=new Map<string,string[]>();
 for(const c of costs){const sup=s(c.supplierRef);if(sup)by.set(sup,[...(by.get(sup)??[]),s(c.batchNo)]);}
 const rows=[...by].map(([sup,nos])=>{const href=supplierHref(sup);return [sup,nos.join(", "),dash(lang),href?<Link key="o" className={css.b+" "+css.row} href={href}><Building2 aria-hidden="true"/><span>{say("Open supplier","Ouvrir le fournisseur")}</span></Link>:"—"];});
 return <><Card title={say("Suppliers","Fournisseurs")}><Table lang={lang} head={[["Supplier","Fournisseur"],["Batches","Lots"],["Contact","Contact"],["",""]]} none={["No supplier","Aucun fournisseur"]} rows={rows}/></Card>{!rows.length&&gap(lang,[["Suppliers","Fournisseurs"]])}</>;
}
const receiptsOf=(moves:unknown,batchIds:Set<string>)=>list(moves).filter(m=>s(m.movementType)==="RECEIPT"&&s(m.status)==="APPROVED"&&batchIds.has(s(m.batchId).toLowerCase()));

/** The medicine page's Suppliers, Orders and receipts and Price panels (drawing: Drug detail, tabs sup, buy, price), shown as tabs of the medicine page. */
export function MedicineSupplyPanel({lang,tab,batchIds,moves,batchNos,productCode,onHand}:{lang:Lang;tab:"sup"|"buy"|"price";batchIds:string[];moves:unknown;batchNos?:string[];productCode?:string;onHand?:string}){
 const say=(en:string,fr:string)=>lang==="fr"?fr:en;const ids=new Set(batchIds.map(b=>b.toLowerCase()));
 if(tab==="sup")return <MedicineSuppliers lang={lang} batchNos={batchNos??[]} productCode={productCode??""}/>;
 if(tab==="buy")return <Card title={say("Purchase orders and goods received","Commandes et réceptions de marchandises")}><Buys lang={lang} receipts={receiptsOf(moves,ids)} productCode={productCode}/></Card>;
 return <Price lang={lang} batchNos={batchNos} productCode={productCode} onHand={onHand}/>;
}
/** The batch page's Supplier and receipt and Price tabs (drawing: Batch detail, tabs buy, price). */
export function BatchSupplyTabs({lang,batchId,moves,batchNo,productCode,onHand,tab}:{lang:Lang;batchId:string;moves:unknown;batchNo?:string;productCode?:string;onHand?:string;/** The batch page's own six tabs choose the panel; without it this part shows its own two tabs. */tab?:"buy"|"price"}){
 type K="buy"|"price";const [own,setT]=useState<K>("buy");const t=tab??own;const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 return <div data-pharmacy-360="batch">
  {!tab&&<TabBar360<K> lang={lang} label={["Supply","Approvisionnement"]} active={t} onChange={setT} tabs={[["buy",FileText,["Supplier and receipt","Fournisseur et réception"]],["price",Coins,["Price","Prix"]]]}/>}
  {t==="buy"&&<Card title={say("Supplier and receipt","Fournisseur et réception")}><Buys lang={lang} receipts={receiptsOf(moves,new Set([batchId.toLowerCase()]))} productCode={productCode}/></Card>}
  {t==="price"&&<Price lang={lang} batchNos={batchNo?[batchNo]:[]} productCode={productCode} onHand={onHand}/>}
 </div>;
}

type SK="info"|"contacts"|"products"|"history"|"expected"|"orders"|"money"|"invoices"|"receipts"|"claims"|"docs";
const SUP_TABS:[SK,LucideIcon,Pair][]=[["info",Building2,["Business information","Informations de l’entreprise"]],["contacts",Contact,["Contacts","Contacts"]],["products",Package,["Products supplied","Produits fournis"]],
 ["history",History,["Supply history","Historique des livraisons"]],["expected",Truck,["Expected next","Prochaines livraisons"]],["orders",FileText,["Purchase orders","Bons de commande"]],
 ["claims",Undo2,["Returns and claims","Retours et réclamations"]],["docs",Files,["Documents","Documents"]]];
/** The head of pharmacy's money tabs (drawing: shown only when HEAD()), placed after Purchase orders. */
const HEAD_TABS:[SK,LucideIcon,Pair][]=[["money",Coins,["Balance and payments","Solde et paiements"]],["invoices",FileText,["Invoices","Factures"]],["receipts",ReceiptText,["Receipts","Reçus"]]];
/** The supplier profile page (drawing: Supplier profile), opened with ?supplier=<supplier id or name>. Business information, contacts,
 * supply history, expected deliveries, purchase orders and (head of pharmacy) invoices come from the procurement office reads
 * (GET M21/procurement/office/suppliers|orders|receipts|invoices, m21:read checked by the service). Products supplied, returns, payments,
 * payment receipts and supplier documents read supplier-returns, supplier-payments (V620), supplier-documents (V021 supplier document register) and contracts.
 * "In stock" per product stays "—": pharmacy stock is held by pharmacy-core, not procurement. */
/** `accounts`: the viewer holds the head-of-pharmacy permission (pharmacy.stock.approve), checked on the server by the page that renders this. */
type SupplyRead={sup:Row|null;orders:Row[];receipts:Row[];invoices:Row[];returns:Row[];payments:Row[];docs:Row[];contracts:Row[]}|"denied"|"failed"|null;
const money=(minor:unknown,cur:unknown,lang:Lang,fallback:string|null)=>{const n=Number(minor);const c=s(cur)||fallback||"";if(minor===null||minor===undefined||!Number.isFinite(n)||!c)return "—";
 return amountText(n,c,lang);};
/**
 * One supplier: orders, deliveries, invoices, returns, documents and contracts from procurement. Payments are read only for people who may see the
 * accounts.
 */
export function SupplierProfilePage({supplier,lang,accounts=false,records=false}:{supplier:string;lang:Lang;accounts?:boolean;/** May write a claim; the service decides again. */records?:boolean}){
 useCurrencyNames();
 const {toast}=useIo(),drawer=useDrawer(),med=useMedicineNames(lang),[tick,setTick]=useState(0),stock=useRead<Row[]>(records?"stock":null);
 const [t,setT]=useState<SK>("info");const say=(en:string,fr:string)=>lang==="fr"?fr:en;const p=(x:Pair)=>lang==="fr"?x[1]:x[0];
 const [read,setRead]=useState<SupplyRead>(null);const cur=useCurrencyCode();useFacilityProfile();
 useEffect(()=>{let live=true;setRead(null);(async()=>{const {call,OperationsError}=await import("../../../lib/facility-configuration/api");
  try{const B="M21/procurement/office/";const [sups,orders,receipts,invoices,returns,payments,docs,contracts]=await Promise.all([call<Row[]>(B+"suppliers?limit=100"),call<Row[]>(B+"orders?limit=100"),call<Row[]>(B+"receipts?limit=100"),accounts?call<Row[]>(B+"invoices?limit=100"):Promise.resolve([] as Row[]),
    call<Row[]>(B+"supplier-returns?limit=100"),accounts?call<Row[]>(B+"supplier-payments?limit=100"):Promise.resolve([] as Row[]),call<Row[]>(B+"supplier-documents?limit=100"),call<Row[]>(B+"contracts?limit=100")]);
   const key=supplier.trim().toLowerCase();const sup=list(sups).find(r=>s(r.supplierId).toLowerCase()===key||s(r.title).trim().toLowerCase()===key)??null;
   const id=sup?s(sup.supplierId).toLowerCase():key;const mine=(r:Row)=>s(r.supplierRef).toLowerCase()===id;
   // What the pharmacy sent back or claimed itself, with the supplier's answer, is in its own register; a failed read is a failed page, never an empty list.
   const sent=await fetch("/api/pharmacy/proxy/supplier-follow-up",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
   if(!sent.ok)throw new Error("supplier_returns_unavailable");
   const names=new Set([id,key,s(sup?.title).trim().toLowerCase()].filter(Boolean));
   const both=await sent.json() as Row,ours=(rows:unknown,claim:boolean)=>list(rows).filter(r=>names.has(s(r.supplierRef).trim().toLowerCase())).map(r=>({...r,claim,ours:true}) as Row);
   const own=[...ours(both.claims,true),...ours(both.returns,false)];
   if(live)setRead({sup,orders:list(orders).filter(mine),receipts:list(receipts).filter(mine),invoices:list(invoices).filter(mine),returns:[...own,...list(returns).filter(mine)],
    payments:list(payments).filter(mine),docs:list(docs).filter(mine),contracts:list(contracts).filter(r=>s(r.supplierId).toLowerCase()===id)});}
  catch(e){if(live)setRead(e instanceof OperationsError&&(e.status===403||e.status===401)?"denied":"failed");}})();return ()=>{live=false;};},[supplier,accounts,tick]);
 const ok=read&&typeof read==="object"?read:null;const sup=ok?.sup??null;
 // States in the reader's language, never the stored code.
 const stateWord=(v:unknown)=>s(v)?stateLabel(s(v),lang):"—";
 const supState=s(sup?.status).toUpperCase(),supTone=/^(ACTIVE|APPROVED)$/.test(supState)?"Given":/^(BLOCKED|SUSPENDED|REJECTED)$/.test(supState)?"Urgent":"Pending";
 const kv=(items:[Pair,string][])=><Card title={p(SUP_TABS[0][2])}>{items.map(([k,v])=><div key={k[0]} className={css.line}><span className={css.g}>{p(k)}</span><b>{v||"—"}</b></div>)}</Card>;
 const tbl=(title:Pair,head:Pair[],none:Pair,rows:ReactNode[][]=[])=><Card title={p(title)}><Table lang={lang} head={head} none={none} rows={rows}/></Card>;
 const inv=(ok?.invoices??[]).reduce((n,v)=>n+Number(v.amountMinor??0),0),paid=(ok?.payments??[]).reduce((n,v)=>n+Number(v.amountMinor??0),0);
 const orderRows=(ok?.orders??[]).map(o=>[s(o.purchaseRef)||"—",day(o.orderedAt),s(o.title)||"—",dash(lang),stateWord(o.state??o.status)]);
 const body:Record<SK,ReactNode>={
  info:kv([[["Legal name","Raison sociale"],sup?s(sup.title):supplier],[["What they supply","Ce qu’il fournit"],""],[["Address","Adresse"],""],[["Tax number (NIU)","Numéro fiscal (NIU)"],""],
   [["Status","État"],sup?stateWord(sup.status):""],[["Batches supplied","Lots fournis"],ok?String(ok.receipts.length):""]]),
  contacts:tbl(["Contacts","Contacts"],[["Person","Personne"],["Role","Rôle"],["Telephone","Téléphone"],["Email","E-mail"]],["No contact","Aucun contact"],
   sup&&(s(sup.phone)||s(sup.email))?[[s(sup.title)||"—","—",s(sup.phone)||"—",s(sup.email)||"—"]]:[]),
  products:tbl(["Every product supplied","Tous les produits fournis"],[["Medicine","Médicament"],["Batches","Lots"],["In stock","En stock"]],["No product","Aucun produit"],
   Object.entries((ok?.receipts??[]).reduce<Record<string,number>>((m,r)=>{const k=s(r.title)||s(r.purchaseRef)||"—";m[k]=(m[k]??0)+1;return m;},{})).map(([k,n])=>[k,String(n),dash(lang)])),
  history:<Card title={say("Supply history","Historique des livraisons")}><Table lang={lang} head={BUY_HEAD} none={["No order recorded","Aucune commande enregistrée"]}
   rows={(ok?.receipts??[]).map(r=>[s(r.purchaseRef)||"—",s(r.receiptRef)||"—",dash(lang),s(r.supplierTitle)||s(sup?.title)||"—",day(r.receivedAt),s(r.accepted)||"0"])}/></Card>,
  expected:tbl(["Next expected supplies","Prochaines livraisons attendues"],[["Order","Commande"],["Due","Échéance"],["Medicines","Médicaments"],["State","État"]],["Nothing expected","Rien d’attendu"],
   (ok?.orders??[]).filter(o=>s(o.state??o.status)==="ORDERED"&&!s(o.receiptRef)).map(o=>[s(o.purchaseRef)||"—",dash(lang),s(o.title)||"—",stateWord(o.state??o.status)])),
  orders:tbl(["Purchase orders","Bons de commande"],[["Order","Commande"],["Date","Date"],["Medicine","Médicament"],["Quantity","Quantité"],["State","État"]],["No order","Aucune commande"],orderRows),
  claims:<>{tbl(["Returns and claims","Retours et réclamations"],[["Batch","Lot"],["Medicine","Médicament"],["Problem","Problème"],["State","État"]],["No return or claim","Aucun retour ni réclamation"],
   (ok?.returns??[]).map(r=>r.ours===true?[s(r.batchNo)||"—",med(r.productCode),s(r.whatIsWrong)||s(r.reason)||"—",followUpWords(r,r.claim===true,lang)+", "+day(followUpDay(r))]
    :[s(r.returnRef)||"—",s(r.title)||"—",stateWord(r.reasonCode),say("Returned ","Retourné le ")+day(r.returnedAt)]))}
   {records&&ok&&<div className={css.bar}><button type="button" className={css.b} disabled={!Array.isArray(stock)} onClick={()=>drawer.open({title:say("Record a claim","Enregistrer une réclamation"),body:<ClaimForm batches={Array.isArray(stock)?stock:[]} supplier={s(sup?.title)||supplier} med={med} done={m=>{drawer.close();toast(m);setTick(n=>n+1);}}/>})}><MessageSquareWarning aria-hidden="true"/><span>{say("Record a claim","Enregistrer une réclamation")}</span></button></div>}</>,
  money:<><Card title={say("Balance","Solde")}>{([["Invoiced","Facturé"],["Paid","Payé"],["Balance we owe","Solde dû"]] as Pair[]).map((k,i)=><div key={k[0]} className={css.line}><span className={css.g}>{p(k)}</span><b className={belowZero([inv,paid,inv-paid][i])}>{ok&&ok.invoices.length?money([inv,paid,inv-paid][i],ok.invoices[0].currency,lang,cur):"—"}</b></div>)}</Card>
   {tbl(["Payments","Paiements"],[["Payment","Paiement"],["Invoice","Facture"],["Date","Date"],["Amount","Montant"]],["No payment","Aucun paiement"],
    (ok?.payments??[]).map(v=>[s(v.paymentRef)||"—",s(v.invoiceRef)||"—",day(v.paidOn),money(v.amountMinor,v.currency,lang,cur)]))}</>,
  invoices:tbl(["Invoices","Factures"],[["Invoice","Facture"],["Order","Commande"],["Received note","Bon de réception"],["Amount","Montant"],["Paid","Payé"],["Due","Dû"],["State","État"]],["No invoice","Aucune facture"],
   (ok?.invoices??[]).map(v=>[s(v.invoiceRef)||"—",s(v.purchaseRef)||"—",dash(lang),money(v.amountMinor,v.currency,lang,cur),money(v.paidMinor??0,v.currency,lang,cur),money(Number(v.amountMinor??0)-Number(v.paidMinor??0),v.currency,lang,cur),stateWord(v.matchState??v.matchstate)])),
  receipts:tbl(["Payment receipts","Reçus de paiement"],[["Receipt","Reçu"],["Invoice","Facture"],["Amount","Montant"],["",""]],["No receipt","Aucun reçu"],
   (ok?.payments??[]).filter(v=>s(v.receiptRef)).map(v=>[s(v.receiptRef),s(v.invoiceRef)||"—",money(v.amountMinor,v.currency,lang,cur),day(v.paidOn)])),
  docs:tbl(["Documents","Documents"],[["Document","Document"],["Valid until","Valide jusqu’au"],["State","État"]],["No document","Aucun document"],
   [...(ok?.docs??[]).map(d=>[s(d.title)||stateWord(d.kind),s(d.validUntil)?day(d.validUntil):"—",stateWord(d.state)]),
    ...(ok?.contracts??[]).map(c=>[say("Contract ","Contrat ")+(s(c.contractRef)||"—"),s(c.validUntil)?day(c.validUntil):"—",stateWord(c.state)])])};
 const unread:SK[]=[];
 return <div className={css.page} data-pharmacy-page="supplier" lang={lang}>
  <h1>{say("Supplier profile","Fiche fournisseur")}</h1>
  <div className={css.bar}><Link className={css.b} href={screenPath("M22-S01")}><ArrowLeft aria-hidden="true"/><span>{say("Back to Inventory","Retour à l’inventaire")}</span></Link><b>{s(sup?.title)||supplier}</b>{supState&&<span className={css.pill+" "+css[supTone]}>{stateWord(supState)}</span>}</div>
  <TabBar360<SK> lang={lang} label={["Supplier profile","Fiche fournisseur"]} active={t} onChange={setT} tabs={accounts?[...SUP_TABS.slice(0,6),...HEAD_TABS,...SUP_TABS.slice(6)]:SUP_TABS}/>
  {read===null&&<p className={css.g} role="status">{say("Loading…","Chargement…")}</p>}
  {body[t]}
  {read==="denied"&&<NotConnected lang={lang} parts={[["Supplier profile","Fiche fournisseur"]]} reason={["Your job does not include reading supplier records.","Votre poste ne permet pas de lire les fiches fournisseurs."]}/>}
  {read==="failed"&&<NotConnected lang={lang} parts={[["Supplier profile","Fiche fournisseur"]]} reason={["The procurement records could not be read. This does not mean there are none.","Les dossiers d’achat n’ont pas pu être lus. Cela ne signifie pas qu’il n’y en a pas."]}/>}
  {ok&&!sup&&<p className={css.g} role="status">{say("No recorded supplier has this name or reference.","Aucun fournisseur enregistré ne porte ce nom ou cette référence.")}</p>}
  {unread.includes(t)&&<NotConnected lang={lang} parts={[[...SUP_TABS,...HEAD_TABS].find(x=>x[0]===t)![2]]} reason={["Procurement records no product, return, payment or supplier document against a supplier yet.","Les achats n’enregistrent encore ni produit, ni retour, ni paiement, ni document par fournisseur."]}/>}
  {drawer.node}
 </div>;
}
