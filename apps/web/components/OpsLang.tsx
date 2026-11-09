"use client";
import {useShellLangSync} from "../lib/app-shell/lang-sync";
import {createContext,useCallback,useContext,useEffect,useMemo,useState} from "react";
import type {ReactNode} from "react";
import {detectLang} from "../lib/analytics/i18n";
import {hasKey,lookup,MISSING_FR,type Key,type Lang} from "../lib/ops-lang/i18n";
import "./ops-lang.css";

/** Same storage key and html[lang] behaviour as the M24/M26/M28/M30 language switches. */
export function useOpsLang(){
 const [lang,setLang]=useState<Lang>("en");useShellLangSync(setLang);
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


/** Language shared with every panel under the workbench so one switch drives all of them. Defaults to English outside a provider. */
const LangContext=createContext<Lang>("en");
export function OpsLangProvider({lang,children}:{lang:Lang;children:ReactNode}){
 return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}
export type Vars=Record<string,string|number>;
export type TFn=(k:Key,vars?:Vars)=>string;
/** Plain-string translator bound to the shared language (labels, notices, aria text, option text). */
export function useT(){
 const lang=useContext(LangContext);
 const t=useCallback<TFn>((k,vars)=>lookup(lang,k,vars).text,[lang]);
 return {lang,t};
}
/** Translates a map of label keys once per language: `const L=useLabels(LABEL_KEYS)` keeps `L.name` call sites unchanged. */
export function useLabels<K extends string>(keys:Record<K,Key>):Record<K,string>{
 const {t}=useT();
 return useMemo(()=>Object.fromEntries((Object.entries(keys) as [K,Key][]).map(([name,key])=>[name,t(key)])) as Record<K,string>,[keys,t]);
}

/** Display text for a server code (status, action, record type, option value). Unknown codes fall back to the code with spaces. */
export function codeLabel(t:TFn,code:string,prefix="code."):string{
 const key=prefix+code;
 return hasKey(key)?t(key):code.replaceAll("_"," ");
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
  {lang==="fr"&&MISSING_FR.length>0&&<p className="ops-lang-notice" role="status" lang="en">{txt("en","lang.fallbackNotice")}</p>}
 </div>;
}
