// The choices of a setting that another service keeps (wards, kinds of task, message roles), read from the address the register names. Pure, so it is tested without a browser.
import {valueAt} from "./facility-settings.ts";
type Locale="en"|"fr";
/** Where the choices are read, and which part of each entry is stored and shown. */
export type ChoicesFrom={path:string;/** Dotted path of the list in the answer; absent: the answer is the list. */list?:string;/** The field that is stored. */value:string;
 /** The fields that name an entry, joined; French falls back to the English ones. */labelEn?:string[];labelFr?:string[];
 /** Without a name: how the code itself is put into words. */words?:"state"|"role";
 /** Only entries with these values; a missing field counts as false. */only?:Record<string,string|boolean>;
 /** The words of "none chosen"; absent: a choice must be made. */emptyEn?:string;emptyFr?:string};
export type Choice={value:string;label:string};
/** The entries of an answer as choices, each once, or null when the answer is not the list the register describes. An entry without a name keeps its code words. */
export function choicesIn(answer:unknown,from:ChoicesFrom,locale:Locale,word:(code:string)=>string):Choice[]|null{
 const list=from.list?valueAt(answer,from.list):answer;
 if(!Array.isArray(list))return null;
 const names=(locale==="fr"&&from.labelFr)||from.labelEn||[],found=new Map<string,Choice>();
 for(const entry of list as (Record<string,unknown>|null)[]){
  if(!entry||typeof entry!=="object")continue;
  const value=entry[from.value];
  if((typeof value!=="string"&&typeof value!=="number")||value===""||found.has(String(value)))continue;
  if(Object.entries(from.only??{}).some(([k,v])=>(entry[k]??false)!==v))continue;
  const label=[...new Set(names.map(n=>String(entry[n]??"").trim()).filter(Boolean))].join(" · ");
  found.set(String(value),{value:String(value),label:label||word(String(value))});
 }
 return [...found.values()];
}
