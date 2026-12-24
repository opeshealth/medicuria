/** The stock office's item list as a printed list or a file (M22 items-overview rows). Pure, so it is unit tested. */
type Row=Record<string,unknown>;
const s=(v:unknown)=>v===null||v===undefined?"":String(v);
const n=(v:unknown)=>{const x=Number(s(v)||"0");return Number.isFinite(x)?x:0;};
export type ItemPick="all"|"found"|"stock"|"reorder";
export const isRetired=(r:Row)=>r.retired===true||s(r.status)==="RETIRED"||s(r.status)==="INACTIVE";
/** At or below its reorder point; an item without one is not judged, and an item out of use is not ordered again. */
export const atReorder=(r:Row)=>!isRetired(r)&&s(r.reorderPoint)!==""&&n(r.available)<=n(r.reorderPoint);
export const inItemPick=(r:Row,pick:Exclude<ItemPick,"found">)=>pick==="all"||(pick==="stock"?n(r.available)>0:atReorder(r));

const HEAD={
 en:["Code","Item","Category","Unit","Available","On hand","Reserved","Held","Reorder point","State"],
 fr:["Code","Article","Catégorie","Unité","Disponible","En stock","Réservé","Retenu","Seuil de commande","État"]};
const VALUE={en:["Stock value","Currency"],fr:["Valeur du stock","Devise"]};
const STATE={en:{off:"Inactive",out:"Out of stock",low:"Reorder",ok:"In stock"},fr:{off:"Inactif",out:"Rupture",low:"À commander",ok:"En stock"}};
export function itemTable({rows,valued,file=false,lang,money}:{rows:Row[];/** With the stock value the service gave. */valued:boolean;file?:boolean;lang:"en"|"fr";money:(minor:number,currency:string)=>{text:string;amount:string}}):{head:string[];rows:string[][]}{
 const none=file?"":"—",or=(v:unknown)=>s(v)||none,w=STATE[lang];
 return {head:[...HEAD[lang],...(valued?(file?VALUE[lang]:VALUE[lang].slice(0,1)):[])],
  rows:rows.map(r=>{const cur=s(r.costCurrency),v=n(r.stockValueMinor)>0&&cur?money(n(r.stockValueMinor),cur):null;
   return [or(r.sku),(lang==="fr"&&s(r.titleFr))||or(r.title),or((lang==="fr"?s(r.categoryNameFr):s(r.categoryNameEn))||r.categoryName),or(r.unit),s(n(r.available)),s(n(r.onHand)),s(n(r.reserved)),s(n(r.held)),or(r.reorderPoint),
    isRetired(r)?w.off:n(r.available)<=0?w.out:atReorder(r)?w.low:w.ok,...(valued?(file?[v?.amount??"",v?cur:""]:[v?.text??none]):[])];})};
}
