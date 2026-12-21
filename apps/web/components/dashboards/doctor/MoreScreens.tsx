"use client";
/** The drawn "Other … screens" of the Orders and Results pages: this page's own extra buttons first, then the other pages the signed-in menu can open. */
import Link from "next/link";
import {ChevronRight} from "lucide-react";
import {screenLabel,screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {useSidebarRoutes} from "../../app-shell/ShellControls";
import type {Icon} from "./drawn/Kit";
import {drawnMore} from "./DrawnMore";

export type ExtraButton={key:string;icon:Icon;label:string;onClick?:()=>void;href?:string};
export function MoreScreens({label,ids,extras,lang}:{label:string;ids:readonly string[];extras:readonly ExtraButton[];lang:"en"|"fr"}){
 const sidebar=useSidebarRoutes();
 const open=ids.filter(id=>{try{return sidebar.includes(screenPath(id));}catch{return false;}});
 if(!open.length&&!extras.length)return null;
 return <nav className={drawnMore.other} aria-label={label} data-drawn-other="">
  <small>{label}</small>
  <ul>
   {extras.map(({key,icon:I,label:words,onClick,href})=><li key={key}>{href?<Link className={drawnMore.otherLink} href={href} prefetch={false}><I aria-hidden="true"/>{words}</Link>
    :<button type="button" className={drawnMore.otherLink} onClick={onClick}><I aria-hidden="true"/>{words}</button>}</li>)}
   {open.map(id=><li key={id}><Link className={drawnMore.otherLink} href={screenPath(id)} prefetch={false}><ChevronRight aria-hidden="true"/>{screenLabel(id,lang)}</Link></li>)}
  </ul>
 </nav>;
}
