import {facilityCurrencyCode,useFacilityProfile} from "./facility-profile.ts";

// The hospital's currency in a label or unit. Drawn specs write the token {currency} (for example "Amount ({currency})"), never a code.
// With no currency in the hospital profile the parenthesised code is dropped, so nothing is guessed. Amounts use the money helpers.
const TOKEN=/\{currency\}/g;
const BRACKETED=/\s*\(\s*\{currency\}\s*\)/g;

export function localiseCurrency(text:string,code:string|null|undefined):string{
 if(!text.includes("{currency}"))return text;
 const c=code?.trim();
 return c?text.replace(TOKEN,c):text.replace(BRACKETED,"").replace(TOKEN,"").trim();
}

const cache=new WeakMap<object,Map<string,unknown>>();
/** The same data with every {currency} token in its strings filled in. Cached per object and code, and unchanged data is returned as is. */
export function localiseDeep<T>(value:T,code:string|null|undefined):T{
 const key=code?.trim()??"";
 if(typeof value==="string")return localiseCurrency(value,key) as T;
 if(value===null||typeof value!=="object")return value;
 const seen=cache.get(value)?.get(key);
 if(seen!==undefined)return seen as T;
 const entries=Object.entries(value).map(([k,v])=>[k,localiseDeep(v,key)] as const);
 const same=entries.every(([k,v])=>v===(value as Record<string,unknown>)[k]);
 const out=same?value:Array.isArray(value)?entries.map(e=>e[1]):Object.fromEntries(entries);
 const per=cache.get(value)??new Map<string,unknown>();
 per.set(key,out);
 cache.set(value,per);
 return out as T;
}

/** The hospital's currency code (null when not set); the screen renders again when the profile arrives. */
export function useCurrencyCode():string|null{return useFacilityProfile().values.defaultCurrency;}
/** The code now, for pure helpers called from a screen that already uses useCurrencyCode(). */
export const currencyCodeNow=facilityCurrencyCode;
