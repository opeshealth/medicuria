// Shapes the payroll service returns (the GET responses used by the drawn payroll screens) and small pure helpers. Money is a decimal string.
import {facilityToday} from "../../../lib/facility-profile.ts";
import type {PillTone} from "../dw/Dw";

/** taxable, cnps: sent only when false (an allowance that counts for no tax, or for no CNPS). */
export type Component={kind:string;code:string;amount:string;taxable?:boolean;cnps?:boolean};
export type Line={id:string;staffId:string;staffNumber:string;/** The staff ID people sign in with (staffId is the record). */signInId?:string|null;familyName:string;givenName?:string;currency:string;gross:string;totalDeductions:string;net:string;employerCharges?:string;breakdown:Component[]};
export type Variance={previousRunId?:string|null;previousPeriodStart?:string;previousPeriodEnd?:string;currencyChanged?:boolean;totalGrossDelta?:string;totalNetDelta?:string;staffCountDelta?:number;
 lines:{staffId:string;staffNumber?:string;kind:string;previousNet?:string;net?:string;netDelta?:string}[];truncated?:boolean};
export type Run={id:string;runNo:number;periodId:string;employerCode:string;countryCode:string;periodStart:string;periodEnd:string;status:string;version:number;staffCount:number;
 totalGross?:string;totalNet:string;totalEmployerCharges?:string;currency:string;batchHash?:string;preparedBy?:string|null;submittedBy?:string|null;approvedBy?:string|null;reversedBy?:string|null;
 /** True when the signed-in person prepared or submitted this run (sent by the server); the approve button then shows why it is refused. */
 preparedByMe?:boolean;checkedByMe?:boolean;
 /** Steps stamped when the run was sent (2: officer, director; 3: officer, accountant, director) and the accountant's check (V1537). */
 approvalSteps?:number|null;/** Before sending: the number the hospital works with today. */nextApprovalSteps?:number|null;checkedBy?:string|null;checkedAt?:string|null;
 /** V1546: nobody approves their own pay. paysMe: this run pays the reader; heldPayWaiting: the approver's own line still waits for another approver; heldPayIsMine: that line is the reader's. */
 paysMe?:boolean;/** The reader has no staff file, so the service cannot tell whether a line is theirs. */ownPayUnknown?:boolean;heldPayWaiting?:boolean;heldPayIsMine?:boolean;heldStaffId?:string|null;heldApprovedBy?:string|null;heldApprovedAt?:string|null;
 submittedAt?:string|null;approvedAt?:string|null;reversedAt?:string|null;createdAt?:string|null;decisionNote?:string|null;lines?:Line[];adjustments?:Adjustment[];variance?:Variance;
 /** Before the approval: who has not left but has no line, and how many approved advances were never marked as paid out. */
 leftOut?:{people:{staffId:string;staffNumber:string;givenName?:string;familyName:string;status:string;/** The approved salary grade of somebody who is not paid, with its monthly amount. */gradeCode?:string|null;gradeAmount?:string|null}[];advancesNotPaidOut:number};
 /** The pay day of the settings when the run was calculated. */plannedPayDate?:string|null;/** Set when the run pays the 13th month: BASE or AVERAGE. */thirteenthMonthBase?:string|null;
 /** False when the hospital switched off both payment files. */paymentFile?:boolean;/** Language of the payslip: EN, FR or BOTH. */slipLanguage?:string|null};
/** What a first month or a first rate form starts from: the approved rule set, else the one waiting, so nobody types a code that then matches nothing. */
export function payHome(rules:readonly RuleSet[]):{employer:string;country:string;currency:string}{
 const by=(status:string)=>[...rules].filter(x=>x.status===status).sort((a,b)=>b.effectiveFrom.localeCompare(a.effectiveFrom)||b.ruleVersion-a.ruleVersion)[0];
 const r=by("APPROVED")??by("DRAFT");
 return {employer:r?.employerCode??"",country:r?.countryCode??"",currency:String(r?.currency??"").trim()};
}
/** Number settings of the payroll service by key; null while they are not read, or when this reader may not read them. */
export type PaySettings=Readonly<Record<string,number>>|null;
/** The ways of paying the hospital uses, by the values of the account form. Not read: all of them, and the service says it when one is switched off. */
export function payWays(s:PaySettings):("BANK"|"MOMO"|"CASH")[]{
 return ([["BANK","pay_bank_transfer_enabled"],["MOMO","pay_mobile_money_enabled"],["CASH","cash_payment_allowed"]] as const).filter(([,key])=>s?.[key]!==0).map(([way])=>way);
}
/** The names of the first two bands of weekday overtime with the hours the pay run uses; without a number while the settings are not read. */
export function overtimeBandWords(s:PaySettings):{first:[string,string];next:[string,string]}{
 const a=s?.overtime_first_band_hours,b=s?.overtime_next_band_hours;
 return {first:a===undefined?["Weekday, first hours","Semaine, premières heures"]:a===1?["Weekday, first hour","Semaine, 1re heure"]:[`Weekday, first ${a} hours`,`Semaine, ${a} premières h`],
  next:b===undefined?["Weekday, next hours","Semaine, heures suivantes"]:b===1?["Weekday, next hour","Semaine, heure suivante"]:[`Weekday, next ${b} hours`,`Semaine, ${b} h suivantes`]};
}
/** The CNPS and income tax figures of the settings as the rates form starts with them. They are a proposal: pay follows the approved rates only. */
export function proposedCnps(s:PaySettings):Record<string,string>{
 const out:Record<string,string>={};
 for(const [field,key] of [["cnpsEmp","cnps_pension_employee_bp"],["cnpsEr","cnps_pension_employer_bp"],["family","cnps_family_employer_bp"],["accident","cnps_accident_employer_bp"],["proExp","irpp_professional_expenses_bp"],["cac","cac_on_irpp_bp"]])
  {const bp=s?.[key];if(bp!==undefined)out[field]=String(bp/100);}
 // A ceiling of 0 would cut every contribution to nothing, so it is never proposed.
 if(s?.cnps_ceiling)out.cnpsCap=String(s.cnps_ceiling);
 for(const [field,key] of [["allowance","irpp_yearly_allowance"],["taxFrom","salary_tax_from_gross"]]){const v=s?.[key];if(v!==undefined)out[field]=String(v);}
 return out;
}
/** The month (YYYY-MM) that lies n months from the hospital's present month. */
export const monthFromToday=(n:number)=>{const [y,m]=facilityToday().split("-").map(Number);return new Date(Date.UTC(y,m-1+n,1)).toISOString().slice(0,7);};
/** First and last day of the month of a date, "YYYY-MM-DD"; `add` months later. */
export function monthDays(day:string,add=0):{start:string;end:string}{
 const [y,m]=day.split("-").map(Number),iso=(d:number,x:number)=>new Date(Date.UTC(y,m-1+x,d)).toISOString().slice(0,10);
 return {start:iso(1,add),end:iso(0,add+1)};
}
/**
 * The day new rates start: the first of this month, because a run needs one rule set that covers its whole month (rates starting on the 22nd can
 * never pay that month). When rates already start this month or later, the month after them.
 */
export function ratesStart(today:string,current?:Pick<RuleSet,"effectiveFrom"|"oldMeaning">):string{
 const first=monthDays(today).start;
 // Rates of the old meaning pay nobody any more, so the ones that replace them may start in the same month.
 return current&&!current.oldMeaning&&current.effectiveFrom>=first?monthDays(current.effectiveFrom,1).start:first;
}
export type Period={id:string;employerCode:string;countryCode:string;currency:string;periodStart:string;periodEnd:string;status:string;version:number};
export type Adjustment={id:string;staffId?:string;staffNumber?:string;familyName?:string;kind:string;amount:string;currency?:string;reason:string;status:string;requestedBy?:string|null;
 approvedBy?:string|null;version:number;correctsRunId?:string|null;periodId?:string;taxable?:boolean;cnpsCounted?:boolean;repeatUntil?:string|null;repeatStoppedFrom?:string|null};
export type RuleSet={id:string;countryCode:string;employerCode:string;ruleVersion:number;currency:string;effectiveFrom:string;rules:Record<string,unknown>|null;sourceReference:string;status:string;
 createdBy?:string|null;approvedBy?:string|null;version:number;/** Approved when CAC, IRPP, RAV and TDL meant something else: no real pay run uses it any more. */oldMeaning?:boolean};
/** The figures of a month that were worked out and not kept. */
export type PayPreview={periodId:string;periodStart:string;periodEnd:string;currency:string;staffCount:number;totalGross:string;totalNet:string;totalEmployerCharges:string;ruleVersion:number;oldMeaning:string[];
 plannedPayDate?:string|null;thirteenthMonthBase?:string|null;lines:{staffId:string;staffNumber:string;familyName:string;givenName?:string|null;gross:string;totalDeductions:string;net:string}[];leftOut?:Run["leftOut"]};
/** The approved rates a run would use; those of the old meaning only when there are no others. */
export const ratesInUse=(rules:readonly RuleSet[])=>rules.filter(x=>x.status==="APPROVED").sort((a,b)=>Number(a.oldMeaning===true)-Number(b.oldMeaning===true)||b.effectiveFrom.localeCompare(a.effectiveFrom)||b.ruleVersion-a.ruleVersion)[0];
/** True when a real run of this month would be refused because all the rates that cover it have the old meaning. */
export const onlyOldRates=(p:Pick<Period,"employerCode"|"countryCode"|"periodEnd">,rules:readonly RuleSet[])=>
 ratesInUse(rules.filter(x=>x.employerCode===p.employerCode&&x.countryCode===p.countryCode&&x.effectiveFrom<=p.periodEnd))?.oldMeaning===true;
/** Where a pay change goes: the first open month whose last day for changes (setting payroll_cutoff_day) has not passed. closed says whether a month is past it. */
export function changeMonth(open:readonly Period[],today:string,lastDay:number|null){
 const closed=(p?:Period)=>!!p&&lastDay!==null&&today>p.periodEnd.slice(0,8)+String(Math.min(lastDay,Number(p.periodEnd.slice(8,10)))).padStart(2,"0");
 const first=[...open].sort((a,b)=>a.periodEnd.localeCompare(b.periodEnd)).find(p=>!closed(p));
 return {first:lastDay===null?"":first?.id??"",closed};
}
/** The last days of the months an allowance that starts in this period can repeat to. */
export const repeatMonths=(periodEnd:string,n=36)=>Array.from({length:n},(_,i)=>monthDays(periodEnd,i+1).end);
/** The first days of the months from which an approved repeating allowance can be stopped. */
export const stopMonths=(periodEnd:string,until:string)=>repeatMonths(periodEnd,60).map(x=>monthDays(x).start).filter(x=>x<=until);
export type Payment={id:string;status:string;staffNumber:string;amount:string;currency:string;reference:string;accountMask:string;providerRef?:string|null;confirmedAt?:string|null;failureReason?:string|null};
export type AccountChange={id:string;staffId:string;staffNumber?:string;familyName?:string;givenName?:string;accountMask?:string;status:string;requestedBy?:string|null;decidedBy?:string|null;version:number;createdAt?:string|null};
export type StaffRow={id:string;staffId:string|null;staffNumber:string;givenName:string;familyName:string;status:string;departmentCode:string;positionTitle:string;hireDate:string;hireDateKnown?:boolean};

/** The tone comes from the stored status, never from the word (COLOURS.md). */
export function runTone(status:string):PillTone{
 switch(status){
  case "APPROVED":case "RECONCILED":return "ok";
  case "SUBMITTED":return "warn";
  case "REJECTED":return "urg";
  default:return "rou";
 }
}
export function requestTone(status:string):PillTone{
 switch(status){
  case "APPROVED":case "APPLIED":case "CONFIRMED":return "ok";
  case "REQUESTED":return "warn";
  case "REJECTED":case "FAILED":case "MISMATCH":return "urg";
  default:return "rou";
 }
}
export const APPROVED_RUN=["APPROVED","RECONCILED"];

/** "2026-12" when the period is one calendar month, otherwise the two days. */
export function periodName(start:string,end:string):string{
 const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(start),n=/^(\d{4})-(\d{2})-(\d{2})$/.exec(end);
 if(m&&n&&m[1]===n[1]&&m[2]===n[2]&&m[3]==="01"){
  const last=new Date(Date.UTC(+m[1],+m[2],0)).getUTCDate();
  if(+n[3]===last)return `${m[1]}-${m[2]}`;
 }
 return `${start} → ${end}`;
}
export const runPeriod=(r:{periodStart:string;periodEnd:string})=>periodName(r.periodStart,r.periodEnd);
export const fullName=(x:{familyName?:string;givenName?:string}|null|undefined)=>x?[x.familyName,x.givenName].filter(Boolean).join(" ").trim():"";
/** The run an "estimate" or "last run" refers to: the newest run that is not reversed or rejected. */
export function latestRun<T extends Pick<Run,"status"|"periodEnd"|"runNo">>(items:T[]):T|undefined{
 return [...items].filter(r=>r.status!=="REVERSED"&&r.status!=="REJECTED").sort((a,b)=>b.periodEnd.localeCompare(a.periodEnd)||b.runNo-a.runNo)[0];
}
export const money=(x:string|null|undefined,cur:string|undefined,fmt:(s:string)=>string)=>x===null||x===undefined||x===""?"—":`${fmt(String(x))}${cur?` ${String(cur).trim()}`:""}`;

/** A starting point for a new rule set, in the currency entered on the form (no currency is assumed). */
/** The hours of a working month are left out: the service writes the number of the hospital (pay_hours_per_month) into the new rules. */
export const exampleRules=(currency:string)=>JSON.stringify({schemaVersion:1,currency,rounding:{mode:"HALF_UP",scale:0},components:[
  {code:"HOUSING",kind:"EARNING",type:"FIXED",amount:"0"},{code:"OT",kind:"EARNING",type:"OVERTIME",multiplier:"1.5"}]},null,1);
