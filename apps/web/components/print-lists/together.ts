/** Several printable lists read one after the other for one print. A list that cannot be read keeps its place on the cover with the reason; it never stops the others. */
import {facilityToday,showTime} from "../../lib/facility-profile.ts";
import {currencyNamesNow,takeBillingSettings,takeCurrencyNames} from "../../lib/currency-words.ts";
import {ListReadError,readExtra,type ReadProblem} from "./read.ts";
import type {Part} from "./paper.ts";
import type {Lang,PrintList} from "./types.ts";

export const READ_PROBLEMS:Record<Lang,Record<ReadProblem,string>>={
 en:{unauthorized:"Your sign-in has ended. Sign in again.",forbidden:"Your job may not see this list. Ask the administrator if you need it.",off:"This part of the system is not switched on.",offline:"There is no connection. Try again when it is back.",unavailable:"The list could not be read completely, so nothing is shown. Try again."},
 fr:{unauthorized:"Votre session est terminée. Connectez-vous à nouveau.",forbidden:"Votre poste ne peut pas voir cette liste. Demandez à l’administrateur si vous en avez besoin.",off:"Cette partie du système n’est pas activée.",offline:"Pas de connexion. Réessayez quand elle revient.",unavailable:"La liste n’a pas pu être lue en entier : rien n’est affiché. Réessayez."}};
/** The same reasons, short, for the cover of a print of several lists. */
const WHY:Record<Lang,Record<ReadProblem,string>>={
 en:{unauthorized:"The sign-in had ended.",forbidden:"The job of the person who printed may not see it.",off:"This part of the system is not switched on.",offline:"There was no connection.",unavailable:"It could not be read completely."},
 fr:{unauthorized:"La session était terminée.",forbidden:"Le poste de la personne qui a imprimé ne peut pas la voir.",off:"Cette partie du système n’est pas activée.",offline:"Il n’y avait pas de connexion.",unavailable:"Elle n’a pas pu être lue en entier."}};
export const problemOf=(e:unknown):ReadProblem=>e instanceof ListReadError?e.kind:"unavailable";

/** MED-20261223-0915-07: the list, the hospital's day, the time and the second it was printed. */
export function referenceOf(prefix:string,at:Date):string{
 const two=(n:number)=>String(n).padStart(2,"0"),day=facilityToday().replace(/-/g,"");
 const clock=showTime(at.toISOString()).match(/(\d{1,2}):(\d{2})/);
 return prefix+"-"+day+"-"+(clock?two(Number(clock[1]))+clock[2]:two(at.getHours())+two(at.getMinutes()))+"-"+two(at.getSeconds());
}
/** The hospital's own names of its currencies (FCFA, not XAF), read once before the lists write their amounts. A job that reads neither address keeps the code. */
export async function readCurrencyNames(signal?:AbortSignal):Promise<void>{
 if(currencyNamesNow().length)return;
 takeCurrencyNames(await readExtra<unknown>("/api/operations/proxy/M22/stores/office/currency-names",signal));
 if(!currencyNamesNow().length)takeBillingSettings(await readExtra<unknown>("/api/billing-and-cashier/proxy/settings",signal));
}
/** The choices of a list printed with others: what the list says itself, else the first of each, today and this month. */
async function choicesOf(def:PrintList,lang:Lang,signal:AbortSignal):Promise<{param:Record<string,string>;named:string[]}>{
 const out:Record<string,string>={},named:string[]=[];
 for(const p of def.params??[]){
  if(p.kind!=="choice"){out[p.key]=p.kind==="month"?facilityToday().slice(0,7):facilityToday();continue;}
  const all=await p.options?.({lang,signal})??[],wanted=def.together?.[p.key];
  const taken=all.find(o=>o.value===wanted)??all[0];out[p.key]=taken?.value??"";
  // One ward, insurer or place out of several: the cover says which one, or the list would pass for the whole hospital.
  if(taken&&all.length>1)named.push(p.label[lang==="fr"?1:0]+(lang==="fr"?" : ":": ")+taken.label);
 }
 return {param:out,named};
}
export type Wanted={def:PrintList;group:string;/** Known before reading: the job has no right, or the module is off. */refused?:"forbidden"|"off"};
export async function readTogether(wanted:Wanted[],{lang,signal,at,onStep}:{lang:Lang;signal:AbortSignal;at:Date;onStep:(n:number,title:string)=>void}):Promise<Part[]>{
 const i=lang==="fr"?1:0,parts:Part[]=[];
 try{await readCurrencyNames(signal);}catch{/* stopped: the loop below ends at once */}
 for(const [n,{def,group,refused}] of wanted.entries()){
  if(signal.aborted)break;
  const base={id:def.id,title:def.title[i],group,reference:referenceOf(def.ref,at),landscape:def.landscape};
  onStep(n+1,base.title);
  if(refused){parts.push({...base,reason:WHY[lang][refused]});continue;}
  try{const {param,named}=await choicesOf(def,lang,signal);parts.push({...base,...(named.length?{choice:named.join(" · ")}:{}),sheet:await def.load({lang,param,signal})});}
  catch(e){if(signal.aborted)break;parts.push({...base,reason:WHY[lang][problemOf(e)]});}
 }
 return parts;
}
