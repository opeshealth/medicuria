"use client";
import {LogIn,RefreshCw} from "lucide-react";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import Link from "next/link";
import {workspaceNavigationIntent} from "../../lib/app-shell/navigation-intent";
import {useCallback,useEffect,useState} from "react";
import type {ReactNode} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {STRINGS} from "../../lib/m31/template-designer";
import {stateWord} from "../reliability/state-words";
import type {Item,Locale,Strings} from "../../lib/m31/template-designer";

export class OperationsError extends Error{constructor(code:string,public status:number){super(code);}}
function csrf(){
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.split("=").slice(1).join("=")):"";
}
export async function call<T>(path:string,init?:{method:"POST";body:unknown}):Promise<T>{
 const res=await fetch("/api/operations/proxy/"+path,{method:init?.method||"GET",credentials:"same-origin",cache:"no-store",
  headers:{"Accept":"application/json",...(init?{"Content-Type":"application/json","x-synq-ops-csrf":csrf()}:{})},
  ...(init?{body:JSON.stringify(init.body)}:{})});
 let value:unknown;
 try{value=await res.json();}catch{throw new OperationsError("operations_unavailable",res.status);}
 if(!res.ok)throw new OperationsError(value&&typeof value==="object"&&"error" in value?String((value as {error:unknown}).error):"operations_unavailable",res.status);
 return value as T;
}
export const message=(e:unknown)=>e instanceof Error?e.message.replaceAll("_"," "):"";
export type LoadState="loading"|"authorized"|"signin"|"forbidden"|"unavailable";
/** Loads scoped templates and maps failures to the fail-closed states shared by M31-S02 and M31-S03. */
export function useTemplates(){
 const [state,setState]=useState<LoadState>("loading");
 const [notice,setNotice]=useState("");
 const [items,setItems]=useState<Item[]>([]);
 const load=useCallback(async()=>{
  try{setItems((await call<Item[]>("M31/items?limit=100")).filter(i=>i.recordType==="TEMPLATE"));setState("authorized");}
  catch(e){const s=e instanceof OperationsError?e.status:0;setState(s===401?"signin":s===403?"forbidden":"unavailable");setNotice(message(e));}
 },[]);
 useEffect(()=>{load();},[load]);
 return {state,notice,setNotice,items,load};
}
export function useLocale(){const [locale,setLocale]=useShellLanguage();return {locale,setLocale,t:STRINGS[locale] as Strings};}
type Props={screenId:string;name:string;nameFr:string;locale:Locale;setLocale:(l:Locale)=>void;t:Strings;state:LoadState;notice:string;onRefresh:()=>void;children:ReactNode};
export function TemplateFrame({screenId,name,nameFr,locale,setLocale,t,state,notice,onRefresh,children}:Props){
 return <section className={styles.opsWorkbench} aria-labelledby="m31-heading" lang={locale} data-module-id="M31" data-screen-id={screenId}>
  <div className={styles.opsHeader}>
   <div><h1 id="m31-heading">{locale==="fr"?nameFr:name}</h1></div>
   <div className={styles.opsToolbar}>
    <OutsideShell><label className={styles.opsField}><span>EN / FR</span>
     <select value={locale} onChange={e=>setLocale(e.target.value as Locale)} aria-label="Language / Langue">
      <option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell>
    <button type="button" onClick={onRefresh}><RefreshCw aria-hidden="true"/>{t.refresh}</button>
   </div>
  </div>
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}{state==="loading"&&<p>{t.loading}</p>}</div>
  {state==="signin"&&<div className={styles.opsGate}><h2>{t.signin}</h2><a href="/login?workspace=operations" className={styles.opsLink}><LogIn aria-hidden="true" className="icon-md"/>{t.signinLink}</a></div>}
  {state==="forbidden"&&<div className={styles.opsGate}><h2>{t.forbidden}</h2></div>}
  {state==="unavailable"&&<div className={styles.opsGate}><h2>{t.unavailable}</h2></div>}
  {state==="authorized"&&children}
  <nav className={styles.opsBack} aria-label={t.opsNav}><Link href="/workforce#app-content" onClick={event=>workspaceNavigationIntent(event,"/workforce")}>{t.allModules}</Link></nav>
 </section>;
}
export function TemplateList({items,selected,onSelect,empty,title}:{items:Item[];selected:string|null;onSelect:(i:Item)=>void;empty:string;title:string}){
 const [locale]=useShellLanguage();
 return <section className={styles.opsPanel} aria-label={title}><h2>{title}</h2>
  {items.length===0?<p>{empty}</p>:<ul className={styles.opsRecords}>{items.map(i=><li key={i.id}>
   <button type="button" className={styles.opsRecord} aria-pressed={selected===i.id} onClick={()=>onSelect(i)}>
    <strong>{String(i.fields.title||i.recordType)}</strong><small>{stateWord(locale,i.status)} · v{i.version}</small></button></li>)}</ul>}
 </section>;
}
