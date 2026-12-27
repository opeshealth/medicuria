/** What is usable of a whole medicine, written on each of its batches: the reorder level is set for the medicine, never for one batch. */
import {isExpired} from "./expired-stock.mjs";
type Row=Record<string,unknown>;
const text=(v:unknown)=>v==null?"":String(v);
const medicineOf=(b:Row)=>text((Array.isArray(b.medicineCodes)?b.medicineCodes[0]:"")||b.productCode).toUpperCase();
const unitOf=(b:Row)=>medicineOf(b)+"|"+text(b.unit).toUpperCase();
/** Expired (its last day included), held and recalled batches cannot be given, so they do not count. today is the hospital's day, YYYY-MM-DD. Tablets and
 * boxes are never added together: the total is the medicine's in the unit of the batch, and medicineAnyLeft says whether any unit has something left. */
export function withMedicineTotals<T extends Row>(rows:readonly T[],today:string):(T&{medicineAvailable:number;medicineAnyLeft:boolean})[]{
 const total=new Map<string,number>(),left=new Set<string>();
 for(const b of rows){
  const usable=(text(b.status)||"ACTIVE").toUpperCase()==="ACTIVE"&&!isExpired(b,today),n=usable?Number(text(b.available))||0:0;
  total.set(unitOf(b),(total.get(unitOf(b))??0)+n);
  if(n>0)left.add(medicineOf(b));
 }
 return rows.map(b=>({...b,medicineAvailable:total.get(unitOf(b))??0,medicineAnyLeft:left.has(medicineOf(b))}));
}
