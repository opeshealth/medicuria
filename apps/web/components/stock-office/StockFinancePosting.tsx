"use client";
/**
 * Drawn "Finance posting preview" (7-stock-office.html ACTS.posting, 7-D002) on the stock ledger and reports: the month's stores journal
 * (Entry, Debit, Credit, Amount) in the shared DualPreview, Print preview first. The journal is read from the stock office service
 * (GET M22/stores/office/journal, last month: the month that is closed and posted at month end). "Send to finance" posts it once
 * (POST journal/post); the service refuses it until the month is closed (and signed when the hospital requires it). The finance side
 * imports the posting into the ledger from the operations outbox. "Send to finance" is not drawn: it follows the facility setting
 * stock_show_send_to_finance (hidden as shipped). The preview is drawn in the page head.
 */
import {useState} from "react";
import {FileOutput,Send} from "lucide-react";
import {DualPreview,type PreviewContent} from "../drawn-support/DualPreview";
import {Dw7} from "../drawn/Dw7";
import {call,OperationsError} from "../../lib/facility-configuration/api";
import {uuidV4} from "../../lib/uuid";
import {useStockDisplay} from "./StockOfficeShared";

type Line={entry?:string;debitAccount?:string;creditAccount?:string;costCentre?:string|null;amountMinor?:number};
type Journal={currency?:string|null;lines?:Line[];totalMinor?:number;unvaluedMovements?:number};
type Posting={currency?:string;postedAt?:string};
type JournalRead={month?:string;periodState?:string;periodSigned?:boolean;signedPeriodRequired?:boolean;journals?:Journal[];postings?:Posting[]};

const ENTRY:Record<string,[string,string]>={RECEIPTS:["Goods received","Réceptions"],ISSUES:["Issues to departments","Sorties vers les services"],
 WARD_RETURNS:["Returns from wards","Retours des services"],SUPPLIER_RETURNS:["Returns to suppliers","Retours aux fournisseurs"],
 DISPOSALS:["Disposals","Destructions"],COUNT_GAINS:["Found on count","Retrouvé à l’inventaire"],WRITE_OFFS:["Written off","Sorties pour perte"]};
const REFUSAL:Record<string,[string,string]>={period_not_closed:["The month is not closed yet. Close it first.","Le mois n’est pas encore clôturé. Clôturez-le d’abord."],
 period_not_signed:["The closed month must be signed by a second person first.","Le mois clôturé doit d’abord être signé par une seconde personne."],
 stores_journal_already_posted:["This month was already sent to finance.","Ce mois a déjà été envoyé à la comptabilité."],
 stores_journal_empty:["Nothing with a value moved this month.","Aucun mouvement valorisé ce mois-ci."],
 capability_denied:["You do not have permission to send the journal.","Vous n’avez pas la permission d’envoyer le journal."]};

function lastMonth():string{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-1);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");}
function money(n:number|undefined,cur:string|null|undefined,fr:boolean){
 if(typeof n!=="number")return "—";
 if(cur&&/^[A-Z]{3}$/.test(cur)){try{return new Intl.NumberFormat(fr?"fr-FR":"en-GB",{style:"currency",currency:cur,currencyDisplay:"code"}).format(n);}catch{/* plain */}}
 return new Intl.NumberFormat(fr?"fr-FR":"en-GB").format(n);
}

/** S362: with inHead the buttons are drawn bare, for the page head's own action row (the drawing places "Finance posting preview" in the
 * stock ledger head); without it they keep their own action row, as on Reports. */
export function FinancePostingButton({lang,inHead}:{lang:"en"|"fr";inHead?:boolean}){
 const fr=lang==="fr";const [open,setOpen]=useState<PreviewContent|null>(null);
 const [busy,setBusy]=useState(false);const [status,setStatus]=useState<string|null>(null);
 const month=lastMonth();const display=useStockDisplay();
 /** One command per month until the service has answered: a retry after a lost reply never posts twice. */
 const [command,setCommand]=useState(uuidV4);
 const monthName=new Intl.DateTimeFormat(fr?"fr-FR":"en-GB",{month:"long",year:"numeric"}).format(new Date(month+"-15T12:00:00"));
 const title=(fr?"Écritures comptables, ":"Finance posting, ")+monthName;
 const preview=async()=>{
  setStatus(null);
  try{
   const r=await call<JournalRead>("M22/stores/office/journal?month="+month);
   const rows:(string|null)[][]=[];const notes:string[]=[];
   for(const j of r.journals??[]){
    for(const l of j.lines??[]){const e=ENTRY[l.entry??""];rows.push([(e?(fr?e[1]:e[0]):l.entry??"")+(l.costCentre?" — "+l.costCentre:""),l.debitAccount??"",l.creditAccount??"",money(l.amountMinor,j.currency,fr)]);}
    if(j.currency&&(j.lines??[]).length)rows.push([fr?"Total":"Total","","",money(j.totalMinor,j.currency,fr)]);
    if((j.unvaluedMovements??0)>0)notes.push(fr?`${j.unvaluedMovements} mouvement(s) sans coût enregistré ne sont pas valorisés.`:`${j.unvaluedMovements} movement(s) with no recorded cost are not valued.`);
   }
   if((r.postings??[]).length)notes.push(fr?"Déjà envoyé à la comptabilité.":"Already sent to finance.");
   else if(r.periodState!=="CLOSED")notes.push(fr?"Le mois n’est pas encore clôturé : rien n’est envoyé à la comptabilité.":"The month is not closed yet: nothing is sent to finance.");
   else if(r.signedPeriodRequired&&!r.periodSigned)notes.push(fr?"Le mois clôturé attend la signature d’une seconde personne.":"The closed month waits for a second person's signature.");
   setOpen({title,table:{columns:fr?["Écriture","Débit","Crédit","Montant"]:["Entry","Debit","Credit","Amount"],rows},warning:notes.length?notes.join(" "):null});
  }catch(e){
   setOpen({title,table:{columns:fr?["Écriture","Débit","Crédit","Montant"]:["Entry","Debit","Credit","Amount"],rows:[]},
    warning:(fr?"Le journal du magasin n’a pas pu être lu.":"The stores journal could not be read.")+(e instanceof OperationsError?" ("+e.message+")":"")});
  }
 };
 const send=async()=>{
  setBusy(true);setStatus(null);
  try{await call("M22/stores/office/journal/post",{method:"POST",body:{month,commandId:command}});setCommand(uuidV4());setStatus(fr?"Journal envoyé à la comptabilité.":"Journal sent to finance.");}
  catch(e){const code=e instanceof OperationsError?e.message:"operations_unavailable";const t=REFUSAL[code];setStatus(t?(fr?t[1]:t[0]):(fr?"Échec de l’envoi : ":"Not sent: ")+code);}
  finally{setBusy(false);}
 };
 const buttons=<>
  <button type="button" className="button-secondary b" onClick={()=>void preview()}><FileOutput aria-hidden="true"/><span>{fr?"Aperçu des écritures comptables":"Finance posting preview"}</span></button>
  {display("stock_show_send_to_finance")&&<button type="button" className="button-secondary b" disabled={busy} onClick={()=>void send()}><Send aria-hidden="true"/><span>{fr?"Envoyer à la comptabilité":"Send to finance"}</span></button>}
  {status&&<span role="status">{status}</span>}</>;
 if(inHead)return <>{buttons}<DualPreview content={open} lang={lang} onClose={()=>setOpen(null)}/></>;
 return <Dw7><div className="cx-acts">{buttons}</div>
  <DualPreview content={open} lang={lang} onClose={()=>setOpen(null)}/></Dw7>;
}
