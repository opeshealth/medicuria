"use client";
/** Shared frame and form parts of the billing and cashier pages: currencies, amounts, permissions, loading and refused states. Calls the billing
 * service through lib/billing-and-cashier/client. Amounts are whole minor units; while the decimal places of a currency are unknown, nothing may be
 * sent. */
import {stateLabel} from "../../lib/clinical/server-message";
import {containDialogFocus} from "../../lib/ui/dialog";

import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {cloneElement,createContext,useCallback,useContext,useEffect,useId,useRef,useState} from "react";
import type {ReactNode,ReactElement} from "react";
import {Check,RefreshCw,X} from "lucide-react";
import {billingStyles as styles} from "./drawn-classes";
import {Dw1} from "../drawn/Dw1";
import {dictionaries,translate} from "../../lib/billing-and-cashier/i18n";
import type {Lang} from "../../lib/billing-and-cashier/i18n";
import {currencyDisplayName,formatMinor,STATUS_TONE} from "../../lib/billing-and-cashier/format";
import {call} from "../../lib/billing-and-cashier/client";
import type {Failure,Result} from "../../lib/billing-and-cashier/client";
import {amountProblem,decimalsFor,decimalsFromCurrencyList,minorOrNull,toMinor} from "../../lib/billing-and-cashier/amount";
import type {AmountProblem,DecimalsListState,DecimalsMap} from "../../lib/billing-and-cashier/amount";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";

import {Field as SharedField} from "../dashboards/kit/Form";
import {StateMessage} from "../dashboards/kit";
import {OutsideShell} from "../app-shell/ShellControls";
export {styles};
/** digits: decimal places per approved currency, from the hospital's currency list only. digitsState says whether that list has been read; reloadDigits reads it again. */
/** currencyName: the hospital's display name for a currency code (facility setting), or the code itself when none is set. */
type Ctx={lang:Lang;setLang:(l:string)=>void;t:(k:string,v?:Record<string,string|number>)=>string;online:boolean;digits:DecimalsMap;digitsState:DecimalsListState;reloadDigits:()=>void;currencyName:(code:string)=>string};
const BillingContext=createContext<Ctx>({lang:"en",setLang:()=>{},t:(k,v)=>translate("en",k,v),online:true,digits:{},digitsState:"loading",reloadDigits:()=>{},currencyName:c=>c});
export function useBilling(){return useContext(BillingContext);}
/** The language of the page for a billing part that stands on another workspace (its print preview). */
export function BillingLanguage({lang,children}:{lang:"en"|"fr";children:ReactNode}){
 return <BillingContext.Provider value={{lang,setLang:()=>{},t:(k,v)=>translate(lang,k,v),online:true,digits:{},digitsState:"loading",reloadDigits:()=>{},currencyName:c=>c}}>{children}</BillingContext.Provider>;
}
/** What one billing step hands to the next: the invoice to pay, payment to print, or printed document to verify. Held in memory only. */
export type Carry={invoiceId?:string;paymentId?:string;/** The payment has just been taken: its receipt opens ready to print. */print?:boolean;docNumber?:string;signature?:string};
/** `can`: whether the person holds a billing permission (true while unknown); used to offer only the actions they can take. The service still checks. */
export type BillingFlowCtx={carry:Carry;go:(tab:string,carry?:Carry)=>void;newQueueIds:string[];ackQueueAlerts:(id?:string)=>void;refreshQueue:()=>void;can:(permission:string)=>boolean};
export const BillingFlow=createContext<BillingFlowCtx>({carry:{},go:()=>{},newQueueIds:[],ackQueueAlerts:()=>{},refreshQueue:()=>{},can:()=>true});
export function useBillingFlow(){return useContext(BillingFlow);}

export function Frame({children}:{children:ReactNode}){
 const [lang,setLang]=useShellLanguage();
 const [online,setOnline]=useState(true);
 const [digits,setDigits]=useState<DecimalsMap>({});
 const [digitsState,setDigitsState]=useState<DecimalsListState>("loading");
 const [digitsTick,setDigitsTick]=useState(0);
 const reloadDigits=useCallback(()=>setDigitsTick(x=>x+1),[]);
 // The hospital's approved currency list is the only source of decimal places. A failed read is recorded as failed, never replaced by a default;
 // decimals already read stay in use because the service never changes the decimal places of an existing currency.
 useEffect(()=>{
  const ctl=new AbortController();setDigitsState("loading");
  call<unknown>("GET","config/currencies",{signal:ctl.signal}).then(r=>{
   if(ctl.signal.aborted)return;
   if(r.ok&&Array.isArray(r.data)){setDigits(decimalsFromCurrencyList(r.data));setDigitsState("ready");}
   else setDigitsState("failed");
  });
  return()=>ctl.abort();
 },[digitsTick]);
 // How the hospital names its currencies on screen (M19 facility setting); until read, or with no entry, the code is shown.
 const [settingsView,setSettingsView]=useState<unknown>(null);
 useEffect(()=>{
  const ctl=new AbortController();
  call<unknown>("GET","settings",{signal:ctl.signal}).then(r=>{if(!ctl.signal.aborted&&r.ok)setSettingsView(r.data);});
  return()=>ctl.abort();
 },[digitsTick]);
 const currencyName=useCallback((code:string)=>currencyDisplayName(settingsView,code,lang),[settingsView,lang]);
 useEffect(()=>{
  setOnline(navigator.onLine);
  const up=()=>setOnline(true),down=()=>setOnline(false);
  window.addEventListener("online",up);window.addEventListener("offline",down);
  return()=>{window.removeEventListener("online",up);window.removeEventListener("offline",down);};
 },[]);
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 const t=useCallback((k:string,v?:Record<string,string|number>)=>translate(lang,k,v),[lang]);
 const change=(v:string)=>{const n:Lang=v==="fr"?"fr":"en";setLang(n);};
 return <BillingContext.Provider value={{lang,setLang:change,t,online,digits,digitsState,reloadDigits,currencyName}}>
  <Dw1><div className={styles.root}><OutsideShell><a className={styles.skip} href="#content">{t("skip")}</a></OutsideShell>
   <div className={styles.shell}>
    {!online&&<p role="alert" className={`${styles.notice} ${styles.noticeWarn}`}>{t("state.offline")}</p>}
    <div id="content" className={styles.stack} tabIndex={-1}>{children}</div></div></div></Dw1>
 </BillingContext.Provider>;
}

export function Money({minor,currency}:{minor:number|string;currency:string}){
 const {lang,digits,t,currencyName}=useBilling();
 const known=decimalsFor(digits,currency);
 const name=currency?currencyName(currency):currency;
 // The number of decimal places comes from the hospital's approved currency list. Until it is known the amount is shown as stored, with a label, never guessed.
 if(known===null)return <span>{formatMinor(minor,0,name,lang)} ({t("common.smallestUnit")})</span>;
 return <span>{formatMinor(minor,known,name,lang)}</span>;
}
/** Date and time in the hospital's own format and time zone (hospital settings). */
export function When({value}:{value:unknown}){
 useFacilityProfile();
 if(typeof value!=="string"&&typeof value!=="number")return <>—</>;
 return <>{showTime(value)}</>;
}
/** Plain name of a stored option code in the current language; the code itself is what is saved. */
export function useOptionLabel(){
 const {lang}=useBilling();
 return useCallback((code:string)=>dictionaries[lang]["opt."+code]??dictionaries.en["opt."+code]??code,[lang]);
}
export function Badge({status}:{status:string}){
 const {t,lang}=useBilling();
 return <span className={`${styles.badge} ${styles[STATUS_TONE[status]??"info"]}`}>{dictionaries.en["status."+status]?t("status."+status):stateLabel(status,lang)}</span>;
}
/** hint: what is still missing. error: what is wrong with the value typed. Both are shown under the field and read with it. */
export function Field({id,label,hint,error,children}:{id:string;label:string;hint?:string;error?:string|null;children:ReactElement<Record<string,unknown>>}){
 const {lang}=useBilling();
 return <SharedField label={label} lang={lang} hint={hint} error={error}>{cloneElement(children,{id})}</SharedField>;
}
export type TypedAmount={currency:string;decimals:number|null;minor:number|null;problem:AmountProblem|null};
/** A typed amount in one currency. minor is the exact value to send, or null: nothing may be sent (decimal places not known, or the text was refused). */
export function useAmount(value:string,currency:string|null|undefined):TypedAmount{
 const {digits,digitsState}=useBilling();
 const cur=typeof currency==="string"?currency:"";
 const decimals=decimalsFor(digits,cur);
 const result=toMinor(value,decimals);
 return {currency:cur,decimals,minor:minorOrNull(result),problem:amountProblem(result,cur,digitsState,decimals)};
}
/** Amount entry. Disabled, with the reason and a way to read the currency list again, while the decimal places of the currency are not known. */
export function AmountField({id,label,value,onChange,amount,error,describedBy}:{id:string;label:string;value:string;onChange:(v:string)=>void;amount:TypedAmount;error?:string|null;describedBy?:string}){
 const {t,lang,reloadDigits}=useBilling();
 const p=amount.problem;
 const text=p?t(p.key,p.vars):"";
 const shownError=p?(p.tone==="error"?text:null):(error||null);
 const shownHint=p?(p.tone==="hint"?text:undefined):(!error&&amount.minor!==null&&amount.decimals!==null?t("amount.readAs",{amount:formatMinor(amount.minor,amount.decimals,amount.currency,lang)}):undefined);
 return <div className={styles.field}>
  <Field id={id} label={label} hint={shownHint} error={shownError}><input className={styles.input} inputMode="decimal" autoComplete="off" value={value} onChange={e=>onChange(e.target.value)} required disabled={amount.decimals===null} aria-describedby={describedBy}/></Field>
  {p?.retry&&<button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={reloadDigits}><RefreshCw aria-hidden="true"/>{t("amount.retry")}</button>}
 </div>;
}
export function FailureView({failure,onRetry}:{failure:Failure;onRetry?:()=>void}){
 const {t}=useBilling();
 const key=failure.code==="shift_currency_mismatch"?"conflict.shift_currency_mismatch":dictionaries.en["code."+failure.code]?"code."+failure.code:"state."+failure.kind;
 const tone=failure.kind==="conflict"||failure.kind==="notconfigured"||failure.kind==="invalid"?styles.noticeWarn:styles.noticeBad;
 return <div role="alert" className={`${styles.notice} ${tone}`}>
  <p>{t(key)}</p>
  {failure.kind==="unauthorized"&&<p><a href="/login">{t("state.signin")}</a></p>}
  {onRetry&&(failure.kind==="unavailable"||failure.kind==="offline")&&<button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={onRetry}><RefreshCw aria-hidden="true"/>{t("state.retry")}</button>}
 </div>;
}
/** GET loader with explicit loading / error states; refetches when deps change. */
export function useLoad<T>(fetcher:(s:AbortSignal)=>Promise<Result<T>>,deps:unknown[]){
 const [state,setState]=useState<{loading:boolean;data?:T;failure?:Failure}>({loading:true});
 const [tick,setTick]=useState(0);
 // The caller's list of reasons to read again is compared value by value; a change counts as one more reason, like a manual reload.
 const [seen,setSeen]=useState(deps);
 const [change,setChange]=useState(0);
 if(seen.length!==deps.length||seen.some((d,i)=>!Object.is(d,deps[i]))){setSeen(deps);setChange(x=>x+1);}
 // The newest fetcher is the one that runs; it is not itself a reason to read again.
 const latest=useRef(fetcher);
 useEffect(()=>{latest.current=fetcher;});
 useEffect(()=>{
  const ctl=new AbortController();setState(s=>({...s,loading:true}));
  latest.current(ctl.signal).then(r=>{if(ctl.signal.aborted)return;setState(r.ok?{loading:false,data:r.data}:{loading:false,failure:r});});
  return()=>ctl.abort();
 },[change,tick]);
 return {...state,reload:()=>setTick(x=>x+1)};
}
export function Loading(){const {t}=useBilling();return <StateMessage kind="loading" message={t("state.loading")}/>;}
export function Empty(){const {t}=useBilling();return <StateMessage kind="empty" message={t("state.empty")}/>;}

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
   <button type="button" className={`${styles.btn} ${danger?styles.btnDanger:""}`} disabled={busy||disabled} onClick={onConfirm}><Check aria-hidden="true"/>{busy?t("common.working"):confirmLabel}</button>
   <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} ref={cancelRef} onClick={onCancel}><X aria-hidden="true"/>{t("common.cancel")}</button>
  </div>
 </dialog>;
}
