"use client";
/**
 * The drawn 360 tabs of drawing 7 (addon 7-z-360.js): supplier 360, item 360 and batch 360. Tab names, icons and section cards as drawn;
 * the tab that the page above already shows says so, every other section keeps its drawn title with one "Not connected" line until a
 * service gives it. Money tabs (Balance and payments, Invoices, Receipts, Price) only when the server page says the viewer holds the money permission (m21:match); the services still enforce.
 */
import {useState} from "react";
import {Dw7} from "../drawn/Dw7";
import {Tabs,Line,Card,drawnCss as css,type Lang} from "../drawn-work/DrawnWork";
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

/** shown: tab keys whose content the page above already renders. money: the viewer may see the money tabs (decided on the server). */
export function Stock360({kind,shown=[],money=false}:{kind:keyof typeof KINDS;shown?:string[];money?:boolean}){
 const [raw]=useShellLanguage();const lang:Lang=raw==="fr"?"fr":"en";const fr=lang==="fr";
 const tabs=KINDS[kind].filter(t=>money||!t[4]);const [at,setAt]=useState(tabs[0][0]);const tab=tabs.find(t=>t[0]===at)??tabs[0];
 return <Dw7><section className={css.card} aria-label={fr?"Vue 360":"360 view"}>
  <Tabs label={fr?"Vue 360":"360 view"} items={tabs.map(t=>({key:t[0],label:fr?t[2]:t[1]}))} active={tab[0]} onChange={setAt}/>
  {shown.includes(tab[0])?<Line>{fr?"Affiché plus haut sur cette page.":"Shown above on this page."}</Line>
   :<div className={css.grid}>{tab[3].map(([en,f])=><Card key={en} id={kind+"-"+tab[0]+"-"+en} title={fr?f:en}><Line>{(fr?"Non connecté : aucun service ne donne encore ":"Not connected: no service gives ")+(fr?f.toLowerCase():en.toLowerCase())+(fr?".":" yet.")}</Line></Card>)}</div>}
 </section></Dw7>;
}
