"use client";
/** Changes this month (pay adjustments) and payment account changes: both are held by the payroll service, so both lists, records and decisions are connected. */
import {Check,CreditCard,Eye,FileText,Plus,Printer,SlidersHorizontal,X} from "lucide-react";
import {useState} from "react";
import {call,showMoney,validMoney} from "../../../lib/hr/client";
import type {Page} from "../../../lib/hr/client";
import {enumLabel} from "../../../lib/hr/i18n";
import {allowanceMarks,allowanceMonths} from "../../../lib/hr/pay-items";
import {usePreview} from "../../drawn-support/DualPreview";
import {DwCard,DwKv,DwPill,DwWho} from "../dw/Dw";
import {fmtTime} from "../ui";
import {requestTone,runPeriod,type AccountChange,type Adjustment,type Run} from "./data";
import {NcForm} from "./forms";
import {useAccountNewSend} from "./PayRegistersLive";
import {useAllAdjustments,useStaffOptions} from "./hooks";
import {useChangeMonth} from "./change-month";
import {Acts,ActionFail,Crumb,Failed,Loading,M24,NotConnected,PayBtn,PayForm,PayHead,PayList,useApi,useCommand,usePay,refusal,type FieldSpec,type PayRow} from "./kit";
import {payHref} from "./routes";

const ADJ_KINDS=["BONUS","ARREARS","CORRECTION","ALLOWANCE","BENEFIT","DEDUCTION"];

function DecisionButtons({need,pending,busy,confirmFor,onApprove,onRefuse}:{need:string;pending:boolean;busy:boolean;confirmFor:string;onApprove:()=>void;onRefuse:()=>void}){
 const {t}=usePay();
 const reason=pending?null:t("c.notPending");
 return <Acts><PayBtn label={t("c.approve")} icon={Check} need={need} busy={busy} confirmFor={confirmFor} reason={reason} onClick={onApprove}/>
  <PayBtn label={t("c.refuse")} icon={X} need={need} reason={reason} onClick={onRefuse}/></Acts>;
}

/* ---------------------------------------------------------------- changes of the month */
export function ChangesList({embedded}:{embedded?:boolean}){
 const {t,lang,l}=usePay();
 const adj=useAllAdjustments();
 const staff=useStaffOptions();
 const cmd=useCommand();
 const [dlg,setDlg]=useState<null|"new"|{id:string;version:number}>(null);
 const periodOf=(id?:string)=>{const p=adj.periods.find(x=>x.id===id);return p?runPeriod(p):"—";};
 /** Decides one pay change of the list at the version read; a refusal carries its note. */
 const decide=(a:Adjustment,approve:boolean,note?:string)=>call("POST",`adjustments/${a.id}/decision`,{body:{expectedVersion:a.version,approve,...(note?{note}:{})}});
 const rows:PayRow[]=adj.items.map(a=>({key:a.id,search:`${a.familyName??""} ${a.staffNumber??""} ${a.reason}`,
  status:{key:a.status,label:enumLabel(lang,"adjst",a.status),tone:requestTone(a.status)},
  plain:[`${a.familyName??""} ${a.staffNumber??""}`,periodOf(a.periodId),enumLabel(lang,"adj",a.kind),`${showMoney(a.amount,lang)} ${String(a.currency??"").trim()}`,a.reason,enumLabel(lang,"adjst",a.status)],
  cells:[<DwWho name={a.familyName??"—"} sub={a.staffNumber}/>,periodOf(a.periodId),enumLabel(lang,"adj",a.kind),showMoney(a.amount,lang),a.reason,
   <DwPill tone={requestTone(a.status)}>{enumLabel(lang,"adjst",a.status)}</DwPill>,
   <Acts><PayBtn label={t("c.detail")} icon={Eye} href={payHref("changes",a.id)}/>
    {a.status==="REQUESTED"&&<DecisionButtons need={M24.payrollApprove} pending busy={cmd.busy} confirmFor={`${a.familyName??""} · ${enumLabel(lang,"adj",a.kind)}`}
     onApprove={()=>void cmd.run(()=>decide(a,true),adj.reload,t("c.approved"))} onRefuse={()=>setDlg({id:a.id,version:a.version})}/>}</Acts>]}));
 const open=adj.periods.filter(p=>p.status==="OPEN");
 const addBtn=<PayBtn kind="p" label={t("changes.add")} icon={Plus} need={M24.payrollPrepare} onClick={()=>setDlg("new")} reason={adj.phase==="ready"&&open.length===0?t("runs.noOpenPeriod"):null}/>;
 const approvedRuns=(useApi<{items:Run[]}>("runs",{page:0,size:100},[]).data?.items??[]).filter(r=>["APPROVED","RECONCILED"].includes(r.status));
 const month=useChangeMonth(open,adj.phase==="ready");
 const fields:FieldSpec[]=[
  {name:"staff",label:l("Employee","Employé"),type:"select",required:true,options:staff.items.map(s=>({value:s.id,label:`${s.familyName} ${s.givenName} · ${s.staffNumber}`}))},
  {name:"period",label:l("Month","Mois"),type:"select",required:true,options:open.map(p=>({value:p.id,label:`${runPeriod(p)} · ${p.employerCode}`})),...month.field},
  {name:"kind",label:l("Kind","Type"),type:"select",required:true,options:[
   ...ADJ_KINDS.map(k=>({value:k,label:enumLabel(lang,"adj",k)})),
   {value:"UNPAID",label:l("Unpaid days","Jours non payés"),off:t("changes.kindOff")},{value:"M13",label:l("Thirteenth month","Treizième mois"),off:t("changes.kindOff")}]},
  {name:"amount",label:l("Amount, or number of days","Montant ou nombre de jours"),type:"text",required:true,hint:t("changes.amountHint")},
  {name:"why",label:l("Why","Motif"),type:"area",required:true,maxLength:300},
  {name:"corrects",label:t("changes.corrects"),type:"select",hint:t("changes.correctsHint"),options:approvedRuns.map(r=>({value:r.id,label:runPeriod(r)+" · "+t("run.no",{n:r.runNo})}))}];
 return <>
  {embedded?<Acts>{addBtn}</Acts>:<PayHead title={t("changes.title")} sub={t("changes.sub")} icon={SlidersHorizontal} acts={addBtn}/>}
  <ActionFail failure={cmd.failure} onReload={()=>{adj.reload();cmd.clear();}}/>
  <PayList title={t("changes.title")} exportName="changes-of-the-month" cols={[t("c.employee"),t("c.month"),t("c.kind"),t("changes.amountOrDays"),t("c.why"),t("c.state"),""]} rows={rows}
   loading={adj.phase==="loading"} failure={adj.phase==="failed"?adj.failure:null} onRetry={adj.reload}/>
  {dlg==="new"&&<PayForm key={month.key} title={t("changes.formTitle")} fields={fields} submit={t("c.sendApproval")} onClose={()=>setDlg(null)}
   onSubmit={async v=>{
    if(!validMoney(v.amount.trim()))return t("changes.amountHint");
    const r=await call("POST","adjustments",{body:{periodId:v.period,staffId:v.staff,kind:v.kind,amount:v.amount.trim(),reason:v.why.trim(),...(v.corrects?{correctsRunId:v.corrects}:{})}});
    if(r.ok){adj.reload();return null;}return refusal(lang,r);}}/>}
  {dlg&&typeof dlg==="object"&&<PayForm title={t("c.refuse")} fields={[{name:"why",label:t("c.reason"),type:"area",required:true,maxLength:300}]} submit={t("c.save")} onClose={()=>setDlg(null)}
   onSubmit={async v=>{const a=adj.items.find(x=>x.id===dlg.id);if(!a)return t("c.notFound");const r=await decide(a,false,v.why.trim());if(r.ok){adj.reload();return null;}return refusal(lang,r);}}/>}
 </>;
}

export function ChangeRecord({id}:{id:string}){
 const {t,lang,who}=usePay();
 const adj=useAllAdjustments();
 const prev=usePreview(lang);
 const cmd=useCommand();
 const [refuse,setRefuse]=useState(false);
 if(adj.phase==="loading"&&adj.items.length===0)return <Loading/>;
 if(adj.phase==="failed"&&adj.failure)return <Failed failure={adj.failure} onRetry={adj.reload}/>;
 const a=adj.items.find(x=>x.id===id);
 if(!a)return <><Crumb label={t("changes.title")} href={payHref("changes")} id={id}/><NotConnected reason={t("c.notFound")}/></>;
 const p=adj.periods.find(x=>x.id===a.periodId);
 const c=String(a.currency??p?.currency??"").trim();
 const rows:[string,string][]=[[t("c.employee"),`${a.familyName??"—"} ${a.staffNumber??""}`],[t("c.state"),enumLabel(lang,"adjst",a.status)],[t("c.askedBy"),who(a.requestedBy)??"—"],[t("c.decidedBy"),who(a.approvedBy)??"—"],
  [t("c.month"),p?runPeriod(p):"—"],[t("c.kind"),enumLabel(lang,"adj",a.kind)],[t("c.amount"),`${showMoney(a.amount,lang)} ${c}`],[t("c.why"),a.reason],...(a.kind==="ALLOWANCE"?[[lang==="fr"?"Versée":"Paid",allowanceMonths(lang,a)],[lang==="fr"?"Impôt et CNPS":"Tax and CNPS",allowanceMarks(lang,{taxable:a.taxable,cnps:a.cnpsCounted})]] as [string,string][]:[])];
 const decide=(approve:boolean,note?:string)=>call("POST",`adjustments/${a.id}/decision`,{body:{expectedVersion:a.version,approve,...(note?{note}:{})}});
 return <>
  <Crumb label={t("changes.title")} href={payHref("changes")} id={a.id.slice(0,8)}/>
  <PayHead title={t("changes.record")} sub={a.familyName??""} icon={FileText} acts={<>
   {a.status==="REQUESTED"&&<DecisionButtons need={M24.payrollApprove} pending busy={cmd.busy} confirmFor={`${a.familyName??""} · ${enumLabel(lang,"adj",a.kind)}`}
    onApprove={()=>void cmd.run(()=>decide(true),adj.reload,t("c.approved"))} onRefuse={()=>setRefuse(true)}/>}
   <PayBtn label={t("c.print")} icon={Printer} onClick={()=>prev.open({title:t("changes.record"),sections:[{heading:t("c.request"),rows}]})}/></>}/>
  <ActionFail failure={cmd.failure} onReload={()=>{adj.reload();cmd.clear();}}/>
  <DwCard title={t("c.request")}><DwKv rows={rows}/></DwCard>
  {refuse&&<PayForm title={t("c.refuse")} fields={[{name:"why",label:t("c.reason"),type:"area",required:true,maxLength:300}]} submit={t("c.save")} onClose={()=>setRefuse(false)}
   onSubmit={async v=>{const r=await decide(false,v.why.trim());if(r.ok){adj.reload();return null;}return refusal(lang,r);}}/>}
  {prev.node}
 </>;
}

/* ---------------------------------------------------------------- payment account changes */
export function AccountsList(){
 const {t,lang,who}=usePay();
 const list=useApi<Page<AccountChange>>("payment-account-changes",{size:100},[],true);
 const cmd=useCommand();
 const [dlg,setDlg]=useState<null|"new"|{id:string;version:number}>(null);
 const sendAccount=useAccountNewSend(list.reload);   // V521 payment method, approved by another person
 /** Decides one payment account change of the list at the version read; a refusal carries its note. */
 const decide=(a:AccountChange,approve:boolean,note?:string)=>call("POST",`payment-account-changes/${a.id}/decision`,{body:{expectedVersion:a.version,approve,...(note?{note}:{})}});
 const rows:PayRow[]=(list.data?.items??[]).map(a=>({key:a.id,search:`${a.familyName??""} ${a.staffNumber??""}`,
  status:{key:a.status,label:enumLabel(lang,"acct",a.status),tone:requestTone(a.status)},
  plain:[`${a.familyName??""} ${a.staffNumber??""}`,a.accountMask??"",who(a.requestedBy)??"",enumLabel(lang,"acct",a.status)],
  cells:[<DwWho name={a.familyName??"—"} sub={a.staffNumber}/>,a.accountMask??"—",who(a.requestedBy)??"—",<DwPill tone={requestTone(a.status)}>{enumLabel(lang,"acct",a.status)}</DwPill>,
   <Acts><PayBtn label={t("c.detail")} icon={Eye} href={payHref("accounts",a.id)}/>
    {a.status==="REQUESTED"&&<DecisionButtons need={M24.contractApprove} pending busy={cmd.busy} confirmFor={`${a.familyName??""} · ${t("accounts.title")}`}
     onApprove={()=>void cmd.run(()=>decide(a,true),list.reload,t("c.approved"))} onRefuse={()=>setDlg({id:a.id,version:a.version})}/>}</Acts>]}));
 return <>
  <PayHead title={t("accounts.title")} sub={t("accounts.sub")} icon={CreditCard} acts={<PayBtn kind="p" label={t("accounts.new")} icon={Plus} need={M24.contractManage} onClick={()=>setDlg("new")}/>}/>
  <ActionFail failure={cmd.failure} onReload={()=>{list.reload();cmd.clear();}}/>
  <PayList title={t("accounts.title")} exportName="payment-account-changes" cols={[t("c.employee"),t("accounts.newAccount"),t("c.askedBy"),t("c.state"),""]} rows={rows}
   loading={list.phase==="loading"} failure={list.phase==="failed"?list.failure:null} onRetry={list.reload}/>
  {dlg==="new"&&<NcForm kind="accountNew" onClose={()=>setDlg(null)} onSend={sendAccount}/>}
  {dlg&&typeof dlg==="object"&&<PayForm title={t("c.refuse")} fields={[{name:"why",label:t("c.reason"),type:"area",required:true,maxLength:300}]} submit={t("c.save")} onClose={()=>setDlg(null)}
   onSubmit={async v=>{const a=(list.data?.items??[]).find(x=>x.id===dlg.id);if(!a)return t("c.notFound");const r=await decide(a,false,v.why.trim());if(r.ok){list.reload();return null;}return refusal(lang,r);}}/>}
 </>;
}

export function AccountRecord({id}:{id:string}){
 const {t,lang,who}=usePay();
 const list=useApi<Page<AccountChange>>("payment-account-changes",{size:100},[]);
 const prev=usePreview(lang);
 const cmd=useCommand();
 const [refuse,setRefuse]=useState(false);
 if(list.phase==="loading"&&!list.data)return <Loading/>;
 if(list.phase==="failed"&&list.failure)return <Failed failure={list.failure} onRetry={list.reload}/>;
 const a=(list.data?.items??[]).find(x=>x.id===id);
 if(!a)return <><Crumb label={t("accounts.title")} href={payHref("accounts")} id={id}/><NotConnected reason={t("c.notFound")}/></>;
 const rows:[string,string][]=[[t("c.employee"),`${a.familyName??"—"} ${a.staffNumber??""}`],[t("c.state"),enumLabel(lang,"acct",a.status)],[t("c.askedBy"),who(a.requestedBy)??"—"],
  [t("c.decidedBy"),who(a.decidedBy)??"—"],[t("accounts.newAccount"),a.accountMask??"—"],[t("c.when"),a.createdAt?fmtTime(lang,a.createdAt):"—"]];
 const decide=(approve:boolean,note?:string)=>call("POST",`payment-account-changes/${a.id}/decision`,{body:{expectedVersion:a.version,approve,...(note?{note}:{})}});
 return <>
  <Crumb label={t("accounts.title")} href={payHref("accounts")} id={a.id.slice(0,8)}/>
  <PayHead title={t("accounts.record")} sub={a.familyName??""} icon={CreditCard} acts={<>
   {a.status==="REQUESTED"&&<DecisionButtons need={M24.contractApprove} pending busy={cmd.busy} confirmFor={`${a.familyName??""}`}
    onApprove={()=>void cmd.run(()=>decide(true),list.reload,t("c.approved"))} onRefuse={()=>setRefuse(true)}/>}
   <PayBtn label={t("c.print")} icon={Printer} onClick={()=>prev.open({title:t("accounts.record"),sections:[{heading:t("c.request"),rows}]})}/></>}/>
  <ActionFail failure={cmd.failure} onReload={()=>{list.reload();cmd.clear();}}/>
  <DwCard title={t("c.request")}><DwKv rows={rows}/></DwCard>
  {refuse&&<PayForm title={t("c.refuse")} fields={[{name:"why",label:t("c.reason"),type:"area",required:true,maxLength:300}]} submit={t("c.save")} onClose={()=>setRefuse(false)}
   onSubmit={async v=>{const r=await decide(false,v.why.trim());if(r.ok){list.reload();return null;}return refusal(lang,r);}}/>}
  {prev.node}
 </>;
}
