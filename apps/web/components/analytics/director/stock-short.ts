/**
 * What is short in the central store and in the pharmacy, for the director's home and daily report. The ward cupboards are counted apart (par levels):
 * three stocks, three figures, never one mixed total. A list that did not come to its last page is "failed", one that this job does not open or that is
 * not in use is "unread": neither is ever zero.
 */
import {useEffect,useState} from "react";
import {readAllPages} from "../../../lib/pharmacy/formulary-pages.mjs";
import {medicineRows,type Entry} from "../../../lib/pharmacy/medicine-list";
import {fetchTwice} from "../../../lib/read-again.mjs";
import type {DRow} from "./shared";

/** null: still being read. */
export type Short=number|null|"unread"|"failed";
/** Items of the store at or below their reorder point, as the store's own reorder page judges them. */
export const storesShort=(rows:DRow[]):number=>rows.filter(r=>r.belowReorderPoint===true).length;
/** Medicines at or below their approved level, worked out as on the pharmacy's own list. formulary: every version; only the ones in force are medicines. */
export function medicinesShort(formulary:DRow[],stock:DRow[],references:DRow[],today:string):number{
 const entries:Entry[]=formulary.filter(e=>e.status==="APPROVED").map(e=>({id:String(e.id),code:String(e.productCode??""),name:String(e.productDisplayEn??e.productCode??""),form:""}));
 return medicineRows({entries,batches:stock,references,prices:null,today,expiresSoon:()=>false/* only "low" is counted here */,nameOf:c=>c}).filter(m=>m.low).length;
}
async function get(url:string,signal:AbortSignal):Promise<unknown>{
 const r=await fetchTwice(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal});
 if(r.status!==200||r.body===null)throw new Error([401,403,404].includes(r.status)?"unread":"failed");
 return r.body;
}
const rowsOf=(b:unknown):DRow[]=>{if(!Array.isArray(b))throw new Error("failed");return b as DRow[];};
const PAGE=200,MOST=5000;
async function storeCount(signal:AbortSignal):Promise<number>{
 const rows:DRow[]=[];
 for(let at=0;;at+=PAGE){
  const page=rowsOf(await get("/api/operations/proxy/M22/stores/reports/reorder?limit="+PAGE+(at?"&offset="+at:""),signal));rows.push(...page);
  if(page.length<PAGE)return storesShort(rows);
  if(rows.length>=MOST)throw new Error("failed");
 }
}
async function medicineCount(signal:AbortSignal,today:string):Promise<number>{
 const [stock,refs,book]=await Promise.all([get("/api/pharmacy/proxy/stock",signal),get("/api/pharmacy/proxy/medicine-reference/active",signal),
  readAllPages<DRow>(async p=>await get("/api/content/proxy/formulary?size=100&page="+p,signal) as {items?:DRow[];total?:number},{maxPages:400})]);
 if(!book.complete)throw new Error("failed");
 return medicinesShort(book.items,rowsOf(stock),rowsOf((refs as {references?:unknown}|null)?.references),today);
}
/** may: what this person's job opens. A list outside it is not asked for and is said to be not read. */
export function useStockShort(on:boolean,may:{stores:boolean;medicines:boolean},today:string|null,tick:number):{stores:Short;medicines:Short}{
 const [v,setV]=useState<{stores:Short;medicines:Short}>({stores:null,medicines:null});
 useEffect(()=>{
  if(!on||!today)return;
  const c=new AbortController(),put=(k:"stores"|"medicines",read:Promise<number>|null)=>{
   if(!read){setV(x=>({...x,[k]:"unread"}));return;}
   void read.then(n=>{if(!c.signal.aborted)setV(x=>({...x,[k]:n}));},(e:unknown)=>{if(!c.signal.aborted)setV(x=>({...x,[k]:e instanceof Error&&e.message==="unread"?"unread":"failed"}));});};
  put("stores",may.stores?storeCount(c.signal):null);put("medicines",may.medicines?medicineCount(c.signal,today):null);
  return()=>c.abort();
 },[on,today,tick,may.stores,may.medicines]);
 return v;
}
