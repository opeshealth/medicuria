"use client";
/**
 * Payroll preparation (M24-S05) in the drawn payroll kit (11-payroll.html): the pay periods and runs, the changes of the month and the rule sets
 * the run calculates with. The same drawn components serve the payroll workspace at /workforce/hr/payroll, where a run opens.
 */
import {Calculator} from "lucide-react";
import {type ReactNode} from "react";
import {HrFrame} from "./ui";
import {ChangesList} from "./pay/Changes";
import {Deductions} from "./pay/Deductions";
import {PayProvider,usePay} from "./pay/kit";
import {RunsList} from "./pay/Runs";
import type {PayKey} from "../../lib/hr/pay-i18n";

export {exampleRules} from "./pay/data";

function Section({heading,children}:{heading:PayKey;children:ReactNode}){
 const {t}=usePay();
 return <section aria-label={t(heading)}><h2>{t(heading)}</h2>{children}</section>;
}

export function Preparation(){
 return <HrFrame screen="M24-S05" intro="pp.intro" drawn={11} icon={Calculator}>
  <PayProvider>
   <Section heading="runs.title"><RunsList embedded/></Section>
   <Section heading="changes.title"><ChangesList embedded/></Section>
   <Section heading="ded.title"><Deductions embedded/></Section>
  </PayProvider>
 </HrFrame>;
}
