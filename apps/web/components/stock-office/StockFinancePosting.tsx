"use client";
/**
 * Drawn "Finance posting preview" (7-stock-office.html ACTS.posting, 7-D002) on the stock ledger and reports: the month's journal
 * (Entry, Debit, Credit, Amount) in the shared DualPreview, Print preview first. No service gives the journal or the hospital's
 * accounts yet, so the paper keeps its columns with no rows and says so. Nothing is sent to finance.
 */
import {useState} from "react";
import {FileOutput} from "lucide-react";
import {DualPreview,type PreviewContent} from "../drawn-support/DualPreview";
import {Dw7} from "../drawn/Dw7";

export function FinancePostingButton({lang}:{lang:"en"|"fr"}){
 const fr=lang==="fr";const [open,setOpen]=useState<PreviewContent|null>(null);
 const month=new Intl.DateTimeFormat(fr?"fr-FR":"en-GB",{month:"long",year:"numeric"}).format(new Date());
 const content:PreviewContent={title:(fr?"Écritures comptables, ":"Finance posting, ")+month,
  table:{columns:fr?["Écriture","Débit","Crédit","Montant"]:["Entry","Debit","Credit","Amount"],rows:[]},
  warning:fr?"Non connecté : aucun service ne calcule encore le journal du magasin ni les comptes de l’hôpital. Rien n’est envoyé à la comptabilité."
   :"Not connected: no service computes the stores journal or the hospital's accounts yet. Nothing is sent to finance."};
 return <Dw7><div className="cx-acts"><button type="button" className="button-secondary b" onClick={()=>setOpen(content)}><FileOutput aria-hidden="true"/><span>{fr?"Aperçu des écritures comptables":"Finance posting preview"}</span></button></div>
  <DualPreview content={open} lang={lang} onClose={()=>setOpen(null)}/></Dw7>;
}
