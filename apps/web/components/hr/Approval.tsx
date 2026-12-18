"use client";
/**
 * Payroll approval and payment reconciliation (M24-S06) in the drawn payroll kit (11-payroll.html): what waits for a decision, every run with its
 * state, and the payment files. A run, its payment instructions, confirmations and reconciliation open in the payroll workspace.
 */
import {BadgeCheck} from "lucide-react";
import {type ReactNode} from "react";
import {HrFrame} from "./ui";
import {PayApprovals} from "./pay/PayApprovals";
import {PaymentsList} from "./pay/Payments";
import {PayProvider,usePay} from "./pay/kit";
import {RunsList} from "./pay/Runs";
import type {PayKey} from "../../lib/hr/pay-i18n";

function Section({heading,children}:{heading:PayKey;children:ReactNode}){
 const {t}=usePay();
 return <section aria-label={t(heading)}><h2>{t(heading)}</h2>{children}</section>;
}

export function Approval(){
 return <HrFrame screen="M24-S06" intro="pa.intro" drawn={11} icon={BadgeCheck}>
  <PayProvider>
   <Section heading="approvals.title"><PayApprovals embedded/></Section>
   <Section heading="runs.title"><RunsList embedded acts={false}/></Section>
   <Section heading="pay.title"><PaymentsList embedded/></Section>
  </PayProvider>
 </HrFrame>;
}
