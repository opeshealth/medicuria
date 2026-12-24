"use client";
/**
 * "More" of a laboratory page: what the owner's drawing (6-laboratory.html) does not draw, kept one press away so no function is lost. It is the
 * doctor pages' More button (dashboards/doctor/PageMore) without its links to other pages; one entry alone stays behind the button here, because
 * the drawing shows no such button. In the page's heading card (LabHeadMore), or at the end of a row.
 */
import {useRef} from "react";
import {createPortal} from "react-dom";
import {Ellipsis,type LucideIcon} from "lucide-react";
import {useLab} from "../lab-kit";
import {pages as css} from "../lab-classes";
import {useSteps} from "./LabDrawnFrame";
import s from "../../dashboards/doctor/page-more.module.css";

export type LabMoreItem={key:string;icon:LucideIcon;label:string;onClick:()=>void;disabled?:boolean};
/** `of`: what the row is about, said to a screen reader after "More". */
export function LabMore({items,of}:{items:readonly LabMoreItem[];of?:string}){
 const {lang}=useLab(),box=useRef<HTMLDetailsElement>(null);
 const close=()=>{if(box.current)box.current.open=false;};
 if(!items.length)return null;
 // Escape closes it and gives the focus back to the button; leaving it with the mouse or the keyboard closes it too.
 return <details ref={box} className={of?s.box+" "+css.rowMore:s.box} data-page-more=""
  onKeyDown={e=>{if(e.key==="Escape"&&box.current?.open){e.stopPropagation();close();box.current.querySelector("summary")?.focus();}}}
  onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget as Node))close();}}>
  <summary className={s.button}><Ellipsis aria-hidden="true"/>{lang==="fr"?"Plus":"More"}{of&&<span className="visually-hidden"> {of}</span>}</summary>
  <ul className={s.list}>{items.map(({key,icon:Icon,label,onClick,disabled})=><li key={key}><button type="button" className={s.item} disabled={disabled} onClick={()=>{close();onClick();}}><Icon aria-hidden="true"/>{label}</button></li>)}</ul>
 </details>;
}
/** The same button in the page's heading card, which the frame draws. */
export function LabHeadMore({items}:{items:readonly LabMoreItem[]}){
 const {headSlot}=useSteps();
 return headSlot?createPortal(<LabMore items={items}/>,headSlot):null;
}
