"use client";
/** Waiting for approval (11-payroll.html "Approvals"): one card per kind of request. Every kind is read from the payroll service and decided there. */
import {Check,CheckSquare,Eye,X} from "lucide-react";
import {useState} from "react";
import {call,showMoney} from "../../../lib/hr/client";
import type {Page} from "../../../lib/hr/client";
import {enumLabel} from "../../../lib/hr/i18n";
import {allowanceMarks,allowanceMonths} from "../../../lib/hr/pay-items";
import {runState} from "../../../lib/hr/run-steps";
import {DwCard,DwEmpty,DwPill,DwTable,DwWho} from "../dw/Dw";
import {fmtDay,fmtTime} from "../ui";
import {runPeriod,runTone,type AccountChange,type Run,type RuleSet} from "./data";
import {useAllAdjustments} from "./hooks";
import {Acts,ActionFail,Failed,Loading,M24,PayBtn,PayForm,PayHead,useApi,useCommand,usePay,refusal} from "./kit";
import {payHref} from "./routes";
import {advanceKind} from "./RegisterLive";
import type {Grade} from "./PayRegistersLive";

type Person={id:string;staffNumber?:string;givenName?:string|null;familyName?:string|null};
type Advance=Person&{kind:string;totalAmount:string;reason?:string|null;requestedBy?:string|null;version:number};
type Overtime=Person&{startsAt:string;endsAt:string};
type Dec={kind:"adj"|"acct"|"rules"|"run"|"grade"|"adv";id:string;version:number}|null;
type Row={key:string;who:React.ReactNode;what:React.ReactNode;by:string;acts:React.ReactNode};

function Group({title,rows,loading,failure,onRetry}:{title:string;rows:Row[];loading?:boolean;failure?:Parameters<typeof Failed>[0]["failure"]|null;onRetry?:()=>void}){
 const {t}=usePay();
 return <DwCard title={title}>
  {failure?<Failed failure={failure} onRetry={onRetry}/>:loading&&rows.length===0?<Loading/>:rows.length===0?<DwEmpty>{t("c.nothingWaiting")}</DwEmpty>:
   <DwTable label={title} keys={rows.map(r=>r.key)} cols={[t("c.employee"),t("c.what"),t("c.askedBy"),""]} rows={rows.map(r=>[r.who,r.what,r.by,r.acts])}/>}
 </DwCard>;
}

/** Everything in payroll that waits for a second person, one read per kind. A kind that could not be read says so, because a hidden request would delay
 * somebody's pay. */
export function PayApprovals({embedded}:{embedded?:boolean}){
 const {t,lang,who}=usePay();
 const runs=useApi<Page<Run>>("runs",{status:"SUBMITTED",page:0,size:50},[],true);
 // Approved runs whose approver was also paid: that one pay waits here for another approver.
 const approvedRuns=useApi<Page<Run>>("runs",{status:"APPROVED",page:0,size:50},[],true);
 const adj=useAllAdjustments();
 const accts=useApi<Page<AccountChange>>("payment-account-changes",{status:"REQUESTED",size:50},[],true);
 const rules=useApi<RuleSet[]>("rule-sets",undefined,[]);
 const grades=useApi<Page<Grade>>("pay-grades",{status:"PROPOSED",page:0,size:50},[],true);
 const advances=useApi<Page<Advance>>("advances",{status:"REQUESTED",page:0,size:50},[],true);
 const overtime=useApi<Page<Overtime>>("overtime",{status:"REQUESTED",page:0,size:50},[],true);
 const cmd=useCommand();
 const [dec,setDec]=useState<Dec>(null);
 const reload=()=>{runs.reload();approvedRuns.reload();adj.reload();accts.reload();rules.reload();grades.reload();advances.reload();overtime.reload();};
 const decide=(kind:NonNullable<Dec>["kind"],id:string,version:number,approve:boolean,note?:string)=>{
  const path=kind==="adj"?`adjustments/${id}/decision`:kind==="acct"?`payment-account-changes/${id}/decision`:kind==="rules"?`rule-sets/${id}/decision`:kind==="grade"?`pay-grades/${id}/decision`:kind==="adv"?`advances/${id}/decision`:`runs/${id}/decision`;
  return call("POST",path,{body:{expectedVersion:version,approve,...(note?{note}:{})}});
 };
 const approve=(kind:NonNullable<Dec>["kind"],id:string,version:number,what:string)=>({
  need:kind==="acct"?M24.contractApprove:kind==="rules"?M24.rulesApprove:M24.payrollApprove,
  onClick:()=>void cmd.run(()=>decide(kind,id,version,true),reload,t("c.approved")),confirmFor:what,busy:cmd.busy});
 const buttons=(kind:NonNullable<Dec>["kind"],id:string,version:number,what:string,pending:boolean)=>{
  const need=kind==="acct"?M24.contractApprove:kind==="rules"?M24.rulesApprove:M24.payrollApprove;
  return <Acts><PayBtn label={t("c.approve")} icon={Check} {...approve(kind,id,version,what)} reason={pending?null:t("c.notPending")}/>
   <PayBtn label={t("c.refuse")} icon={X} need={need} reason={pending?null:t("c.notPending")} onClick={()=>setDec({kind,id,version})}/></Acts>;
 };
 // A run is decided on its own page: there stand the check of the 3-step run and the question about own pay, which an Approve in this list skipped.
 const runRows:Row[]=(runs.data?.items??[]).map(r=>({key:r.id,who:<b>{runPeriod(r)}</b>,what:<>{showMoney(r.totalNet,lang)} {String(r.currency).trim()}<small><DwPill tone={runTone(r.status)}>{runState(lang,r)}</DwPill></small></>,
  by:who(r.submittedBy)??"—",acts:<Acts><PayBtn kind="p" label={t("approvals.review")} icon={Eye} href={payHref("runs",r.id)}/></Acts>}));
 const heldRows:Row[]=(approvedRuns.data?.items??[]).filter(r=>r.heldPayWaiting===true).map(r=>({key:r.id,who:<b>{runPeriod(r)}</b>,what:<>{t("run.heldShort")}</>,by:who(r.approvedBy)??"—",
  acts:<Acts><PayBtn kind="p" label={t("approvals.review")} icon={Eye} href={payHref("runs",r.id)}/></Acts>}));
 const pendAdj=adj.items.filter(a=>a.status==="REQUESTED");
 const adjRow=(a:typeof pendAdj[number]):Row=>({key:a.id,who:<DwWho name={a.familyName??"—"} sub={a.staffNumber}/>,what:<>{enumLabel(lang,"adj",a.kind)} · {showMoney(a.amount,lang)}<small>{a.reason}</small>{a.kind==="ALLOWANCE"&&<small>{allowanceMonths(lang,a)} · {allowanceMarks(lang,{taxable:a.taxable,cnps:a.cnpsCounted})}</small>}</>,
  by:who(a.requestedBy)??"—",acts:buttons("adj",a.id,a.version,`${a.familyName??""} · ${enumLabel(lang,"adj",a.kind)} · ${showMoney(a.amount,lang)}`,true)});
 // An allowance is a change of the month of its own kind: it waits under Allowances, the others under Changes.
 const allowanceRows=pendAdj.filter(a=>a.kind==="ALLOWANCE").map(adjRow),adjRows=pendAdj.filter(a=>a.kind!=="ALLOWANCE").map(adjRow);
 const advRows:Row[]=(advances.data?.items??[]).map(a=>({key:a.id,who:<DwWho name={[a.familyName,a.givenName].filter(Boolean).join(" ")||"—"} sub={a.staffNumber}/>,what:<>{advanceKind(a.kind,lang)} · {showMoney(a.totalAmount,lang)}{a.reason&&<small>{a.reason}</small>}</>,
  by:who(a.requestedBy)??"—",acts:<Acts><PayBtn label={t("c.open")} icon={Eye} href={payHref("advances",a.id)}/>{buttons("adv",a.id,a.version,`${a.familyName??""} · ${showMoney(a.totalAmount,lang)}`,true)}</Acts>}));
 const otRows:Row[]=(overtime.data?.items??[]).map(o=>({key:o.id,who:<DwWho name={[o.familyName,o.givenName].filter(Boolean).join(" ")||"—"} sub={o.staffNumber}/>,what:<>{fmtTime(lang,o.startsAt)} – {fmtTime(lang,o.endsAt)}</>,by:"—",
  acts:<Acts><PayBtn label={t("c.approve")} icon={Check} need="m24:overtime_authorize" busy={cmd.busy} confirmFor={`${o.familyName??""} · ${fmtTime(lang,o.startsAt)}`} onClick={()=>void cmd.run(()=>call("POST",`shifts/${o.id}/overtime-authorization`),reload,t("c.approved"))}/>
   <PayBtn label={t("c.refuse")} icon={X} reason={t("approvals.overtimeRefuse")}/></Acts>}));
 const acctRows:Row[]=(accts.data?.items??[]).map(a=>({key:a.id,who:<DwWho name={[a.familyName,a.givenName].filter(Boolean).join(" ")||"—"} sub={a.staffNumber}/>,what:<>{a.accountMask??"—"}</>,
  by:who(a.requestedBy)??"—",acts:buttons("acct",a.id,a.version,`${a.familyName??""} · ${t("accounts.title")}`,true)}));
 const draftRules=(rules.data??[]).filter(x=>x.status==="DRAFT");
 const ruleRows:Row[]=draftRules.map(x=>({key:x.id,who:<b>{x.countryCode} · {x.employerCode}</b>,what:<>{t("ded.version",{v:x.ruleVersion})} · {String(x.currency).trim()} · {fmtDay(x.effectiveFrom)}<small>{x.sourceReference}</small></>,
  by:who(x.createdBy)??"—",acts:buttons("rules",x.id,x.version,`${x.countryCode} · ${x.employerCode} · ${fmtDay(x.effectiveFrom)}`,true)}));
 const gradeRows:Row[]=(grades.data?.items??[]).map(g=>({key:g.id,who:<b>{g.code}</b>,what:<>{lang==="fr"?g.nameFr:g.nameEn} · {showMoney(g.baseAmount,lang)} + {showMoney(g.stepAmount,lang)}{g.reason&&<small>{g.reason}</small>}</>,
  by:who(g.requestedBy)??"—",acts:<Acts><PayBtn label={t("c.open")} icon={Eye} href={payHref("structures",g.id)}/>{buttons("grade",g.id,g.version,g.code,true)}</Acts>}));
 return <>
  {!embedded&&<PayHead title={t("approvals.title")} sub={t("approvals.sub")} icon={CheckSquare}/>}
  <ActionFail failure={cmd.failure} onReload={()=>{reload();cmd.clear();}}/>
  <Group title={t("approvals.runs")} rows={runRows} loading={runs.phase==="loading"} failure={runs.phase==="failed"?runs.failure:null} onRetry={runs.reload}/>
  {(heldRows.length>0||approvedRuns.phase==="failed")&&<Group title={t("approvals.heldPay")} rows={heldRows} failure={approvedRuns.phase==="failed"?approvedRuns.failure:null} onRetry={approvedRuns.reload}/>}
  <Group title={t("approvals.grades")} rows={gradeRows} loading={grades.phase==="loading"} failure={grades.phase==="failed"?grades.failure:null} onRetry={grades.reload}/>
  <Group title={t("approvals.rates")} rows={ruleRows} loading={rules.phase==="loading"} failure={rules.phase==="failed"?rules.failure:null} onRetry={rules.reload}/>
  <Group title={t("approvals.overtime")} rows={otRows} loading={overtime.phase==="loading"} failure={overtime.phase==="failed"?overtime.failure:null} onRetry={overtime.reload}/>
  <Group title={t("approvals.changes")} rows={adjRows} loading={adj.phase==="loading"} failure={adj.phase==="failed"?adj.failure:null} onRetry={adj.reload}/>
  <Group title={t("approvals.allowances")} rows={allowanceRows} loading={adj.phase==="loading"} failure={adj.phase==="failed"?adj.failure:null} onRetry={adj.reload}/>
  <Group title={t("approvals.advances")} rows={advRows} loading={advances.phase==="loading"} failure={advances.phase==="failed"?advances.failure:null} onRetry={advances.reload}/>
  <Group title={t("approvals.accounts")} rows={acctRows} loading={accts.phase==="loading"} failure={accts.phase==="failed"?accts.failure:null} onRetry={accts.reload}/>
  {dec&&<PayForm title={t("c.refuse")} fields={[{name:"why",label:t("c.reason"),type:"area",required:true,maxLength:300}]} submit={t("c.save")} onClose={()=>setDec(null)}
   onSubmit={async v=>{const r=await decide(dec.kind,dec.id,dec.version,false,v.why.trim());if(r.ok){reload();return null;}return refusal(lang,r);}}/>}
 </>;
}
