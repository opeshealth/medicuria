"use client";
// One drawn home per billing job (owner's drawing FINAL-cashier.html): cashier, billing officer, insurance officer, finance manager.
import type {Job,Lang,Statuses,Who} from "./finance-home";
import {CashierHome} from "./CashierHome";
import {BillingOfficerHome} from "./BillingOfficerHome";
import {FinanceManagerHome} from "./FinanceManagerHome";
import {SupportHome} from "../../drawn-support/SupportHome";
export {financeJobFor} from "./finance-home";
export function FinanceHome({job,lang,statuses,who,staffId,now}:{job:Job;lang:Lang;statuses:Statuses;who?:Who;staffId?:string|null;now?:Date}){
 return job==="cashier"?<CashierHome lang={lang} statuses={statuses} who={who} staffId={staffId} now={now}/>
  // The insurance officer's My work is drawing 17 (insurance, referrals and transport): Next item, Payers and plans, Eligibility, four tiles,
 // Work waiting, Waiting by area, Latest activity (W4, 18 Dec). The billing officer keeps drawing 1.
 :job==="insurance"?<SupportHome workArea="M20" user={who?.name??null}/>
  :job==="billing"?<BillingOfficerHome job={job} lang={lang} statuses={statuses} who={who} now={now}/>
  :<FinanceManagerHome lang={lang} statuses={statuses} who={who} now={now}/>;
}
