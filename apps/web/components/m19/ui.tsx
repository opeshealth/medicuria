"use client";
import {containDialogFocus} from "../../lib/ui/dialog";

import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {cloneElement,createContext,useCallback,useContext,useEffect,useId,useRef,useState} from "react";
import type {ReactNode,ReactElement} from "react";
import styles from "./billing.module.css";
import {translate} from "../../lib/m19/i18n";
import type {Lang} from "../../lib/m19/i18n";
import {formatMinor,STATUS_TONE} from "../../lib/m19/format";
import type {Failure,Result} from "../../lib/m19/client";

import {Field as SharedField} from "../dashboards/kit/Form";
export {styles};
type Ctx={lang:Lang;t:(k:string,v?:Record<string,string|number>)=>string;online:boolean;digits:Record<string,number>;setDigits:(d:Record<string,number>)=>void};
const BillingContext=createContext<Ctx>({lang:"en",t:(k,v)=>translate("en",k,v),online:true,digits:{},setDigits:()=>{}});
export function useBilling(){return useContext(BillingContext);}

export function Frame({children,header}:{children:ReactNode;header:(lang:Lang,setLang:(l:string)=>void)=>ReactNode}){
 const [lang,setLang]=useShellLanguage();
 const [online,setOnline]=useState(true);
 const [digits,setDigits]=useState<Record<string,number>>({});
 useEffect(()=>{
  setOnline(navigator.onLine);
  const up=()=>setOnline(true),down=()=>setOnline(false);
  window.addEventListener("online",up);window.addEventListener("offline",down);
  return()=>{window.removeEventListener("online",up);window.removeEventListener("offline",down);};
 },[]);
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 const t=useCallback((k:string,v?:Record<string,string|number>)=>translate(lang,k,v),[lang]);
 const change=(v:string)=>{const n:Lang=v==="fr"?"fr":"en";setLang(n);};
 return <BillingContext.Provider value={{lang,t,online,digits,setDigits}}>
  <div className={styles.root}><a className={styles.skip} href="#content">{t("skip")}</a>
   <div className={styles.shell}>{header(lang,change)}
    {!online&&<p role="alert" className={`${styles.notice} ${styles.noticeWarn}`}>{t("state.offline")}</p>}
    <main id="content" tabIndex={-1}>{children}</main></div></div>
 </BillingContext.Provider>;
}

export function Money({minor,currency}:{minor:number|string;currency:string}){
 const {lang,digits}=useBilling();
 return <span>{formatMinor(minor,digits[currency]??2,currency,lang)}</span>;
}
export function Badge({status}:{status:string}){
 const {t}=useBilling();
 return <span className={`${styles.badge} ${styles[STATUS_TONE[status]??"info"]}`}>{t("status."+status)}</span>;
}
export function Field({id,label,children}:{id:string;label:string;children:ReactElement<Record<string,unknown>>}){
 const {lang}=useBilling();
 return <SharedField label={label} lang={lang}>{cloneElement(children,{id})}</SharedField>;
}
export function FailureView({failure,onRetry}:{failure:Failure;onRetry?:()=>void}){
 const {t}=useBilling();
 const key=failure.code==="shift_currency_mismatch"?"conflict.shift_currency_mismatch":"state."+failure.kind;
 const tone=failure.kind==="conflict"||failure.kind==="notconfigured"||failure.kind==="invalid"?styles.noticeWarn:styles.noticeBad;
 return <div role="alert" className={`${styles.notice} ${tone}`}>
  <p>{t(key,{code:failure.code.replaceAll("_"," ")})}</p>
  {onRetry&&(failure.kind==="unavailable"||failure.kind==="offline")&&<button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={onRetry}>{t("state.retry")}</button>}
 </div>;
}
/** GET loader with explicit loading / error states; refetches when deps change. */
export function useLoad<T>(fetcher:(s:AbortSignal)=>Promise<Result<T>>,deps:unknown[]){
 const [state,setState]=useState<{loading:boolean;data?:T;failure?:Failure}>({loading:true});
 const [tick,setTick]=useState(0);
 useEffect(()=>{
  const ctl=new AbortController();setState(s=>({...s,loading:true}));
  fetcher(ctl.signal).then(r=>{if(ctl.signal.aborted)return;setState(r.ok?{loading:false,data:r.data}:{loading:false,failure:r});});
  return()=>ctl.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[...deps,tick]);
 return {...state,reload:()=>setTick(x=>x+1)};
}
export function Loading(){const {t}=useBilling();return <p role="status" aria-live="polite">{t("state.loading")}</p>;}
export function Empty({text}:{text?:string}){const {t}=useBilling();return <p className={styles.hint}>{text??t("state.empty")}</p>;}

/** Native modal dialog (focus trapped, Escape closes). Dangerous actions always go through this. */
export function Confirm({open,title,body,confirmLabel,danger,busy,children,onConfirm,onCancel,disabled}:{
 open:boolean;title:string;body:string;confirmLabel:string;danger?:boolean;busy?:boolean;children?:ReactNode;disabled?:boolean;onConfirm:()=>void;onCancel:()=>void}){
 const {t}=useBilling();
 const ref=useRef<HTMLDialogElement>(null),cancelRef=useRef<HTMLButtonElement>(null);
 const titleId=useId(),bodyId=useId();
 useEffect(()=>{
  const d=ref.current;if(!d)return;
  if(open&&!d.open){d.showModal();cancelRef.current?.focus();}
  if(!open&&d.open)d.close();
 },[open]);
 return <dialog onKeyDown={containDialogFocus} ref={ref} className={styles.dialog} aria-labelledby={titleId} aria-describedby={bodyId} onCancel={e=>{e.preventDefault();onCancel();}}>
  <h3 id={titleId}>{title}</h3><p id={bodyId}>{body}</p>{children}
  <div className={styles.row}>
   <button type="button" className={`${styles.btn} ${danger?styles.btnDanger:""}`} disabled={busy||disabled} onClick={onConfirm}>{busy?t("common.working"):confirmLabel}</button>
   <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} ref={cancelRef} onClick={onCancel}>{t("common.cancel")}</button>
  </div>
 </dialog>;
}
