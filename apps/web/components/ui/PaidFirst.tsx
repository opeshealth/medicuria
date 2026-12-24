"use client";
/**
 * Care that is paid before it takes place (planned maternity care, clinic sessions): one line with the payment tag and the next step. Shown only where the
 * hospital switched it on, or while such care is still open. It holds the start only: the forms that record what was found never wait for it.
 */
import {useState,type ReactNode} from "react";
import {CalendarPlus,Play,X} from "lucide-react";
import {paymentKind,paymentWords,UNPAID_WHY} from "../../lib/payment-state";
import css from "./paid-first.module.css";

export type PaidFirstRow={state:string|null;paymentState?:unknown;paysLater?:unknown;paymentHolds?:unknown};
type Pair=readonly [string,string];
export type PaidFirstWords={title:Pair;plan:Pair;start:Pair;waiting:Pair;started:Pair};
/**
 * The "paid first" step before a service: paid, or a reason to start unpaid. Nothing is shown when the hospital has switched the rule off and the row
 * has no such state. Without mayAct the state is read and nothing is offered.
 */
export function PaidFirst({lang,words,on,row,busy,mayAct=true,onPlan,onStart,onCancel,children}:{lang:"en"|"fr";words:PaidFirstWords;on:boolean;row:PaidFirstRow|null;busy:boolean;mayAct?:boolean;
 onPlan:()=>void;onStart:(unpaidReason:string|null)=>void;onCancel:(reason:string)=>void;children?:ReactNode}){
 const i=lang==="fr"?1:0;
 const [why,setWhy]=useState(""),[ending,setEnding]=useState(false),[reason,setReason]=useState("");
 if(!on&&!row?.state)return null;
 const holds=row?.state==="WAITING"&&row.paymentHolds===true,kind=row?paymentKind(row):null;
 return <div className={css.root} role="group" aria-label={words.title[i]}>
  <p><strong>{words.title[i]}</strong>{row?.state&&<> · {(row.state==="STARTED"?words.started:words.waiting)[i]}</>}
   {row?.state==="WAITING"&&kind&&<> <span className={css.tag} data-kind={kind}>{paymentWords(row,"lab",lang==="fr")}</span></>}</p>
  {!row?.state&&<div className={css.row}>{children}<button type="button" className="button-secondary b" disabled={busy} onClick={onPlan}><CalendarPlus aria-hidden="true"/><span>{words.plan[i]}</span></button></div>}
  {mayAct&&holds&&<label className="field"><span>{UNPAID_WHY[i]}</span><input value={why} maxLength={500} autoComplete="off" onChange={e=>setWhy(e.target.value)}/></label>}
  {mayAct&&row?.state&&<div className={css.row}>
   {row.state==="WAITING"&&<button type="button" className="button-secondary b" disabled={busy} onClick={()=>onStart(holds&&why.trim()?why.trim():null)}><Play aria-hidden="true"/><span>{words.start[i]}</span></button>}
   <button type="button" className="button-secondary b" disabled={busy} aria-expanded={ending} onClick={()=>setEnding(x=>!x)}><X aria-hidden="true"/><span>{["Does not take place","N'a pas lieu"][i]}</span></button></div>}
  {mayAct&&row?.state&&ending&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(reason.trim().length>=3)onCancel(reason.trim());}}>
   <label className="field"><span>{["Reason (at least 3 letters)","Motif (au moins 3 lettres)"][i]}</span><input value={reason} required minLength={3} maxLength={500} autoComplete="off" onChange={e=>setReason(e.target.value)}/></label>
   <div className={css.row}><button type="submit" className="button-secondary b" disabled={busy||reason.trim().length<3}><X aria-hidden="true"/><span>{["Confirm: take it off the bill","Confirmer : retirer de la facture"][i]}</span></button></div></form>}
 </div>;
}
