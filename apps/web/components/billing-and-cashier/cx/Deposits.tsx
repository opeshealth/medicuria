"use client";
/**
 * What happens to a deposit (or a direct payment, kept as an advance) after it was taken, on the drawn pages: it is used on a bill of the same
 * account, or what is left is asked back, decided on Approvals by another person, and paid back by the cashier. The billing service owns every
 * rule (what is still held, the journal, the open drawer); nothing here changes a figure by itself.
 */
import {Banknote,PiggyBank,Send,Undo2} from "./icons";
import {call} from "../../../lib/billing-and-cashier/client";
import {Fragment,useState} from "react";
import {toMinor,decimalsFor} from "../../../lib/billing-and-cashier/amount";
import {minorToMajorInput} from "../../../lib/billing-and-cashier/format";
import type {DecimalsMap} from "../../../lib/billing-and-cashier/amount";
import {Actions,Line,Note} from "./Kit";
import type {Act} from "./Kit";
import {listOf,numv,receiptNo,str,useGet} from "./data";
import type {Row as R} from "./data";
import {moneyRefusal,refusal} from "./CashierDesk";

type Words=(s:string)=>string;
type Money=(minor:unknown,cur:unknown)=>string;
type Can=(permission:string)=>boolean;
/** The refusals of the deposit steps in plain words; any other code keeps the general sentence. */
export function depositRefusal(w:Words,code:string){
 const m:Record<string,string>={open_shift_required:"Open a shift first",shift_currency_mismatch:"Your drawer is open in another currency",
  deposit_amount_exceeds_held:"No more than what is left of the deposit",deposit_amount_exceeds_due:"The amount cannot be more than the balance",
  deposit_refund_already_open:"A refund of this deposit is already waiting",maker_checker_violation:"You cannot approve your own request",
  invoice_not_issued:"This bill is not issued any more. Close the form and look again.",account_has_held_deposits:"A deposit still holds money: use it on a bill or give it back first",
  gateway_refund_not_configured:"This way to pay is confirmed by an operator that is not connected, so it cannot be given back here"};
 return m[code]?w(m[code]):refusal(w,code);
}
/** The deposits that still hold money, and the issued bills of the account with something left for the patient to pay (from the folio read). */
export const heldDeposits=(folio:unknown)=>listOf((folio as R|undefined)?.deposits).filter(d=>numv(d.availableMinor)>0);
export const dueBills=(folio:unknown)=>listOf((folio as R|undefined)?.invoices).filter(i=>str(i.status)==="ISSUED"&&numv(i.patientDueMinor)>0);

/** "Use the deposit": takes held money off a bill of the same account. Not offered when nothing is held or no issued bill is owed. */
/** `issue`: for a bill that has no invoice yet (its row carries `toIssue: true`), the step that issues it, the same one a payment uses: the
 * cashier presses once, the invoice is issued and the deposit is taken off it. */
export function depositToBillAct({w,money,digits,can,deposits,bills,done,issue}:{w:Words;money:Money;digits:DecimalsMap;can:Can;deposits:R[];bills:R[];done:()=>void;issue?:()=>Promise<{id:string;error:string}>}):Act|null{
 if(!deposits.length||!bills.length)return null;
 const cur=str(deposits[0].currency).trim();const dec=decimalsFor(digits,cur);
 const first=Math.min(numv(deposits[0].availableMinor),numv(bills[0].patientDueMinor));
 return {id:"usedep",label:w("Use the deposit"),icon:<PiggyBank aria-hidden="true"/>,disabled:can("m19:cashier")?undefined:w("The cashier uses a deposit on a bill."),
  form:{title:w("Use the deposit on a bill"),ok:w("Take off the bill"),icon:<PiggyBank aria-hidden="true"/>,info:w("The money is already in the hospital. The bill goes down by this amount."),
   disabled:dec===null?w("The decimal places of this currency are not known: nothing can be taken until the currency list is read."):undefined,
   fields:[{k:"dep",label:w("Deposit"),type:"select",options:deposits.map(d=>({v:str(d.depositId),l:receiptNo(d.receiptNumber,true)+" · "+w("left")+" "+money(d.availableMinor,cur)})),def:str(deposits[0].depositId)},
    {k:"inv",label:w("Bill"),type:"select",options:bills.map(i=>({v:str(i.invoiceId),l:(i.toIssue===true?w("This bill"):str(i.invoiceNumber)||str(i.invoiceId).slice(0,8).toUpperCase())+" · "+money(i.patientDueMinor,i.currency)})),def:str(bills[0].invoiceId)},
    {k:"amt",label:w("Amount"),type:"money",def:dec===null?undefined:minorToMajorInput(first,dec)}],
   run:async v=>{const d=deposits.find(x=>str(x.depositId)===v.dep),i=bills.find(x=>str(x.invoiceId)===v.inv);if(!d||!i)return w("Fill in:")+" "+w("Bill");
    const m=toMinor(v.amt,dec);if(!m.ok||m.minor<=0)return w("Fill in:")+" "+w("Amount");
    const most=Math.min(numv(d.availableMinor),numv(i.patientDueMinor));if(m.minor>most)return w("No more than")+" "+money(most,cur);
    // A bill without an invoice gets it now, as when money is taken; a second press uses the same invoice.
    let invoiceId=v.inv;
    if(i.toIssue===true){if(!issue)return w("Fill in:")+" "+w("Bill");const made=await issue();if(made.error)return made.error;invoiceId=made.id;}
    const r=await call("POST","deposits/"+v.dep+"/applications",{body:{invoiceId,amountMinor:m.minor}});
    // The invoice was issued and the deposit was not taken off it: nothing is lost, the bill stays on the desk and the same button works again.
    if(!r.ok)return depositRefusal(w,r.code)+(i.toIssue===true?" "+w("The bill is issued and still owed, and the deposit is untouched. Press again, or take the payment."):"");
    done();return "";}}};
}
/** "Take the deposit off this bill": an added entry; the bill is owed again and the deposit is free. Nothing is paid out. */
export function releaseDepositAct({w,can,applicationId,done}:{w:Words;can:Can;applicationId:string;done:()=>void}):Act{
 return {id:"release-"+applicationId,label:w("Take the deposit off this bill"),icon:<Undo2 aria-hidden="true"/>,disabled:can("m19:cashier")?undefined:w("The cashier takes a deposit off a bill."),
  form:{title:w("Take the deposit off this bill"),ok:w("Take it off"),icon:<Undo2 aria-hidden="true"/>,info:w("The bill is owed again and the deposit is free: use it on another bill, or ask for a refund. The entry is added, nothing is erased."),
   fields:[{k:"why",label:w("Why"),type:"text"}],
   run:async v=>{const why=v.why.trim();if(!why)return w("Fill in:")+" "+w("Why");
    const r=await call("POST","deposit-applications/"+applicationId+"/release",{body:{reason:why}});if(!r.ok)return depositRefusal(w,r.code);done();return "";}}};
}
/** The bills one deposit was used on, each with the step that takes it off again. */
export function DepositUses({w,money,can,depositId,done}:{w:Words;money:Money;can:Can;depositId:string;done:()=>void}){
 const g=useGet<unknown>("deposits/"+depositId+"/applications");const [open,setOpen]=useState<string|null>(null);
 if(g.failure)return <Note tone="warn">{w("The bills this deposit was used on could not be read. Reload the page.")}</Note>;
 return <>{listOf(g.data).map(u=><Fragment key={str(u.applicationId)}>
  <Line a={w("Bill")+" "+(str(u.invoiceNumber)||str(u.invoiceId).slice(0,8).toUpperCase())+(u.releasedAt?" · "+w("Taken off again"):"")} b={money(u.amountMinor,u.currency)}/>
  {!u.releasedAt&&<Actions items={[releaseDepositAct({w,can,applicationId:str(u.applicationId),done})]} open={open} setOpen={setOpen} onDone={done}/>}
 </Fragment>)}</>;
}
/** "Ask for a refund" of what is left of one deposit: a request, decided on Approvals by another person. */
export function askDepositRefundAct({w,money,digits,can,deposit,done}:{w:Words;money:Money;digits:DecimalsMap;can:Can;deposit:R;done:()=>void}):Act{
 const cur=str(deposit.currency).trim();const dec=decimalsFor(digits,cur);const left=numv(deposit.availableMinor);
 return {id:"deprefund",label:w("Ask for a refund"),icon:<Undo2 aria-hidden="true"/>,disabled:can("m19:refund_request")?undefined:w("Your job does not ask for refunds."),
  form:{title:w("Ask for a refund"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,
   fields:[{k:"amt",label:w("Amount to give back"),type:"money",def:dec===null?undefined:minorToMajorInput(left,dec)},
    {k:"why",label:w("Why"),type:"select",options:["Service cancelled","Charged too much","Medicine returned","Other"].map(x=>({v:x,l:w(x)}))}],
   run:async v=>{const m=toMinor(v.amt,dec);if(!m.ok||m.minor<=0)return w("Fill in:")+" "+w("Amount to give back");if(m.minor>left)return w("No more than")+" "+money(left,cur);
    const r=await call("POST","deposits/"+str(deposit.depositId)+"/refunds",{body:{amountMinor:m.minor,reason:w(v.why)}});if(!r.ok)return depositRefusal(w,r.code);done();return "";}}};
}
/** "Pay back" an approved deposit refund: cash leaves the cashier's own open drawer (the service refuses it without one). */
export function payDepositRefundAct({w,can,refund,slip,done}:{w:Words;can:Can;refund:R;/** The deposit receipt a cash refund is named by: filled in, so nothing has to be typed. */slip?:string;done:()=>void}):Act{
 return {id:"depsettle",label:w("Pay back"),icon:<Banknote aria-hidden="true"/>,kind:"p",disabled:can("m19:cashier")?undefined:w("Your job does not pay money out."),
  form:{title:w("Pay back an approved refund"),ok:w("Record refund paid"),info:w("A deposit is given back the way it was paid. Cash leaves your open drawer."),
   fields:[{k:"ref",label:w("Reference or signed slip number"),type:"text",def:slip}],
   run:async v=>{const r=await call("POST","deposit-refunds/"+str(refund.refundId)+"/settle",{body:{settlementRef:v.ref.trim(),...(refund.version!=null?{expectedVersion:numv(refund.version)}:{})}});
    if(!r.ok)return r.kind==="unavailable"||r.kind==="offline"?moneyRefusal(w,r):depositRefusal(w,r.code);done();return "";}}};
}
