"use client";
import {useCallback,useEffect,useState} from "react";
import type {ReactNode} from "react";
import {detectLang} from "../lib/analytics/i18n";
import {lookup,type Key,type Lang} from "../lib/ops-lang/i18n";
import "./ops-lang.css";

/** Same storage key and html[lang] behaviour as the M24/M26/M28/M30 language switches. */
export function useOpsLang(){
 const [lang,setLang]=useState<Lang>("en");
 useEffect(()=>{
  let stored:string|null=null;
  try{stored=window.localStorage.getItem("synq_lang");}catch{/* storage may be blocked */}
  setLang(detectLang(stored,navigator.language));
 },[]);
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 const change=useCallback((next:Lang)=>{
  setLang(next);
  try{window.localStorage.setItem("synq_lang",next);}catch{/* ignore */}
 },[]);
 return {lang,change};
}

/** Translated text; a missing French string stays English, marked lang="en" and dotted-underlined. */
export function Tx({lang,k,vars}:{lang:Lang;k:Key;vars?:Record<string,string|number>}):ReactNode{
 const {text,fellBack}=lookup(lang,k,vars);
 if(lang==="fr"&&fellBack)return <span lang="en" data-i18n-fallback="true">{text}</span>;
 if(lang==="fr")return <span lang="fr">{text}</span>;
 return text;
}
/** Plain-string variant for attributes (aria-label etc.); no marking possible, English fallback. */
export function txt(lang:Lang,k:Key,vars?:Record<string,string|number>){return lookup(lang,k,vars).text;}

export function OpsLangSwitch({lang,change}:{lang:Lang;change:(l:Lang)=>void}){
 return <div className="ops-lang">
  <fieldset className="ops-lang-switch" aria-label={txt("en","lang.label")}>
   <legend className="ops-lang-legend">{txt("en","lang.label")}</legend>
   <button type="button" lang="en" aria-pressed={lang==="en"} onClick={()=>change("en")}>EN</button>
   <button type="button" lang="fr" aria-pressed={lang==="fr"} onClick={()=>change("fr")}>FR</button>
  </fieldset>
  {lang==="fr"&&<p className="ops-lang-notice" role="status" lang="en">{txt("en","lang.fallbackNotice")}</p>}
 </div>;
}
