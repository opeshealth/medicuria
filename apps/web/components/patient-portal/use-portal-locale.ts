"use client";
import {useCallback,useEffect,useState} from "react";
import {readShellLang,useShellLangSync} from "../../lib/app-shell/lang-sync";
import {queryLanguage} from "../../lib/app-shell/display-language";
import type {Locale} from "../../lib/patient-portal/patient-i18n";
function explicitLocale():Locale|null{
 return queryLanguage(new URLSearchParams(window.location.search));
}
/** URL choice wins; otherwise honor the existing shell preference. SSR keeps its own translated fallback. */
export function usePortalLocale(initial:Locale="en"){
 const [locale,setLocale]=useState<Locale>(initial);
 const apply=useCallback((next:Locale)=>setLocale(explicitLocale()??next),[]);
 useShellLangSync(apply);
 useEffect(()=>{
  const sync=()=>setLocale(explicitLocale()??readShellLang()??initial);
  sync();window.addEventListener("popstate",sync);window.addEventListener("medicuria:navigation-change",sync);
  return()=>{window.removeEventListener("popstate",sync);window.removeEventListener("medicuria:navigation-change",sync);};
 },[initial]);
 useEffect(()=>{document.documentElement.lang=locale;},[locale]);
 // Only the two known words ever reach a link or the page (CodeQL js/xss-through-dom).
 return locale==="fr"?"fr":"en";
}
