"use client";
import {useState,type ReactNode} from "react";
import type {LucideIcon} from "lucide-react";
import nc from "./nurse-not-connected.module.css";

/** Owner order 14 Dec 2026: every drawn nurse control is on. Where no hospital service stands behind it yet, the flow runs on screen
 *  and its last step says so in place; nothing is saved and no record is invented. */
export const NOT_CONNECTED={
 en:"Not connected to the hospital system yet: nothing was saved.",
 fr:"Pas encore relié au système de l'hôpital : rien n'a été enregistré.",
} as const;
export type NcLang="en"|"fr";
export const notConnectedClass=nc.status;

/** A drawn button that is pressable: pressing it shows the not-connected sentence in a polite live region right after it. */
export function NotConnectedButton({lang,label,icon:Icon,className,ariaLabel,statusClass,data,children}:{lang:NcLang;label?:ReactNode;icon?:LucideIcon;
 className:string;ariaLabel?:string;statusClass?:string;data?:string;children?:ReactNode}){
 const [said,setSaid]=useState(false);
 return <>
  <button type="button" className={className} aria-label={ariaLabel} data-not-connected={data??""} onClick={()=>setSaid(true)}>
   {Icon?<Icon aria-hidden="true"/>:null}{label!==undefined?<span>{label}</span>:null}{children}</button>
  <span className={statusClass??nc.status} role="status" aria-live="polite" data-not-connected-status="">{said?NOT_CONNECTED[lang]:""}</span>
 </>;
}
