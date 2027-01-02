/**
 * The laboratory's part of the hospital stores, worked out from the three stores reads (M22). Pure, so it is unit tested.
 * The expiry report without a number of days returns only the lots inside the hospital's own warning time (setting expiry_warning_days), so the
 * stock list asks for every dated lot and uses the first read only to know which lots the hospital calls "expiring".
 */
type Row=Record<string,unknown>;
const s=(v:unknown)=>v==null?"":String(v);
const rows=(v:unknown):Row[]=>Array.isArray(v)?v as Row[]:[];

/** The longest span the stores accept (ten years): every lot that has an expiry date. */
export const ALL_DATED_LOTS_DAYS=3650;
/** The most rows one stores read returns; a read that is full may have more behind it. */
export const STORES_READ_LIMIT=100;

/** The most pages of one stores report that are read (5,000 lots); a shelf longer than that says it is partial. */
export const STORES_MAX_PAGES=50;
/**
 * Every row of a stores report, page after page: `read(offset)` gives one page of STORES_READ_LIMIT rows. complete: the last page was reached.
 * A first page that fails throws (the list then says the stores could not be read); a later page that fails keeps what was read and answers
 * complete:false, so the list says it may be partial and never passes for the whole shelf.
 */
export async function readEveryPage(read:(offset:number)=>Promise<unknown>):Promise<{rows:Row[];complete:boolean}>{
 const out:Row[]=[];
 for(let page=0;page<STORES_MAX_PAGES;page++){
  let got:unknown;
  try{got=await read(page*STORES_READ_LIMIT);}catch(e){if(!page)throw e;return {rows:out,complete:false};}
  if(!Array.isArray(got))return {rows:out,complete:false};
  out.push(...got as Row[]);
  if(got.length<STORES_READ_LIMIT)return {rows:out,complete:true};
 }
 return {rows:out,complete:false};
}

/** One stores lot as the drawn Reagents page shows it, from the M22 expiry/reorder reports. */
export type StockLot={itemId:string;sku:string;title:string;lot:string;bin:string;onHand:number;reserved:number;held:number;
 expiryDate:string;daysToExpiry:number|null;statusWord:string;low:boolean;unit:string|null};
/** Why the stores could not be read: "denied" when this account may not read them, "failed" for anything else. Never an empty shelf. */
export type StockProblem="denied"|"failed";
export const stockProblem=(status:unknown):StockProblem=>status===403?"denied":"failed";

/** Items the hospital marked for the laboratory in the stores (code or name). The built-in list is used only when the setting was not read. */
const LAB_MARKER=/\bLAB\b|REAGEN|ANALYS|TEST[\s-]?KIT|STRIP|TUBE|CULTURE|GLUCOSE|HAEMO|HEMO/i;
export function labMarker(chosen:unknown):(text:string)=>boolean{
 const marks=(Array.isArray(chosen)?chosen:[]).map(x=>s(x).toUpperCase()).filter(Boolean);
 return text=>marks.length?marks.some(m=>m==="LAB"?/\bLAB\b/i.test(text):text.toUpperCase().includes(m)):LAB_MARKER.test(text);
}

const lotKey=(r:Row)=>[r.itemId,r.lot,r.bin].map(s).join("|");
export type LabShelf={items:Row[];labItems:Row[];lots:StockLot[];/** The stores may hold more than was read. */partial:boolean;/** The reorder levels were not read: "low" is unknown. */lowUnread:boolean};
/** reorder: null when that report could not be read. */
export function labShelf(itemRows:unknown,allLots:unknown,warnedLots:unknown,reorder:unknown,ours:(text:string)=>boolean,/** Every page of the lots was read (readEveryPage): a long list of lots is then whole, not partial. */lotsComplete=false,/** Every page of the item list was read too. */itemsComplete=false):LabShelf{
 const items=rows(itemRows).filter(r=>r.recordType==="STOCK_ITEM"),byId=new Map(items.map(r=>[s(r.id),r]));
 const low=new Set(rows(reorder).filter(r=>Number(r.usableAvailable)<=Number(r.reorderPoint)).map(r=>s(r.itemId)));
 const warned=new Set(rows(warnedLots).map(lotKey));
 const lots=rows(allLots).map((r):StockLot=>{
  const f=(byId.get(s(r.itemId))?.fields??{}) as Row,days=r.daysToExpiry==null?null:Number(r.daysToExpiry);
  return {itemId:s(r.itemId),sku:s(r.sku)||s(f.sku),title:s(r.title)||s(f.title),lot:s(r.lot),bin:s(r.bin),
   onHand:Number(r.onHand??0),reserved:Number(r.reserved??0),held:Number(r.held??0),expiryDate:s(r.expiryDate),daysToExpiry:days,
   statusWord:days!==null&&days<0||s(r.status)==="EXPIRED"?"EXPIRED":warned.has(lotKey(r))?"EXPIRING":"OK",low:low.has(s(r.itemId)),unit:typeof f.unit==="string"?f.unit:null};
 }).filter(l=>ours(l.sku+" "+l.title));
 const labItems=items.filter(r=>{const f=(r.fields??{}) as Row;return ours(s(f.sku)+" "+s(f.title));});
 return {items,labItems,lots,partial:!itemsComplete&&rows(itemRows).length>=STORES_READ_LIMIT||!lotsComplete&&rows(allLots).length>=STORES_READ_LIMIT,lowUnread:!Array.isArray(reorder)};
}
