"use client";
/**
 * The drawn 360 tabs of drawing 7 (addon 7-z-360.js): supplier 360, item 360 and batch 360. Tab names, icons and section cards as drawn;
 * the tab that the page above already shows says so, every other section keeps its drawn title with one "Not connected" line until a
 * service gives it. Money tabs (Balance and payments, Invoices, Receipts, Price) only when the server page says the viewer holds the money permission (m21:match); the services still enforce.
 */
import {useEffect,useState,type ReactNode} from "react";
import {Dw7} from "../drawn/Dw7";
import {Tabs,Line,Card,Table,drawnCss as css,type Lang} from "../drawn-work/DrawnWork";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";

type Tab=[key:string,en:string,fr:string,sections:[string,string][],money?:boolean];
const SUPPLIER:Tab[]=[["info","Business information","Informations de l’entreprise",[["Business information","Informations de l’entreprise"],["Contacts and registration","Contacts et immatriculation"]]],
 ["contacts","Contacts","Contacts",[["Contacts","Contacts"]]],
 ["products","Products supplied","Produits fournis",[["Every product supplied","Tous les produits fournis"],["Last order","Dernière commande"],["Last pack price","Dernier prix du conditionnement"]]],
 ["history","Supply history","Historique des livraisons",[["Goods received notes","Bons de réception"],["Batches from this supplier","Lots de ce fournisseur"],["Performance","Performance"]]],
 ["expected","Expected next","Attendu ensuite",[["Next expected supplies","Prochaines livraisons attendues"],["Still to come","Encore à venir"]]],
 ["orders","Purchase orders","Bons de commande",[["Orders","Commandes"]]],
 ["money","Balance and payments","Solde et paiements",[["Balance","Solde"],["Balance and statement reconciliation","Rapprochement du solde et du relevé"]],true],
 ["invoices","Invoices","Factures",[["Invoices","Factures"]],true],["receipts","Receipts","Reçus",[["Receipts","Reçus"]],true],
 ["claims","Returns and claims","Retours et réclamations",[["Returns to this supplier","Retours à ce fournisseur"],["Quality claims","Réclamations qualité"]]],
 ["docs","Documents","Documents",[["Documents","Documents"],["Contracts","Contrats"]]]];
const ITEM:Tab[]=[["over","Overview","Vue d’ensemble",[["Stock position","Situation du stock"],["Levels per store","Niveaux par magasin"],["Settings of this item","Paramètres de cet article"]]],
 ["batches","Batches and expiry","Lots et péremption",[["Batches","Lots"]]],["where","Stock by location","Stock par emplacement",[["Stores","Magasins"]]],
 ["sup","Suppliers","Fournisseurs",[["Suppliers","Fournisseurs"]]],["buy","Orders and receipts","Commandes et réceptions",[["Orders","Commandes"],["Goods received notes","Bons de réception"]]],
 ["moves","Movements","Mouvements",[["Stock card: every movement","Fiche de stock : chaque mouvement"]]],["issues","Issued to services","Servi aux services",[["Issued to services","Servi aux services"]]],
 ["price","Price","Prix",[["Cost by batch","Coût par lot"],["Pack prices ordered","Prix des conditionnements commandés"]],true]];
const BATCH:Tab[]=[["over","Overview","Vue d’ensemble",[["Batch","Lot"]]],["where","Stock by location","Stock par emplacement",[["Stores","Magasins"]]],
 ["supply","Supplier and receipt","Fournisseur et réception",[["Supplier and receipt","Fournisseur et réception"]]],["moves","Movements","Mouvements",[["Batch movements","Mouvements du lot"]]],
 ["issues","Issued to services","Servi aux services",[["Issued to services","Servi aux services"]]],["claims","Claims and recalls","Réclamations et rappels",[["Recalls","Rappels"],["Quality claims","Réclamations qualité"]]],
 ["price","Price","Prix",[["Price","Prix"]],true]];
const KINDS={supplier:SUPPLIER,item:ITEM,batch:BATCH};

type Row=Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
/** The item's stock card (GET M22/stores/office/items/{id}/stock-card, m22:read): balances per lot and bin, and every movement.
 * undefined = loading, null = could not be read. */
function useStockCard(itemId:string|undefined){
 const [card,setCard]=useState<Row|null|undefined>(undefined);
 useEffect(()=>{if(!itemId)return;let live=true;setCard(undefined);(async()=>{try{const {call}=await import("../../lib/facility-configuration/api");
  const r=await call<Row>("M22/stores/office/items/"+encodeURIComponent(itemId)+"/stock-card?limit=100");if(live)setCard(r);}catch{if(live)setCard(null);}})();return ()=>{live=false;};},[itemId]);
 return card;
}
/** Item tabs the stock card fills: batches, stock by location, movements, issued to services. */
function itemSection(tab:string,section:string,card:Row,fr:boolean):ReactNode|undefined{
 const bal=(Array.isArray(card.balances)?card.balances:[]) as Row[];const mv=(Array.isArray(card.movements)?card.movements:[]) as Row[];
 const none=<Line>{fr?"Rien d’enregistré.":"Nothing recorded."}</Line>;
 if(tab==="batches"){const lots=new Map<string,number>();for(const b of bal)lots.set(str(b.lot),(lots.get(str(b.lot))??0)+Number(b.onHand??0));
  return lots.size?<Table caption={section} cols={[fr?"Lot":"Batch",fr?"En stock":"On hand"]} rows={[...lots].map(([l,n])=>({key:l,cells:[l||"—",n]}))}/>:none;}
 if(tab==="where")return bal.length?<Table caption={section} cols={[fr?"Emplacement":"Bin",fr?"Lot":"Batch",fr?"En stock":"On hand",fr?"Réservé":"Reserved",fr?"Disponible":"Available"]}
  rows={bal.map((b,i)=>({key:str(b.bin)+str(b.lot)+i,cells:[str(b.bin)||"—",str(b.lot)||"—",str(b.onHand)||"0",str(b.reserved)||"0",str(b.available)||"0"]}))}/>:none;
 const word=(m:string)=>m.replace(/_/g," ").toLowerCase();
 const moves=(rows:Row[])=>rows.length?<Table caption={section} cols={[fr?"Date":"Date",fr?"Mouvement":"Movement",fr?"Lot":"Batch",fr?"Quantité":"Quantity",fr?"Solde":"Balance",fr?"Référence":"Reference"]}
  rows={rows.map((m,i)=>({key:str(m.movementId)||String(i),cells:[str(m.occurredAt).slice(0,10)||"—",word(str(m.movement))||"—",str(m.lot)||"—",str(m.signed)||str(m.quantity)||"0",str(m.balance)||"—",str(m.referenceCode)||str(m.costCentre)||"—"]}))}/>:none;
 if(tab==="moves")return moves(mv);
 if(tab==="issues")return moves(mv.filter(m=>/ISSUE/.test(str(m.movement))));
 return undefined;
}
/** shown: tab keys whose content the page above already renders. money: the viewer may see the money tabs (decided on the server).
 * itemId (item 360): the stock card fills Batches, Stock by location, Movements and Issued to services. */
export function Stock360({kind,shown=[],money=false,itemId}:{kind:keyof typeof KINDS;shown?:string[];money?:boolean;itemId?:string}){
 const [raw]=useShellLanguage();const lang:Lang=raw==="fr"?"fr":"en";const fr=lang==="fr";
 const tabs=KINDS[kind].filter(t=>money||!t[4]);const [at,setAt]=useState(tabs[0][0]);const tab=tabs.find(t=>t[0]===at)??tabs[0];
 const card=useStockCard(kind==="item"?itemId:undefined);
 const nc=(en:string,f:string)=><Line>{(fr?"Non connecté : aucun service ne donne encore ":"Not connected: no service gives ")+(fr?f.toLowerCase():en.toLowerCase())+(fr?".":" yet.")}</Line>;
 const content=(en:string,f:string)=>{
  if(kind!=="item"||!itemId||!["batches","where","moves","issues"].includes(tab[0]))return nc(en,f);
  if(card===undefined)return <Line>{fr?"Chargement…":"Loading…"}</Line>;
  if(card===null)return <Line>{fr?"La fiche de stock n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.":"The stock card could not be read. This does not mean it is empty."}</Line>;
  return itemSection(tab[0],fr?f:en,card,fr)??nc(en,f);
 };
 return <Dw7><section className={css.card} aria-label={fr?"Vue 360":"360 view"}>
  <Tabs label={fr?"Vue 360":"360 view"} items={tabs.map(t=>({key:t[0],label:fr?t[2]:t[1]}))} active={tab[0]} onChange={setAt}/>
  {shown.includes(tab[0])?<Line>{fr?"Affiché plus haut sur cette page.":"Shown above on this page."}</Line>
   :<div className={css.grid}>{tab[3].map(([en,f])=><Card key={en} id={kind+"-"+tab[0]+"-"+en} title={fr?f:en}>{content(en,f)}</Card>)}</div>}
 </section></Dw7>;
}
