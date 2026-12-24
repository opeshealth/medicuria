"use client";
/** "Print list" and "Export" of the store's items on the shared list output: all items, the ones found, in stock, or at the reorder point. The stock value is offered only when the service gave it. */
import {ListOutput} from "../print/ListOutput";
import {amountOf} from "../../lib/list-output";
import {inItemPick,itemTable,type ItemPick} from "../../lib/stock-requests/item-list";
import {drawnCss as css} from "../drawn-work/DrawnWork";
import {DrawnDialog} from "../drawn-work/DrawnKit";

type Row=Record<string,unknown>;
const T={
 en:{title:"Store items",ask:"Print or export the item list",which:"Which items",all:"All items",found:"Only the items found on this page",stock:"In stock",reorder:"At or below the reorder point",plain:"Stock",value:"Stock and value",
  noValue:"Stock value is not offered: the store gave no cost for these items.",noun:"items",file:"store-items",wait:"The list is still being read or could not be read.",more:"The list is longer than what could be read: not every item is on it."},
 fr:{title:"Articles du magasin",ask:"Imprimer ou exporter la liste des articles",which:"Quels articles",all:"Tous les articles",found:"Seulement les articles trouvés sur cette page",stock:"En stock",reorder:"Au seuil de commande ou en dessous",plain:"Stock",value:"Stock et valeur",
  noValue:"La valeur du stock n’est pas proposée : le magasin n’a donné aucun coût pour ces articles.",noun:"articles",file:"articles-magasin",wait:"La liste est en cours de lecture ou n’a pas pu être lue.",more:"La liste est plus longue que ce qui a pu être lu : tous les articles n’y sont pas."},
};
/** Print or export of the item list, all or only what was found. */
export function StockItemsOutput({lang,all,shown,filter,ready,more}:{lang:"en"|"fr";all:Row[];shown:Row[];/** The search and filters in words; empty when nothing is filtered. */filter:string;ready:boolean;/** Rows exist beyond those read. */more:boolean}){
 const t=T[lang],of=(k:string)=>k==="found"?shown:all.filter(r=>inItemPick(r,k as Exclude<ItemPick,"found">));
 const valued=all.some(r=>Number(r.stockValueMinor??0)>0);
 return <ListOutput lang={lang} title={t.title} ask={t.ask} which={t.which} noun={t.noun} fileName={t.file} documentKind="STOCK_ITEM_LIST" disabled={!ready&&t.wait}
  choices={(["all",...(filter?["found"]:[]),"stock","reorder"] as ItemPick[]).map(k=>({key:k,label:t[k],count:of(k).length,said:k==="found"?filter:k==="all"?"":t[k]}))} first={filter?"found":"all"}
  columns={[{key:"plain",label:t.plain},...(valued?[{key:"value",label:t.value}]:[])]} notes={valued?[]:[t.noValue]} problem={more?t.more:undefined}
  table={(choice,columns,file)=>itemTable({rows:of(choice),valued:columns==="value",file,lang,money:(m,c)=>amountOf(m,c,lang)})}
  look={{button:"button-secondary "+css.btn,primary:"button-primary",input:css.select,hint:css.line,error:css.crit,acts:css.bar}}
  panel={p=><DrawnDialog label={p.title} onClose={p.onClose}><h2>{p.title}</h2><div className={css.fields} style={{gridTemplateColumns:"1fr"}}>{p.children}</div>
   <button type="button" className={"button-secondary "+css.btn} onClick={p.onClose}>{p.closeLabel}</button></DrawnDialog>}/>;
}
