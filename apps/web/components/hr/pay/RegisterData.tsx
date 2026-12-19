"use client";
/**
 * Live rows for the payroll registers that an existing hr-payroll-core read already answers:
 * - overtime: GET /overtime (roster shifts flagged as overtime, REQUESTED until a second person authorises them);
 * - allowances: the ALLOWANCE changes of the month, read period by period like the Changes screen.
 * A register not listed here returns null and keeps its drawn "Not connected" line.
 */
import {showMoney,type Page} from "../../../lib/hr/client";
import {enumLabel} from "../../../lib/hr/i18n";
import {DwPill,DwWho} from "../dw/Dw";
import {fmtTime} from "../ui";
import {requestTone} from "./data";
import {useAllAdjustments} from "./hooks";
import {useState} from "react";
import {X} from "lucide-react";
import {call} from "../../../lib/hr/client";
import {M24,PayBtn,PayForm,refusal,useApi,usePay,type Failure,type PayRow} from "./kit";
import type {Adjustment} from "./data";

export type RegisterRows={rows:PayRow[];loading:boolean;failure:Failure|null;reload:()=>void;node?:React.ReactNode};
type OvertimeShift={id:string;staffNumber:string;givenName?:string|null;familyName:string;templateCode:string;startsAt:string;endsAt:string;status:string;worked:boolean};

const who=(f?:string|null,g?:string|null)=>`${f??""} ${g??""}`.trim();
const otTone=(s:string)=>s==="AUTHORIZED"?"ok":"warn";

export function useOvertimeRows(on:boolean):RegisterRows|null{
 const {lang,l}=usePay();
 const d=useApi<Page<OvertimeShift>>(on?"overtime":null,{page:0,size:100});
 if(!on)return null;
 const items=d.phase==="ready"?(d.data?.items??[]):[];
 const rows=items.map(s=>{
  const hours=((Date.parse(s.endsAt)-Date.parse(s.startsAt))/3600000).toFixed(1);
  const state=s.status==="AUTHORIZED"?l("Approved","Approuvées"):l("Waiting for approval","En attente d’approbation");
  const date=fmtTime(lang,s.startsAt);
  return {key:s.id,search:`${who(s.familyName,s.givenName)} ${s.staffNumber} ${s.templateCode}`,status:{key:s.status,label:state,tone:otTone(s.status) as "ok"|"warn"},
   plain:[`${who(s.familyName,s.givenName)} ${s.staffNumber}`,date,hours,"—",s.templateCode,state],
   cells:[<DwWho name={who(s.familyName,s.givenName)} sub={s.staffNumber}/>,date,hours,"—",s.templateCode,<DwPill tone={otTone(s.status)}>{state}</DwPill>,""]} satisfies PayRow;
 });
 return {rows,loading:d.phase==="loading",failure:d.phase==="failed"?d.failure??null:null,reload:d.reload};
}

export function useAllowanceRows(on:boolean):RegisterRows|null{
 const {lang,l,t}=usePay();
 const adj=useAllAdjustments(12,on);
 const [ending,setEnding]=useState<Adjustment|null>(null);
 if(!on)return null;
 const rows=adj.items.filter(a=>a.kind==="ALLOWANCE").map(a=>{
  const st=enumLabel(lang,"adj",a.status);
  return {key:a.id,search:`${a.familyName??""} ${a.staffNumber??""} ${a.reason}`,status:{key:a.status,label:st,tone:requestTone(a.status)},
   plain:[`${a.familyName??""} ${a.staffNumber??""}`.trim(),a.reason,showMoney(a.amount,lang),st],
   cells:[<DwWho name={a.familyName??""} sub={a.staffNumber}/>,a.reason,showMoney(a.amount,lang),<DwPill tone={requestTone(a.status)}>{st}</DwPill>,
    a.status==="APPROVED"?<PayBtn label={l("Stop","Arrêter")} icon={X} need={M24.payrollPrepare} onClick={()=>setEnding(a)}/>:""]} satisfies PayRow;
 });
 /* Stopping an allowance never edits it: a correction row (a DEDUCTION of the same amount in the same month, naming the allowance) goes to
    a second person like any change of the month. */
 const node=ending&&<PayForm title={l("Stop this allowance","Arrêter cette prime")} intro={l("A correction of the same amount is sent for approval; the allowance itself is kept.","Une correction du même montant est soumise à approbation ; la prime est conservée.")}
  fields={[{name:"why",label:t("c.reason"),type:"area",required:true,maxLength:250}]} submit={t("c.send")} onClose={()=>setEnding(null)}
  onSubmit={async v=>{const r=await call("POST","adjustments",{body:{periodId:ending.periodId,staffId:ending.staffId,kind:"DEDUCTION",amount:ending.amount,
   reason:`${l("End of allowance","Fin de prime")} ${ending.id.slice(0,8)}: ${v.why.trim()}`.slice(0,300)}});const why=refusal(lang,r);if(!why)adj.reload();return why;}}/>;
 return {rows,loading:adj.phase==="loading",failure:adj.phase==="failed"?adj.failure??null:null,reload:adj.reload,node};
}
