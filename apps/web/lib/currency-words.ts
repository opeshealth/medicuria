import {formatMinor} from "./billing-and-cashier/format.ts";

/**
 * One way to write an amount in the stores and purchasing pages, the same as at the cash desk: "5 000 FCFA". The digits come from the shared money
 * formatter; the name of the currency is the hospital's setting (M19 currency_display_names), read once for the page. Until it is read, or when it
 * cannot be, the ISO code is shown: no name is assumed here.
 * No React here: the printed papers use this file too. The hook for pages is in currency-names.ts.
 */
type Name={code:string;en:string;fr:string};
const NONE:readonly Name[]=[];
let names:readonly Name[]=NONE;
const listeners=new Set<()=>void>();
/** Tells a page when the names arrive; the answer stops it. */
export const onCurrencyNames=(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f);};};
/** The names known now, and none (what the server draws). */
export const currencyNamesNow=()=>names,noCurrencyNames=()=>NONE;
/** Keeps the names the service answered; anything that is not a full entry is left out. */
export function takeCurrencyNames(answer:unknown):void{
 const items=(answer as {items?:unknown}|null)?.items;
 if(!Array.isArray(items))return;
 names=items.filter((n):n is Name=>!!n&&typeof n.code==="string"&&typeof n.en==="string"&&typeof n.fr==="string");
 listeners.forEach(f=>f());
}
/** The decimals of a currency (ISO 4217); none for a code nobody knows. */
export function currencyDigits(code:string):number{
 try{return new Intl.NumberFormat("en",{style:"currency",currency:code}).resolvedOptions().maximumFractionDigits??0;}catch{return 0;}
}
/** The hospital's name of one currency, for a page that writes its amounts itself; the code while the names are not read. */
export const currencyNameNow=(code:string,lang:"en"|"fr"):string=>names.find(x=>x.code===code.trim())?.[lang]??code;
/** The answer of the billing settings (M19), for a job that reads those and not the stores. */
export function takeBillingSettings(answer:unknown):void{
 const list=(answer as {settings?:{key?:string;value?:unknown}[]}|null)?.settings;
 takeCurrencyNames({items:Array.isArray(list)?list.find(x=>x?.key==="currency_display_names")?.value:null});
}
/** A stored amount (smallest unit) in words; without a currency only the figure, never a guessed code. "—" when there is no amount. */
export function amountText(minor:unknown,currency:unknown,lang:"en"|"fr"):string{
 const n=typeof minor==="number"?minor:typeof minor==="string"&&minor.trim()!==""?Number(minor):NaN;
 if(!Number.isFinite(n))return "—";
 const code=typeof currency==="string"?currency.trim():"",known=/^[A-Z]{3}$/.test(code),entry=names.find(x=>x.code===code);
 return formatMinor(Math.round(n),known?currencyDigits(code):0,entry?entry[lang]:code,lang);
}
