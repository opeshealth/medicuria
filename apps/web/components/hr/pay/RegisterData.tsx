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
import {useApi,usePay,type Failure,type PayRow} from "./kit";

export type RegisterRows={rows:PayRow[];loading:boolean;failure:Failure|null;reload:()=>void};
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
 const {lang}=usePay();
 const adj=useAllAdjustments(12,on);
 if(!on)return null;
 const rows=adj.items.filter(a=>a.kind==="ALLOWANCE").map(a=>{
  const st=enumLabel(lang,"adj",a.status);
  return {key:a.id,search:`${a.familyName??""} ${a.staffNumber??""} ${a.reason}`,status:{key:a.status,label:st,tone:requestTone(a.status)},
   plain:[`${a.familyName??""} ${a.staffNumber??""}`.trim(),a.reason,showMoney(a.amount,lang),st],
   cells:[<DwWho name={a.familyName??""} sub={a.staffNumber}/>,a.reason,showMoney(a.amount,lang),<DwPill tone={requestTone(a.status)}>{st}</DwPill>,""]} satisfies PayRow;
 });
 return {rows,loading:adj.phase==="loading",failure:adj.phase==="failed"?adj.failure??null:null,reload:adj.reload};
}
