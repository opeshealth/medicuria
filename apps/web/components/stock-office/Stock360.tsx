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
import {facilityDayOf,useFacilityProfile} from "../../lib/facility-profile";
import {toBinStores} from "./stock-filters";
import {useStockSettings} from "./StockOfficeShared";
import {coldLimits,storageWords,type ColdLimits} from "./stock-settings";

type Tab=[key:string,en:string,fr:string,sections:[string,string][],money?:boolean];
const SUPPLIER:Tab[]=[["info","Business information","Informations sur l’entreprise",[["Business information","Informations sur l’entreprise"],["Contacts and registration","Contacts et immatriculation"]]],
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
 ["batches","Batches and expiry","Lots et péremption",[["Batches","Lots"]]],["where","Stock by location","Stock par emplacement",[["Stock by location","Stock par emplacement"]]],
 ["sup","Suppliers","Fournisseurs",[["Suppliers of this item","Fournisseurs de cet article"]]],["buy","Orders and receipts","Commandes et réceptions",[["Orders","Commandes"],["Goods received notes","Bons de réception"]]],
 ["moves","Movements","Mouvements",[["Stock card: every movement","Fiche de stock : chaque mouvement"]]],["issues","Issued to services","Sorties vers les services",[["Issued to services","Sorties vers les services"]]],
 ["price","Price","Prix",[["Cost by batch","Coût par lot"],["Pack prices ordered","Prix par conditionnement commandé"]],true]];
const BATCH:Tab[]=[["over","Overview","Vue d’ensemble",[["Batch","Lot"]]],["where","Stock by location","Stock par emplacement",[["Where this batch is","Où se trouve ce lot"]]],
 ["supply","Supplier and receipt","Fournisseur et réception",[["Supplier and receipt","Fournisseur et réception"]]],["moves","Movements","Mouvements",[["Batch movements","Mouvements du lot"]]],
 ["issues","Issued to services","Sorties vers les services",[["Issued to services","Sorties vers les services"]]],["claims","Claims and recalls","Réclamations et rappels",[["Recalls","Rappels"],["Quality claims","Réclamations qualité"]]],
 ["price","Price","Prix",[["Price","Prix"]],true]];
const KINDS={supplier:SUPPLIER,item:ITEM,batch:BATCH};

type Row=Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
/** The hospital's day of a moment; a plain day is written as it is. */
const dayOf=(v:unknown)=>{const x=str(v);return x.length>10?facilityDayOf(x)??x.slice(0,10):x||"—";};
/** The item's stock card (GET M22/stores/office/items/{id}/stock-card, m22:read): balances per lot and bin, and every movement.
 * undefined = loading, null = could not be read. */
function useStockCard(itemId:string|undefined){
 const [card,setCard]=useState<Row|null|undefined>(undefined);
 useEffect(()=>{if(!itemId)return;let live=true;setCard(undefined);(async()=>{try{const {call}=await import("../../lib/facility-configuration/api");
  const {allPages}=await import("../../lib/all-pages");let first:Row|null=null;
  // Every movement, page after page; the other parts of the card come with the first page.
  const movements=await allPages<Row>(async(offset,limit)=>{const r=await call<Row>("M22/stores/office/items/"+encodeURIComponent(itemId)+"/stock-card?limit="+limit+(offset?"&offset="+offset:""));
   first??=r;return Array.isArray(r.movements)?r.movements as Row[]:[];},m=>str(m.movementId));
  if(live)setCard({...(first??{}),movements});}catch{if(live)setCard(null);}})();return ()=>{live=false;};},[itemId]);
 return card;
}
/** Item tabs the stock card fills: batches, stock by location, movements, issued to services. */
function itemSection(tab:string,section:string,card:Row,fr:boolean,bins:Record<string,string>,cold:ColdLimits|null):ReactNode|undefined{
 const bal=(Array.isArray(card.balances)?card.balances:[]) as Row[];const mv=(Array.isArray(card.movements)?card.movements:[]) as Row[];
 const none=<Line>{fr?"Rien d’enregistré.":"Nothing recorded."}</Line>;
 if(tab==="batches"){const lots=new Map<string,number>();for(const b of bal)lots.set(str(b.lot),(lots.get(str(b.lot))??0)+Number(b.onHand??0));
  return lots.size?<Table caption={section} cols={[fr?"Lot":"Batch",fr?"En stock":"On hand"]} rows={[...lots].map(([l,n])=>({key:l,cells:[l||"—",n]}))}/>:none;}
 // Stock by location (S372): one row per bin and batch with a plain status, then the drawn "Total on hand" row.
 if(tab==="where"){if(!bal.length)return none;
  const status=(b:Row)=>Number(b.held??0)>0?(fr?"Retenu":"Held"):Number(b.available??0)<=0?(fr?"Épuisé":"Out"):(fr?"Disponible":"Available");
  const tot=(k:string)=>bal.reduce((t,b)=>t+Number(b[k]??0),0);
  return <Table caption={section} cols={[fr?"Casier":"Bin",fr?"Lot":"Batch",fr?"En stock":"On hand",fr?"Réservé":"Reserved",fr?"Disponible":"Available",fr?"État":"Status"]}
  rows={[...bal.map((b,i)=>({key:str(b.bin)+str(b.lot)+i,cells:[str(b.bin)||"—",str(b.lot)||"—",str(b.onHand)||"0",str(b.reserved)||"0",str(b.available)||"0",status(b)]})),
   {key:"total",cells:[fr?"Total en stock":"Total on hand","",tot("onHand"),tot("reserved"),tot("available"),""]}]}/>;}
 const word=(m:string)=>m.replace(/_/g," ").toLowerCase();
 const moves=(rows:Row[])=>rows.length?<Table caption={section} cols={[fr?"Date":"Date",fr?"Mouvement":"Movement",fr?"Lot":"Batch",fr?"Quantité":"Quantity",fr?"Solde":"Balance",fr?"Référence":"Reference"]}
  rows={rows.map((m,i)=>({key:str(m.movementId)||String(i),cells:[dayOf(m.occurredAt),word(str(m.movement))||"—",str(m.lot)||"—",str(m.signed)||str(m.quantity)||"0",str(m.balance)||"—",str(m.referenceCode)||str(m.costCentre)||"—"]}))}/>:none;
 if(tab==="moves")return moves(mv);
 // Overview and Price (round 3): stock position, levels per store, the item's settings, and cost by batch, from the stock card.
 const set=(card.settings&&typeof card.settings==="object"?card.settings:{}) as Row;
 const sum=(k:string)=>bal.reduce((t,b)=>t+Number(b[k]??0),0);
 if(tab==="over"&&section===(fr?"Situation du stock":"Stock position"))return <Table caption={section} cols={[fr?"En stock":"On hand",fr?"Réservé":"Reserved",fr?"Retenu":"Held",fr?"Disponible":"Available"]}
  rows={[{key:"t",cells:[sum("onHand"),sum("reserved"),sum("held"),sum("available")]}]}/>;
 if(tab==="over"&&section===(fr?"Niveaux par magasin":"Levels per store")){
  const per=new Map<string,number>();for(const b of bal){const st=bins[str(b.bin).toUpperCase()]||str(b.bin)||"—";per.set(st,(per.get(st)??0)+Number(b.available??0));}
  return per.size?<Table caption={section} cols={[fr?"Magasin ou emplacement":"Store or bin",fr?"Disponible":"Available",fr?"Seuil de commande":"Reorder point",fr?"Niveau maximum":"Max level"]}
   rows={[...per].map(([st,n])=>({key:st,cells:[st,n,str(set.reorderPoint)||"—",str(set.maxLevel)||"—"]}))}/>:none;}
 if(tab==="over"&&section===(fr?"Paramètres de cet article":"Settings of this item")){
  const L:[string,string,string][]=[["reorderPoint","Reorder point","Seuil de commande"],["reorderQuantity","Reorder quantity","Quantité à commander"],["maxLevel","Max level","Niveau maximum"],
   ["minimumLevel","Minimum level","Niveau minimum"],["safetyStock","Safety stock","Stock de sécurité"],["leadTimeDays","Lead time, days","Délai, jours"],["venClass","VEN class","Classe VEN"],["abcClass","ABC class","Classe ABC"],
   ["defaultStore","Default store","Magasin par défaut"],["defaultBin","Default bin","Emplacement par défaut"],["storageCondition","Storage","Conservation"],["purchaseUnit","Purchase unit","Unité d’achat"],["issueUnit","Issue unit","Unité de sortie"],["packFactor","Pack factor","Facteur de conditionnement"]];
  const rows=L.filter(([k])=>str(set[k])!=="").map(([k,en,f])=>({key:k,cells:[fr?f:en,k==="storageCondition"?storageWords(str(set[k]),cold,fr):str(set[k])]}));
  return <>{rows.length?<Table caption={section} cols={[fr?"Paramètre":"Setting",fr?"Valeur":"Value"]} rows={rows}/>:<Line>{fr?"Aucun paramètre enregistré pour cet article.":"No setting recorded for this item."}</Line>}
   {str(card.itemId)&&<SetLevels itemId={str(card.itemId)} set={set} fr={fr}/>}</>;}
 if(tab==="price"&&section===(fr?"Coût par lot":"Cost by batch")){
  const lots=(Array.isArray(card.lots)?card.lots:[]) as Row[];
  return lots.length?<Table caption={section} cols={[fr?"Lot":"Batch",fr?"Péremption":"Expiry",fr?"Coût unitaire":"Cost per unit"]}
   rows={lots.map((l,i)=>({key:str(l.lot)+i,cells:[str(l.lot)||"—",str(l.expiryDate)||"—",l.unitCostMinor==null?"—":str(l.unitCostMinor)+(str(l.currency)?" "+str(l.currency):"")]}))}/>:none;}
 // Pack prices ordered: M21 order lines of this item (served with the stock card only to a viewer with the money permission).
 if(tab==="price"&&section===(fr?"Prix par conditionnement commandé":"Pack prices ordered")){
  const ol=(Array.isArray(card.orderPrices)?card.orderPrices:[]) as Row[];
  return ol.length?<Table caption={section} cols={[fr?"Commande":"Order",fr?"Date":"Date",fr?"Quantité":"Quantity",fr?"Prix du conditionnement":"Pack price",fr?"Reçu":"Received",fr?"Facture de la commande":"Order invoice"]}
   rows={ol.map((o,i)=>({key:str(o.purchaseRef)+i,cells:[str(o.purchaseRef)||"—",dayOf(o.orderedAt),str(o.quantity)+(str(o.unit)?" "+str(o.unit):""),
    str(o.unitPriceMinor)+(str(o.currency)?" "+str(o.currency):""),str(o.acceptedQuantity),o.invoiceMinor==null?(fr?"Pas encore facturée":"Not invoiced yet"):str(o.invoiceMinor)+(str(o.currency)?" "+str(o.currency):"")]}))}/>:none;}
 if(tab==="issues")return moves(mv.filter(m=>/ISSUE/.test(str(m.movement))));
 return undefined;
}
/** Drawn "Set store levels": reorder point, reorder quantity and maximum (POST M22/stores/items/{id}/reorder-level, m22:reorder;
 * the server refuses others and checks the version last read). Round 3, 2026-12-19. */
function SetLevels({itemId,set,fr}:{itemId:string;set:Row;fr:boolean}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[msg,setMsg]=useState<string|null>(null);
 const [rp,setRp]=useState(str(set.reorderPoint)),[rq,setRq]=useState(str(set.reorderQuantity)),[mx,setMx]=useState(str(set.maxLevel));
 const save=async()=>{
  if(!/^\d+$/.test(rp)||!/^[1-9]\d*$/.test(rq)||(mx!==""&&!/^\d+$/.test(mx))){setMsg(fr?"Saisissez des nombres entiers ; la quantité à commander est au moins 1.":"Enter whole numbers; the reorder quantity is at least 1.");return;}
  setBusy(true);setMsg(null);
  try{const {call}=await import("../../lib/facility-configuration/api");
   await call("M22/stores/items/"+encodeURIComponent(itemId)+"/reorder-level",{method:"POST",body:{reorderPoint:Number(rp),reorderQuantity:Number(rq),maxLevel:mx===""?null:Number(mx),expectedVersion:Number(set.levelVersion??0)||0}});
   setMsg(fr?"Niveaux enregistrés. Rechargez pour voir la nouvelle version.":"Levels saved. Reload to see the new version.");setOpen(false);}
  catch(e){setMsg(e instanceof Error?e.message:"operations_unavailable");}finally{setBusy(false);}
 };
 return <div className={css.bar}>
  {!open?<button type="button" className={"button-secondary "+css.btn} onClick={()=>setOpen(true)}>{fr?"Définir les niveaux":"Set store levels"}</button>:<>
   <label className={css.filter}>{fr?"Seuil de commande":"Reorder point"}<input className={css.select} type="number" min={0} value={rp} onChange={e=>setRp(e.target.value)}/></label>
   <label className={css.filter}>{fr?"Quantité à commander":"Reorder quantity"}<input className={css.select} type="number" min={1} value={rq} onChange={e=>setRq(e.target.value)}/></label>
   <label className={css.filter}>{fr?"Niveau maximum":"Max level"}<input className={css.select} type="number" min={0} value={mx} onChange={e=>setMx(e.target.value)}/></label>
   <button type="button" className={"button-primary "+css.btn} disabled={busy} onClick={()=>void save()}>{fr?"Enregistrer":"Save"}</button>
   <button type="button" className={"button-secondary "+css.btn} onClick={()=>setOpen(false)}>{fr?"Annuler":"Cancel"}</button></>}
  {msg&&<p className={css.line} role="status">{msg}</p>}
 </div>;
}
/** shown: tab keys whose content the page above already renders. money: the viewer may see the money tabs (decided on the server).
 * itemId (item 360): the stock card fills Batches, Stock by location, Movements and Issued to services. */
export function Stock360({kind,shown=[],money=false,itemId}:{kind:keyof typeof KINDS;shown?:string[];money?:boolean;itemId?:string}){
 const [raw]=useShellLanguage();const lang:Lang=raw==="fr"?"fr":"en";const fr=lang==="fr";
 useFacilityProfile(); // drawn again when the hospital's time zone arrives
 const tabs=KINDS[kind].filter(t=>money||!t[4]);const [at,setAt]=useState(tabs[0][0]);const tab=tabs.find(t=>t[0]===at)??tabs[0];
 const card=useStockCard(kind==="item"?itemId:undefined);
 const [bins,setBins]=useState<Record<string,string>>({}),cold=coldLimits(useStockSettings());
 useEffect(()=>{if(kind!=="item"||!itemId)return;let live=true;void import("../../lib/facility-configuration/api").then(({call})=>call<unknown>("M22/stores/office/bin-stores"))
  .then(r=>{if(live)setBins(toBinStores(r));},()=>{});return ()=>{live=false;};},[kind,itemId]);
 const nc=(en:string,f:string)=><Line>{(fr?"Pas encore disponible : ":"Not available yet: ")+(fr?f.toLowerCase():en.toLowerCase())+"."}</Line>;
 const content=(en:string,f:string)=>{
  if(kind!=="item"||!itemId||!["batches","where","moves","issues","over","price"].includes(tab[0]))return nc(en,f);
  if(card===undefined)return <Line>{fr?"Chargement…":"Loading…"}</Line>;
  if(card===null)return <Line>{fr?"La fiche de stock n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.":"The stock card could not be read. This does not mean it is empty."}</Line>;
  return itemSection(tab[0],fr?f:en,card,fr,bins,cold)??nc(en,f);
 };
 return <Dw7><section className={css.card} aria-label={fr?"Vue 360":"360 view"}>
  <Tabs label={fr?"Vue 360":"360 view"} items={tabs.map(t=>({key:t[0],label:fr?t[2]:t[1]}))} active={tab[0]} onChange={setAt}/>
  {shown.includes(tab[0])?<Line>{fr?"Affiché plus haut sur cette page.":"Shown above on this page."}</Line>
   :<div className={css.grid}>{tab[3].map(([en,f])=><Card key={en} id={kind+"-"+tab[0]+"-"+en} title={fr?f:en}>{content(en,f)}</Card>)}</div>}
 </section></Dw7>;
}
