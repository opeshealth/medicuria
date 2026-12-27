/** The payment rule in force, for the pages that change it or follow it. */
type Row={[k:string]:unknown};
const text=(x:unknown)=>x===null||x===undefined?"":String(x).trim();
const active=(rows:Row[])=>rows.find(r=>r.status==="ACTIVE");
const FIELDS:[string,string][]=[["routineCheck","routine_check"],["acceptInsurance","accept_insurance"],["acceptCredit","accept_credit"],["acceptExemption","accept_exemption"],
 ["maxCoverageDays","max_coverage_days"],["creditCurrency","credit_currency"],["maxCreditMinor","max_credit_minor"]];
/** Starts a new proposal from today's rule: a choice left out is stored as "yes" and no ceiling, so changing the days alone would undo the others. */
export function clearanceStart(rows:Row[]):Record<string,string>{
 const now=active(rows);return now?Object.fromEntries(FIELDS.map(([k,column])=>[k,text(now[column])]).filter(x=>x[1]!=="")):{};
}
/** What a cashier may ask for: the service refuses a kind that the hospital does not accept, so it is not offered. Without a rule both are accepted. */
export function coverageKinds(rows:Row[]):("CREDIT"|"EXEMPTION")[]{
 const now=active(rows);return (["CREDIT","EXEMPTION"] as const).filter(k=>now?.[k==="CREDIT"?"accept_credit":"accept_exemption"]!==false);
}
