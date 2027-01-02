/**
 * The stock valuation, from the items list of the stores service (GET M22/stores/office/items-overview): what is on hand, the unit cost and
 * the value the service worked out (each batch at its own cost, else the average). Pure: nothing is multiplied or guessed here. An item
 * without a recorded cost has no value, never a value of zero, and amounts in two currencies are never added together.
 */
type Row=Record<string,unknown>;
const s=(v:unknown)=>typeof v==="string"?v.trim():typeof v==="number"?String(v):"";
const n=(v:unknown):number|null=>typeof v==="number"&&Number.isFinite(v)?v:typeof v==="string"&&v.trim()!==""&&Number.isFinite(Number(v))?Number(v):null;
export type ValuedLine={key:string;code:string;name:string;unit:string;quantity:number;unitCostMinor:number|null;valueMinor:number|null;currency:string|null};
export type Valuation={lines:ValuedLine[];totals:{currency:string;minor:number}[];/** Items in stock that have no recorded cost: outside every total. */unpriced:number;
 /** Items whose value leaves out a batch that has no cost. */partly:number};
export function valuation(items:Row[],fr:boolean):Valuation{
 const lines=items.filter(r=>(n(r.onHand)??0)>0).map(r=>{
  const currency=s(r.costCurrency)||null,cost=currency?n(r.weightedAvgMinor):null;
  return {key:s(r.itemId),code:s(r.sku),name:(fr?s(r.titleFr):"")||s(r.title)||s(r.sku),unit:s(r.issueUnit)||s(r.unit),quantity:n(r.onHand)??0,
   unitCostMinor:cost,valueMinor:cost===null?null:n(r.stockValueMinor),currency};
 }).sort((a,b)=>a.name.localeCompare(b.name,fr?"fr":"en",{sensitivity:"base"}));
 const by=new Map<string,number>();
 for(const l of lines)if(l.valueMinor!==null&&l.currency)by.set(l.currency,(by.get(l.currency)??0)+l.valueMinor);
 const partly=items.filter(r=>(n(r.onHand)??0)>0&&s(r.costCurrency)&&n(r.weightedAvgMinor)!==null&&n(r.stockValueMinor)!==null&&(n(r.batchesWithoutCost)??0)>0).length;
 return {lines,totals:[...by].map(([currency,minor])=>({currency,minor})),unpriced:lines.filter(l=>l.valueMinor===null).length,partly};
}
