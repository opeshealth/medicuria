/**
 * Drawn "Propose new rates" form → the rule-set document hr-payroll-core already validates (POST rule-sets). This only places the drawn
 * fields into the document's documented shape (percent → decimal rate string, band lines → brackets); the service checks every value
 * and a second person approves the rule set before any run uses it. Components the form does not name are kept from the current set.
 */
import {facilityCurrencyCode} from "../../../lib/facility-profile";
import {typedMajor} from "../../../lib/typed-amount";
import {exampleRules,type RuleSet} from "./data";

type Comp=Record<string,unknown>;
const rate=(pct:string)=>{const v=pct.trim().replace(",",".");if(!/^\d{1,3}(\.\d{1,6})?$/.test(v))throw new Error(pct);return (Number(v)/100).toFixed(8).replace(/0+$/,"").replace(/\.$/,"");};
const mult=(pct:string)=>{const v=pct.trim().replace(",",".");if(!/^\d{1,3}(\.\d{1,4})?$/.test(v))throw new Error(pct);return (1+Number(v)/100).toFixed(6).replace(/0+$/,"").replace(/\.$/,"");};
const money=(s:string)=>{const v=typedMajor(s,facilityCurrencyCode());if(v===null)throw new Error(s);return v;};
/** "limit ; value" per line, the last line without a limit. */
function bands(text:string){
 const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 if(!lines.length)throw new Error("bands");
 return lines.map((ln,i)=>{const [a,b]=ln.includes(";")?ln.split(";"):["",ln];const up=a.trim();
  if(!up&&i!==lines.length-1)throw new Error(ln);
  return up?{upTo:money(up),rate:rate(b)}:{rate:rate(b)};});
}

/** Builds the payroll rules document from the drawn rates form, on top of the rules in use, so that components the form does not show are kept. */
export function ratesDocument(current:Pick<RuleSet,"rules"|"currency">|undefined,v:Record<string,string>):Record<string,unknown>{
 const base=(current?.rules as Record<string,unknown>|null)??JSON.parse(exampleRules(String(current?.currency??"").trim()));
 const comps=new Map<string,Comp>(((base.components as Comp[]|undefined)??[]).map(c=>[String(c.code),c]));
 const put=(c:Comp)=>comps.set(String(c.code),c);
 const cap=v.cnpsCap?.trim()?money(v.cnpsCap):null;
 const capped=(c:Comp,pct:string)=>cap?{...c,cap:(Number(cap)*Number(rate(pct))).toFixed(4)}:c;
 put(capped({code:"CNPS",kind:"DEDUCTION",type:"PERCENT_OF_GROSS",rate:rate(v.cnpsEmp)},v.cnpsEmp));
 put(capped({code:"CNPS_EMP",kind:"EMPLOYER_CONTRIBUTION",type:"PERCENT_OF_GROSS",rate:rate(v.cnpsEr)},v.cnpsEr));
 put({code:"CNPS_PF",kind:"EMPLOYER_CONTRIBUTION",type:"PERCENT_OF_GROSS",rate:rate(v.family)});
 put({code:"CNPS_AT",kind:"EMPLOYER_CONTRIBUTION",type:"PERCENT_OF_GROSS",rate:rate(v.accident)});
 put({code:"CFC",kind:"DEDUCTION",type:"PERCENT_OF_GROSS",rate:rate(v.cfcEmp)});
 put({code:"CFC_EMP",kind:"EMPLOYER_CONTRIBUTION",type:"PERCENT_OF_GROSS",rate:rate(v.cfcEr)});
 put({code:"FNE",kind:"EMPLOYER_CONTRIBUTION",type:"PERCENT_OF_GROSS",rate:rate(v.fne)});
 put({code:"CAC",kind:"DEDUCTION",type:"PERCENT_OF_GROSS",rate:rate(v.cac)});
 // The calculation pays every OVERTIME component on all overtime hours, so the document carries exactly one: the weekday first-8-hours
 // rate. The other drawn rates (next 8 hours, beyond, night, Sunday) are kept in the Overtime rates register (overtime-rates, V761).
 for(const [k,c] of comps)if(c.type==="OVERTIME")comps.delete(k);
 put({code:"OT1",kind:"EARNING",type:"OVERTIME",multiplier:mult(v.ot1)});
 (["IRPP","RAV","TDL"] as const).forEach(code=>put({code,kind:"DEDUCTION",type:"BRACKETS",brackets:bands(v[code.toLowerCase()]??"")}));
 return {...base,components:[...comps.values()]};
}
