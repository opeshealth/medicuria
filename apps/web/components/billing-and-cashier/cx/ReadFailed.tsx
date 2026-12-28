"use client";
/** What stands in the place of a list that could not be read, with the reason in words, and what a new hospital still has to set up before the
 * cashier can take money. The rest of the page stays usable. */
import {RefreshCw,Settings} from "lucide-react";
import type {Failure} from "../../../lib/billing-and-cashier/client";
import {useBilling,useBillingFlow} from "../ui";
import {Btn,Note} from "./Kit";
import {readFailed} from "../../../lib/billing-and-cashier/read-failed";
import {READS} from "./refusal-words";
import {useW} from "./words";

/** Nothing while the read is well. "Try again" only where asking again can help: a refusal stays a refusal. */
export function ReadFailed({failure,reload}:{failure?:Failure;reload?:()=>void}){
 const w=useW();if(!failure)return null;const again=failure.kind==="unavailable"||failure.kind==="offline"||failure.code==="workforce_grant_not_current";
 return <Note tone={failure.kind==="unavailable"?"urg":"warn"}>{w(readFailed(failure))}{reload&&again&&<> <Btn label={w(READS.again[0])} icon={<RefreshCw aria-hidden="true"/>} onClick={reload}/></>}</Note>;
}
type Ways={active:unknown[];known:boolean;failure?:Failure;reload:()=>void};
/** Why no money can be taken yet, or undefined. A list still being read closes nothing here. */
export const noWayToPay=(t:Ways):string|undefined=>t.failure?READS.tenderUnread[0]:t.known&&!t.active.length?READS.noTender[0]:undefined;
/** Said on the page before the cashier fills in a form that cannot be saved: no currency or no way to pay is approved, or one of them was not read. */
export function MoneySetup({tenders}:{tenders:Ways}){
 const w=useW();const flow=useBillingFlow();const {digits,digitsState,reloadDigits}=useBilling();
 const noCurrency=digitsState==="ready"&&!Object.keys(digits).length,missing=[noCurrency?READS.noCurrency[0]:"",!tenders.failure&&noWayToPay(tenders)||""].filter(Boolean);
 return <>
  {missing.map(m=><Note key={m} tone="warn">{w(m)}</Note>)}
  {missing.length>0&&flow.can("m19:config")&&<Btn label={w(READS.setup[0])} icon={<Settings aria-hidden="true"/>} onClick={()=>flow.go("setup")}/>}
  {(digitsState==="failed"||tenders.failure)&&<Note tone="urg">{w(tenders.failure?READS.tenderUnread[0]:"The decimal places of this currency are not known: nothing can be taken until the currency list is read.")} <Btn label={w(READS.again[0])} icon={<RefreshCw aria-hidden="true"/>} onClick={()=>{reloadDigits();tenders.reload();}}/></Note>}
 </>;
}
