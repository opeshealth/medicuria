"use client";
import {useCallback,useEffect,useState} from "react";
import {readShellLang,useShellLangSync} from "../../lib/app-shell/lang-sync";
import type {Locale} from "../../lib/m18/patient-i18n";
function explicitLocale():Locale|null{
 const value=new URLSearchParams(window.location.search).get("lang");
 return value==="en"||value==="fr"?value:null;
}
/** URL choice wins; otherwise honor the existing shell preference. SSR keeps its own translated fallback. */
export function usePortalLocale(initial:Locale="en"){
 const [locale,setLocale]=useState<Locale>(initial);
 const apply=useCallback((next:Locale)=>setLocale(explicitLocale()??next),[]);
 useShellLangSync(apply);
 useEffect(()=>{
  const sync=()=>setLocale(explicitLocale()??readShellLang()??initial);
  sync();window.addEventListener("popstate",sync);window.addEventListener("synqoria:navigation-change",sync);
  return()=>{window.removeEventListener("popstate",sync);window.removeEventListener("synqoria:navigation-change",sync);};
 },[initial]);
 useEffect(()=>{document.documentElement.lang=locale;},[locale]);
 return locale;
}
