// The documents of the payroll drawing, built only from what the payroll service returned. A document the service cannot fill is not built.
import type {PreviewContent} from "../../drawn-support/DualPreview";
import {showMoney} from "../../../lib/hr/client";
import {sumAmounts} from "../../../lib/hr/pay-money";
import {pt} from "../../../lib/hr/pay-i18n";
import type {Lang} from "../../../lib/hr/i18n";
import {enumLabel} from "../../../lib/hr/i18n";
import {fullName,runPeriod} from "./data";
import type {Line,Run} from "./data";

const EMPLOYER="EMPLOYER_CONTRIBUTION";
const cur=(r:{currency?:string})=>String(r.currency??"").trim();
const m=(lang:Lang,v:string|null|undefined,c:string)=>v===null||v===undefined?null:`${showMoney(v,lang)}${c?" "+c:""}`;

export function payslipDoc(lang:Lang,run:Run,line:Line):PreviewContent{
 const c=cur(line)||cur(run);
 const earn=line.breakdown.filter(b=>b.kind==="EARNING"),ded=line.breakdown.filter(b=>b.kind==="DEDUCTION");
 return {title:`${pt(lang,"doc.payslip")} · ${runPeriod(run)} · ${line.staffNumber}`,sections:[
  {heading:pt(lang,"doc.employee"),rows:[[pt(lang,"doc.name"),fullName(line)],[pt(lang,"doc.number"),line.staffNumber],[pt(lang,"doc.period"),runPeriod(run)],...(run.runNo>0?[[pt(lang,"doc.runNo"),String(run.runNo)] as [string,string]]:[])]},
  {heading:pt(lang,"doc.earnings"),rows:earn.map(b=>[b.code,m(lang,b.amount,c)] as [string,string|null])},
  {heading:pt(lang,"doc.deductions"),rows:ded.map(b=>[b.code,m(lang,b.amount,c)] as [string,string|null])},
  {heading:pt(lang,"doc.totals"),rows:[[pt(lang,"c.gross"),m(lang,line.gross,c)],[pt(lang,"doc.totalDeductions"),m(lang,line.totalDeductions,c)],[pt(lang,"doc.netToPay"),m(lang,line.net,c)]]},
 ]};
}
export function registerDoc(lang:Lang,run:Run):PreviewContent{
 const c=cur(run);
 return {title:`${pt(lang,"doc.register")} · ${runPeriod(run)}`,landscape:true,table:{columns:[pt(lang,"doc.number"),pt(lang,"doc.name"),pt(lang,"c.gross"),pt(lang,"doc.totalDeductions"),pt(lang,"c.net")],
  rows:(run.lines??[]).map(l=>[l.staffNumber,fullName(l),m(lang,l.gross,c),m(lang,l.totalDeductions,c),m(lang,l.net,c)])}};
}
export function summaryDoc(lang:Lang,run:Run):PreviewContent{
 const c=cur(run);
 return {title:`${pt(lang,"doc.summary")} · ${runPeriod(run)}`,sections:[{heading:pt(lang,"doc.summary"),rows:[
  [pt(lang,"doc.period"),runPeriod(run)],[pt(lang,"doc.runNo"),String(run.runNo)],[pt(lang,"c.staff"),String(run.staffCount)],
  [pt(lang,"c.gross"),m(lang,run.totalGross,c)],[pt(lang,"c.net"),m(lang,run.totalNet,c)],[pt(lang,"c.state"),enumLabel(lang,"run",run.status)]]}]};
}
/** Each component of the run's lines, added exactly. The service names the components; none is invented here. */
export function componentsDoc(lang:Lang,run:Run):PreviewContent|null{
 const lines=run.lines??[];
 const by=new Map<string,{kind:string;code:string;values:string[]}>();
 for(const l of lines)for(const b of l.breakdown){
  if(b.kind===EMPLOYER)continue; // employer charges are paid by the hospital, not taken from the payslip
  const k=b.kind+"|"+b.code,e=by.get(k);
  if(e)e.values.push(b.amount);else by.set(k,{kind:b.kind,code:b.code,values:[b.amount]});
 }
 const c=cur(run);
 const rows=[...by.values()].map(e=>[e.code,e.kind==="EARNING"?pt(lang,"doc.earnings"):pt(lang,"doc.deductions"),m(lang,sumAmounts(e.values),c)]);
 if(rows.length===0)return null;
 return {title:`${pt(lang,"doc.components")} · ${runPeriod(run)}`,table:{columns:[pt(lang,"doc.code"),pt(lang,"c.kind"),pt(lang,"c.total")],rows}};
}
export function yearDoc(lang:Lang,runs:Run[]):PreviewContent{
 return {title:pt(lang,"doc.year"),table:{columns:[pt(lang,"c.month"),pt(lang,"c.staff"),pt(lang,"c.gross"),pt(lang,"c.net"),pt(lang,"c.state")],
  rows:runs.map(r=>[runPeriod(r),String(r.staffCount),m(lang,r.totalGross,cur(r)),m(lang,r.totalNet,cur(r)),enumLabel(lang,"run",r.status)])}};
}
