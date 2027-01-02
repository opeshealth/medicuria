// The documents of the payroll drawing, built only from what the payroll service returned. A document the service cannot fill is not built.
import type {PreviewContent} from "../../drawn-support/DualPreview";
import {showMoney} from "../../../lib/hr/client";
import {sumAmounts} from "../../../lib/hr/pay-money";
import {pt} from "../../../lib/hr/pay-i18n";
import type {Lang} from "../../../lib/hr/i18n";
import {runState} from "../../../lib/hr/run-steps";
import {itemName,lineName} from "../../../lib/hr/pay-items";
import {fullName,runPeriod} from "./data";
import type {Line,Run} from "./data";
import {numberName,shownNumber} from "../../../lib/hr/staff-number";

const EMPLOYER="EMPLOYER_CONTRIBUTION";
const cur=(r:{currency?:string})=>String(r.currency??"").trim();
const m=(lang:Lang,v:string|null|undefined,c:string)=>v===null||v===undefined?null:`${showMoney(v,lang)}${c?" "+c:""}`;

/** The payslip in the language the hospital chose (payslip_language), whatever the language of the screen: both means "English / French". */
export function payslipDoc(screen:Lang,run:Run,line:Line):PreviewContent{
 const chosen=run.slipLanguage,lang:Lang=chosen==="EN"?"en":chosen==="FR"?"fr":screen;
 const say=(word:(l:Lang)=>string)=>chosen==="BOTH"&&word("en")!==word("fr")?`${word("en")} / ${word("fr")}`:word(lang);
 const w=(key:Parameters<typeof pt>[1])=>say(l=>pt(l,key)),item=(b:Line["breakdown"][number])=>say(l=>lineName(l,b));
 const c=cur(line)||cur(run),columns:[string,string]=[say(l=>l==="fr"?"Élément":"Item"),w("c.amount")];
 const earn=line.breakdown.filter(b=>b.kind==="EARNING"),ded=line.breakdown.filter(b=>b.kind==="DEDUCTION");
 return {title:`${w("doc.payslip")} · ${runPeriod(run)} · ${shownNumber(line)}`,sections:[
  {heading:w("doc.employee"),rows:[[w("doc.name"),fullName(line)],[say(l=>numberName(line,l)),shownNumber(line)],[w("doc.period"),runPeriod(run)],...(run.runNo>0?[[w("doc.runNo"),String(run.runNo)] as [string,string]]:[])]},
  {heading:w("doc.earnings"),amounts:columns,rows:earn.map(b=>[item(b),m(lang,b.amount,c)] as [string,string|null])},
  {heading:w("doc.deductions"),amounts:columns,rows:ded.map(b=>[item(b),m(lang,b.amount,c)] as [string,string|null])},
  {heading:w("doc.totals"),sums:true,rows:[[w("c.gross"),m(lang,line.gross,c)],[w("doc.totalDeductions"),m(lang,line.totalDeductions,c)],[w("doc.netToPay"),m(lang,line.net,c)]]},
 ]};
}
export function registerDoc(lang:Lang,run:Run):PreviewContent{
 const c=cur(run);
 return {title:`${pt(lang,"doc.register")} · ${runPeriod(run)}`,landscape:true,table:{columns:[numberName(run.lines??[],lang),pt(lang,"doc.name"),pt(lang,"c.gross"),pt(lang,"doc.totalDeductions"),pt(lang,"c.net")],
  rows:[...(run.lines??[]).map(l=>[shownNumber(l),fullName(l),m(lang,l.gross,c),m(lang,l.totalDeductions,c),m(lang,l.net,c)]),
   // The run's own totals close the register; the deductions have none on the run and are added exactly from the lines.
   ...((run.lines??[]).length?[["",pt(lang,"c.total"),m(lang,run.totalGross,c),m(lang,sumAmounts((run.lines??[]).map(l=>l.totalDeductions)),c),m(lang,run.totalNet,c)]]:[])]}};
}
export function summaryDoc(lang:Lang,run:Run):PreviewContent{
 const c=cur(run);
 return {title:`${pt(lang,"doc.summary")} · ${runPeriod(run)}`,sections:[{heading:pt(lang,"doc.summary"),rows:[
  [pt(lang,"doc.period"),runPeriod(run)],[pt(lang,"doc.runNo"),String(run.runNo)],[pt(lang,"c.staff"),String(run.staffCount)],
  [pt(lang,"c.gross"),m(lang,run.totalGross,c)],[pt(lang,"c.net"),m(lang,run.totalNet,c)],[pt(lang,"c.state"),runState(lang,run)]]}]};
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
 const rows=[...by.values()].map(e=>[itemName(lang,e.code),e.kind==="EARNING"?pt(lang,"doc.earnings"):pt(lang,"doc.deductions"),m(lang,sumAmounts(e.values),c)]);
 if(rows.length===0)return null;
 return {title:`${pt(lang,"doc.components")} · ${runPeriod(run)}`,table:{columns:[pt(lang,"doc.code"),pt(lang,"c.kind"),pt(lang,"c.total")],rows}};
}
export function yearDoc(lang:Lang,runs:Run[]):PreviewContent{
 return {title:pt(lang,"doc.year"),table:{columns:[pt(lang,"c.month"),pt(lang,"c.staff"),pt(lang,"c.gross"),pt(lang,"c.net"),pt(lang,"c.state")],
  rows:runs.map(r=>[runPeriod(r),String(r.staffCount),m(lang,r.totalGross,cur(r)),m(lang,r.totalNet,cur(r)),runState(lang,r)])}};
}
