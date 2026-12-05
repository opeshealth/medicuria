"use client";
import {billingTabPath,billingTabForHref} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {useEffect,useState} from "react";
import {call} from "../../lib/m19/client";
import {Frame,styles,useBilling} from "./ui";
import {S01,S02,S03,S04,S05,S06,S07,Setup} from "./Screens";

const TABS=["S01","S02","S03","S04","S05","S06","S07","setup"] as const;
export type Tab=(typeof TABS)[number];

/** Loads currency minor-unit digits once so every amount renders exactly; unknown currencies fall back to 2 only for display. */
function Digits(){
 const {setDigits}=useBilling();
 useEffect(()=>{
  const ctl=new AbortController();
  call<{code:string;minor_digits:number;status:string}[]>("GET","config/currencies",{signal:ctl.signal}).then(r=>{
   if(r.ok)setDigits(Object.fromEntries(r.data.map(c=>[c.code,Number(c.minor_digits)])));
  });
  return()=>ctl.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 return null;
}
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
   if(u.pathname!==billingTabPath(next)||u.searchParams.has("screen")){
    const legacy=u.pathname==="/workforce/revenue/billing"&&TABS.includes(u.hash.slice(1) as Tab);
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
  <Digits/>
  <div role="tablist" aria-label={t("app.title")} className={styles.tabs}>
   {TABS.map((x,i)=><button key={x} data-screen-id={x==="setup"?undefined:"M19-"+x} id={"m19-tab-"+x} type="button" role="tab" className={styles.tab} aria-selected={tab===x} aria-controls="m19-panel" tabIndex={tab===x?0:-1}
    onClick={()=>pick(x)} onKeyDown={e=>onKey(e,i)}>{x==="setup"?t("tab.setup"):t("tab."+x)}</button>)}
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
