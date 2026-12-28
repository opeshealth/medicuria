"use client";
/** Shared frame and service call of the document pages (module M31), through /api/operations/proxy. `callOnce` keeps one command id per action; use it
 * for every change. */
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {pageLang,serverMessage} from "../../lib/clinical/server-message";
import {answerCode,sameCommand} from "../../lib/answer-lost";
import {LogIn,RefreshCw} from "lucide-react";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useState} from "react";
import type {ReactNode} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {STRINGS} from "../../lib/forms-and-documents/template-designer";
import {stateWord} from "../reliability/state-words";
import {StateMessage} from "../dashboards/kit";
import type {Item,Locale,Strings} from "../../lib/forms-and-documents/template-designer";
import {intentCall} from "../../lib/operations/intent-call.mjs";

export class OperationsError extends Error{constructor(code:string,public status:number){super(code);}}
function csrf(){
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.split("=").slice(1).join("=")):"";
}
export async function call<T>(path:string,init?:{method?:"POST";body?:unknown}):Promise<T>{
 // A save whose answer was lost is refused as operations_answer_lost: it may be saved. Pressed again, it is the same command (lib/answer-lost.ts).
 const method=init?.method??"GET",sent=init&&method!=="GET"?sameCommand("operations",method,path,init.body,""):null;
 const refused=(code:string,status:number)=>{const error=answerCode("operations",method,path,code);sent?.settle(error);return new OperationsError(error,status);};
 const asked=fetch("/api/operations/proxy/"+path,{method,credentials:"same-origin",cache:"no-store",
  headers:{"Accept":"application/json",...(init?{"Content-Type":"application/json","x-synq-ops-csrf":csrf()}:{})},
  ...(init?{body:JSON.stringify(sent?sent.command.body:init.body)}:{})});
 const res=sent?await asked.catch(()=>{throw refused("operations_unavailable",0);}):await asked;
 let value:unknown;
 try{value=await res.json();}catch{throw refused("operations_unavailable",res.ok?503:res.status);}
 if(!res.ok)throw refused(value&&typeof value==="object"&&"error" in value?String((value as {error:unknown}).error):"operations_unavailable",res.status);
 sent?.settle(null);return value as T;
}
/** `call` with one command id per user intent (SY-13): a retry of the same action and content after a lost or failed answer repeats
 * the same command, so the service records it once; the id is dropped after a success. Callers put any commandId in the body. */
export const callOnce:typeof call=intentCall(call,new Map<string,string>());
/** A refusal as one plain sentence in the screen language (the code stays visible as a support code when it has no sentence). */
export const message=(e:unknown,lang:string=pageLang())=>e instanceof Error?serverMessage(e.message,lang):"";
export type LoadState="loading"|"authorized"|"signin"|"forbidden"|"unavailable";
/** Loads scoped templates and maps failures to the fail-closed states shared by M31-S02 and M31-S03. */
export function useTemplates(){
 const [state,setState]=useState<LoadState>("loading");
 const [notice,setNotice]=useState("");
 const [items,setItems]=useState<Item[]>([]);
 const load=useCallback(async()=>{
  try{setItems((await call<Item[]>("M31/items?limit=100")).filter(i=>i.recordType==="TEMPLATE"));setState("authorized");}
  catch(e){const s=e instanceof OperationsError?e.status:0;setState(s===401?stayOpen("authorized","signin"):s===403?"forbidden":"unavailable");setNotice(message(e));}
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
    <button type="button" className="button-secondary" onClick={onRefresh}><RefreshCw aria-hidden="true"/>{t.refresh}</button>
   </div>
  </div>
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="signin"&&<StateMessage kind="login" message={t.signin} action={<a href="/login?workspace=operations" className={styles.opsLink}><LogIn aria-hidden="true" className="icon-md"/> {t.signinLink}</a>}/>}
  {state==="forbidden"&&<StateMessage kind="denied" message={t.forbidden}/>}
  {state==="unavailable"&&<StateMessage kind="error" message={t.unavailable} action={<button type="button" className="button-secondary" onClick={onRefresh}><RefreshCw aria-hidden="true"/>{t.refresh}</button>}/>}
  {state==="authorized"&&children}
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
