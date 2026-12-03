// M19 EN/FR dictionaries (identical key sets and placeholders; enforced by tests/m19_billing_frontend.test.mjs).
export type Lang = "en" | "fr";
const en = {
 "app.title": "Revenue: charges, invoices and cashier", "app.subtitle": "Billing",
 "app.intro": "Every amount is an exact integer in minor currency units. Nothing is priced, taxed or posted until your facility has configured and approved it (Setup).",
 "lang.label": "Language / Langue", "skip": "Skip to content",
 "tab.S01": "Billing account", "tab.S02": "Charge capture", "tab.S03": "Invoice review and issue", "tab.S04": "Cashier payment",
 "tab.S05": "Payment receipt", "tab.S06": "Refund and reversal", "tab.S07": "Cashier shift reconciliation", "tab.setup": "Setup",
 "state.loading": "Loading…", "state.empty": "Nothing to show yet.", "state.retry": "Retry", "state.offline": "You are offline. Changes cannot be saved until you reconnect.",
 "state.forbidden": "You do not have permission for this. Ask a supervisor to grant the required billing permission.",
 "state.unauthorized": "Your session has expired. Sign in again.", "state.unavailable": "Billing is unavailable right now. Nothing was changed. Try again.",
 "state.notconfigured": "Not configured: {code}. A facility administrator must create and approve this in Setup first.",
 "state.conflict": "This action is not allowed in the current state: {code}.", "conflict.shift_currency_mismatch": "Your open shift is in another currency. Cash can only be received or paid out from an open shift in the same currency. Nothing was changed.",
 "state.invalid": "Please correct the input: {code}.", "state.notfound": "Record not found.",
 "common.status": "Status", "common.actions": "Actions", "common.cancel": "Cancel", "common.confirm": "Confirm", "common.close": "Close", "common.any": "Any",
 "common.reason": "Reason", "common.currency": "Currency", "common.amount": "Amount", "common.total": "Total", "common.balance": "Balance due", "common.select": "Select…",
 "common.refresh": "Refresh", "common.saved": "Saved.", "common.working": "Working…", "common.patient": "Patient reference", "common.encounter": "Encounter reference (optional)",
 "common.created": "Created", "common.reference": "Reference", "common.version": "Version",
 "s01.open": "Open billing account", "s01.list": "Billing accounts", "s01.review": "Review draft invoice", "s01.detail": "Account detail", "s01.charged": "Charged", "s01.close": "Close account",
 "s01.closeBody": "Close this account? Only accounts with no open charges or invoices can be closed.",
 "s01.reviewBody": "This collects every posted, uninvoiced charge into a draft invoice. Nothing is issued yet.",
 "s02.title": "Capture a charge", "s02.account": "Billing account", "s02.code": "Charge code", "s02.qty": "Quantity", "s02.sourceKind": "Source type", "s02.sourceRef": "Source reference",
 "s02.capture": "Calculate charge", "s02.post": "Post charge", "s02.reverse": "Reverse charge", "s02.discount": "Apply discount", "s02.discountAmount": "Discount amount",
 "s02.discountBasis": "Approved discount basis reference", "s02.postBody": "Posting writes balanced ledger entries and cannot be edited afterwards, only reversed.",
 "s02.reverseBody": "Reversal posts mirror ledger entries. Give the reason.", "s02.charges": "Charges", "s02.price": "Unit price", "s02.net": "Net", "s02.tax": "Tax",
 "s02.discountNote": "A discount must be applied by a different person than the one who captured the charge.",
 "s03.list": "Invoices", "s03.issue": "Issue invoice", "s03.issueBody": "Issuing assigns the next invoice number and cannot be undone. The person issuing must differ from the person who drafted it.",
 "s03.cancel": "Cancel invoice", "s03.cancelBody": "Cancelling returns the charges to posted. Only invoices with no payment or payer allocation can be cancelled.",
 "s03.dispute": "Raise dispute", "s03.lines": "Line items", "s03.number": "Invoice no.", "s03.subtotal": "Subtotal", "s03.payerShare": "Payer share", "s03.disputeOpen": "Dispute open",
 "s03.allocations": "Payer allocations", "s03.payments": "Payments", "s03.resolve": "Resolve dispute", "s03.outcome": "Outcome", "s03.resolutionRef": "Resolution reference",
 "s04.title": "Take a payment", "s04.invoice": "Issued invoice", "s04.tender": "Tender", "s04.amount": "Amount to pay", "s04.received": "Cash received", "s04.external": "Payment reference",
 "s04.submit": "Submit payment", "s04.confirmBody": "Submit a payment of {amount}? A payment can only be undone through an approved refund.",
 "s04.unknown": "The payment provider did not answer. Do NOT charge again. The amount is held; use Look up status.",
 "s04.lookup": "Look up status", "s04.change": "Change due", "s04.noShift": "Cash needs an open shift. Open one in Shift reconciliation.", "s04.businessKey": "Payment key",
 "s04.noTender": "No payment tender is configured and approved.",
 "s01.visit": "Triage case reference (optional)",
 "clr.title": "Routine payment clearance", "clr.note": "This state only informs the routine queue. Emergency care never waits for payment, and clearance never removes a debt.",
 "clr.cleared": "Cleared for routine care", "clr.notCleared": "Not cleared for routine care", "clr.confirmed": "Confirmed payments", "clr.insured": "Authorised insurance", "clr.unverified": "Not yet verified", "clr.outstanding": "Still owed",
 "clr.state.NO_CHARGE": "No charge recorded yet", "clr.state.UNPAID": "Not paid", "clr.state.PARTIAL": "Partly paid", "clr.state.DISPUTED": "Disputed invoice", "clr.state.UNVERIFIED_ELECTRONIC": "Electronic payment not verified",
 "clr.state.PAID": "Fully paid", "clr.state.INSURED": "Covered by authorised insurance", "clr.state.CREDIT": "Approved credit", "clr.state.EXEMPT": "Approved exemption",
 "clr.link": "Link triage case", "clr.toVerify": "Electronic payments to verify", "clr.verify": "Verify receipt of funds", "clr.coverages": "Credit and exemption", "clr.revoke": "Withdraw approval", "clr.kind": "Type", "clr.kind.CREDIT": "Credit", "clr.kind.EXEMPTION": "Exemption",
 "clr.limit": "Credit limit", "clr.basis": "Policy or decision reference", "clr.until": "Valid until", "clr.request": "Request approval", "clr.evidence": "Statement or provider reference",
 "clr.do.APPROVE": "Approve coverage", "clr.do.REJECT": "Reject coverage", "clr.do.REVOKE": "Withdraw approval", "clr.do.VERIFY": "Verify receipt of funds", "clr.second": "This must be done by a different person from the one who recorded it. It is written to the audit trail.",
 "s05.copy": "Copy no. {n}", "s05.official": "Official receipt", "s05.notOfficial": "NOT OFFICIAL: no approved receipt template. The payment itself is recorded.",
 "s05.title": "Receipt", "s05.print": "Print receipt", "s05.printBody": "Every print is recorded. Copies after the first are marked DUPLICATE.", "s05.number": "Receipt no.",
 "s05.balanceAfter": "Balance after payment", "s05.duplicate": "DUPLICATE", "s05.pick": "Confirmed payment",
 "s06.title": "Refund and reversal", "s06.request": "Request refund", "s06.payment": "Confirmed payment", "s06.approve": "Approve", "s06.reject": "Reject", "s06.settle": "Settle refund",
 "s06.settleBody": "Settling records the payout and a ledger entry. The invoice balance reopens.", "s06.settlementRef": "Payout reference", "s06.list": "Refunds",
 "s06.note": "The approver must differ from the requester.", "s06.decisionNote": "Decision note (optional)",
 "s07.title": "Cashier shifts", "s07.open": "Open shift", "s07.float": "Opening float", "s07.close": "Close reconciled shift", "s07.counted": "Counted cash", "s07.expected": "Expected cash",
 "s07.variance": "Variance", "s07.varianceReason": "Variance reason", "s07.closeBody": "Close this shift against the counted cash? The closer must differ from the cashier.", "s07.cashier": "Cashier",
 "setup.title": "Facility setup (maker-checker)", "setup.kind": "Configuration", "setup.create": "Create draft", "setup.approve": "Approve", "setup.retire": "Retire",
 "setup.empty": "Nothing configured. This facility must create and independently approve entries before billing works.",
 "setup.note": "Entries are created as drafts by one person and approved by a different person. Nothing is pre-filled.",
 "kind.currencies": "Currencies", "kind.ledger-accounts": "Ledger accounts", "kind.system-accounts": "Posting accounts", "kind.tax-rates": "Tax rates",
 "kind.charge-codes": "Charge codes", "kind.tariff-prices": "Tariff prices", "kind.tender-types": "Tender types", "kind.clearance-policies": "Routine clearance policy", "kind.print-templates": "Receipt and document templates",
 "status.DRAFT": "Draft", "status.CALCULATED": "Calculated", "status.OPEN": "Open", "status.ACTIVE": "Active", "status.POSTED": "Posted", "status.INVOICED": "Invoiced",
 "status.ISSUED": "Issued", "status.SETTLED": "Settled", "status.CONFIRMED": "Confirmed", "status.APPROVED": "Approved", "status.INITIATED": "Initiated",
 "status.UNKNOWN_PENDING_LOOKUP": "Unknown, pending lookup", "status.REQUESTED": "Requested", "status.REVERSED": "Reversed", "status.CANCELLED": "Cancelled",
 "status.FAILED": "Failed", "status.REJECTED": "Rejected", "status.RETIRED": "Retired", "status.REVOKED": "Withdrawn", "status.CLOSED": "Closed", "status.UPHELD": "Upheld", "status.WITHDRAWN": "Withdrawn"
};
const fr: Record<keyof typeof en, string> = {
 "app.title": "Facturation : prestations, factures et caisse", "app.subtitle": "Facturation",
 "app.intro": "Chaque montant est un entier exact en plus petite unité monétaire. Rien n'est tarifé, taxé ou comptabilisé tant que votre établissement ne l'a pas configuré et approuvé (Paramétrage).",
 "lang.label": "Language / Langue", "skip": "Aller au contenu",
 "tab.S01": "Compte de facturation", "tab.S02": "Saisie des prestations", "tab.S03": "Vérification et émission de la facture", "tab.S04": "Paiement en caisse",
 "tab.S05": "Reçu de paiement", "tab.S06": "Remboursement et annulation", "tab.S07": "Rapprochement de la caisse", "tab.setup": "Paramétrage",
 "state.loading": "Chargement…", "state.empty": "Rien à afficher pour le moment.", "state.retry": "Réessayer", "state.offline": "Vous êtes hors ligne. Les modifications ne peuvent pas être enregistrées avant la reconnexion.",
 "state.forbidden": "Vous n'avez pas l'autorisation. Demandez à un responsable de vous accorder la permission de facturation requise.",
 "state.unauthorized": "Votre session a expiré. Reconnectez-vous.", "state.unavailable": "La facturation est indisponible. Rien n'a été modifié. Réessayez.",
 "state.notconfigured": "Non configuré : {code}. Un administrateur de l'établissement doit d'abord le créer et l'approuver dans Paramétrage.",
 "state.conflict": "Cette action n'est pas permise dans l'état actuel : {code}.", "conflict.shift_currency_mismatch": "Votre caisse ouverte est dans une autre devise. Les espèces ne peuvent être encaissées ou décaissées que depuis une caisse ouverte dans la même devise. Rien n'a été modifié.",
 "state.invalid": "Veuillez corriger la saisie : {code}.", "state.notfound": "Enregistrement introuvable.",
 "common.status": "Statut", "common.actions": "Actions", "common.cancel": "Annuler", "common.confirm": "Confirmer", "common.close": "Fermer", "common.any": "Tous",
 "common.reason": "Motif", "common.currency": "Devise", "common.amount": "Montant", "common.total": "Total", "common.balance": "Solde dû", "common.select": "Choisir…",
 "common.refresh": "Actualiser", "common.saved": "Enregistré.", "common.working": "Traitement…", "common.patient": "Référence du patient", "common.encounter": "Référence de la rencontre (facultatif)",
 "common.created": "Créé", "common.reference": "Référence", "common.version": "Version",
 "s01.open": "Ouvrir un compte de facturation", "s01.list": "Comptes de facturation", "s01.review": "Vérifier la facture provisoire", "s01.detail": "Détail du compte", "s01.charged": "Facturé", "s01.close": "Fermer le compte",
 "s01.closeBody": "Fermer ce compte ? Seuls les comptes sans prestation ni facture ouverte peuvent être fermés.",
 "s01.reviewBody": "Toutes les prestations comptabilisées et non facturées sont regroupées dans une facture provisoire. Rien n'est encore émis.",
 "s02.title": "Saisir une prestation", "s02.account": "Compte de facturation", "s02.code": "Code de prestation", "s02.qty": "Quantité", "s02.sourceKind": "Type de source", "s02.sourceRef": "Référence de la source",
 "s02.capture": "Calculer la prestation", "s02.post": "Comptabiliser la prestation", "s02.reverse": "Annuler la prestation", "s02.discount": "Appliquer une remise", "s02.discountAmount": "Montant de la remise",
 "s02.discountBasis": "Référence de la base de remise approuvée", "s02.postBody": "La comptabilisation écrit des écritures équilibrées et ne peut plus être modifiée, seulement annulee.",
 "s02.reverseBody": "L'annulation comptabilise des écritures miroir. Indiquez le motif.", "s02.charges": "Prestations", "s02.price": "Prix unitaire", "s02.net": "Net", "s02.tax": "Taxe",
 "s02.discountNote": "Une remise doit être appliquée par une autre personne que celle qui a saisi la prestation.",
 "s03.list": "Factures", "s03.issue": "Émettre la facture", "s03.issueBody": "L'émission attribue le prochain numéro de facture et est irréversible. La personne qui émet doit différer de celle qui a préparé la facture.",
 "s03.cancel": "Annuler la facture", "s03.cancelBody": "L'annulation remet les prestations à l'état comptabilisé. Seules les factures sans paiement ni part du payeur peuvent être annulées.",
 "s03.dispute": "Ouvrir un litige", "s03.lines": "Lignes", "s03.number": "N° de facture", "s03.subtotal": "Sous-total", "s03.payerShare": "Part du payeur", "s03.disputeOpen": "Litige ouvert",
 "s03.allocations": "Parts des payeurs", "s03.payments": "Paiements", "s03.resolve": "Résoudre le litige", "s03.outcome": "Décision", "s03.resolutionRef": "Référence de la résolution",
 "s04.title": "Encaisser un paiement", "s04.invoice": "Facture émise", "s04.tender": "Mode de paiement", "s04.amount": "Montant à payer", "s04.received": "Espèces reçues", "s04.external": "Référence du paiement",
 "s04.submit": "Soumettre le paiement", "s04.confirmBody": "Soumettre un paiement de {amount} ? Un paiement ne peut être annule que par un remboursement approuvé.",
 "s04.unknown": "Le prestataire de paiement n'a pas répondu. NE REDÉBITEZ PAS. Le montant est réservé ; utilisez Vérifier le statut.",
 "s04.lookup": "Vérifier le statut", "s04.change": "Monnaie à rendre", "s04.noShift": "Les espèces exigent une caisse ouverte. Ouvrez-en une dans Rapprochement de la caisse.", "s04.businessKey": "Clé du paiement",
 "s04.noTender": "Aucun mode de paiement n'est configuré et approuvé.",
 "s01.visit": "Référence du dossier de triage (facultatif)",
 "clr.title": "Autorisation de paiement pour les soins courants", "clr.note": "Cet état informe uniquement la file courante. Les soins d'urgence n'attendent jamais le paiement, et l'autorisation n'efface aucune dette.",
 "clr.cleared": "Autorisé pour les soins courants", "clr.notCleared": "Non autorisé pour les soins courants", "clr.confirmed": "Paiements confirmés", "clr.insured": "Assurance autorisée", "clr.unverified": "Pas encore vérifié", "clr.outstanding": "Reste dû",
 "clr.state.NO_CHARGE": "Aucune prestation enregistrée", "clr.state.UNPAID": "Non payé", "clr.state.PARTIAL": "Payé en partie", "clr.state.DISPUTED": "Facture contestée", "clr.state.UNVERIFIED_ELECTRONIC": "Paiement électronique non vérifié",
 "clr.state.PAID": "Entièrement payé", "clr.state.INSURED": "Couvert par une assurance autorisée", "clr.state.CREDIT": "Crédit approuvé", "clr.state.EXEMPT": "Exonération approuvée",
 "clr.link": "Lier le dossier de triage", "clr.toVerify": "Paiements électroniques à vérifier", "clr.verify": "Vérifier la réception des fonds", "clr.coverages": "Crédit et exonération", "clr.revoke": "Retirer l'approbation", "clr.kind": "Type", "clr.kind.CREDIT": "Crédit", "clr.kind.EXEMPTION": "Exonération",
 "clr.limit": "Plafond de crédit", "clr.basis": "Référence de la politique ou de la décision", "clr.until": "Valable jusqu'au", "clr.request": "Demander l'approbation", "clr.evidence": "Référence du relevé ou du prestataire",
 "clr.do.APPROVE": "Approuver la couverture", "clr.do.REJECT": "Rejeter la couverture", "clr.do.REVOKE": "Retirer l'approbation", "clr.do.VERIFY": "Vérifier la réception des fonds", "clr.second": "Une autre personne que celle qui a fait la saisie doit agir. L'action est inscrite au journal d'audit.",
 "s05.copy": "Exemplaire n° {n}", "s05.official": "Reçu officiel", "s05.notOfficial": "NON OFFICIEL : aucun modèle de reçu approuvé. Le paiement est bien enregistré.",
 "s05.title": "Reçu", "s05.print": "Imprimer le reçu", "s05.printBody": "Chaque impression est enregistree. Les copies suivantes sont marquées DUPLICATA.", "s05.number": "N° de reçu",
 "s05.balanceAfter": "Solde après paiement", "s05.duplicate": "DUPLICATA", "s05.pick": "Paiement confirmé",
 "s06.title": "Remboursement et annulation", "s06.request": "Demander un remboursement", "s06.payment": "Paiement confirmé", "s06.approve": "Approuver", "s06.reject": "Rejeter", "s06.settle": "Régler le remboursement",
 "s06.settleBody": "Le règlement enregistre le décaissement et une écriture comptable. Le solde de la facture est rouvert.", "s06.settlementRef": "Référence du décaissement", "s06.list": "Remboursements",
 "s06.note": "L'approbateur doit différer du demandeur.", "s06.decisionNote": "Note de décision (facultatif)",
 "s07.title": "Caisses", "s07.open": "Ouvrir la caisse", "s07.float": "Fonds de caisse initial", "s07.close": "Clôturer la caisse rapprochée", "s07.counted": "Espèces comptées", "s07.expected": "Espèces attendues",
 "s07.variance": "Écart", "s07.varianceReason": "Motif de l'écart", "s07.closeBody": "Clôturer cette caisse sur la base des espèces comptées ? La personne qui clôture doit différer du caissier.", "s07.cashier": "Caissier",
 "setup.title": "Paramétrage de l'établissement (maker-checker)", "setup.kind": "Configuration", "setup.create": "Créer un brouillon", "setup.approve": "Approuver", "setup.retire": "Retirer",
 "setup.empty": "Rien n'est configuré. L'établissement doit créer et faire approuver des entrees par une autre personne avant que la facturation fonctionne.",
 "setup.note": "Les entrees sont créées en brouillon par une personne et approuvées par une autre. Rien n'est pré-rempli.",
 "kind.currencies": "Devises", "kind.ledger-accounts": "Comptes comptables", "kind.system-accounts": "Comptes d'imputation", "kind.tax-rates": "Taux de taxe",
 "kind.charge-codes": "Codes de prestation", "kind.tariff-prices": "Prix du tarif", "kind.tender-types": "Modes de paiement", "kind.clearance-policies": "Politique d'autorisation des soins courants", "kind.print-templates": "Modèles de reçus et de documents",
 "status.DRAFT": "Brouillon", "status.CALCULATED": "Calculée", "status.OPEN": "Ouvert", "status.ACTIVE": "Actif", "status.POSTED": "Comptabilisée", "status.INVOICED": "Facturée",
 "status.ISSUED": "Émise", "status.SETTLED": "Réglée", "status.CONFIRMED": "Confirmé", "status.APPROVED": "Approuvé", "status.INITIATED": "Initié",
 "status.UNKNOWN_PENDING_LOOKUP": "Inconnu, vérification en attente", "status.REQUESTED": "Demandé", "status.REVERSED": "Annulée", "status.CANCELLED": "Annulée",
 "status.FAILED": "Échoué", "status.REJECTED": "Rejeté", "status.RETIRED": "Retiré", "status.REVOKED": "Approbation retirée", "status.CLOSED": "Fermé", "status.UPHELD": "Accepté", "status.WITHDRAWN": "Retiré"
};
export type Key = keyof typeof en;
export const dictionaries: Record<Lang, Record<string, string>> = { en, fr };
export function translate(lang: Lang, key: Key | string, vars?: Record<string, string | number>): string {
 const raw = dictionaries[lang][key] ?? dictionaries.en[key] ?? key;
 return raw.replace(/\{(\w+)\}/g, (_, k) => String(vars?.[k] ?? ""));
}
export function detectLang(stored: string | null, nav: string | undefined): Lang {
 if (stored === "fr" || stored === "en") return stored;
 return (nav ?? "").toLowerCase().startsWith("fr") ? "fr" : "en";
}
/** Config form definitions: nothing is pre-filled; the facility supplies every value. */
export type FieldDef = { name: string; label: { en: string; fr: string }; type: "text" | "int" | "minor" | "bool" | "select" | "instant"; options?: string[]; optional?: boolean };
export const CONFIG_FIELDS: Record<string, FieldDef[]> = {
 "currencies": [
  { name: "code", label: { en: "Currency code (3 letters)", fr: "Code de devise (3 lettres)" }, type: "text" },
  { name: "minorDigits", label: { en: "Minor unit digits (0-4)", fr: "Decimales de l'unite (0-4)" }, type: "int" }],
 "ledger-accounts": [
  { name: "code", label: { en: "Account code", fr: "Code du compte" }, type: "text" },
  { name: "name", label: { en: "Name", fr: "Nom" }, type: "text" },
  { name: "accountType", label: { en: "Type", fr: "Type" }, type: "select", options: ["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"] },
  { name: "normalSide", label: { en: "Normal side", fr: "Sens normal" }, type: "select", options: ["DEBIT", "CREDIT"] }],
 "system-accounts": [
  { name: "role", label: { en: "Posting role", fr: "Role d'imputation" }, type: "select", options: ["PATIENT_RECEIVABLE", "PAYER_RECEIVABLE", "PAYER_SETTLEMENT_CLEARING", "TAX_PAYABLE"] },
  { name: "accountCode", label: { en: "Ledger account code", fr: "Code du compte comptable" }, type: "text" }],
 "tax-rates": [
  { name: "code", label: { en: "Tax code", fr: "Code de taxe" }, type: "text" },
  { name: "rateBp", label: { en: "Rate in basis points (100 = 1%)", fr: "Taux en points de base (100 = 1 %)" }, type: "int" },
  { name: "basisRef", label: { en: "Legal or policy basis reference", fr: "Reference de la base legale ou de politique" }, type: "text" }],
 "charge-codes": [
  { name: "code", label: { en: "Charge code", fr: "Code de prestation" }, type: "text" },
  { name: "description", label: { en: "Description", fr: "Description" }, type: "text" },
  { name: "currency", label: { en: "Currency", fr: "Devise" }, type: "text" },
  { name: "taxCode", label: { en: "Tax code (optional)", fr: "Code de taxe (facultatif)" }, type: "text", optional: true },
  { name: "revenueAccountCode", label: { en: "Revenue ledger account", fr: "Compte de produits" }, type: "text" }],
 "tariff-prices": [
  { name: "chargeCode", label: { en: "Charge code", fr: "Code de prestation" }, type: "text" },
  { name: "currency", label: { en: "Currency", fr: "Devise" }, type: "text" },
  { name: "unitPriceMinor", label: { en: "Unit price (minor units)", fr: "Prix unitaire (plus petite unite)" }, type: "minor" },
  { name: "effectiveFrom", label: { en: "Effective from (ISO instant, e.g. 2026-01-01T00:00:00Z)", fr: "En vigueur a partir du (instant ISO)" }, type: "instant" },
  { name: "effectiveUntil", label: { en: "Effective until (optional)", fr: "En vigueur jusqu'au (facultatif)" }, type: "instant", optional: true },
  { name: "basisRef", label: { en: "Approved tariff reference", fr: "Reference du tarif approuve" }, type: "text" }],
 "tender-types": [
  { name: "code", label: { en: "Tender code", fr: "Code du mode de paiement" }, type: "text" },
  { name: "kind", label: { en: "Kind", fr: "Nature" }, type: "select", options: ["CASH", "CARD", "MOBILE_MONEY", "BANK_TRANSFER", "OTHER"] },
  { name: "requiresGateway", label: { en: "Needs a payment provider", fr: "Necessite un prestataire de paiement" }, type: "bool", optional: true },
  { name: "ledgerAccountCode", label: { en: "Receiving ledger account", fr: "Compte comptable de reception" }, type: "text" }],
 "clearance-policies": [
  { name: "routineCheck", label: { en: "Check payment before a routine call (default yes)", fr: "Contrôler le paiement avant un appel courant (oui par défaut)" }, type: "bool", optional: true },
  { name: "acceptInsurance", label: { en: "Accept authorised insurance (default yes)", fr: "Accepter l'assurance autorisée (oui par défaut)" }, type: "bool", optional: true },
  { name: "acceptCredit", label: { en: "Accept approved credit (default yes)", fr: "Accepter le crédit approuvé (oui par défaut)" }, type: "bool", optional: true },
  { name: "acceptExemption", label: { en: "Accept approved exemption (default yes)", fr: "Accepter l'exonération approuvée (oui par défaut)" }, type: "bool", optional: true },
  { name: "maxCoverageDays", label: { en: "Longest credit or exemption, in days (1-366)", fr: "Durée maximale d'un crédit ou d'une exonération, en jours (1-366)" }, type: "int" },
  { name: "creditCurrency", label: { en: "Credit ceiling currency (optional)", fr: "Devise du plafond de crédit (facultatif)" }, type: "text", optional: true },
  { name: "maxCreditMinor", label: { en: "Credit ceiling, minor units (optional)", fr: "Plafond de crédit, plus petite unité (facultatif)" }, type: "minor", optional: true },
  { name: "basisRef", label: { en: "Approved policy reference", fr: "Référence de la politique approuvée" }, type: "text" }],
 "print-templates": [
  { name: "docCode", label: { en: "Document (P11 = receipt, P10 = invoice)", fr: "Document (P11 = reçu, P10 = facture)" }, type: "select", options: ["P11", "P10", "DOC-M19-03", "DOC-M19-04", "DOC-M19-05", "DOC-M19-06", "DOC-M19-07", "DOC-M19-08", "DOC-M19-09"] },
  { name: "locale", label: { en: "Language", fr: "Langue" }, type: "select", options: ["en", "fr"] },
  { name: "issuerName", label: { en: "Hospital name on the document", fr: "Nom de l'hôpital sur le document" }, type: "text" },
  { name: "issuerTaxId", label: { en: "Tax number (optional)", fr: "Numéro fiscal (facultatif)" }, type: "text", optional: true },
  { name: "issuerAddress", label: { en: "Address (optional)", fr: "Adresse (facultatif)" }, type: "text", optional: true },
  { name: "seriesLabel", label: { en: "Series label (optional)", fr: "Libellé de série (facultatif)" }, type: "text", optional: true },
  { name: "footerText", label: { en: "Footer (optional)", fr: "Pied de page (facultatif)" }, type: "text", optional: true },
  { name: "legalNoticeText", label: { en: "Legal notice (optional)", fr: "Mention légale (facultatif)" }, type: "text", optional: true }]
};
/** Builds a typed request body from form strings; returns an error code instead of guessing. */
export function buildConfigBody(kind: string, values: Record<string, string>): { ok: true; body: Record<string, unknown> } | { ok: false; field: string } {
 const body: Record<string, unknown> = {};
 for (const f of CONFIG_FIELDS[kind] ?? []) {
  const v = (values[f.name] ?? "").trim();
  if (v === "") { if (f.optional) continue; return { ok: false, field: f.name }; }
  if (f.type === "int" || f.type === "minor") { if (!/^\d{1,15}$/.test(v)) return { ok: false, field: f.name }; body[f.name] = Number(v); }
  else if (f.type === "bool") body[f.name] = v === "true";
  else if (f.type === "instant") { if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/.test(v)) return { ok: false, field: f.name }; body[f.name] = v; }
  else body[f.name] = v;
 }
 return { ok: true, body };
}
