"use client";
/**
 * What a patient paid in the hospital's former system (operations V1992), for who may read bills. History only: no amount here is part of today's
 * account. Nothing is read until the button is pressed, because every reading is recorded with the reader's name.
 */
import {useRef,useState,useEffect} from "react";
import {ChevronDown,ReceiptText,RotateCcw} from "lucide-react";
import {call} from "../../lib/billing-and-cashier/client";
import {formatMinor} from "../../lib/billing-and-cashier/format";
import {useCurrencyName} from "../../lib/billing-and-cashier/currency-name";
import {Empty,Line,Table,drawnCss as css} from "../drawn-work/DrawnWork";
import {showDate,showTime} from "../../lib/facility-profile";

type Lang="en"|"fr";
type PaidLine={kind:string;name:string|null;quantity:number;priceMinor:number};
type Payment={paymentId:string;kind:"PAYMENT"|"DEPOSIT";number:string;at:string;currency:string;amountMinor:number;discountMinor:number;cashier:string|null;sourceCode:string|null;lines:PaidLine[]};
type Page={total:number;offset:number;payments:Payment[]};
type State={phase:"closed"}|{phase:"loading"}|{phase:"denied"}|{phase:"failed"}|{phase:"ready";total:number;payments:Payment[]};
const T={
 en:{show:"Show payments in the former system",title:"Payments in the former system",note:"These payments were made in the system the hospital used before. They are history and are not part of today’s account.",loading:"Reading…",denied:"Your role cannot read this.",
  failed:"Could not be read. This does not mean there is nothing.",retry:"Try again",none:"The former system held no payment of this patient.",more:"Show older payments",date:"Date",what:"Payment",lines:"Paid for",amount:"Amount",discount:"Discount",cashier:"Cashier",count:"{n} of {total} shown",
  PAYMENT:"Payment",DEPOSIT:"Deposit",code:"code {c}"},
 fr:{show:"Afficher les paiements de l’ancien système",title:"Paiements dans l’ancien système",note:"Ces paiements ont été faits dans le système que l’hôpital utilisait auparavant. C’est un historique, qui ne fait pas partie du compte d’aujourd’hui.",loading:"Lecture…",denied:"Votre rôle ne peut pas lire ceci.",
  failed:"Lecture impossible. Cela ne signifie pas qu’il n’y a rien.",retry:"Réessayer",none:"L’ancien système n’avait aucun paiement de ce patient.",more:"Afficher les paiements plus anciens",date:"Date",what:"Paiement",lines:"Payé pour",amount:"Montant",discount:"Remise",cashier:"Caissier",count:"{n} sur {total} affichés",
  PAYMENT:"Paiement",DEPOSIT:"Acompte",code:"code {c}"},
};
/** Kinds the loader writes (tools/legacy_import/payments.py and its plan). An unknown one is shown as it stands. */
const KIND:Record<string,[string,string]>={LAB:["Laboratory test","Analyse de laboratoire"],PHARMACY_SALE:["Pharmacy sale","Vente de pharmacie"],PRESCRIBED:["Prescribed medicine","Médicament prescrit"],CONSULTATION:["Consultation","Consultation"],CONSUMABLE:["Consumable","Consommable"],
 BOOK:["Hospital book","Carnet"],BED:["Bed","Lit"],PROCEDURE:["Procedure","Acte"],DEPOSIT:["Patient deposit","Acompte du patient"],OTHER:["Other","Autre"]};
const STEP=50;
/** The decimals of a currency are those of ISO 4217 (none for the CFA franc). */
const decimals=(currency:string)=>{try{return new Intl.NumberFormat("en",{style:"currency",currency}).resolvedOptions().maximumFractionDigits??0;}catch{return 0;}};

export function FormerPayments({patientId,lang}:{patientId:string;lang:Lang}){
 const t=T[lang],[state,setState]=useState<State>({phase:"closed"}),[busy,setBusy]=useState(false),current=useRef(patientId),currencyName=useCurrencyName(lang,state.phase==="ready");
 const money=(minor:number,currency:string)=>formatMinor(minor,decimals(currency),currencyName(currency),lang);
 useEffect(()=>{current.current=patientId;setState({phase:"closed"});setBusy(false);},[patientId]);
 const read=async(before:Payment[])=>{
  if(busy)return;
  setBusy(true);if(!before.length)setState({phase:"loading"});
  const r=await call<Page>("GET","former-payments/"+patientId+"?limit="+STEP+"&offset="+before.length);
  // The answer for a patient who is no longer on the screen is dropped.
  if(current.current!==patientId)return;
  setBusy(false);
  if(r.ok&&Array.isArray(r.data.payments))setState({phase:"ready",total:r.data.total,payments:[...before,...r.data.payments]});
  else setState({phase:!r.ok&&(r.kind==="unauthorized"||r.kind==="forbidden")?"denied":"failed"});
 };
 const btn="button-secondary "+css.btn;
 if(state.phase==="closed")return <button type="button" className={btn} onClick={()=>void read([])}><ReceiptText aria-hidden="true"/><span>{t.show}</span></button>;
 return <section aria-label={t.title}><h3>{t.title}</h3><Line>{t.note}</Line>
  {state.phase==="loading"&&<Line>{t.loading}</Line>}
  {state.phase==="denied"&&<p className={css.crit} role="alert">{t.denied}</p>}
  {state.phase==="failed"&&<><p className={css.crit} role="alert">{t.failed}</p><button type="button" className={btn} onClick={()=>void read([])}><RotateCcw aria-hidden="true"/><span>{t.retry}</span></button></>}
  {state.phase==="ready"&&(!state.payments.length?<Empty>{t.none}</Empty>:<>
   <Table caption={t.title} cols={[t.date,t.what,t.lines,t.discount,t.amount,t.cashier]} numeric={[3,4]} rows={state.payments.map(p=>({key:p.paymentId,cells:[showDate(p.at,lang)+" "+showTime(p.at),
    t[p.kind]+" "+p.number+(p.sourceCode?" ("+t.code.replace("{c}",p.sourceCode)+")":""),
    p.lines.length?<ul key="l" style={{margin:0,paddingInlineStart:"1rem"}}>{p.lines.map((l,i)=><li key={i}>{[KIND[l.kind]?.[lang==="fr"?1:0]??l.kind,l.name].filter(Boolean).join(": ")} · {l.quantity} × {money(l.priceMinor,p.currency)}</li>)}</ul>:"—",
    p.discountMinor?money(p.discountMinor,p.currency):"—",money(p.amountMinor,p.currency),p.cashier??"—"]}))}/>
   <Line>{t.count.replace("{n}",String(state.payments.length)).replace("{total}",String(state.total))}</Line>
   {state.payments.length<state.total&&<button type="button" className={btn} disabled={busy} onClick={()=>void read(state.payments)}><ChevronDown aria-hidden="true"/><span>{busy?t.loading:t.more}</span></button>}</>)}</section>;
}
