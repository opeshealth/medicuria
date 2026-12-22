"use client";
// The drawing's own sheet first, so this page's overrides come after it.
import "../drawn/Dw1";
import {onQueueChanged} from "../../lib/billing-and-cashier/queue-events";
import {billingTabPath,billingTabForHref,screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell,useDrawnSidebar,useSidebarRoutes} from "../app-shell/ShellControls";
import {usePathname} from "next/navigation";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {ArrowRight,Banknote,BedDouble,BellRing,BookOpen,Clock,FilePlus,FileText,Inbox,Landmark,QrCode,Receipt,Settings,Undo2,Wallet,X} from "lucide-react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {call} from "../../lib/billing-and-cashier/client";
import {BillingFlow,Frame,styles,useBilling} from "./ui";
import type {Carry} from "./ui";
import {S01,S02,S03,S04,S05,S06,S07,Setup} from "./Screens";
import {reportJob} from "./DrawnPages";
import {HeadSlot} from "./DrawnKit";
import {useFacilityProfile} from "../../lib/facility-profile";
import {dayWords} from "../dashboards/cashier/finance-home";
import {PatientFoliosScreen} from "./PatientFoliosScreen";
import {LedgerScreen} from "./LedgerScreen";
import {VerifyPanel} from "./VerifyPanel";
import {ApprovalsScreen} from "./ApprovalsScreen";
import {ExpensesReconciliationScreen} from "./ExpensesReconciliationScreen";
import {ConsultationFeeQueue} from "./ConsultationFeeQueue";
import {drawnHead} from "./drawn-heads";
import drawn from "./drawn-classes";
/* total-cashier (13 Dec 2026): the drawn pages, styled with the drawing's own CSS (cx/cx.module.css). */
import {CashierDesk} from "./cx/CashierDesk";
import {ReceiptsRefunds} from "./cx/ReceiptsRefunds";
import {MyShift} from "./cx/MyShift";
import {CheckDocument} from "./cx/CheckDocument";
import {PriceListPage} from "./cx/PriceListPage";
import {Reports as DrawnReports} from "./cx/Reports";
import {Help as DrawnHelp} from "./cx/Help";
import {Approvals as DrawnApprovals} from "./cx/Approvals";
import {Charges as DrawnCharges,Invoices as DrawnInvoices,PatientAccounts} from "./cx/Accounts";
import {BankReconciliation,Expenses as DrawnExpenses,Ledger as DrawnLedger} from "./cx/Books";
import {BillingSetup} from "./cx/Setup";
import {StockRequests as DrawnStock} from "./cx/Stock";
/** Expenses and Bank reconciliation share the old ?tab=expenses route; the drawn menu opens reconciliation with &view=reconciliation. */
function ExpensesOrReconciliation(){
 const rec=typeof window!=="undefined"&&new URL(window.location.href).searchParams.get("view")==="reconciliation";
 return rec?<BankReconciliation/>:<DrawnExpenses/>;
}
/** With the drawn sidebar (cashier, billing officer, finance manager), these tabs show only the drawn page: no old header, tab strip, alert banner or
 * old screen. Without the drawn sidebar the workbench is unchanged. */
const CX:Partial<Record<string,()=>React.JSX.Element>>={S04:CashierDesk,S05:ReceiptsRefunds,S06:ReceiptsRefunds,S07:MyShift,verify:CheckDocument,prices:PriceListPage,reports:DrawnReports,help:DrawnHelp,approvals:DrawnApprovals,
 S01:PatientAccounts,folios:PatientAccounts,S02:DrawnCharges,S03:DrawnInvoices,ledger:DrawnLedger,expenses:ExpensesOrReconciliation,setup:BillingSetup,stock:DrawnStock};
/* end total-cashier */

// Expenses and bank reconciliation (the owner's design) are offered; billing has no expense or reconciliation routes yet, so the page
// shows the service's refusal until those routes exist (see AWAITING_SERVER_ROUTES in lib/billing-and-cashier/proxy-policy.ts).
const TABS=["S01","folios","S02","S03","S04","S05","S06","S07","approvals","ledger","expenses","verify","setup","prices","reports","help","stock"] as const;
/** Pages of the owner's drawing that only the drawn menus open (?tab=prices|reports|help|stock-requests); they are never added to the tab strip. */
const DRAWN_ONLY:readonly Tab[]=["prices","reports","help","stock"];
const QUERY_OF:Partial<Record<Tab,string>>={approvals:"approvals",prices:"prices",reports:"reports",help:"help",stock:"stock-requests"};
export type Tab=(typeof TABS)[number];
const TAB_ICON:Record<Tab,typeof Wallet>={S01:Wallet,folios:BedDouble,S02:FilePlus,S03:FileText,S04:Banknote,S05:Receipt,S06:Undo2,S07:Clock,approvals:Inbox,ledger:BookOpen,expenses:Landmark,verify:QrCode,setup:Settings,prices:Settings,reports:BookOpen,help:Inbox,stock:Inbox};
/**
 * Which billing permissions make a page useful. A page is offered when the person holds at least one of them; the service still
 * checks every action. "verify" needs only read access. When the permissions cannot be read, every page is offered (fail-open for
 * display only: the service refuses what the person may not do).
 */
const TAB_NEEDS:Record<Tab,readonly string[]>={
 S01:["m19:capture","m19:invoice","m19:coverage_request","m19:coverage_approve","m19:print"],
 folios:["m19:invoice","m19:cashier","m19:print"],
 S02:["m19:capture","m19:post","m19:reverse_charge","m19:discount_approve"],
 S03:["m19:invoice","m19:issue","m19:cancel_invoice","m19:dispute","m19:dispute_resolve","m19:print"],
 S04:["m19:cashier"],
 S05:["m19:cashier","m19:print"],
 S06:["m19:refund_request","m19:refund_approve","m19:cashier"],
 S07:["m19:cashier","m19:shift_approve","m19:print"],
 approvals:["m19:config_approve","m19:discount_approve","m19:refund_approve","m19:shift_approve","m19:coverage_approve","m19:issue","m19:dispute_resolve"],
 ledger:["m19:post","m19:config","m19:config_approve","m19:shift_approve"],
 expenses:["m19:post","m19:config","m19:config_approve","m19:shift_approve"],
 verify:["m19:read"],
 setup:["m19:config","m19:config_approve"],
 // The drawn pages: the price list is read with m19:read (the service checks it); Reports, Help and Stock requests are open to every billing job.
 prices:["m19:read","m19:config","m19:config_approve"],reports:["m19:read"],help:["m19:read"],stock:["m19:read"]
};
export function tabAllowed(x:Tab,perms:readonly string[]|null){return perms===null||TAB_NEEDS[x].some(p=>perms.includes(p));}
// The approvals inbox and the drawn pages (price list, reports, help, stock requests) have no screen address of their own: they live on the billing
// page as ?tab=approvals, ?tab=prices, ?tab=reports, ?tab=help and ?tab=stock-requests.
function tabPath(x:Tab){const q=QUERY_OF[x];return q?billingTabPath("S01").split("?")[0]+"?tab="+q:billingTabPath(x);}
function tabForHref(href:string):string|null{
 const u=new URL(href,"http://local");
 const q=u.searchParams.get("tab");
 const own=(Object.keys(QUERY_OF) as Tab[]).find(k=>QUERY_OF[k]===q);
 if(own&&billingTabForHref(href)==="S01")return own;
 return billingTabForHref(href);
}
type QueueRow={rowId?:string;invoiceId:string;invoiceNumber?:string;orderSummary?:string;patientName?:string};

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
 const [unclearedFolioCount,setUnclearedFolioCount]=useState(0);
 const sidebar=useSidebarRoutes();
 const [queueTick,setQueueTick]=useState(0);
 const seenQueueRef=useRef<Set<string>|null>(null);
 // The caller's billing permissions (null until read, or when they cannot be read).
 const [perms,setPerms]=useState<string[]|null>(null);
 useEffect(()=>{
  const ctl=new AbortController();
  void call<{permissions?:unknown}>("GET","me",{signal:ctl.signal}).then(r=>{
   if(!ctl.signal.aborted&&r.ok&&Array.isArray(r.data?.permissions))setPerms((r.data.permissions as unknown[]).filter((p):p is string=>typeof p==="string"));
  });
  return()=>ctl.abort();
 },[]);

 useEffect(()=>{
  if(typeof window!=="undefined"){
   const resolved=tabForHref(window.location.pathname+window.location.search+window.location.hash);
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
   const currentIds=new Set(items.map(i=>i.rowId??i.invoiceId));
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
  void call<{total?:number}>("GET","worklists/patient-debt",{signal:ctl.signal,query:{kind:"UNCLEARED",limit:1}}).then(r=>{
   if(ctl.signal.aborted||!r.ok)return;
   setUnclearedFolioCount(Number(r.data?.total??0));
  });
  return()=>ctl.abort();
 },[queueTick]);

 const refreshQueue=useCallback(()=>setQueueTick(n=>n+1),[]);
 useAutoRefresh(refreshQueue,true,4000);
 useEffect(()=>{
  return onQueueChanged(()=>refreshQueue());
 },[refreshQueue]);

 const ackQueueAlerts=useCallback((id?:string)=>{
  if(id)setNewQueueIds(prev=>prev.filter(x=>x!==id));
  else setNewQueueIds([]);
 },[]);

 useEffect(()=>{
  const fromLocation=()=>{
   const u=new URL(window.location.href);
   const resolved=tabForHref(u.pathname+u.search+u.hash);
   if(!resolved||!TABS.includes(resolved as Tab))return; // Back to another workspace is not a billing tab change.
   const next=resolved as Tab;
   setTab(next);
   if(embed)return;
   const target=new URL(tabPath(next),window.location.origin);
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
   const name=tabForHref(u.pathname+u.search+u.hash);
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
  const target=new URL(tabPath(x),window.location.origin);
  const u=new URL(window.location.href);
  u.pathname=target.pathname;u.searchParams.delete("screen");
  if(target.searchParams.has("tab"))u.searchParams.set("tab",target.searchParams.get("tab")!);
  else u.searchParams.delete("tab");
  u.hash="";
  window.history.pushState(null,"",u.pathname+u.search);
  window.dispatchEvent(new Event("medicuria:navigation-change"));
 },[embed]);
 const can=useCallback((p:string)=>perms===null||perms.includes(p),[perms]);
 const flow=useMemo(()=>({carry,go:(x:string,next:Carry={})=>{if(TABS.includes(x as Tab))show(x as Tab,next);},queueTotal,newQueueIds,ackQueueAlerts,refreshQueue,can}),[carry,show,queueTotal,newQueueIds,ackQueueAlerts,refreshQueue,can]);
 const isVirtualTab=tab==="setup"||tab==="folios"||tab==="ledger"||tab==="verify"||tab==="approvals"||tab==="expenses"||DRAWN_ONLY.includes(tab);
 // The owner's drawing has no tab strip: with a drawn sidebar (cashier, billing officer, finance manager and the other drawn jobs) the strip is not
 // shown, and each page the drawn menu lacks is reached where the drawing puts that work (folios from Patient accounts and the Cashier desk,
 // refunds on Receipts & refunds, ledger and expenses from Patient accounts) or through All work areas. Without a drawn sidebar the strip stays as it
 // was: it offers only the pages the role menu does not have, and only those this person's billing permissions make useful (the open page stays).
 const drawnMenu=useDrawnSidebar();
 const strip=drawnMenu?[]:TABS.filter(x=>!DRAWN_ONLY.includes(x)&&(x===tab||(!sidebar.includes(tabPath(x))&&tabAllowed(x,perms))));
 const onKey=(e:React.KeyboardEvent,i:number)=>{
  const n=e.key==="ArrowRight"?(i+1)%strip.length:e.key==="ArrowLeft"?(i+strip.length-1)%strip.length:-1;
  if(n>=0){e.preventDefault();show(strip[n],{});document.getElementById("m19-tab-"+strip[n])?.focus();}
 };
 // The page head as drawn (1-cashier-billing-finance.html): the drawn page name with its mark, the line under it, and the page's drawn actions at the right.
 const profile=useFacilityProfile();
 const job=reportJob(can);
 const head=drawnHead(tab,lang),HeadIcon=head.icon;
 const day=dayWords(new Date(),lang==="fr"?"fr":"en",profile.timeZone).replace(/^(\w+),/,"$1");
 const sub=tab==="reports"?(job==="C"?t("dw.myTakings")+", "+day:[profile.values.hospitalName,day].filter(Boolean).join(" · "))
  :tab==="stock"?t("dw.job"+job)+" · "+head.sub:head.sub;
 const title=head.title||(isVirtualTab?t("tab."+tab):screenLabel("M19-"+tab,lang));
 const [acts,setActs]=useState<HTMLDivElement|null>(null);
 const newItems=queueItems.filter(i=>newQueueIds.includes(i.rowId??i.invoiceId));
 /* total-cashier: the drawn page is the only UI on its route for the drawn jobs. */
 // Price list, Reports and Help exist only as drawn pages (the old screens were deleted by owner order); the other drawn pages replace the old ones for the drawn jobs.
 const DrawnPage=drawnMenu||tab==="prices"||tab==="reports"||tab==="help"||tab==="stock"?CX[tab]:undefined;
 if(DrawnPage)return <BillingFlow.Provider value={flow}><DrawnPage/></BillingFlow.Provider>;
 /* end total-cashier */
 return <BillingFlow.Provider value={flow}><HeadSlot.Provider value={acts}>
  <header className={styles.header}>
   <div className={drawn.headRow}>
    <div className={drawn.head} data-drawn-head>
     {tab!=="stock"&&<span className={drawn.mark} aria-hidden="true"><HeadIcon/></span>}
     <div>{embed?<h2 id="m19-title" className={styles.title}>{title}</h2>:<h1 id="m19-title" className={styles.title}>{title}</h1>}{sub&&<p>{sub}</p>}</div>
    </div>
    <div className={drawn.acts} ref={setActs} data-drawn-actions/>
   </div>
   <OutsideShell><LanguageChoice/></OutsideShell>
  </header>
  {strip.length>1&&<div role="tablist" aria-label={t("app.title")} className={styles.tabs}>
   {strip.map((x,i)=>{const Icon=TAB_ICON[x];const isVirtual=x==="setup"||x==="folios"||x==="ledger"||x==="verify"||x==="approvals"||x==="expenses";const screenIdAttr=!embed&&!isVirtual&&(tab===x||(isVirtualTab&&x==="S01"))?"M19-"+x:undefined;return <button key={x} data-screen-id={screenIdAttr} id={"m19-tab-"+x} type="button" role="tab" className={styles.tab} aria-selected={tab===x} aria-controls="m19-panel" tabIndex={tab===x?0:-1}
    onClick={()=>show(x,{})} onKeyDown={e=>onKey(e,i)}><Icon aria-hidden="true"/>{t("tab."+x)}
    {x==="folios"&&unclearedFolioCount>0&&<span className={styles.tabBadge}>{unclearedFolioCount}</span>}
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
   {tab==="S01"&&<S01/>}{tab==="folios"&&<PatientFoliosScreen/>}{tab==="S02"&&<S02/>}{tab==="S03"&&<S03/>}{tab==="S04"&&<><ConsultationFeeQueue/><S04/></>}
   {/* Receipts & refunds is one drawn page: with the drawn menu, the refund work (S06) follows the receipts on it. */}
   {tab==="S05"&&<><S05/>{drawnMenu&&tabAllowed("S06",perms)&&<S06/>}</>}{tab==="S06"&&<S06/>}{tab==="S07"&&<S07/>}{tab==="approvals"&&<ApprovalsScreen/>}{tab==="ledger"&&<LedgerScreen/>}{tab==="expenses"&&<ExpensesReconciliationScreen/>}{tab==="verify"&&<VerifyPanel/>}{tab==="setup"&&<Setup/>}
  </div>
 </HeadSlot.Provider></BillingFlow.Provider>;
}
function LanguageChoice(){
 const {t,lang,setLang}=useBilling();
 return <div className={styles.field}><label htmlFor="m19-lang">{t("lang.label")}</label>
  <select id="m19-lang" className={styles.input} value={lang} onChange={e=>setLang(e.target.value)}><option value="en">English</option><option value="fr">Français</option></select></div>;
}
export function BillingWorkbench({initial="S01",embed=false}:{initial?:Tab;embed?:boolean}){
 return <Frame><Tabs initial={initial} embed={embed}/></Frame>;
}
