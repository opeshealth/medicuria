/**
 * Reads of the stock and buying lists. A hospital has about 850 items and one call answers at most 200 rows, so a list is read page after
 * page until the last one. Records that only grow (ledger, audit trail) give their latest page; older rows are found by the search,
 * which the service does over the whole list. The same address asked twice at the same moment is one call.
 */
import {call,OperationsError} from "../../lib/facility-configuration/api";
import {listRequests,type StockRequestSummary} from "../../lib/stock-requests/api";
export type ListRow=Record<string,unknown>;
/** more = rows exist beyond those given. */
export type ListRead={rows:ListRow[];more:boolean};
export const LIST_PAGE=200;
const MOST=5000,TOGETHER=4;
const PAGED=/^(?:M22\/stores\/(?:office\/(?:items-overview|stores-bins|ledger|batch-reconciliation|transfers|held-batches|counts|controlled|audit|par-levels|disposals)|reports\/(?:reorder|expiry)|adjustments|issued-lines)|M21\/procurement\/office\/(?:requisitions|orders|suppliers|invoices|receipts))$/;
const GROWING=/\/(?:ledger|audit)$/;
const under=new Map<string,Promise<unknown>>();
/** One call for everybody who asks for this address while it is on its way. */
export function askOnce<T>(path:string):Promise<T>{
 const now=under.get(path);if(now)return now as Promise<T>;
 const asked=call<T>(path).finally(()=>{under.delete(path);});
 under.set(path,asked);return asked;
}
export const isPaged=(path:string)=>PAGED.test(path.split("?")[0]);
/** The rows of a list; a small limit (a card with five lines) is kept as asked, a list that is not read by page is asked as written. */
export async function readList(path:string,q=""):Promise<ListRead>{
 const [address,query=""]=path.split("?");const keys=new URLSearchParams(query);const asked=Number(keys.get("limit")||0);
 if(!PAGED.test(address)||(asked>0&&asked<100)){const r=await askOnce<unknown>(path);
  // Some reads answer {items,total} instead of the bare rows.
  const boxed=(r as {items?:unknown;total?:unknown}|null),rows=Array.isArray(r)?r as ListRow[]:Array.isArray(boxed?.items)?boxed.items as ListRow[]:[];
  return {rows,more:!Array.isArray(r)&&typeof boxed?.total==="number"?boxed.total>rows.length:asked>=100&&rows.length>=asked};}
 keys.set("limit",String(LIST_PAGE));const words=q.trim().slice(0,80);if(words)keys.set("q",words);
 const page=async(offset:number)=>{const k=new URLSearchParams(keys);if(offset)k.set("offset",String(offset));const r=await askOnce<unknown>(address+"?"+k);return Array.isArray(r)?r as ListRow[]:[];};
 const rows=await page(0);let full=rows.length>=LIST_PAGE;
 if(GROWING.test(address))return {rows,more:full};
 while(full&&rows.length<MOST){
  const next=await Promise.all(Array.from({length:TOGETHER},(_,i)=>page(rows.length+i*LIST_PAGE)));
  for(const p of next){rows.push(...p);full=p.length>=LIST_PAGE;if(!full)break;}
 }
 return {rows,more:full};
}
/** Why a list gave nothing: not in the person's job, or the service did not answer. */
export type Unread="denied"|"failed";
export type Asked<T>={value:T;why?:undefined}|{value:null;why:Unread};
/** A read that never throws; a refusal is told apart from a service that did not answer. */
export async function ask<T>(read:Promise<T>):Promise<Asked<T>>{
 try{return {value:await read};}catch(e){return {value:null,why:e instanceof OperationsError&&e.status===403?"denied":"failed"};}
}
/**
 * Several lists for one queue. A list this job may not read is left out, and one that did not answer is told apart (part), so the rest is still shown.
 * Only when no list answered is there nothing to show.
 */
export async function askTogether(paths:string[]):Promise<Asked<ListRow[]>&{part?:boolean}>{
 const got=await Promise.all(paths.map(p=>ask(listRows(p)))),read=got.filter(a=>a.value!==null);
 if(!read.length)return {value:null,why:got.some(a=>a.why==="failed")?"failed":"denied"};
 return {value:read.flatMap(a=>a.value as ListRow[]),part:got.some(a=>a.why==="failed")};
}
/** What a card says while it waits and when it has nothing to show. */
export function unreadWords(why:Unread|null,fr:boolean):string{
 if(why===null)return fr?"Chargement…":"Loading…";
 if(why==="denied")return fr?"Votre fonction ne donne pas accès à ces chiffres.":"Your job does not include these figures.";
 return fr?"Ceci n’a pas pu être lu. Cela ne signifie pas que c’est vide.":"This could not be read. This does not mean it is empty.";
}
const lists=new Map<string,Promise<StockRequestSummary[]>>();
/** The department requests, asked once for everybody on the page. */
export function requestsOnce(scope:"mine"|"queue"):Promise<StockRequestSummary[]>{
 const now=lists.get(scope);if(now)return now;
 const asked=listRequests({scope}).finally(()=>{lists.delete(scope);});lists.set(scope,asked);return asked;
}
export const listRows=async(path:string,q="")=>(await readList(path,q)).rows;
/** Room kept for a chart while its figures are on their way (the drawn ring is 160px high), so the page does not jump. */
export const HOME_WAIT={minBlockSize:"10rem"} as const;
