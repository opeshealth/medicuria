"use client";
import {useEffect,useSyncExternalStore} from "react";
import {facilityZone,showTime} from "../facility-profile";
import {imaging} from "./client";
import {departmentDateTime} from "./date-format";

/** The imaging settings a screen follows: whether a scan names its machine, and the department's date format. The service enforces the first. */
type DepartmentSettings={machineRequired:boolean;dateLocale:string};
const DEFAULTS:DepartmentSettings={machineRequired:false,dateLocale:""};
let current=DEFAULTS,reading:Promise<void>|null=null;
const listeners=new Set<()=>void>();
/** Taken from a settings answer; a value an older service does not send keeps its default. */
export function adoptImagingSettings(answer:{machineRequired?:unknown;dateLocale?:unknown}|null|undefined):void{
 const next={machineRequired:answer?.machineRequired===true,dateLocale:typeof answer?.dateLocale==="string"?answer.dateLocale:""};
 if(next.machineRequired===current.machineRequired&&next.dateLocale===current.dateLocale)return;
 current=next;listeners.forEach(f=>f());
}
/** One read for the page; a failed one is tried again by the next screen. */
function load():void{
 reading??=imaging<Partial<DepartmentSettings>>("GET","settings").then(r=>{if(r.ok)adoptImagingSettings(r.data);else reading=null;});
}
const subscribe=(f:()=>void)=>{listeners.add(f);return ()=>{listeners.delete(f);};};
/** A screen that shows dates calls it once, so it renders again when the settings arrive. */
export function useImagingSettings():DepartmentSettings{
 useEffect(load,[]);
 return useSyncExternalStore(subscribe,()=>current,()=>DEFAULTS);
}
/** Date and time on imaging screens: the department's format when it chose one, else the hospital's. */
export const imagingTime=(value:string|number|Date):string=>departmentDateTime(value,current.dateLocale,facilityZone())??showTime(value);
