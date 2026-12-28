import {useSyncExternalStore} from "react";
import {takeCurrencyNames,takeBillingSettings,onCurrencyNames,currencyNamesNow,noCurrencyNames} from "./currency-words.ts";
export {takeCurrencyNames,currencyDigits,amountText,currencyNameNow} from "./currency-words.ts";

/** The hospital's currency names for a page that writes amounts; the words themselves are in currency-words.ts. */
let asked=false;
/** Its own small read: the settings code would otherwise be loaded with every list and home page that writes an amount. */
async function readNames():Promise<void>{
 const get=(path:string)=>fetch(path,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
 const r=await get("/api/operations/proxy/M22/stores/office/currency-names");
 if(r.ok)return takeCurrencyNames(await r.json());
 // A job of the billing side does not read the stores: the same names stand in the billing settings.
 const s=r.status===403?await get("/api/billing-and-cashier/proxy/settings"):r;
 if(!s.ok)throw Error("currency_names_not_read");
 takeBillingSettings(await s.json());
}
const subscribe=(f:()=>void)=>{
 const stop=onCurrencyNames(f);
 // A failed read is asked again by the next page that shows money.
 if(!asked){asked=true;void readNames().catch(()=>{asked=false;});}
 return stop;
};
/** A page that writes amounts calls this once: it is drawn again when the names arrive. */
export function useCurrencyNames():unknown{return useSyncExternalStore(subscribe,currencyNamesNow,noCurrencyNames);}
