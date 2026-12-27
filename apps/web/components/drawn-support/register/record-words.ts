/** The words the page of a vehicle or an insurer uses for the records of the other registers: the same as on those registers. */
import {amountText} from "../../../lib/currency-words";
import {readShellLang} from "../../../lib/app-shell/lang-sync";
import {facilityDayOf} from "../../../lib/facility-profile";
import {specOf} from "./spec-lookup";
import type {Bi} from "./types";

/** A state in the words of its own register. */
export const stateWords=(screen:string,st:string):Bi=>specOf(screen)?.spec.states[st]?.l??{en:"",fr:""};
/** A chosen answer in the words of its register ("Full", "Plein"); anything typed stays as it was written. */
export const answerWords=(screen:string,field:string,value:string):string|Bi=>{
 const same=(a:string)=>a.trim().toLowerCase()===value.trim().toLowerCase();
 return specOf(screen)?.screen.f.find(f=>f.k===field)?.o?.find(o=>same(o.v)||same(o.l.en))?.l??value;
};
/** A stored amount with its currency, as the cash desk writes it, in the reader's language. */
export const moneyText=(minor:unknown,currency:unknown):string=>typeof currency==="string"&&minor!=null?amountText(minor,currency.trim(),readShellLang()==="fr"?"fr":"en"):"";
/** The day of an instant at the hospital, as day/month/year. */
export const facilityDayText=(at:string):string=>{const d=/^\d{4}-\d{2}-\d{2}$/.test(at)?at:facilityDayOf(at)??at.slice(0,10);return d.split("-").reverse().join("/");};
