"use client";
/**
 * The payroll registers that hr-payroll-core now holds (V525-V529): advances and court deductions (with repayment schedule), part-month pay,
 * final settlement and pay questions. Lists, record pages and forms keep the drawn layout of Registers.tsx; this file only supplies the rows,
 * the record values and the form submissions. Every figure comes from the service (the server computes pay, settlement lines and schedules).
 */
import Link from "next/link";
import {useCallback,type ReactNode} from "react";
import {call,showMoney,type Page} from "../../../lib/hr/client";
import {DwPill,DwWho,type PillTone} from "../dw/Dw";
import {useStaffOptions} from "./hooks";
import {PayForm,refusal,useApi,usePay,type FieldSpec,type PayRow,type Values} from "./kit";
import {monthFromToday} from "./data";
import {hasAmount,NOT_PAID_OUT} from "../../../lib/hr/pay-register";
import {payHref,type PaySlug} from "./routes";
import type {NcKind} from "./forms";
import type {RegisterRows} from "./RegisterData";

export type LiveReg="advances"|"part-month"|"settlement"|"questions";
export const LIVE_REGS:LiveReg[]=["advances","part-month","settlement","questions"];
export const isLiveReg=(r:string):r is LiveReg=>(LIVE_REGS as string[]).includes(r);
const PATH:Record<LiveReg,string>={advances:"advances","part-month":"part-month-pay",settlement:"final-settlements",questions:"pay-questions"};
type Row=Record<string,unknown>&{id:string;status:string;version:number;staffNumber?:string;givenName?:string;familyName?:string};

const S:Record<string,[string,string,PillTone]>={
 REQUESTED:["Waiting for approval","En attente d’approbation","warn"],APPROVED:["Approved","Approuvé","ok"],REJECTED:["Refused","Refusé","urg"],
 STOPPED:["Stopped","Arrêté","rou"],REPAID:["Repaid","Remboursé","ok"],ENTERED:["Waiting for check","À contrôler","warn"],CHECKED:["Checked","Contrôlé","ok"],
 SENT_BACK:["Sent back","Renvoyé","urg"],CORRECTED:["Corrected","Corrigé","rou"],PAID:["Paid","Payé","ok"],OPEN:["Waiting for an answer","En attente de réponse","warn"],ANSWERED:["Answered","Répondu","ok"],
};
const KIND:Record<string,[string,string]>={ADVANCE:["Salary advance","Avance sur salaire"],COURT_ORDER:["Court attachment","Saisie sur salaire"],UNION_DUES:["Union dues","Cotisation syndicale"],LOAN:["Loan","Prêt"]};
const WHY:Record<string,[string,string]>={STARTER:["New starter","Nouvel employé"],LEAVER:["Leaver","Départ"]};
/** The word for one kind of advance or court deduction. */
export const advanceKind=(kind:string,lang:"en"|"fr")=>KIND[kind]?.[lang==="fr"?1:0]??kind;
const s=(v:unknown)=>v==null?"":String(v);
const who=(r:Row)=>`${r.familyName??""} ${r.givenName??""}`.trim();

export function useStateWords(){
 const {l}=usePay();
 return useCallback((st:string)=>{const e=S[st];return {label:e?l(e[0],e[1]):st,tone:(e?.[2]??"rou") as PillTone};},[l]);
}

/** Live rows of one register, or null when the register is not one of these four. */
export function useLiveRows(reg:string):RegisterRows|null{
 const {lang,l}=usePay();
 const on=isLiveReg(reg);
 const word=useStateWords();
 const d=useApi<Page<Row>>(on?PATH[reg]:null,{page:0,size:100});
 if(!on)return null;
 const items=d.phase==="ready"?(d.data?.items??[]):[];
 const money=(v:unknown)=>showMoney(s(v)||null,lang);
 const rows=items.map(r=>{
  const status=r.paidOn?"PAID":r.status;
  const st=word(status);
  const open=<Link className="lnk" href={payHref(reg as PaySlug,r.id)}>{l("Open","Ouvrir")}</Link>;
  const name=<DwWho name={who(r)} sub={r.staffNumber}/>;
  const pill=<DwPill tone={st.tone}>{st.label}</DwPill>;
  let plain:string[];let cells:ReactNode[];
  if(reg==="advances"){
   const k=KIND[s(r.kind)]?l(KIND[s(r.kind)][0],KIND[s(r.kind)][1]):s(r.kind);
   plain=[`${who(r)} ${r.staffNumber??""}`,k,money(r.totalAmount),money(r.monthlyAmount),money(r.leftAmount),st.label];
   cells=[name,k,money(r.totalAmount),money(r.monthlyAmount),money(r.leftAmount),pill,open];
  }else if(reg==="part-month"){
   plain=[`${who(r)} ${r.staffNumber??""}`,money(r.monthlySalary),s(r.workingDays),st.label];
   cells=[name,money(r.monthlySalary),s(r.workingDays),pill,open];
  }else if(reg==="settlement"){
   plain=[`${who(r)} ${r.staffNumber??""}`,money(r.monthlySalary),s(r.daysUnpaid),st.label];
   cells=[name,money(r.monthlySalary),s(r.daysUnpaid),pill,open];
  }else{
   const month=s(r.payMonth).slice(0,7);
   plain=[`${who(r)} ${r.staffNumber??""}`,month,s(r.question),st.label];
   cells=[name,month,s(r.question),pill,open];
  }
  return {key:r.id,search:`${who(r)} ${r.staffNumber??""}`,status:{key:status,label:st.label,tone:st.tone},plain,cells} satisfies PayRow;
 });
 return {rows,loading:d.phase==="loading",failure:d.phase==="failed"?d.failure??null:null,reload:d.reload};
}

/** One record of a live register: its drawn field values, schedule, history lines and the commands its buttons send. */
export function useLiveRecord(reg:string,id:string){
 const {lang,l,who:nameOf}=usePay();
 const word=useStateWords();
 const on=isLiveReg(reg)&&id!=="layout";
 const d=useApi<Row>(on?`${PATH[reg as LiveReg]}/${id}`:null);
 if(!on)return null;
 const r=d.phase==="ready"?d.data:undefined;
 const money=(v:unknown)=>v==null||v===""?"—":showMoney(s(v),lang);
 const date=(v:unknown)=>v?s(v).slice(0,10):"—";
 const st=r?word(r.paidOn?"PAID":r.status).label:"—";
 const values:Record<string,string>={};
 if(r){
  const base={"Employee":`${who(r)} · ${r.staffNumber??""}`,"Staff member":`${who(r)} · ${r.staffNumber??""}`,"State":st,"Asked by":nameOf(s(r.requestedBy))??"—","Decided by":nameOf(s(r.decidedBy??r.checkedBy))??"—"};
  Object.assign(values,base);
  if(reg==="advances")Object.assign(values,{"Kind":KIND[s(r.kind)]?l(KIND[s(r.kind)][0],KIND[s(r.kind)][1]):s(r.kind),"Total":money(r.totalAmount),"Each month":money(r.monthlyAmount),
   "Left":money(r.leftAmount),"Reference":s(r.reference)||"—"});
  if(reg==="part-month")Object.assign(values,{"Monthly salary":money(r.monthlySalary),"Working days in the month":s(r.workingDays),"Days worked":s(r.daysWorked),
   "Why":WHY[s(r.reason)]?l(WHY[s(r.reason)][0],WHY[s(r.reason)][1]):s(r.reason),"Pay for the days worked":money(r.payAmount)});
  if(reg==="settlement")Object.assign(values,{"Monthly salary":money(r.monthlySalary),"Days worked, not yet paid":s(r.daysUnpaid),"Leave days owed":s(r.leaveDaysOwed),
   "Notice pay":money(r.noticePay),"End of service pay":money(r.endOfServicePay),"Advances still owed":money(r.advancesOwed),...(hasAmount(r.advancesNotPaidOut)?{[NOT_PAID_OUT]:money(r.advancesNotPaidOut)}:{}),"To pay, before tax":money(r.totalBeforeTax),"Paid":r.paidOn?`${money(r.paidAmount)} · ${date(r.paidOn)} · ${s(r.paymentReference)}`:l("Not yet","Pas encore")});
  if(reg==="questions")Object.assign(values,{"Month":s(r.payMonth).slice(0,7),"Question":s(r.question),"Answer":s(r.answer)||"—"});
 }
 const schedule=(r?.schedule as {month:string;taken:string;left:string;recorded:boolean}[]|undefined)??[];
 const history:string[]=[];
 if(r){
  history.push(`${date(r.createdAt)} · ${l("Entered","Saisi")}`);
  if(r.decidedAt)history.push(`${date(r.decidedAt)} · ${word(s(r.status)==="STOPPED"||s(r.status)==="REPAID"?"APPROVED":r.status).label}${r.decisionNote?" · "+s(r.decisionNote):""}`);
  if(r.checkedAt)history.push(`${date(r.checkedAt)} · ${l("Checked or sent back","Contrôlé ou renvoyé")}${r.checkNote??r.decisionNote?" · "+s(r.checkNote??r.decisionNote):""}`);
  if(r.sentBackAt&&r.sentBackByName)history.push(`${date(r.sentBackAt)} · ${l("Sent back by","Renvoyé par")} ${s(r.sentBackByName)}`);
  if(r.approvedAt)history.push(`${date(r.approvedAt)} · ${l("Approved","Approuvé")}`);
  if(r.stoppedAt)history.push(`${date(r.stoppedAt)} · ${l("Stopped","Arrêté")} · ${s(r.stopReason)}`);
  if(r.answeredAt)history.push(`${date(r.answeredAt)} · ${l("Answered","Répondu")}`);
  if(r.correctionReason)history.push(`${l("Correction","Correction")} · ${s(r.correctionReason)}`);
  for(const p of (r.repayments as {repayMonth:string;amount:string;leftAfter:string}[]|undefined)??[])
   history.push(`${p.repayMonth.slice(0,7)} · ${l("Taken","Retenu")} ${money(p.amount)} · ${l("Left","Reste")} ${money(p.leftAfter)}`);
 }
 /** Sends one decision; returns the refusal sentence or null. */
 const send=async(path:string,body:unknown)=>{
  const res=await call("POST",`${PATH[reg as LiveReg]}/${id}/${path}`,{body});
  if(res.ok)d.reload();
  return refusal(lang,res);
 };
 return {row:r,loading:d.phase==="loading",failure:d.phase==="failed"?d.failure??null:null,values,schedule,history,send,version:r?.version??0,status:r?.status};
}

/** The live forms. Returns null for a kind no service receives, so the caller keeps the drawn "not connected" form. */
/** staffId: a settlement opened from that person's pay file, so nobody is chosen. */
export function LiveRegisterForm({kind,reg,staffId,onClose,onDone,record}:{kind:NcKind;reg:string;staffId?:string;onClose:()=>void;onDone:()=>void;
 record?:{row?:Row;version:number;send:(path:string,body:unknown)=>Promise<string|null>}}){
 const {l,lang}=usePay();
 const staff=useStaffOptions(!staffId);
 const staffSel=(label:string):FieldSpec=>({name:"staff",label,type:"select",required:true,options:staff.items.map(x=>({value:x.id,label:`${x.familyName} ${x.givenName} · ${x.staffNumber}`}))});
 const n=(name:string,label:string,more?:Partial<FieldSpec>):FieldSpec=>({name,label,type:"number",required:true,...more});
 const months=Array.from({length:12},(_,i)=>{return monthFromToday(-i);});
 const monthSel:FieldSpec={name:"month",label:l("Month","Mois"),type:"select",required:true,options:months.map(m=>({value:m,label:m}))};
 const post=async(path:string,body:unknown)=>{const r=await call("POST",path,{body});if(r.ok)onDone();return refusal(lang,r);};
 const first=(m:string)=>m?`${m.slice(0,7)}-01`:"";
 const send=l("Send for approval","Envoyer pour approbation"),save=l("Save","Enregistrer");
 let spec:{title:string;submit:string;fields:FieldSpec[];go:(v:Values)=>Promise<string|null>}|null=null;
 if(kind==="loan"&&reg==="advances")spec={title:l("Advance or deduction","Avance ou saisie"),submit:send,fields:[staffSel(l("Employee","Employé")),
  {name:"kind",label:l("Kind","Type"),type:"select",required:true,options:Object.entries(KIND).map(([value,[en,fr]])=>({value,label:l(en,fr)}))},
  n("amount",l("Total amount","Montant total")),n("monthly",l("Taken each month","Retenu par mois")),{...monthSel,name:"first",label:l("First month","Premier mois"),
   options:Array.from({length:6},(_,i)=>{return monthFromToday(i);}).map(m=>({value:m,label:m}))},
  {name:"ref",label:l("Court order or reference","Référence du tribunal ou autre")},{name:"why",label:l("Why","Motif"),type:"area",required:true,maxLength:300}],
  go:v=>post("advances",{staffId:v.staff,kind:v.kind,totalAmount:v.amount,monthlyAmount:v.monthly,firstMonth:first(v.first),reference:v.ref||null,reason:v.why})};
 const pm=(correct:boolean)=>({title:correct?l("Correct details","Corriger"):l("Add","Ajouter"),submit:save,fields:[staffSel(l("Staff member","Employé")),monthSel,
  n("salary",l("Monthly salary","Salaire mensuel")),n("days",l("Working days in the month","Jours ouvrables du mois"),{max:31}),n("worked",l("Days worked","Jours travaillés"),{max:31}),
  {name:"why",label:l("Why","Motif"),type:"select" as const,required:true,options:Object.entries(WHY).map(([value,[en,fr]])=>({value,label:l(en,fr)}))},
  ...(correct?[{name:"correction",label:l("Reason for the correction","Motif de la correction"),type:"area" as const,required:true,maxLength:300}]:[])],
  go:(v:Values)=>post("part-month-pay",{staffId:v.staff,month:first(v.month),monthlySalary:v.salary,workingDays:Number(v.days),daysWorked:v.worked,reason:v.why,
   correctsId:correct?record?.row?.id??null:null,correctionReason:correct?v.correction:null})});
 if(kind==="partAdd"&&reg==="part-month")spec=pm(false);
 if(kind==="partCorrect"&&reg==="part-month")spec=pm(true);
 if((kind==="settlementNew"||kind==="partCorrect")&&reg==="settlement"){
  const correct=kind==="partCorrect";
  spec={title:correct?l("Correct details","Corriger"):l("New settlement","Nouveau solde"),submit:save,fields:[...(staffId?[]:[staffSel(l("Staff member","Employé"))]),
   {name:"reason",label:l("Reason","Motif"),type:"select",required:true,options:[["RESIGNATION","Resignation","Démission"],["END_OF_CONTRACT","End of contract","Fin de contrat"],
    ["DISMISSAL","Dismissal","Licenciement"],["SERIOUS_MISCONDUCT","Dismissal for serious misconduct","Licenciement pour faute lourde"],["RETIREMENT","Retirement","Retraite"]].map(([value,en,fr])=>({value,label:l(en,fr)}))},
   {name:"last",label:l("Last working day","Dernier jour travaillé"),type:"date",required:true},
   n("salary",l("Monthly salary","Salaire mensuel")),n("days",l("Days worked, not yet paid","Jours travaillés non payés"),{max:62}),n("leave",l("Leave days owed","Jours de congé dus"),{max:365}),
   n("service",l("Years of service","Années d’ancienneté"),{max:60}),{name:"notice",label:l("Notice months owed (empty: hospital setting)","Mois de préavis dus (vide : réglage de l’hôpital)"),type:"number",max:12},
   ...(correct?[{name:"correction",label:l("Reason for the correction","Motif de la correction"),type:"area" as const,required:true,maxLength:300}]:[])],
   go:v=>post("final-settlements",{staffId:staffId??v.staff,endReason:v.reason,lastDay:v.last,monthlySalary:v.salary,daysUnpaid:v.days,leaveDaysOwed:v.leave,serviceYears:v.service,
    noticeMonths:v.notice||null,correctsId:correct?record?.row?.id??null:null,correctionReason:correct?v.correction:null})};
 }
 if(kind==="ask"&&reg==="questions")spec={title:l("Ask about my pay","Question sur ma paie"),submit:l("Send","Envoyer"),
  fields:[monthSel,{name:"text",label:l("Your question","Votre question"),type:"area",required:true,maxLength:1000}],
  go:v=>post("pay-questions",{month:first(v.month),question:v.text})};
 if(kind==="answer"&&reg==="questions"&&record)spec={title:l("Answer","Répondre"),submit:l("Send","Envoyer"),
  fields:[{name:"answer",label:l("Answer","Réponse"),type:"area",required:true,maxLength:2000}],
  go:async v=>{const r=await record.send("answer",{expectedVersion:record.version,answer:v.answer});if(!r)onDone();return r;}};
 if(kind==="check"&&record&&(reg==="part-month"||reg==="settlement"))spec={title:l("Check","Contrôler"),submit:l("Check","Contrôler"),
  fields:[{name:"ok",label:l("I have checked this","J’ai vérifié"),type:"check"}],
  go:async v=>{if(v.ok!=="1")return l("Tick the box to confirm the check.","Cochez la case pour confirmer le contrôle.");
   const r=await record.send("check",{expectedVersion:record.version,approve:true,note:null});if(!r)onDone();return r;}};
 if(kind==="settlementPaid"&&record&&reg==="settlement")spec={title:l("Record the payment","Enregistrer le paiement"),submit:save,
  fields:[n("amount",l("Amount paid, after tax","Montant versé, après impôt")),{name:"on",label:l("Paid on","Payé le"),type:"date",required:true},{name:"ref",label:l("Payment reference","Référence du paiement"),required:true}],
  go:async v=>{const r=await record.send("payment",{expectedVersion:record.version,amount:v.amount,paidOn:v.on,reference:v.ref});if(!r)onDone();return r;}};
 if(!spec)return null;
 const sp=spec;
 return <PayForm title={sp.title} fields={sp.fields} submit={sp.submit} onClose={onClose} onSubmit={sp.go} offReason={null}/>;
}

/** What a drawn record button does on a live register: the command, and whether it needs a written reason. Null: not a live command. */
export type LiveAct={path:string;body:(version:number,note:string)=>unknown;note?:[string,string]};
/** The service step behind a drawn button, with the note it asks for; null when the button is not connected. */
export function liveAct(reg:string,en:string,status?:string):LiveAct|null{
 if(!isLiveReg(reg))return null;
 const decide=(path:string,approve:boolean,note?:[string,string]):LiveAct=>({path,note,body:(v,n)=>({expectedVersion:v,approve,note:n||null})});
 if(reg==="advances"){
  if(en==="Approve")return decide("decision",true);
  if(en==="Refuse")return decide("decision",false,["Why it is refused","Motif du refus"]);
  // Drawn words are "Stop deduction"; the server step (POST advances/{id}/stop) needs a written reason and is audited.
  if(en==="Stop deduction"||en==="Stop")return {path:"stop",note:["Why it is stopped","Motif de l’arrêt"],body:(v,n)=>({expectedVersion:v,reason:n})};
 }
 if(reg==="part-month"&&en==="Send back")return decide("check",false,["What must be corrected","Ce qui doit être corrigé"]);
 if(reg==="settlement"){
  if(en==="Approve")return decide("decision",true);
  if(en==="Send back")return decide(status==="CHECKED"?"decision":"check",false,["What must be corrected","Ce qui doit être corrigé"]);
 }
 return null;
}
/** Whether LiveRegisterForm answers this form on this register (list page: no record; record page: with one). Others keep the drawn form. */
export function hasLiveForm(kind:NcKind,reg:string,onRecord:boolean):boolean{
 if(!isLiveReg(reg))return false;
 const list:Record<LiveReg,NcKind[]>={advances:["loan"],"part-month":["partAdd"],settlement:["settlementNew"],questions:["ask"]};
 const rec:Record<LiveReg,NcKind[]>={advances:[],"part-month":["check","partCorrect"],settlement:["check","partCorrect","settlementPaid"],questions:["answer"]};
 return (onRecord?rec:list)[reg].includes(kind);
}
