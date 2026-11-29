"use client";
import {useEffect,useRef,type MutableRefObject} from "react";
import {M05_LEAVE_PROMPT} from "./M05TaskLinks";
/** One mounted editor owns its leave prompt. Browser Back/Forward needs a separate router contract. */
export function useUnsavedNavigation({dirty,pending,lang}:{dirty:boolean;pending:MutableRefObject<boolean>;lang:"en"|"fr"}){
 const current=useRef({dirty,lang});current.current={dirty,lang};
 useEffect(()=>{
  let approvedUnload=false,reset:number|undefined;
  const beforeUnload=(event:BeforeUnloadEvent)=>{
   if(approvedUnload){approvedUnload=false;return;}
   if(current.current.dirty||pending.current){event.preventDefault();event.returnValue="";}
  };
  const click=(event:MouseEvent)=>{
   if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   const element=event.target instanceof Element?event.target:null;
   const anchor=element?.closest<HTMLAnchorElement>("a[href]");
   if(!anchor||anchor.hasAttribute("download")||(anchor.target&&anchor.target.toLowerCase()!=="_self"))return;
   let target:URL;try{target=new URL(anchor.href,window.location.href);}catch{return;}
   if(!["http:","https:"].includes(target.protocol))return;
   const sameDocument=target.origin===location.origin&&target.pathname===location.pathname&&target.search===location.search;
   if(sameDocument&&(anchor.getAttribute("href")?.startsWith("#")||target.hash!==location.hash))return;
   if(pending.current||(current.current.dirty&&!window.confirm(M05_LEAVE_PROMPT[current.current.lang]))){
    event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();return;
   }
   // A confirmed native link must not also open the browser's unload prompt.
   // Clear after this activation so a cancelled SPA transition never disables a later warning.
   if(current.current.dirty){approvedUnload=true;window.clearTimeout(reset);reset=window.setTimeout(()=>{approvedUnload=false;},0);}
  };
  window.addEventListener("beforeunload",beforeUnload);
  document.addEventListener("click",click,true);
  return()=>{window.clearTimeout(reset);window.removeEventListener("beforeunload",beforeUnload);document.removeEventListener("click",click,true);};
 },[pending]);
}
