// The hospital's price list as the billing service pages it (contract medicuria-operations-m19-billing-v1.json, GET /price-list). A real list has
// about 1,800 lines: screens show one page and search on the service; only a print or an export reads every page.
import {call} from "./client.ts";
import type {Failure} from "./client.ts";

export type PriceItem={priceId:string;chargeCode:string;description:string;descriptionFr?:string|null;group:string;unit?:string|null;taxCode?:string|null;taxRateBp?:number|null;
 chargeCodeStatus:string;currency:string;unitPriceMinor:number;status:string;effectiveFrom?:string|null;effectiveUntil?:string|null;createdBy?:string;proposedByMe?:boolean;ownDecisionAllowed?:boolean;ownItemAllowed?:boolean;sourceCodes?:string[]};
export type Page<T>={items:T[];total:number;hasMore:boolean;nextCursor:string|null;counts?:{byGroup?:Record<string,number>;byState?:Record<string,number>}};
export type Query=Record<string,string|number|undefined>;
type Read=<T>(path:string,query:Query)=>Promise<{ok:true;data:T}|Failure>;
const viaProxy:Read=(path,query)=>call("GET",path,{query});

/** The name in the reader's language: the French one when the hospital recorded it. The lines of a bill also carry their English name (descriptionEn). */
export const itemName=(r:{description?:string|null;descriptionEn?:string|null;descriptionFr?:string|null},lang:string)=>(lang==="fr"?r.descriptionFr:r.descriptionEn)?.trim()||r.description||"";

/** Every row of a paged list, 200 at a time. All of it or the failure: a list that stopped part-way is never returned as if it were whole. */
export async function everyPage<T>(path:string,query:Query={},read:Read=viaProxy):Promise<{ok:true;items:T[]}|Failure>{
 const items:T[]=[];const seen=new Set<string>();let after:string|undefined;
 for(;;){
  const r=await read<Page<T>>(path,{...query,limit:200,after});
  if(!r.ok)return r;
  items.push(...r.data.items);
  if(!r.data.hasMore)return {ok:true,items};
  const next=r.data.nextCursor;
  // More rows without a new cursor would read the same page for ever.
  if(!next||seen.has(next))return {ok:false,kind:"unavailable",status:502,code:"list_incomplete"};
  seen.add(next);after=next;
 }
}
/** Is this price in use, or approved to start? Approving a new price gives the old one an end and leaves its stored state ACTIVE, so the end is read too. */
export const priceStands=(r:{status:string;effectiveUntil?:string|null},now:number=Date.now()):boolean=>r.status==="ACTIVE"&&!(r.effectiveUntil&&Date.parse(r.effectiveUntil)<=now);
