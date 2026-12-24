"use client";
/** Search field with a pick list, used on the one-page consultation (2-doctor.html) for diagnoses, medicines and tests. Presentation only. */
import {useEffect,useId,useRef,useState,type ReactNode} from "react";
import {Check,ChevronDown,Plus,type LucideIcon} from "lucide-react";

/**
 * The drawn search-and-pick field of the consultation page (2-doctor.html `picker`): the search box with its icon, and the list that opens under
 * it. Keyboard: arrows open the list and move, Enter chooses, Escape closes. Focus alone does not
 * open it, so it stays closed when a form gives the focus back. It only offers what it is given; choosing is the page's own action.
 */
export type PickOption={id:string;label:string;detail?:string;group?:string;chosen?:boolean};
export function SearchPick({label,icon:Icon,options,onPick,onQuery,filter=true,stayOpen=false,state,empty,more,name}:{
 label:string;icon:LucideIcon;options:readonly PickOption[];onPick:(id:string)=>void;
 /** Told when the list is opened and at every change of the words, for a list searched on the server. */
 onQuery?:(q:string)=>void;filter?:boolean;
 /** true: several can be ticked one after the other without the list closing. */
 stayOpen?:boolean;
 /** Said in place of the list: being read, or could not be read. Never an empty list. */
 state?:ReactNode;empty:string;
 /** The full form, for what the list does not hold. */
 more?:ReactNode;name:string;
}){
 const id=useId(),box=useRef<HTMLDivElement>(null),list=useRef<HTMLDivElement>(null);
 const [open,setOpen]=useState(false),[q,setQ]=useState(""),[at,setAt]=useState(-1);
 const words=q.trim().toLowerCase();
 const shown=filter&&words?options.filter(o=>(o.label+" "+(o.detail??"")+" "+(o.group??"")).toLowerCase().includes(words)):options;
 const show=()=>{if(!open){setOpen(true);setAt(-1);onQuery?.(q);}};
 const pick=(o:PickOption|undefined)=>{if(!o)return;onPick(o.id);if(!stayOpen){setOpen(false);setQ("");}};
 useEffect(()=>{if(at>=0)list.current?.querySelector('[data-at="true"]')?.scrollIntoView({block:"nearest"});},[at]);
 return <div className="cv1-pick" ref={box} data-pick={name} onBlur={e=>{if(!box.current?.contains(e.relatedTarget as Node|null))setOpen(false);}}>
  <Icon className="cv1-pick-icon" aria-hidden="true"/>
  <input type="text" role="combobox" autoComplete="off" spellCheck={false} maxLength={100} aria-label={label} placeholder={label} aria-expanded={open} aria-controls={id} aria-autocomplete="list"
   aria-activedescendant={open&&at>=0&&shown[at]?id+"-"+at:undefined} value={q} onClick={show}
   onChange={e=>{setQ(e.target.value);setOpen(true);setAt(-1);onQuery?.(e.target.value);}}
   onKeyDown={e=>{
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();show();setAt(n=>shown.length?(n+(e.key==="ArrowDown"?1:n<0?0:-1)+shown.length)%shown.length:-1);}
    else if(e.key==="Enter"){e.preventDefault();if(open)pick(shown[at]??(shown.length===1?shown[0]:undefined));}
    else if(e.key==="Escape"&&open){e.preventDefault();e.stopPropagation();setOpen(false);}
   }}/>
  <ChevronDown className="cv1-pick-arrow" aria-hidden="true"/>
  <div className="cv1-drop" hidden={!open}>
   {state?<div className="cv1-drop-say">{state}</div>:!shown.length&&<p className="cv1-drop-say" role="status">{empty}</p>}
   <div id={id} ref={list} role="listbox" aria-label={label} aria-multiselectable={stayOpen||undefined}>
    {!state&&shown.map((o,i)=><div key={o.id} role="presentation">
     {o.group&&o.group!==shown[i-1]?.group&&<p className="cv1-drop-group" role="presentation">{o.group}</p>}
     {/* The pointer never takes the focus from the field, so the keyboard goes on from there. */}
     <div id={id+"-"+i} role="option" aria-selected={o.chosen===true} data-at={i===at||undefined} data-option={o.id} className="cv1-opt" onMouseDown={e=>e.preventDefault()} onClick={()=>pick(o)}>
      <Icon aria-hidden="true"/><span>{o.label}{o.detail&&<small>{o.detail}</small>}</span>{o.chosen?<Check aria-hidden="true"/>:<Plus aria-hidden="true"/>}</div></div>)}
   </div>
   {more&&<div className="cv1-drop-more" onClick={()=>setOpen(false)}>{more}</div>}
  </div>
 </div>;
}
