/**
 * Finding a stock item while its name or code is typed, among the items the page has read. Pure: no reading, no saving.
 * Every word typed must stand in the name (English or French), the code or the barcode; capitals and accents do not count.
 */
type Row=Record<string,unknown>;
const s=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
const plain=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
/** The name of an item in the reader's language; the French name when the item has one, else the name as written. */
export const itemName=(r:Row,fr:boolean):string=>(fr?s(r.titleFr):"")||s(r.title)||s(r.sku);
/** The second line of an entry: code and unit. */
export const itemSub=(r:Row):string=>[s(r.sku),s(r.issueUnit)||s(r.unit)].filter(Boolean).join(" · ");
/** Most entries shown under the box: a longer list is narrowed by typing more. */
export const ITEMS_SHOWN=20;
/**
 * The items that match the words, those whose name or code begins with them first, then by name. No words: the first items by name.
 * `more` says that others match and are not shown.
 */
export function itemsFound(items:Row[],words:string,fr=false,limit=ITEMS_SHOWN):{rows:Row[];more:boolean}{
 const parts=plain(words).split(/\s+/).filter(Boolean),whole=parts.join(" ");
 const text=(r:Row)=>plain([s(r.title),s(r.titleFr),s(r.sku),s(r.barcode)].join(" "));
 const hit=items.filter(r=>s(r.itemId)&&r.retired!==true&&parts.every(p=>text(r).includes(p)));
 const first=(r:Row)=>whole&&(plain(itemName(r,fr)).startsWith(whole)||plain(s(r.sku)).startsWith(whole))?0:1;
 hit.sort((a,b)=>first(a)-first(b)||itemName(a,fr).localeCompare(itemName(b,fr),fr?"fr":"en",{sensitivity:"base"}));
 return {rows:hit.slice(0,limit),more:hit.length>limit};
}
