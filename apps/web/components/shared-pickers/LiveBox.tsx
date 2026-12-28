"use client";
import {useEffect,useState,type CSSProperties,type ReactNode} from "react";
import css from "./pickers.module.css";

/** One entry found: v is what is chosen, l its words, sub a second line (sex, age, record number); wait: its name is still being read, it cannot be chosen yet. */
export type LiveOption={v:string;l:ReactNode;sub?:ReactNode;wait?:boolean};
/**
 * The box of a search while typing, with the entries found directly under it (WAI-ARIA combobox with a list box), for the pages that keep their own
 * search and their own words. The page searches (lib/registry/live-search.ts) and gives the entries; the box only shows them and takes the keys:
 * Down or Up moves, Enter chooses the entry in view (or asks at once when none is), Escape closes the list and nothing around it.
 * id is the box; id+"-found" the list, each entry carrying data-patient-id.
 */
export function LiveBox({id,value,onType,onAsk,options,busy=false,chosen="",onPick,listLabel,label,className,placeholder,disabled,describedBy,maxLength=200,style}:{
 id:string;value:string;/** Every change of the words. */onType:(words:string)=>void;/** Enter with no entry in view: search at once. */onAsk:()=>void;
 options:LiveOption[];busy?:boolean;/** The entry already chosen, marked in the list. */chosen?:string;onPick:(v:string)=>void;
 /** The name of the list ("Patients"). */listLabel:string;/** The name of the box when no <label htmlFor> names it. */label?:string;
 className?:string;placeholder?:string;disabled?:boolean;describedBy?:string;maxLength?:number;/** The place of the box in the row it stands in (a flex row gives it the room left). */style?:CSSProperties}){
 const list=id+"-found";
 const [open,setOpen]=useState(false),[active,setActive]=useState("");
 const shown=open&&!busy&&!disabled&&options.length>0;
 const current=shown&&options.some(o=>o.v===active)?active:"";
 const pick=(v:string)=>{if(options.find(o=>o.v===v)?.wait)return;setOpen(false);setActive("");onPick(v);};
 const move=(step:1|-1)=>{
  if(!options.length)return;
  if(!shown){setOpen(true);return;}
  const at=options.findIndex(o=>o.v===active);
  setActive(options[at<0?(step>0?0:options.length-1):(at+step+options.length)%options.length].v);
 };
 useEffect(()=>{if(active)document.getElementById(id+"-hit-"+active)?.scrollIntoView?.({block:"nearest"});},[active,id]);
 return <span className={css.live} style={style} data-live-box={id}>
  <input id={id} type="text" className={className} role="combobox" aria-autocomplete="list" aria-expanded={shown} aria-controls={list} aria-label={label}
   aria-activedescendant={current?id+"-hit-"+current:undefined} aria-describedby={describedBy} aria-busy={busy||undefined}
   value={value} maxLength={maxLength} autoComplete="off" spellCheck={false} placeholder={placeholder} disabled={disabled} data-live-search=""
   onChange={e=>{setOpen(true);setActive("");onType(e.target.value);}} onFocus={()=>setOpen(true)} onBlur={()=>setOpen(false)}
   onKeyDown={e=>{
    if(e.nativeEvent.isComposing)return;
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){if(options.length){e.preventDefault();move(e.key==="ArrowDown"?1:-1);}}
    else if(e.key==="Enter"){e.preventDefault();if(current)pick(current);else{setOpen(true);onAsk();}}
    else if(e.key==="Escape"&&shown){e.preventDefault();e.stopPropagation();setOpen(false);setActive("");}
   }}/>
  <ul id={list} role="listbox" aria-label={listLabel} className={css.options+" "+css.found} hidden={!shown} data-patients-found="" onMouseDown={e=>e.preventDefault()}>
   {options.map(o=><li key={o.v} id={id+"-hit-"+o.v} role="option" data-patient-id={o.v} data-active={o.v===current?"":undefined}
    aria-selected={o.v===chosen} aria-disabled={o.wait||undefined} onClick={()=>pick(o.v)}><strong>{o.l}</strong>{o.sub!=null&&<span>{o.sub}</span>}</li>)}
  </ul>
 </span>;
}
