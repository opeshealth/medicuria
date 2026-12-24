/** What is usable of a whole medicine, written on each of its batches: the reorder level is set for the medicine, never for one batch. */
type Row=Record<string,unknown>;
const text=(v:unknown)=>v==null?"":String(v);
const medicineOf=(b:Row)=>text((Array.isArray(b.medicineCodes)?b.medicineCodes[0]:"")||b.productCode).toUpperCase();
/** Expired, held and recalled batches cannot be given, so they do not count. today is the hospital's day, YYYY-MM-DD. */
export function withMedicineTotals<T extends Row>(rows:readonly T[],today:string):(T&{medicineAvailable:number})[]{
 const total=new Map<string,number>();
 for(const b of rows){
  const usable=(text(b.status)||"ACTIVE").toUpperCase()==="ACTIVE"&&(!text(b.expiryDate)||text(b.expiryDate).slice(0,10)>=today);
  total.set(medicineOf(b),(total.get(medicineOf(b))??0)+(usable?Number(text(b.available))||0:0));
 }
 return rows.map(b=>({...b,medicineAvailable:total.get(medicineOf(b))??0}));
}
