"use client";
/**
 * Two steps of a purchase order that the service knew and no page offered (owner request 27 December 2026): "Record payment" of a supplier
 * invoice (POST office/supplier-payments, right m21:match) and "Set delivery date" of an order (POST office/orders/{id}/delivery-dates, right
 * m21:order). The service keeps every rule: matched first, never more than is owed, the people kept apart as the hospital chose.
 */
import {useState} from "react";
import {Banknote,CalendarClock} from "lucide-react";
import {Dw7} from "../drawn/Dw7";
import {FormDialog,type FieldSpec} from "../drawn-work/DrawnKit";
import type {Lang} from "../drawn-work/DrawnWork";
import {useCapabilities} from "../ui/ActionButton";
import {OperationsError} from "../../lib/facility-configuration/api";
import {commandOnce} from "../../lib/operations/command-once";
import {uuidV4} from "../../lib/uuid";
import {AMOUNT_WORDS,typedMinor} from "../../lib/typed-amount";
import {amountText} from "../../lib/currency-names";
import {facilityToday} from "../../lib/facility-profile";
import {officeRefusal} from "../../lib/stock-requests/labels";
import {PAY_WAYS,REFUSED} from "./purchase-words";

const refusal=(e:unknown,lang:Lang)=>{const code=e instanceof OperationsError?e.message:"operations_unavailable",own=REFUSED[code];return own?own[lang==="fr"?1:0]:officeRefusal(lang,code);};

/** Shown only to a job that may record payments, and only while something is still owed. */
export function RecordPaymentButton({invoiceRef,currency,leftMinor,lang,onSaved}:{invoiceRef:string;currency:string;leftMinor:number;lang:Lang;onSaved:()=>void}){
 const fr=lang==="fr",may=useCapabilities("operations",["m21:match"]),[open,setOpen]=useState(false);
 if(may.can("m21:match")!==true||leftMinor<=0||!invoiceRef)return null;
 const fields:FieldSpec[]=[{name:"amount",label:(fr?"Montant payé":"Amount paid")+" ("+currency+")",required:true,hint:(fr?"Reste à payer : ":"Still to pay: ")+amountText(leftMinor,currency,lang)},
  {name:"method",label:fr?"Moyen de paiement":"How it was paid",type:"select",required:true,options:[["",fr?"Choisir…":"Choose…"],...Object.entries(PAY_WAYS).map(([k,v])=>[k,v[fr?1:0]] as [string,string])]},
  {name:"day",label:fr?"Payé le":"Paid on",type:"date",required:true,value:facilityToday()},
  {name:"ref",label:fr?"Référence du paiement (chèque, virement)":"Payment reference (cheque, transfer)",required:true},
  {name:"receipt",label:fr?"Numéro du reçu du fournisseur (facultatif)":"Receipt number from the supplier (optional)"}];
 const save=async(v:Record<string,string>):Promise<string|null>=>{
  const paid=typedMinor(v.amount??"",currency);
  if(!paid.ok)return AMOUNT_WORDS[lang];
  if(!v.method||!v.day||!v.ref?.trim())return fr?"Renseignez les champs obligatoires.":"Fill in the required fields.";
  try{await commandOnce("M21/procurement/office/supplier-payments",{invoiceRef,paymentRef:v.ref.trim(),amountMinor:Number(paid.minor),method:v.method,paidOn:v.day,receiptRef:v.receipt?.trim()||null,reversesPaymentId:null,commandId:uuidV4()});
   setOpen(false);onSaved();return null;}catch(e){return refusal(e,lang);}
 };
 return <><button type="button" className="button-secondary b" onClick={()=>setOpen(true)}><Banknote aria-hidden="true"/><span>{fr?"Enregistrer un paiement":"Record payment"}</span></button>
  {open&&<Dw7><FormDialog lang={lang} title={(fr?"Paiement de la facture ":"Payment of invoice ")+invoiceRef} intro={fr?"Ceci note un paiement déjà fait. Aucun argent n’est envoyé d’ici.":"This records a payment that was made. No money is sent from here."}
   fields={fields} ok={fr?"Enregistrer":"Save"} close={fr?"Fermer":"Close"} onSubmit={save} onClose={()=>setOpen(false)}/></Dw7>}</>;
}

/** The day the supplier promised. A later change keeps the earlier day and asks for the reason. */
export function DeliveryDateButton({itemId,due,lang,onSaved}:{itemId:string;due:string;lang:Lang;onSaved:()=>void}){
 const fr=lang==="fr",may=useCapabilities("operations",["m21:order"]),[open,setOpen]=useState(false);
 if(may.can("m21:order")!==true)return null;
 const word=due?(fr?"Changer la date de livraison":"Change delivery date"):(fr?"Fixer la date de livraison":"Set delivery date");
 const save=async(v:Record<string,string>):Promise<string|null>=>{
  if(!v.day||(due&&!v.why?.trim()))return fr?"Renseignez les champs obligatoires.":"Fill in the required fields.";
  try{await commandOnce("M21/procurement/office/orders/"+itemId+"/delivery-dates",{dueOn:v.day,reason:v.why?.trim()||null,commandId:uuidV4()});setOpen(false);onSaved();return null;}
  catch(e){return refusal(e,lang);}
 };
 return <><button type="button" className="button-secondary b" onClick={()=>setOpen(true)}><CalendarClock aria-hidden="true"/><span>{word}</span></button>
  {open&&<Dw7><FormDialog lang={lang} title={word} fields={[{name:"day",label:fr?"Livraison prévue le":"Delivery due on",type:"date",required:true,value:due||undefined},
   {name:"why",label:due?(fr?"Motif du changement":"Reason for the change"):(fr?"Note (facultatif)":"Note (optional)"),type:"textarea",required:!!due,keep:500}]}
   ok={fr?"Enregistrer":"Save"} close={fr?"Fermer":"Close"} onSubmit={save} onClose={()=>setOpen(false)}/></Dw7>}</>;
}
