import {useSyncExternalStore} from "react";
import {formatMinor} from "./billing-and-cashier/format.ts";

/**
 * One way to write an amount in the stores and purchasing pages, the same as at the cash desk: "5 000 FCFA". The digits come from the shared money
 * formatter; the name of the currency is the hospital's setting (M19 currency_display_names), read once for the page. Until it is read, or when it
 * cannot be, the ISO code is shown: no name is assumed here.
 */
type Name={code:string;en:string;fr:string};
const NONE:readonly Name[]=[];
let names:readonly Name[]=NONE,asked=false;
const listeners=new Set<()=>void>();
/** Keeps the names the service answered; anything that is not a full entry is left out. */
export function takeCurrencyNames(answer:unknown):void{
 const items=(answer as {items?:unknown}|null)?.items;
 if(!Array.isArray(items))return;
 names=items.filter((n):n is Name=>!!n&&typeof n.code==="string"&&typeof n.en==="string"&&typeof n.fr==="string");
 listeners.forEach(f=>f());
}
/** Its own small read: the settings code would otherwise be loaded with every list and home page that writes an amount. */
async function readNames():Promise<unknown>{
 const r=await fetch("/api/operations/proxy/M22/stores/office/currency-names",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
 if(!r.ok)throw Error("currency_names_not_read");
 return r.json();
}
const subscribe=(f:()=>void)=>{
 listeners.add(f);
 // A failed read is asked again by the next page that shows money.
 if(!asked){asked=true;void readNames().then(takeCurrencyNames).catch(()=>{asked=false;});}
 return()=>{listeners.delete(f);};
};
/** A page that writes amounts calls this once: it is drawn again when the names arrive. */
export function useCurrencyNames():void{useSyncExternalStore(subscribe,()=>names,()=>NONE);}

/** The decimals of a currency (ISO 4217); none for a code nobody knows. */
export function currencyDigits(code:string):number{
 try{return new Intl.NumberFormat("en",{style:"currency",currency:code}).resolvedOptions().maximumFractionDigits??0;}catch{return 0;}
}
/** A stored amount (smallest unit) in words; without a currency only the figure, never a guessed code. "—" when there is no amount. */
export function amountText(minor:unknown,currency:unknown,lang:"en"|"fr"):string{
 const n=typeof minor==="number"?minor:typeof minor==="string"&&minor.trim()!==""?Number(minor):NaN;
 if(!Number.isFinite(n))return "—";
 const code=typeof currency==="string"?currency.trim():"",known=/^[A-Z]{3}$/.test(code),entry=names.find(x=>x.code===code);
 return formatMinor(Math.round(n),known?currencyDigits(code):0,entry?entry[lang]:code,lang);
}
