"use client";
// One drawn home per billing job (owner's drawing FINAL-cashier.html): cashier, billing officer, insurance officer, finance manager.
import type {Job,Lang,Statuses,Who} from "./finance-home";
import {CashierHome} from "./CashierHome";
import {BillingOfficerHome} from "./BillingOfficerHome";
import {FinanceManagerHome} from "./FinanceManagerHome";
export {financeJobFor} from "./finance-home";
export function FinanceHome({job,lang,statuses,who,staffId,now}:{job:Job;lang:Lang;statuses:Statuses;who?:Who;staffId?:string|null;now?:Date}){
 return job==="cashier"?<CashierHome lang={lang} statuses={statuses} who={who} staffId={staffId} now={now}/>
  :job==="billing"||job==="insurance"?<BillingOfficerHome job={job} lang={lang} statuses={statuses} who={who} now={now}/>
  :<FinanceManagerHome lang={lang} statuses={statuses} who={who} now={now}/>;
}
