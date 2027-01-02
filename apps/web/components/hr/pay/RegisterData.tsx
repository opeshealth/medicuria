"use client";
/**
 * Live rows for the payroll registers that an existing hr-payroll-core read already answers:
 * - overtime: GET /overtime/requests (what staff asked for or payroll entered) and GET /overtime (roster shifts flagged as overtime,
 *   REQUESTED until a second person authorises them);
 * - allowances: the ALLOWANCE changes of the month, read period by period like the Changes screen.
 * A register not listed here returns null and keeps its drawn "Not connected" line.
 */
import {showMoney,type Page} from "../../../lib/hr/client";
import {enumLabel} from "../../../lib/hr/i18n";
import {DwPill,DwWho} from "../dw/Dw";
import {fmtDay,fmtTime} from "../ui";
import {allowanceMarks,allowanceMonths} from "../../../lib/hr/pay-items";
import {repeatMonths,requestTone,runPeriod,stopMonths} from "./data";
import {useAllAdjustments,useStaffOptions} from "./hooks";
import {useChangeMonth} from "./change-month";
import {useState} from "react";
import {X} from "lucide-react";
import {call} from "../../../lib/hr/client";
import {M24,PayBtn,PayForm,refusal,useApi,usePay,type Failure,type PayRow} from "./kit";
import type {Adjustment} from "./data";

export type RegisterRows={rows:PayRow[];loading:boolean;failure:Failure|null;reload:()=>void;node?:React.ReactNode};
type OvertimeShift={id:string;staffNumber:string;givenName?:string|null;familyName:string;templateCode:string;startsAt:string;endsAt:string;status:string;worked:boolean};

type OvertimeAsked={id:string;staffNumber:string;givenName?:string|null;familyName:string;workDate:string;clockIn:string;clockOut:string;reason:string;status:string};
/** Hours between two clock times; a time out before the time in is the next day. */
export const hoursOf=(from:string,to:string)=>{const min=(x:string)=>Number(x.slice(0,2))*60+Number(x.slice(3,5));return ((min(to)-min(from)+1440)%1440/60).toFixed(1);};

const who=(f?:string|null,g?:string|null)=>`${f??""} ${g??""}`.trim();
const otTone=(s:string)=>s==="AUTHORIZED"?"ok":"warn";

export function useOvertimeRows(on:boolean):RegisterRows|null{
 const {lang,l}=usePay();
 const d=useApi<Page<OvertimeShift>>(on?"overtime":null,{page:0,size:100}),asked=useApi<{items:OvertimeAsked[]}>(on?"overtime/requests":null);
 if(!on)return null;
 const items=d.phase==="ready"?(d.data?.items??[]):[];
 const requests=(asked.phase==="ready"?asked.data?.items??[]:[]).map(s=>{
  const hours=hoursOf(s.clockIn,s.clockOut),date=fmtDay(s.workDate),name=who(s.familyName,s.givenName);
  const state=s.status==="APPROVED"?l("Approved","Approuvées"):s.status==="REJECTED"?l("Refused","Refusées"):l("Waiting for approval","En attente d’approbation");
  return {key:s.id,search:`${name} ${s.staffNumber} ${s.reason}`,status:{key:s.status,label:state,tone:(s.status==="APPROVED"?"ok":s.status==="REJECTED"?"urg":"warn") as "ok"|"urg"|"warn"},
   plain:[`${name} ${s.staffNumber}`,date,hours,"—",s.reason,state],
   cells:[<DwWho name={name} sub={s.staffNumber}/>,date,hours,"—",s.reason,<DwPill tone={s.status==="APPROVED"?"ok":s.status==="REJECTED"?"urg":"warn"}>{state}</DwPill>,""]} satisfies PayRow;
 });
 const rows=items.map(s=>{
  const hours=((Date.parse(s.endsAt)-Date.parse(s.startsAt))/3600000).toFixed(1);
  const state=s.status==="AUTHORIZED"?l("Approved","Approuvées"):l("Waiting for approval","En attente d’approbation");
  const date=fmtTime(lang,s.startsAt);
  return {key:s.id,search:`${who(s.familyName,s.givenName)} ${s.staffNumber} ${s.templateCode}`,status:{key:s.status,label:state,tone:otTone(s.status) as "ok"|"warn"},
   plain:[`${who(s.familyName,s.givenName)} ${s.staffNumber}`,date,hours,"—",s.templateCode,state],
   cells:[<DwWho name={who(s.familyName,s.givenName)} sub={s.staffNumber}/>,date,hours,"—",s.templateCode,<DwPill tone={otTone(s.status)}>{state}</DwPill>,""]} satisfies PayRow;
 });
 return {rows:[...requests,...rows],loading:d.phase==="loading"||asked.phase==="loading",failure:d.phase==="failed"?d.failure??null:asked.phase==="failed"?asked.failure??null:null,reload:()=>{d.reload();asked.reload();}};
}
/**
 * "Add overtime": the hours somebody worked beyond the roster. Another person approves them (Waiting for me), then they stand in the attendance.
 * mine: the person declares their own hours (POST /me/requests), so nobody is chosen.
 */
export function AddOvertime({mine,onClose,onDone}:{mine?:boolean;onClose:()=>void;onDone:()=>void}){
 const {l,lang,t}=usePay();
 const staff=useStaffOptions(!mine);
 return <PayForm title={l("Overtime","Heures supplémentaires")} submit={t("c.sendApproval")} onClose={onClose}
  fields={[...(mine?[]:[{name:"staff",label:l("Employee","Employé"),type:"select" as const,required:true,options:staff.items.map(s=>({value:s.id,label:`${s.familyName} ${s.givenName} · ${s.staffNumber}`}))}]),
   {name:"date",label:l("Day","Jour"),type:"date",required:true},{name:"from",label:l("From","De"),type:"time",required:true},{name:"to",label:l("To","À"),type:"time",required:true},
   {name:"why",label:l("Reason","Motif"),type:"area",required:true,maxLength:300}]}
  onSubmit={async v=>{const hours={workDate:v.date,clockIn:v.from,clockOut:v.to,reason:v.why.trim()};
   const r=await call("POST",mine?"me/requests":"overtime/requests",{body:mine?{kind:"OVERTIME",...hours}:{staffId:v.staff,...hours}});if(r.ok)onDone();return refusal(lang,r);}}/>;
}

export function useAllowanceRows(on:boolean):RegisterRows|null{
 const {lang,l,t}=usePay();
 const adj=useAllAdjustments(12,on);
 const [ending,setEnding]=useState<Adjustment|null>(null);
 if(!on)return null;
 const rows=adj.items.filter(a=>a.kind==="ALLOWANCE").map(a=>{
  const st=enumLabel(lang,"adjst",a.status),more=`${allowanceMonths(lang,a)} · ${allowanceMarks(lang,{taxable:a.taxable,cnps:a.cnpsCounted})}`;
  return {key:a.id,search:`${a.familyName??""} ${a.staffNumber??""} ${a.reason}`,status:{key:a.status,label:st,tone:requestTone(a.status)},
   plain:[`${a.familyName??""} ${a.staffNumber??""}`.trim(),`${a.reason} (${more})`,showMoney(a.amount,lang),st],
   cells:[<DwWho name={a.familyName??""} sub={a.staffNumber}/>,<>{a.reason}<small>{more}</small></>,showMoney(a.amount,lang),<DwPill tone={requestTone(a.status)}>{st}</DwPill>,
    a.status==="APPROVED"&&!a.repeatStoppedFrom?<PayBtn label={l("Stop","Arrêter")} icon={X} need={a.repeatUntil?M24.payrollApprove:M24.payrollPrepare} onClick={()=>setEnding(a)}/>:""]} satisfies PayRow;
 });
 /* Stopping an allowance never edits it: a correction row (a DEDUCTION of the same amount in the same month, naming the allowance) goes to
    a second person like any change of the month. One that repeats is stopped from a later month by whoever approves pay; the months already paid stay. */
 const first=adj.periods.find(p=>p.id===ending?.periodId)?.periodEnd;
 const node=ending&&ending.repeatUntil&&first?<PayForm title={l("Stop this allowance","Arrêter cette prime")} intro={l("The months already paid stay. Nobody stops their own allowance.","Les mois déjà payés restent. Personne n’arrête sa propre prime.")}
  fields={[{name:"from",label:l("First month without it","Premier mois sans cette prime"),type:"select",required:true,options:stopMonths(first,ending.repeatUntil).map(m=>({value:m,label:m.slice(0,7)}))},
   {name:"why",label:t("c.reason"),type:"area",required:true,maxLength:300}]} submit={l("Stop","Arrêter")} onClose={()=>setEnding(null)}
  onSubmit={async v=>{const r=await call("POST",`adjustments/${ending.id}/stop`,{body:{expectedVersion:ending.version,from:v.from,reason:v.why.trim()}});const why=refusal(lang,r);if(!why)adj.reload();return why;}}/>
 :ending&&<PayForm title={l("Stop this allowance","Arrêter cette prime")} intro={l("A correction of the same amount is sent for approval; the allowance itself is kept.","Une correction du même montant est soumise à approbation ; la prime est conservée.")}
  fields={[{name:"why",label:t("c.reason"),type:"area",required:true,maxLength:250}]} submit={t("c.send")} onClose={()=>setEnding(null)}
  onSubmit={async v=>{const r=await call("POST","adjustments",{body:{periodId:ending.periodId,staffId:ending.staffId,kind:"DEDUCTION",amount:String(Number(ending.amount)),
   reason:`${l("End of allowance","Fin de prime")} ${ending.id.slice(0,8)}: ${v.why.trim()}`.slice(0,300)}});const why=refusal(lang,r);if(!why)adj.reload();return why;}}/>;
 return {rows,loading:adj.phase==="loading",failure:adj.phase==="failed"?adj.failure??null:null,reload:adj.reload,node};
}

type AllowanceType={id:string;nameEn:string;nameFr:string;usualAmount:string;status:string;taxable?:boolean;cnpsCounted?:boolean};
/** "Give an allowance": the allowance of one person for an open month. It is a change of the month like the others and waits for a second person.
 *  The hospital's approved types are offered with their usual amount; a hospital without types writes the name. */
/** staffId: the form was opened from that person's pay file, so nobody is chosen. */
export function GiveAllowance({staffId,onClose,onDone}:{staffId?:string;onClose:()=>void;onDone:()=>void}){
 const {l,lang,t}=usePay();
 const staff=useStaffOptions(!staffId);
 const adj=useAllAdjustments(12);
 const types=(useApi<Page<AllowanceType>>("allowance-types",{page:0,size:100}).data?.items??[]).filter(x=>x.status==="APPROVED");
 const open=adj.periods.filter(p=>p.status==="OPEN");
 const label=l("Allowance","Prime"),month=useChangeMonth(open,adj.phase==="ready");
 return <PayForm key={month.key} title={l("Give an allowance","Attribuer une prime")} submit={t("c.sendApproval")} onClose={onClose}
  offReason={adj.phase==="ready"&&!open.length?t("runs.noOpenPeriod"):null}
  fields={[...(staffId?[]:[{name:"staff",label:l("Employee","Employé"),type:"select" as const,required:true,options:staff.items.map(s=>({value:s.id,label:`${s.familyName} ${s.givenName} · ${s.staffNumber}`}))}]),
   {name:"period",label:l("Month","Mois"),type:"select",required:true,options:open.map(p=>({value:p.id,label:runPeriod(p)})),...month.field},
   types.length?{name:"type",label,type:"select",required:true,options:types.map(x=>({value:x.id,label:`${l(x.nameEn,x.nameFr)} · ${showMoney(x.usualAmount,lang)} · ${allowanceMarks(lang,{taxable:x.taxable,cnps:x.cnpsCounted})}`})),
    hint:l("Tax and CNPS follow the marks of the type.","L’impôt et la CNPS suivent les marques du type.")}:{name:"type",label,required:true,maxLength:300,hint:l("Without an allowance type it is taxed and counted for CNPS.","Sans type de prime, elle est imposée et compte pour la CNPS.")},
   {name:"amount",label:l("Monthly amount","Montant mensuel"),type:"number",required:true},
   {name:"until",label:l("Paid","Versée"),type:"select",required:true,value:"once",hint:l("One approval covers every month up to the last one. It can be stopped earlier.","Une seule approbation vaut pour chaque mois jusqu’au dernier. Elle peut être arrêtée plus tôt."),
    from:v=>{const p=open.find(x=>x.id===v.period);return {options:[{value:"once",label:l("This month only","Ce mois seulement")},...(p?repeatMonths(p.periodEnd).map(m=>({value:m,label:l(`Every month until ${m.slice(0,7)}`,`Chaque mois jusqu’à ${m.slice(0,7)}`)})):[])]};}}]}
  onSubmit={async v=>{const p=open.find(x=>x.id===v.period),type=types.find(x=>x.id===v.type);
   if(v.until!=="once"&&!(p&&repeatMonths(p.periodEnd).includes(v.until)))return l("Choose the last month again.","Choisissez de nouveau le dernier mois.");
   const r=await call("POST","adjustments",{body:{periodId:v.period,staffId:staffId??v.staff,kind:"ALLOWANCE",amount:v.amount.trim(),reason:type?l(type.nameEn,type.nameFr):v.type.trim(),
    ...(type?{allowanceTypeId:type.id}:{}),...(v.until!=="once"?{repeatUntil:v.until}:{})}});if(r.ok)onDone();return refusal(lang,r);}}/>;
}
