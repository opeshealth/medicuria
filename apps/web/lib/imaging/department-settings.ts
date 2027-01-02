"use client";
import {useEffect,useSyncExternalStore} from "react";
import {facilityZone,showTime} from "../facility-profile";
import type {DateStyle} from "../facility-format";
import {imaging} from "./client";
import {departmentDateTime} from "./date-format";

/** The imaging settings a screen follows: whether a scan names its machine, whether a radiologist accepts each order first, whether patients come without an appointment, whether the sonographer writes ultrasound reports, and the department's date format. The service enforces all but the last. */
type DepartmentSettings={machineRequired:boolean;vettingRequired:boolean;imagingWalkIn:boolean;sonographerPreliminaryReports:boolean;/** An implant or metal is cleared for an MRI with a note (V1694). */mriImplantNoteRequired:boolean;dateLocale:string};
const DEFAULTS:DepartmentSettings={machineRequired:false,vettingRequired:false,imagingWalkIn:true,sonographerPreliminaryReports:true,mriImplantNoteRequired:true,dateLocale:""};
/** A changed setting reaches an open browser within a minute. */
const FRESH_MS=60_000;
let current=DEFAULTS,reading:Promise<void>|null=null,readAt=0;
const listeners=new Set<()=>void>();
/** Taken from a settings answer; a value an older service does not send keeps its default. */
export function adoptImagingSettings(answer:{machineRequired?:unknown;vettingRequired?:unknown;imagingWalkIn?:unknown;sonographerPreliminaryReports?:unknown;mriImplantNoteRequired?:unknown;dateLocale?:unknown}|null|undefined):void{
 const next={machineRequired:answer?.machineRequired===true,vettingRequired:answer?.vettingRequired===true,imagingWalkIn:answer?.imagingWalkIn!==false,sonographerPreliminaryReports:answer?.sonographerPreliminaryReports!==false,mriImplantNoteRequired:answer?.mriImplantNoteRequired!==false,dateLocale:typeof answer?.dateLocale==="string"?answer.dateLocale:""};
 if((Object.keys(next) as (keyof DepartmentSettings)[]).every(k=>next[k]===current[k]))return;
 current=next;listeners.forEach(f=>f());
}
/** One read at a time, at most one a minute; a failed one keeps the last known values and is tried again by the next screen. */
function load():void{
 if(reading||readAt&&Date.now()-readAt<FRESH_MS)return;
 reading=imaging<Partial<DepartmentSettings>>("GET","settings").then(r=>{if(r.ok){adoptImagingSettings(r.data);readAt=Date.now();}}).finally(()=>{reading=null;});
}
const subscribe=(f:()=>void)=>{listeners.add(f);return ()=>{listeners.delete(f);};};
/** A screen that shows dates calls it once, so it renders again when the settings arrive. */
export function useImagingSettings():DepartmentSettings{
 useEffect(()=>{load();const again=setInterval(load,FRESH_MS);return()=>clearInterval(again);},[]);
 return useSyncExternalStore(subscribe,()=>current,()=>DEFAULTS);
}
/** Date and time on imaging screens: the department's format when it chose one, else the hospital's. A list leaves the name of the time zone out (style.noZone). */
export const imagingTime=(value:string|number|Date,style?:DateStyle):string=>departmentDateTime(value,current.dateLocale,facilityZone())??showTime(value,style);
