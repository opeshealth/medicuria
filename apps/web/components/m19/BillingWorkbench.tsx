"use client";
import {billingTabPath,billingTabForHref,screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {usePathname} from "next/navigation";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {ArrowRight,Banknote,BedDouble,BellRing,BookOpen,Clock,FilePlus,FileText,Landmark,QrCode,Receipt,Settings,Undo2,Wallet,X} from "lucide-react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {call} from "../../lib/m19/client";
import {BillingFlow,Frame,styles,useBilling} from "./ui";
import type {Carry} from "./ui";
import {S01,S02,S03,S04,S05,S06,S07,Setup} from "./Screens";
import {PatientFoliosScreen} from "./PatientFoliosScreen";
import {LedgerScreen} from "./LedgerScreen";
import {ExpensesReconciliationScreen} from "./ExpensesReconciliationScreen";
import {VerifyPanel} from "./VerifyPanel";

const TABS=["S01","folios","S02","S03","S04","S05","S06","S07","ledger","expenses","verify","setup"] as const;
export type Tab=(typeof TABS)[number];
const TAB_ICON:Record<Tab,typeof Wallet>={S01:Wallet,folios:BedDouble,S02:FilePlus,S03:FileText,S04:Banknote,S05:Receipt,S06:Undo2,S07:Clock,ledger:BookOpen,expenses:Landmark,verify:QrCode,setup:Settings};
type QueueRow={invoiceId:string;invoiceNumber?:string;orderSummary?:string;patientName?:string};

// The decimal places of each approved currency are read by Frame (ui.tsx), which also records a failed read and offers a retry.
// No number of decimal places is assumed anywhere: an amount in a currency whose decimals are not known is neither converted nor sent.
function Tabs({initial,embed=false}:{initial:Tab;embed?:boolean}){
 const {t,lang}=useBilling();
 const pathname=usePathname();
 const [tab,setTab]=useState<Tab>(initial);
 // What the previous step hands to the next one (invoice to the cashier, payment to the receipt). Memory only, cleared when another page is picked from a menu.
 const [carry,setCarry]=useState<Carry>({});
 const [queueTotal,setQueueTotal]=useState(0);
 const [queueItems,setQueueItems]=useState<QueueRow[]>([]);
 const [newQueueIds,setNewQueueIds]=useState<string[]>([]);
 const [admittedFolioCount,setAdmittedFolioCount]=useState(0);
 const [queueTick,setQueueTick]=useState(0);
 const seenQueueRef=useRef<Set<string>|null>(null);

 useEffect(()=>{
  if(typeof window!=="undefined"){
   const resolved=billingTabForHref(window.location.pathname+window.location.search+window.location.hash);
   if(resolved&&TABS.includes(resolved as Tab)){setTab(resolved as Tab);return;}
  }
  setTab(initial);
 },[initial,pathname]);
 useEffect(()=>{
  const ctl=new AbortController();
  void call<{total?:number;items?:QueueRow[]}>("GET","worklists/unpaid",{signal:ctl.signal,query:{limit:50}}).then(r=>{
   if(ctl.signal.aborted||!r.ok||!r.data)return;
   const items=Array.isArray(r.data.items)?r.data.items:[];
   const total=Number(r.data.total??items.length);
   const currentIds=new Set(items.map(i=>i.invoiceId));
   setQueueTotal(total);
   setQueueItems(items);
   if(seenQueueRef.current===null){
    seenQueueRef.current=currentIds;
    return;
   }
   const arrivals:string[]=[];
   for(const id of currentIds){
    if(!seenQueueRef.current.has(id)){
     seenQueueRef.current.add(id);
     arrivals.push(id);
    }
   }
   setNewQueueIds(prev=>{
    const active=prev.filter(id=>currentIds.has(id));
    if(arrivals.length===0&&active.length===prev.length)return prev;
    return [...arrivals,...active.filter(id=>!arrivals.includes(id))];
   });
  });
  void call<{summary?:{admittedCount?:number;unclearInpatientCount?:number}}>("GET","worklists/patient-debt",{signal:ctl.signal,query:{kind:"INPATIENTS"}}).then(r=>{
   if(ctl.signal.aborted||!r.ok||!r.data?.summary)return;
   setAdmittedFolioCount(Number(r.data.summary.unclearInpatientCount??r.data.summary.admittedCount??0));
  });
  return()=>ctl.abort();
 },[queueTick]);

 const refreshQueue=useCallback(()=>setQueueTick(n=>n+1),[]);
 useAutoRefresh(refreshQueue,true,4000);
 useEffect(()=>{
  const onChanged=()=>refreshQueue();
  window.addEventListener("medicuria:m19-queue-changed",onChanged);
  return()=>window.removeEventListener("medicuria:m19-queue-changed",onChanged);
 },[refreshQueue]);

 const ackQueueAlerts=useCallback((id?:string)=>{
  if(id)setNewQueueIds(prev=>prev.filter(x=>x!==id));
  else setNewQueueIds([]);
 },[]);

 useEffect(()=>{
  const fromLocation=()=>{
   const u=new URL(window.location.href);
   const resolved=billingTabForHref(u.pathname+u.search+u.hash);
   if(!resolved||!TABS.includes(resolved as Tab))return; // Back to another workspace is not a billing tab change.
   const next=resolved as Tab;
   setTab(next);
   if(embed)return;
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
  const raf=requestAnimationFrame(fromLocation);
  window.addEventListener("popstate",fromLocation);
  window.addEventListener("hashchange",fromLocation);
  window.addEventListener("medicuria:navigation-intent",onIntent);
  return()=>{
   cancelAnimationFrame(raf);
   window.removeEventListener("popstate",fromLocation);
   window.removeEventListener("hashchange",fromLocation);
   window.removeEventListener("medicuria:navigation-intent",onIntent);
  };
 },[initial,pathname,embed]);
 const show=useCallback((x:Tab,next:Carry)=>{
  setCarry(next);setTab(x);
  if(embed)return;
  const target=new URL(billingTabPath(x),window.location.origin);
  const u=new URL(window.location.href);
  u.pathname=target.pathname;u.searchParams.delete("screen");
  if(target.searchParams.has("tab"))u.searchParams.set("tab",target.searchParams.get("tab")!);
  else u.searchParams.delete("tab");
  u.hash="";
  window.history.pushState(null,"",u.pathname+u.search);
  window.dispatchEvent(new Event("medicuria:navigation-change"));
 },[embed]);
 const flow=useMemo(()=>({carry,go:(x:string,next:Carry={})=>{if(TABS.includes(x as Tab))show(x as Tab,next);},queueTotal,newQueueIds,ackQueueAlerts,refreshQueue}),[carry,show,queueTotal,newQueueIds,ackQueueAlerts,refreshQueue]);
 const isVirtualTab=tab==="setup"||tab==="folios"||tab==="ledger"||tab==="expenses"||tab==="verify";
 const strip=TABS;
 const onKey=(e:React.KeyboardEvent,i:number)=>{
  const n=e.key==="ArrowRight"?(i+1)%strip.length:e.key==="ArrowLeft"?(i+strip.length-1)%strip.length:-1;
  if(n>=0){e.preventDefault();show(strip[n],{});document.getElementById("m19-tab-"+strip[n])?.focus();}
 };
 const title=isVirtualTab?t("tab."+tab):screenLabel("M19-"+tab,lang);
 const newItems=queueItems.filter(i=>newQueueIds.includes(i.invoiceId));
 return <BillingFlow.Provider value={flow}>
  <header className={styles.header}>
   {embed?<h2 id="m19-title" className={styles.title}>{title}</h2>:<h1 id="m19-title" className={styles.title}>{title}</h1>}
   <OutsideShell><LanguageChoice/></OutsideShell>
  </header>
  {strip.length>1&&<div role="tablist" aria-label={t("app.title")} className={styles.tabs}>
   {strip.map((x,i)=>{const Icon=TAB_ICON[x];const isVirtual=x==="setup"||x==="folios"||x==="ledger"||x==="expenses"||x==="verify";const screenIdAttr=!embed&&!isVirtual&&(tab===x||(isVirtualTab&&x==="S01"))?"M19-"+x:undefined;return <button key={x} data-screen-id={screenIdAttr} id={"m19-tab-"+x} type="button" role="tab" className={styles.tab} aria-selected={tab===x} aria-controls="m19-panel" tabIndex={tab===x?0:-1}
    onClick={()=>show(x,{})} onKeyDown={e=>onKey(e,i)}><Icon aria-hidden="true"/>{t("tab."+x)}
    {x==="folios"&&admittedFolioCount>0&&<span className={styles.tabBadge}>{admittedFolioCount}</span>}
    {x==="S04"&&(newQueueIds.length>0
     ?<span className={`${styles.tabBadge} ${styles.tabBadgeHot}`} aria-label={t(newQueueIds.length===1?"s04.newAlertOne":"s04.newAlertMany",{n:newQueueIds.length})}>{t("s04.newBadge",{n:newQueueIds.length})}</span>
     :queueTotal>0?<span className={styles.tabBadge}>{queueTotal}</span>:null)}
   </button>;})}
  </div>}
  {tab!=="S04"&&newItems.length>0&&<div role="status" aria-live="polite" className={styles.liveAlertBanner}>
   <div className={styles.liveAlertHead}>
    <BellRing className={styles.liveAlertIcon} size={20} aria-hidden="true"/>
    <div>
     <strong>{t(newItems.length===1?"s04.newAlertOne":"s04.newAlertMany",{n:newItems.length})}</strong>
     <p className={styles.liveAlertList}>{newItems.slice(0,3).map(i=>[i.patientName,i.orderSummary||i.invoiceNumber].filter(Boolean).join(" — ")).join(" · ")}</p>
    </div>
   </div>
   <div className={styles.row}>
    <button type="button" className={styles.btn} onClick={()=>show("S04",{})}><ArrowRight aria-hidden="true"/>{t("s04.openQueue")}</button>
    <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>ackQueueAlerts()}><X aria-hidden="true"/>{t("s04.ackAlert")}</button>
   </div>
  </div>}
  <div id="m19-panel" className={styles.stack} role={strip.length>1?"tabpanel":undefined} aria-labelledby="m19-title">
   {tab==="S01"&&<S01/>}{tab==="folios"&&<PatientFoliosScreen/>}{tab==="S02"&&<S02/>}{tab==="S03"&&<S03/>}{tab==="S04"&&<S04/>}
   {tab==="S05"&&<S05/>}{tab==="S06"&&<S06/>}{tab==="S07"&&<S07/>}{tab==="ledger"&&<LedgerScreen/>}{tab==="expenses"&&<ExpensesReconciliationScreen/>}{tab==="verify"&&<VerifyPanel/>}{tab==="setup"&&<Setup/>}
  </div>
 </BillingFlow.Provider>;
}
function LanguageChoice(){
 const {t,lang,setLang}=useBilling();
 return <div className={styles.field}><label htmlFor="m19-lang">{t("lang.label")}</label>
  <select id="m19-lang" className={styles.input} value={lang} onChange={e=>setLang(e.target.value)}><option value="en">English</option><option value="fr">Français</option></select></div>;
}
export function BillingWorkbench({initial="S01",embed=false}:{initial?:Tab;embed?:boolean}){
 return <Frame><Tabs initial={initial} embed={embed}/></Frame>;
}
