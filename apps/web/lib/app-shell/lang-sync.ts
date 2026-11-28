"use client";
import {useEffect} from "react";

export const SHELL_LANG_EVENT="synq-lang-change";
const KEY="synq_lang";

export function readShellLang():"en"|"fr"|null{
 try{const stored=window.localStorage.getItem(KEY);return stored==="fr"||stored==="en"?stored:null;}catch{return null;}
}
/** The shell's EN/FR control. Screens subscribe with useShellLangSync so one switch drives the whole page. */
export function setShellLang(next:"en"|"fr"){
 try{window.localStorage.setItem(KEY,next);}catch{/* storage may be blocked */}
 document.documentElement.lang=next;
 window.dispatchEvent(new CustomEvent(SHELL_LANG_EVENT,{detail:next}));
}
/** Applies the shell language to a screen's own state on mount and on every switch. Does nothing while no language was chosen. */
export function useShellLangSync(set:(next:"en"|"fr")=>void){
 useEffect(()=>{
  const apply=(event?:Event)=>{
   const detail=(event as CustomEvent<unknown>|undefined)?.detail;
   const next=detail==="en"||detail==="fr"?detail:readShellLang();
   if(next)set(next);
  };
  apply();
  window.addEventListener(SHELL_LANG_EVENT,apply);
  return()=>window.removeEventListener(SHELL_LANG_EVENT,apply);
 },[set]);
}
