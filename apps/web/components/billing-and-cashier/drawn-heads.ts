// Page heads of the billing pages as the owner drew them (1-cashier-billing-finance.html, 13 Dec 2026): the drawn page name and the line
// under it, in English and French. The names follow the drawn sidebar; the page behind each name is unchanged. Wording only: no rule here.
import {Banknote,BookOpen,ChartColumn,CheckCheck,CircleHelp,Clock,Folders,ListChecks,Package,QrCode,Receipt,ReceiptText,Settings,Tags,Wallet,type LucideIcon} from "lucide-react";

export type HeadTab="S01"|"folios"|"S02"|"S03"|"S04"|"S05"|"S06"|"S07"|"approvals"|"ledger"|"expenses"|"verify"|"setup"|"prices"|"reports"|"help"|"stock";
type Words={title:string;sub:string};
const HEADS:Record<HeadTab,{icon:LucideIcon;en:Words;fr:Words}>={
 S01:{icon:Folders,en:{title:"Patient accounts",sub:"One running account for each visit or stay"},fr:{title:"Comptes patients",sub:"Un compte courant pour chaque visite ou séjour"}},
 folios:{icon:Folders,en:{title:"Patient accounts",sub:"One running account for each visit or stay"},fr:{title:"Comptes patients",sub:"Un compte courant pour chaque visite ou séjour"}},
 S02:{icon:ListChecks,en:{title:"Charges",sub:"Captured by departments, then posted to the account"},fr:{title:"Actes facturés",sub:"Saisis par les services, puis portés au compte"}},
 S03:{icon:ReceiptText,en:{title:"Invoices",sub:"Draft, issue, dispute, cancel"},fr:{title:"Factures",sub:"Brouillon, émission, contestation, annulation"}},
 S04:{icon:Banknote,en:{title:"Cashier desk",sub:"Everyone with a balance, emergencies first"},fr:{title:"Guichet de caisse",sub:"Toutes les personnes avec un solde, les urgences d’abord"}},
 S05:{icon:Receipt,en:{title:"Receipts & refunds",sub:"Receipts are never edited or deleted. A mistake is cancelled or refunded by a second person."},
  fr:{title:"Reçus et remboursements",sub:"Un reçu n’est jamais modifié ni supprimé. Une erreur est annulée ou remboursée par une deuxième personne."}},
 S06:{icon:Receipt,en:{title:"Receipts & refunds",sub:"Receipts are never edited or deleted. A mistake is cancelled or refunded by a second person."},
  fr:{title:"Reçus et remboursements",sub:"Un reçu n’est jamais modifié ni supprimé. Une erreur est annulée ou remboursée par une deuxième personne."}},
 S07:{icon:Clock,en:{title:"My shift",sub:"Open, take payments, count, submit. A supervisor closes."},fr:{title:"Ma session de caisse",sub:"Ouvrir, encaisser, compter, soumettre. Un superviseur clôture."}},
 approvals:{icon:CheckCheck,en:{title:"Approvals",sub:"Discounts, credit, exemptions, cancellations and refunds"},fr:{title:"Approbations",sub:"Remises, crédits, exonérations, annulations et remboursements"}},
 ledger:{icon:BookOpen,en:{title:"Ledger",sub:"SYSCOHADA books. Entries are never edited: a mistake is reversed."},fr:{title:"Grand livre",sub:"Comptabilité SYSCOHADA. Une écriture n’est jamais modifiée : une erreur est contrepassée."}},
 expenses:{icon:Wallet,en:{title:"Expenses",sub:"Supplier bills: record, approve, pay"},fr:{title:"Dépenses",sub:"Factures fournisseurs : enregistrer, approuver, payer"}},
 verify:{icon:QrCode,en:{title:"Check a document",sub:"For anyone who is shown a receipt: security, ward, laboratory"},fr:{title:"Vérifier un document",sub:"Pour toute personne à qui l’on présente un reçu : sécurité, service, laboratoire"}},
 prices:{icon:Tags,en:{title:"Price list",sub:"Hospital tariff · each hospital sets its own"},fr:{title:"Liste des prix",sub:"Tarif de l’hôpital · chaque hôpital fixe le sien"}},
 // The line under Reports is the hospital's day (and, for a cashier, "My own takings"): the billing frame writes it.
 reports:{icon:ChartColumn,en:{title:"Reports",sub:""},fr:{title:"Rapports",sub:""}},
 help:{icon:CircleHelp,en:{title:"Help",sub:"How to do the common tasks"},fr:{title:"Aide",sub:"Comment faire les tâches courantes"}},
 // Stock requests (the department page of the drawings) has no mark; the line under it names who sends the requests.
 stock:{icon:Package,en:{title:"Stock requests",sub:"requests sent to the stock office"},fr:{title:"Demandes de stock",sub:"demandes envoyées au magasin"}},
 setup:{icon:Settings,en:{title:"Billing setup",sub:"Set once by the hospital. One person proposes, another approves."},fr:{title:"Paramètres de facturation",sub:"Réglés une fois par l’hôpital. Une personne propose, une autre approuve."}}
};
/** The drawn head of a billing page. Price list and Billing setup are two pages (prices and setup), as drawn. */
export function drawnHead(tab:HeadTab,lang:string):{icon:LucideIcon;title:string;sub:string}{
 const h=HEADS[tab];
 const w=lang==="fr"?h.fr:h.en;
 return {icon:h.icon,title:w.title,sub:w.sub};
}
