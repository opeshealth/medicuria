"use client";
// The document list and job of the drawn Reports page (cx/Reports.tsx) and the Stock requests page of the drawn cashier, billing officer and finance manager menus.
// total-cashier (13 Dec 2026, owner order): the old Reports and Help screens were deleted; the drawn ones are cx/Reports.tsx and cx/Help.tsx.
// Earlier note: the pages the owner's drawing (1-cashier-billing-finance.html) adds to those menus:
// Reports (documents to preview and print first, charts after: owner decision), Help (how to do the common tasks) and Stock requests (the
// department request page shared by the drawings, SYNC-CONTRACT.md). Figures come only from the billing service's existing reads, added on the
// page within one currency; what the service does not keep says so ("to be built") and is never filled with an example.
import {useState} from "react";
import {Plus} from "lucide-react";
import routes from "../../lib/app-shell/public-page-routes.json";
import {useBilling} from "./ui";
import {DEmpty,HeadActions} from "./DrawnKit";
import drawn from "./drawn-classes";

/** The drawn words ("dw." keys of the billing dictionary). */
function useWords(){const b=useBilling();return {...b,w:(k:string)=>b.t("dw."+k)};}

/* ------------------------------------------------------------------ Reports: documents first */
type Job="C"|"B"|"F";
/** Every paper the drawing lists, in its order: code, English and French names, paper, whether the platform prints it, and the jobs whose list
 * shows it (C cashier, B billing officer, F finance manager). The blank preview opens the hospital document catalogue page where one exists. */
/* total-cashier: exported for the drawn Reports page (cx/Reports.tsx) */
export const DOCS:[string,string,string,string,boolean,Job[]][]=[
 ["P11","Payment receipt","Reçu de paiement","80mm",true,["C","F"]],
 ["DOC-M19-05","Advance acknowledgment","Accusé d'avance","80mm",true,["C","F"]],
 ["DOC-M19-10","Deposit receipt","Reçu de dépôt","80mm",true,["C","B","F"]],
 ["P10","Hospital invoice","Facture","A4",true,["C","B","F"]],
 ["DOC-M19-06","Credit note and refund","Avoir et remboursement","A5",true,["B","F"]],
 ["DOC-M19-08","Cash payment authorization","Autorisation de paiement en espèces","A5",true,["C","F"]],
 ["DOC-M19-07","Account statement","Relevé de compte","A4",true,["B","F"]],
 ["DOC-M19-11","Interim bill","Facture provisoire","A4",true,["B","F"]],
 ["DOC-M19-12","Discharge receipt","Reçu de sortie","A4",true,["C","B","F"]],
 ["DOC-M19-15","Exit pass","Quitus / Bon de sortie","A5",true,["C","B","F"]],
 ["DOC-M19-04","Service charge request","Demande de prestation","A4",true,["B","F"]],
 ["DOC-M19-16","Proforma estimate","Facture proforma (devis)","A4",true,["B","F"]],
 ["DOC-M19-17","Instalment plan","Échéancier de paiement","A4",true,["B","F"]],
 ["DOC-M19-18","Exemption certificate","Attestation d'exonération / cas social","A4",true,["B","F"]],
 ["DOC-M19-03","Shift reconciliation","Rapprochement de caisse","A4",true,["C","F"]],
 ["DOC-M19-19","Denomination count sheet","Billetage (comptage des espèces)","A4",true,["C","F"]],
 ["DOC-M19-09","Daily cashier report","Rapport journalier de caisse","A4",true,["C","F"]],
 ["DOC-M19-20","Cash book","Brouillard de caisse","A4",true,["C","F"]],
 ["DOC-M19-21","Bank or mobile money deposit slip","Bordereau de versement","A5",true,["C","F"]],
 ["DOC-M19-22","Petty cash voucher","Bon de petite caisse","A5",true,["F"]],
 ["DOC-M19-14","Expense voucher","Pièce de dépense","A4",true,["F"]],
 ["DOC-M19-13","Trial balance","Balance générale","A4",true,["F"]],
 ["DOC-M19-26","Accounting journal","Journal comptable","A4",true,["F"]],
 ["DOC-M19-27","General ledger","Grand livre","A4",true,["F"]],
 ["DOC-M19-28","Balance sheet","Bilan","A4",true,["F"]],
 ["DOC-M19-29","Income statement","Compte de résultat","A4",true,["F"]],
 ["DOC-M19-23","Aged balance","Balance âgée","A4",true,["B","F"]],
 ["DOC-M19-24","Bank reconciliation statement","État de rapprochement","A4",true,["F"]],
 ["DOC-M19-30","Price list","Tarif des prestations","A4",true,["C","B","F"]],
 ["DOC-M20-03","Claim form","Feuille de soins / demande de remboursement","A4",true,["B","F"]],
 ["DOC-M20-02","Prior authorization request","Demande de prise en charge","A4",true,["B","F"]],
 ["DOC-M20-01","Eligibility slip","Fiche de vérification des droits","A5",true,["B","F"]],
 ["DOC-M19-25","Insurer batch statement","Bordereau récapitulatif assureur","A4",true,["B","F"]],
 ["DOC-M20-07","Insurer remittance","Avis de règlement assureur","A4",true,["B","F"]],
];
export const DOC_PAGES=(routes as {documents?:Record<string,string>}).documents??{};
/** The job whose drawn pages this session sees: the drawn menu first (a menu with the Cashier desk and no Approvals is the cashier's, whatever
 * extra permissions the account holds), then its billing permissions. The service still checks every read. */
export function reportJob(can:(p:string)=>boolean,menu:readonly string[]=[]):Job{
 if(can("m19:cashier")&&menu.some(x=>x.includes("/billing/cashier-payment"))&&!menu.some(x=>x.includes("tab=approvals")))return "C";
 if(can("m19:post")||can("m19:shift_approve")||can("m19:config_approve"))return "F";
 if(can("m19:cashier"))return "C";
 return "B";
}
/* ------------------------------------------------------------------ Stock requests */
/** Stock requests, as drawn (the department request page): New request, the state chips, the search and the list. Department requests are not
 * recorded on the server yet (backend: request record and stock office queue, SYNC-CONTRACT.md), so the page says so and New request is not offered. */
/* total-cashier: StockRequestsScreen deleted by owner order (13 Dec 2026); the drawn page is cx/Stock.tsx. */
