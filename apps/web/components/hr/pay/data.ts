// Shapes the payroll service returns (the GET responses used by the drawn payroll screens) and small pure helpers. Money is a decimal string.
import type {PillTone} from "../dw/Dw";

export type Component={kind:string;code:string;amount:string};
export type Line={id:string;staffId:string;staffNumber:string;familyName:string;givenName?:string;currency:string;gross:string;totalDeductions:string;net:string;employerCharges?:string;breakdown:Component[]};
export type Variance={previousRunId?:string|null;previousPeriodStart?:string;previousPeriodEnd?:string;currencyChanged?:boolean;totalGrossDelta?:string;totalNetDelta?:string;staffCountDelta?:number;
 lines:{staffId:string;staffNumber?:string;kind:string;previousNet?:string;net?:string;netDelta?:string}[];truncated?:boolean};
export type Run={id:string;runNo:number;periodId:string;employerCode:string;countryCode:string;periodStart:string;periodEnd:string;status:string;version:number;staffCount:number;
 totalGross?:string;totalNet:string;totalEmployerCharges?:string;currency:string;batchHash?:string;preparedBy?:string|null;submittedBy?:string|null;approvedBy?:string|null;reversedBy?:string|null;
 /** True when the signed-in person prepared or submitted this run (sent by the server); the approve button then shows why it is refused. */
 preparedByMe?:boolean;
 /** Steps stamped when the run was sent (2: officer, director; 3: officer, accountant, director) and the accountant's check (V1537). */
 approvalSteps?:number|null;checkedBy?:string|null;checkedAt?:string|null;
 submittedAt?:string|null;approvedAt?:string|null;reversedAt?:string|null;createdAt?:string|null;decisionNote?:string|null;lines?:Line[];adjustments?:Adjustment[];variance?:Variance};
export type Period={id:string;employerCode:string;countryCode:string;currency:string;periodStart:string;periodEnd:string;status:string;version:number};
export type Adjustment={id:string;staffId?:string;staffNumber?:string;familyName?:string;kind:string;amount:string;currency?:string;reason:string;status:string;requestedBy?:string|null;
 approvedBy?:string|null;version:number;correctsRunId?:string|null;periodId?:string};
export type RuleSet={id:string;countryCode:string;employerCode:string;ruleVersion:number;currency:string;effectiveFrom:string;rules:Record<string,unknown>|null;sourceReference:string;status:string;
 createdBy?:string|null;approvedBy?:string|null;version:number};
export type Payment={id:string;status:string;staffNumber:string;amount:string;currency:string;reference:string;accountMask:string;providerRef?:string|null;confirmedAt?:string|null;failureReason?:string|null};
export type AccountChange={id:string;staffId:string;staffNumber?:string;familyName?:string;givenName?:string;accountMask?:string;status:string;requestedBy?:string|null;decidedBy?:string|null;version:number;createdAt?:string|null};
export type StaffRow={id:string;staffId:string|null;staffNumber:string;givenName:string;familyName:string;status:string;departmentCode:string;positionTitle:string;hireDate:string};

/** The tone comes from the stored status, never from the word (COLOURS.md). */
export function runTone(status:string):PillTone{
 switch(status){
  case "APPROVED":case "RECONCILED":return "ok";
  case "CALCULATED":case "SUBMITTED":return "warn";
  case "REJECTED":case "REVERSED":return "urg";
  default:return "rou";
 }
}
export function requestTone(status:string):PillTone{
 switch(status){
  case "APPROVED":case "APPLIED":case "CONFIRMED":return "ok";
  case "REQUESTED":case "DRAFT":case "INSTRUCTED":return "warn";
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
export const exampleRules=(currency:string)=>JSON.stringify({schemaVersion:1,currency,rounding:{mode:"HALF_UP",scale:0},monthlyHours:"173.33",components:[
  {code:"HOUSING",kind:"EARNING",type:"FIXED",amount:"0"},{code:"OT",kind:"EARNING",type:"OVERTIME",multiplier:"1.5"}]},null,1);
