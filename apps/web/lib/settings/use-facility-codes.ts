"use client";
import {useEffect,useState} from "react";
import {codesFrom,sharedSettings,type Code,type SettingsView} from "./client";

/** Pick-list options of the hospital. `shown` gives the hospital's own label, or the label the screen already had. */
export function useFacilityCodes(base:string,key:string,present:readonly string[],lang:"en"|"fr",known:(code:string)=>string):{code:string;label:string}[]{
 const [view,setView]=useState<SettingsView|null>(null);
 useEffect(()=>{
  let live=true;
  void sharedSettings(base).then(r=>{if(live&&r.ok)setView(r.view);});
  return ()=>{live=false;};
 },[base]);
 return codesFrom(view,key,present).map(x=>({code:x.code,label:(lang==="fr"?x.fr:x.en)??known(x.code)}));
}
/** Several lists of one module, each with the hospital's words; a list that cannot be read is left out. base null: nothing is asked. */
export function useFacilityLists(base:string|null,lang:"en"|"fr"):Record<string,{code:string;label:string}[]>{
 const [view,setView]=useState<SettingsView|null>(null);
 useEffect(()=>{
  let live=true;setView(null);
  if(base)void sharedSettings(base).then(r=>{if(live&&r.ok)setView(r.view);});
  return ()=>{live=false;};
 },[base]);
 return Object.fromEntries((view?.settings??[]).filter(x=>x.type==="CODES"&&Array.isArray(x.value)).map(x=>[x.key,(x.value as Code[]).map(c=>({code:c.code,label:lang==="fr"?c.fr:c.en}))]));
}
/** The chosen code, or the first one when the hospital removed the code the form started with. */
export function pickCode(list:{code:string}[],chosen:string):string{return list.some(x=>x.code===chosen)?chosen:list[0].code;}
/** A number setting of the hospital as a form suggestion, or null until it is read. */
export function useFacilityNumber(base:string,key:string):number|null{
 const [value,setValue]=useState<number|null>(null);
 useEffect(()=>{
  let live=true;
  void sharedSettings(base).then(r=>{const v=r.ok?r.view.settings.find(x=>x.key===key)?.value:null;if(live&&typeof v==="number")setValue(v);});
  return ()=>{live=false;};
 },[base,key]);
 return value;
}
