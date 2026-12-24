/**
 * Register: services (Service catalogue). New service and New version make a draft; the hospital director puts it in the catalogue.
 */
import {call as billing} from "../../../billing-and-cashier/client";
import {decimalsFor,decimalsFromCurrencyList,toMinor} from "../../../billing-and-cashier/amount";
import {facilityCurrencyCode} from "../../../facility-profile";
import {amountOf} from "../../../list-output";
import {titleIn} from "../../../service-names";
import {optionCode} from "../model.ts";
import type {FieldDef} from "../spec-types.ts";
import {row,plain,s,why5,type Binding,type R} from "./shared";
import {approve,badCode,close,codeFrom,draft,fieldsOf,remember} from "./structure-steps";
import {departmentWord,itemsRead,itemState,FACILITY_WHY,IMPACT,type Item} from "./facility-reads";

/** The fee in the smallest unit of the hospital's currency; null when the currency was not read or the amount does not fit it. Never guessed. */
async function fee(typed:unknown):Promise<R|null>{
 const currency=facilityCurrencyCode();if(!currency)return null;
 const r=await billing<unknown>("GET","config/currencies");if(!r.ok)return null;
 const list=Array.isArray(r.data)?r.data:(r.data as {items?:unknown[]})?.items;
 const amount=toMinor(s(typed),decimalsFor(decimalsFromCurrencyList(list),currency));
 return amount.ok?{amountMinor:amount.minor,currency}:null;
}
const NEW_VALUES:FieldDef[]=[
 {k:"nprice",en:"New fee (empty: the same)",fr:"Nouveau tarif (vide : le même)",type:"number",opts:"",req:false,money:true},
 {k:"nwho",en:"Who can deliver it (empty: the same)",fr:"Qui le réalise (vide : les mêmes)",type:"text",opts:"",req:false}];

export const SERVICES:Binding={
 read:async()=>{const r=await itemsRead();return r.ok?{ok:true,items:r.items.filter(i=>/SERVICE/i.test(i.recordType))}:r;},
 map:(r,ctx)=>{const i=r as unknown as Item;const f=i.fields||{};const name=titleIn(plain(f.title),ctx.lang);
  remember(i.id,{status:i.status,recordType:i.recordType,version:i.version,key:s(f.serviceCode),fields:f});
  return row(i.id,itemState(i.status),{name,dept:departmentWord(plain(f.departmentRef),ctx.lang),who:s(f.deliveredBy),
   price:f.amountMinor==null?"":amountOf(Number(f.amountMinor),s(f.currency),ctx.lang).text},{title:name});},
 why:FACILITY_WHY,
 create:{add:[IMPACT],check:v=>badCode(codeFrom(v.name)),
  run:async v=>{const money=await fee(v.price);if(!money)return {ok:false,code:"fee"};
   return draft("SERVICE",{title:v.name,serviceCode:codeFrom(v.name),departmentRef:optionCode(s(v.dept)),deliveredBy:v.who,...money,changeImpact:v.impact});}},
 acts:{ok:approve,retire:close,
  /* New version: a draft with the same code that names the one it replaces; the service retires that one when the new one is put in force. */
  new:{add:NEW_VALUES,check:why5,run:async(row,v)=>{const f=fieldsOf(row.key);if(!f)return {ok:false,code:"not_found"};
   const money=s(v.nprice).trim()?await fee(v.nprice):{};if(!money)return {ok:false,code:"fee"};
   const same=Object.fromEntries(["title","serviceCode","departmentRef","parentRef","description","deliveredBy","amountMinor","currency"].map(k=>[k,f[k]]));
   return draft("SERVICE",{...same,...money,...(s(v.nwho).trim()?{deliveredBy:v.nwho}:{}),changeImpact:v.why,supersedesRef:row.key});}}}
};
