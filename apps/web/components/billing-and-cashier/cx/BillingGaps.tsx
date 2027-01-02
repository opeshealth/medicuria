"use client";
/** What cannot be charged: prescriptions without a quantity (Charges and the cashier desk), and active services without a price (Billing setup and the price list). Both read only (BillingGaps.java). */
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {useOptionLabel} from "../ui";
import {Card,Note,Who} from "./Kit";
import {listOf,str,useFmt,useGet,usePaged} from "./data";
import type {Row as R} from "./data";
import {priceExpected,serviceName} from "../../../lib/billing-and-cashier/price-missing";
import {PrintListLink} from "../../print-lists/PrintListLink";
import {useW} from "./words";
import {readFailed} from "../../../lib/billing-and-cashier/read-failed";

/** Prescriptions without a quantity to give: nothing can be charged until the doctor writes it. Shown only when there is one, or when it cannot be read. */
export function QuantityMissing(){
 const w=useW();const f=useFmt();const read=useGet<{read?:boolean;configured?:boolean;items?:R[]}>("worklists/quantity-missing");const items=listOf(read.data?.items);const names=usePatientNames(items.map(r=>str(r.patientRef)));
 if(read.failure||read.data?.read===false&&read.data.configured!==false)return <Note tone="warn">{w("Prescriptions without a quantity could not be read.")}</Note>;
 if(!items.length)return null;
 return <Card title={w("Quantity missing")}><p>{w("The doctor has not written how much medicine to give, so it cannot be charged. Send the patient back to the doctor who prescribed it: the charge appears as soon as the quantity is written.")}</p>
  <table className={"list-rows cx-tb"}><caption className="sr">{w("Quantity missing")}</caption><thead><tr><th scope="col">{w("Patient")}</th><th scope="col">{w("Prescription")}</th><th scope="col">{w("Date")}</th><th scope="col">{w("Who fills it")}</th></tr></thead>
   <tbody>{items.map(r=><tr key={str(r.prescriptionRef)}><td data-l={w("Patient")}><Who n={names(r.patientRef)}/></td><td data-l={w("Prescription")}>{str(r.prescriptionRef).slice(0,8).toUpperCase()}</td><td data-l={w("Date")}>{f.day(r.occurredAt)} {f.time(r.occurredAt)}</td><td data-l={w("Who fills it")}>{w("The prescribing doctor")}</td></tr>)}</tbody></table></Card>;
}

/** What no price covers yet, for the cashier desk: read once there, oldest first, as many as one desk can use. */
export function usePriceMissing(deps:unknown[]){const r=usePaged("worklists/unpriced",{},deps,1000);return {items:priceExpected(r.items),all:r.items,failed:!!r.failure,cut:r.more.has&&!r.loading};}
/** Why a patient sent to pay has no bill: the service has no price. Named with the patient, and with who ends the wait. Shown only when there is one. */
export function PriceMissing({read}:{read:ReturnType<typeof usePriceMissing>}){
 const w=useW();const f=useFmt();const opt=useOptionLabel();const names=usePatientNames(read.items.filter(r=>!r.patientName).map(r=>str(r.patientRef)));
 if(read.failed)return <Note tone="warn">{w("Services without a price could not be read: a patient without a bill may be waiting for one.")}</Note>;
 if(!read.items.length)return null;
 return <Card title={w("No bill yet: price missing")}><p>{w("These services have no price, so there is no bill for them and no money to take. The finance manager sets the price on the Price list: the bill then appears by itself.")}</p>
  {read.cut&&<Note>{w("Only the oldest 1000 are shown.")}</Note>}
  <details open={read.items.length<=10}><summary>{w("Show the list")} ({read.items.length})</summary><table className="list-rows cx-tb"><caption className="sr">{w("No bill yet: price missing")}</caption><thead><tr><th scope="col">{w("Patient")}</th><th scope="col">{w("Service")}</th><th scope="col">{w("Date")}</th></tr></thead>
   <tbody>{read.items.map(r=><tr key={str(r.sourceKind)+str(r.sourceRef)}><td data-l={w("Patient")}><Who n={str(r.patientName)||names(r.patientRef)||w("Patient")}/></td><td data-l={w("Service")}>{serviceName(r,opt)}</td><td data-l={w("Date")}>{f.day(r.occurredAt)} {f.time(r.occurredAt)}</td></tr>)}</tbody></table></details></Card>;
}

type Gaps={total?:number;counts?:Record<string,{active?:number;withoutPrice?:number}>;unread?:string[];items?:R[]};
/**
 * Every active test, examination and medicine nobody could charge, with the count. A list that could not be read is said. `onlyGaps` (the price list, which
 * stays as drawn when every service has its price): nothing is shown while reading or when there is no gap.
 */
export function WithoutPrice({tick,onlyGaps=false}:{tick:number;onlyGaps?:boolean}){
 const w=useW();const opt=useOptionLabel();const read=useGet<Gaps>("worklists/without-price",undefined,[tick]);const items=listOf(read.data?.items),unread=read.data?.unread??[],counts=Object.entries(read.data?.counts??{});
 if(onlyGaps&&!read.failure&&(!read.data||!items.length&&!unread.length))return null;
 return <Card title={w("Services without a price")}>
  {read.failure?<Note tone="urg">{w(readFailed(read.failure))}</Note>:!read.data?<p>{w("Searching…")}</p>:<>
   {unread.length>0&&<Note tone="warn">{w("Could not be read:")} {unread.map(k=>opt(k)).join(", ")}</Note>}
   {counts.length>0&&(items.length?<Note tone="warn">{w("Without a price:")} <b>{items.length}</b> · {counts.map(([k,c])=>opt(k)+" "+(c.withoutPrice??0)+"/"+(c.active??0)).join(" · ")}</Note>:<Note tone="ok">{w("Every active service that was read has a price.")}</Note>)}
   {items.length>0&&<div className="cx-row"><PrintListLink list="billing-unpriced"/></div>}
   {items.length>0&&<details><summary>{w("Show the list")}</summary><table className="list-rows cx-tb"><caption className="sr">{w("Services without a price")}</caption><thead><tr><th scope="col">{w("Kind")}</th><th scope="col">{w("Name")}</th><th scope="col">{w("Code")}</th></tr></thead>
    <tbody>{items.map(r=><tr key={str(r.sourceKind)+str(r.sourceCode)}><td data-l={w("Kind")}>{opt(str(r.sourceKind))}</td><td data-l={w("Name")}>{str(r.name)}</td><td data-l={w("Code")}><code>{str(r.sourceCode)}</code></td></tr>)}</tbody></table></details>}
  </>}
 </Card>;
}
