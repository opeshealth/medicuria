"use client";
/** What cannot be charged: prescriptions without a quantity (Charges and the cashier desk), and active services without a price (Billing setup and the price list). Both read only (BillingGaps.java). */
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {useOptionLabel} from "../ui";
import {Card,Note,Who} from "./Kit";
import {listOf,str,useFmt,useGet} from "./data";
import type {Row as R} from "./data";
import {useW} from "./words";

/** Prescriptions without a quantity to give: nothing can be charged until the doctor writes it. Shown only when there is one, or when it cannot be read. */
export function QuantityMissing(){
 const w=useW();const f=useFmt();const read=useGet<{read?:boolean;configured?:boolean;items?:R[]}>("worklists/quantity-missing");const items=listOf(read.data?.items);const names=usePatientNames(items.map(r=>str(r.patientRef)));
 if(read.failure||read.data?.read===false&&read.data.configured!==false)return <Note tone="warn">{w("Prescriptions without a quantity could not be read.")}</Note>;
 if(!items.length)return null;
 return <Card title={w("Quantity missing")}><p>{w("The doctor has not written how much medicine to give, so it cannot be charged. Send the patient back to the doctor who prescribed it: the charge appears as soon as the quantity is written.")}</p>
  <table className={"list-rows cx-tb"}><caption className="sr">{w("Quantity missing")}</caption><thead><tr><th scope="col">{w("Patient")}</th><th scope="col">{w("Prescription")}</th><th scope="col">{w("Date")}</th><th scope="col">{w("Who fills it")}</th></tr></thead>
   <tbody>{items.map(r=><tr key={str(r.prescriptionRef)}><td data-l={w("Patient")}><Who n={names(r.patientRef)}/></td><td data-l={w("Prescription")}>{str(r.prescriptionRef).slice(0,8).toUpperCase()}</td><td data-l={w("Date")}>{f.day(r.occurredAt)} {f.time(r.occurredAt)}</td><td data-l={w("Who fills it")}>{w("The prescribing doctor")}</td></tr>)}</tbody></table></Card>;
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
  {read.failure?<Note tone="urg">{w("The billing service is not answering")}</Note>:!read.data?<p>{w("Searching…")}</p>:<>
   {unread.length>0&&<Note tone="warn">{w("Could not be read:")} {unread.map(k=>opt(k)).join(", ")}</Note>}
   {counts.length>0&&(items.length?<Note tone="warn">{w("Without a price:")} <b>{items.length}</b> · {counts.map(([k,c])=>opt(k)+" "+(c.withoutPrice??0)+"/"+(c.active??0)).join(" · ")}</Note>:<Note tone="ok">{w("Every active service that was read has a price.")}</Note>)}
   {items.length>0&&<details><summary>{w("Show the list")}</summary><table className="list-rows cx-tb"><caption className="sr">{w("Services without a price")}</caption><thead><tr><th scope="col">{w("Kind")}</th><th scope="col">{w("Name")}</th><th scope="col">{w("Code")}</th></tr></thead>
    <tbody>{items.map(r=><tr key={str(r.sourceKind)+str(r.sourceCode)}><td data-l={w("Kind")}>{opt(str(r.sourceKind))}</td><td data-l={w("Name")}>{str(r.name)}</td><td data-l={w("Code")}><code>{str(r.sourceCode)}</code></td></tr>)}</tbody></table></details>}
  </>}
 </Card>;
}
