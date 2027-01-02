"use client";
/**
 * "Stock valuation" of Reports, Documents: every item in stock with its quantity, its unit cost, its value and the total. The same read as
 * "All stock" of the print lists (the whole items list of the stores service, read to its end) and the same value as the Stock tab: each
 * batch at its own cost, else the average, worked out by the service. A list that cannot be read says so; it is never shown as a value of zero.
 */
import {useCallback,useEffect,useState} from "react";
import {Printer} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {call} from "../../lib/facility-configuration/api";
import {wholeList} from "../../lib/print-lists/stores";
import {amountText,useCurrencyNames} from "../../lib/currency-names";
import {DrawnDialog} from "../drawn-work/DrawnKit";
import {Empty,Table,cx,drawnCss as css,type Lang} from "../drawn-work/DrawnWork";
import {facilityToday,showDate} from "../../lib/facility-profile";
import {printStockList} from "./StockHeadActions";
import {valuation,type Valuation} from "./stock-valuation";

/** One page of the list through the operations proxy, as the print lists read it. */
const get=<T,>(path:string)=>call<T>(path);
type Read={state:"loading"}|{state:"failed"}|{state:"ok";value:Valuation};
export function StockValuationSheet({title,lang,onClose}:{title:string;lang:Lang;onClose:()=>void}){
 useCurrencyNames();
 const fr=lang==="fr";
 const [read,setRead]=useState<Read>({state:"loading"});
 const load=useCallback(()=>{
  let live=true;setRead({state:"loading"});
  void wholeList(get,"M22/stores/office/items-overview",r=>String(r.itemId)).then(rows=>{if(live)setRead({state:"ok",value:valuation(rows,fr)});},()=>{if(live)setRead({state:"failed"});});
  return ()=>{live=false;};
 },[fr]);
 useEffect(load,[load]);
 const cols=fr?["Code","Article","Unité","Quantité","Coût unitaire","Valeur"]:["Code","Item","Unit","Quantity","Unit cost","Value"];
 const none=fr?"Sans coût":"No cost";
 const v=read.state==="ok"?read.value:null;
 const rows=(v?.lines??[]).map(l=>({key:l.key,cells:[l.code||"—",l.name,l.unit||"—",l.quantity,l.unitCostMinor===null?none:amountText(Math.round(l.unitCostMinor),l.currency,lang),l.valueMinor===null?none:amountText(l.valueMinor,l.currency,lang)]}));
 // One total for each currency: amounts in two currencies are never added together.
 const totals=(v?.totals??[]).map(t=>({key:"total-"+t.currency,cells:[<b key="t">{fr?"Total":"Total"}</b>,"","","","",<b key="v">{amountText(t.minor,t.currency,lang)}</b>]}));
 const notes=!v?[]:[
  ...(v.unpriced?[fr?`Sans coût enregistré, donc hors du total : ${v.unpriced} article(s) en stock.`:`No cost recorded, so not in the total: ${v.unpriced} item(s) in stock.`]:[]),
  ...(v.partly?[fr?`Valeur sans les lots qui n’ont pas de coût : ${v.partly} article(s).`:`Value without the batches that have no cost: ${v.partly} item(s).`]:[]),
  ...(v.lines.length&&!v.totals.length?[fr?"Aucun coût n’est enregistré pour ces articles : il n’y a pas de valeur à afficher.":"No cost is recorded for these items: there is no value to show."]:[])];
 const today=showDate(facilityToday()+"T12:00:00Z",lang);
 return <DrawnDialog label={title} onClose={onClose} wide>
  <div className={css.cardHead}><h2>{title}</h2><span className={css.actions}>
   <button type="button" className={cx("button-primary",css.rowBtn)} disabled={!rows.length} aria-haspopup="dialog" data-stock-valuation-print=""
    onClick={()=>printStockList({title,cols,lang,rows:[...rows,...totals].map(r=>r.cells),note:notes.join(" ")||undefined})}><Printer aria-hidden="true"/> {fr?"Imprimer":"Print"}</button>
   <button type="button" className={cx("button-secondary",css.rowBtn)} onClick={onClose}>{fr?"Fermer":"Close"}</button></span></div>
  <p className={css.line}>{(fr?"Stock en rayon le ":"Stock on hand on ")+today+(fr?", au coût de chaque lot, sinon au coût moyen.":", at the cost of each batch, else at the average cost.")}</p>
  {read.state==="loading"?<StateMessage kind="loading" lang={lang} message={fr?"Chargement…":"Loading…"}/>
   :read.state==="failed"?<StateMessage kind="unavailable" lang={lang} message={fr?"Les quantités et les coûts n’ont pas pu être lus. Cela ne signifie pas que le stock vaut zéro.":"The quantities and the costs could not be read. This does not mean the stock is worth nothing."} onRetry={load}/>
   :rows.length===0?<><Table caption={title} cols={cols} rows={[]}/><Empty>{fr?"Rien en stock.":"Nothing in stock."}</Empty></>
   :<><Table caption={title} cols={cols} numeric={[3,4,5]} rows={[...rows,...totals]}/>{notes.map(x=><p key={x} className={css.line} role="status">{x}</p>)}</>}
 </DrawnDialog>;
}
