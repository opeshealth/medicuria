"use client";
/**
 * The one "More" button of a page's heading card. It holds the page's lesser actions and the other pages of the same menu item, so no row of
 * buttons stands above the heading or under the list. One entry alone is shown as a plain button. A page is listed only when the signed-in
 * menu can open it.
 */
import {createContext,useContext,useRef,type ComponentType,type SVGProps} from "react";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {ChevronRight,Ellipsis,PanelsTopLeft} from "lucide-react";
import {screenLabel,screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {useSidebarRoutes} from "../../app-shell/ShellControls";
import s from "./page-more.module.css";

export type MoreItem={key:string;icon?:ComponentType<SVGProps<SVGSVGElement>>;label:string;onClick?:()=>void;href?:string};
/** The task screen that stands behind a drawn page (DrawnFirst): offered first in More. */
export const TaskScreen=createContext<{label:string;open:()=>void}|null>(null);

export function PageMore({items=[],screens=[],lang,always}:{items?:readonly MoreItem[];screens?:readonly string[];lang:"en"|"fr";/** One entry alone also stays under More: the drawing has no such button. */always?:boolean}){
 const sidebar=useSidebarRoutes(),box=useRef<HTMLDetailsElement>(null),task=useContext(TaskScreen),here=usePathname();
 const pages=screens.flatMap((id):MoreItem[]=>{try{const href=screenPath(id);return sidebar.includes(href)?[{key:id,label:screenLabel(id,lang),href}]:[];}catch{return [];}});
 // The screen of this very address is the drawn page itself, so its link would lead nowhere: the task entry takes its place.
 const all:MoreItem[]=[...items,...(task?[{key:"task-screen",icon:PanelsTopLeft,label:task.label,onClick:task.open}]:[]),...pages.filter(x=>x.href!==here)];
 const close=()=>{if(box.current)box.current.open=false;};
 const entry=({key,icon:I=ChevronRight,label,onClick,href}:MoreItem,cls:string)=>href
  ?<Link key={key} className={cls} href={href} prefetch={false} onClick={close}><I aria-hidden="true"/>{label}</Link>
  :<button key={key} type="button" className={cls} onClick={()=>{close();onClick?.();}}><I aria-hidden="true"/>{label}</button>;
 if(!all.length)return null;
 if(all.length===1&&!always)return entry(all[0],s.button);
 // Escape closes it and gives the focus back to the button; leaving it with the mouse or the keyboard closes it too.
 return <details ref={box} className={s.box} data-page-more=""
  onKeyDown={e=>{if(e.key==="Escape"&&box.current?.open){e.stopPropagation();close();box.current.querySelector("summary")?.focus();}}}
  onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget as Node))close();}}>
  <summary className={s.button}><Ellipsis aria-hidden="true"/>{lang==="fr"?"Plus":"More"}</summary>
  <ul className={s.list}>{all.map(item=><li key={item.key}>{entry(item,s.item)}</li>)}</ul>
 </details>;
}
