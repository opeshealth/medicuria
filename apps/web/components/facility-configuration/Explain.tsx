"use client";
/** The "?" of the control panel: one press, hover or keyboard stop beside a name opens what it does, in plain words. Every row, step, module and heading uses this one. */
import {useCallback,useEffect,useId,useLayoutEffect,useRef,useState} from "react";
import type {ReactNode} from "react";
import {CircleHelp} from "lucide-react";
import {formHelp} from "../../lib/facility-configuration/form-help";
import {told as split} from "../../lib/facility-configuration/setting-help";
import type {Locale} from "./text";
import styles from "./Explain.module.css";

/** The one that is open now: opening another closes it, so that two never lie over each other. */
let closeOpen:(()=>void)|null=null;
const EDGE=8;
const useLayout=typeof window==="undefined"?useEffect:useLayoutEffect;

/** `lead`: the sentence a screen reader hears with the button. `children`: the rest, read once it is open. */
export function Explain({name,lead,locale,children}:{name:string;lead:string;locale:Locale;children?:ReactNode}){
 const id=useId(),wrap=useRef<HTMLDivElement>(null),button=useRef<HTMLButtonElement>(null),box=useRef<HTMLDivElement>(null);
 // "peek": opened by the pointer or the keyboard, and gone with it. "kept": opened by a press, until the next one.
 const [state,setState]=useState<""|"peek"|"kept">("");
 const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),pressed=useRef(false),quiet=useRef(false);
 const close=useCallback(()=>{clearTimeout(timer.current);setState("");},[]);
 const show=(how:"peek"|"kept")=>{clearTimeout(timer.current);if(closeOpen!==close)closeOpen?.();closeOpen=close;setState(old=>old==="kept"?old:how);};
 // The pointer may cross the gap between the button and the box, and rest on the box.
 const later=(what:()=>void,ms:number)=>{clearTimeout(timer.current);timer.current=setTimeout(what,ms);};
 // Beside the button, always whole inside the window: under it where there is room, else above it.
 const place=useCallback(()=>{
  const b=button.current?.getBoundingClientRect(),el=box.current;
  if(!b||!el)return;
  const w=document.documentElement.clientWidth,h=window.innerHeight;
  if(b.bottom<0||b.top>h){close();return;}
  const under=h-b.bottom-EDGE*2,over=b.top-EDGE*2;
  el.style.maxHeight="";
  const down=el.offsetHeight<=under||under>=over;
  el.style.maxHeight=Math.max(96,down?under:over)+"px";
  el.style.left=Math.max(EDGE,Math.min(b.left-EDGE,w-el.offsetWidth-EDGE))+"px";
  el.style.top=Math.max(EDGE,down?b.bottom+EDGE/2:b.top-el.offsetHeight-EDGE/2)+"px";
 },[close]);
 const open=state!=="";
 useLayout(()=>{
  const el=box.current;
  if(!open||!el)return;
  // A popover lies above everything, also above an open window of the page.
  try{el.showPopover?.();}catch{/* already shown */}
  place();
  const outside=(e:Event)=>{if(!wrap.current?.contains(e.target as Node))close();};
  const moved=(e:Event)=>{if(!el.contains(e.target as Node))place();};
  const key=(e:KeyboardEvent)=>{
   if(e.key!=="Escape")return;
   // Escape closes the explanation only, not the window behind it.
   e.preventDefault();e.stopPropagation();
   if(el.contains(document.activeElement)){quiet.current=true;button.current?.focus();quiet.current=false;}
   close();
  };
  document.addEventListener("pointerdown",outside,true);document.addEventListener("keydown",key,true);
  window.addEventListener("scroll",moved,true);window.addEventListener("resize",place);
  // A part inside that opens or closes changes the height; its event does not bubble, so it is caught on the way down.
  el.addEventListener("toggle",place,true);
  return ()=>{
   document.removeEventListener("pointerdown",outside,true);document.removeEventListener("keydown",key,true);
   window.removeEventListener("scroll",moved,true);window.removeEventListener("resize",place);
   el.removeEventListener("toggle",place,true);
   try{el.hidePopover?.();}catch{/* already hidden */}
  };
 },[open,place,close]);
 useEffect(()=>()=>{clearTimeout(timer.current);if(closeOpen===close)closeOpen=null;},[close]);
 return <div ref={wrap} className={styles.wrap} data-explain
  onPointerEnter={e=>{if(e.pointerType==="mouse")later(()=>show("peek"),120);}}
  onPointerLeave={e=>{if(e.pointerType==="mouse")later(()=>setState(old=>old==="kept"?old:""),300);}}
  onBlur={e=>{pressed.current=false;if(e.relatedTarget&&!wrap.current?.contains(e.relatedTarget as Node))close();}}>
  <button ref={button} type="button" className={styles.button} data-explain-button aria-label={locale==="fr"?"À quoi sert « "+name+" » ?":"What does “"+name+"” do?"} aria-expanded={open} aria-controls={id} aria-describedby={id+"l"}
   onPointerDown={()=>{pressed.current=true;}}
   onFocus={()=>{if(!pressed.current&&!quiet.current)show("peek");}}
   onClick={()=>{pressed.current=false;if(state==="kept")close();else show("kept");}}><CircleHelp aria-hidden="true" strokeWidth={1.75}/></button>
  <div ref={box} id={id} popover="manual" role="group" aria-label={name} className={styles.box} data-open={open||undefined}>
   <p className={styles.name} aria-hidden="true">{name}</p>
   <p id={id+"l"}>{lead}</p>
   {children}
  </div>
 </div>;
}
/** The "?" of a field with a form of its own; nothing for plain data, which has no words in form-help.ts. */
export function FieldHelp({id,name,locale}:{id:string;name:string;locale:Locale}){
 const help=formHelp(id,locale),t=split(help),fr=locale==="fr";
 return help?<Explain name={name} lead={t.what||t.on} locale={locale}><Facts rows={[[fr?"Si activé":"When on",t.what?t.on:""],[fr?"Si désactivé":"When off",t.off]]}/></Explain>:null;
}
/** The facts under the sentence, each with its word; an empty one is left out. */
export function Facts({rows}:{rows:[label:string,value:ReactNode][]}){
 const told=rows.filter(([,v])=>v!==null&&v!==undefined&&v!==""&&v!==false);
 return told.length>0?<dl className={styles.facts}>{told.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>:null;
}
