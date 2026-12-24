"use client";
/**
 * Checking a payment or a deposit taken without cash: it is on the operator's or the bank's statement, or it was never received. Used on Approvals
 * and on the receipt itself. The service refuses the person who took the money.
 */
import {ShieldCheck,X} from "lucide-react";
import {call} from "../../../lib/billing-and-cashier/client";
import {Note} from "./Kit";
import type {Act} from "./Kit";
import {str} from "./data";
import type {Row as R} from "./data";
import {refusal} from "./CashierDesk";

/** {@code p}: a payment (checkId = its number) or a deposit (deposit: true). */
export function checkPaymentActs(p:R,w:(s:string)=>string,may:boolean):Act[]{
 const why=may?undefined:w("Your job does not check payments.");const id=str(p.checkId),dep=p.deposit===true;
 return [
  // The number comes from the statement, typed by the checker: never the number the cashier wrote sent back as its own proof.
  {id:"ok"+id,label:w("Checked on the statement"),icon:<ShieldCheck aria-hidden="true"/>,kind:"p",disabled:why,
   form:{title:w("Checked on the statement"),ok:w("Save"),icon:<ShieldCheck aria-hidden="true"/>,fields:[{k:"n",label:w("Transaction number on the statement"),type:"text"}],
    live:v=>v.n?.trim()&&str(p.externalRef)&&v.n.trim().toUpperCase()!==str(p.externalRef).toUpperCase()?<Note tone="warn">{w("The cashier wrote another number:")} {str(p.externalRef)}</Note>:null,
    run:async v=>{if(!v.n.trim())return w("Enter the transaction number");
     const r=await call("POST",dep?"deposits/"+str(p.checkId)+"/verification":"payments/"+str(p.checkId)+"/verification",{body:{evidenceRef:v.n.trim()}});return r.ok?"":refusal(w,r.code);}}},
  {id:"no"+id,label:w("Not received"),icon:<X aria-hidden="true"/>,disabled:why,
   form:{title:w("This money was not received"),ok:w("Save"),icon:<X aria-hidden="true"/>,info:dep?w("The deposit no longer counts for the patient."):w("The patient owes this amount again."),fields:[{k:"why",label:w("Reason"),type:"area"}],
    run:async v=>{if(!v.why.trim())return w("Fill in:")+" "+w("Reason");
     const r=await call("POST",dep?"deposits/"+str(p.checkId)+"/not-received":"payments/"+str(p.checkId)+"/not-received",{body:{reason:v.why.trim()}});return r.ok?"":refusal(w,r.code);}}}];
}
