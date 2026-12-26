/**
 * What the billing service refuses, said in words instead of its code: [English, French]. `refusal()` in CashierDesk.tsx reads this list after its own,
 * and words.ts takes the French from here, so that a sentence is never written in one language only.
 * A code that ends in ":" carries a detail after it (for example period_locked:2026-11): the words are the same for every detail.
 */
export const REFUSALS:Record<string,readonly [string,string]>={
 // A step outside the job of the person: never the bare code "capability_denied".
 capability_denied:["Your job does not allow this step. Nothing was saved.","Votre poste ne permet pas cette étape. Rien n’a été enregistré."],
 // Two different people
 self_approval_refused:["You recorded this. Another person must approve it.","Vous l’avez enregistré. Une autre personne doit l’approuver."],
 already_signed:["This is already signed.","C’est déjà signé."],
 second_signature_required:["This amount needs a second signature. Another person signs it.","Ce montant demande une seconde signature. Une autre personne le signe."],
 second_signature_not_needed:["One signature is enough for this amount.","Une seule signature suffit pour ce montant."],
 same_person_cannot_sign_twice:["You already signed this. Another person gives the second signature.","Vous avez déjà signé. Une autre personne donne la seconde signature."],
 not_shift_owner:["This shift belongs to another cashier.","Ce poste appartient à un autre caissier."],
 // Prices and billing setup
 m19_tariff_window_overlap:["This item already has a price for that time. Choose a later start date.","Cet article a déjà un prix pour cette période. Choisissez une date de début plus tardive."],
 tariff_not_configured:["This item has no price in use yet. Set it in the price list.","Cet article n’a pas encore de prix en vigueur. Fixez-le dans la liste des prix."],
 charge_code_not_active:["This item is not approved yet. Approve the item first.","Cet article n’est pas encore approuvé. Approuvez-le d’abord."],
 currency_not_active:["This currency is not approved yet. Approve it in Billing setup.","Cette devise n’est pas encore approuvée. Approuvez-la dans les réglages de facturation."],
 ledger_account_not_active:["This ledger account is not approved yet. Approve it in Billing setup.","Ce compte n’est pas encore approuvé. Approuvez-le dans les réglages de facturation."],
 tax_rate_not_active:["This tax rate is not approved yet. Approve it in Billing setup.","Ce taux de taxe n’est pas encore approuvé. Approuvez-le dans les réglages de facturation."],
 tender_not_configured:["This way to pay is not set up yet. Approve it in Billing setup.","Ce mode de paiement n’est pas encore réglé. Approuvez-le dans les réglages de facturation."],
 "print_template_not_configured:":["This paper has no approved print template yet. Approve it in Billing setup.","Ce document n’a pas encore de modèle approuvé. Approuvez-le dans les réglages de facturation."],
 hospital_name_not_set:["Enter the hospital name in the hospital profile first. The papers carry it.","Saisissez d’abord le nom de l’hôpital dans son profil. Les documents le portent."],
 template_active_exists:["A template for this paper is already in use. Retire it first.","Un modèle de ce document est déjà en vigueur. Retirez-le d’abord."],
 // Accounts, charges and invoices
 not_found:["This record was not found. Open the list again.","Cet enregistrement est introuvable. Rouvrez la liste."],
 account_already_open:["This patient already has an open account. Use that one.","Ce patient a déjà un compte ouvert. Utilisez-le."],
 account_closed:["This account is closed.","Ce compte est clos."],
 account_has_held_deposits:["This account still holds a deposit. Use it on a bill or give it back first.","Ce compte garde encore une avance. Utilisez-la sur une facture ou rendez-la d’abord."],
 account_has_open_items:["This account still has charges or bills that are not finished.","Ce compte a encore des actes ou des factures en cours."],
 no_calculated_charges:["There is no new charge to post.","Il n’y a aucun nouvel acte à valider."],
 no_postable_charges:["There is no new charge to post.","Il n’y a aucun nouvel acte à valider."],
 no_open_charges:["There is nothing left to bill.","Il n’y a plus rien à facturer."],
 nothing_to_bill:["There is nothing left to bill.","Il n’y a plus rien à facturer."],
 draft_invoice_exists:["A draft invoice is already open for this account. Finish it first.","Une facture en brouillon est déjà ouverte pour ce compte. Terminez-la d’abord."],
 zero_value_charge:["A charge of zero cannot be recorded.","Un acte à zéro ne peut pas être enregistré."],
 charge_on_issued_invoice_use_credit_note:["This charge is on an issued invoice. Use a credit note on that invoice.","Cet acte figure sur une facture émise. Faites un avoir sur cette facture."],
 invoice_has_settlement_activity:["Money was already received on this invoice. Give it back first, or use a credit note.","De l’argent a déjà été reçu sur cette facture. Rendez-le d’abord, ou faites un avoir."],
 invoice_not_issued:["This invoice is not issued yet, or it is already closed.","Cette facture n’est pas encore émise, ou elle est déjà close."],
 cancellation_already_requested:["Cancelling this invoice was already asked for. Another person decides it under Approvals.","L’annulation de cette facture est déjà demandée. Une autre personne décide dans Approbations."],
 dispute_already_open:["A dispute is already open on this invoice.","Un litige est déjà ouvert sur cette facture."],
 custom_vat_not_allowed:["The hospital does not allow another tax rate on an invoice.","L’hôpital n’autorise pas un autre taux de taxe sur une facture."],
 patient_not_admitted:["This patient is not admitted.","Ce patient n’est pas hospitalisé."],
 // Discount, credit and exemption
 discount_already_requested:["A discount was already asked for on this charge.","Une remise est déjà demandée sur cet acte."],
 discount_exceeds_charge:["The discount cannot be more than the charge.","La remise ne peut pas dépasser le montant de l’acte."],
 discount_decision_pending:["A discount on this charge is still waiting for a decision.","Une remise sur cet acte attend encore une décision."],
 coverage_already_exists:["This patient already has a credit or exemption, or one is waiting.","Ce patient a déjà un crédit ou une exonération, ou une demande est en attente."],
 coverage_kind_not_accepted:["The hospital does not use this kind of credit or exemption.","L’hôpital n’utilise pas ce type de crédit ou d’exonération."],
 coverage_period_above_policy:["This lasts longer than the hospital allows.","La durée dépasse ce que l’hôpital autorise."],
 credit_limit_above_policy:["This is more credit than the hospital allows.","Ce crédit dépasse ce que l’hôpital autorise."],
 deposit_refund_already_open:["Giving this deposit back was already asked for.","Le remboursement de cette avance est déjà demandé."],
 // Books, suppliers and the bank
 journal_unbalanced:["Debit and credit must be the same total.","Le débit et le crédit doivent avoir le même total."],
 system_account_not_postable:["This account is kept by the system. Choose another account.","Ce compte est tenu par le système. Choisissez un autre compte."],
 "period_locked:":["This month is locked in the books. Use a date in an open month.","Ce mois est verrouillé dans les livres. Utilisez une date d’un mois ouvert."],
 period_already_locked:["This month is already locked.","Ce mois est déjà verrouillé."],
 period_needs_closed_shifts:["A cashier shift of this month is still open. Close it first.","Un poste de caisse de ce mois est encore ouvert. Clôturez-le d’abord."],
 duplicate_vendor_bill:["This supplier's bill number is already recorded.","Ce numéro de facture du fournisseur est déjà enregistré."],
 expense_tender_needs_gateway:["This way to pay needs a connection to the operator. Choose another one.","Ce mode de paiement demande une connexion à l’opérateur. Choisissez-en un autre."],
 not_an_expense_account:["Choose an expense account.","Choisissez un compte de charges."],
 close_note_required:["The books and the statement differ. Write why before closing.","Les livres et le relevé diffèrent. Écrivez pourquoi avant de clôturer."],
 reconciliation_already_open:["A reconciliation is already open for this account.","Un rapprochement est déjà ouvert pour ce compte."],
 reconciliation_closed:["This reconciliation is already closed.","Ce rapprochement est déjà clos."],
 account_not_reconcilable:["This account is not a bank or mobile money account.","Ce compte n’est pas un compte bancaire ou de mobile money."]};
/** The words of a refusal, or undefined when the list has none. */
export const refusalWords=(code:string):string|undefined=>(REFUSALS[code]??REFUSALS[code.slice(0,code.indexOf(":")+1)])?.[0];
/** The French of every sentence above, for the word list of the billing pages. */
export const REFUSALS_FR:Record<string,string>=Object.fromEntries(Object.values(REFUSALS));
