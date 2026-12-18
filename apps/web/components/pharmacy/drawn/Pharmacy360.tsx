"use client";
/**
 * The drawn "360" parts of 5-pharmacy.html that no pharmacy service serves yet (HANDOVER 18 Dec, row 5): the medicine's Suppliers,
 * Orders and receipts and Price tabs, the batch's Supplier and receipt and Price tabs, and the supplier profile page. Each keeps the
 * drawing's tab bar, card and table columns. Figures the pharmacy service already gives (approved receipt movements: date, batch,
 * quantity) are shown; everything else (supplier directory, purchase orders, goods received notes, cost, selling price) shows the
 * "Not connected" panel with its reason. No sample value from the drawing is ever shown. Contracts: docs/drawings/contracts-needed/5-pharmacy.yaml.
 */
import Link from "next/link";
import {useState,type ReactNode} from "react";
import {ArrowLeft,Building2,Coins,Contact,Files,FileText,History,Lock,Package,Receipt,ReceiptText,Truck,Undo2,type LucideIcon} from "lucide-react";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {showTime} from "../../../lib/facility-profile";
import {css} from "./dw-classes";
import {NotConnected} from "./NotConnected";

type Lang="en"|"fr";
type Row=Record<string,unknown>;
const s=(v:unknown)=>v===null||v===undefined?"":String(v);
const list=(v:unknown):Row[]=>Array.isArray(v)?v.filter(r=>r&&typeof r==="object") as Row[]:[];
const day=(v:unknown)=>{const t=s(v);if(!t)return "—";try{return showTime(t,{part:"date"});}catch{return t;}};
type Pair=[string,string];

const SUPPLY_REASON:Pair=["The pharmacy service has no read for the supplier directory, purchase orders, goods received notes, purchase cost or selling price yet.",
 "Le service de la pharmacie n’a encore aucune lecture de l’annuaire des fournisseurs, des bons de commande, des bons de réception, du coût d’achat ni du prix de vente."];

/** The drawing's tab bar of a record page (tabbar360): one button per tab, the current one primary. */
export function TabBar360<K extends string>({lang,label,tabs,active,onChange}:{lang:Lang;label:Pair;tabs:[K,LucideIcon,Pair][];active:K;onChange:(k:K)=>void}){
 const say=(p:Pair)=>lang==="fr"?p[1]:p[0];
 return <div className={css.bar} role="tablist" aria-label={say(label)}>{tabs.map(([k,I,name])=><button key={k} type="button" role="tab" aria-selected={active===k} className={css.b+(active===k?" "+css.p:"")} onClick={()=>onChange(k)}><I aria-hidden="true"/><span>{say(name)}</span></button>)}</div>;
}
function Card({title,children}:{title:string;children:ReactNode}){return <section className={css.sec}><h2><span>{title}</span></h2>{children}</section>;}
function Table({lang,head,rows,none}:{lang:Lang;head:Pair[];rows:ReactNode[][];none:Pair}){
 const say=(p:Pair)=>lang==="fr"?p[1]:p[0];
 return <div className={css.tWrap}><table className={css.t}><thead><tr>{head.map((h,i)=><th key={i} scope="col">{say(h)}</th>)}</tr></thead>
  <tbody>{rows.length?rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>):<tr><td colSpan={head.length}>{say(none)}</td></tr>}</tbody></table></div>;
}
const gap=(lang:Lang,parts:Pair[])=><NotConnected lang={lang} parts={parts} reason={SUPPLY_REASON}/>;
const dash=(lang:Lang)=><span className={css.g} title={lang==="fr"?"Non connecté":"Not connected"}>—</span>;

const BUY_HEAD:Pair[]=[["Purchase order","Bon de commande"],["Goods received note","Bon de réception"],["Batch","Lot"],["Supplier","Fournisseur"],["Received","Reçu"],["Quantity","Quantité"]];
/** Purchase orders and goods received: the approved receipts the service records for these batches; order, note and supplier are not connected. */
function Buys({lang,receipts}:{lang:Lang;receipts:Row[]}){
 return <><Table lang={lang} head={BUY_HEAD} none={["No order recorded","Aucune commande enregistrée"]} rows={receipts.map(m=>[dash(lang),dash(lang),s(m.batchNo)||"—",dash(lang),day(m.decidedAt??m.proposedAt),s(m.quantity)||"—"])}/>
  {gap(lang,[["Purchase order","Bon de commande"],["Goods received note","Bon de réception"],["Supplier","Fournisseur"]])}</>;
}
function Price({lang}:{lang:Lang}){
 const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 return <><Card title={say("Price","Prix")}><div className={css.line}><span className={css.g}>{say("Selling price","Prix de vente")}</span><b>—</b></div><div className={css.line}><span className={css.g}>{say("Value at selling price","Valeur au prix de vente")}</span><b>—</b></div></Card>
  <Card title={say("Purchase cost by batch","Coût d’achat par lot")}><Table lang={lang} head={[["Batch","Lot"],["Supplier","Fournisseur"],["Cost each","Coût unitaire"],["Margin each","Marge unitaire"]]} none={["No cost recorded","Aucun coût enregistré"]} rows={[]}/>
   <div className={css.w+" "+css.n}><Lock aria-hidden="true"/><span>{say("Purchase cost is shown to the head of pharmacy only.","Le coût d’achat n’est montré qu’au chef de la pharmacie.")}</span></div></Card>
  {gap(lang,[["Selling price","Prix de vente"],["Purchase cost","Coût d’achat"]])}</>;
}
const receiptsOf=(moves:unknown,batchIds:Set<string>)=>list(moves).filter(m=>s(m.movementType)==="RECEIPT"&&s(m.status)==="APPROVED"&&batchIds.has(s(m.batchId).toLowerCase()));

/** The medicine page's Suppliers, Orders and receipts and Price panels (drawing: Drug detail, tabs sup, buy, price), shown as tabs of the medicine page. */
export function MedicineSupplyPanel({lang,tab,batchIds,moves}:{lang:Lang;tab:"sup"|"buy"|"price";batchIds:string[];moves:unknown}){
 const say=(en:string,fr:string)=>lang==="fr"?fr:en;const ids=new Set(batchIds.map(b=>b.toLowerCase()));
 if(tab==="sup")return <><Card title={say("Suppliers","Fournisseurs")}><Table lang={lang} head={[["Supplier","Fournisseur"],["Batches","Lots"],["Contact","Contact"],["",""]]} none={["No supplier","Aucun fournisseur"]} rows={[]}/></Card>{gap(lang,[["Suppliers","Fournisseurs"]])}</>;
 if(tab==="buy")return <Card title={say("Purchase orders and goods received","Commandes et réceptions")}><Buys lang={lang} receipts={receiptsOf(moves,ids)}/></Card>;
 return <Price lang={lang}/>;
}
/** The batch page's Supplier and receipt and Price tabs (drawing: Batch detail, tabs buy, price). */
export function BatchSupplyTabs({lang,batchId,moves}:{lang:Lang;batchId:string;moves:unknown}){
 type K="buy"|"price";const [t,setT]=useState<K>("buy");const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 return <div data-pharmacy-360="batch">
  <TabBar360<K> lang={lang} label={["Supply","Approvisionnement"]} active={t} onChange={setT} tabs={[["buy",FileText,["Supplier and receipt","Fournisseur et réception"]],["price",Coins,["Price","Prix"]]]}/>
  {t==="buy"&&<Card title={say("Supplier and receipt","Fournisseur et réception")}><Buys lang={lang} receipts={receiptsOf(moves,new Set([batchId.toLowerCase()]))}/></Card>}
  {t==="price"&&<Price lang={lang}/>}
 </div>;
}

type SK="info"|"contacts"|"products"|"history"|"expected"|"orders"|"money"|"invoices"|"receipts"|"claims"|"docs";
const SUP_TABS:[SK,LucideIcon,Pair][]=[["info",Building2,["Business information","Informations de l’entreprise"]],["contacts",Contact,["Contacts","Contacts"]],["products",Package,["Products supplied","Produits fournis"]],
 ["history",History,["Supply history","Historique des livraisons"]],["expected",Truck,["Expected next","Prochaines livraisons"]],["orders",FileText,["Purchase orders","Bons de commande"]],
 ["claims",Undo2,["Returns and claims","Retours et réclamations"]],["docs",Files,["Documents","Documents"]]];
/** The head of pharmacy's money tabs (drawing: shown only when HEAD()), placed after Purchase orders. */
const HEAD_TABS:[SK,LucideIcon,Pair][]=[["money",Coins,["Balance and payments","Solde et paiements"]],["invoices",Receipt,["Invoices","Factures"]],["receipts",ReceiptText,["Receipts","Reçus"]]];
/** The supplier profile page (drawing: Supplier profile), opened with ?supplier=<reference>. Every tab keeps its drawn card and columns; no supplier read exists yet. */
/** `accounts`: the viewer holds the head-of-pharmacy permission (pharmacy.stock.approve), checked on the server by the page that renders this. */
export function SupplierProfilePage({supplier,lang,accounts=false}:{supplier:string;lang:Lang;accounts?:boolean}){
 const [t,setT]=useState<SK>("info");const say=(en:string,fr:string)=>lang==="fr"?fr:en;const p=(x:Pair)=>lang==="fr"?x[1]:x[0];
 const kv=(items:Pair[])=><Card title={p(SUP_TABS[0][2])}>{items.map(k=><div key={k[0]} className={css.line}><span className={css.g}>{p(k)}</span><b>{k[0]==="Legal name"?supplier:"—"}</b></div>)}</Card>;
 const tbl=(title:Pair,head:Pair[],none:Pair)=><Card title={p(title)}><Table lang={lang} head={head} none={none} rows={[]}/></Card>;
 const body:Record<SK,ReactNode>={
  info:kv([["Legal name","Raison sociale"],["What they supply","Ce qu’il fournit"],["Address","Adresse"],["Tax number (NIU)","Numéro fiscal (NIU)"],["Status","État"],["Batches supplied","Lots fournis"]]),
  contacts:tbl(["Contacts","Contacts"],[["Person","Personne"],["Role","Rôle"],["Telephone","Téléphone"],["Email","E-mail"]],["No contact","Aucun contact"]),
  products:tbl(["Every product supplied","Tous les produits fournis"],[["Medicine","Médicament"],["Batches","Lots"],["In stock","En stock"]],["No product","Aucun produit"]),
  history:<Card title={say("Supply history","Historique des livraisons")}><Table lang={lang} head={BUY_HEAD} none={["No order recorded","Aucune commande enregistrée"]} rows={[]}/></Card>,
  expected:tbl(["Next expected supplies","Prochaines livraisons attendues"],[["Order","Commande"],["Due","Échéance"],["Medicines","Médicaments"],["State","État"]],["Nothing expected","Rien d’attendu"]),
  orders:tbl(["Purchase orders","Bons de commande"],[["Order","Commande"],["Date","Date"],["Medicine","Médicament"],["Quantity","Quantité"],["State","État"]],["No order","Aucune commande"]),
  claims:tbl(["Returns and claims","Retours et réclamations"],[["Batch","Lot"],["Medicine","Médicament"],["Problem","Problème"],["State","État"]],["No return or claim","Aucun retour ni réclamation"]),
  money:<><Card title={say("Balance","Solde")}>{([["Invoiced","Facturé"],["Paid","Payé"],["Balance we owe","Solde dû"]] as Pair[]).map(k=><div key={k[0]} className={css.line}><span className={css.g}>{p(k)}</span><b>—</b></div>)}</Card>
   {tbl(["Payments","Paiements"],[["Payment","Paiement"],["Invoice","Facture"],["Date","Date"],["Amount","Montant"]],["No payment","Aucun paiement"])}</>,
  invoices:tbl(["Invoices","Factures"],[["Invoice","Facture"],["Order","Commande"],["Received note","Bon de réception"],["Amount","Montant"],["Paid","Payé"],["Due","Dû"],["State","État"]],["No invoice","Aucune facture"]),
  receipts:tbl(["Payment receipts","Reçus de paiement"],[["Receipt","Reçu"],["Invoice","Facture"],["Amount","Montant"],["",""]],["No receipt","Aucun reçu"]),
  docs:tbl(["Documents","Documents"],[["Document","Document"],["Valid until","Valide jusqu’au"],["State","État"]],["No document","Aucun document"])};
 return <div className={css.page} data-pharmacy-page="supplier" lang={lang}>
  <h1>{say("Supplier profile","Fiche fournisseur")}</h1>
  <div className={css.bar}><Link className={css.b} href={screenPath("M22-S01")}><ArrowLeft aria-hidden="true"/><span>{say("Back to Inventory","Retour à l’inventaire")}</span></Link><b>{supplier}</b></div>
  <TabBar360<SK> lang={lang} label={["Supplier profile","Fiche fournisseur"]} active={t} onChange={setT} tabs={accounts?[...SUP_TABS.slice(0,6),...HEAD_TABS,...SUP_TABS.slice(6)]:SUP_TABS}/>
  {body[t]}
  {gap(lang,[[ "Supplier profile","Fiche fournisseur"]])}
 </div>;
}
