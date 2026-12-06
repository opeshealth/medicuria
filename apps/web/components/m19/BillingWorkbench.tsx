"use client";
import {billingTabPath,billingTabForHref} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {useEffect,useState} from "react";
import {Banknote,Clock,FilePlus,FileText,Receipt,Settings,Undo2,Wallet} from "lucide-react";
import {Frame,styles,useBilling} from "./ui";
import {S01,S02,S03,S04,S05,S06,S07,Setup} from "./Screens";

const TABS=["S01","S02","S03","S04","S05","S06","S07","setup"] as const;
export type Tab=(typeof TABS)[number];
const TAB_ICON:Record<Tab,typeof Wallet>={S01:Wallet,S02:FilePlus,S03:FileText,S04:Banknote,S05:Receipt,S06:Undo2,S07:Clock,setup:Settings};

// The decimal places of each approved currency are read by Frame (ui.tsx), which also records a failed read and offers a retry.
// No number of decimal places is assumed anywhere: an amount in a currency whose decimals are not known is neither converted nor sent.
function Tabs({initial}:{initial:Tab}){
 const {t}=useBilling();
 const [tab,setTab]=useState<Tab>(initial);
 useEffect(()=>{setTab(initial);},[initial]);
 useEffect(()=>{
  const fromLocation=()=>{
   const u=new URL(window.location.href);
   const resolved=billingTabForHref(u.pathname+u.search+u.hash);
   if(!resolved||!TABS.includes(resolved as Tab))return; // Back to another workspace is not a billing tab change.
   const next=resolved as Tab;
   setTab(next);
   const legacy=TABS.includes(u.hash.slice(1) as Tab);
   if(u.pathname!==billingTabPath(next)||u.searchParams.has("screen")||legacy){
    u.pathname=billingTabPath(next);u.searchParams.delete("screen");if(legacy)u.hash="";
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
   if(name&&TABS.includes(name as Tab))setTab(name as Tab);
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
 const pick=(x:Tab)=>{
  setTab(x);
  const u=new URL(window.location.href);
  u.pathname=billingTabPath(x);u.searchParams.delete("screen");
  u.hash="";
  window.history.pushState(null,"",u.pathname+u.search);
  window.dispatchEvent(new Event("medicuria:navigation-change"));
 };
 const onKey=(e:React.KeyboardEvent,i:number)=>{
  const n=e.key==="ArrowRight"?(i+1)%TABS.length:e.key==="ArrowLeft"?(i+TABS.length-1)%TABS.length:-1;
  if(n>=0){e.preventDefault();pick(TABS[n]);document.getElementById("m19-tab-"+TABS[n])?.focus();}
 };
 return <>
  <div role="tablist" aria-label={t("app.title")} className={styles.tabs}>
   {TABS.map((x,i)=>{const Icon=TAB_ICON[x];return <button key={x} data-screen-id={x==="setup"?undefined:"M19-"+x} id={"m19-tab-"+x} type="button" role="tab" className={styles.tab} aria-selected={tab===x} aria-controls="m19-panel" tabIndex={tab===x?0:-1}
    onClick={()=>pick(x)} onKeyDown={e=>onKey(e,i)}><Icon aria-hidden="true"/>{x==="setup"?t("tab.setup"):t("tab."+x)}</button>;})}
  </div>
  <div id="m19-panel" role="tabpanel" aria-labelledby={"m19-tab-"+tab}>
   {tab==="S01"&&<S01/>}{tab==="S02"&&<S02/>}{tab==="S03"&&<S03/>}{tab==="S04"&&<S04/>}
   {tab==="S05"&&<S05/>}{tab==="S06"&&<S06/>}{tab==="S07"&&<S07/>}{tab==="setup"&&<Setup/>}
  </div>
 </>;
}
function Head({lang,setLang}:{lang:string;setLang:(l:string)=>void}){
 const {t}=useBilling();
 return <header className={styles.header}>
  <div><p className={styles.eyebrow}>{t("app.subtitle").replace(/^M19\s*/,"")}</p><h1 className={styles.title} data-module-id="M19">{t("app.title")}</h1><p className={styles.intro}>{t("app.intro")}</p></div>
  <OutsideShell><div className={styles.field}><label htmlFor="m19-lang">{t("lang.label")}</label>
   <select id="m19-lang" className={styles.input} value={lang} onChange={e=>setLang(e.target.value)}><option value="en">English</option><option value="fr">Français</option></select></div></OutsideShell>
 </header>;
}
export function BillingWorkbench({initial="S01"}:{initial?:Tab}){
 return <Frame header={(lang,setLang)=><Head lang={lang} setLang={setLang}/>}><Tabs initial={initial}/></Frame>;
}
