"use client";
import {stateLabel} from "../lib/clinical/server-message";
import {OutsideShell} from "./app-shell/ShellControls";
import {useShellLanguage} from "../lib/app-shell/lang-sync";
import {createContext,useContext,useMemo} from "react";
import type {ReactNode} from "react";
import {hasKey,lookup,MISSING_FR,type Key,type Lang} from "../lib/ops-lang/i18n";
import "./ops-lang.css";

/** Same storage key and html[lang] behaviour as the M24/M26/M28/M30 language switches. */
export function useOpsLang(){
 const [lang,change]=useShellLanguage();
 return {lang,change};
}


/** Language shared with every panel under the workbench so one switch drives all of them. Defaults to English outside a provider. */
const LangContext=createContext<Lang>("en");
export function OpsLangProvider({lang,children}:{lang:Lang;children:ReactNode}){
 return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}
export type Vars=Record<string,string|number>;
export type TFn=((k:Key,vars?:Vars)=>string)&{lang?:Lang};
/** The language a translator was made for; English for one made outside useT. */
export function langOf(t:TFn):Lang{return t.lang==="fr"?"fr":"en";}
/** Plain-string translator bound to the shared language (labels, notices, aria text, option text). */
export function useT(){
 const lang=useContext(LangContext);
 const t=useMemo<TFn>(()=>Object.assign((k:Key,vars?:Vars)=>lookup(lang,k,vars).text,{lang}),[lang]);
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
 return hasKey(key)?t(key):stateLabel(code,langOf(t));
}
/** A data key as readable words in sentence case: "reorderPoint" and "lot_code" become "Reorder point" and "Lot code". */
export function humanise(key:string):string{
 const words=key.replace(/([a-z0-9])([A-Z])/g,"$1 $2").replace(/[_.\-\s]+/g," ").trim().toLowerCase();
 return words?words.charAt(0).toUpperCase()+words.slice(1):key;
}
/** Heading for a table column or row named by a data key. Unknown keys are humanised, never shown raw. */
export function columnLabel(t:TFn,key:string):string{
 const known="col."+key;
 return hasKey(known)?t(known):humanise(key);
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
  <OutsideShell><fieldset className="ops-lang-switch" aria-label={txt("en","lang.label")}>
   <legend className="ops-lang-legend">{txt("en","lang.label")}</legend>
   <button type="button" lang="en" aria-pressed={lang==="en"} onClick={()=>change("en")}>EN</button>
   <button type="button" lang="fr" aria-pressed={lang==="fr"} onClick={()=>change("fr")}>FR</button>
  </fieldset></OutsideShell>
  {lang==="fr"&&MISSING_FR.length>0&&<p className="ops-lang-notice" role="status" lang="en">{txt("en","lang.fallbackNotice")}</p>}
 </div>;
}
