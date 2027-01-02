"use client";
/** An open box of the laboratory: Tab stays inside it, Escape closes it, and the focus goes back to what opened it. `paused` is true while another box is on top. */
import {useEffect,useRef,type RefObject} from "react";

const FIELDS="button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex='0']";
/** The focus is in a dialog the browser holds in front of this box (the print preview opened from it): the keys belong to that dialog. */
export const inDialogInFront=(at:Element|null,box:Element|null):boolean=>{const d=at?.closest("dialog[open]");return !!d&&!d.contains(box);};
export function useKeepFocus(active:boolean,box:RefObject<HTMLElement|null>,onEscape:()=>void,paused=false){
 const now=useRef({onEscape,paused}),opener=useRef<Element|null>(null),was=useRef(false);
 // Read while the box is about to open: once it is drawn, its own first field already has the focus.
 if(active&&!was.current&&typeof document!=="undefined")opener.current=document.activeElement;
 was.current=active;
 useEffect(()=>{now.current={onEscape,paused};});
 useEffect(()=>{
  if(!active)return;
  // One box opened from another: the button that did it went away with the first box, which has just given the focus back to the page.
  if(!opener.current?.isConnected&&!box.current?.contains(document.activeElement))opener.current=document.activeElement;
  if(!box.current?.contains(document.activeElement))box.current?.querySelector<HTMLElement>("[autofocus],"+FIELDS)?.focus();
  const key=(e:KeyboardEvent)=>{
   // A list or a dialog that already used the key keeps it.
   if(e.defaultPrevented||now.current.paused||inDialogInFront(document.activeElement,box.current))return;
   if(e.key==="Escape"){now.current.onEscape();return;}
   if(e.key!=="Tab"||!box.current)return;
   const all=[...box.current.querySelectorAll<HTMLElement>(FIELDS)].filter(x=>x.offsetParent!==null);
   if(!all.length)return;
   const at=document.activeElement,first=all[0],last=all[all.length-1];
   if(!box.current.contains(at)){e.preventDefault();first.focus();}
   else if(e.shiftKey&&at===first){e.preventDefault();last.focus();}
   else if(!e.shiftKey&&at===last){e.preventDefault();first.focus();}
  };
  window.addEventListener("keydown",key);
  return()=>{window.removeEventListener("keydown",key);const back=opener.current;if(back instanceof HTMLElement&&back.isConnected)back.focus();};
 },[active,box]);
}
