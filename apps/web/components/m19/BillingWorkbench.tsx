"use client";
import {Suspense,useEffect,useState} from "react";
import {useSearchParams} from "next/navigation";
import {TABS,tabFromLocation,tabUrl} from "../../lib/m19/tab-url.mjs";
import {call} from "../../lib/m19/client";
import {Frame,styles,useBilling} from "./ui";
import {S01,S02,S03,S04,S05,S06,S07,Setup} from "./Screens";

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
 // ?screen=S03 links arrive through the router, so this re-runs whenever the query changes (a shell link, Back/Forward).
 const query=useSearchParams().toString();
 useEffect(()=>{
  // The URL decides the workbench: a #hash (the legacy and catalog form) wins over ?screen= / ?tab=; unknown values fall back to the default.
  const sync=()=>setTab(tabFromLocation(window.location.search,window.location.hash)??initial);
  sync();
  // Back/Forward and typed hash changes. (A router link that only changes the hash does not emit either event; ?screen= links do change `query`.)
  window.addEventListener("hashchange",sync);
  window.addEventListener("popstate",sync);
  return()=>{window.removeEventListener("hashchange",sync);window.removeEventListener("popstate",sync);};
 },[initial,query]);
 // One history entry per choice, so Back and Forward move between workbenches and a refresh reopens the same one.
 const pick=(x:Tab)=>{
  if(x===tab)return;
  setTab(x);
  window.history.pushState(null,"",tabUrl(window.location.pathname,window.location.search,x));
 };
 const onKey=(e:React.KeyboardEvent,i:number)=>{
  const n=e.key==="ArrowRight"?(i+1)%TABS.length:e.key==="ArrowLeft"?(i+TABS.length-1)%TABS.length:-1;
  if(n>=0){e.preventDefault();pick(TABS[n]);document.getElementById("m19-tab-"+TABS[n])?.focus();}
 };
 return <>
  <Digits/>
  <div role="tablist" aria-label={t("app.title")} className={styles.tabs}>
   {TABS.map((x,i)=><button key={x} id={"m19-tab-"+x} type="button" role="tab" className={styles.tab} aria-selected={tab===x} aria-controls="m19-panel" tabIndex={tab===x?0:-1}
    onClick={()=>pick(x)} onKeyDown={e=>onKey(e,i)}>{x==="setup"?t("tab.setup"):`${x} · ${t("tab."+x)}`}</button>)}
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
  <div><p className={styles.eyebrow}>{t("app.subtitle")}</p><h1 className={styles.title}>{t("app.title")}</h1><p className={styles.intro}>{t("app.intro")}</p></div>
  <div className={styles.field}><label htmlFor="m19-lang">{t("lang.label")}</label>
   <select id="m19-lang" className={styles.input} value={lang} onChange={e=>setLang(e.target.value)}><option value="en">English</option><option value="fr">Français</option></select></div>
 </header>;
}
export function BillingWorkbench({initial="S01"}:{initial?:Tab}){
 return <Frame header={(lang,setLang)=><Head lang={lang} setLang={setLang}/>}><Suspense fallback={null}><Tabs initial={initial}/></Suspense></Frame>;
}
