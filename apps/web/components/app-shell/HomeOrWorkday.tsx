"use client";
/**
 * "My shifts and attendance" and "My leave" belong to My work and My workday in the drawings, not under every page of the account.
 * The account's pages are views of one address (?view=...), so the block is shown only without a view or on the workday view.
 */
import {startTransition,useEffect,useRef,useState,type ReactNode} from "react";

const ASK="medicuria:show-attendance";
/** The heading's "More" of a drawn home asks for this block, which its drawing does not show. */
export const askForAttendance=()=>window.dispatchEvent(new Event(ASK));
/** whenAsked: the home is drawn without this block, so it is neither read nor shown until its "More" asks for it on My workday. */
export function HomeOrWorkday({children,whenAsked=false}:{children:ReactNode;whenAsked?:boolean}){
 const [show,setShow]=useState(false),[asked,setAsked]=useState(false),box=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!whenAsked)return;
  const ask=()=>setAsked(true),leave=()=>setAsked(false);
  window.addEventListener(ASK,ask);window.addEventListener("medicuria:navigation-change",leave);window.addEventListener("popstate",leave);
  return()=>{window.removeEventListener(ASK,ask);window.removeEventListener("medicuria:navigation-change",leave);window.removeEventListener("popstate",leave);};
 },[whenAsked]);
 useEffect(()=>{if(asked){box.current?.scrollIntoView({block:"start"});box.current?.focus();}},[asked]);
 useEffect(()=>{
  // A transition: the block loads its own code, and until that is here the page stays as it is instead of going blank.
  // A desk of the reception is also a view of the same address (?desk=register): the block does not belong under its form either.
  const read=()=>{const q=new URLSearchParams(window.location.search),view=q.get("view");startTransition(()=>setShow(!q.get("desk")&&(!view||view==="workday")));};
  read();
  window.addEventListener("medicuria:navigation-change",read);window.addEventListener("popstate",read);
  return()=>{window.removeEventListener("medicuria:navigation-change",read);window.removeEventListener("popstate",read);};
 },[]);
 if(whenAsked)return asked?<div ref={box} tabIndex={-1}>{children}</div>:null;
 return show?<>{children}</>:null;
}
