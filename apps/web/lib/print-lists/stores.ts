/**
 * Stores and stock on paper: the answers of the stock office (M22) and of buying (M21) as printable sheets. Pure, so it is tested without a browser.
 * Quantities are never added across items (their units differ); money is never added across currencies. A figure nobody recorded stays empty.
 */
import type {Bi,Cell,Col,Lang,Option,Section,Sheet,Tone} from "../../components/print-lists/types.ts";
import {showDateTime,facilityDay} from "../facility-format.ts";
import {amountOf} from "../list-output.ts";

export type Row=Record<string,unknown>;
/** Reads one address through the operations proxy. */
export type Get=<T>(path:string)=>Promise<T>;
/** The hospital's clock: its time zone and how it writes a date. */
export type Clock={zone:string|null;format:{dateFormat:string;timeFormat:string};now?:number};

// ---------------------------------------------------------------- reading
export const PAGE=200;
const TOGETHER=4;
/**
 * A list the service gives in pages of 200, read to its end, four pages at a time after the first. A record written while the list is read moves
 * the others down one place, so a row met twice is kept once. "enough" ends the reading of a newest-first list (one month of a long register).
 */
export async function wholeList(get:Get,path:string,key:(r:Row)=>string,enough?:(last:Row)=>boolean):Promise<Row[]>{
 const rows:Row[]=[],seen=new Set<string>();
 let offset=0,together=1;
 for(;;){
  const from=offset;
  const pages=await Promise.all(Array.from({length:together},(_,i)=>get<Row[]>(path+(path.includes("?")?"&":"?")+"limit="+PAGE+(from+i*PAGE?"&offset="+(from+i*PAGE):""))));
  for(const page of pages){
   for(const r of page){const k=key(r);if(!seen.has(k)){seen.add(k);rows.push(r);}}
   if(page.length<PAGE||enough?.(page[page.length-1]))return rows;
  }
  offset+=together*PAGE;together=TOGETHER;
 }
}
/** The moment of a movement or a receipt is in a month of the hospital (YYYY-MM), or before it. */
export const monthOf=(v:unknown,c:Clock)=>facilityDay(instant(v),c.zone).slice(0,7);

// ---------------------------------------------------------------- words and values
/** The names of lib/stores-stock-classes.json, which node cannot import as it is; the test keeps the two the same. */
export const STOCK_CLASSES:Record<string,Bi>={GENERAL_SUPPLIES:["General supplies","Fournitures générales"],HOUSEKEEPING:["Housekeeping","Entretien ménager"],LINEN:["Linen","Linge"],STATIONERY:["Stationery","Papeterie"],
 MAINTENANCE_SPARES:["Maintenance spares","Pièces de maintenance"],LABORATORY_SUPPLIES:["Laboratory supplies and reagents","Fournitures et réactifs de laboratoire"],MEDICAL_CONSUMABLES:["Medical consumables","Consommables médicaux"]};
const s=(v:unknown)=>v===null||v===undefined?"":String(v).trim();
const n=(v:unknown):number|null=>{const t=s(v);if(!t)return null;const x=Number(t);return Number.isFinite(x)?x:null;};
const yes=(v:unknown)=>v===true||s(v)==="true";
const pick=(b:Bi,l:Lang)=>b[l==="fr"?1:0];
/** PostgreSQL writes "2026-12-23 08:15:02.123456+00"; browsers read the ISO form. */
export function instant(v:unknown):string{
 return s(v).replace(" ","T").replace(/(\.\d{3})\d+/,"$1").replace(/([+-]\d{2})$/,"$1:00");
}
const today=(c:Clock)=>facilityDay(c.now??Date.now(),c.zone);
/** A calendar day (YYYY-MM-DD) in the hospital's format; it has no time zone. */
const dayText=(v:unknown,c:Clock):string|null=>/^\d{4}-\d{2}-\d{2}/.test(s(v))?showDateTime(s(v).slice(0,10)+"T12:00:00Z",c.format,{part:"date"},"UTC"):null;
const dateOf=(v:unknown,c:Clock):string|null=>s(v)?showDateTime(instant(v),c.format,{part:"date"},c.zone):null;
const timeOf=(v:unknown,c:Clock):string|null=>s(v)?showDateTime(instant(v),c.format,{part:"time",noZone:true},c.zone):null;
const daysTo=(day:string,c:Clock)=>Math.round((Date.parse(day.slice(0,10)+"T00:00:00Z")-Date.parse(today(c)+"T00:00:00Z"))/86_400_000);
const monthText=(m:string,l:Lang)=>{const t=new Intl.DateTimeFormat(l==="fr"?"fr":"en-GB",{timeZone:"UTC",month:"long",year:"numeric"}).format(new Date(m+"-01T00:00:00Z"));return t.charAt(0).toUpperCase()+t.slice(1);};
const collator=(l:Lang)=>new Intl.Collator(l==="fr"?"fr":"en",{sensitivity:"base",numeric:true});
/** An internal identifier is never printed. */
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const human=(v:unknown):string|null=>s(v)&&!UUID.test(s(v))?s(v):null;
const money=(minor:number|null,currency:unknown,l:Lang):string|null=>minor===null||!s(currency)?null:amountOf(minor,s(currency),l).text;
export function className(code:unknown,l:Lang):string{
 const c=s(code)||"GENERAL_SUPPLIES",known=STOCK_CLASSES[c];
 if(known)return pick(known,l);
 // A class the hospital added itself: its own words.
 const t=c.replace(/_/g," ").toLowerCase();return t.charAt(0).toUpperCase()+t.slice(1);
}
const itemName=(r:Row|undefined,l:Lang,otherwise?:unknown):string|null=>(l==="fr"&&s(r?.titleFr))||s(r?.title)||s(otherwise)||null;
const unitOf=(r:Row|undefined):string|null=>s(r?.issueUnit)||s(r?.unit)||null;
const retired=(r:Row)=>r.retired===true;
const lines=(k:number,l:Lang)=>l==="fr"?k+(k<2?" ligne":" lignes"):k+(k===1?" line":" lines");
/** One total for each currency, in a fixed order; nothing when no amount is recorded. */
function totals(list:{minor:number|null;currency:unknown}[],l:Lang):string|null{
 const by=new Map<string,number>();
 for(const x of list)if(x.minor!==null&&s(x.currency))by.set(s(x.currency),(by.get(s(x.currency))??0)+x.minor);
 return by.size?[...by].sort(([a],[b])=>a<b?-1:1).map(([c,v])=>amountOf(v,c,l).text).join(" · "):null;
}
/** Rows under headings, both in the order of the reader's language. "last" goes to the end (what has no heading of its own). */
function grouped<T>(rows:T[],head:(r:T)=>string,order:(a:T,b:T)=>number,cells:(r:T)=>Cell[],l:Lang,last?:string):Section[]{
 const by=new Map<string,T[]>();
 for(const r of rows){const h=head(r);const at=by.get(h);if(at)at.push(r);else by.set(h,[r]);}
 const c=collator(l);
 return [...by].sort(([a],[b])=>a===last?1:b===last?-1:c.compare(a,b)).map(([title,x])=>({title,rows:x.sort(order).map(cells)}));
}
const binKey=(v:unknown)=>s(v).toUpperCase();
/** Store of each shelf location, by its name. */
export function storeOfBins(binStores:Row[]|null):Map<string,string>{
 return new Map((binStores??[]).filter(r=>human(r.store)).map(r=>[binKey(r.bin),s(r.store)]));
}
const byId=(items:Row[])=>new Map(items.map(r=>[s(r.itemId),r]));
const W={
 code:["Code","Code"],item:["Item","Article"],unit:["Unit","Unité"],place:["Location","Emplacement"],store:["Store","Magasin"],batch:["Batch or lot","Lot"],expiry:["Expiry date","Date de péremption"],
 quantity:["Quantity","Quantité"],reserved:["Reserved","Réservé"],held:["On hold","Bloqué"],available:["Available","Disponible"],state:["State","État"],
 noStore:["Store not recorded","Magasin non enregistré"],
} satisfies Record<string,Bi>;
const col=(label:Bi,width:string,more:Partial<Col>={}):Col=>({label,width,...more});
const right:Partial<Col>={align:"right",nowrap:true};

// ---------------------------------------------------------------- choices
export const ALL="all",NO_STORE="none";
export function storeOptions(binStores:Row[],l:Lang):Option[]{
 const names=[...new Set(storeOfBins(binStores).values())].sort(collator(l).compare);
 return [{value:ALL,label:l==="fr"?"Tous les magasins":"All stores"},...names.map(x=>({value:"s:"+x,label:x})),...(names.length?[{value:NO_STORE,label:pick(W.noStore,l)}]:[])];
}
export function categoryOptions(items:Row[],l:Lang):Option[]{
 const codes=[...new Set(items.map(r=>s(r.stockClass)||"GENERAL_SUPPLIES"))];
 return [{value:ALL,label:l==="fr"?"Toutes les catégories":"All categories"},...codes.map(c=>({value:c,label:className(c,l)})).sort((a,b)=>collator(l).compare(a.label,b.label))];
}
/** The hospital's own warning period first, when the service gave it, then the usual ones. */
export function periodOptions(warningDays:unknown,l:Lang):Option[]{
 const own=n(warningDays),d=(k:number)=>l==="fr"?k+" jours":k+" days";
 return [...(own!==null&&own>=0&&own<=3650?[{value:String(own),label:(l==="fr"?"Délai d’alerte de l’hôpital : ":"The hospital’s warning period: ")+d(own)}]:[]),
  ...[30,60,90,180,365].filter(k=>k!==own).map(k=>({value:String(k),label:d(k)}))];
}

// ---------------------------------------------------------------- 1 all stock
const LEVEL={off:["Out of use","Hors service"],out:["Out of stock","Rupture"],low:["Low","Stock bas"],ok:["In stock","En stock"]} satisfies Record<string,Bi>;
const LEVEL_TONE:Record<keyof typeof LEVEL,Tone>={off:"muted",out:"danger",low:"high",ok:"normal"};
export function levelOf(r:Row):keyof typeof LEVEL{
 const left=n(r.available)??0,point=n(r.reorderPoint);
 return retired(r)?"off":left<=0?"out":point!==null&&left<=point?"low":"ok";
}
const level=(k:keyof typeof LEVEL,l:Lang):Cell=>({text:pick(LEVEL[k],l),tone:LEVEL_TONE[k]});
/** Where an item is: its stores with their shelves, from the balances that hold stock. */
function places(balances:Row[]|null,stores:Map<string,string>,l:Lang):Map<string,string>{
 const by=new Map<string,Map<string,Set<string>>>(),c=collator(l);
 for(const b of balances??[]){
  if((n(b.onShelf)??0)<=0)continue;
  const id=s(b.itemId),store=stores.get(binKey(b.bin))??"",of=by.get(id)??new Map<string,Set<string>>();
  by.set(id,of);of.set(store,(of.get(store)??new Set()).add(s(b.bin)));
 }
 return new Map([...by].map(([id,of])=>[id,[...of].sort(([a],[b])=>c.compare(a,b)).map(([store,bins])=>(store?store+(l==="fr"?" : ":": "):"")+[...bins].sort(c.compare).join(", ")).join("; ")]));
}
export function stockSheet(items:Row[],balances:Row[]|null,binStores:Row[]|null,l:Lang,c:Clock):Sheet{
 const fr=l==="fr",where=places(balances,storeOfBins(binStores),l),cmp=collator(l);
 const gone=items.filter(r=>retired(r)&&(n(r.onHand)??0)===0),rows=items.filter(r=>!gone.includes(r));
 // What is on hand at the cost of each batch, else the average, as in the stock report. An item without a cost has no value: it stays empty.
 const worth=(r:Row)=>n(r.weightedAvgMinor)===null?null:n(r.stockValueMinor);
 const valued=rows.some(r=>worth(r)!==null&&s(r.costCurrency)),without=rows.filter(r=>(n(r.batchesWithoutCost)??0)>0||(n(r.onHand)??0)>0&&(worth(r)===null||!s(r.costCurrency))).length;
 const count=(k:keyof typeof LEVEL)=>rows.filter(r=>levelOf(r)===k).length;
 const total=valued?totals(rows.map(r=>({minor:worth(r),currency:r.costCurrency})),l):null;
 return {
  cols:[col(W.code,"9%",{nowrap:true}),col(W.item,valued?"19%":"24%"),col(W.unit,"7%"),col(W.quantity,"7%",right),col(W.reserved,"7%",right),col(W.held,"6%",right),col(W.available,"8%",right),col(["Minimum","Minimum"],"7%",right),
   col(W.place,valued?"11%":"15%"),...(valued?[col(["Value of stock on hand","Valeur du stock en rayon"],"11%",right)]:[]),col(W.state,"8%",{nowrap:true})],
  sections:grouped(rows,r=>className(r.stockClass,l),(a,b)=>cmp.compare(itemName(a,l)??"",itemName(b,l)??""),r=>[human(r.sku),itemName(r,l),unitOf(r),n(r.onHand),n(r.reserved),n(r.held),{text:s(r.available),bold:true,...((n(r.available)??0)<0?{tone:"danger" as Tone}:{})},n(r.reorderPoint),
   where.get(s(r.itemId))??null,...(valued?[money(worth(r),r.costCurrency,l)]:[]),level(levelOf(r),l)],l),
  facts:[[fr?"Contenu":"Covers",fr?"Tout le stock du magasin, tous les magasins":"All stores stock, every store"],[fr?"À la date du":"As at",dayText(today(c),c)??""],[fr?"Articles":"Items",String(rows.length)],
   [fr?"En rupture":"Out of stock",String(count("out"))],[fr?"Stock bas":"Low stock",String(count("low"))],...(total?[[fr?"Valeur du stock en rayon":"Value of stock on hand",total] as [string,string]]:[])],
  legend:[{tone:"normal",text:fr?"En stock":"In stock"},{tone:"high",text:fr?"Stock bas : au seuil de commande ou en dessous":"Low: at or below the reorder point"},{tone:"danger",text:fr?"Rupture : rien de disponible":"Out of stock: nothing available"}],
  notes:[fr?"Disponible = quantité moins réservé, bloqué et périmé.":"Available = quantity less reserved, on hold and expired.",
   ...(valued&&without?[fr?`Sans coût enregistré, donc hors de la valeur totale : ${without} article(s) en stock.`:`No cost recorded, so not in the total value: ${without} item(s) in stock.`]:[]),
   ...(!valued?[fr?"Aucune valeur n’est imprimée : aucun coût n’est enregistré pour ces articles.":"No value is printed: no cost is recorded for these items."]:[]),
   ...(balances===null?[fr?"Les emplacements n’ont pas pu être lus.":"The locations could not be read."]:[]),
   ...(gone.length?[fr?`Articles hors service et sans stock, non imprimés : ${gone.length}.`:`Items out of use and without stock, not printed: ${gone.length}.`]:[])],
 };
}

// ---------------------------------------------------------------- 2 batches, 4 expired and expiring
const EXPIRY={expired:["Expired","Périmé"],soon:["Expiring","Bientôt périmé"],ok:["In date","Valide"],none:["No expiry date","Sans date"]} satisfies Record<string,Bi>;
const EXPIRY_TONE:Record<keyof typeof EXPIRY,Tone>={expired:"danger",soon:"high",ok:"normal",none:"muted"};
const expiryOf=(day:unknown,within:number|null,c:Clock):keyof typeof EXPIRY=>{
 if(!s(day))return "none";const d=daysTo(s(day),c);return d<0?"expired":within!==null&&d<=within?"soon":"ok";};
/** Every batch that holds stock (batch-reconciliation rows), by category. */
export function batchSheet(balances:Row[],items:Row[],binStores:Row[]|null,warningDays:number|null,l:Lang,c:Clock):Sheet{
 const fr=l==="fr",of=byId(items),stores=storeOfBins(binStores),cmp=collator(l),rows=balances.filter(r=>(n(r.onShelf)??0)!==0);
 const name=(r:Row)=>itemName(of.get(s(r.itemId)),l,r.title),state=(r:Row)=>expiryOf(r.expiryDate,warningDays,c),count=(k:keyof typeof EXPIRY)=>rows.filter(r=>state(r)===k).length;
 return {
  cols:[col(W.code,"9%",{nowrap:true}),col(W.item,"21%"),col(W.batch,"11%"),col(W.expiry,"10%",{nowrap:true}),col(W.unit,"7%"),col(W.quantity,"7%",right),col(W.reserved,"7%",right),col(W.held,"6%",right),col(W.place,"11%"),col(W.state,"10%")],
  sections:grouped(rows,r=>className(r.stockClass,l),(a,b)=>cmp.compare(name(a)??"",name(b)??"")||(s(a.expiryDate)||"9999").localeCompare(s(b.expiryDate)||"9999")||cmp.compare(s(a.lot),s(b.lot)),
   r=>{const k=state(r),store=stores.get(binKey(r.bin));return [human(r.sku),name(r),human(r.lot),dayText(r.expiryDate,c),unitOf(of.get(s(r.itemId))),n(r.onShelf),n(r.reserved),n(r.held),(store?store+(fr?" : ":": "):"")+s(r.bin),(n(r.onShelf)??0)<0?{text:fr?"Stock négatif, à corriger":"Negative stock, to correct",tone:"danger"}:{text:pick(EXPIRY[k],l),tone:EXPIRY_TONE[k]}];},l),
  facts:[[fr?"Contenu":"Covers",fr?"Tous les lots en stock":"Every batch in stock"],[fr?"À la date du":"As at",dayText(today(c),c)??""],[fr?"Lots":"Batches",String(rows.length)],[fr?"Périmés":"Expired",String(count("expired"))],
   ...(warningDays===null?[]:[[fr?`À périmer dans les ${warningDays} jours`:`Expiring within ${warningDays} days`,String(count("soon"))] as [string,string]]),[fr?"Sans date de péremption":"Without an expiry date",String(count("none"))]],
  legend:[{tone:"danger",text:fr?"Périmé : ne pas utiliser":"Expired: do not use"},...(warningDays===null?[]:[{tone:"high" as Tone,text:fr?`Bientôt périmé : dans les ${warningDays} jours`:`Expiring: within ${warningDays} days`}]),{tone:"normal",text:fr?"Valide":"In date"}],
  notes:warningDays===null?[fr?"Le délai d’alerte de l’hôpital n’a pas pu être lu : les lots bientôt périmés ne sont pas signalés.":"The hospital’s warning period could not be read: batches close to expiry are not marked."]:[],
 };
}
/** Expired stock first, then what expires within the period asked (reports/expiry rows). */
export function expirySheet(rows:Row[],items:Row[],within:number,l:Lang,c:Clock):Sheet{
 const fr=l==="fr",of=byId(items),worth=(r:Row)=>{const q=n(r.onHand),u=n(r.unitCostMinor);return q===null||u===null||!s(r.costCurrency)?null:Math.round(q*u);};
 const kind=(r:Row)=>daysTo(s(r.expiryDate),c)<0?"expired":"soon",sorted=[...rows].sort((a,b)=>s(a.expiryDate).localeCompare(s(b.expiryDate))||collator(l).compare(s(a.title),s(b.title)));
 const cells=(r:Row):Cell[]=>{const d=daysTo(s(r.expiryDate),c),it=of.get(s(r.itemId));
  return [human(r.sku),itemName(it,l,r.title),human(r.lot),human(r.bin),dayText(r.expiryDate,c),
   d<0?{text:fr?`Périmé (${-d} j)`:`Expired (${-d} d)`,tone:"danger"}:{text:d===0?(fr?"Aujourd’hui":"Today"):fr?`Dans ${d} j`:`In ${d} d`,tone:"high"},unitOf(it),n(r.onHand),n(r.held),money(worth(r),r.costCurrency,l)];};
 const expired=sorted.filter(r=>kind(r)==="expired"),soon=sorted.filter(r=>kind(r)==="soon"),risk=totals(rows.map(r=>({minor:worth(r),currency:r.costCurrency})),l),without=rows.filter(r=>worth(r)===null).length;
 return {
  cols:[col(W.code,"9%",{nowrap:true}),col(W.item,"21%"),col(W.batch,"10%"),col(W.place,"8%"),col(W.expiry,"10%",{nowrap:true}),col(["Days left","Jours restants"],"11%",{nowrap:true}),col(W.unit,"6%"),col(W.quantity,"7%",right),col(W.held,"6%",right),col(["Value","Valeur"],"11%",right)],
  sections:[{title:pick(EXPIRY.expired,l),rows:expired.map(cells)},{title:fr?`À périmer dans les ${within} jours`:`Expiring within ${within} days`,rows:soon.map(cells)}],
  facts:[[fr?"Période":"Period",fr?`Périmé, ou à périmer dans les ${within} jours`:`Expired, or expiring within ${within} days`],[fr?"À la date du":"As at",dayText(today(c),c)??""],[fr?"Lots périmés":"Expired batches",String(expired.length)],[fr?"Lots bientôt périmés":"Expiring batches",String(soon.length)],
   ...(risk?[[fr?"Valeur concernée":"Value at risk",risk] as [string,string]]:[])],
  notes:[fr?"Le stock périmé ne doit pas être utilisé : le retirer et demander sa destruction.":"Expired stock must not be used: take it off the shelf and ask for its disposal.",
   ...(without?[fr?`Sans coût enregistré, donc hors de la valeur : ${without} lot(s).`:`No cost recorded, so not in the value: ${without} batch(es).`]:[])],
 };
}

// ---------------------------------------------------------------- 3 low stock and reorder
/** levels = reports/reorder (whole); suggestions = reorder-suggestions (its first 100 with their total), null when not read. */
export function reorderSheet(levels:Row[],items:Row[],suggestions:{items:Row[];total:number}|null,l:Lang,c:Clock):Sheet{
 const fr=l==="fr",of=byId(items),plan=new Map((suggestions?.items??[]).map(r=>[s(r.itemId),r])),cmp=collator(l);
 const rows=levels.filter(r=>r.belowReorderPoint===true&&!retired(of.get(s(r.itemId))??{})),unjudged=items.filter(r=>!retired(r)&&n(r.reorderPoint)===null).length;
 const missing=rows.filter(r=>!plan.has(s(r.itemId))).length,out=(r:Row)=>(n(r.usableAvailable)??0)<=0;
 return {
  cols:[col(W.code,"10%",{nowrap:true}),col(W.item,"26%"),col(W.unit,"8%"),col(["Usable stock","Stock utilisable"],"9%",right),col(["Reorder at","Seuil"],"8%",right),col(["Maximum","Maximum"],"9%",right),
   col(["On order","En commande"],"9%",right),col(["To order","À commander"],"9%",right),col(W.state,"10%",{nowrap:true})],
  sections:grouped(rows,r=>className(r.stockClass,l),(a,b)=>Number(out(b))-Number(out(a))||cmp.compare(itemName(of.get(s(a.itemId)),l,a.title)??"",itemName(of.get(s(b.itemId)),l,b.title)??""),
   r=>{const p=plan.get(s(r.itemId)),it=of.get(s(r.itemId)),q=n(p?.suggestedQuantity);
    return [human(r.sku),itemName(it,l,r.title),unitOf(it)??human(p?.unit),n(r.usableAvailable),n(r.reorderPoint),n(r.maxLevel),n(p?.onOrder),q===null?null:{text:String(q),bold:true},level(out(r)?"out":"low",l)];},l),
  facts:[[fr?"Contenu":"Covers",fr?"Articles au seuil de commande ou en dessous":"Items at or below their reorder point"],[fr?"À la date du":"As at",dayText(today(c),c)??""],[fr?"Articles à commander":"Items to reorder",String(rows.length)],[fr?"En rupture":"Out of stock",String(rows.filter(out).length)]],
  legend:[{tone:"danger",text:fr?"Rupture":"Out of stock"},{tone:"high",text:fr?"Stock bas":"Low"}],
  notes:[fr?"À commander : quantité proposée dans l’unité indiquée, après déduction de ce qui est déjà en commande. Le stock périmé, réservé ou bloqué ne compte pas.":"To order: the proposed quantity in the unit shown, less what is already on order. Expired, reserved and held stock is not counted.",
   ...(missing?[fr?`La quantité proposée n’a pas pu être lue pour ${missing} article(s) : elle est laissée vide.`:`The proposed quantity could not be read for ${missing} item(s): it is left empty.`]:[]),
   ...(unjudged?[fr?`Articles sans seuil de commande enregistré, donc non vérifiés : ${unjudged}.`:`Items with no reorder point recorded, so not checked: ${unjudged}.`]:[])],
 };
}

// ---------------------------------------------------------------- 5 count sheet
/** The system's quantity is not on the sheet: who counts must not see it (as drawn). */
export function countSheet(balances:Row[],items:Row[],binStores:Row[],store:string,category:string,l:Lang,c:Clock):Sheet{
 const fr=l==="fr",of=byId(items),stores=storeOfBins(binStores),cmp=collator(l),none=pick(W.noStore,l),name=(r:Row)=>itemName(of.get(s(r.itemId)),l,r.title);
 const rows=balances.filter(r=>{const at=stores.get(binKey(r.bin));
  return (n(r.onShelf)??0)>0&&(store===ALL||(store===NO_STORE?!at:"s:"+at===store))&&(category===ALL||(s(r.stockClass)||"GENERAL_SUPPLIES")===category);});
 return {
  cols:[col(W.place,"10%"),col(W.code,"9%",{nowrap:true}),col(W.item,"26%"),col(W.batch,"11%"),col(W.expiry,"10%",{nowrap:true}),col(W.unit,"7%"),col(["Counted","Compté"],"9%"),col(["Remarks","Remarques"],"16%")],
  sections:grouped(rows,r=>stores.get(binKey(r.bin))??none,(a,b)=>cmp.compare(s(a.bin),s(b.bin))||cmp.compare(name(a)??"",name(b)??"")||cmp.compare(s(a.lot),s(b.lot)),
   r=>[human(r.bin),human(r.sku),name(r),human(r.lot),dayText(r.expiryDate,c),unitOf(of.get(s(r.itemId)))," "," "],l,none),
  facts:[[pick(W.store,l),store===ALL?(fr?"Tous les magasins":"All stores"):store===NO_STORE?none:store.slice(2)],[fr?"Catégorie":"Category",category===ALL?(fr?"Toutes les catégories":"All categories"):className(category,l)],
   [fr?"Lots à compter":"Batches to count",String(rows.length)],[fr?"Préparée le":"Prepared on",dayText(today(c),c)??""]],
  notes:[fr?"Comptez ce qui est sur l’étagère et écrivez la quantité dans l’unité indiquée. La quantité du système n’est pas imprimée.":"Count what is on the shelf and write the quantity in the unit shown. The system’s quantity is not printed.",
   fr?"Un article trouvé qui n’est pas sur la feuille s’ajoute à la main, avec son lot et sa date de péremption.":"An item found that is not on the sheet is added by hand, with its batch and expiry date."],
 };
}

// ---------------------------------------------------------------- 6 catalogue
export function catalogueSheet(items:Row[],l:Lang,c:Clock):Sheet{
 const fr=l==="fr",cmp=collator(l);
 const care=(r:Row)=>[yes(r.coldChain)&&(fr?"Chaîne du froid":"Cold chain"),yes(r.freezeSensitive)&&(fr?"Craint le gel":"Do not freeze"),yes(r.sterile)&&(fr?"Stérile":"Sterile"),yes(r.hazardous)&&(fr?"Dangereux":"Hazardous"),yes(r.controlled)&&(fr?"Contrôlé":"Controlled")].filter(Boolean).join(", ")||null;
 const pack=(r:Row)=>{const f=n(r.packFactor),p=s(r.purchaseUnit),u=unitOf(r);return !p?null:f!==null&&u&&p!==u?`1 ${p} = ${f} ${u}`:p;};
 const off=items.filter(retired).length;
 return {
  cols:[col(W.code,"11%",{nowrap:true}),col(W.item,"29%"),col(W.unit,"8%"),col(["Bought as","Acheté par"],"13%"),col(["Barcode","Code-barres"],"13%"),col(["Storage and care","Conservation et précautions"],"18%"),col(W.state,"8%",{nowrap:true})],
  sections:grouped(items,r=>className(r.stockClass,l),(a,b)=>cmp.compare(itemName(a,l)??"",itemName(b,l)??""),
   r=>[human(r.sku),itemName(r,l),unitOf(r),pack(r),human(r.barcode),[human(r.storageCondition),care(r)].filter(Boolean).join(" · ")||null,retired(r)?level("off",l):{text:fr?"En service":"In use",tone:"normal"}],l),
  facts:[[fr?"Contenu":"Covers",fr?"Tous les articles du magasin":"Every stores item"],[fr?"À la date du":"As at",dayText(today(c),c)??""],[fr?"Articles en service":"Items in use",String(items.length-off)],[fr?"Articles hors service":"Items out of use",String(off)]],
  notes:[fr?"Les médicaments sont dans la liste de la pharmacie.":"Medicines are in the pharmacy’s own list."],
 };
}

// ---------------------------------------------------------------- 7 stores and shelf locations
/** stores = office/stores (null when not read): a store that has no shelf yet is still on the list. */
export function placesSheet(bins:Row[],stores:Row[]|null,l:Lang,c:Clock):Sheet{
 const fr=l==="fr",none=pick(W.noStore,l),cmp=collator(l),named=new Set(bins.map(r=>s(r.store)));
 const empty=(stores??[]).filter(r=>s(r.name)&&!named.has(s(r.name)));
 const rows:Row[]=[...bins,...empty.map(r=>({store:r.name,bin:null,storeRetired:r.retired,noShelf:true}))];
 const off=(r:Row)=>retired(r)||r.storeRetired===true;
 return {
  cols:[col(["Shelf location","Emplacement"],"40%"),col(["Items","Articles"],"15%",right),col(["Batches","Lots"],"15%",right),col(W.state,"24%")],
  sections:grouped(rows,r=>human(r.store)??none,(a,b)=>cmp.compare(s(a.bin),s(b.bin)),
   r=>[r.noShelf?(fr?"Aucun emplacement enregistré":"No shelf location recorded"):human(r.bin),n(r.items),n(r.batches),off(r)?level("off",l):r.noShelf||(n(r.items)??0)>0?{text:fr?"En service":"In use",tone:"normal"}:{text:fr?"Vide":"Empty",tone:"muted"}],l,none),
  facts:[[fr?"Magasins":"Stores",String(new Set(rows.map(r=>human(r.store)).filter(Boolean)).size)],[fr?"Emplacements":"Shelf locations",String(bins.length)],[fr?"Emplacements vides":"Empty locations",String(bins.filter(r=>(n(r.items)??0)===0).length)],[fr?"À la date du":"As at",dayText(today(c),c)??""]],
  notes:stores===null?[fr?"Les magasins sans emplacement n’ont pas pu être lus.":"Stores without a shelf location could not be read."]:[],
 };
}

// ---------------------------------------------------------------- 8 suppliers
const SUPPLIER=[["Approved","Approuvés"],["Waiting for approval","En attente d’approbation"],["Refused","Refusés"],["Suspended","Suspendus"],["Other","Autres"]] satisfies Bi[];
const supplierGroup=(r:Row)=>{const st=s(r.status);return st==="SUPPLIER_QUALIFIED"?0:st==="SUPPLIER_SUSPENDED"?3:s(r.approvalState)==="REFUSED"?2:st==="SUPPLIER_DRAFT"?1:4;};
const CONTRACT:Record<string,Bi>={NO_CONTRACT:["No contract","Sans contrat"],ENDING_SOON:["Ending soon","Bientôt échu"],UNDER_CONTRACT:["Under contract","Sous contrat"]};
export function supplierSheet(rows:Row[],l:Lang,c:Clock):Sheet{
 const fr=l==="fr",cmp=collator(l),k=(i:number)=>rows.filter(r=>supplierGroup(r)===i).length;
 return {
  cols:[col(["Supplier","Fournisseur"],"29%"),col(["Phone","Téléphone"],"14%",{nowrap:true}),col(["Email","E-mail"],"21%"),col(["Contract","Contrat"],"13%"),col(["Expired documents","Documents expirés"],"10%",{align:"right"}),col(["Open orders","Commandes en cours"],"10%",{align:"right"})],
  sections:SUPPLIER.map((title,i)=>({title:pick(title,l),rows:rows.filter(r=>supplierGroup(r)===i).sort((a,b)=>cmp.compare(s(a.title),s(b.title))).map((r):Cell[]=>{
   const word=CONTRACT[s(r.contractState)],late=n(r.expiredDocuments);
   return [human(r.title),human(r.phone),human(r.email),word?(s(r.contractState)==="ENDING_SOON"?{text:pick(word,l),tone:"high"}:pick(word,l)):null,late?{text:fr?`${late} expiré(s)`:`${late} expired`,tone:"danger"}:late,n(r.openOrders)];})})),
  facts:[[fr?"Fournisseurs":"Suppliers",String(rows.length)],[fr?"À la date du":"As at",dayText(today(c),c)??""],[fr?"Approuvés":"Approved",String(k(0))],[fr?"En attente d’approbation":"Waiting for approval",String(k(1))]],
 };
}

// ---------------------------------------------------------------- 9 goods received
export function receiptSheet(all:Row[],month:string,l:Lang,c:Clock):Sheet{
 const fr=l==="fr",rows=all.filter(r=>monthOf(r.receivedAt,c)===month).sort((a,b)=>instant(a.receivedAt).localeCompare(instant(b.receivedAt)));
 const refused=rows.filter(r=>(n(r.refused)??0)>0).length;
 return {
  cols:[col(["Received on","Reçu le"],"11%",{nowrap:true}),col(["Receipt","Bon de réception"],"13%"),col(["Order","Commande"],"13%"),col(["Supplier","Fournisseur"],"20%"),col(["For","Objet"],"19%"),col(["Lines","Lignes"],"6%",right),col(["Accepted","Accepté"],"8%",right),col(["Refused","Refusé"],"8%",right)],
  sections:[{rows:rows.map((r):Cell[]=>{const no=n(r.refused);return [dateOf(r.receivedAt,c),human(r.receiptRef),human(r.purchaseRef),human(r.supplierTitle)??human(r.supplierRef),human(r.title),n(r.lines),n(r.accepted),no?{text:String(no),tone:"danger"}:no];})}],
  facts:[[fr?"Mois":"Month",monthText(month,l)],[fr?"Réceptions":"Receipts",String(rows.length)],[fr?"Avec quantité refusée":"With a refused quantity",String(refused)]],
  notes:[fr?"Accepté et refusé : nombre d’unités de toutes les lignes de la réception.":"Accepted and refused: number of units on all lines of the receipt."],
 };
}

// ---------------------------------------------------------------- 10 movements
const MOVE:Record<string,Bi>={RECEIVE:["Received","Reçu"],OPENING_BALANCE:["Opening stock","Stock d’ouverture"],ISSUE:["Issued","Délivré"],RETURN:["Returned to store","Retourné au magasin"],RESERVE:["Reserved","Réservé"],RELEASE:["Reservation released","Réservation levée"],
 TRANSFER_OUT:["Transfer out","Transfert sortant"],TRANSFER_IN:["Transfer in","Transfert entrant"],RETURN_RESTOCKED:["Return put back in stock","Retour remis en stock"],RETURN_DISPOSED:["Return destroyed","Retour détruit"],RETURN_TO_SUPPLIER:["Returned to supplier","Retourné au fournisseur"]};
function moveWord(r:Row,l:Lang):string{
 if(s(r.movement)==="ADJUST")return pick(s(r.direction)==="DECREASE"?["Correction, less","Correction en moins"]:s(r.direction)==="INCREASE"?["Correction, more","Correction en plus"]:["Correction","Correction"],l);
 return pick(MOVE[s(r.movement)]??["Other movement","Autre mouvement"],l);
}
export function movementSheet(all:Row[],items:Row[],month:string,l:Lang,c:Clock):Sheet{
 const fr=l==="fr",bySku=new Map(items.filter(r=>s(r.sku)).map(r=>[s(r.sku),r]));
 // The ledger is newest first; the paper reads from the first day of the month. Two movements of one moment keep the ledger's order.
 const rows=all.filter(r=>monthOf(r.occurredAt,c)===month).reverse(),days=new Map<string,Row[]>();
 for(const r of rows){const d=facilityDay(instant(r.occurredAt),c.zone);days.set(d,[...(days.get(d)??[]),r]);}
 const k=(...m:string[])=>String(rows.filter(r=>m.includes(s(r.movement))).length);
 return {
  cols:[col(["Time","Heure"],"6%",{nowrap:true}),col(W.code,"9%",{nowrap:true}),col(W.item,"25%"),col(W.batch,"11%"),col(W.place,"9%"),col(["Movement","Mouvement"],"13%"),col(W.quantity,"8%",right),col(["Balance","Solde"],"7%",right),col(["Reference","Référence"],"11%")],
  sections:[...days].map(([d,x])=>({title:dayText(d,c)??d,rows:x.map((r):Cell[]=>{const by=n(r.signed),q=n(r.quantity),it=bySku.get(s(r.sku));
   return [timeOf(r.occurredAt,c),human(r.sku),s(it?.title)===s(r.title)?itemName(it,l,r.title):human(r.title),human(r.lot),human(r.bin),moveWord(r,l),by?{text:(by>0?"+":"−")+Math.abs(by),bold:true}:q,n(r.balance),human(r.referenceCode)];})})),
  facts:[[fr?"Mois":"Month",monthText(month,l)],[fr?"Mouvements":"Movements",String(rows.length)],[fr?"Réceptions":"Received",k("RECEIVE")],[fr?"Sorties":"Issued",k("ISSUE")]],
  notes:[fr?"+ entre, − sort. Une quantité sans signe ne change pas le stock (réservation, par exemple).":"+ comes in, − goes out. A quantity without a sign does not change the stock (a reservation, for example).",
   fr?"Solde : quantité du lot à cet emplacement après le mouvement.":"Balance: quantity of the batch at that location after the movement."],
 };
}

// ---------------------------------------------------------------- 11 open purchase orders
/** An order still to come: placed, and neither refused nor cancelled. The home counts the same orders as the paper lists. */
export const isOpenOrder=(r:Row)=>s(r.state)==="ORDERED"&&!["ORDER_REJECTION","ORDER_CANCEL"].includes(s(r.decision));
export function orderSheet(all:Row[],l:Lang,c:Clock):Sheet{
 const fr=l==="fr",rows=all.filter(isOpenOrder).sort((a,b)=>(s(a.dueDeliveryOn)||"9999").localeCompare(s(b.dueDeliveryOn)||"9999")||instant(a.orderedAt).localeCompare(instant(b.orderedAt)));
 const late=(r:Row)=>s(r.dueDeliveryOn)!==""&&!s(r.firstReceivedAt)&&daysTo(s(r.dueDeliveryOn),c)<0,total=totals(rows.map(r=>({minor:n(r.amountMinor),currency:r.currency})),l);
 const state=(r:Row):Cell=>s(r.firstReceivedAt)?{text:fr?"Reçue en partie":"Part received",tone:"high"}:late(r)?{text:fr?"En retard":"Late",tone:"danger"}:fr?"Attendue":"Awaited";
 return {
  cols:[col(["Order","Commande"],"13%"),col(["Ordered on","Commandée le"],"10%",{nowrap:true}),col(["Supplier","Fournisseur"],"20%"),col(["For","Objet"],"21%"),col(["Due on","Attendue le"],"10%",{nowrap:true}),col(["Delivery","Livraison"],"10%",{nowrap:true}),col(["Amount","Montant"],"13%",right)],
  sections:[{rows:rows.map(r=>[human(r.purchaseRef),dateOf(r.orderedAt,c),human(r.supplierTitle)??human(r.supplierRef),human(r.title),dayText(r.dueDeliveryOn,c),state(r),money(n(r.amountMinor),r.currency,l)])}],
  facts:[[fr?"Commandes en cours":"Open orders",String(rows.length)],[fr?"À la date du":"As at",dayText(today(c),c)??""],[fr?"En retard":"Late",String(rows.filter(late).length)],...(total?[[fr?"Montant total":"Total amount",total] as [string,string]]:[])],
  notes:[fr?"Commandes passées et pas encore reçues en entier. Les commandes refusées ou annulées n’y sont pas.":"Orders placed and not yet fully received. Refused and cancelled orders are not on it."],
 };
}

// ---------------------------------------------------------------- 12 stock requests waiting
/** Still to be served by the store: what the homes count as open and the paper lists. Issued requests wait for the department's receipt and are counted apart. */
export const WAITING=["SUBMITTED","HEAD_APPROVAL","APPROVED","PICKED","PART_ISSUED"] as const;
export const stillToServe=(r:{status?:unknown})=>(WAITING as readonly string[]).includes(s(r.status));
const REQUEST:Record<(typeof WAITING)[number],Bi>={SUBMITTED:["Waiting for the stores’ approval","En attente de l’approbation du magasin"],HEAD_APPROVAL:["Waiting for the head of department","En attente du chef de service"],APPROVED:["Approved, to be picked","Approuvées, à préparer"],PICKED:["Picked, to be issued","Préparées, à délivrer"],PART_ISSUED:["Issued in part, the rest still owed","Délivrées en partie, reliquat dû"]};
const PRIORITY:Record<string,{w:Bi;tone?:Tone;at:number}>={EMERGENCY:{w:["Emergency","Urgence"],tone:"danger",at:0},URGENT:{w:["Urgent","Urgent"],tone:"high",at:1},ROUTINE:{w:["Routine","Normal"],at:2}};
export function requestSheet(rows:Row[],units:Row[]|null,l:Lang,c:Clock):Sheet{
 const fr=l==="fr",names=new Map((units??[]).map(u=>[s(u.unitCode),s(fr?u.fr:u.en)||s(u.en)]));
 // Without the directory the hospital's own code is written in plain words.
 const unit=(v:unknown)=>names.get(s(v))||(s(v)?s(v).charAt(0)+s(v).slice(1).replace(/_/g," ").toLowerCase():null);
 const at=(r:Row)=>PRIORITY[s(r.priority)]?.at??3,late=(r:Row)=>s(r.neededBy)!==""&&daysTo(s(r.neededBy),c)<0;
 const more=(r:Row)=>{const k=(n(r.lineCount)??1)-1,first=human(r.firstTitle);return !first?(n(r.lineCount)===null?null:lines(n(r.lineCount)!,l)):k>0?first+(fr?` et ${k} autre${k>1?"s":""}`:` and ${k} more`):first;};
 const shown=rows.filter(stillToServe);
 return {
  cols:[col(["Request","Demande"],"13%",{nowrap:true}),col(["Department","Service"],"20%"),col(["Items","Articles"],"30%"),col(["Priority","Priorité"],"10%"),col(["Sent on","Envoyée le"],"11%",{nowrap:true}),col(["Needed by","Pour le"],"12%",{nowrap:true})],
  sections:WAITING.map(k=>({title:pick(REQUEST[k],l),rows:shown.filter(r=>r.status===k).sort((a,b)=>at(a)-at(b)||s(a.neededBy).localeCompare(s(b.neededBy))||s(a.requestNo).localeCompare(s(b.requestNo))).map((r):Cell[]=>{
   const p=PRIORITY[s(r.priority)],d=dayText(r.neededBy,c);
   return [human(r.requestNo),unit(r.unitCode),more(r),p?(p.tone?{text:pick(p.w,l),tone:p.tone}:pick(p.w,l)):null,dateOf(r.submittedAt,c),d&&late(r)?{text:d+(fr?" (dépassé)":" (late)"),tone:"danger"}:d];})})),
  facts:[[fr?"Demandes en attente":"Requests waiting",String(shown.length)],[fr?"À la date du":"As at",dayText(today(c),c)??""],[fr?"Urgentes":"Urgent",String(shown.filter(r=>at(r)<2).length)],[fr?"Date dépassée":"Past their date",String(shown.filter(late).length)]],
  notes:[fr?"Demandes que le magasin doit encore servir, y compris les reliquats des demandes délivrées en partie.":"Requests the store still has to serve, with the rest owed on those issued in part.",
   ...(units===null?[fr?"Les noms des services n’ont pas pu être lus.":"The names of the departments could not be read."]:[])],
 };
}

// ---------------------------------------------------------------- opening stock from Excel
/** The lines of one opening stock file, read to the end a hundred at a time (the service gives them in the order of the file). */
export async function openingLines(get:Get,path:string):Promise<Row[]>{
 const rows:Row[]=[],STEP=100;
 for(let offset=0;offset<=20000;offset+=STEP){
  const page=await get<Row[]>(path+"?limit="+STEP+(offset?"&offset="+offset:""));
  rows.push(...page);
  if(page.length<STEP)break;
 }
 return rows;
}
const OPENING_JOB:Record<string,Bi>={UPLOADER:["the person who sent it in","la personne qui l’a envoyé"],STORES_MANAGER:["Head of the stores","Responsable du magasin"],FINANCE_MANAGER:["Finance manager","Responsable financier"],
 HOSPITAL_DIRECTOR:["Hospital director","Directeur de l’hôpital"],ADMINISTRATOR:["Administrator","Administrateur"]};
/** One applied opening stock file on paper: what it is, who applied it under which job, and every line with its value. */
export function openingSheet(file:Row|null,lines:Row[],l:Lang,c:Clock):Sheet{
 const fr=l==="fr",cur=file?s(file.currency):"";
 const cols=[col(["Line","Ligne"],"5%",right),col(["Code","Code"],"11%",{nowrap:true}),col(["Item","Article"],"24%"),col(["Category","Catégorie"],"12%"),col(["Location","Emplacement"],"10%"),col(["Batch","Lot"],"9%"),
  col(["Expiry","Péremption"],"8%",{nowrap:true}),col(["Quantity","Quantité"],"7%",right),col(["Unit cost","Coût unitaire"],"7%",right),col(["Value","Valeur"],"7%",right)];
 if(!file||s(file.state)!=="APPLIED")return {cols,sections:[{rows:[]}],notes:[fr?"Aucun fichier de stock d’ouverture appliqué à imprimer.":"There is no applied opening stock file to print."]};
 const unvalued=n(file.unvaluedLines)??0;
 return {
  cols,
  sections:[{rows:lines.map((r):Cell[]=>[n(r.line),s(r.code),fr&&s(r.nameFr)?s(r.nameFr):s(r.name),className(r.category,l),s(r.location),s(r.batch)||null,dayText(r.expiryDate,c),n(r.quantity),
   money(n(r.unitCostMinor),cur,l),money(n(r.valueMinor),cur,l)])}],
  facts:[[fr?"Référence":"Reference",s(file.reference)],[fr?"Fichier":"File",s(file.fileName)],[fr?"Envoyé le":"Sent in on",dateOf(file.uploadedAt,c)??"—"],[fr?"Appliqué le":"Applied on",dateOf(file.decidedAt,c)??"—"],
   [fr?"Appliqué par":"Applied by",pick(OPENING_JOB[s(file.decidedAs)]??["—","—"],l)],[fr?"Lignes":"Lines",String(n(file.rowCount)??lines.length)],[fr?"Nouveaux articles":"New items",String(n(file.itemsToCreate)??0)],
   [fr?"Quantité totale":"Total quantity",String(n(file.totalQuantity)??0)],[fr?"Valeur totale":"Total value",money(n(file.totalValueMinor),cur,l)??"—"]],
  notes:[fr?"Chaque ligne est entrée dans le registre de stock comme « Stock d’ouverture », sous la référence ci-dessus.":"Every line entered the stock ledger as “Opening stock”, under the reference above.",
   ...(unvalued?[fr?unvalued+" ligne(s) sans coût unitaire : leur valeur n’est pas comptée dans le total.":unvalued+" line(s) without a unit cost: their value is not counted in the total."]:[]),
   fr?"Empreinte du fichier (SHA-256) : "+s(file.fileSha256):"File fingerprint (SHA-256): "+s(file.fileSha256)],
 };
}
