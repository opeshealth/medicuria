"use client";
import {useEffect,useSyncExternalStore} from "react";
import {NEUTRAL_PROFILE,readFacilityProfile,type Profile} from "./facility-configuration/facility-settings";
import {setFacilityLanguage} from "./app-shell/lang-sync";
import {showDateTime,type DateStyle} from "./facility-format";

// One read of the M29 hospital profile for the whole page. A failed read gives the neutral profile and is tried again by the next screen.
let current:Profile=NEUTRAL_PROFILE;
let reading:Promise<void>|null=null;
const listeners=new Set<()=>void>();
function load():void{
 reading??=readFacilityProfile().then(p=>{
  if(p===NEUTRAL_PROFILE)reading=null;
  current=p;
  if(p.configured)setFacilityLanguage(p.values.defaultLanguage);
  listeners.forEach(f=>f());
 });
}
const subscribe=(f:()=>void)=>{listeners.add(f);return ()=>{listeners.delete(f);};};
/** The profile of the signed-in facility. A screen that shows dates calls it once, so it renders again when the profile arrives. */
export function useFacilityProfile():Profile{
 useEffect(load,[]);
 return useSyncExternalStore(subscribe,()=>current,()=>NEUTRAL_PROFILE);
}
/** Date and time in the hospital's format and time zone. */
export function showTime(value:string|number|Date,style:DateStyle={}):string{return showDateTime(value,current.values,style,current.timeZone);}
