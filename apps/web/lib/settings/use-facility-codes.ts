"use client";
import {useEffect,useState} from "react";
import {codesFrom,readSettings,type SettingsView} from "./client";

/** Pick-list options of the hospital. `shown` gives the hospital's own label, or the label the screen already had. */
export function useFacilityCodes(base:string,key:string,present:readonly string[],lang:"en"|"fr",known:(code:string)=>string):{code:string;label:string}[]{
 const [view,setView]=useState<SettingsView|null>(null);
 useEffect(()=>{
  let live=true;
  void readSettings(base).then(r=>{if(live&&r.ok)setView(r.view);});
  return ()=>{live=false;};
 },[base]);
 return codesFrom(view,key,present).map(x=>({code:x.code,label:(lang==="fr"?x.fr:x.en)??known(x.code)}));
}
/** The chosen code, or the first one when the hospital removed the code the form started with. */
export function pickCode(list:{code:string}[],chosen:string):string{return list.some(x=>x.code===chosen)?chosen:list[0].code;}
/** A number setting of the hospital as a form suggestion, or null until it is read. */
export function useFacilityNumber(base:string,key:string):number|null{
 const [value,setValue]=useState<number|null>(null);
 useEffect(()=>{
  let live=true;
  void readSettings(base).then(r=>{const v=r.ok?r.view.settings.find(x=>x.key===key)?.value:null;if(live&&typeof v==="number")setValue(v);});
  return ()=>{live=false;};
 },[base,key]);
 return value;
}
