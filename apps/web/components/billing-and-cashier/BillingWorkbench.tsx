"use client";
// The billing pages of the owner's drawing (1-cashier-billing-finance.html), one page for each address. The older billing screens, their tab strip and
// their headings were deleted on 22 December 2026 (owner order); every step they had is on the drawn pages in cx/.
// The drawing's own sheet first, so this page's overrides come after it.
import "../drawn/Dw1";
import {onQueueChanged} from "../../lib/billing-and-cashier/queue-events";
import {billingTabPath,billingTabForHref} from "../../lib/app-shell/workforce-routes.mjs";
import {usePathname} from "next/navigation";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {call} from "../../lib/billing-and-cashier/client";
import {watchList} from "../../lib/billing-and-cashier/watch-list";
import {BillingFlow,Frame} from "./ui";
import type {Carry} from "./ui";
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
import {fullAddress} from "../../lib/patient-context/plain-address.ts";
import {StockRequests as DrawnStock} from "./cx/Stock";
/** Expenses and Bank reconciliation share the old ?tab=expenses route; the drawn menu opens reconciliation with &view=reconciliation. */
function ExpensesOrReconciliation(){
 const rec=typeof window!=="undefined"&&new URL(fullAddress().href).searchParams.get("view")==="reconciliation";
 return rec?<BankReconciliation/>:<DrawnExpenses/>;
}
const TABS=["S01","folios","S02","S03","S04","S05","S06","S07","approvals","ledger","expenses","verify","setup","prices","reports","help","stock"] as const;
export type Tab=(typeof TABS)[number];
/** The drawn page of each billing address. Patient folios are part of Patient accounts, and refunds are part of Receipts & refunds, as drawn. */
const PAGE:Record<Tab,()=>React.JSX.Element>={S04:CashierDesk,S05:ReceiptsRefunds,S06:ReceiptsRefunds,S07:MyShift,verify:CheckDocument,prices:PriceListPage,reports:DrawnReports,help:DrawnHelp,approvals:DrawnApprovals,
 S01:PatientAccounts,folios:PatientAccounts,S02:DrawnCharges,S03:DrawnInvoices,ledger:DrawnLedger,expenses:ExpensesOrReconciliation,setup:BillingSetup,stock:DrawnStock};
const QUERY_OF:Partial<Record<Tab,string>>={approvals:"approvals",prices:"prices",reports:"reports",help:"help",stock:"stock-requests"};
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
type QueueRow={rowId?:string;invoiceId:string};

// The decimal places of each approved currency are read by Frame (ui.tsx), which also records a failed read and offers a retry.
// No number of decimal places is assumed anywhere: an amount in a currency whose decimals are not known is neither converted nor sent.
function Pages({initial,embed=false}:{initial:Tab;embed?:boolean}){
 const pathname=usePathname();
 const [tab,setTab]=useState<Tab>(initial);
 // What the previous step hands to the next one (invoice to the cashier, payment to the receipt). Memory only, cleared when another page is picked from a menu.
 const [carry,setCarry]=useState<Carry>({});
 const [newQueueIds,setNewQueueIds]=useState<string[]>([]);
 const [queueTick,setQueueTick]=useState(0);
 const seenQueueRef=useRef<Set<string>|null>(null);const queueBusy=useRef(false);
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
   const resolved=tabForHref(fullAddress().pathname+fullAddress().search+window.location.hash);
   if(resolved&&TABS.includes(resolved as Tab)){setTab(resolved as Tab);return;}
  }
  setTab(initial);
 },[initial,pathname]);
 // Every 4 seconds only the short mark of the bills is asked; the rows are read again when it is another one.
 const watch=useMemo(()=>watchList(()=>call<{mark?:string}>("GET","worklists/unpaid/mark"),()=>queueBusy.current),[]);
 // Who came to the desk since the cashier last looked: read only while the Cashier desk is open, the one page that says it.
 const atDesk=tab==="S04";
 useEffect(()=>{
  if(!atDesk)return;
  const ctl=new AbortController();queueBusy.current=true;
  void call<{total?:number;items?:QueueRow[]}>("GET","worklists/unpaid",{signal:ctl.signal,query:{limit:50}}).then(r=>{
   if(ctl.signal.aborted)return;
   queueBusy.current=false;
   if(!r.ok||!r.data){watch.forget();return;}
   const items=Array.isArray(r.data.items)?r.data.items:[];
   const currentIds=new Set(items.map(i=>i.rowId??i.invoiceId));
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
  return()=>ctl.abort();
 },[queueTick,atDesk,watch]);

 const refreshQueue=useCallback(()=>setQueueTick(n=>n+1),[]);
 // A slow answer is waited for: starting again every 4 seconds would stop each one before it arrives.
 useAutoRefresh(()=>watch.look(refreshQueue),atDesk,4000);
 useEffect(()=>{
  return onQueueChanged(()=>refreshQueue());
 },[refreshQueue]);

 const ackQueueAlerts=useCallback((id?:string)=>{
  if(id)setNewQueueIds(prev=>prev.filter(x=>x!==id));
  else setNewQueueIds([]);
 },[]);

 useEffect(()=>{
  const fromLocation=()=>{
   const u=new URL(fullAddress().href);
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
  const u=new URL(fullAddress().href);
  u.pathname=target.pathname;u.searchParams.delete("screen");
  if(target.searchParams.has("tab"))u.searchParams.set("tab",target.searchParams.get("tab")!);
  else u.searchParams.delete("tab");
  u.hash="";
  window.history.pushState(null,"",u.pathname+u.search);
  window.dispatchEvent(new Event("medicuria:navigation-change"));
 },[embed]);
 const can=useCallback((p:string)=>perms===null||perms.includes(p),[perms]);
 const flow=useMemo(()=>({carry,go:(x:string,next:Carry={})=>{if(TABS.includes(x as Tab))show(x as Tab,next);},newQueueIds,ackQueueAlerts,refreshQueue,can}),[carry,show,newQueueIds,ackQueueAlerts,refreshQueue,can]);
 const Page=PAGE[tab];
 return <BillingFlow.Provider value={flow}><Page/></BillingFlow.Provider>;
}
export function BillingWorkbench({initial="S01",embed=false}:{initial?:Tab;embed?:boolean}){
 return <Frame><Pages initial={initial} embed={embed}/></Frame>;
}
