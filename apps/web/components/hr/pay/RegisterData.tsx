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
import {requestTone,runPeriod} from "./data";
import {useAllAdjustments,useStaffOptions} from "./hooks";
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
  const st=enumLabel(lang,"adjst",a.status);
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

type AllowanceType={id:string;nameEn:string;nameFr:string;usualAmount:string;status:string};
/** "Give an allowance": the allowance of one person for an open month. It is a change of the month like the others and waits for a second person.
 *  The hospital's approved types are offered with their usual amount; a hospital without types writes the name. */
export function GiveAllowance({onClose,onDone}:{onClose:()=>void;onDone:()=>void}){
 const {l,lang,t}=usePay();
 const staff=useStaffOptions();
 const adj=useAllAdjustments(12);
 const types=(useApi<Page<AllowanceType>>("allowance-types",{page:0,size:100}).data?.items??[]).filter(x=>x.status==="APPROVED");
 const open=adj.periods.filter(p=>p.status==="OPEN");
 const label=l("Allowance","Prime");
 return <PayForm title={l("Give an allowance","Attribuer une prime")} submit={t("c.sendApproval")} onClose={onClose}
  offReason={adj.phase==="ready"&&!open.length?t("runs.noOpenPeriod"):null}
  fields={[{name:"staff",label:l("Employee","Employé"),type:"select",required:true,options:staff.items.map(s=>({value:s.id,label:`${s.familyName} ${s.givenName} · ${s.staffNumber}`}))},
   {name:"period",label:l("Month","Mois"),type:"select",required:true,options:open.map(p=>({value:p.id,label:runPeriod(p)}))},
   types.length?{name:"type",label,type:"select",required:true,options:types.map(x=>({value:l(x.nameEn,x.nameFr),label:`${l(x.nameEn,x.nameFr)} · ${showMoney(x.usualAmount,lang)}`}))}:{name:"type",label,required:true,maxLength:300},
   {name:"amount",label:l("Monthly amount","Montant mensuel"),type:"number",required:true}]}
  onSubmit={async v=>{const r=await call("POST","adjustments",{body:{periodId:v.period,staffId:v.staff,kind:"ALLOWANCE",amount:v.amount.trim(),reason:v.type.trim()}});if(r.ok)onDone();return refusal(lang,r);}}/>;
}
