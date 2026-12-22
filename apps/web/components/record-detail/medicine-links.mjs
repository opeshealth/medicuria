/**
 * Pure helpers for the medicine and prescription pages: how a prescription names its medicine, which pharmacy stock rows belong
 * to a medicine, and which next steps a prescription offers. Nothing here invents clinical content; every value comes from a service.
 */
const UUID="[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}";
const ENTRY=new RegExp("^urn:medicuria:m30:formulary-entry/("+UUID+")/_version/([1-9][0-9]{0,8})$","i");

/** The formulary entry a prescription was written against, from its medicationReference.reference, or null. */
export function formularyEntryOf(reference){
 const m=typeof reference==="string"?ENTRY.exec(reference.trim()):null;
 return m?{id:m[1].toLowerCase(),version:Number(m[2])}:null;
}

const DECIMAL=/^-?\d+(\.\d+)?$/;
/** Adds decimal strings exactly (no floating point), keeping the longest scale and dropping trailing zeros. */
export function addDecimals(values){
 let scale=0;
 const clean=values.map(v=>String(v??"").trim()).filter(v=>DECIMAL.test(v));
 for(const v of clean)scale=Math.max(scale,(v.split(".")[1]??"").length);
 let total=0n;
 for(const v of clean){
  const negative=v.startsWith("-"),[whole,fraction=""]=v.replace("-","").split(".");
  const n=BigInt(whole+fraction.padEnd(scale,"0"));
  total+=negative?-n:n;
 }
 const negative=total<0n,digits=(negative?-total:total).toString().padStart(scale+1,"0");
 const whole=digits.slice(0,digits.length-scale),fraction=scale?digits.slice(-scale).replace(/0+$/,""):"";
 return (negative?"-":"")+whole+(fraction?"."+fraction:"");
}

/**
 * The pharmacy's stock rows (batches with their balance) for one product code, soonest expiry first, and the quantity usable now
 * per unit. A row matches on its product code (the pharmacy stores codes in capitals). Only an ACTIVE batch that has not expired
 * by `today` (YYYY-MM-DD) and has a balance counts towards the total; quarantined, recalled and expired batches are listed, not counted.
 */
export function stockForProduct(rows,productCode,today){
 const code=typeof productCode==="string"?productCode.trim().toUpperCase():"";
 if(!code||!Array.isArray(rows))return {batches:[],totals:[]};
 const batches=rows.filter(r=>r&&typeof r==="object"&&String(r.productCode??"").toUpperCase()===code)
  .sort((a,b)=>String(a.expiryDate??"9999").localeCompare(String(b.expiryDate??"9999")));
 const byUnit=new Map();
 for(const b of batches){
  if(!usableBatch(b,today)||b.available==null)continue;
  const unit=String(b.unit??"");
  byUnit.set(unit,[...(byUnit.get(unit)??[]),b.available]);
 }
 return {batches,totals:[...byUnit].map(([unit,values])=>({unit,available:addDecimals(values)}))};
}
/** True for an ACTIVE batch whose expiry date is today or later. */
/** Usable as the pharmacy service counts it: active, and its expiry is after today (on the last day itself the service gives nothing of it). */
export function usableBatch(b,today){
 const expiry=String(b?.expiryDate??"");
 return String(b?.status??"")==="ACTIVE"&&(!today||!/^\d{4}-\d{2}-\d{2}$/.test(expiry)||expiry>today);
}

/**
 * Next steps a prescription offers, by its status: each is a task screen that already does the work under the service's own checks.
 * `allowed` is the list of addresses the person's role menu offers; when it is empty (no shell) every step is offered and the
 * service still decides.
 */
export function prescriptionSteps(status,paths,allowed=[]){
 const s=String(status??"").toUpperCase();
 const steps=[];
 if(s==="DRAFT")steps.push("review");
 if(s==="AUTHORIZED")steps.push("dispense");
 if(s==="AUTHORIZED"||s==="HELD")steps.push("change");
 return steps.filter(k=>paths[k]&&(!allowed.length||allowed.includes(paths[k])));
}

/** A calendar date (YYYY-MM-DD, such as an expiry date) in the hospital's date format, without a time; anything else as given. */
export function showDay(value,dateFormat){
 const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(value??""));
 if(!m)return String(value??"");
 const [,y,mo,d]=m;
 return dateFormat==="MM/DD/YYYY"?mo+"/"+d+"/"+y:dateFormat==="YYYY-MM-DD"?y+"-"+mo+"-"+d:d+"/"+mo+"/"+y;
}
