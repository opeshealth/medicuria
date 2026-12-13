"use client";
/**
 * Stock requests, as drawn (the shared department "Stock requests" layer of 1-cashier-billing-finance.html): the department's requests to the
 * stock office, by state, with search. The list is the stock office's own (M22 items of kind STOCK_REQUEST), read the same way as on the
 * reception desk; "New request" opens the stock office's request screen. Nothing is kept in the browser.
 */
import {useEffect,useState} from "react";
import {Package,Plus} from "./icons";
import {Badge,Btn,Head,List,Note,Page} from "./Kit";
import type {Col} from "./Kit";
import {str,useFmt} from "./data";
import type {Row as R} from "./data";
import {useW} from "./words";

const NEW_REQUEST="/workforce/stores/stock-request-and-issue";
const WORD:Record<string,string>={STOCK_REQUESTED:"Submitted",STOCK_APPROVED:"Approved",STOCK_FULFILLED:"Issued",STOCK_CANCELLED:"Cancelled"};
export function StockRequests(){
 const w=useW();const f=useFmt();const [s,setS]=useState<{rows:R[];failure?:number;loading:boolean}>({rows:[],loading:true});
 useEffect(()=>{const ctl=new AbortController();
  void fetch("/api/operations/proxy/M22/items?limit=50",{signal:ctl.signal,credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
   .then(async r=>{if(!r.ok){setS({rows:[],failure:r.status,loading:false});return;}const d=await r.json() as unknown;const items=Array.isArray(d)?d as R[]:Array.isArray((d as {items?:unknown})?.items)?(d as {items:R[]}).items:[];
    setS({rows:items.filter(i=>i.recordType==="STOCK_REQUEST"),loading:false});})
   .catch(()=>{if(!ctl.signal.aborted)setS({rows:[],failure:0,loading:false});});
  return()=>ctl.abort();},[]);
 const fld=(i:R,k:string)=>{const v=(i.fields as R|undefined)?.[k];return typeof v==="string"||typeof v==="number"?String(v):"";};
 const state=(i:R)=>WORD[str(i.status)]??"Draft";
 const cols:Col<R>[]=[{t:w("Request"),f:i=><><b>{str(i.id).slice(0,8).toUpperCase()}</b><small>{f.day(i.createdAt)}</small></>,sort:i=>str(i.createdAt)},
  {t:w("Items"),f:i=><>{fld(i,"title")||fld(i,"sku")||w("No items")}<small>{[fld(i,"quantity"),fld(i,"unit")].filter(Boolean).join(" ")}</small></>},
  {t:w("Needed by"),f:i=>fld(i,"neededBy")||"—"},{t:w("Priority"),f:i=>fld(i,"priority")?<Badge s={fld(i,"priority")}/>:"—"},{t:w("Status"),f:i=><Badge s={state(i)}/>}];
 return <Page>
  <Head icon={<Package aria-hidden="true"/>} title={w("Stock requests")} sub={w("Requests sent to the stock office")}>
   <Btn kind="p" label={w("New request")} icon={<Plus aria-hidden="true"/>} onClick={()=>{window.location.href=NEW_REQUEST;}}/></Head>
  {s.failure!==undefined&&<Note tone="urg">{s.failure===403?w("Your job does not send stock requests."):w("The stock office is not answering")}</Note>}
  <List label={w("Stock requests")} rows={s.rows} cols={cols} rowKey={i=>str(i.id)} per={10} search={i=>str(i.id)+" "+fld(i,"title")+" "+fld(i,"sku")+" "+fld(i,"reason")}
   chips={["Draft","Submitted","Approved","Issued","Cancelled"].map(k=>({key:k,label:w(k)}))} chipOf={i=>[state(i)]}
   empty={s.rows.length?w("No request matches this filter."):w("No stock requests yet. Use New request to ask the stock office for items.")}/>
 </Page>;
}
