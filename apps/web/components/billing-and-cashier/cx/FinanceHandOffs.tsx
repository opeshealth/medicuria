"use client";
/**
 * Three lists for finance about money facts that travel between services: the stock journals of the stores and when the accounts last took them in, the billing
 * messages that could not be delivered, and the insurer payments that still wait in the clearing account. The server decides every right; here a button
 * only says beforehand why it is closed.
 */
import {useEffect,useState} from "react";
import {Landmark,RefreshCw,Send} from "./icons";
import {call} from "../../../lib/billing-and-cashier/client";
import {api as insApi} from "../../../lib/insurance/client";
import {readFailed} from "../../../lib/billing-and-cashier/read-failed";
import {useBilling,useBillingFlow} from "../ui";
import {Actions,Btn,Card,Form,Note,useToast} from "./Kit";
import type {Act} from "./Kit";
import {listOf,numv,str,useFmt,useGet,useTenders} from "./data";
import type {Row as R} from "./data";
import {refusal} from "./CashierDesk";
import {useW} from "./words";

/** Why a stock journal waits: the service's code with its detail (the accounts, or the month) as a sentence. */
export function journalWait(w:(s:string)=>string,code:string):string{
 const at=code.indexOf(":"),kind=at<0?code:code.slice(0,at),detail=at<0?"":code.slice(at+1).replace(/,/g,", ");
 if(!code)return w("Ready for the accounts");
 if(kind==="ledger_account_not_active")return w("These accounts are not set up yet. The finance manager adds them in Billing setup, Ledger accounts:")+" "+detail;
 if(kind==="period_locked")return w("The month is locked in the books:")+" "+detail;
 if(kind==="currency_not_configured")return refusal(w,kind);
 return w("The accounts could not take this journal. Tell the administrator.");
}
/** When the accounts last took in the stock journals of the stores, what waits and why. Draws nothing where the stores have sent nothing yet. */
export function StoresJournalState({onPosted}:{onPosted:()=>void}){
 const w=useW(),f=useFmt(),flow=useBillingFlow(),toast=useToast();
 const [tick,setTick]=useState(0),[open,setOpen]=useState<string|null>(null);
 const read=useGet<{items?:R[];imported?:R[];automatic?:R}>("ledger/stores-journal",undefined,[tick]);
 if(read.failure)return <Card title={w("Stock journals from the stores")}><Note tone="urg">{w(readFailed(read.failure))}</Note></Card>;
 if(!read.data)return null;
 const waiting=listOf(read.data.items),last=listOf(read.data.imported)[0],auto=read.data.automatic??{},every=numv(auto.everyMinutes);
 if(!waiting.length&&!last)return null;
 const take:Act={id:"take",label:w("Take in now"),icon:<RefreshCw aria-hidden="true"/>,disabled:flow.can("m19:post")?undefined:w("Your job does not post to the books."),
  form:{title:w("Take the stock journals into the accounts"),ok:w("Take in now"),icon:<RefreshCw aria-hidden="true"/>,info:w("Each journal is posted once. One that still waits for an account or an open month stays in the list."),fields:[],
   run:async()=>{const r=await call<{imported?:R[]}>("POST","ledger/stores-journal/import");if(!r.ok)return refusal(w,r.code);setTick(x=>x+1);if(listOf(r.data.imported).length)onPosted();return "";}}};
 return <Card title={w("Stock journals from the stores")}>
  <p>{every>0?w("The accounts take them in by themselves. Minutes between two times:")+" "+every+".":w("The automatic import is switched off in the settings.")}
   {str(auto.lastRunAt)&&<> {w("Last time:")} {f.when(auto.lastRunAt)}.</>}{last&&<> {w("Last journal taken in:")} {f.when(last.importedAt)}.</>}</p>
  {str(auto.error)&&<Note tone="urg">{w("The last automatic import failed.")+" "+journalWait(w,str(auto.error))}</Note>}
  {waiting.length>0&&<><table className="list-rows cx-tb"><caption className="sr">{w("Stock journals that wait")}</caption>
   <thead><tr>{["Month","Amount","Why it waits"].map(h=><th key={h} scope="col">{w(h)}</th>)}</tr></thead>
   <tbody>{waiting.map(x=><tr key={str(x.outboxEventId)}><td data-label={w("Month")} data-primary="">{str(x.month).slice(0,7)}</td><td data-label={w("Amount")} className="tnum">{f.money(x.totalMinor,str(x.currency).trim())}</td>
    <td data-label={w("Why it waits")}>{journalWait(w,str(x.waitingFor))}</td></tr>)}</tbody></table>
   <Actions items={[take]} open={open} setOpen={setOpen} onDone={toast.show}/></>}
  {toast.node}</Card>;
}

/** What a billing message is about, from the service's event name (m19.payment.confirmed): never the stored name itself. */
const ABOUT:Record<string,string>={charge:"Charge",payment:"Payment",invoice:"Invoice",deposit:"Deposit",deposit_refund:"Refund",refund:"Refund",shift:"Shift",payer_allocation:"Insurer share",expense:"Supplier bill",journal:"Ledger entry",stores_journal:"Ledger entry",clearance:"Payment clearance"};
export const messageAbout=(eventType:string)=>ABOUT[eventType.split(".")[1]??""]??"Billing message";
/** Billing messages another system did not take after every try, each with "Send again". Draws nothing when there are none. */
export function FailedMessages(){
 const w=useW(),f=useFmt(),flow=useBillingFlow(),toast=useToast();
 const [tick,setTick]=useState(0),[busy,setBusy]=useState("");
 const read=useGet<R[]>("relay/deliveries",{state:"DEAD"},[tick]);
 if(read.failure)return <Card title={w("Billing messages that were not delivered")}><Note tone="urg">{w(readFailed(read.failure))}</Note></Card>;
 const rows=listOf(read.data);if(!rows.length)return <>{toast.node}</>;
 const closed=flow.can("m19:relay_admin")?undefined:w("Your job does not send these messages again. The finance manager does it.");
 const again=async(id:string)=>{if(busy)return;setBusy(id);
  const r=await call("POST","relay/deliveries/"+id+"/requeue").finally(()=>setBusy(""));
  if(r.ok)toast.show(w("It will be sent again in a moment."));else toast.fail(r.code==="invalid_state"?w("This message is already being sent again."):refusal(w,r.code));
  if(r.ok||r.code==="invalid_state")setTick(x=>x+1);};
 return <Card title={w("Billing messages that were not delivered")}><p>{w("Another system did not take these messages. Nothing is lost in billing: send them again when that system answers.")}</p>
  <table className="list-rows cx-tb"><caption className="sr">{w("Billing messages that were not delivered")}</caption>
   <thead><tr>{["About","For","Stopped on","Tries"].map(h=><th key={h} scope="col">{w(h)}</th>)}<th scope="col"><span className="sr">{w("Action")}</span></th></tr></thead>
   <tbody>{rows.map(x=>{const id=str(x.deliveryId);return <tr key={id}><td data-label={w("About")} data-primary="">{w(messageAbout(str(x.eventType)))}</td><td data-label={w("For")}>{str(x.consumerId)}</td>
    <td data-label={w("Stopped on")} className="tnum">{f.when(x.deadAt)}</td><td data-label={w("Tries")} className="tnum">{numv(x.attempts)}</td>
    <td><Btn label={busy===id?w("Working…"):w("Send again")} icon={<Send aria-hidden="true"/>} disabled={!!closed||!!busy} reason={closed} onClick={()=>void again(id)}/></td></tr>;})}</tbody></table>
  {toast.node}</Card>;
}

/** Insurer payments recorded on invoices whose money was not yet placed in the bank or cash account it arrived in. Draws nothing when there are none. */
export function InsurerMoneyToClear({onDone}:{onDone:()=>void}){
 const w=useW(),f=useFmt(),flow=useBillingFlow(),{lang}=useBilling(),ways=useTenders(),toast=useToast();
 const [tick,setTick]=useState(0),[chosen,setChosen]=useState(""),[insurers,setInsurers]=useState<Map<string,string>>(new Map());
 const read=useGet<R[]>("worklists/uncleared-settlements",undefined,[tick]);
 const rows=listOf(read.data),any=rows.length>0;
 useEffect(()=>{if(!any)return;let live=true;void insApi<R[]>("GET","payers",{query:{limit:100}}).then(r=>{if(live&&r.ok)setInsurers(new Map(listOf(r.data).map(p=>[str(p.id),str(p.name)])));});return()=>{live=false;};},[any]);
 if(read.failure)return <Card title={w("Insurer payments to place in an account")}><Note tone="urg">{w(readFailed(read.failure))}</Note></Card>;
 if(!any)return <>{toast.node}</>;
 const closed=flow.can("m19:payer")?undefined:w("Your job does not place insurer payments in an account. The administrator gives this right.");
 const insurer=(ref:unknown)=>insurers.get(str(ref))||(/^[0-9a-f-]{36}$/i.test(str(ref))?w("Insurer, name not read"):str(ref)||"—");
 const row=rows.find(x=>str(x.allocationId)===chosen);
 // A way of paying that the provider confirms is settled from the provider's own file: the service refuses it here.
 const places=ways.active.filter(t=>(t.requires_gateway??t.requiresGateway)!==true).map(t=>({v:str(t.code),l:ways.name(t.code)}));
 return <Card title={w("Insurer payments to place in an account")}><p>{w("The insurer paid, and the money still stands in the waiting account. Say where it arrived.")}</p>
  <table className="list-rows cx-tb"><caption className="sr">{w("Insurer payments to place in an account")}</caption>
   <thead><tr>{["Insurer","Reference","Recorded on","Amount"].map(h=><th key={h} scope="col">{w(h)}</th>)}<th scope="col"><span className="sr">{w("Action")}</span></th></tr></thead>
   <tbody>{rows.map(x=>{const id=str(x.allocationId);return <tr key={id}><td data-label={w("Insurer")} data-primary="">{insurer(x.payerRef)}</td><td data-label={w("Reference")}>{str(x.settlementRef)||"—"}</td>
    <td data-label={w("Recorded on")} className="tnum">{f.day(x.settledAt)}</td><td data-label={w("Amount")} className="tnum">{f.money(x.amountMinor,str(x.currency).trim())}</td>
    <td><Btn label={w("Place the money")} icon={<Landmark aria-hidden="true"/>} disabled={!!closed} reason={closed} pressed={chosen===id} onClick={()=>setChosen(chosen===id?"":id)}/></td></tr>;})}</tbody></table>
  {closed&&<Note>{closed}</Note>}
  {rows.length>=200&&<Note tone="warn">{w("Only the first 200 are shown.")}</Note>}
  {row&&!closed&&<Form key={chosen+lang} onCancel={()=>setChosen("")} onDone={m=>{setChosen("");setTick(x=>x+1);toast.show(m);onDone();}}
   d={{title:w("Place the money")+": "+insurer(row.payerRef)+", "+f.money(row.amountMinor,str(row.currency).trim()),ok:w("Place the money"),icon:<Landmark aria-hidden="true"/>,
    fields:[{k:"way",label:w("Where the money arrived"),type:"select",options:places,none:w("No way to pay is approved yet, so no money can be taken. The finance manager sets it in Billing setup, under Ways to pay.")},
     {k:"ref",label:w("Reference on the bank statement or receipt"),type:"text",def:str(row.settlementRef)}],
    run:async o=>{const r=await call("POST",`invoices/${str(row.invoiceId)}/allocations/${str(row.allocationId)}/clear-settlement`,{body:{tenderCode:o.way,settlementRef:o.ref.trim()}});return r.ok?"":refusal(w,r.code);}}}/>}
  {toast.node}</Card>;
}
