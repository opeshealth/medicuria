"use client";
/**
 * The consultation fee: which item of the price list a patient pays on arrival, for every consultation point or for one of them. Chosen from the
 * price list (an item's "Use as consultation fee") or here in Billing setup; one person proposes, another approves. The price stays that of the item.
 */
import {useState} from "react";
import {Checks as CheckCheck,Plus,Send,Stethoscope,X} from "./icons";
import {call} from "../../../lib/billing-and-cashier/client";
import {itemName} from "../../../lib/billing-and-cashier/price-list";
import type {Page as Paged} from "../../../lib/billing-and-cashier/price-list";
import {EVERY_POINT,feePlace,feeProposal} from "../../../lib/billing-and-cashier/consultation-fee";
import type {FeeRow,FeeSetup} from "../../../lib/billing-and-cashier/consultation-fee";
import {useBilling,useBillingFlow} from "../ui";
import {Actions,Badge,Btn,Card,Note,Row} from "./Kit";
import type {Act,Field} from "./Kit";
import {RetireAsk} from "./RetireAsk";
import {str,useClosedToMe,useFmt,useGet} from "./data";
import type {Row as R} from "./data";
import {refusal} from "./CashierDesk";
import {useW} from "./words";
import {readFailed} from "../../../lib/billing-and-cashier/read-failed";

/** "Use as consultation fee" for one price item (chargeCode given), or "Set the consultation fee" with the item chosen in the form. */
export function useFeeAct({chargeCode,setup,done}:{chargeCode?:string;setup:FeeSetup|null;done:(m:string)=>void}):Act{
 const w=useW();const {lang}=useBilling();const flow=useBillingFlow();const closed=useClosedToMe();
 const find=async(q:string)=>{const r=await call<Paged<R>>("GET","config/charge-codes/page",{query:{q:q||undefined,status:"ACTIVE",limit:50}});
  return r.ok?{total:r.data.total,options:r.data.items.map(x=>({v:str(x.code),l:str(x.code)+" "+itemName({description:str(x.description),descriptionFr:str(x.description_fr)},lang)}))}:null;};
 const fields:Field[]=[...(chargeCode?[]:[{k:"item",label:w("Item"),type:"find" as const,find}]),
  {k:"point",label:w("Consultation point"),type:"select",def:EVERY_POINT,options:[{v:EVERY_POINT,l:w("Every consultation point")},...(setup?.points??[]).map(p=>({v:p.code,l:p.name?.trim()||p.code}))]}];
 return {id:"fee",label:chargeCode?w("Use as consultation fee"):w("Set the consultation fee"),icon:chargeCode?<Stethoscope aria-hidden="true"/>:<Plus aria-hidden="true"/>,
  disabled:!flow.can("m19:config")?w("Your job does not change billing setup."):closed("finance_manager_may_propose_price")?w("The hospital has switched off Propose new for the finance manager"):undefined,
  form:{title:w("Consultation fee"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,fields,
   info:setup&&!setup.pointsAvailable?w("The consultation points could not be read. You can still set the fee for every point."):w("Patients pay the price of this item when they arrive. Another person approves it in Billing setup."),
   run:async v=>{const item=chargeCode??str(v.item);if(!item)return w("Fill in:")+" "+w("Item");
    const r=await call("POST","config/service-tariffs",{body:feeProposal(str(v.point)||EVERY_POINT,item)});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};
}

/** Billing setup: the fees in use and proposed, with the second person's approval. */
export function ConsultationFeeCard({tick,changed,fail}:{tick:number;changed:(m:string)=>void;fail:(m:string)=>void}){
 const w=useW();const f=useFmt();const {lang}=useBilling();const flow=useBillingFlow();const [open,setOpen]=useState<string|null>(null);const [busy,setBusy]=useState("");
 const read=useGet<FeeSetup>("consultation-fees/setup",undefined,[tick]);const setup=read.data??null,fees=setup?.fees??[];
 const act=useFeeAct({setup,done:changed});
 const step=async(r:FeeRow,op:"approve"|"retire")=>{setBusy(r.mappingId);const x=await call("POST","config/service-tariffs/"+encodeURIComponent(r.mappingId)+"/"+op);setBusy("");if(x.ok)changed(w("Saved"));else fail(refusal(w,x.code));};
 const place=(r:FeeRow)=>{const p=feePlace(r.sourceCode,setup?.points??[]);return [p.place||w("Every consultation point"),p.visit?w(p.visit):""].filter(Boolean).join(" · ");};
 return <Card title={w("Consultation fee")}>
  <Actions items={[act]} open={open} setOpen={setOpen} onDone={()=>undefined}/>
  {read.failure?<Note tone="urg">{w(readFailed(read.failure))}</Note>
  :setup&&!fees.some(r=>r.status==="ACTIVE")&&<Note tone="warn">{w("No consultation fee is set.")} {setup.holdsPatient?w("Patients who are not emergencies wait until it is set."):w("Patients go on to triage and the doctor without paying it.")}</Note>}
  {fees.length>0&&<table className="list-rows cx-tb"><caption className="sr">{w("Consultation fee")}</caption>
   <thead><tr>{["Consultation point","Item","Price","State"].map(h=><th key={h} scope="col">{w(h)}</th>)}<th scope="col"><span className="sr">{w("Action")}</span></th></tr></thead>
   <tbody>{fees.map(r=><tr key={r.mappingId}><td data-l={w("Consultation point")}><b>{place(r)}</b></td>
    <td data-l={w("Item")}><code>{r.chargeCode}</code> {itemName({description:str(r.description),descriptionFr:str(r.descriptionFr)},lang)}</td>
    <td data-l={w("Price")}>{r.amountMinor==null?w("No price in force"):f.money(r.amountMinor,r.currency)}</td><td data-l={w("State")}><Badge s={r.status==="DRAFT"?"Proposed":"Active"}/></td>
    <td>{r.status==="DRAFT"?<Row><Btn kind="p" label={w(r.proposedByMe&&r.ownDecisionAllowed===true?"Approve":"Second person: approve")} icon={<CheckCheck aria-hidden="true"/>} onClick={()=>void step(r,"approve")}
       disabled={!!busy||r.proposedByMe&&r.ownDecisionAllowed!==true||!flow.can("m19:config_approve")} reason={busy?w("Working…"):r.proposedByMe&&r.ownDecisionAllowed!==true?w("You proposed it: another person must approve"):w("Your job does not approve billing setup.")}/>
      <Btn label={w("Refuse")} icon={<X aria-hidden="true"/>} disabled={!!busy||!flow.can("m19:config_approve")} reason={busy?w("Working…"):w("Your job does not approve billing setup.")} onClick={()=>void step(r,"retire")}/></Row>
     :<RetireAsk closed={flow.can("m19:config_approve")?busy?w("Working…"):undefined:w("Your job does not approve billing setup.")} run={()=>step(r,"retire")}/>}</td></tr>)}</tbody></table>}
 </Card>;
}
