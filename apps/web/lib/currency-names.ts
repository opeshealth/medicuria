import {useSyncExternalStore} from "react";
import {takeCurrencyNames,onCurrencyNames,currencyNamesNow,noCurrencyNames} from "./currency-words.ts";
export {takeCurrencyNames,currencyDigits,amountText} from "./currency-words.ts";

/** The hospital's currency names for a page that writes amounts; the words themselves are in currency-words.ts. */
let asked=false;
/** Its own small read: the settings code would otherwise be loaded with every list and home page that writes an amount. */
async function readNames():Promise<unknown>{
 const r=await fetch("/api/operations/proxy/M22/stores/office/currency-names",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
 if(!r.ok)throw Error("currency_names_not_read");
 return r.json();
}
const subscribe=(f:()=>void)=>{
 const stop=onCurrencyNames(f);
 // A failed read is asked again by the next page that shows money.
 if(!asked){asked=true;void readNames().then(takeCurrencyNames).catch(()=>{asked=false;});}
 return stop;
};
/** A page that writes amounts calls this once: it is drawn again when the names arrive. */
export function useCurrencyNames():void{useSyncExternalStore(subscribe,currencyNamesNow,noCurrencyNames);}
