package org.medicuria.operations;

import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.api.DecisionJobs;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Per-facility settings of the modules listed in {@link #specs()} (table facility_settings, V200). No row means the shipped default, which is the value that was fixed in code before.
 * A change is versioned, audited with its reason and previous value in the same transaction, and used by the next request. Authorization,
 * facility isolation, second-person rules and security ceilings are not settings and are not listed here.
 */
@Service
public final class FacilitySettings {
 static final Map<String,List<SettingSpec>> SPECS=specs();
 private static Map<String,List<SettingSpec>> specs(){
  Map<String,List<SettingSpec>> m=new LinkedHashMap<>();
  // M19 statistics: read by OperationsStatisticsService. The payer mapping ships empty, so the figure stays "needs hospital definition" until set.
  m.put("M19",List.of(
   SettingSpec.text(DecisionJobs.PRICES,"Jobs that approve prices and the billing setup","Postes qui approuvent les prix et les réglages de facturation",DecisionJobs.SHIPPED,170,DecisionJobs.PRICES_FORM),
   SettingSpec.text(DecisionJobs.SHIFT,"Jobs that close the shift of another cashier","Postes qui clôturent la caisse d’un autre caissier",DecisionJobs.SHIPPED,170,DecisionJobs.SHIFT_FORM),
   // Who takes the large decisions: the hospital picks the jobs (DecisionJobs, V1940).
   SettingSpec.text(DecisionJobs.MONEY_BACK,"Jobs that decide refunds, cancelled invoices, corrections and supplier bills","Postes qui décident des remboursements, annulations de factures, corrections et factures fournisseurs",DecisionJobs.SHIPPED,170,DecisionJobs.MONEY_FORM),
   SettingSpec.text(DecisionJobs.DISCOUNT,"Jobs that decide discounts","Postes qui décident des remises",DecisionJobs.SHIPPED,170,DecisionJobs.MONEY_FORM),
   SettingSpec.text(DecisionJobs.CREDIT,"Jobs that decide credit and exemptions","Postes qui décident des crédits et des exonérations",DecisionJobs.SHIPPED,170,DecisionJobs.MONEY_FORM),
   SettingSpec.text(DecisionJobs.TRANSFER,"Jobs that check transfers and mobile payments","Postes qui contrôlent les virements et paiements mobiles",DecisionJobs.SHIPPED,170,DecisionJobs.TRANSFER_FORM),
   // Director "Main fees" (hospital settings, drawing 12-director): the price-list charge code shown on each drawn fee row. Ship empty: the row
   // says "Not set" until the hospital names its own code (letters, digits and _; a charge code's - . : are compared as _). The first code is used.
   SettingSpec.codes("director_fee_general_consultation","Price-list charge code shown as the general consultation fee","Code tarifaire affiché comme tarif de la consultation générale",40,Set.of()),
   SettingSpec.codes("director_fee_specialist_consultation","Price-list charge code shown as the specialist consultation fee","Code tarifaire affiché comme tarif de la consultation spécialiste",40,Set.of()),
   SettingSpec.codes("director_fee_delivery","Price-list charge code shown as the delivery fee","Code tarifaire affiché comme tarif de l'accouchement",40,Set.of()),
   SettingSpec.payerCategories("statistics_payer_categories","Statistics category of each third-party payer","Catégorie statistique de chaque tiers payant"),
   SettingSpec.wholeNumbers("statistics_ageing_days","Upper limits, in days since issue, of the age bands of what is still owed",
    "Limites supérieures, en jours depuis l'émission, des tranches d'ancienneté des montants dus",List.of(30,60,90),1,3650),
   SettingSpec.wholeNumbers("supplier_ageing_days","Upper limits, in days after the due date, of the age bands of what the hospital owes its suppliers",
    "Limites supérieures, en jours après l'échéance, des tranches d'ancienneté de ce que l'hôpital doit à ses fournisseurs",List.of(30,60),1,3650),
   // Cash counting at the cashier: the notes and coins of the hospital's currency, in minor units. No default: until set, nothing is assumed.
   SettingSpec.amounts("cash_denominations","Notes and coins counted at the cash desk, in the smallest currency unit",
    "Billets et pièces comptés à la caisse, dans la plus petite unité monétaire",1,1_000_000_000_000L),
   // The name shown for a currency on screens and printouts. Ships with the CFA franc names used in Cameroon and the CEMAC/UEMOA zones
   // (XAF and XOF shown as FCFA, as drawn); any other currency with no entry is shown by its code. Administrators change it in Billing setup.
   SettingSpec.codes("currency_display_names","Name shown for each currency code on screens and printouts",
    "Nom affiché pour chaque code de devise à l'écran et sur les impressions",3,Set.of(),
    "XAF","FCFA","FCFA","XOF","FCFA","FCFA"),
   // Paper of each billing document (BillingPrintService.paperOf). Defaults follow drawing 1; documents in neither list print on A4.
   SettingSpec.codes("print_receipt_paper_documents","Billing documents printed on the 80 mm receipt roll","Documents de facturation imprimés sur le rouleau de reçus 80 mm",16,Set.of(),
    "P11","Payment receipt","Reçu de paiement","DOC_M19_05","Advance payment acknowledgment","Accusé de réception d'avance","DOC_M19_10","Deposit receipt","Reçu de dépôt"),
   SettingSpec.codes("print_a5_documents","Billing documents printed on A5","Documents de facturation imprimés en A5",16,Set.of(),
    "DOC_M19_06","Refund and credit note","Remboursement et note de crédit","DOC_M19_08","Cash payment authorization","Autorisation de paiement en espèces","DOC_M19_15","Exit pass","Bon de sortie (quitus)",
    "DOC_M19_21","Deposit slip","Bordereau de versement","DOC_M19_22","Petty cash voucher","Bon de petite caisse","DOC_M20_01","Eligibility slip","Fiche de vérification des droits"),
   // Charge capture (ChargeCaptureWorker): each run re-reads this many minutes of already-read clinical and pharmacy activity, so a service
   // recorded late is still billed. Capture is idempotent, so a longer window only re-reads; the floor is the value fixed in code before,
   // so a hospital can widen it but never make capture miss more.
   SettingSpec.number("charge_capture_overlap_minutes","Minutes of earlier activity re-read by each charge capture run, so a service recorded late is still billed",
    "Minutes d'activité antérieure relues à chaque capture des prestations, pour facturer une prestation enregistrée en retard",15,15,1440),
   // Patient names on the cashier work lists are copied from registration and read again after this many minutes.
   SettingSpec.number("patient_name_refresh_minutes","Minutes before a patient name shown on the cashier work lists is read again from registration",
    "Minutes avant qu'un nom de patient affiché sur les listes de la caisse soit relu depuis l'enregistrement",15,1,1440),
   // Charge capture pacing (ChargeCaptureWorker): seconds between runs while there is new activity, and the longest wait it backs off to
   // (doubling) while nothing is new. A new service is billed at most this late; nothing is ever skipped, only read later.
   SettingSpec.number("charge_capture_interval_seconds","Seconds between charge capture runs while new services are being recorded",
    "Secondes entre deux captures des prestations tant que de nouvelles prestations sont enregistrées",10,5,600),
   SettingSpec.number("charge_capture_idle_max_seconds","Longest wait, in seconds, between charge capture runs when nothing new was recorded",
    "Attente la plus longue, en secondes, entre deux captures des prestations quand rien de nouveau n'a été enregistré",20,5,3600),
   // A service that could not be priced stays UNPRICED on the cashier's list with its reason; it is tried again after this many minutes.
   SettingSpec.number("charge_capture_unpriced_retry_minutes","Minutes before a service that could not be priced is tried again",
    "Minutes avant une nouvelle tentative de tarification d'une prestation non tarifée",5,0,1440),
   // The stores journal of a month reaches the ledger by itself (StoresJournalImportWorker, V1996); 0 = only when finance presses the import.
   SettingSpec.number("stores_journal_import_minutes","Minutes between two automatic imports of the stores journals into the accounts (0 = off)",
    "Minutes entre deux reprises automatiques des journaux de stock dans la comptabilité (0 = arrêt)",15,0,1440),
   // Cash and bank (director overview, drawing 12-director; BillingService.cashAndBank): ledger account classes counted as cash and bank.
   // SYSCOHADA default: class 52 (banks) and 57 (cash). A hospital on another chart lists its own account prefixes.
   SettingSpec.codes("cash_bank_account_prefixes","Ledger account prefixes counted as cash and bank",
    "Préfixes des comptes du grand livre comptés comme caisse et banque",12,Set.of(),
    "52","Banks","Banques","57","Cash","Caisse"),
   // Director's workspace (drawing 12-director, V1220): audiences of an announcement to staff, and whether an entry of the director's own
   // account waits for a second person's confirmation. Extra approval off by default (shortest real path); the value is stamped on each entry.
   SettingSpec.codes("director_announcement_audiences","Audiences an announcement to staff can be sent to","Destinataires possibles d'une annonce au personnel",40,Set.of(),
    "ALL_STAFF","All staff","Tout le personnel","OPD","Outpatients","Consultations externes","ED","Emergency","Urgences","WRD","Wards","Hospitalisation","THR","Theatre","Bloc opératoire","MAT","Maternity","Maternité","LAB","Laboratory","Laboratoire","IMG","Imaging","Imagerie","PHA","Pharmacy","Pharmacie"),
   SettingSpec.number("director_account_second_person","An entry of the director's own account waits for a second person's confirmation",
    "Une écriture du compte propre du directeur attend la confirmation d'une seconde personne",0,0,1),
   SettingSpec.number("director_info_request_days","Days the requester has to answer the director's request for more information","Jours dont dispose le demandeur pour répondre à une demande de complément du directeur",3,1,60),
   // Drawing 1 (cashier, billing officer, finance manager): what the drawn pages show or ask. Read by the web pages only; defaults follow the drawing.
   SettingSpec.number("reports_show_print_shortcuts","Reports shows a button for every document that is printed from a record",
    "Les rapports affichent un bouton pour chaque document imprimé à partir d'un dossier",0,0,1),
   SettingSpec.number("tariff_basis_reference_required","A new price list item asks for the approved tariff reference",
    "Un nouvel article du tarif demande la référence du tarif approuvé",0,0,1),
   SettingSpec.number("insurance_not_connected_note","The insurance pages say that the system is not connected to insurers",
    "Les pages d'assurance indiquent que le système n'est pas relié aux assureurs",1,0,1),
   // The English label is what an insurer's rule stores as its code system (a setting code cannot hold a dash).
   SettingSpec.codes("insurance_code_systems","Code systems offered for an insurer's rule","Systèmes de codes proposés pour une règle d'assureur",40,Set.of(),
    "ICD_10","ICD-10","CIM-10","TARIFF","Tariff","Tarif","NONE","None","Aucun"),
   // Drawn "Cancel" acts at once; 1 replaces it by a request that a second person decides on Approvals.
   // Money rules (V1326): each ships so that one person can finish the work; a hospital with more staff switches the second person on.
   SettingSpec.number("shift_close_second_person","Another person than the cashier counts and closes the shift (if not, the cashier may close the own shift)",
    "Une autre personne que le caissier compte et clôture le poste (sinon, le caissier peut clôturer son propre poste)",0,0,1),
   SettingSpec.number("credit_note_needs_second_person","A credit note waits for a second person",
    "Un avoir attend l'accord d'une seconde personne",0,0,1),
   SettingSpec.number("charge_reversal_needs_second_person","Reversing a charge waits for a second person",
    "L'annulation d'un acte facturé attend l'accord d'une seconde personne",0,0,1),
   SettingSpec.number("money_transfer_needs_second_person","Moving money between accounts waits for a second person",
    "Un transfert d'argent entre comptes attend l'accord d'une seconde personne",0,0,1),
   // Money leaving the hospital or no longer owed (V1740). Shipped 1; these protect money, so each of them is itself changed by two people (TWO_PERSON_KEYS).
   SettingSpec.number("refund_needs_second_person","A refund is decided by another person than the one who asked for it (if not, the same person may)",
    "Un remboursement est décidé par une autre personne que celle qui l'a demandé (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("invoice_cancellation_needs_second_person","The cancellation of an invoice is decided by another person than the one who asked for it (if not, the same person may)",
    "L'annulation d'une facture est décidée par une autre personne que celle qui l'a demandée (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("transfer_check_needs_second_person","A payment or deposit that did not come in cash is checked by another person than the one who recorded it (if not, the same person may)",
    "Un paiement ou un dépôt reçu autrement qu'en espèces est vérifié par une autre personne que celle qui l'a saisi (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("credit_exemption_needs_second_person","Credit and exemptions are decided by another person than the one who asked for them (if not, the same person may)",
    "Les crédits et exonérations sont décidés par une autre personne que celle qui les a demandés (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("dispute_needs_second_person","A disputed invoice is answered by another person than the one who recorded the dispute (if not, the same person may)",
    "Une facture contestée reçoit la réponse d'une autre personne que celle qui a saisi la contestation (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("supplier_bill_needs_second_person","A supplier bill is approved or refused by another person than the one who recorded it (if not, the same person may)",
    "Une facture de fournisseur est approuvée ou refusée par une autre personne que celle qui l'a saisie (sinon, la même personne peut le faire)",1,0,1),
   // Who may: the hospital picks among its jobs (billing.MoneyHands reads the same form). A pick opens the step only: it gives nobody a drawer (V1880).
   SettingSpec.text("supplier_bill_payer","Jobs that may pay an approved supplier bill (CASHIER, FINANCE_MANAGER, DIRECTOR, separated by commas)",
    "Postes pouvant payer une facture fournisseur approuvée (CASHIER, FINANCE_MANAGER, DIRECTOR, séparés par des virgules)","CASHIER,FINANCE_MANAGER",40,"(CASHIER|FINANCE_MANAGER|DIRECTOR)(,(CASHIER|FINANCE_MANAGER|DIRECTOR)){0,2}"),
   SettingSpec.text("cash_banking_by","Jobs that may carry cash to the bank and move money between accounts (CASHIER, FINANCE_MANAGER, DIRECTOR, separated by commas)",
    "Postes pouvant porter les espèces à la banque et déplacer l'argent entre comptes (CASHIER, FINANCE_MANAGER, DIRECTOR, séparés par des virgules)","CASHIER,FINANCE_MANAGER",40,"(CASHIER|FINANCE_MANAGER|DIRECTOR)(,(CASHIER|FINANCE_MANAGER|DIRECTOR)){0,2}"),
   SettingSpec.text("month_lock_by","Jobs that may lock a month of the books and ask to open it again (CASHIER, FINANCE_MANAGER, DIRECTOR, separated by commas)",
    "Postes pouvant verrouiller un mois comptable et demander sa réouverture (CASHIER, FINANCE_MANAGER, DIRECTOR, séparés par des virgules)","FINANCE_MANAGER",40,"(CASHIER|FINANCE_MANAGER|DIRECTOR)(,(CASHIER|FINANCE_MANAGER|DIRECTOR)){0,2}"),
   // Pharmacy counter sales: customers who are not patients (billing.CounterSaleService). All but who may cancel are checked by the database too (V1900).
   SettingSpec.number("counter_sales_accepted","The pharmacy may send counter sales, to customers who are not patients, to the cashier",
    "La pharmacie peut envoyer à la caisse des ventes au comptoir, à des clients qui ne sont pas des patients",1,0,1),
   SettingSpec.number("counter_sale_discounts_allowed","A discount may be given on a counter sale",
    "Une remise peut être accordée sur une vente au comptoir",0,0,1),
   SettingSpec.number("counter_sale_cancel_second_person","The cancellation of an unpaid counter sale is asked by one person and decided by another (if not, one person cancels it)",
    "L'annulation d'une vente au comptoir impayée est demandée par une personne et décidée par une autre (sinon, une seule personne l'annule)",0,0,1),
   SettingSpec.text("counter_sale_cancel_by","Who may cancel an unpaid counter sale bill (COUNTER_SALE, CASHIER, FINANCE_MANAGER, DIRECTOR, separated by commas)",
    "Qui peut annuler la facture impayée d'une vente au comptoir (COUNTER_SALE, CASHIER, FINANCE_MANAGER, DIRECTOR, séparés par des virgules)","COUNTER_SALE",50,"(COUNTER_SALE|CASHIER|FINANCE_MANAGER|DIRECTOR)(,(COUNTER_SALE|CASHIER|FINANCE_MANAGER|DIRECTOR)){0,3}"),
   // Shipped 1. Both protect money, so each is itself changed by two people (TWO_PERSON_KEYS); the rule in force is stamped on the row and checked by the database (V1880).
   SettingSpec.number("supplier_bill_payer_separate","A supplier bill is paid by another person than those who recorded, signed or approved it (if not, the same person may)",
    "Une facture de fournisseur est payée par une autre personne que celles qui l'ont saisie, signée ou approuvée (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("month_lock_second_person","The lock of a month waits until another person confirms it (if not, one person locks; opening a month again always takes two)",
    "Le verrouillage d'un mois attend la confirmation d'une autre personne (sinon, une seule personne verrouille ; la réouverture d'un mois demande toujours deux personnes)",1,0,1),
   // Shipped 1, as the service always asked (V1660, V1661).
   SettingSpec.number("discount_needs_second_person","A discount is decided by another person than the one who asked for it or recorded the charge (if not, the same person may)",
    "Une remise est décidée par une autre personne que celle qui l'a demandée ou qui a saisi l'acte (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("price_needs_second_person","A new price is approved by another person than the one who proposed it (if not, the same person may)",
    "Un nouveau prix est approuvé par une autre personne que celle qui l'a proposé (sinon, la même personne peut le faire)",1,0,1),
   // Shipped 1, as the service always asked (V1664, V1665). Accounts, currencies, taxes and the payment rules are not in the second one.
   SettingSpec.number("invoice_issue_needs_second_person","An invoice is issued by another person than the one who drafted it (if not, the same person may)",
    "Une facture est émise par une autre personne que celle qui l'a préparée (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("billing_setup_needs_second_person","Tariff items, ways to pay, automatic services and paper wording are approved by another person than the one who proposed them (if not, the same person may)",
    "Les articles du tarif, moyens de paiement, services automatiques et textes des documents sont approuvés par une autre personne que celle qui les a proposés (sinon, la même personne peut le faire)",1,0,1),
   // Charges on their way to the cashier, medicines and insurer shares (V1330).
   SettingSpec.number("cashier_collects_own_posted_charges","A cashier may collect a bill holding a charge they posted themselves (if not, another person collects it)",
    "Un caissier peut encaisser une facture contenant un acte qu'il a validé lui-même (sinon, une autre personne encaisse)",1,0,1),
   SettingSpec.number("automatic_charges_go_to_cashier","Charges captured automatically at the approved price are on the cashier desk at once (if not, a person posts them first)",
    "Les actes saisis automatiquement au tarif approuvé arrivent aussitôt à la caisse (sinon, une personne les valide d'abord)",1,0,1),
   // Payment before service (V1336). The database reads the same three values.
   SettingSpec.number("procedures_wait_for_payment","A planned procedure waits until the patient has paid",
    "Une intervention programmée attend que le patient ait payé",1,0,1),
   SettingSpec.number("transfusions_wait_for_payment","Blood leaves the blood bank once the patient has paid",
    "Le sang quitte la banque de sang quand le patient a payé",1,0,1),
   SettingSpec.number("trips_wait_for_payment","A planned ambulance trip leaves once the patient has paid",
    "Un trajet d'ambulance programmé part quand le patient a payé",1,0,1),
   SettingSpec.number("specialty_sessions_wait_for_payment","A clinic session (dialysis, dental, physiotherapy and other specialties) waits until the patient has paid",
    "Une séance de spécialité (dialyse, soins dentaires, kinésithérapie et autres) attend que le patient ait payé",0,0,1),
   SettingSpec.number("medicine_charged_when_prepared","When a medicine is on the bill (2 = when the prescription reaches the pharmacy, 1 = when the pharmacy has prepared it, 0 = when it is handed over)",
    "Quand un médicament est sur la facture (2 = quand l'ordonnance arrive à la pharmacie, 1 = quand la pharmacie l'a préparé, 0 = à la remise)",2,0,2),
   SettingSpec.number("claim_refused_part_written_off","The part of a claim the insurer does not pay is written off with a credit note (if not, the patient owes it)",
    "La part refusée par l'assureur est annulée par un avoir (sinon, le patient la doit)",0,0,1),
   SettingSpec.number("payer_share_needs_second_person","A payer's share typed on the invoice waits for a second person",
    "La part d'un payeur saisie sur la facture attend l'accord d'une seconde personne",0,0,1),
   // The agreed share (AgreedShare, V1396).
   SettingSpec.number("insurer_share_follows_agreement","An insurer's share must be the one agreed with the insurer; another one needs a written reason and the right to approve credit",
    "La part d'un assureur doit être celle convenue avec lui ; une autre demande un motif écrit et le droit d'approuver un crédit",1,0,1),
   SettingSpec.number("invoice_cancellation_needs_request","Cancelling an invoice is a request that a second person decides",
    "L'annulation d'une facture est une demande qu'une seconde personne décide",0,0,1),
   SettingSpec.number("ledger_show_official_layout","Ledger statements also show the official SYSCOHADA lines and the VAT position",
    "Les états du grand livre affichent aussi les lignes officielles SYSCOHADA et la situation de TVA",1,0,1),
   SettingSpec.choice("stock_requests_menu","Stock requests in the cashier, billing and finance menu","Demandes de stock dans le menu de la caisse, de la facturation et des finances",
    "HIDDEN","HIDDEN","SHOWN"),
   // Consultation fee before triage (ConsultationFeeService): how far back the cashier's list of arriving patients reaches.
   SettingSpec.number("consultation_fee_worklist_hours","Hours of patient arrivals shown on the cashier's consultation fee list",
    "Heures d'arrivées de patients affichées sur la liste des frais de consultation de la caisse",24,1,168),
   // Where the consultation fee is charged (ConsultationFeeService, ReceptionArrivalCharges). TRIAGE: one fee per
   // triage case at its ARRIVAL event. RECEPTION (shipped since 24 December 2026, because payment comes before triage): one fee per arrival when reception confirms identity with the payment choice SEND_TO_CASHIER,
   // INSURANCE_CHECKED (noted on the fee) or EMERGENCY_PAY_LATER (deferred, with reason and author). A patient taken straight into triage is
   // charged there at both points; one coming never has two fees. A choice the hospital stored is kept.
   SettingSpec.choice("consultation_fee_charge_point","Where the consultation fee is charged: at triage arrival or when reception confirms identity",
    "Lieu de facturation des frais de consultation : à l'arrivée au triage ou à la confirmation d'identité par l'accueil","RECEPTION","TRIAGE","RECEPTION"),
   // Drawing 1 (Cashier desk): a posted charge is on the desk at once and becomes an invoice when the cashier takes the money
   // (BillingService.payableInvoice). 0: only an invoice a second person issued is listed. The drafter or poster never issues in either case.
   SettingSpec.number("cashier_collects_posted_charges","The cashier collects posted charges at once, without waiting for billing to issue the invoice",
    "La caisse encaisse les actes comptabilisés aussitôt, sans attendre que la facturation émette la facture",1,0,1),
   // Drawing 4 (reception): "Insurance card checked" sends the patient to the queue (PaymentClearance.visit); the fee stays owed.
   SettingSpec.number("insurance_checked_clears_queue","A patient whose insurance card reception checked joins the queue without paying first",
    "Un patient dont l'accueil a vérifié la carte d'assurance rejoint la file sans payer d'abord",1,0,1),
   // A consultation fee the hospital has not set yet never stops care by itself (PaymentClearance.visit). 1 holds the routine patient as before.
   SettingSpec.number("missing_consultation_fee_holds_patient","A routine patient waits when the hospital has set no consultation fee (if not, the patient goes on without paying)",
    "Un patient non urgent attend lorsque l'hôpital n'a défini aucun tarif de consultation (sinon, le patient continue sans payer)",0,0,1),
   // Payment of the visit itself (PaymentClearance.visit): the same choice as at discharge, and as the laboratory, imaging and the pharmacy already do.
   SettingSpec.number("consultation_accepts_unverified_transfer","A transfer or mobile payment recorded by the cashier lets the patient go on to triage and the doctor before a second person has checked it",
    "Un virement ou paiement mobile enregistré par le caissier laisse le patient continuer vers le triage et le médecin avant le contrôle d'une seconde personne",1,0,1),
   SettingSpec.number("services_accept_unverified_transfer","A transfer or mobile payment recorded by the cashier lets the laboratory, imaging, the pharmacy and the procedures go on before a second person has checked it",
    "Un virement ou paiement mobile enregistré par le caissier laisse le laboratoire, l'imagerie, la pharmacie et les actes continuer avant le contrôle d'une seconde personne",1,0,1),
   SettingSpec.number("transaction_number_min_length","Shortest transaction number accepted for a payment that is not cash",
    "Longueur minimale du numéro de transaction d'un paiement autre qu'en espèces",6,1,40),
   // Inpatient folios (FolioService, V499). Bed days: one per patient per hospital day whose census time (local hour of the facility) the stay
   // covers; the usual midnight census ships. A stay that never crosses a census (day case) is charged one day when the hospital keeps the minimum.
   SettingSpec.number("bed_day_census_hour","Hour of the day (facility time, 0 = midnight) at which admitted patients are counted for the bed-day charge",
    "Heure de la journée (heure de l'établissement, 0 = minuit) à laquelle les patients hospitalisés sont comptés pour la journée d'hospitalisation",0,0,23),
   // Deposits (DepositService, V511): a folio is closed only once what the patient left on deposit is applied to a bill or given back.
   SettingSpec.number("account_close_requires_deposits_settled","Refuse to close a patient account while a deposit still holds money",
    "Refuser de clôturer un compte patient tant qu'un dépôt détient encore de l'argent",1,0,1),
   // Supplier bills (ExpenseService, V512): an approved bill is recognised in the books at approval (Dr expense / Cr supplier
   // payable SYSCOHADA 4011); paying then settles the payable. 0 keeps the legacy single posting at payment.
   SettingSpec.number("expense_accrual_on_approve","Recognise a supplier bill in the books when it is approved, not only when paid",
    "Constater une facture fournisseur dans les livres dès son approbation, et pas seulement au paiement",1,0,1),
   // Supplier bills (ExpenseService, V1280): VAT rate, own VAT on a bill, and which bills a cashier sees. Reconciliations (LedgerReportService, V1281).
   SettingSpec.number("expense_vat_rate_bp","VAT rate of supplier bills, in hundredths of a percent (1925 = 19.25%)",
    "Taux de TVA des factures fournisseurs, en centièmes de pour cent (1925 = 19,25 %)",1925,0,10000),
   SettingSpec.number("expense_allow_custom_vat","Allow a supplier bill to carry its own VAT",
    "Autoriser une TVA propre à la facture fournisseur",1,0,1),
   SettingSpec.choice("expense_cashier_can_list","Supplier bills a cashier can see: all, only their own, or none",
    "Factures fournisseurs visibles par un caissier : toutes, seulement les siennes, ou aucune","ALL","ALL","OWN","NONE"),
   SettingSpec.number("reconciliation_statement_at_start","Ask for the statement balance when a reconciliation is started (otherwise when it is closed)",
    "Demander le solde du relevé au début du rapprochement (sinon à la clôture)",0,0,1),
   // Owner decision 21 December 2026 ("make that configurable, we will no longer hardcode critical decisions"): the finance manager's
   // money buttons of drawing 1 (New bill, New reconciliation, Propose new, Change settings). The job holds the rights; each is also a
   // hospital setting, shipped ON as drawn. At 0 the server refuses a finance manager (marker m19:finance_manager) even holding the right.
   SettingSpec.number("finance_manager_may_create_bill","The finance manager may record a supplier bill (New bill)",
    "Le responsable financier peut enregistrer une facture fournisseur (Nouvelle facture)",1,0,1),
   SettingSpec.number("finance_manager_may_reconcile","The finance manager may start and close a bank reconciliation",
    "Le responsable financier peut ouvrir et clôturer un rapprochement bancaire",1,0,1),
   SettingSpec.number("finance_manager_may_propose_price","The finance manager may propose a new price-list or billing setup entry (Propose new)",
    "Le responsable financier peut proposer une nouvelle entrée de tarif ou de paramétrage (Proposer)",1,0,1),
   SettingSpec.number("finance_manager_may_change_settings","The finance manager may change the billing settings (Change settings)",
    "Le responsable financier peut modifier les paramètres de facturation (Modifier les paramètres)",1,0,1),
   SettingSpec.number(CASHIER_SETTINGS,"A cashier may change the billing settings (Change settings)",
    "Un caissier peut modifier les paramètres de facturation (Modifier les paramètres)",0,0,1),
   // An unpaid inpatient's discharge waits for the cashier (DischargeClearance, V1325; owner decision, 22 December 2026). Whether it waits at all is the
   // ward's rule discharge.payment_before_bed_release (clinical-core V1231).
   SettingSpec.codes("discharge_release_jobs","Jobs that may let a patient who cannot pay leave","Postes pouvant laisser sortir un patient qui ne peut pas payer",48,Set.of(),
    "JOB_HOSPITAL_DIRECTOR","Hospital director","Directeur de l'hôpital","JOB_FINANCE_MANAGER","Finance manager","Responsable financier"),
   // Nobody who may release an unpaid patient is on duty at night: during these hours the ward does it, with a reason that is kept. The debt stays owed.
   SettingSpec.number("discharge_night_release","At night the ward may let an unpaid patient leave, with a written reason; the debt stays owed",
    "La nuit, le service peut laisser sortir un patient qui n'a pas payé, avec un motif écrit ; la somme reste due",1,0,1),
   SettingSpec.number("discharge_night_release_from_hour","From this hour the ward may let an unpaid patient leave, with a written reason (facility time; the same hour in both settings = never)",
    "À partir de cette heure, le service peut laisser sortir un patient qui n'a pas payé, avec un motif écrit (heure de l'établissement ; la même heure aux deux paramètres = jamais)",20,0,23),
   SettingSpec.number("discharge_night_release_until_hour","Until this hour the ward may let an unpaid patient leave, with a written reason (facility time)",
    "Jusqu'à cette heure, le service peut laisser sortir un patient qui n'a pas payé, avec un motif écrit (heure de l'établissement)",7,0,23),
   SettingSpec.number("finance_lists_night_releases","Finance and billing see the list of patients who left unpaid at night",
    "Les finances et la facturation voient la liste des patients sortis la nuit sans payer",1,0,1),
   SettingSpec.number("discharge_waits_for_unpriced_services","The bed of a patient who leaves waits while services of the stay have no price yet",
    "Le lit d'un patient sortant attend tant que des prestations du séjour n'ont pas de prix",1,0,1),
   SettingSpec.number("discharge_accepts_unverified_transfer","A transfer or mobile payment recorded by the cashier ends the wait at discharge before a second person has checked it",
    "Un virement ou paiement mobile enregistré par le caissier met fin à l'attente de sortie avant le contrôle d'une seconde personne",1,0,1),
   SettingSpec.number("bed_day_minimum_one","Charge one bed day for a stay that ends before the first census",
    "Facturer une journée pour un séjour terminé avant le premier comptage",1,0,1),
   // Medicines are charged at pharmacy dispense (shipped). A hospital that charges at the bedside instead turns eMAR dose billing on, and maps
   // only one of the two, so a medicine is never charged twice.
   SettingSpec.number("emar_dose_billing","Charge each medicine dose given on the ward (eMAR) (if not, medicines are charged at pharmacy dispense)",
    "Facturer chaque dose administrée dans le service (eMAR) (sinon, les médicaments sont facturés à la délivrance)",0,0,1),
   // Which recorded ward rounds are a billable visit. Ships with the physician round; nursing safety rounds are not billed unless the hospital adds them.
   SettingSpec.codes("billable_ward_round_types","Ward round types that are charged as a visit","Types de visites de service facturées",20,Set.of(),
    "PHYSICIAN_ROUND","Physician round","Visite médicale"),
   // Drawn cashier "Discount": the coded reason chosen with what supports it (Social case, Hospital staff, Billing error, Other, as drawn).
   SettingSpec.codes("discount_reasons","Reasons offered for a discount","Motifs proposés pour une remise",24,Set.of("OTHER"),
    "SOCIAL_CASE","Social case","Cas social","HOSPITAL_STAFF","Hospital staff","Personnel de l'hôpital","BILLING_ERROR","Billing error","Erreur de facturation","OTHER","Other","Autre"),
   // Drawn "Credit or exemption": no limit and no end date are asked; the balance and the default number of days are sent. 1 asks both.
   SettingSpec.number("coverage_ask_limit_and_end_date","Ask for a limit and an end date when credit or exemption is requested at the cashier desk",
    "Demander un plafond et une date de fin pour un crédit ou une exonération à la caisse",0,0,1),
   SettingSpec.number("coverage_default_days","Days a credit or exemption asked at the cashier desk stays valid when no end date is asked",
    "Jours de validité d'un crédit ou d'une exonération demandé à la caisse sans date de fin",30,1,366),
   SettingSpec.number("shift_show_move_money","Show Move money on My shift as well as in the ledger",
    "Afficher Virement interne sur Mon poste en plus du grand livre",0,0,1),
   // Drawn "Move money" fee: the ledger account (SYSCOHADA 631 "Frais bancaires" ships) that takes a bank or mobile-money fee charged on a transfer.
   SettingSpec.number("bank_charges_account","Ledger account number that takes bank and mobile-money fees on a transfer",
    "Numéro du compte qui reçoit les frais bancaires et de mobile money d'un transfert",631,1,99_999_999),
   // Official SYSCOHADA (revised 2017) lines of the Bilan; account prefixes in brackets. A* and B* assets, C* and D* equity and debts.
   SettingSpec.codes("syscohada_balance_sheet_lines","SYSCOHADA balance sheet lines and their account prefixes","Lignes du bilan SYSCOHADA et leurs préfixes de comptes",4,Set.of("CJ"),
    "AD","Intangible assets [21]","Immobilisations incorporelles [21]",
    "AI","Tangible assets [22,23,24]","Immobilisations corporelles [22,23,24]",
    "AQ","Financial assets [26,27]","Immobilisations financières [26,27]",
    "BA","Non-operating current assets [485,488]","Actif circulant HAO [485,488]",
    "BB","Stocks and work in progress [31,32,33,34,35,36,37,38]","Stocks et encours [31,32,33,34,35,36,37,38]",
    "BH","Advances paid to suppliers [409]","Fournisseurs, avances versées [409]",
    "BI","Customers [41]","Clients [41]",
    "BJ","Other receivables [42,43,44,45,46,47]","Autres créances [42,43,44,45,46,47]",
    "BQ","Short-term investments [50]","Titres de placement [50]",
    "BR","Items to collect [51]","Valeurs à encaisser [51]",
    "BS","Banks, postal accounts, cash [52,53,54,55,56,57,58]","Banques, chèques postaux, caisse [52,53,54,55,56,57,58]",
    "CA","Capital [101,102,103,104]","Capital [101,102,103,104]",
    "CD","Premiums and reserves [105,106,11]","Primes et réserves [105,106,11]",
    "CJ","Net result [13]","Résultat net de l'exercice [13]",
    "CL","Investment grants [14]","Subventions d'investissement [14]",
    "CM","Regulated provisions [15]","Provisions réglementées [15]",
    "DA","Loans and financial debts [16,17,18,19]","Emprunts et dettes financières [16,17,18,19]",
    "DH","Non-operating current debts [481,482,484]","Dettes circulantes HAO [481,482,484]",
    "DI","Advances received from customers [419]","Clients, avances reçues [419]",
    "DJ","Suppliers [40]","Fournisseurs d'exploitation [40]",
    "DK","Tax and social debts [42,43,44]","Dettes fiscales et sociales [42,43,44]",
    "DM","Other debts [45,46,47]","Autres dettes [45,46,47]",
    "DR","Bank overdrafts [52,56]","Banques, crédits de trésorerie [52,56]"),
   // Official SYSCOHADA lines of the Compte de résultat; T* income, R* charges.
   SettingSpec.codes("syscohada_income_statement_lines","SYSCOHADA income statement lines and their account prefixes","Lignes du compte de résultat SYSCOHADA et leurs préfixes de comptes",4,Set.of(),
    "TA","Sales of goods [701]","Ventes de marchandises [701]",
    "RA","Purchases of goods [601]","Achats de marchandises [601]",
    "TB","Sales of products [702,703,704]","Ventes de produits fabriqués [702,703,704]",
    "TC","Services sold [705,706]","Travaux, services vendus [705,706]",
    "TD","Ancillary income [707]","Produits accessoires [707]",
    "TG","Operating grants [71]","Subventions d'exploitation [71]",
    "TF","Capitalised production [72,73]","Production immobilisée et stockée [72,73]",
    "TH","Other income [75]","Autres produits [75]",
    "RC","Purchases of raw materials [602]","Achats de matières premières [602]",
    "RE","Other purchases [603,604,605,608]","Autres achats [603,604,605,608]",
    "RG","Transport [61]","Transports [61]",
    "RH","External services [62,63]","Services extérieurs [62,63]",
    "RI","Taxes and duties [64]","Impôts et taxes [64]",
    "RJ","Other charges [65]","Autres charges [65]",
    "RK","Staff costs [66]","Charges de personnel [66]",
    "TJ","Reversals of depreciation [79]","Reprises d'amortissements et provisions [79]",
    "RL","Depreciation and provisions [68,69]","Dotations aux amortissements et provisions [68,69]",
    "TK","Financial income [77,78]","Revenus financiers [77,78]",
    "RM","Financial charges [67]","Frais financiers [67]",
    "TN","Non-operating income [82,84,86,88]","Produits HAO [82,84,86,88]",
    "RO","Non-operating charges [81,83,85]","Charges HAO [81,83,85]",
    "RQ","Workers' profit share [87]","Participation des travailleurs [87]",
    "RS","Income tax [89]","Impôts sur le résultat [89]")));
  m.put("M21",List.of(
   // Who takes the large decisions: the hospital picks the jobs (DecisionJobs, V1940).
   SettingSpec.text(DecisionJobs.PURCHASE,"Jobs that approve purchase requests","Postes qui approuvent les demandes d’achat",DecisionJobs.SHIPPED,170,DecisionJobs.PURCHASE_FORM),
   // Who may raise a purchase requisition: the hospital picks the jobs (StockApprovers).
   SettingSpec.text("stock_requisition_jobs","Jobs that may raise a purchase requisition (STORES_MANAGER, PROCUREMENT_OFFICER, PHARMACY_TECHNICIAN, separated by commas)",
    "Postes pouvant établir une demande d'achat (STORES_MANAGER, PROCUREMENT_OFFICER, PHARMACY_TECHNICIAN, séparés par des virgules)",
    StockApprovers.BUYERS_SHIPPED,80,StockApprovers.BUYERS_FORM),
   // Who confirms the papers of a delivery and its invoice (V1399, RecordsOfficeProof). Off: the person who holds the right to the step.
   SettingSpec.number("delivery_proof_by_records_office","The records office confirms the delivery papers and the invoice before a purchase moves on (if not, the person who receives or matches does)","Le bureau des documents confirme le bon de livraison et la facture avant la suite d'un achat (sinon, la personne qui réceptionne ou rapproche le fait)",0,0,1),
   // Supplier payments (V1327): the usual three-way match before a payment is recorded, by someone who neither asked for nor received the goods.
   SettingSpec.number("supplier_payment_needs_match","A supplier is paid only after order, delivery and invoice are matched",
    "Un fournisseur n'est payé qu'après le rapprochement de la commande, de la livraison et de la facture",1,0,1),
   // Match and payment of a supplier's invoice (V1741). Shipped 1; changed by two people (TWO_PERSON_KEYS).
   SettingSpec.number("supplier_invoice_needs_second_person","A supplier's invoice is matched and paid by other people than those who asked for the goods or recorded the invoice (if not, the same person may)",
    "La facture d'un fournisseur est rapprochée et payée par d'autres personnes que celles qui ont demandé les marchandises ou saisi la facture (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("supplier_payment_separate_people","The person who asked for or received the goods does not record the payment",
    "La personne qui a demandé ou reçu les marchandises n'enregistre pas le paiement",1,0,1),
   SettingSpec.codes("return_reasons","Reasons for a return to supplier","Motifs de retour au fournisseur",16,Set.of("OTHER"),
    "DAMAGED","Damaged","Endommagé","WRONG_ITEM","Wrong item","Article erroné","EXCESS","Excess","Excédent","QUALITY","Quality","Qualité","OTHER","Other","Autre"),
   SettingSpec.codes("supplier_document_kinds","Supplier document types","Types de documents fournisseur",24,Set.of("REGISTRATION"),
    "REGISTRATION","Registration","Immatriculation","TAX","Tax","Fiscalité","QUALIFICATION","Qualification","Qualification",
    "INSURANCE","Insurance","Assurance","CONTACT","Contact","Contact","OTHER","Other","Autre"),
   // Three-way match tolerance (drawn stock office: order, goods received and invoice must agree within this percent).
   SettingSpec.number("match_tolerance_percent","Three-way match tolerance (percent of the order value)","Tolérance du rapprochement à trois (pour cent de la commande)",2,0,50),
   // Refused goods can be delivered again on the same order (V1953; PostgreSQL reads it too). They are never paid: one invoice, matched with what was accepted.
   SettingSpec.number("replacement_of_rejected_goods_allowed","Refused goods may be delivered again on the same order (if not, every delivered piece counts, refused or not)",
    "Les marchandises refusées peuvent être livrées de nouveau sur la même commande (sinon, chaque pièce livrée compte, refusée ou non)",1,0,1),
   // Supplier delivery performance (drawn stock office reports): a delivery counts as on time when its first goods receipt is no later than
   // the due delivery date recorded on the order plus this many days of grace.
   // Supplier contract state (drawn Contract filter, 2026-12-19): a valid contract ending within this many days is "ending soon".
   SettingSpec.number("contract_ending_soon_days","Days before a supplier contract ends when it is listed as ending soon","Jours avant la fin d'un contrat fournisseur où il est signalé comme bientôt échu",60,0,365),
   SettingSpec.number("delivery_on_time_grace_days","Days after the due delivery date that a delivery still counts as on time","Jours après la date de livraison prévue pendant lesquels une livraison compte encore à temps",0,0,60),
   // Drawn procurement forms (V980): approvals are made by a second person unless the hospital allows one person (stamped on each row).
   // Off until a hospital keeps budgets: an order then goes out without one and is marked so. A budget that exists is always respected.
   SettingSpec.number("order_needs_budget","An order needs a budget of the department that pays (if not, without a budget the order goes out and is marked)",
    "Une commande exige un budget du service qui paie (sinon, sans budget la commande part et est signalée)",0,0,1),
   SettingSpec.number("procurement_forms_single_person_allowed","One person may record and approve the same procurement form (if not, a second person approves)",
    "Une même personne peut saisir et approuver le même formulaire d'achat (sinon, une seconde personne approuve)",0,0,1),
   SettingSpec.number("supplier_approval_opens_orders","Approving a supplier makes it available for orders (if not, a separate qualification proof is also needed)","L'approbation d'un fournisseur l'ouvre aux commandes (sinon, une preuve de qualification distincte est aussi nécessaire)",1,0,1),
   SettingSpec.number("supplier_approval_needs_valid_documents","Refuse to approve a supplier whose documents have expired","Refuser d'approuver un fournisseur dont les documents sont expirés",1,0,1),
   SettingSpec.number("supplier_change_confirmation","A change to a supplier's details waits for a second person's confirmation",
    "Une modification des coordonnées d'un fournisseur attend la confirmation d'une seconde personne",1,0,1),
   // Shipped 1, as the service always asked (SecondPerson, V1725 to V1727, V1730, V1731); PostgreSQL reads the same values.
   SettingSpec.number("purchasing_rules_need_second_person","The purchasing lists and the buying policy are put in force by another person than the one who proposed them (if not, the same person may)",
    "Les listes d'achat et la politique d'achat sont mises en vigueur par une autre personne que celle qui les a proposées (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("requisition_approval_needs_second_person","A purchase request is approved or refused by another person than the one who asked (if not, the same person may)",
    "Une demande d'achat est approuvée ou refusée par une autre personne que celle qui l'a faite (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("two_signatures_need_second_person","The two signatures of a large purchase are given by two people (if not, one person may give both)",
    "Les deux signatures d'un achat important sont données par deux personnes (sinon, une seule personne peut donner les deux)",1,0,1),
   SettingSpec.number("supplier_approval_needs_second_person","A supplier, or a change to it, is approved by another person than the one who recorded it (if not, the same person may)",
    "Un fournisseur, ou sa modification, est approuvé par une autre personne que celle qui l'a enregistré (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("receipt_needs_second_person","Goods are received into stock by another person than the one who asked for or ordered them (if not, the same person may)",
    "Les marchandises sont reçues en stock par une autre personne que celle qui les a demandées ou commandées (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("quotation_validity_days","Days a quotation entered on the comparison stays valid","Jours de validité d'un devis saisi dans la comparaison",30,1,365),
   // Two signatures (V1020): off by default (0, one approval is enough). A hospital that switches it on sets an amount (smallest currency
   // unit); a requisition above it needs a first signature by a second person. The value is stamped on each approval row and the database checks it.
   SettingSpec.number("two_signatures_above_minor","Purchases above this amount need two signatures (smallest currency unit; 0 = off, one approval)",
    "Les achats au-delà de ce montant exigent deux signatures (plus petite unité monétaire ; 0 = désactivé, une seule approbation)",0,0,1_000_000_000_000L)));
  m.put("M22",List.of(
   // Who takes the decisions: the hospital picks the jobs (DecisionJobs, V1941).
   SettingSpec.text(DecisionJobs.STOCK_REQUEST,"Jobs that approve stock requests","Postes qui approuvent les demandes de stock",DecisionJobs.SHIPPED,170,DecisionJobs.STOCK_REQUEST_FORM),
   // Who may decide in the stores and who closes the month: the hospital picks among its leaders (StockApprovers).
   SettingSpec.text("stock_decision_approvers","Leaders who may decide on stock: adjustments, counts, donations, loans, returned goods, disposals, recalls and goods held on arrival (STORES_MANAGER, FINANCE_MANAGER, HOSPITAL_DIRECTOR, ADMINISTRATOR, separated by commas)",
    "Responsables pouvant décider du stock : ajustements, inventaires, dons, prêts, retours, destructions, rappels et marchandises retenues à l'arrivée (STORES_MANAGER, FINANCE_MANAGER, HOSPITAL_DIRECTOR, ADMINISTRATOR, séparés par des virgules)",
    StockApprovers.LEADERS_SHIPPED,80,StockApprovers.LEADERS_FORM),
   SettingSpec.text("stock_month_approvers","Leaders who may close and sign the month of the stores (STORES_MANAGER, FINANCE_MANAGER, HOSPITAL_DIRECTOR, ADMINISTRATOR, separated by commas)",
    "Responsables pouvant clôturer et signer le mois du magasin (STORES_MANAGER, FINANCE_MANAGER, HOSPITAL_DIRECTOR, ADMINISTRATOR, séparés par des virgules)",
    StockApprovers.LEADERS_SHIPPED,80,StockApprovers.LEADERS_FORM),
   SettingSpec.number("expiry_warning_days","Days before expiry when a lot is listed as expiring","Jours avant péremption où un lot est signalé",30,0,3650),
   // The bands of the Expiry tab of the stock reports (StockOfficeReadsService.expiryReport): 30, 90, 180 gives up to 30 days, 31 to 90, 91 to 180.
   SettingSpec.wholeNumbers("expiry_report_days","Upper limits, in days before expiry, of the bands of the expiry report",
    "Limites supérieures, en jours avant péremption, des tranches du rapport de péremption",List.of(30,90,180),1,3650),
   SettingSpec.codes("adjustment_reasons","Stock adjustment reasons","Motifs d'ajustement de stock",24,Set.of("COUNT_VARIANCE"),
    "DAMAGED","Damaged","Endommagé","EXPIRED_WRITE_OFF","Expired write-off","Sortie pour péremption","LOST","Lost","Perdu","FOUND","Found","Retrouvé",
    "DATA_CORRECTION","Data correction","Correction de données","COUNT_VARIANCE","Count variance","Écart de comptage"),
   // Cold chain (WHO TRS 1025 Annex 7): refrigerated 2-8 °C, frozen -20 °C or colder; each hospital confirms its units.
   SettingSpec.number("cold_chain_min_celsius","Cold room lowest permitted temperature (°C)","Température la plus basse admise en chambre froide (°C)",2,-10,10),
   SettingSpec.number("cold_chain_max_celsius","Cold room highest permitted temperature (°C)","Température la plus haute admise en chambre froide (°C)",8,0,15),
   SettingSpec.number("cold_chain_freezer_celsius","Freezer must be at or below this temperature (°C)","Le congélateur doit être à cette température ou en dessous (°C)",-20,-40,0),
   SettingSpec.number("donation_min_shelf_life_days","Minimum shelf life left when a donation is accepted (days)","Durée de vie restante minimale pour accepter un don (jours)",365,0,3650),
   // Receiving (drawn stock office): goods go to intake quarantine until inspected when the hospital keeps the check;
   // short-dated deliveries inside the minimum shelf life need a reason and a second person's approval.
   SettingSpec.number("receipt_quarantine_on_receipt","Received goods wait in intake quarantine until inspected (if not, accepted lots go straight to their bin)","Les marchandises reçues attendent en quarantaine d'entrée jusqu'à inspection",1,0,1),
   SettingSpec.number("receipt_min_shelf_life_days","Minimum shelf life left a delivery may arrive with without a reason and a second approval (days)","Durée de vie restante minimale à la livraison sans motif ni seconde approbation (jours)",90,0,3650),
   // Who accepts such a delivery (ShortDatedDelivery). Stamped on the receipt line; PostgreSQL checks the same rule (V1460).
   SettingSpec.choice("short_dated_acceptance","Who accepts a delivery that expires soon","Qui accepte une livraison qui périme bientôt",
    ShortDatedDelivery.NAMED,ShortDatedDelivery.NAMED,ShortDatedDelivery.CONFIRMS,ShortDatedDelivery.ALONE),
   // Cycle counting (drawn stock office): how often each ABC class is counted, and the variance that orders a recount.
   SettingSpec.number("count_frequency_a_days","Count A-class items at least every this many days","Compter les articles de classe A au moins tous les 30 jours par défaut",30,1,366),
   SettingSpec.number("count_frequency_b_days","Count B-class items at least every this many days","Compter les articles de classe B au moins tous les 90 jours par défaut",90,1,366),
   SettingSpec.number("count_frequency_c_days","Count C-class items at least every this many days","Compter les articles de classe C au moins tous les 180 jours par défaut",180,1,730),
   SettingSpec.number("recount_variance_percent","Count variance (percent) above which a recount is suggested","Écart de comptage (pour cent) au-delà duquel un recomptage est conseillé",2,0,100),
    // Department stock requests (drawn stock office rules): whether the head of department approves a
    // request before the stock office sees it, whether the stock office approves it at all, and whether
    // the person who issued the stock may also confirm its receipt. Stamped on each request at submit.
    SettingSpec.number("request_head_approval_required","Department head approves a stock request before the stock office sees it",
     "Le chef de service approuve une demande de stock avant le magasin",0,0,1),
    // Off until a hospital decides: with it on and no stores supervisor named yet, nobody could serve a department. A saved choice is kept.
    SettingSpec.number("request_office_approval_required","Stock office approves a department stock request before picking (if not, a submitted request goes straight to picking)",
     "Le magasin approuve une demande de stock avant la préparation (sinon, la demande part directement en préparation)",0,0,1),
    // Who may ask for a unit without being added by hand: the people HR recorded in that department (StockRequestService.followDepartment).
    SettingSpec.number("request_unit_from_department","A person's department in the staff register gives them its stock request unit (if not, the stock office adds each person)",
     "Le service inscrit au dossier du personnel donne à la personne son unité demandeuse de stock (sinon, le magasin ajoute chaque personne)",1,0,1),
    // The stores request unit the Reception "Stock requests" page asks from (2026-12-20, AGENTS §4: never hardcoded). One code, the
    // first entry; the drawn department RECEPTION ships as the default. V1276 checks in PostgreSQL that the code is a request unit.
    SettingSpec.codes("reception_stock_unit","Stock request unit used by the Reception page (one code)","Service demandeur de stock utilisé par la page Accueil (un code)",32,Set.of(),
     "RECEPTION","Reception","Accueil"),
    // Units that may ask the stores for medicines (5-pharmacy.html draws the pharmacy only); V1289 reads the same row.
    SettingSpec.codes("medicine_request_units","Departments that may request medicines from the stores","Services pouvant demander des médicaments au magasin",32,Set.of(),
     "PHARMACY","Pharmacy","Pharmacie"),
    // Department stock and the doses given on the wards (owner, 28 December 2026; V1851 reads the first two in PostgreSQL).
    SettingSpec.number("every_department_requests_medicines","Every department may request medicines from the stores (if not, only the departments named in the list)",
     "Chaque service peut demander des médicaments au magasin (sinon, seulement les services nommés dans la liste)",1,0,1),
    SettingSpec.number("department_stock_dose_below_zero","A dose given may take the stock of the department below zero (if not, the stock stops at zero); the article is marked to count either way",
     "Une dose administrée peut faire passer le stock du service sous zéro (sinon, le stock s'arrête à zéro) ; l'article est marqué à compter dans les deux cas",1,0,1),
    SettingSpec.text("ward_stock_units","Department that holds the stock of a ward, where their names differ (WARD=DEPARTMENT, comma separated; empty = by name)",
     "Service qui tient le stock d'une unité de soins, quand leurs noms diffèrent (UNITE=SERVICE, séparés par des virgules ; vide = selon le nom)","",6600,DepartmentStockService.WARD_UNITS_FORM),
    // A part written on a work order asks the stores for it (V1955); the department the stores give it to is one code, the first entry.
    SettingSpec.number(StockRequestService.PART_ASKS,"A part written on a repair makes a request to the stores (if not, the stores are not told)",
     "Une pièce inscrite sur une réparation crée une demande au magasin (sinon, le magasin n'est pas informé)",1,0,1),
    SettingSpec.codes(StockRequestService.PART_UNIT,"Department that receives the parts of repairs from the stores (one code)","Service qui reçoit du magasin les pièces des réparations (un code)",32,Set.of(),
     "MAINTENANCE","Maintenance","Maintenance"),
    // A medicine a department receives or sends back is told to the pharmacy (2 January 2027; pharmacy V1588).
    SettingSpec.number(MedicineSupplyRelay.TELL,"A medicine a department receives lowers the stock of the pharmacy, and one it sends back raises it (if not, the pharmacy is not told)",
     "Un médicament reçu par un service diminue le stock de la pharmacie, et un médicament renvoyé l'augmente (sinon, la pharmacie n'est pas informée)",1,0,1),
    SettingSpec.number(MedicineSupplyRelay.TO_QUARANTINE,"A medicine a department sends back goes to the quarantine place of the pharmacy (if not, it waits until a pharmacist counts it)",
     "Un médicament renvoyé par un service va en quarantaine à la pharmacie (sinon, il attend qu'un pharmacien le compte)",1,0,1),
    SettingSpec.codes(MedicineSupplyRelay.PHARMACY_UNITS,"Departments that are the pharmacy itself: what they receive from the stores never lowers the stock of the pharmacy",
     "Services qui sont la pharmacie elle-même : ce qu'ils reçoivent du magasin ne diminue jamais le stock de la pharmacie",32,Set.of(),"PHARMACY","Pharmacy","Pharmacie"),
    // Opening stock from Excel (owner, 28 December 2026; V1870 reads the first two in PostgreSQL).
    SettingSpec.number(OpeningStockService.SECOND_PERSON,"An opening stock file is applied by another person than the one who sent it in (if not, the same person may)",
     "Un fichier de stock d'ouverture est appliqué par une autre personne que celle qui l'a envoyé (sinon, la même personne le peut)",1,0,1),
    SettingSpec.text(OpeningStockService.APPROVERS,"Leaders who may apply an opening stock file (STORES_MANAGER, FINANCE_MANAGER, HOSPITAL_DIRECTOR, ADMINISTRATOR, separated by commas)",
     "Responsables pouvant appliquer un fichier de stock d'ouverture (STORES_MANAGER, FINANCE_MANAGER, HOSPITAL_DIRECTOR, ADMINISTRATOR, séparés par des virgules)",
     OpeningStockService.APPROVERS_SHIPPED,80,OpeningStockService.APPROVERS_FORM),
    SettingSpec.number(OpeningStockService.MAX_ROWS,"Most lines in one opening stock file","Nombre maximal de lignes dans un fichier de stock d'ouverture",5000,1,20000),
    SettingSpec.number(OpeningStockService.MAX_KB,"Largest opening stock file, in kilobytes","Taille maximale d'un fichier de stock d'ouverture, en kilo-octets",2048,64,8192),
    SettingSpec.number(OpeningStockService.EXPIRED_ALLOWED,"An opening stock file may hold batches that have already expired (if not, such a line is refused)",
     "Un fichier de stock d'ouverture peut contenir des lots déjà périmés (sinon, une telle ligne est refusée)",0,0,1),
    SettingSpec.number(OpeningStockService.SAME_LINE_ONCE,"An opening stock file may not load again an item, batch and location that an earlier file loaded (if not, the quantity is added)",
     "Un fichier de stock d'ouverture ne peut pas charger de nouveau un article, un lot et un emplacement déjà chargés par un fichier précédent (sinon, la quantité s'ajoute)",1,0,1),
    SettingSpec.number(OpeningStockService.NEW_LOCATION,"An opening stock file may name a location the stores do not know yet (if not, such a line is refused)",
     "Un fichier de stock d'ouverture peut nommer un emplacement que le magasin ne connaît pas encore (sinon, une telle ligne est refusée)",0,0,1),
    SettingSpec.text(OpeningStockService.CURRENCY,"Currency of the unit costs in an opening stock file (three capital letters)",
     "Devise des coûts unitaires d'un fichier de stock d'ouverture (trois lettres majuscules)","XAF",3,OpeningStockService.CURRENCY_FORM),
    // Shipped 1, as the service always asked (V1662, V1663); PostgreSQL reads the same values.
    SettingSpec.number("adjustment_needs_second_person","A stock adjustment is decided by another person than the one who asked for it or counted (if not, the same person may)",
     "Un ajustement de stock est décidé par une autre personne que celle qui l'a demandé ou qui a compté (sinon, la même personne peut le faire)",1,0,1),
    // The same for the other steps of the stores (SecondPerson, V1720 to V1724, V1728, V1729).
    SettingSpec.number("stock_count_needs_second_person","A stock count is checked and signed by another person than the one who counted (if not, the same person may)",
     "Un inventaire est vérifié et signé par une autre personne que celle qui a compté (sinon, la même personne peut le faire)",1,0,1),
    SettingSpec.number("stock_exit_needs_second_person","A donation, a loan or a disposal is decided by another person than the one who recorded it (if not, the same person may)",
     "Un don, un prêt ou une destruction est décidé par une autre personne que celle qui l'a enregistré (sinon, la même personne peut le faire)",1,0,1),
    SettingSpec.number("stock_hold_needs_second_person","A recall, a quarantine, a quality complaint or a count freeze is closed by another person than the one who opened it (if not, the same person may)",
     "Un rappel, une quarantaine, une réclamation de qualité ou un gel d'inventaire est clôturé par une autre personne que celle qui l'a ouvert (sinon, la même personne peut le faire)",1,0,1),
    SettingSpec.number("stock_excursion_needs_second_person","After a temperature out of range, a batch is decided on and released by another person than the one who held it (if not, the same person may)",
     "Après un écart de température, un lot est décidé et libéré par une autre personne que celle qui l'a bloqué (sinon, la même personne peut le faire)",1,0,1),
    SettingSpec.number("stock_month_needs_second_person","A closed month of the stores is signed by another person than the one who closed it (if not, the same person may)",
     "Un mois clôturé du magasin est signé par une autre personne que celle qui l'a clôturé (sinon, la même personne peut le faire)",1,0,1),
    SettingSpec.number("stock_check_needs_second_person","Goods held on arrival and returned goods are released by another person than the one who received or inspected them (if not, the same person may)",
     "Les marchandises retenues à l'arrivée et les retours sont libérés par une autre personne que celle qui les a reçus ou contrôlés (sinon, la même personne peut le faire)",1,0,1),
    SettingSpec.number("stock_request_needs_second_person","A department's stock request is decided by another person than the one who asked (if not, the same person may)",
     "La demande de stock d'un service est décidée par une autre personne que celle qui l'a faite (sinon, la même personne peut le faire)",1,0,1),
    SettingSpec.number("medicine_request_needs_second_person","A pharmacy request to the stores is answered by another person than the one who asked (if not, the same person may)",
     "Une demande de la pharmacie au magasin reçoit la réponse d'une autre personne que le demandeur (sinon, la même personne peut le faire)",1,0,1),
    SettingSpec.number("request_receipt_by_other_required","The person who issued stock cannot confirm its receipt",
     "La personne qui a servi le stock ne peut pas confirmer sa réception",1,0,1),
    // Owner decision 21 Dec 2026: laboratory staff may request stock (drawn default on); StockRequestService refuses a LABORATORY request when 0.
    // Blocks of the stock office pages that the drawing does not have. The pages read these keys already; until now the service did not know them, so
    // a change was refused. The defaults are what the pages ship (StockOfficeShared.STOCK_DISPLAY).
    SettingSpec.number("stock_show_other_screen_links","Stock pages show the link to the earlier screen where the same work can be done",
     "Les pages du magasin montrent le lien vers l'écran antérieur où le même travail se fait",0,0,1),
    SettingSpec.number("stock_show_count_freeze","Stock counts page shows the freeze of stock movements during a count",
     "La page Inventaires montre le gel des mouvements pendant un inventaire",1,0,1),
    SettingSpec.number("stock_show_count_plan","Stock counts page shows the cycle count plan by ABC and VEN class",
     "La page Inventaires montre le plan d'inventaire tournant par classe ABC et VEN",0,0,1),
    SettingSpec.number("stock_show_batch_quick_actions","Batches and expiry shows Use first and Dispose on each batch row",
     "Lots et péremption montre À utiliser en premier et Détruire sur chaque lot",0,0,1),
    SettingSpec.number("stock_show_expiry_windows","Batches and expiry shows the number of batches expiring within 30, 90 and 180 days",
     "Lots et péremption montre le nombre de lots qui périment sous 30, 90 et 180 jours",0,0,1),
    SettingSpec.number("stock_show_send_to_finance","Stock ledger shows Send to finance, which posts the closed month's stores journal",
     "Le registre des stocks montre Envoyer à la comptabilité, qui transmet le journal du mois clôturé",0,0,1),
    // The key was "m22.laboratory.mayRequestStock": the table takes only small letters, digits and underscores (V200), so it could never be saved.
    SettingSpec.number("laboratory_may_request_stock","Laboratory staff may raise stock requests",
     "Le personnel du laboratoire peut faire des demandes de stock",1,0,1),
    // Stores journal posted to finance (StockOfficeCommandsService, V661). Account numbers ship with the SYSCOHADA (revised 2017) chart used in
    // Cameroon; the hospital's accountant confirms them at installation. The journal of a month is posted once, only after the period is closed.
    SettingSpec.number("stores_journal_inventory_account","Stores journal: stock account (SYSCOHADA 32, other supplies)","Journal du magasin : compte de stock (SYSCOHADA 32, autres approvisionnements)",32,1,99_999_999),
    SettingSpec.number("stores_journal_received_not_invoiced_account","Stores journal: goods received not yet invoiced (SYSCOHADA 4081)","Journal du magasin : fournisseurs, factures non parvenues (SYSCOHADA 4081)",4081,1,99_999_999),
    SettingSpec.number("stores_journal_consumption_account","Stores journal: consumption by departments (SYSCOHADA 6033, change in stock of other supplies)","Journal du magasin : consommation des services (SYSCOHADA 6033, variation des stocks d'autres approvisionnements)",6033,1,99_999_999),
    SettingSpec.number("stores_journal_write_off_account","Stores journal: stock written off, disposed of or lost (SYSCOHADA 6588)","Journal du magasin : stock sorti, détruit ou perdu (SYSCOHADA 6588)",6588,1,99_999_999),
    SettingSpec.number("stores_journal_adjustment_gain_account","Stores journal: stock found on count (SYSCOHADA 7588)","Journal du magasin : stock retrouvé à l'inventaire (SYSCOHADA 7588)",7588,1,99_999_999),
    SettingSpec.number("retire_with_stock_allowed","Allow an item, store or bin to be taken out of use while stock remains (if so, what remains is used up, returned or written off; if not, it must be at zero first)","Permettre de retirer un article, un magasin ou un casier alors qu'il reste du stock (si oui, le reste est épuisé, retourné ou sorti ; sinon, il doit être à zéro)",0,0,1),
    SettingSpec.number("stores_journal_requires_signed_period","Post the stores journal only after the closed month is signed by a second person (if not, closing is enough)","N'envoyer le journal du magasin qu'après la signature du mois clôturé par une seconde personne (sinon, la clôture suffit)",1,0,1),
    // Reasons recorded against what a ward used above or below its expected consumption (drawn ward consumption page).
    SettingSpec.codes("ward_consumption_reasons","Reasons recorded for a ward's consumption variance","Motifs enregistrés pour un écart de consommation d'un service",24,Set.of(),
     "MORE_PATIENTS","More patients than usual","Plus de patients que d'habitude","WASTAGE","Wastage","Gaspillage","STOCK_KEPT_ON_WARD","Stock kept on the ward","Stock gardé dans le service",
     "RECORDING_ERROR","Recording error","Erreur d'enregistrement","OTHER","Other","Autre"),
    // Drawn stock office forms (StockOfficeFormsService, V900): counts, adjustments, urgent issues, balance checks, reconciliations and
    // destruction are signed or witnessed by a second person. A small facility may let one person do both (audited setting, stamped per row).
    SettingSpec.number("stock_forms_single_person_allowed","One person may record and sign the same stock office form (if not, a second person signs or witnesses)",
     "Une même personne peut enregistrer et signer un formulaire du magasin (sinon, une seconde personne signe ou témoigne)",0,0,1),
    // Closing a batch recall (StockOfficeService.closeRecall). As drawn, a recall is open until every department that received the batch has answered.
    SettingSpec.number("recall_answers_required_to_close","A recall is closed only after every department that received the batch has answered",
     "Un rappel n'est clôturé qu'après la réponse de chaque service ayant reçu le lot",1,0,1),
    // A recalled batch does not go back on the shelf by closing the record: it leaves by disposal or return to the supplier first.
    SettingSpec.number("recall_close_releases_stock","Closing a recall puts the stock still held back into use (if not, it must first be destroyed or returned to the supplier)",
     "La clôture d'un rappel remet en service le stock encore bloqué (sinon, il doit d'abord être détruit ou retourné au fournisseur)",0,0,1)));
  m.put("M23",List.of(
   // Who takes the decisions: the hospital picks the jobs (DecisionJobs, V1941).
   SettingSpec.text(DecisionJobs.MAINTENANCE_PLAN,"Jobs that approve maintenance plans","Postes qui approuvent les plans de maintenance",DecisionJobs.SHIPPED,170,DecisionJobs.MAINTENANCE_PLAN_FORM),
   // Who confirms the inspection of a repair (V1399, RecordsOfficeProof). Off: the person who holds the right to the step.
   SettingSpec.number("repair_proof_by_records_office","The records office confirms the inspection before a repair is finished, verified or the equipment returns to service (if not, the person who does the step does)","Le bureau des documents confirme l'inspection avant la fin ou la vérification d'une réparation ou la remise en service (sinon, la personne qui fait l'étape le fait)",0,0,1),
   // Who confirms the first inspection of new equipment (V1640, RecordsOfficeProof). Off: the technician, by the reference of the tests.
   SettingSpec.number("commissioning_proof_by_records_office","The records office confirms the inspection before new equipment is put into service (if not, the technician who records the tests does)","Le bureau des documents confirme l'inspection avant la mise en service d'un nouvel équipement (sinon, le technicien qui enregistre les essais le fait)",0,0,1),
   SettingSpec.codes("facility_categories","Facility request categories","Catégories de demande d'installation",32,Set.of(),
    "ELECTRICAL","Electrical","Électricité","PLUMBING","Plumbing","Plomberie","HVAC","Heating, ventilation and cooling","Chauffage, ventilation et climatisation",
    "MEDICAL_GAS","Medical gas","Gaz médicaux","STRUCTURAL","Structural","Bâtiment","CLEANING","Cleaning","Nettoyage","OTHER","Other","Autre"),
   SettingSpec.codes("disposal_methods","Asset disposal methods","Modes d'élimination des équipements",32,Set.of(),
    "SCRAP","Scrap","Mise au rebut","RECYCLE","Recycle","Recyclage","DONATE","Donate","Don","RETURN_TO_SUPPLIER","Return to supplier","Retour au fournisseur",
    "TRANSFER","Transfer","Transfert"),
   SettingSpec.codes("hold_reasons","Reasons for an equipment hold","Motifs de retrait d'un équipement",32,Set.of(),
    "MANUFACTURER_RECALL","Manufacturer recall","Rappel du fabricant","REGULATOR_NOTICE","Regulator notice","Avis de l'autorité",
    "INTERNAL_SAFETY_CONCERN","Internal safety concern","Problème de sécurité interne","FAILED_SAFETY_TEST","Failed safety test","Échec au test de sécurité",
    "SUSPECTED_FAULT","Suspected fault","Défaut suspecté"),
   SettingSpec.codes("service_document_kinds","Service document types","Types de documents d'intervention",24,Set.of(),
    "SUPPLIER_REPORT","Supplier report","Rapport du fournisseur","ENGINEER_CERTIFICATE","Engineer certificate","Certificat de l'ingénieur",
    "MANUFACTURER_BULLETIN","Manufacturer bulletin","Bulletin du fabricant"),
   SettingSpec.number("planner_horizon_days","Days ahead that maintenance is planned","Jours de planification de la maintenance",30,1,365),
   SettingSpec.number("planner_stale_minutes","Minutes without a planner run before it is shown as stale","Minutes sans planification avant l'état périmé",120,1,1440),
   // Who approves a plan or an interval, and who closes planned work (V1702). The verification of a repair always needs another person.
   SettingSpec.number("maintenance_plan_needs_second_person","A maintenance plan or interval is approved by another person than the one who wrote it (if not, the same person may)",
    "Un plan ou un intervalle de maintenance est approuvé par une autre personne que celle qui l'a écrit (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("planned_work_needs_second_person","Planned maintenance is closed by another person than the one who started or did the work (if not, the same person may)",
    "Une maintenance prévue est clôturée par une autre personne que celle qui a lancé ou fait le travail (sinon, la même personne peut le faire)",1,0,1),
   // These two protect patients: a change needs a reason and a second person (TWO_PERSON_KEYS). Stamped on the row by V1704.
   SettingSpec.number("safety_hold_needs_second_person","A safety hold on equipment is released by another person than the one who placed it (if not, the same person may)",
    "Un blocage de sécurité d'un équipement est levé par une autre personne que celle qui l'a posé (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("repair_check_needs_second_person","A repair is verified by another person than the one who did or opened it (if not, the same person may)",
    "Une réparation est vérifiée par une autre personne que celle qui l'a faite ou ouverte (sinon, la même personne peut le faire)",1,0,1)));
  m.put("M25",List.of(
   // Who takes the decisions: the hospital picks the jobs (DecisionJobs, V1941).
   SettingSpec.text(DecisionJobs.TRANSPORT_EXCEPTION,"Jobs that settle a problem during a trip","Postes qui règlent un problème pendant un trajet",DecisionJobs.SHIPPED,170,DecisionJobs.TRANSPORT_EXCEPTION_FORM),
   SettingSpec.number("trip_cost_needs_second_person","The cost of a trip is approved by another person than the one who recorded it (if not, the same person may)",
    "Le coût d'un trajet est approuvé par une autre personne que celle qui l'a enregistré (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("position_stale_minutes","Minutes before a vehicle position is shown as stale","Minutes avant qu'une position soit signalée périmée",15,1,1440),
   SettingSpec.number("position_max_age_minutes","Oldest vehicle position accepted from the tracker, in minutes","Âge maximal d'une position acceptée, en minutes",1440,5,1440),
   SettingSpec.codes("exception_kinds","Trip exception types","Types d'incident de trajet",24,Set.of("DELAY","CANCELLATION_REQUEST","ESCALATION"),
    "DELAY","Delay","Retard","VEHICLE_ISSUE","Vehicle issue","Problème de véhicule","CANCELLATION_REQUEST","Cancellation request","Demande d'annulation",
    "ESCALATION","Escalation","Escalade","OTHER","Other","Autre"),
   // Drawn transport registers (TransportRegisterService, V920): may one person take a second-person step (default 0 = no, four eyes).
   SettingSpec.number("register_single_person_allowed","One person may take the second-person steps of the transport registers",
    "Une seule personne peut faire les étapes à deux personnes des registres de transport",0,0,1),
   // Delays and exceptions: who escalated (or reported) an escalated delay may also resolve it, unless the hospital asks for a second person (default 0 = off). The trip screen follows it too (V1701).
   SettingSpec.number("escalated_delay_second_person","A second person resolves an escalated delay",
    "Une seconde personne résout un retard escaladé",0,0,1),
   // Drawing 17 settings: when a hospital sets this to 1, a dispatch (assign a1) needs the vehicle check reference (default 0 = off; V1270 stamps it on the step).
   SettingSpec.number("vehicle_check_before_dispatch","Vehicle check needed before dispatch",
    "Contrôle du véhicule exigé avant le départ",0,0,1),
   SettingSpec.number("refuse_unfit_vehicle","Refuse to dispatch a vehicle out of service or with an unfixed fault",
    "Refuser le départ d'un véhicule hors service ou avec une panne non réparée",1,0,1),
   SettingSpec.number("vehicle_check_valid_hours","Hours a signed vehicle check stays valid for dispatch",
    "Heures de validité d'un contrôle du véhicule signé pour le départ",24,1,168),
   // The way out of the vehicle rules for a trip nobody said is planned (V1700): the reason and the person who sent it are kept.
   SettingSpec.number("emergency_leaves_with_reason","In an emergency, a vehicle that is not fit may leave with a written reason (if not, it never leaves)",
    "En urgence, un véhicule non conforme peut partir avec un motif écrit (sinon, il ne part jamais)",1,0,1),
   // Patient consent and acceptance of the receiving hospital before a patient is handed over. Off by default: both proofs
   // can only come from an outside system, so without one nobody could hand over. Stamped on the trip and read by the database (V1329).
   SettingSpec.number("transport_handover_check","A patient is handed over only with their consent and the receiving hospital's acceptance",
    "Un patient n'est remis qu'avec son consentement et l'acceptation de l'hôpital receveur",0,0,1)));
  // M14 theatre sterilisation (M14CssdService, V538). Programmes of the hospital's sterilisers, the shelf life it gives a wrapped set after a
  // released cycle (stamped on the cycle at release) and whether a steriliser needs today's passing daily (Bowie-Dick) test before a cycle.
  // Release by a second person and a passing chemical indicator are safety rules of the database, never settings.
  m.put("M14",List.of(
   // Who takes the decisions: the hospital picks the jobs (DecisionJobs, V1941).
   SettingSpec.text(DecisionJobs.EMERGENCY_EXCEPTION,"Jobs that confirm an emergency exception in theatre","Postes qui confirment une exception d’urgence au bloc",DecisionJobs.SHIPPED,170,DecisionJobs.EMERGENCY_EXCEPTION_FORM),
   SettingSpec.codes("cssd_programmes","Steriliser programmes offered when a cycle is started","Programmes de stérilisateur proposés au lancement d'un cycle",40,Set.of(),
    "PREVAC_134","Prevacuum 134 °C","Prévide 134 °C","PREVAC_121","Prevacuum 121 °C (heat-sensitive)","Prévide 121 °C (thermosensible)",
    "GRAVITY_121","Gravity 121 °C","Gravité 121 °C"),
   SettingSpec.number("cssd_sterile_shelf_life_days","Days a wrapped set stays usable after its cycle is released","Jours pendant lesquels une boîte emballée reste utilisable après la libération de son cycle",30,1,365),
   SettingSpec.number("cssd_daily_test_required","A steriliser needs today's passing daily test before a cycle starts",
    "Un stérilisateur doit avoir réussi le test du jour avant le lancement d'un cycle",1,0,1),
   // Drawn theatre settings (13-theatre.html, V781): lists start at 07:30 (minutes after midnight, the theatre list and booking form start
   // there), a set holds 1 to 500 pieces (the database keeps 500 as its ceiling), a recorded consent is valid 30 days (common hospital practice).
   SettingSpec.number("theatre_list_start_minutes","Minutes after midnight at which theatre lists start","Minutes après minuit du début du programme opératoire",450,0,1439),
   SettingSpec.number("cssd_set_max_pieces","Most pieces an instrument set may hold","Nombre maximal de pièces d'une boîte",500,1,500),
   // Ships 1, as the service always asked (V538). 0: a hospital with one person in sterilisation can finish its loads (V1673).
   SettingSpec.number("cssd_release_needs_second_person","A steriliser load is released by another person than the one who started the cycle",
    "Une charge de stérilisateur est libérée par une autre personne que celle qui a lancé le cycle",1,0,1),
   // Ships 1 (safety default): after a failed biological test nothing starts and nothing is released until a test passes (V1991).
   SettingSpec.number("cssd_failed_biological_test_stops_steriliser","A steriliser whose last biological test failed starts no cycle and releases no load until a test passes",
    "Un stérilisateur dont le dernier test biologique a échoué ne lance aucun cycle et ne libère aucune charge avant un test réussi",1,0,1),
   // Ships 1, as the service always asked (V084). 0: with one nurse on duty, the person who hands over also receives, and the audit log says so (V1780).
   SettingSpec.number("recovery_handover_needs_second_person","The patient is received from recovery by another person than the one who hands over (if not, the same person may)",
    "Le patient est reçu à la sortie du réveil par une autre personne que celle qui le transmet (sinon, la même personne peut le faire)",1,0,1),
   // Drawn "A second person approves" (V1070): 1 = every M14 setting change is proposed and decided by another holder of m14:configure.
   // An extra approval, so off by default (owner rule: extra approvals default to OFF).
   SettingSpec.number("settings_second_person","Theatre settings change only after a second person approves",
    "Les paramètres du bloc ne changent qu'après approbation d'une seconde personne",0,0,1),
   // Drawn settings rows (V1072/V1073), industry-standard defaults: 30 minutes between two cases in a room (room turnover), Aldrete 9 of 10
   // to leave recovery, an emergency consent exception confirmed by a second person within 24 hours, and the case team roles offered.
   SettingSpec.number("theatre_turnover_minutes","Minutes kept free in a room between two cases","Minutes libres dans une salle entre deux interventions",30,0,240),
   SettingSpec.number("theatre_recovery_score_to_leave","Aldrete score (0 to 10) needed to leave recovery","Score d'Aldrete (0 à 10) nécessaire pour quitter le réveil",9,0,10),
   SettingSpec.number("theatre_consent_exception_confirm_hours","Hours within which a second person confirms an emergency consent exception",
    "Heures dans lesquelles une seconde personne confirme une exception de consentement en urgence",24,1,168),
   // V1331: an emergency goes on before the second person confirms the consent exception, and may take a room a planned case holds.
   SettingSpec.number("theatre_exception_before_confirmation","In an emergency, theatre goes on before a second person confirms the consent exception",
    "En urgence, le bloc continue avant qu'une seconde personne confirme l'exception de consentement",1,0,1),
   SettingSpec.number("theatre_emergency_may_displace","An emergency may take a theatre room that a planned operation holds",
    "Une urgence peut prendre une salle réservée à une opération programmée",1,0,1),
   // Who may schedule, start and cancel an operation besides the surgeon's job: the doctor named as its surgeon (M14Service.operates).
   SettingSpec.number("theatre_operating_doctor_runs_case","The doctor named as surgeon of an operation may schedule, start and cancel it without the surgeon's job",
    "Le médecin désigné comme chirurgien d'une opération peut la programmer, la commencer et l'annuler sans la fonction de chirurgien",1,0,1),
   SettingSpec.codes("theatre_team_roles","Roles offered when the case team is named","Rôles proposés pour l'équipe de l'intervention",40,Set.of("SCRUB_NURSE","CIRCULATING_NURSE"),
    "SCRUB_NURSE","Scrub nurse","Instrumentiste","CIRCULATING_NURSE","Circulating nurse","Circulant","ASSISTANT","Assistant","Assistant"),
   SettingSpec.number("m14_consent_valid_days","Days a recorded consent stays valid","Jours de validité d'un consentement noté",30,1,365),
   // Drawing 13 (V1315): the case team is named and the first count of every item is done before "Start the operation". Safety checks, so on
   // by default; stamped on the case at the start and repeated by the database from the stamp.
   SettingSpec.number("theatre_team_before_entry","The case team must be named before the operation starts",
    "L'équipe doit être nommée avant le début de l'intervention",1,0,1),
   SettingSpec.number("theatre_first_count_before_incision","Every count item must have a first count before the incision",
    "Chaque élément compté doit avoir un premier comptage avant l'incision",1,0,1),
   // Readiness check before theatre (identity, site, consent, sign-in list). On by default; stamped on the case and read by the database (V1328).
   SettingSpec.number("theatre_readiness_check","The readiness check must be done before a patient goes to theatre",
    "Le contrôle de préparation doit être fait avant l'entrée au bloc",1,0,1),
   // Drawing 13 gives the ward manager a theatre menu (Theatre schedule, Book a procedure, Readiness). Shown by default as drawn; a hospital
   // whose ward managers do not book theatre hides it. It only hides menu items; what the job may do is still its M14 rights.
   // Drawing 13 "Allergies checked" before a medicine is given in theatre or recovery (V1315). A safety check: on by default, stamped on the row.
   SettingSpec.number("theatre_medicine_allergy_tick","A medicine given in theatre needs the allergies-checked tick",
    "Un médicament donné au bloc exige la case allergies vérifiées",1,0,1),
   SettingSpec.choice("theatre_ward_manager_menu","Ward manager sees the theatre menu","Le responsable de service voit le menu du bloc","SHOWN","SHOWN","HIDDEN"),
   // Theatre case incidents (M14CaseRecordsService, V539): the kinds offered in "Report an incident". OTHER stays so any event can be reported.
   SettingSpec.codes("theatre_incident_kinds","Kinds of incident offered when one is reported on a theatre case","Types d'incident proposés lors d'un signalement sur une intervention",40,Set.of("OTHER"),
    "WRONG_COUNT","Wrong count","Comptage erroné","EQUIPMENT_FAILURE","Equipment failure","Panne d'équipement",
    "BURN_OR_PRESSURE_INJURY","Burn or pressure injury","Brûlure ou lésion de pression","MEDICINE_ERROR","Medicine error","Erreur médicamenteuse",
    "WRONG_SITE_NEAR_MISS","Wrong site near miss","Erreur de site évitée","OTHER","Other","Autre")));
  // Blood donor eligibility (BloodDonorStore, V621). Defaults: WHO Blood donor selection guidelines (2012): age 18-65, haemoglobin at least
  // 130 g/L for men and 120 g/L for women. The limits applied are stamped on the donor row and checked again by the database.
  m.put("M15",List.of(
   // Who takes the decisions: the hospital picks the jobs (DecisionJobs, V1941).
   SettingSpec.text(DecisionJobs.BLOOD_POLICY,"Jobs that approve the blood bank rules","Postes qui approuvent les règles de la banque de sang",DecisionJobs.SHIPPED,170,DecisionJobs.BLOOD_POLICY_FORM),
   SettingSpec.number("donor_min_age_years","Youngest age at which a blood donor may give","Âge minimal pour donner du sang",18,16,25),
   SettingSpec.number("donor_max_age_years","Oldest age at which a blood donor may give","Âge maximal pour donner du sang",65,50,75),
   SettingSpec.number("donor_min_haemoglobin_male_g_l","Lowest haemoglobin (g/L) for a male donor","Hémoglobine minimale (g/L) d'un donneur",130,110,150),
   SettingSpec.number("donor_min_haemoglobin_female_g_l","Lowest haemoglobin (g/L) for a female donor","Hémoglobine minimale (g/L) d'une donneuse",120,110,150),
   // Drawn Settings > Blood bank (16-blood-bank-mortuary.html). Expiry warning 7 days and reservation hold 24 hours are common blood bank
   // practice (AABB Technical Manual); the required screening tests default to the WHO minimum for transfusion-transmissible infections
   // (WHO Screening donated blood for transfusion-transmissible infections, 2010): HIV, hepatitis B surface antigen, hepatitis C, syphilis.
   SettingSpec.number("blood_expiry_warning_days","Days before expiry a unit is flagged","Jours avant péremption pour l'alerte",7,1,42),
   SettingSpec.number("blood_reservation_hold_hours","Hours a crossmatched reservation is kept","Heures de conservation d'une réservation",24,1,168),
   SettingSpec.codes("blood_screening_tests_required","Screening tests every unit needs before release","Tests de dépistage requis avant libération",40,Set.of(),
    "HIV","HIV 1 and 2","VIH 1 et 2","HBSAG","Hepatitis B surface antigen","Antigène HBs","HCV","Hepatitis C","Hépatite C","SYPHILIS","Syphilis","Syphilis"),
   // Shelf life by product (BloodStore.receive, V1260): used only when a unit is received without an expiry date (drawn "Receive a unit").
   // Defaults: whole blood in CPDA-1 35 days, red cells in SAGM 42 days, frozen plasma 365 days, platelets 5 days (WHO / AABB Technical Manual).
   SettingSpec.number("blood_shelf_life_days_whole_blood","Shelf life of whole blood, in days from collection","Durée de conservation du sang total, en jours après prélèvement",35,1,60),
   // Blood requests and samples (V1690). Defaults: the four products and the 20 units the service had fixed; a sample for grouping and cross-match serves 3 days
   // (AABB Technical Manual, for a patient transfused or pregnant in the last three months). The database stamps and checks them.
   SettingSpec.codes("blood_request_products","Blood products a doctor may ask for","Produits sanguins qu'un médecin peut demander",24,Set.of(),
    "PACKED_RED_CELLS","Packed red cells","Culot globulaire","WHOLE_BLOOD","Whole blood","Sang total","PLATELETS","Platelets","Plaquettes","PLASMA","Plasma","Plasma"),
   SettingSpec.number("blood_request_max_units","Largest number of units in one blood request","Nombre maximal de poches par demande de sang",20,1,100),
   SettingSpec.number("blood_sample_validity_days","Days a blood sample may be used for a group or a cross-match","Jours de validité d'un échantillon pour un groupage ou une épreuve de compatibilité",3,1,90),
   // After those days (BloodStore.recordLab, V1690): WARN = accepted, marked, with the reason (default: an update refuses nothing by itself), REFUSE = refused, never for an emergency.
   SettingSpec.choice("blood_sample_after_validity","When a blood sample is used after its days: warn, or refuse","Quand un échantillon de sang est utilisé après ses jours de validité : avertir, ou refuser","WARN","WARN","REFUSE"),
   SettingSpec.number("blood_shelf_life_days_red_cells","Shelf life of red cells, in days from collection","Durée de conservation des globules rouges, en jours après prélèvement",42,1,60),
   SettingSpec.number("blood_shelf_life_days_plasma","Shelf life of frozen plasma, in days from collection","Durée de conservation du plasma congelé, en jours après prélèvement",365,1,1095),
   // Transfusion consent before a blood request (BloodRequestStore.create, V1261): 1 = required (WHO / AABB informed consent for transfusion), 0 = the request is never held for it (default, owner 22 Dec 2026).
   // What was ticked is recorded either way, and the consent before the transfusion itself is another check that does not change.
   SettingSpec.number("blood_request_consent_required","Recorded transfusion consent is required before blood is requested","Consentement transfusionnel enregistré exigé avant une demande de sang",0,0,1),
   // One person may record and validate a blood group or a crossmatch (BloodStore.decideLab, V1334): 0 = two people (default, AABB Technical Manual),
   // 1 = one person may, for a shift with one technician; the row says so and another person confirms it afterwards. The bedside checks do not change.
   SettingSpec.number("blood_lab_one_person_allowed","One person may record and validate a blood group or a cross-match","Une seule personne peut saisir et valider un groupage ou une épreuve de compatibilité",0,0,1),
   // A reaction after the bag is finished (BloodStore.requireReportInTime): 28 days covers a delayed haemolytic reaction (ISBT / CDC haemovigilance definitions: 24 hours to 28 days).
   SettingSpec.number("blood_reaction_report_days_after_end","Days after the end of a transfusion during which a reaction can be reported","Jours après la fin d’une transfusion pendant lesquels une réaction peut être signalée",28,0,180),
   // Who may do the second check of a group, a cross-match or a received unit (BloodStore.checkerAllowed): 1 = also a colleague who holds m15:second_check (default, two scientists on duty
   // work without the head), 0 = the reviewer only. Nobody checks their own work as a colleague.
   SettingSpec.number("blood_second_check_by_colleague","A second qualified person of the blood bank may do the second check (if not, the head only)","Une deuxième personne qualifiée de la banque de sang peut faire le second contrôle (sinon, le responsable seulement)",1,0,1),
   // Checks by a second person that were fixed until V1780. Each ships 1, as before; every M15 setting is changed by two people.
   SettingSpec.number("blood_release_needs_second_person","A unit of blood is released by another person than the one who received, tested or returned it (if not, the same person may)",
    "Une poche de sang est libérée par une autre personne que celle qui l’a reçue, testée ou rendue (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("blood_bedside_needs_second_person","The second check at the bedside before a transfusion is done by another person (if not, the same person may)",
    "Le second contrôle au lit du patient avant une transfusion est fait par une autre personne (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("blood_review_needs_second_person","Blood given in an emergency, and a transfusion reaction, are reviewed by another person (if not, the same person may)",
    "Le sang donné en urgence et une réaction transfusionnelle sont revus par une autre personne (sinon, la même personne peut le faire)",1,0,1),
   // The last three (V1691). Each ships 1, as before.
   SettingSpec.number("blood_request_answer_needs_second_person","A blood request is accepted or refused by another person than the one who asked (if not, the same person may)",
    "Une demande de sang est acceptée ou refusée par une autre personne que celle qui l’a faite (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("blood_handover_needs_second_person","A bag of blood is handed to another person than the one who issues it (if not, the same person may carry and sign for it)",
    "Une poche de sang est remise à une autre personne que celle qui la délivre (sinon, la même personne peut la porter et signer)",1,0,1),
   SettingSpec.number("blood_lists_need_second_person","The lists of the blood bank are approved by another person than the one who proposed the change (if not, the same person may)",
    "Les listes de la banque de sang sont approuvées par une autre personne que celle qui a proposé la modification (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("blood_shelf_life_days_platelets","Shelf life of platelets, in days from collection","Durée de conservation des plaquettes, en jours après prélèvement",5,1,7)));
  m.put("M27",List.of(
   SettingSpec.number("identity_max_age_seconds","Seconds an identity check stays valid for a release step","Secondes de validité du contrôle d'identité pour une remise",15,5,120),
   // Drawn mortuary registers (MortuaryRegisterStore, V940): drawing 16 settings "Cold places" and "Daily storage fee".
   SettingSpec.number("cold_places","Cold places in the mortuary (an intake is refused when all are taken)","Cases froides de la morgue (admission refusée quand toutes sont occupées)",6,1,500),
   SettingSpec.number("daily_storage_fee","Daily storage fee (hospital currency), stamped on a release","Frais journaliers de conservation (monnaie de l’hôpital), inscrits sur la sortie",5000,0,10_000_000),
   // Who confirms a body move (MortuaryRegisterStore, V1401): 0 = the attendant who recorded it may (default, one attendant on duty), 1 = another person.
   SettingSpec.number("custody_move_second_person","A body move is confirmed by another person (if not, the attendant who recorded the move may confirm it)","Un déplacement de corps est confirmé par une autre personne (sinon, l’agent qui a noté le déplacement peut le confirmer)",0,0,1),
   // Who authorises the release of a body (MortuaryRegisterStore, V1760): 1 = another person than who asked for it or checked its documents (default), 0 = the same person may.
   // Switching it off takes a reason and a second person (safeValue, V1666).
   SettingSpec.number("body_release_needs_second_person","The release of a body is authorised by another person than the one who asked for it or checked the documents (if not, the same person may)","La sortie d’un corps est autorisée par une autre personne que celle qui l’a demandée ou qui a contrôlé les documents (sinon, la même personne peut le faire)",1,0,1),
   // The clearance of a police case (MortuaryRegisterStore, V1995): 1 = needed to ask for, authorise and hand over (default), 0 = optional. Switching off takes two people (NAMED_SAFE).
   SettingSpec.number("police_clearance_before_release","A body of a police case leaves only with the police or court clearance written on its release","Le corps d’une affaire de police ne sort qu’avec l’autorisation de la police ou du tribunal écrite sur la sortie",1,0,1),
   // Who authorises a release when nobody holds the right to (MortuaryRegisterStore, V1650). body_release_needs_second_person binds the director too.
   SettingSpec.number("release_by_director","When no head doctor may authorise the release of a body, the hospital director does","Quand aucun médecin chef ne peut autoriser la sortie d’un corps, le directeur de l’hôpital le fait",1,0,1)));
  // Administration record pages (drawing 15, AdminRecordStore, V1240): the largest file accepted on a record's Attachments card.
  m.put("M31",List.of(
   // Who takes the decisions: the hospital picks the jobs (DecisionJobs, V1941).
   SettingSpec.text(DecisionJobs.DOCUMENT,"Jobs that approve documents and signing keys","Postes qui approuvent les documents et les clés de signature",DecisionJobs.SHIPPED,170,DecisionJobs.DOCUMENT_FORM),
   // One look for every printed paper (registers/facility-settings.d/printing.json); read by all staff through print-branding.
   SettingSpec.choice("print_paper_documents","Paper for letters, results and other documents","Papier des lettres, résultats et autres documents","A4","A4","A5"),
   SettingSpec.choice("print_paper_reports","Paper for reports","Papier des rapports","A4","A4","A5"),
   SettingSpec.choice("print_paper_lists","Paper for lists","Papier des listes","A4","A4","A5"),
   SettingSpec.choice("print_receipt_roll","Width of the receipt roll","Largeur du rouleau de reçus","MM80","MM80","MM58"),
   SettingSpec.choice("print_orientation_reports","Direction of the page for reports","Sens de la page pour les rapports","AUTO","AUTO","PORTRAIT","LANDSCAPE"),
   SettingSpec.choice("print_margins","Margins of the page","Marges de la page","NORMAL","NARROW","NORMAL","WIDE"),
   SettingSpec.choice("print_letterhead_pages","Pages that carry the full letterhead","Pages qui portent l’en-tête complet","FIRST","FIRST","EVERY"),
   SettingSpec.number("print_logo","The logo or seal is printed beside the hospital’s name","Le logo ou le sceau est imprimé à côté du nom de l’hôpital",1,0,1),
   SettingSpec.choice("print_languages","Language of papers that exist in both languages","Langue des papiers qui existent dans les deux langues","BOTH","BOTH","READER"),
   SettingSpec.choice("print_text_size","Size of the text on paper","Taille du texte sur le papier","NORMAL","SMALL","NORMAL","LARGE"),
   SettingSpec.choice("print_table_lines","Lines of the tables on paper","Lignes des tableaux sur le papier","ROWS","ROWS","GRID","NONE"),
   SettingSpec.choice("print_colour","Colour of the printed papers","Couleur des papiers imprimés","COLOUR","COLOUR","BLACK"),
   SettingSpec.number("print_page_numbers","Each page shows its number","Chaque page montre son numéro",1,0,1),
   SettingSpec.number("print_printed_by","Each page says who printed it and when","Chaque page dit qui l’a imprimée et quand",1,0,1),
   SettingSpec.number("print_signature_lines","Empty places to sign are printed","Les emplacements de signature vides sont imprimés",1,0,1),
   SettingSpec.number("print_check_code","The check code is printed at the foot of the page","Le code de vérification est imprimé au bas de la page",1,0,1),
   SettingSpec.number("print_preview_first","The preview opens before printing","L’aperçu s’ouvre avant l’impression",1,0,1),
   SettingSpec.number("print_copies","Copies printed at once of a document or receipt","Exemplaires imprimés en une fois d’un document ou d’un reçu",1,1,5),
   // Colours of the papers: the codes of apps/web/components/print/print-colours.ts (the ink of each shade is there).
   SettingSpec.choice("print_colour_main","Main colour of the papers","Couleur principale des papiers","NAVY","NAVY","BLUE","INDIGO","TEAL","DARK_GREEN","PLUM","BROWN","GRAPHITE"),
   SettingSpec.choice("print_colour_critical","Colour of critical on paper","Couleur de ce qui est critique sur le papier","RED","RED","SCARLET","CRIMSON","DARK_RED","BURGUNDY"),
   SettingSpec.choice("print_colour_urgent","Colour of urgent on paper","Couleur de ce qui est urgent sur le papier","RED","RED","SCARLET","CRIMSON","DARK_RED","BURGUNDY","MAGENTA"),
   SettingSpec.choice("print_colour_attention","Colour of waiting or attention on paper","Couleur de l’attente ou de l’attention sur le papier","AMBER","AMBER","ORANGE","OCHRE","BROWN","OLIVE"),
   SettingSpec.choice("print_colour_done","Colour of done or in order on paper","Couleur de ce qui est fait ou en ordre sur le papier","GREEN","GREEN","DARK_GREEN","OLIVE","TEAL","SKY"),
   SettingSpec.choice("print_colour_info","Colour of information on paper","Couleur de l’information sur le papier","BLUE","BLUE","SKY","INDIGO","TEAL","VIOLET"),
   SettingSpec.choice("print_colour_off","Colour of what is not live on paper","Couleur de ce qui est sans effet sur le papier","GREY","GREY","SLATE","STONE","GRAPHITE","BROWN"),
   SettingSpec.choice("print_colour_negative","Colour of an amount below zero on paper","Couleur d’un montant négatif sur le papier","RED","RED","SCARLET","CRIMSON","DARK_RED","BURGUNDY"),
   // Usual reasons offered when a signed document is printed (DocumentPrintService); another one can still be typed, and the reason stays recorded with each print.
   SettingSpec.codes("document_print_purposes","Usual reasons for printing a signed document","Motifs habituels d’impression d’un document signé",40,Set.of(),
    "PATIENT_COPY","Copy for the patient","Copie pour le patient","PAPER_FILE","Paper medical file","Dossier médical papier",
    "OTHER_HOSPITAL","For another hospital or doctor","Pour un autre hôpital ou médecin","INSURER","For the insurer","Pour l’assureur",
    "PRINT_FAILED","The first print failed","La première impression a échoué"),
   SettingSpec.number("admin_attachment_max_bytes","Largest file, in bytes, that can be attached to an administration record",
    "Taille maximale, en octets, d'un fichier joint à un enregistrement d'administration",5_242_880,1024,20_971_520),
   // Drawing 15 steps drawn for a second person (AdminStepStore, V1241): the person differs from the previous step's when 1. Off by default (extra approvals off).
   SettingSpec.number("admin_step_second_person","A second person confirms the administration steps marked for two people, for example Migration done",
    "Une seconde personne confirme les étapes d'administration prévues pour deux personnes, par exemple Migration terminée",0,0,1),
   // Shipped 1, as the service always asked (V1671). Signing keys and signatures are not in these: they always need another person.
   SettingSpec.number("template_needs_second_person","A document template is approved by another person than the one who wrote it (if not, the same person may)",
    "Un modèle de document est approuvé par une autre personne que celle qui l'a rédigé (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("retention_needs_second_person","How long documents are kept is approved by another person than the one who proposed it (if not, the same person may)",
    "La durée de conservation des documents est approuvée par une autre personne que celle qui l'a proposée (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("signing_settings_need_second_person","The settings of signatures are approved by another person than the one who proposed them (if not, the same person may)",
    "Les paramètres des signatures sont approuvés par une autre personne que celle qui les a proposés (sinon, la même personne peut le faire)",1,0,1),
   // How long the documents written on the usual templates are kept (UsualTemplates). Read when the set is prepared and approved with it.
   SettingSpec.number("usual_documents_keep_months","How long documents written on the usual templates are kept (months)",
    "Durée de conservation des documents rédigés sur les modèles usuels (mois)",240,12,1200),
   // Document store (DocumentStore, V1140; owner decision 19 Dec 2026): files kept on the hospital's backup server or drive. Both values are
   // stamped on each row; the ceiling keeps the base64 body under the JSON reader's 20 million character string limit. A media type code is the type in capitals with its "/" written as the first "_" (IMAGE_JPEG = image/jpeg).
   SettingSpec.number("document_store_max_bytes","Largest image or attachment, in bytes, kept in the document store",
    "Taille maximale, en octets, d'une image ou d'une pièce jointe conservée dans le stockage des documents",10_485_760,1024,14_680_064),
   SettingSpec.codes("document_store_media_types","File types accepted by the document store","Types de fichiers acceptés par le stockage des documents",40,Set.of(),
    "IMAGE_JPEG","JPEG image","Image JPEG","IMAGE_PNG","PNG image","Image PNG","IMAGE_WEBP","WebP image","Image WebP",
    "APPLICATION_PDF","PDF document","Document PDF","APPLICATION_DICOM","DICOM file (stored only, not viewed)","Fichier DICOM (conservé seulement, non affiché)")));
  // The hospital itself: who confirms a change of its configuration or its profile (M29ConfigurationStore, FacilityProfileChanges), and who is told about a
  // major incident (EmergencyStatus). The defaults are the shortest path; nobody approves their own change, whatever is set.
  m.put("M29",List.of(
   // Who takes the decisions: the hospital picks the jobs (DecisionJobs, V1941).
   SettingSpec.text(DecisionJobs.MESSAGE_ROUTE,"Jobs that approve where messages go","Postes qui approuvent la destination des messages",DecisionJobs.SHIPPED,170,DecisionJobs.MESSAGE_ROUTE_FORM),
   // Shipped 1 (V1666). The key is itself such a setting, so switching this rule off also takes two people.
   SettingSpec.number("switch_off_needs_second_person","Switching off a rule that asks for a second person takes a reason and a second person (if not, one person may)",
    "Désactiver une règle qui demande une deuxième personne exige un motif et une deuxième personne (sinon, une seule personne peut le faire)",1,0,1),
   SettingSpec.number("approval_covers_impact","The person who approves a change of the hospital configuration also confirms its impact (if not, the records office approves the impact first)",
    "La personne qui approuve une modification de la configuration de l'hôpital en confirme aussi l'impact (sinon, le bureau des documents approuve d'abord l'impact)",1,0,1),
   SettingSpec.number("profile_second_person","Every change of the hospital profile waits for a second person",
    "Toute modification du profil de l'hôpital attend une deuxième personne",0,0,1),
   // Shipped 1, as the device service always asked (V1672, V1675). The keys of the gateways and the clock rules always need another person.
   SettingSpec.number("device_enrolment_needs_second_person","Another person approves a device model and its fields, and activates the device (if not, the same person may)",
    "Une autre personne approuve le modèle d'un appareil et ses champs, et met l'appareil en service (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("device_patient_link_needs_second_person","The link between a device and a patient is confirmed by another person than the one who made it (if not, the same person may)",
    "Le lien entre un appareil et un patient est confirmé par une autre personne que celle qui l'a créé (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("device_reading_needs_second_person","A held reading is released or refused by another person than the one who sent it (if not, the same person may)",
    "Une mesure retenue est transmise ou refusée par une autre personne que celle qui l'a envoyée (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("device_release_needs_second_person","A device held for review goes back to work by another person than the last one who handled it (if not, the same person may)",
    "Un appareil retenu pour contrôle est remis en service par une autre personne que la dernière qui s'en est occupée (sinon, la même personne peut le faire)",1,0,1),
   // Messages (V1674), kept here because the message service has no settings list of this kind.
   SettingSpec.number("message_routes_need_second_person","Who receives the messages for a role is approved by another person than the one who proposed it (if not, the same person may)",
    "Les destinataires des messages d'un rôle sont approuvés par une autre personne que celle qui les a proposés (sinon, la même personne peut le faire)",1,0,1),
   // Messages (M37): how far ahead one may be planned, and how long one that was given up is tried once more (NotificationDeliveryService).
   SettingSpec.number("message_plan_ahead_days","Days ahead a message may be planned","Nombre de jours à l'avance pour planifier un message",30,1,365),
   SettingSpec.number("message_resend_hours","Hours a message that is sent again keeps being tried","Heures pendant lesquelles un message renvoyé est encore essayé",24,1,168),
   SettingSpec.number("message_texts_need_second_person","The text of a message is put in use by another person than the one who wrote it (if not, the same person may)",
    "Le texte d'un message est mis en service par une autre personne que celle qui l'a rédigé (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("profile_director_change","What the hospital director may do with the hospital profile (0 = read only, 1 = propose a change, 2 = change it directly)",
    "Ce que le directeur de l'hôpital peut faire du profil de l'hôpital (0 = lecture seule, 1 = proposer une modification, 2 = modifier directement)",1,0,2),
   SettingSpec.choice("emergency_status_audience","Who is told when a major incident is declared, raised or ended","Qui est prévenu quand un incident majeur est déclaré, relevé ou terminé",
    "ALL_STAFF","ALL_STAFF","ED","WRD","THR","EMERGENCY_TEAM"),
   // Until 27 December 2026 these were set on the server only. The value given there stays in force until an administrator saves another one.
   SettingSpec.choice("display_page_size","Size of the staff pages on a desktop screen","Taille des pages du personnel sur un écran d'ordinateur",
    "large".equalsIgnoreCase(installed("MEDICURIA_DISPLAY_SIZE"))?"LARGE":"DRAWN","DRAWN","LARGE"),
   SettingSpec.text("staff_app_download","Address of the staff app offered on the sign-in page (https only; off = not offered; empty = the usual address)",
    "Adresse de l'application du personnel proposée sur la page de connexion (https seulement ; off = non proposée ; vide = l'adresse habituelle)",
    installed("MEDICURIA_STAFF_APP_URL").isEmpty()?STAFF_APP_DEFAULT:installed("MEDICURIA_STAFF_APP_URL"),300,HTTPS_OR_OFF),
   SettingSpec.text("privacy_notice_en","The hospital's own privacy notice in English (empty = the standard notice; || starts a new paragraph)",
    "La notice de protection des données de l'hôpital en anglais (vide = la notice habituelle ; || commence un nouveau paragraphe)",oneLine(installed("MEDICURIA_PRIVACY_NOTICE_EN")),7500,null),
   SettingSpec.text("privacy_notice_fr","The hospital's own privacy notice in French (empty = the standard notice; || starts a new paragraph)",
    "La notice de protection des données de l'hôpital en français (vide = la notice habituelle ; || commence un nouveau paragraphe)",oneLine(installed("MEDICURIA_PRIVACY_NOTICE_FR")),7500,null),
   SettingSpec.number("paused_form_hours","Hours a paused form is kept on a staff phone before it is erased",
    "Heures de conservation d'un formulaire en pause sur le téléphone du personnel avant son effacement",12,1,72),
   // 28 Dec 2026: the dialling code every phone field of the staff pages starts with; a number of another country is typed with its own code.
   SettingSpec.text("phone_country_code","Country dialling code that a phone number field starts with (digits only, without +)",
    "Indicatif du pays proposé au début d'un champ de numéro de téléphone (chiffres seulement, sans +)","237",3,PHONE_COUNTRY_CODE)));
  return Collections.unmodifiableMap(m);
 }
 /** The usual address of the staff app; the same as STAFF_APP_DEFAULT of the web server (apps/web/lib/staff-app-download.mjs). */
 private static final String STAFF_APP_DEFAULT="https://www.medicuria.com/downloads/Medicuria.apk";
 /** "off", or an https address without a name or password in it. */
 private static final String HTTPS_OR_OFF="off|https://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[A-Za-z0-9._~%/+=&?-]*)?";
 /** An ITU-T E.164 country code: one to three digits, the first never 0. */
 private static final String PHONE_COUNTRY_CODE="[1-9][0-9]{0,2}";
 /** What the server was given at installation, or empty text. */
 private static String installed(String name){String v=System.getenv(name);return v==null?"":v.strip();}
 /** A notice given over several lines, written on one line with || between its paragraphs. */
 private static String oneLine(String text){return text.replaceAll("\\R\\s*\\R"," || ").replaceAll("\\s+"," ");}
 /** What the hospital chose for its public pages; a null means "never chosen here", and the web server then keeps its own installed value. */
 public record HospitalDisplay(String pageSize,String staffAppDownload,String privacyNoticeEn,String privacyNoticeFr,String privacyNoticeVersion){}
 /** Read without a permission: these five values are shown on pages that anybody can open. Cell and facility are the server's own. */
 public HospitalDisplay hospitalDisplay(OperationWorkflow.Actor a){
  return store.scoped(a,()->{
   Long changes=jdbc.queryForObject("SELECT COALESCE(sum(version),0) FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND module_id='M29' "+
    "AND setting_key IN('privacy_notice_en','privacy_notice_fr')",Long.class,a.cell(),a.facility());
   return new HospitalDisplay((String)stored(jdbc,a.cell(),a.facility(),"M29","display_page_size"),(String)stored(jdbc,a.cell(),a.facility(),"M29","staff_app_download"),
    (String)stored(jdbc,a.cell(),a.facility(),"M29","privacy_notice_en"),(String)stored(jdbc,a.cell(),a.facility(),"M29","privacy_notice_fr"),
    changes==null||changes==0?null:"hospital-"+changes);
  });
 }
 /** Hours a paused form stays on a staff phone: every signed-in member may read it, because every staff phone needs it. */
 public int pausedFormHours(OperationWorkflow.Actor a){return store.scoped(a,()->(int)number(jdbc,a.cell(),a.facility(),"M29","paused_form_hours"));}
 /** The dialling code a phone field starts with: every signed-in member may read it, because every form with a phone number needs it.
  * Empty text saved by the hospital means "no choice": the shipped code is given. */
 public String phoneCountryCode(OperationWorkflow.Actor a){
  return store.scoped(a,()->{String v=String.valueOf(storedOrDefault(jdbc,a.cell(),a.facility(),"M29","phone_country_code")).strip();
   return v.matches(PHONE_COUNTRY_CODE)?v:String.valueOf(spec("M29","phone_country_code").fallback());});
 }
 public record Change(Object value,Long expectedVersion,String reason,UUID commandId){}
 private final OperationsStore store;private final JdbcTemplate jdbc;private final JsonMapper json;private final long identitySeconds;
 public FacilitySettings(OperationsStore store,JdbcTemplate jdbc,JsonMapper json,
   @Value("${medicuria.ops.mortuary.patient-gate.max-age-seconds:15}")int identitySeconds){
  this.store=store;this.jdbc=jdbc;this.json=json;this.identitySeconds=identitySeconds;
 }
 private static SettingSpec spec(String module,String key){
  return SPECS.getOrDefault(module==null?"":module,List.of()).stream().filter(s->s.key().equals(key)).findFirst().orElseThrow(()->new WorkflowViolation("not_found"));
 }
 private static final JsonMapper READER=JsonMapper.builder().build();
 /** The stored value, or null when this facility never changed it. Call inside the scoped transaction that uses it. */
 public static Object stored(JdbcTemplate jdbc,UUID cell,UUID facility,String module,String key){
  SettingSpec s=spec(module,key);
  var rows=jdbc.queryForList("SELECT value::text FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=?",
   String.class,cell,facility,module,key);
  return rows.isEmpty()?null:s.read(READER.readValue(rows.getFirst(),Object.class));
 }
 /** The stored whole number, or the shipped default. Call inside the scoped transaction that uses it. */
 public static long number(JdbcTemplate jdbc,UUID cell,UUID facility,String module,String key){
  Object v=stored(jdbc,cell,facility,module,key);
  return ((Number)(v==null?spec(module,key).fallback():v)).longValue();
 }
 /** Marker permission held only by the finance manager job (pilot-roles.catalog, owner decision 21 December 2026). */
 public static final String FINANCE_MANAGER="m19:finance_manager";
 /** What a hospital may switch off for the finance manager. The settings list names those that are off for the reader, so a page closes the button first. */
 static final List<String> FINANCE_MANAGER_RIGHTS=List.of("finance_manager_may_create_bill","finance_manager_may_reconcile","finance_manager_may_propose_price","finance_manager_may_change_settings");
 /**
  * True when the caller is the finance manager and the hospital switched that finance manager right off (setting = 0).
  * Other jobs holding the same permission (cashier, billing officer) are not affected. Call inside the scoped transaction.
  */
 public static boolean financeManagerRightOff(JdbcTemplate jdbc,OperationWorkflow.Actor a,String key){
  return a.permissions().contains(FINANCE_MANAGER)&&number(jdbc,a.cell(),a.facility(),"M19",key)==0;
 }
 private static final String CASHIER_SETTINGS="cashier_may_change_settings";
 /**
  * True when the caller only works at the till and the hospital does not let cashiers change the billing settings (it ships so: who takes the money does
  * not decide the rules it is taken by). Whoever also approves refunds or billing setup, or manages the settings, is no such cashier. Call inside the scoped transaction.
  */
 private static boolean cashierSettingsOff(JdbcTemplate jdbc,OperationWorkflow.Actor a){
  Set<String> p=a.permissions();
  return p.contains("m19:cashier")&&!p.contains("m19:refund_approve")&&!p.contains("m19:config_approve")&&!p.contains(FINANCE_MANAGER)&&!p.contains(settingsPermission("M19"))
   &&number(jdbc,a.cell(),a.facility(),"M19",CASHIER_SETTINGS)==0;
 }
 /**
  * Refuses a change of a billing setting by somebody the hospital does not let change them. The finance manager's right is an owner decision of
  * 21 December 2026; another holder of m19:config (billing officer, IT administrator) can always set both back.
  */
 private void requireBillingSettingsOpen(OperationWorkflow.Actor a,String module){
  if(!"M19".equals(module))return;
  if(store.scoped(a,()->financeManagerRightOff(jdbc,a,"finance_manager_may_change_settings")))throw new WorkflowViolation("finance_manager_settings_off");
  if(store.scoped(a,()->cashierSettingsOff(jdbc,a)))throw new WorkflowViolation("cashier_settings_off");
 }
 /** May this person change the billing settings at all? The list of waiting changes offers no billing change to somebody who would be refused. */
 boolean billingSettingsOpen(OperationWorkflow.Actor a){
  return !store.scoped(a,()->financeManagerRightOff(jdbc,a,"finance_manager_may_change_settings")||cashierSettingsOff(jdbc,a));
 }
 /** The shipped whole number, whatever the hospital stored. */
 static long shipped(String module,String key){return ((Number)spec(module,key).fallback()).longValue();}
 /** The two cold room limits: the lowest must stay below the highest, otherwise every reading would be an alarm. */
 private void requireColdLimits(OperationWorkflow.Actor a,String module,String key,Object value){
  boolean min="cold_chain_min_celsius".equals(key);
  if(!"M22".equals(module)||!(min||"cold_chain_max_celsius".equals(key)))return;
  long v=((Number)value).longValue(),other=number(jdbc,a.cell(),a.facility(),"M22",min?"cold_chain_max_celsius":"cold_chain_min_celsius");
  if(min?v>=other:v<=other)throw new WorkflowViolation("setting_order_invalid");
 }
 /** The stored value or the shipped default, in its stored form. Call inside the scoped transaction that uses it. */
 public static Object valueOrDefault(JdbcTemplate jdbc,UUID cell,UUID facility,String module,String key){
  Object v=stored(jdbc,cell,facility,module,key);return v==null?spec(module,key).fallback():v;
 }
 /**
  * How this hospital prints its papers: every M31 setting whose key begins with print_, by key. Every signed-in member of staff needs them to print and
  * none is secret. A value that cannot be read any more counts as the standard: a paper is never lost over it. Call inside the scoped transaction.
  */
 public static Map<String,Object> printing(JdbcTemplate jdbc,UUID cell,UUID facility){
  Map<String,String> saved=new HashMap<>();
  for(var r:jdbc.queryForList("SELECT setting_key,value::text AS value FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND module_id='M31' AND starts_with(setting_key,'print_')",
    cell,facility))saved.put((String)r.get("setting_key"),(String)r.get("value"));
  Map<String,Object> out=new LinkedHashMap<>();
  for(SettingSpec s:SPECS.get("M31")){
   if(!s.key().startsWith("print_"))continue;
   Object value=s.fallback();String own=saved.get(s.key());
   if(own!=null)try{value=s.read(READER.readValue(own,Object.class));}catch(RuntimeException e){value=s.fallback();}
   out.put(s.key(),value);
  }
  return out;
 }
 /** The codes of a pick-list setting (stored, or the shipped default). Call inside the scoped transaction that uses it. */
 public static Set<String> codes(JdbcTemplate jdbc,UUID cell,UUID facility,String module,String key){
  Object v=stored(jdbc,cell,facility,module,key);
  return SettingSpec.codesOf(v==null?spec(module,key).fallback():v);
 }
 /** The stored value, or the shipped default when the hospital set none. Call inside the scoped transaction that uses it. */
 public static Object storedOrDefault(JdbcTemplate jdbc,UUID cell,UUID facility,String module,String key){
  Object v=stored(jdbc,cell,facility,module,key);return v==null?spec(module,key).fallback():v;
 }
 static void requireCode(JdbcTemplate jdbc,UUID cell,UUID facility,String module,String key,String code,String refusal){
  Object v=stored(jdbc,cell,facility,module,key);
  if(code==null||!SettingSpec.codesOf(v==null?spec(module,key).fallback():v).contains(code))throw new WorkflowViolation(refusal);
 }
 /** For a caller that is not yet in a transaction. The caller checks the permission of the operation itself. */
 int number(OperationWorkflow.Actor a,String module,String key){
  return (int)(long)store.scoped(a,()->number(jdbc,a.cell(),a.facility(),module,key));
 }
 private static String lower(String module){return module.toLowerCase(Locale.ROOT);}
 /** Edit permission per module where it is not {@code <module>:configure}: billing configuration is {@code m19:config} throughout M19, and M29 keeps its own right for these settings. */
 private static final Map<String,String> EDIT_PERMISSION=Map.of("M19","m19:config","M29","m29:settings_manage");
 static String readPermission(String module){return lower(module)+":read";}
 static String editPermission(String module){return EDIT_PERMISSION.getOrDefault(module,lower(module)+":configure");}
 /** The control panel's right: the settings of the module alone. The edit permission above also opens daily work in some modules (budgets, stock items, plans). */
 static String settingsPermission(String module){return lower(module)+":settings_manage";}
 static boolean mayEdit(Set<String> held,String module){return held.contains(editPermission(module))||held.contains(settingsPermission(module));}
 /** The values of one module. Whoever may change them may read them too: that right opens no other list of the module. */
 public Map<String,Object> view(OperationWorkflow.Actor a,String module){
  if(module==null||!SPECS.containsKey(module))throw new WorkflowViolation("not_found");
  if(!mayEdit(a.permissions(),module))a.require(readPermission(module));
  return store.scoped(a,()->viewOf(a,module));
 }
 @SuppressWarnings("unchecked")
 private Map<String,Object> viewOf(OperationWorkflow.Actor a,String module){
  Map<String,Map<String,Object>> rows=new HashMap<>();
  for(var r:jdbc.queryForList("SELECT setting_key,value::text AS value,version FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND module_id=?",
    a.cell(),a.facility(),module))rows.put((String)r.get("setting_key"),r);
  List<Map<String,Object>> out=new ArrayList<>();
  for(SettingSpec s:SPECS.get(module)){
   Object shipped="identity_max_age_seconds".equals(s.key())?(Object)identitySeconds:s.fallback();
   var r=rows.get(s.key());
   out.add(s.view(r==null?shipped:json.readValue((String)r.get("value"),Object.class),shipped,r==null?0:((Number)r.get("version")).longValue()));
  }
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("module",module);m.put("settings",out);m.put("canEdit",mayEdit(a.permissions(),module));
  if("M19".equals(module)){
   List<String> closed=new ArrayList<>(FINANCE_MANAGER_RIGHTS.stream().filter(k->financeManagerRightOff(jdbc,a,k)).toList());
   if(cashierSettingsOff(jdbc,a))closed.add(CASHIER_SETTINGS);
   m.put("closedToYou",closed);
   if(closed.contains("finance_manager_may_change_settings")||closed.contains(CASHIER_SETTINGS))m.put("canEdit",false);
  }
  boolean guarded=switchOffGuarded(a)&&SPECS.get(module).stream().anyMatch(s->safeValue(s.key())!=null);
  if(hasTwoPerson(module)||guarded||secondPersonOn(a,module)||hasOpenProposal(a,module)){
   m.put("twoPerson",secondPersonOn(a,module)||hasTwoPerson(module));
   m.put("proposals",jdbc.queryForList("SELECT proposal_id AS \"proposalId\",setting_key AS \"key\",base_version AS \"baseVersion\",value::text AS \"value\",reason,"+
    "proposed_by AS \"proposedBy\",proposed_at AS \"proposedAt\",status,decided_by AS \"decidedBy\",decision_note AS \"decisionNote\",decided_at AS \"decidedAt\" "+
    "FROM medicuria_operations.facility_setting_proposals WHERE cell_id=? AND facility_id=? AND module_id=? ORDER BY proposed_at DESC LIMIT 50",a.cell(),a.facility(),module)
    .stream().map(r->{var x=new LinkedHashMap<String,Object>(r);x.put("value",json.readValue((String)r.get("value"),Object.class));return (Map<String,Object>)x;}).toList());
   // Each setting that waits for a second person carries its open proposal, or null, so an editor can say "proposed" instead of "saved".
   boolean all=secondPersonOn(a,module);
   for(int i=0;i<out.size();i++){
    String key=(String)out.get(i).get("key");
    var waiting=((List<Map<String,Object>>)m.get("proposals")).stream().filter(p->key.equals(p.get("key"))&&"PROPOSED".equals(p.get("status"))).findFirst().orElse(null);
    // A rule that is on can only be switched off, which waits for a second person; a rule that is off is switched on at once.
    boolean switchOff=guarded&&safeValue(key)!=null&&out.get(i).get("value") instanceof Number n&&n.longValue()==safeValue(key);
    if(!all&&!twoPerson(module,key)&&!switchOff&&waiting==null)continue;
    var one=new LinkedHashMap<String,Object>(out.get(i));
    one.put("proposal",waiting);
    out.set(i,one);
   }
  }
  return m;
 }
 /** Modules whose settings change only with a second person (V656): a change is proposed, and another holder of the edit permission decides it. */
 static final Set<String> TWO_PERSON=Set.of("M15");
 /** Single settings of other modules that also change only with a second person (module/key). */
 static final Set<String> TWO_PERSON_KEYS=Set.of("M25/register_single_person_allowed","M25/escalated_delay_second_person","M25/vehicle_check_before_dispatch","M25/refuse_unfit_vehicle","M25/vehicle_check_valid_hours","M25/emergency_leaves_with_reason",
  // Checks that protect money: switching one off needs a reason and a second person (V1740, V1741).
  "M19/refund_needs_second_person","M19/invoice_cancellation_needs_second_person","M19/transfer_check_needs_second_person",
  "M19/credit_exemption_needs_second_person","M19/dispute_needs_second_person","M19/supplier_bill_needs_second_person","M19/supplier_bill_payer_separate","M19/month_lock_second_person","M21/supplier_invoice_needs_second_person",
  "M23/maintenance_plan_needs_second_person","M23/planned_work_needs_second_person","M23/safety_hold_needs_second_person","M23/repair_check_needs_second_person","M25/trip_cost_needs_second_person","M29/device_enrolment_needs_second_person",
  // Rules whose name does not say it, and the address where staff fetch the app they type their PIN into: any change of that address takes two people (V1666).
  "M21/supplier_payment_separate_people","M22/request_receipt_by_other_required","M29/staff_app_download",
  // An amount: a higher one, or 0, lets one person approve more, so every change waits (V1666).
  "M21/two_signatures_above_minor",
  // Who takes a decision (V1940).
  "M19/money_back_decision_jobs","M19/discount_decision_jobs","M19/credit_decision_jobs","M19/transfer_check_jobs","M21/purchase_decision_jobs",
  "M19/price_and_setup_decision_jobs","M19/shift_approval_jobs","M22/stock_request_decision_jobs","M23/maintenance_plan_decision_jobs","M14/emergency_exception_decision_jobs","M15/blood_policy_decision_jobs","M31/document_approval_jobs","M29/message_route_decision_jobs","M25/transport_exception_decision_jobs");
 static boolean twoPerson(String module,String key){return TWO_PERSON.contains(module)||TWO_PERSON_KEYS.contains(module+"/"+key);}
 /** Modules where a second person is a hospital setting (settings_second_person, default 0). */
 static final Set<String> SECOND_PERSON_SETTING=Set.of("M14");
 private boolean secondPersonOn(OperationWorkflow.Actor a,String module){
  if(!SECOND_PERSON_SETTING.contains(module))return false;
  Object v=stored(jdbc,a.cell(),a.facility(),module,"settings_second_person");
  return v instanceof Number n&&n.longValue()==1;
 }
 /** Protections whose name does not say which value is the safe one. PostgreSQL has the same list (V1666); tests/second_person_guard_coverage.test.mjs finds a missing one. */
 static final Map<String,Long> NAMED_SAFE=Map.ofEntries(Map.entry("supplier_payment_separate_people",1L),
  Map.entry("request_receipt_by_other_required",1L),
  Map.entry("invoice_cancellation_needs_request",1L),
  Map.entry("supplier_change_confirmation",1L),
  Map.entry("stores_journal_requires_signed_period",1L),
  Map.entry("cssd_failed_biological_test_stops_steriliser",1L),
  Map.entry("police_clearance_before_release",1L),
  Map.entry("theatre_exception_before_confirmation",0L),
  Map.entry("recall_close_releases_stock",0L),
  Map.entry("cashier_collects_own_posted_charges",0L),
  Map.entry("consultation_accepts_unverified_transfer",0L),
  Map.entry("services_accept_unverified_transfer",0L),
  Map.entry("discharge_accepts_unverified_transfer",0L));
 /**
  * The value with which a setting asks for a second person, or null when the setting is about something else. Read from the name, so that a new setting is
  * covered without a line here: "..._second_person" asks with 1, "..._person_allowed" asks with 0. PostgreSQL reads the name the same way (V1666).
  */
 static Long safeValue(String key){return NAMED_SAFE.containsKey(key)?NAMED_SAFE.get(key):key.endsWith("second_person")?Long.valueOf(1):key.endsWith("_person_allowed")?Long.valueOf(0):null;}
 private boolean switchOffGuarded(OperationWorkflow.Actor a){return number(jdbc,a.cell(),a.facility(),"M29","switch_off_needs_second_person")==1;}
 private boolean hasOpenProposal(OperationWorkflow.Actor a,String module){
  Long open=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.facility_setting_proposals WHERE cell_id=? AND facility_id=? AND module_id=? AND status='PROPOSED'",
   Long.class,a.cell(),a.facility(),module);
  return open!=null&&open>0;
 }
 /** True when this change switches a second-person rule off and so waits for another person. A value already off stays as it is. Call inside the scoped transaction. */
 private boolean switchesOff(OperationWorkflow.Actor a,String module,String key,Object value,UUID command){
  Long safe=safeValue(key);
  if(safe==null||!(value instanceof Number n)||n.longValue()==safe)return false;
  // The retry of a proposal whose answer was lost, also after it was decided.
  Long asked=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.facility_setting_proposals WHERE cell_id=? AND facility_id=? AND proposed_by=? AND command_id=?",
   Long.class,a.cell(),a.facility(),a.actor(),command);
  if(asked!=null&&asked>0)return true;
  Object now=stored(jdbc,a.cell(),a.facility(),module,key);
  return (!(now instanceof Number v)||v.longValue()==safe)&&switchOffGuarded(a);
 }
 static boolean hasTwoPerson(String module){return TWO_PERSON.contains(module)||TWO_PERSON_KEYS.stream().anyMatch(k->k.startsWith(module+"/"));}
 public record ProposalDecision(Boolean approve,String note,UUID commandId){}
 private Map<String,Object> propose(OperationWorkflow.Actor a,String module,String key,Change c,String encoded,String reason){
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,200))::text","facility-settings|"+a.cell()+"|"+a.facility()+"|"+module);
   var replay=jdbc.queryForList("SELECT module_id,setting_key,base_version,value::text AS value,reason FROM medicuria_operations.facility_setting_proposals "+
    "WHERE cell_id=? AND facility_id=? AND proposed_by=? AND command_id=?",a.cell(),a.facility(),a.actor(),c.commandId());
   if(!replay.isEmpty()){
    var r=replay.getFirst();
    boolean same=module.equals(r.get("module_id"))&&key.equals(r.get("setting_key"))&&((Number)r.get("base_version")).longValue()==c.expectedVersion()
     &&json.readValue((String)r.get("value"),Object.class).equals(json.readValue(encoded,Object.class))&&reason.equals(r.get("reason"));
    if(!same)throw new WorkflowViolation("idempotency_collision");
    return viewOf(a,module);
   }
   var now=jdbc.queryForList("SELECT version FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=?",
    Long.class,a.cell(),a.facility(),module,key);
   long version=now.isEmpty()?0:now.getFirst();
   if(version!=c.expectedVersion())throw new WorkflowViolation("stale_version");
   Long open=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.facility_setting_proposals WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=? AND status='PROPOSED'",
    Long.class,a.cell(),a.facility(),module,key);
   if(open!=null&&open>0)throw new WorkflowViolation("setting_proposal_open");
   jdbc.update("INSERT INTO medicuria_operations.facility_setting_proposals(proposal_id,cell_id,facility_id,module_id,setting_key,base_version,value,reason,proposed_by,command_id) "+
    "VALUES(?,?,?,?,?,?,?::jsonb,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),module,key,version,encoded,reason,a.actor(),c.commandId());
   return viewOf(a,module);
  });
 }
 /** The changes of these modules that wait for a second person, oldest first, each with its value in force. The caller has checked the edit right of every module named. */
 List<Map<String,Object>> waiting(OperationWorkflow.Actor a,List<String> modules){
  return store.scoped(a,()->{
   List<Map<String,Object>> out=new ArrayList<>();
   for(var r:jdbc.queryForList("SELECT proposal_id,module_id,setting_key,value::text AS value,reason,proposed_by,proposed_at FROM medicuria_operations.facility_setting_proposals "+
     "WHERE cell_id=? AND facility_id=? AND status='PROPOSED' AND module_id=ANY(string_to_array(?,',')) ORDER BY proposed_at,proposal_id LIMIT 200",a.cell(),a.facility(),String.join(",",modules))){
    String module=(String)r.get("module_id"),key=(String)r.get("setting_key");
    SettingSpec s=SPECS.getOrDefault(module,List.of()).stream().filter(x->x.key().equals(key)).findFirst().orElse(null);
    if(s==null)continue;
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("proposalId",r.get("proposal_id"));m.put("module",module);m.put("key",key);m.put("labelEn",s.labelEn());m.put("labelFr",s.labelFr());
    m.put("value",valueOrDefault(jdbc,a.cell(),a.facility(),module,key));m.put("proposed",json.readValue((String)r.get("value"),Object.class));
    m.put("reason",r.get("reason"));m.put("proposedBy",r.get("proposed_by"));m.put("proposedAt",((java.sql.Timestamp)r.get("proposed_at")).toInstant().toString());
    m.put("mine",a.actor().equals(r.get("proposed_by")));out.add(m);
   }
   return out;
  });
 }
 /** Approve or reject a proposed change. Never by the proposer; approval applies the value and writes the history in the same transaction. */
 public Map<String,Object> decide(OperationWorkflow.Actor a,String module,UUID proposalId,ProposalDecision d){
  if(module==null||!SPECS.containsKey(module))throw new WorkflowViolation("not_found");
  a.requireAny(editPermission(module),settingsPermission(module));
  requireBillingSettingsOpen(a,module);
  if(d==null||d.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  if(d.approve()==null)throw new WorkflowViolation("invalid_setting_value");
  String note=d.note()==null?"":d.note().strip();
  if(note.length()>300||note.chars().anyMatch(x->x<32)||(!d.approve()&&note.length()<3))throw new WorkflowViolation("invalid_setting_value");
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,200))::text","facility-settings|"+a.cell()+"|"+a.facility()+"|"+module);
   var rows=jdbc.queryForList("SELECT setting_key,base_version,value::text AS value,reason,proposed_by,status,decided_by,decision_command_id FROM medicuria_operations.facility_setting_proposals "+
    "WHERE cell_id=? AND facility_id=? AND module_id=? AND proposal_id=? FOR UPDATE",a.cell(),a.facility(),module,proposalId);
   if(rows.isEmpty())throw new WorkflowViolation("not_found");
   var p=rows.getFirst();
   if(!"PROPOSED".equals(p.get("status"))){
    if(a.actor().equals(p.get("decided_by"))&&d.commandId().equals(p.get("decision_command_id"))&&("APPROVED".equals(p.get("status"))==d.approve()))return viewOf(a,module);
    throw new WorkflowViolation("setting_already_decided");
   }
   if(a.actor().equals(p.get("proposed_by")))throw new WorkflowViolation("second_person_required");
   String key=(String)p.get("setting_key");
   // Decided first: PostgreSQL lets a second-person rule be switched off only when it finds this approval (V1666). A refusal below takes both back.
   jdbc.update("UPDATE medicuria_operations.facility_setting_proposals SET status=?,decided_by=?,decision_command_id=?,decision_note=?,decided_at=clock_timestamp() "+
    "WHERE cell_id=? AND facility_id=? AND proposal_id=?",d.approve()?"APPROVED":"REJECTED",a.actor(),d.commandId(),note.isEmpty()?null:note,a.cell(),a.facility(),proposalId);
   if(d.approve()){
    spec(module,key);
    var now=jdbc.queryForList("SELECT value::text AS value,version FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=? FOR UPDATE",
     a.cell(),a.facility(),module,key);
    long version=now.isEmpty()?0:((Number)now.getFirst().get("version")).longValue();
    if(version!=((Number)p.get("base_version")).longValue())throw new WorkflowViolation("stale_version");
    String encoded=(String)p.get("value");
    DecisionJobs.refuseWithoutHolder(jdbc,a,key,encoded);
    DecisionJobs.refuseOwnGain(jdbc,a,key,now.isEmpty()?null:(String)now.getFirst().get("value"),encoded);
    if(now.isEmpty())jdbc.update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,?,?,?::jsonb,?)",
      a.cell(),a.facility(),module,key,encoded,a.actor());
    else jdbc.update("UPDATE medicuria_operations.facility_settings SET value=?::jsonb,version=version+1,updated_by=?,updated_at=clock_timestamp() "+
      "WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=?",encoded,a.actor(),a.cell(),a.facility(),module,key);
    jdbc.update("INSERT INTO medicuria_operations.facility_setting_history(change_id,cell_id,facility_id,module_id,setting_key,version,previous_value,value,reason,actor_id,command_id) "+
     "VALUES(?,?,?,?,?,?,?::jsonb,?::jsonb,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),module,key,version+1,now.isEmpty()?null:now.getFirst().get("value"),encoded,
     (String)p.get("reason"),a.actor(),d.commandId());
   }
   return viewOf(a,module);
  });
 }
 public Map<String,Object> change(OperationWorkflow.Actor a,String module,String key,Change c){
  SettingSpec s=spec(module,key);
  a.requireAny(editPermission(module),settingsPermission(module));
  requireBillingSettingsOpen(a,module);
  if(c==null||c.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  String reason=c.reason()==null?"":c.reason().strip();
  if(c.expectedVersion()==null||c.expectedVersion()<0||reason.length()<5||reason.length()>300||reason.chars().anyMatch(x->x<32))
   throw new WorkflowViolation("invalid_setting_value");
  final Object value;
  try{value=s.check(c.value());}catch(IllegalArgumentException e){throw new WorkflowViolation("invalid_setting_value");}
  String encoded=json.writeValueAsString(value);
  store.scoped(a,()->{DecisionJobs.refuseWithoutHolder(jdbc,a,key,encoded);return Boolean.TRUE;});
  if(twoPerson(module,key)||store.scoped(a,()->secondPersonOn(a,module)||switchesOff(a,module,key,value,c.commandId())))return propose(a,module,key,c,encoded,reason);
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,200))::text","facility-settings|"+a.cell()+"|"+a.facility()+"|"+module);
   var replay=jdbc.queryForList("SELECT 1 FROM medicuria_operations.facility_setting_history WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    a.cell(),a.facility(),a.actor(),c.commandId());
   if(!replay.isEmpty()){
    Long same=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.facility_setting_history WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? "+
     "AND module_id=? AND setting_key=? AND version=? AND value=?::jsonb AND reason=?",Long.class,a.cell(),a.facility(),a.actor(),c.commandId(),module,key,c.expectedVersion()+1,encoded,reason);
    if(same==null||same!=1)throw new WorkflowViolation("idempotency_collision");
    return viewOf(a,module);
   }
   var now=jdbc.queryForList("SELECT value::text AS value,version FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=? FOR UPDATE",
    a.cell(),a.facility(),module,key);
   long version=now.isEmpty()?0:((Number)now.getFirst().get("version")).longValue();
   if(version!=c.expectedVersion())throw new WorkflowViolation("stale_version");
   requireColdLimits(a,module,key,value);
   if(now.isEmpty())jdbc.update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,?,?,?::jsonb,?)",
     a.cell(),a.facility(),module,key,encoded,a.actor());
   else jdbc.update("UPDATE medicuria_operations.facility_settings SET value=?::jsonb,version=version+1,updated_by=?,updated_at=clock_timestamp() "+
     "WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=?",encoded,a.actor(),a.cell(),a.facility(),module,key);
   jdbc.update("INSERT INTO medicuria_operations.facility_setting_history(change_id,cell_id,facility_id,module_id,setting_key,version,previous_value,value,reason,actor_id,command_id) "+
    "VALUES(?,?,?,?,?,?,?::jsonb,?::jsonb,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),module,key,version+1,now.isEmpty()?null:now.getFirst().get("value"),encoded,reason,a.actor(),c.commandId());
   return viewOf(a,module);
  });
 }
}
