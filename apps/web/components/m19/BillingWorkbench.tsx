"use client";
import {billingTabPath,billingTabForHref,screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell,useSidebarRoutes} from "../app-shell/ShellControls";
import {useCallback,useEffect,useMemo,useState} from "react";
import {Banknote,BookOpen,Clock,FilePlus,FileText,Landmark,QrCode,Receipt,Settings,Undo2,Wallet} from "lucide-react";
import {BillingFlow,Frame,styles,useBilling} from "./ui";
import type {Carry} from "./ui";
import {S01,S02,S03,S04,S05,S06,S07,Setup} from "./Screens";
import {LedgerScreen} from "./LedgerScreen";
import {ExpensesReconciliationScreen} from "./ExpensesReconciliationScreen";
import {VerifyPanel} from "./VerifyPanel";

const TABS=["S01","S02","S03","S04","S05","S06","S07","ledger","expenses","verify","setup"] as const;
export type Tab=(typeof TABS)[number];
const TAB_ICON:Record<Tab,typeof Wallet>={S01:Wallet,S02:FilePlus,S03:FileText,S04:Banknote,S05:Receipt,S06:Undo2,S07:Clock,ledger:BookOpen,expenses:Landmark,verify:QrCode,setup:Settings};

// The decimal places of each approved currency are read by Frame (ui.tsx), which also records a failed read and offers a retry.
// No number of decimal places is assumed anywhere: an amount in a currency whose decimals are not known is neither converted nor sent.
function Tabs({initial}:{initial:Tab}){
 const {t,lang}=useBilling();
 const sidebar=useSidebarRoutes();
 const [tab,setTab]=useState<Tab>(initial);
 // What the previous step hands to the next one (invoice to the cashier, payment to the receipt). Memory only, cleared when another page is picked from a menu.
 const [carry,setCarry]=useState<Carry>({});
 useEffect(()=>{setTab(initial);},[initial]);
 useEffect(()=>{
  const fromLocation=()=>{
   const u=new URL(window.location.href);
   const resolved=billingTabForHref(u.pathname+u.search+u.hash);
   if(!resolved||!TABS.includes(resolved as Tab))return; // Back to another workspace is not a billing tab change.
   const next=resolved as Tab;
   setTab(next);
   const target=new URL(billingTabPath(next),window.location.origin);
   const legacy=TABS.includes(u.hash.slice(1) as Tab);
   if(u.pathname!==target.pathname||(target.searchParams.get("tab")??"")!==(u.searchParams.get("tab")??"")||u.searchParams.has("screen")||legacy){
    u.pathname=target.pathname;u.searchParams.delete("screen");
    if(target.searchParams.has("tab"))u.searchParams.set("tab",target.searchParams.get("tab")!);
    else u.searchParams.delete("tab");
    if(legacy)u.hash="";
    window.history.replaceState(null,"",u.pathname+u.search+u.hash);
    window.dispatchEvent(new Event("medicuria:navigation-change"));
   }
  };
  const onIntent=(event:Event)=>{
   const href=(event as CustomEvent<string>).detail;
   if(typeof href!=="string")return;
   const u=new URL(href,window.location.origin);
   if(u.origin!==window.location.origin)return;
   const name=billingTabForHref(u.pathname+u.search+u.hash);
   if(name&&TABS.includes(name as Tab)){setCarry({});setTab(name as Tab);}
  };
  fromLocation();
  window.addEventListener("popstate",fromLocation);
  window.addEventListener("hashchange",fromLocation);
  window.addEventListener("medicuria:navigation-intent",onIntent);
  return()=>{
   window.removeEventListener("popstate",fromLocation);
   window.removeEventListener("hashchange",fromLocation);
   window.removeEventListener("medicuria:navigation-intent",onIntent);
  };
 },[initial]);
 const show=useCallback((x:Tab,next:Carry)=>{
  setCarry(next);setTab(x);
  const target=new URL(billingTabPath(x),window.location.origin);
  const u=new URL(window.location.href);
  u.pathname=target.pathname;u.searchParams.delete("screen");
  if(target.searchParams.has("tab"))u.searchParams.set("tab",target.searchParams.get("tab")!);
  else u.searchParams.delete("tab");
  u.hash="";
  window.history.pushState(null,"",u.pathname+u.search);
  window.dispatchEvent(new Event("medicuria:navigation-change"));
 },[]);
 const flow=useMemo(()=>({carry,go:(x:string,next:Carry={})=>{if(TABS.includes(x as Tab))show(x as Tab,next);}}),[carry,show]);
 // Pages the role menu already lists are not repeated here; the strip only offers the ones the menu does not have.
 const strip=TABS.filter(x=>x===tab||!sidebar.includes(billingTabPath(x)));
 const onKey=(e:React.KeyboardEvent,i:number)=>{
  const n=e.key==="ArrowRight"?(i+1)%strip.length:e.key==="ArrowLeft"?(i+strip.length-1)%strip.length:-1;
  if(n>=0){e.preventDefault();show(strip[n],{});document.getElementById("m19-tab-"+strip[n])?.focus();}
 };
 const title=(tab==="setup"||tab==="ledger"||tab==="expenses"||tab==="verify")?t("tab."+tab):screenLabel("M19-"+tab,lang);
 return <BillingFlow.Provider value={flow}>
  <header className={styles.header}>
   <h1 id="m19-title" className={styles.title}>{title}</h1>
   <OutsideShell><LanguageChoice/></OutsideShell>
  </header>
  {strip.length>1&&<div role="tablist" aria-label={t("app.title")} className={styles.tabs}>
   {strip.map((x,i)=>{const Icon=TAB_ICON[x];const isVirtual=x==="setup"||x==="ledger"||x==="expenses"||x==="verify";return <button key={x} data-screen-id={isVirtual?undefined:"M19-"+x} id={"m19-tab-"+x} type="button" role="tab" className={styles.tab} aria-selected={tab===x} aria-controls="m19-panel" tabIndex={tab===x?0:-1}
    onClick={()=>show(x,{})} onKeyDown={e=>onKey(e,i)}><Icon aria-hidden="true"/>{isVirtual?t("tab."+x):t("tab."+x)}</button>;})}
  </div>}
  <div id="m19-panel" className={styles.stack} role={strip.length>1?"tabpanel":undefined} aria-labelledby="m19-title">
   {tab==="S01"&&<S01/>}{tab==="S02"&&<S02/>}{tab==="S03"&&<S03/>}{tab==="S04"&&<S04/>}
   {tab==="S05"&&<S05/>}{tab==="S06"&&<S06/>}{tab==="S07"&&<S07/>}{tab==="ledger"&&<LedgerScreen/>}{tab==="expenses"&&<ExpensesReconciliationScreen/>}{tab==="verify"&&<VerifyPanel/>}{tab==="setup"&&<Setup/>}
  </div>
 </BillingFlow.Provider>;
}
function LanguageChoice(){
 const {t,lang,setLang}=useBilling();
 return <div className={styles.field}><label htmlFor="m19-lang">{t("lang.label")}</label>
  <select id="m19-lang" className={styles.input} value={lang} onChange={e=>setLang(e.target.value)}><option value="en">English</option><option value="fr">Français</option></select></div>;
}
export function BillingWorkbench({initial="S01"}:{initial?:Tab}){
 return <Frame><Tabs initial={initial}/></Frame>;
}
