/**
 * Stateful in-process M19 Billing, Cashier POS, SYSCOHADA General Ledger & Intuit-style Finance Engine
 * for synthetic preview ONLY. Never active when MEDICURIA_OIDC_ISSUER is configured.
 */
import {createHash} from "node:crypto";
import qrcode from "qrcode-generator";

const P = {
  amadou: "a0000001-1111-4111-8111-000000000001",
  aminata: "a0000002-1111-4111-8111-000000000002",
  jean: "a0000003-1111-4111-8111-000000000003",
  fatoumata: "a0000004-1111-4111-8111-000000000004",
  kwame: "a0000005-1111-4111-8111-000000000005",
  mariama: "a0000006-1111-4111-8111-000000000006",
  chidi: "a0000007-1111-4111-8111-000000000007",
  aissatou: "a0000008-1111-4111-8111-000000000008",
  ibrahim: "a0000009-1111-4111-8111-000000000009",
  nadine: "a0000010-1111-4111-8111-000000000010",
};

const PATIENT_LABELS = {
  [P.amadou]: "Amadou Diallo",
  [P.aminata]: "Aminata Sow",
  [P.jean]: "Jean-Baptiste Kouassi",
  [P.fatoumata]: "Fatoumata Bah",
  [P.kwame]: "Kwame Mensah",
  [P.mariama]: "Mariama Camara",
  [P.chidi]: "Chidi Okafor",
  [P.aissatou]: "Aïssatou Ndiaye",
  [P.ibrahim]: "Ibrahim Traoré",
  [P.nadine]: "Nadine Mbarga",
};

const E = {
  amadou: "e0000001-2222-4222-8222-000000000001",
  aminata: "e0000002-2222-4222-8222-000000000002",
};

const nowIso = (offsetMin = 0) => new Date(Date.now() + offsetMin * 60000).toISOString().replace(/\.\d{3}Z$/, "Z");
const makeUuid = (prefix, seq) => {
  const hexPrefix = Array.from(String(prefix))
    .map((c) => (/^[0-9a-f]$/i.test(c) ? c.toLowerCase() : (c.charCodeAt(0) % 16).toString(16)))
    .join("")
    .slice(0, 8)
    .padEnd(8, "0");
  return `${hexPrefix}-1111-4111-8111-${String(seq).padStart(12, "0")}`;
};

function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function currencyDecimals(st, currency = "XAF") {
  const found = st?.currencies?.find((c) => c.code === currency);
  return Number(found?.decimals ?? found?.minor_digits ?? (currency === "XAF" ? 0 : 2));
}

function fmtAmount(minor, currency = "XAF", decimals = 0) {
  const n = Number(minor || 0);
  const abs = Math.abs(n);
  const val = decimals > 0 ? (abs / 10 ** decimals).toFixed(decimals) : String(Math.round(abs));
  const [w, f] = val.split(".");
  const grouped = w.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${n < 0 ? "-" : ""}${grouped}${f ? "," + f : ""} ${currency}`;
}

function fmtMoney(st, minor, currency = "XAF") {
  return fmtAmount(minor, currency, currencyDecimals(st, currency));
}

function signDocument({docNumber, docCode, issuedAt, amountMinor, currency}) {
  const payload = [
    String(docNumber || ""),
    String(docCode || ""),
    String(issuedAt || ""),
    String(amountMinor ?? 0),
    String(currency || "XAF"),
    "MEDICURIA-M19-V1",
  ].join("|");
  const sha256 = createHash("sha256").update(payload).digest("hex");
  return {signature: sha256.slice(0, 16).toUpperCase(), sha256};
}

function makeQrDataUrl(docNumber, signature) {
  const qr = qrcode(0, "M");
  qr.addData(`/verify?doc=${encodeURIComponent(docNumber)}&sig=${encodeURIComponent(signature)}`);
  qr.make();
  return qr.createDataURL(4, 2);
}

function registerIssuedDocument(st, {docNumber, docCode, title, counterparty, amountMinor, currency, issuedAt, issuerName, issuerTaxId, status = "VALID", copyNo = 1}) {
  const key = String(docNumber).trim().toUpperCase();
  const {signature, sha256} = signDocument({docNumber: key, docCode, issuedAt, amountMinor, currency});
  const qrDataUrl = makeQrDataUrl(key, signature);
  const existing = st.issuedDocuments.get(key);
  const rec = {
    docNumber: key,
    docCode,
    title,
    counterparty: counterparty || "—",
    amountMinor: Number(amountMinor || 0),
    currency: currency || "XAF",
    issuedAt,
    issuerName: issuerName || "Hôpital Universitaire Saint-Raphaël",
    issuerTaxId: issuerTaxId || "NIF P092614482011A · RCCM CM-DLA-2021-B-412",
    status,
    copyNo: Math.max(Number(copyNo || 1), Number(existing?.copyNo || 1)),
    signature,
    sha256,
    qrDataUrl,
  };
  st.issuedDocuments.set(key, rec);
  return rec;
}

function buildInitialState() {
  const currencies = [
    {code: "XAF", minor_digits: 0, decimals: 0, status: "ACTIVE"},
    {code: "EUR", minor_digits: 2, decimals: 2, status: "ACTIVE"},
  ];

  // Plan Comptable Général OHADA (SYSCOHADA Révisé) — Secteur Hospitalier
  const ledgerAccounts = [
    {code: "1011", name: "Capital social / Dotation initiale", accountType: "EQUITY", normalSide: "CREDIT", syscohadaClass: 1, status: "ACTIVE"},
    {code: "121", name: "Report à nouveau créditeur", accountType: "EQUITY", normalSide: "CREDIT", syscohadaClass: 1, status: "ACTIVE"},
    {code: "2444", name: "Matériel médical & biomédical", accountType: "ASSET", normalSide: "DEBIT", syscohadaClass: 2, status: "ACTIVE"},
    {code: "321", name: "Stocks médicaments & consommables", accountType: "ASSET", normalSide: "DEBIT", syscohadaClass: 3, status: "ACTIVE"},
    {code: "4011", name: "Fournisseurs d'exploitation", accountType: "LIABILITY", normalSide: "CREDIT", syscohadaClass: 4, status: "ACTIVE"},
    {code: "4111", name: "Clients — Patients", accountType: "ASSET", normalSide: "DEBIT", syscohadaClass: 4, status: "ACTIVE"},
    {code: "4118", name: "Clients — Assureurs & Tiers-payant", accountType: "ASSET", normalSide: "DEBIT", syscohadaClass: 4, status: "ACTIVE"},
    {code: "4181", name: "Clients — Factures à établir (En-cours hospitalisation)", accountType: "ASSET", normalSide: "DEBIT", syscohadaClass: 4, status: "ACTIVE"},
    {code: "4191", name: "Patients — Avances et acomptes reçus", accountType: "LIABILITY", normalSide: "CREDIT", syscohadaClass: 4, status: "ACTIVE"},
    {code: "422", name: "Personnel — Rémunérations dues", accountType: "LIABILITY", normalSide: "CREDIT", syscohadaClass: 4, status: "ACTIVE"},
    {code: "4432", name: "TVA facturée sur prestations", accountType: "LIABILITY", normalSide: "CREDIT", syscohadaClass: 4, status: "ACTIVE"},
    {code: "4452", name: "TVA récupérable sur achats & services", accountType: "ASSET", normalSide: "DEBIT", syscohadaClass: 4, status: "ACTIVE"},
    {code: "4718", name: "Règlements assureurs en attente de lettrage", accountType: "ASSET", normalSide: "DEBIT", syscohadaClass: 4, status: "ACTIVE"},
    {code: "5211", name: "Banque BICEC — Compte courant", accountType: "ASSET", normalSide: "DEBIT", syscohadaClass: 5, status: "ACTIVE"},
    {code: "5311", name: "Mobile Money (MTN / Orange Money)", accountType: "ASSET", normalSide: "DEBIT", syscohadaClass: 5, status: "ACTIVE"},
    {code: "5711", name: "Caisse centrale — Hôpital", accountType: "ASSET", normalSide: "DEBIT", syscohadaClass: 5, status: "ACTIVE"},
    {code: "585", name: "Virements internes de trésorerie", accountType: "ASSET", normalSide: "DEBIT", syscohadaClass: 5, status: "ACTIVE"},
    {code: "6011", name: "Achats de médicaments & réactifs", accountType: "EXPENSE", normalSide: "DEBIT", syscohadaClass: 6, status: "ACTIVE"},
    {code: "6051", name: "Eau, électricité & fluides médicaux", accountType: "EXPENSE", normalSide: "DEBIT", syscohadaClass: 6, status: "ACTIVE"},
    {code: "613", name: "Maintenance biomédicale & locations", accountType: "EXPENSE", normalSide: "DEBIT", syscohadaClass: 6, status: "ACTIVE"},
    {code: "627", name: "Frais bancaires & commissions Mobile Money", accountType: "EXPENSE", normalSide: "DEBIT", syscohadaClass: 6, status: "ACTIVE"},
    {code: "661", name: "Charges de personnel médical & soignant", accountType: "EXPENSE", normalSide: "DEBIT", syscohadaClass: 6, status: "ACTIVE"},
    {code: "7061", name: "Prestations de consultations médicales", accountType: "REVENUE", normalSide: "CREDIT", syscohadaClass: 7, status: "ACTIVE"},
    {code: "7062", name: "Examens de laboratoire & imagerie", accountType: "REVENUE", normalSide: "CREDIT", syscohadaClass: 7, status: "ACTIVE"},
    {code: "7063", name: "Actes chirurgicaux & hospitalisation", accountType: "REVENUE", normalSide: "CREDIT", syscohadaClass: 7, status: "ACTIVE"},
    {code: "7071", name: "Cessions pharmacie & consommables", accountType: "REVENUE", normalSide: "CREDIT", syscohadaClass: 7, status: "ACTIVE"},
  ];

  const systemAccounts = [
    {role: "PATIENT_RECEIVABLE", accountCode: "4111", status: "ACTIVE"},
    {role: "PAYER_RECEIVABLE", accountCode: "4118", status: "ACTIVE"},
    {role: "INPATIENT_WIP", accountCode: "4181", status: "ACTIVE"},
    {role: "PATIENT_ADVANCE", accountCode: "4191", status: "ACTIVE"},
    {role: "PAYER_SETTLEMENT_CLEARING", accountCode: "4718", status: "ACTIVE"},
    {role: "TAX_PAYABLE", accountCode: "4432", status: "ACTIVE"},
  ];

  const taxRates = [
    {code: "EXO_SOINS", rateBp: 0, basisRef: "CGI OHADA Art. 128 — Exonération actes médicaux", status: "ACTIVE"},
    {code: "TVA_1925", rateBp: 1925, basisRef: "CGI TVA 19,25% — Pharmacie & prestations annexes", status: "ACTIVE"},
  ];

  const chargeCodes = [
    {code: "CONS_GEN", description: "Consultation médecine générale", currency: "XAF", taxCode: "EXO_SOINS", revenueAccountCode: "7061", status: "ACTIVE"},
    {code: "CONS_SPEC", description: "Consultation spécialiste", currency: "XAF", taxCode: "EXO_SOINS", revenueAccountCode: "7061", status: "ACTIVE"},
    {code: "LAB_BILAN", description: "Bilan hématologie & biochimie", currency: "XAF", taxCode: "EXO_SOINS", revenueAccountCode: "7062", status: "ACTIVE"},
    {code: "IMG_SCAN", description: "Scanner / Imagerie diagnostique", currency: "XAF", taxCode: "EXO_SOINS", revenueAccountCode: "7062", status: "ACTIVE"},
    {code: "HOSP_JOUR", description: "Hospitalisation standard (jour)", currency: "XAF", taxCode: "EXO_SOINS", revenueAccountCode: "7063", status: "ACTIVE"},
    {code: "BED_STD", description: "Forfait journalier lit médecine / pédiatrie", currency: "XAF", taxCode: "EXO_SOINS", revenueAccountCode: "7063", status: "ACTIVE"},
    {code: "BED_SURG", description: "Forfait journalier lit chirurgie post-op", currency: "XAF", taxCode: "EXO_SOINS", revenueAccountCode: "7063", status: "ACTIVE"},
    {code: "BED_MAT", description: "Forfait journalier maternité / post-natal", currency: "XAF", taxCode: "EXO_SOINS", revenueAccountCode: "7063", status: "ACTIVE"},
    {code: "BED_ICU", description: "Forfait journalier Réanimation / USI", currency: "XAF", taxCode: "EXO_SOINS", revenueAccountCode: "7063", status: "ACTIVE"},
    {code: "ROUND_NURS", description: "Tour de salle infirmier & surveillance", currency: "XAF", taxCode: "EXO_SOINS", revenueAccountCode: "7061", status: "ACTIVE"},
    {code: "ROUND_MD", description: "Visite médicale / Tour multidisciplinaire", currency: "XAF", taxCode: "EXO_SOINS", revenueAccountCode: "7061", status: "ACTIVE"},
    {code: "NURS_PROC", description: "Acte / soin infirmier en salle", currency: "XAF", taxCode: "EXO_SOINS", revenueAccountCode: "7063", status: "ACTIVE"},
    {code: "EMAR_IV", description: "Administration injectable eMAR (IV/IM)", currency: "XAF", taxCode: "TVA_1925", revenueAccountCode: "7071", status: "ACTIVE"},
    {code: "EMAR_PO", description: "Administration orale eMAR (PO)", currency: "XAF", taxCode: "TVA_1925", revenueAccountCode: "7071", status: "ACTIVE"},
    {code: "PHARM_KIT", description: "Kit consommables & pharmacie (TVA)", currency: "XAF", taxCode: "TVA_1925", revenueAccountCode: "7071", status: "ACTIVE"},
  ];

  const tariffPrices = [
    {price_id: "tp-001", charge_code: "CONS_GEN", chargeCode: "CONS_GEN", currency: "XAF", unitPriceMinor: 15000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-002", charge_code: "CONS_SPEC", chargeCode: "CONS_SPEC", currency: "XAF", unitPriceMinor: 25000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-003", charge_code: "LAB_BILAN", chargeCode: "LAB_BILAN", currency: "XAF", unitPriceMinor: 35000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-004", charge_code: "IMG_SCAN", chargeCode: "IMG_SCAN", currency: "XAF", unitPriceMinor: 95000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-005", charge_code: "HOSP_JOUR", chargeCode: "HOSP_JOUR", currency: "XAF", unitPriceMinor: 45000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-006", charge_code: "PHARM_KIT", chargeCode: "PHARM_KIT", currency: "XAF", unitPriceMinor: 20000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-007", charge_code: "BED_STD", chargeCode: "BED_STD", currency: "XAF", unitPriceMinor: 45000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-008", charge_code: "BED_SURG", chargeCode: "BED_SURG", currency: "XAF", unitPriceMinor: 65000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-009", charge_code: "BED_MAT", chargeCode: "BED_MAT", currency: "XAF", unitPriceMinor: 55000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-010", charge_code: "BED_ICU", chargeCode: "BED_ICU", currency: "XAF", unitPriceMinor: 140000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-011", charge_code: "ROUND_NURS", chargeCode: "ROUND_NURS", currency: "XAF", unitPriceMinor: 5000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-012", charge_code: "ROUND_MD", chargeCode: "ROUND_MD", currency: "XAF", unitPriceMinor: 15000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-013", charge_code: "NURS_PROC", chargeCode: "NURS_PROC", currency: "XAF", unitPriceMinor: 8000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-014", charge_code: "EMAR_IV", chargeCode: "EMAR_IV", currency: "XAF", unitPriceMinor: 9500, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-015", charge_code: "EMAR_PO", chargeCode: "EMAR_PO", currency: "XAF", unitPriceMinor: 4500, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
  ];

  const serviceTariffs = [
    {mapping_id: "st-001", source_kind: "CONSULTATION", source_code: "OPD-GEN", charge_code: "CONS_GEN", status: "ACTIVE"},
    {mapping_id: "st-002", source_kind: "LAB_TEST", source_code: "CBC-COMP", charge_code: "LAB_BILAN", status: "ACTIVE"},
    {mapping_id: "st-003", source_kind: "IMAGING", source_code: "CT-CHEST", charge_code: "IMG_SCAN", status: "ACTIVE"},
    {mapping_id: "st-004", source_kind: "BED", source_code: "MED-A", charge_code: "BED_STD", status: "ACTIVE"},
    {mapping_id: "st-005", source_kind: "BED", source_code: "ICU", charge_code: "BED_ICU", status: "ACTIVE"},
    {mapping_id: "st-006", source_kind: "BED", source_code: "SURG-B", charge_code: "BED_SURG", status: "ACTIVE"},
    {mapping_id: "st-007", source_kind: "BED", source_code: "MAT-1", charge_code: "BED_MAT", status: "ACTIVE"},
  ];

  const tenderTypes = [
    {code: "CASH", kind: "CASH", requiresGateway: false, ledgerAccountCode: "5711", status: "ACTIVE"},
    {code: "MOBILE_MONEY", kind: "MOBILE_MONEY", requiresGateway: false, ledgerAccountCode: "5311", status: "ACTIVE"},
    {code: "CARD", kind: "CARD", requiresGateway: false, ledgerAccountCode: "5211", status: "ACTIVE"},
    {code: "BANK_TRANSFER", kind: "BANK_TRANSFER", requiresGateway: false, ledgerAccountCode: "5211", status: "ACTIVE"},
  ];

  const clearancePolicies = [
    {policy_id: "cp-001", routineCheck: true, acceptInsurance: true, acceptCredit: true, acceptExemption: true, maxCoverageDays: 90, creditCurrency: "XAF", maxCreditMinor: 500000, basisRef: "POL-FACT-2026", status: "ACTIVE"},
  ];

  const printTemplates = [
    {templateId: makeUuid("pt000001", 1), docCode: "P11", locale: "fr", issuerName: "Hôpital Universitaire Saint-Raphaël", issuerTaxId: "NIF P092614482011A · RCCM CM-DLA-2021-B-412", issuerAddress: "Boulevard de la République, Akwa, Douala", seriesLabel: "RCP-26", footerText: "Merci pour votre confiance — Document comptable SYSCOHADA", legalNoticeText: "Exonéré de TVA sur actes médicaux (CGI Art. 128)", status: "ACTIVE"},
    {templateId: makeUuid("pt000002", 2), docCode: "P10", locale: "fr", issuerName: "Hôpital Universitaire Saint-Raphaël", issuerTaxId: "NIF P092614482011A · RCCM CM-DLA-2021-B-412", issuerAddress: "Boulevard de la République, Akwa, Douala", seriesLabel: "INV-2026", footerText: "Règlement par espèces, Mobile Money ou virement BICEC", legalNoticeText: "Facture normalisée SYSCOHADA", status: "ACTIVE"},
    {templateId: makeUuid("pt000003", 3), docCode: "DOC-M19-03", locale: "fr", issuerName: "Hôpital Universitaire Saint-Raphaël", issuerTaxId: "NIF P092614482011A", issuerAddress: "Boulevard de la République, Akwa, Douala", seriesLabel: "Z-CAISSE", footerText: "Contrôle contradictoire fin de poste", legalNoticeText: "Audit caisse SYSCOHADA", status: "ACTIVE"},
    {templateId: makeUuid("pt000004", 4), docCode: "DOC-M19-05", locale: "fr", issuerName: "Hôpital Universitaire Saint-Raphaël", issuerTaxId: "NIF P092614482011A · RCCM CM-DLA-2021-B-412", issuerAddress: "Boulevard de la République, Akwa, Douala", seriesLabel: "DEP-2026", footerText: "Acompte / Provision hospitalisation (Compte OHADA 4191)", legalNoticeText: "Imputable sur facture intermédiaire ou de sortie", status: "ACTIVE"},
  ];

  const accounts = [
    {accountId: "ac100001-1111-4111-8111-000000000001", patientRef: P.amadou, encounterRef: E.amadou, visitRef: null, currency: "XAF", status: "OPEN", folioType: "INPATIENT_FOLIO", wardCode: "MED-A", bedCode: "A-104", admittedAt: nowIso(-2900), chargedMinor: 244500},
    {accountId: "ac100002-1111-4111-8111-000000000002", patientRef: P.aminata, encounterRef: E.aminata, visitRef: null, currency: "XAF", status: "OPEN", folioType: "INPATIENT_FOLIO", wardCode: "MED-A", bedCode: "A-107", admittedAt: nowIso(-1500), chargedMinor: 142500},
    {accountId: "ac100003-1111-4111-8111-000000000003", patientRef: P.chidi, encounterRef: "e0000007-2222-4222-8222-000000000007", visitRef: null, currency: "XAF", status: "OPEN", folioType: "INPATIENT_FOLIO", wardCode: "SURG-B", bedCode: "B-204", admittedAt: nowIso(-1120), chargedMinor: 410000},
    {accountId: "ac100004-1111-4111-8111-000000000004", patientRef: P.kwame, encounterRef: "e0000005-2222-4222-8222-000000000005", visitRef: null, currency: "XAF", status: "OPEN", folioType: "INPATIENT_FOLIO", wardCode: "SURG-B", bedCode: "B-202", admittedAt: nowIso(-180), chargedMinor: 149500},
    {accountId: "ac100005-1111-4111-8111-000000000005", patientRef: P.jean, encounterRef: "e0000003-2222-4222-8222-000000000003", visitRef: null, currency: "XAF", status: "OPEN", folioType: "INPATIENT_FOLIO", wardCode: "ICU", bedCode: "ICU-02", admittedAt: nowIso(-4300), chargedMinor: 444500},
    {accountId: "ac100006-1111-4111-8111-000000000006", patientRef: P.ibrahim, encounterRef: "e0000009-2222-4222-8222-000000000009", visitRef: null, currency: "XAF", status: "OPEN", folioType: "INPATIENT_FOLIO", wardCode: "ICU", bedCode: "ICU-01", admittedAt: nowIso(-2100), chargedMinor: 280000},
    {accountId: "ac100007-1111-4111-8111-000000000007", patientRef: P.fatoumata, encounterRef: "e0000004-2222-4222-8222-000000000004", visitRef: null, currency: "XAF", status: "OPEN", folioType: "INPATIENT_FOLIO", wardCode: "MAT-1", bedCode: "M-203", admittedAt: nowIso(-620), chargedMinor: 60000},
    {accountId: "ac100008-1111-4111-8111-000000000008", patientRef: P.aissatou, encounterRef: "e0000008-2222-4222-8222-000000000008", visitRef: null, currency: "XAF", status: "OPEN", folioType: "INPATIENT_FOLIO", wardCode: "MED-A", bedCode: "A-102", admittedAt: nowIso(-940), chargedMinor: 45000},
    {accountId: "ac100009-1111-4111-8111-000000000009", patientRef: P.mariama, encounterRef: "e0000006-2222-4222-8222-000000000006", visitRef: null, currency: "XAF", status: "OPEN", folioType: "INPATIENT_FOLIO", wardCode: "PED-1", bedCode: "P-102", admittedAt: nowIso(-420), chargedMinor: 45000},
    {accountId: "ac100010-1111-4111-8111-000000000010", patientRef: P.nadine, encounterRef: "e0000010-2222-4222-8222-000000000010", visitRef: null, currency: "XAF", status: "OPEN", folioType: "INPATIENT_FOLIO", wardCode: "MAT-1", bedCode: "M-201", admittedAt: nowIso(-360), chargedMinor: 55000},
  ];

  const charges = [
    {chargeId: "c1000001-1111-4111-8111-000000000001", accountId: accounts[0].accountId, patientRef: P.amadou, chargeCode: "IMG_SCAN", description: "Scanner / Imagerie diagnostique", quantity: 1, netMinor: 95000, taxMinor: 0, revenueAccountCode: "7062", currency: "XAF", status: "INVOICED", wipPosted: false, sourceKind: "IMAGING", sourceRef: "CT-2026-041", createdBy: "billing", createdAt: nowIso(-2880), version: 2},
    {chargeId: "c1000002-1111-4111-8111-000000000002", accountId: accounts[0].accountId, patientRef: P.amadou, chargeCode: "HOSP_JOUR", description: "Hospitalisation standard (jour)", quantity: 2, netMinor: 90000, taxMinor: 0, revenueAccountCode: "7063", currency: "XAF", status: "INVOICED", wipPosted: false, sourceKind: "BED", sourceRef: "MED-A-104", createdBy: "billing", createdAt: nowIso(-2880), version: 2},
    {chargeId: "c1000003-1111-4111-8111-000000000003", accountId: accounts[1].accountId, patientRef: P.aminata, chargeCode: "LAB_BILAN", description: "Bilan hématologie & biochimie", quantity: 2, netMinor: 70000, taxMinor: 0, revenueAccountCode: "7062", currency: "XAF", status: "INVOICED", wipPosted: false, sourceKind: "LAB_TEST", sourceRef: "LAB-8821", createdBy: "billing", createdAt: nowIso(-1500), version: 2},
    {chargeId: "c1000004-1111-4111-8111-000000000004", accountId: accounts[1].accountId, patientRef: P.aminata, chargeCode: "PHARM_KIT", description: "Kit consommables & pharmacie (TVA)", quantity: 1, netMinor: 18868, taxMinor: 3632, revenueAccountCode: "7071", currency: "XAF", status: "INVOICED", wipPosted: false, sourceKind: "DISPENSE", sourceRef: "RX-4420", createdBy: "billing", createdAt: nowIso(-1500), version: 2},
    {chargeId: "c1000005-1111-4111-8111-000000000005", accountId: accounts[2].accountId, patientRef: P.chidi, chargeCode: "HOSP_JOUR", description: "Hospitalisation standard (jour)", quantity: 7, netMinor: 315000, taxMinor: 0, revenueAccountCode: "7063", currency: "XAF", status: "INVOICED", wipPosted: false, sourceKind: "BED", sourceRef: "SURG-B-211", createdBy: "billing", createdAt: nowIso(-1120), version: 1},
    {chargeId: "c1000006-1111-4111-8111-000000000006", accountId: accounts[2].accountId, patientRef: P.chidi, chargeCode: "CONS_SPEC", description: "Consultation spécialiste", quantity: 1, netMinor: 25000, taxMinor: 0, revenueAccountCode: "7061", currency: "XAF", status: "INVOICED", wipPosted: false, sourceKind: "CONSULTATION", sourceRef: "OPD-SPC-09", createdBy: "billing", createdAt: nowIso(-1120), version: 1},
    {chargeId: "c1000007-1111-4111-8111-000000000007", accountId: accounts[3].accountId, patientRef: P.kwame, chargeCode: "CONS_SPEC", description: "Consultation spécialiste", quantity: 3, netMinor: 75000, taxMinor: 0, revenueAccountCode: "7061", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "CONSULTATION", sourceRef: "OPD-SPC-14", createdBy: "billing", createdAt: nowIso(-180), version: 1},
    // Live unbilled inpatient WIP charges (4181) across admitted patients
    {chargeId: "c1000008-1111-4111-8111-000000000008", accountId: accounts[0].accountId, patientRef: P.amadou, chargeCode: "BED_STD", description: "Forfait journalier lit A-104 (MED-A · J3)", quantity: 1, netMinor: 45000, taxMinor: 0, revenueAccountCode: "7063", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "BED_DAY", sourceRef: "WIP-AMADOU-BED3", createdBy: "ward-census", createdAt: nowIso(-240), version: 1},
    {chargeId: "c1000009-1111-4111-8111-000000000009", accountId: accounts[0].accountId, patientRef: P.amadou, chargeCode: "ROUND_NURS", description: "Tour de salle infirmier · Clarisse Ndongo (RN)", quantity: 1, netMinor: 5000, taxMinor: 0, revenueAccountCode: "7061", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "WARD_ROUND", sourceRef: "WIP-AMADOU-RND1", createdBy: "Clarisse Ndongo (RN)", createdAt: nowIso(-135), version: 1},
    {chargeId: "c1000010-1111-4111-8111-000000000010", accountId: accounts[0].accountId, patientRef: P.amadou, chargeCode: "EMAR_IV", description: "eMAR IV: Labetalol / Ceftriaxone 1 g IV", quantity: 1, netMinor: 7966, taxMinor: 1534, revenueAccountCode: "7071", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "EMAR_DOSE", sourceRef: "WIP-AMADOU-EMAR1", createdBy: "Clarisse Ndongo (RN)", createdAt: nowIso(-95), version: 1},
    {chargeId: "c1000011-1111-4111-8111-000000000011", accountId: accounts[1].accountId, patientRef: P.aminata, chargeCode: "BED_STD", description: "Forfait journalier lit A-107 (MED-A · Sortie J2)", quantity: 1, netMinor: 45000, taxMinor: 0, revenueAccountCode: "7063", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "BED_DAY", sourceRef: "WIP-AMINATA-BED2", createdBy: "ward-census", createdAt: nowIso(-190), version: 1},
    {chargeId: "c1000012-1111-4111-8111-000000000012", accountId: accounts[1].accountId, patientRef: P.aminata, chargeCode: "ROUND_NURS", description: "Tour de salle & éducation sortie", quantity: 1, netMinor: 5000, taxMinor: 0, revenueAccountCode: "7061", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "WARD_ROUND", sourceRef: "WIP-AMINATA-RND1", createdBy: "Clarisse Ndongo (RN)", createdAt: nowIso(-55), version: 1},
    {chargeId: "c1000013-1111-4111-8111-000000000013", accountId: accounts[2].accountId, patientRef: P.chidi, chargeCode: "BED_SURG", description: "Forfait journalier lit B-204 (SURG-B · Surveillance)", quantity: 1, netMinor: 65000, taxMinor: 0, revenueAccountCode: "7063", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "BED_DAY", sourceRef: "WIP-CHIDI-BED8", createdBy: "ward-census", createdAt: nowIso(-150), version: 1},
    {chargeId: "c1000014-1111-4111-8111-000000000014", accountId: accounts[2].accountId, patientRef: P.chidi, chargeCode: "ROUND_NURS", description: "Tour de salle post-opératoire B-204", quantity: 1, netMinor: 5000, taxMinor: 0, revenueAccountCode: "7061", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "WARD_ROUND", sourceRef: "WIP-CHIDI-RND1", createdBy: "Pauline Mbock (RN)", createdAt: nowIso(-50), version: 1},
    {chargeId: "c1000015-1111-4111-8111-000000000015", accountId: accounts[3].accountId, patientRef: P.kwame, chargeCode: "BED_SURG", description: "Forfait journalier lit B-202 (SURG-B)", quantity: 1, netMinor: 65000, taxMinor: 0, revenueAccountCode: "7063", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "BED_DAY", sourceRef: "WIP-KWAME-BED1", createdBy: "ward-census", createdAt: nowIso(-170), version: 1},
    {chargeId: "c1000016-1111-4111-8111-000000000016", accountId: accounts[3].accountId, patientRef: P.kwame, chargeCode: "EMAR_IV", description: "eMAR IV: Paracetamol 1 g IV post-op", quantity: 1, netMinor: 7966, taxMinor: 1534, revenueAccountCode: "7071", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "EMAR_DOSE", sourceRef: "WIP-KWAME-EMAR1", createdBy: "Pauline Mbock (RN)", createdAt: nowIso(-140), version: 1},
    {chargeId: "c1000017-1111-4111-8111-000000000017", accountId: accounts[4].accountId, patientRef: P.jean, chargeCode: "BED_ICU", description: "Séjour Réanimation ICU-02 (3 jours)", quantity: 3, netMinor: 420000, taxMinor: 0, revenueAccountCode: "7063", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "BED_DAY", sourceRef: "WIP-JEAN-ICU3", createdBy: "ward-census", createdAt: nowIso(-430), version: 1},
    {chargeId: "c1000018-1111-4111-8111-000000000018", accountId: accounts[4].accountId, patientRef: P.jean, chargeCode: "ROUND_MD", description: "Tour multidisciplinaire USI · Dr. M. Ndiaye", quantity: 1, netMinor: 15000, taxMinor: 0, revenueAccountCode: "7061", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "WARD_ROUND", sourceRef: "WIP-JEAN-RND1", createdBy: "Dr. M. Ndiaye", createdAt: nowIso(-75), version: 1},
    {chargeId: "c1000019-1111-4111-8111-000000000019", accountId: accounts[4].accountId, patientRef: P.jean, chargeCode: "EMAR_IV", description: "eMAR IV: Piperacillin-Tazobactam 4.5 g IV", quantity: 1, netMinor: 7966, taxMinor: 1534, revenueAccountCode: "7071", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "EMAR_DOSE", sourceRef: "WIP-JEAN-EMAR1", createdBy: "Sonia Tchoumba (ICU RN)", createdAt: nowIso(-40), version: 1},
    {chargeId: "c1000020-1111-4111-8111-000000000020", accountId: accounts[5].accountId, patientRef: P.ibrahim, chargeCode: "BED_ICU", description: "Séjour Réanimation ICU-01 (2 jours)", quantity: 2, netMinor: 280000, taxMinor: 0, revenueAccountCode: "7063", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "BED_DAY", sourceRef: "WIP-IBRAHIM-ICU2", createdBy: "ward-census", createdAt: nowIso(-300), version: 1},
    {chargeId: "c1000021-1111-4111-8111-000000000021", accountId: accounts[6].accountId, patientRef: P.fatoumata, chargeCode: "BED_MAT", description: "Forfait journalier Maternité M-203", quantity: 1, netMinor: 55000, taxMinor: 0, revenueAccountCode: "7063", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "BED_DAY", sourceRef: "WIP-FATOUMATA-MAT1", createdBy: "ward-census", createdAt: nowIso(-220), version: 1},
    {chargeId: "c1000022-1111-4111-8111-000000000022", accountId: accounts[6].accountId, patientRef: P.fatoumata, chargeCode: "ROUND_NURS", description: "Tour sage-femme M-203 · Hélène Foka", quantity: 1, netMinor: 5000, taxMinor: 0, revenueAccountCode: "7061", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "WARD_ROUND", sourceRef: "WIP-FATOUMATA-RND1", createdBy: "Hélène Foka (Midwife)", createdAt: nowIso(-130), version: 1},
    {chargeId: "c1000023-1111-4111-8111-000000000023", accountId: accounts[7].accountId, patientRef: P.aissatou, chargeCode: "BED_STD", description: "Forfait journalier lit A-102 (MED-A)", quantity: 1, netMinor: 45000, taxMinor: 0, revenueAccountCode: "7063", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "BED_DAY", sourceRef: "WIP-AISSATOU-BED1", createdBy: "ward-census", createdAt: nowIso(-180), version: 1},
    {chargeId: "c1000024-1111-4111-8111-000000000024", accountId: accounts[8].accountId, patientRef: P.mariama, chargeCode: "BED_STD", description: "Forfait journalier Pédiatrie P-102", quantity: 1, netMinor: 45000, taxMinor: 0, revenueAccountCode: "7063", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "BED_DAY", sourceRef: "WIP-MARIAMA-BED1", createdBy: "ward-census", createdAt: nowIso(-160), version: 1},
    {chargeId: "c1000025-1111-4111-8111-000000000025", accountId: accounts[9].accountId, patientRef: P.nadine, chargeCode: "BED_MAT", description: "Forfait journalier Maternité M-201", quantity: 1, netMinor: 55000, taxMinor: 0, revenueAccountCode: "7063", currency: "XAF", status: "POSTED", wipPosted: true, sourceKind: "BED_DAY", sourceRef: "WIP-NADINE-MAT1", createdBy: "ward-census", createdAt: nowIso(-140), version: 1},
  ];

  // Patient Advance Deposits (4191)
  const deposits = [
    {
      depositId: "dep00001-1111-4111-8111-000000000001",
      accountId: accounts[4].accountId,
      patientRef: P.jean,
      receiptNumber: "DEP-2026-0401",
      tenderCode: "MOBILE_MONEY",
      externalRef: "MTN-CM-771029",
      amountMinor: 250000,
      appliedMinor: 0,
      currency: "XAF",
      note: "Provision admission Réanimation ICU-02",
      status: "CONFIRMED",
      collectedBy: "Guichet Principal 01",
      issuedAt: nowIso(-4200),
    },
    {
      depositId: "dep00002-1111-4111-8111-000000000002",
      accountId: accounts[2].accountId,
      patientRef: P.chidi,
      receiptNumber: "DEP-2026-0402",
      tenderCode: "BANK_TRANSFER",
      externalRef: "VIR-BICEC-99102",
      amountMinor: 150000,
      appliedMinor: 0,
      currency: "XAF",
      note: "Provision bloc & séjour chirurgie SURG-B",
      status: "CONFIRMED",
      collectedBy: "Guichet Principal 01",
      issuedAt: nowIso(-1100),
    },
  ];

  const invoices = [
    {
      invoiceId: "b1000001-1111-4111-8111-000000000001",
      accountId: accounts[0].accountId,
      invoiceNumber: "INV-2026-0812",
      patientRef: P.amadou,
      status: "ISSUED",
      currency: "XAF",
      subtotalMinor: 185000,
      taxMinor: 0,
      totalMinor: 185000,
      payerAllocatedMinor: 120000,
      patientDueMinor: 65000,
      issuedAt: nowIso(-28800), // 20 days ago -> 0-30 bucket
      dueDate: nowIso(-14400),
      createdBy: "billing",
      version: 2,
      disputeOpen: false,
      lines: [
        {lineNo: 1, chargeCode: "IMG_SCAN", revenueAccountCode: "7062", description: "Scanner / Imagerie diagnostique", quantity: 1, netMinor: 95000, taxMinor: 0},
        {lineNo: 2, chargeCode: "HOSP_JOUR", revenueAccountCode: "7063", description: "Hospitalisation standard (jour)", quantity: 2, netMinor: 90000, taxMinor: 0},
      ],
      allocations: [
        {allocationId: "a2000001-1111-4111-8111-000000000001", payerRef: "CNPS / NSIA Santé Cameroun", amountMinor: 120000, status: "ALLOCATED"},
      ],
    },
    {
      invoiceId: "b1000002-1111-4111-8111-000000000002",
      accountId: accounts[1].accountId,
      invoiceNumber: "INV-2026-0815",
      patientRef: P.aminata,
      status: "ISSUED",
      currency: "XAF",
      subtotalMinor: 88868,
      taxMinor: 3632,
      totalMinor: 92500,
      payerAllocatedMinor: 0,
      patientDueMinor: 92500,
      issuedAt: nowIso(-57600), // 40 days ago -> 31-60 bucket
      dueDate: nowIso(-43200),
      createdBy: "billing",
      version: 1,
      disputeOpen: false,
      lines: [
        {lineNo: 1, chargeCode: "LAB_BILAN", revenueAccountCode: "7062", description: "Bilan hématologie & biochimie", quantity: 2, netMinor: 70000, taxMinor: 0},
        {lineNo: 2, chargeCode: "PHARM_KIT", revenueAccountCode: "7071", description: "Kit consommables & pharmacie (TVA 19,25%)", quantity: 1, netMinor: 18868, taxMinor: 3632},
      ],
      allocations: [],
    },
    {
      invoiceId: "b1000003-1111-4111-8111-000000000003",
      accountId: accounts[2].accountId,
      invoiceNumber: "INV-2026-0819",
      patientRef: P.chidi,
      status: "DRAFT",
      currency: "XAF",
      subtotalMinor: 340000,
      taxMinor: 0,
      totalMinor: 340000,
      payerAllocatedMinor: 220000,
      patientDueMinor: 120000,
      issuedAt: nowIso(-180),
      dueDate: nowIso(20160),
      createdBy: "billing",
      version: 1,
      disputeOpen: false,
      lines: [
        {lineNo: 1, chargeCode: "HOSP_JOUR", revenueAccountCode: "7063", description: "Hospitalisation standard (jour)", quantity: 7, netMinor: 315000, taxMinor: 0},
        {lineNo: 2, chargeCode: "CONS_SPEC", revenueAccountCode: "7061", description: "Consultation spécialiste", quantity: 1, netMinor: 25000, taxMinor: 0},
      ],
      allocations: [
        {allocationId: "a2000002-1111-4111-8111-000000000002", payerRef: "Activa Assurances", amountMinor: 220000, status: "ALLOCATED"},
      ],
    },
    {
      invoiceId: "b1000004-1111-4111-8111-000000000004",
      accountId: accounts[3].accountId,
      invoiceNumber: "ORD-RX-0821",
      patientRef: P.kwame,
      status: "ISSUED",
      orderCategory: "MEDICATION",
      orderSummary: "Artemether-Lumefantrine 20/120 mg (Rx)",
      orderRef: "rx-004",
      currency: "XAF",
      subtotalMinor: 6500,
      taxMinor: 0,
      totalMinor: 6500,
      payerAllocatedMinor: 0,
      patientDueMinor: 6500,
      issuedAt: nowIso(-25),
      dueDate: nowIso(1440),
      createdBy: "Dr. M. Ndiaye",
      version: 1,
      disputeOpen: false,
      lines: [
        {lineNo: 1, chargeCode: "PHARM_KIT", revenueAccountCode: "7071", description: "Artemether-Lumefantrine 20/120 mg Tab × 24", quantity: 1, netMinor: 6500, taxMinor: 0},
      ],
      allocations: [],
    },
    {
      invoiceId: "b1000005-1111-4111-8111-000000000005",
      accountId: accounts[0].accountId,
      invoiceNumber: "ORD-LAB-0822",
      patientRef: P.fatoumata,
      status: "ISSUED",
      orderCategory: "LAB_TEST",
      orderSummary: "Malaria Thick Film & Full Blood Count (CBC)",
      orderRef: "LAB-8890",
      currency: "XAF",
      subtotalMinor: 15000,
      taxMinor: 0,
      totalMinor: 15000,
      payerAllocatedMinor: 0,
      patientDueMinor: 15000,
      issuedAt: nowIso(-18),
      dueDate: nowIso(1440),
      createdBy: "Dr. M. Ndiaye",
      version: 1,
      disputeOpen: false,
      lines: [
        {lineNo: 1, chargeCode: "LAB_BILAN", revenueAccountCode: "7062", description: "Malaria Thick Film & Full Blood Count (CBC)", quantity: 1, netMinor: 15000, taxMinor: 0},
      ],
      allocations: [],
    },
    {
      invoiceId: "b1000006-1111-4111-8111-000000000006",
      accountId: accounts[0].accountId,
      invoiceNumber: "ORD-IMG-0823",
      patientRef: P.jean,
      status: "ISSUED",
      orderCategory: "IMAGING",
      orderSummary: "Chest X-Ray (PA & Lateral)",
      orderRef: "IMG-9041",
      currency: "XAF",
      subtotalMinor: 20000,
      taxMinor: 0,
      totalMinor: 20000,
      payerAllocatedMinor: 0,
      patientDueMinor: 20000,
      issuedAt: nowIso(-10),
      dueDate: nowIso(1440),
      createdBy: "Dr. M. Ndiaye",
      version: 1,
      disputeOpen: false,
      lines: [
        {lineNo: 1, chargeCode: "IMG_SCAN", revenueAccountCode: "7062", description: "Chest X-Ray (PA & Lateral) [CR]", quantity: 1, netMinor: 20000, taxMinor: 0},
      ],
      allocations: [],
    },
  ];

  const payments = [
    {
      paymentId: "d1000001-1111-4111-8111-000000000001",
      invoiceId: invoices[0].invoiceId,
      invoiceNumber: "INV-2026-0812",
      receiptNumber: "RCP-26-410",
      patientRef: P.amadou,
      tenderCode: "MOBILE_MONEY",
      externalRef: "OM-CM-992841",
      amountMinor: 120000,
      currency: "XAF",
      status: "CONFIRMED",
      verified: true,
      balanceAfterMinor: 65000,
      issuedAt: nowIso(-120),
      createdAt: nowIso(-120),
    },
    {
      paymentId: "d1000002-1111-4111-8111-000000000002",
      invoiceId: null,
      invoiceNumber: "INV-2026-0810",
      receiptNumber: "RCP-26-411",
      patientRef: P.jean,
      tenderCode: "CASH",
      amountMinor: 45000,
      receivedMinor: 50000,
      changeMinor: 5000,
      currency: "XAF",
      status: "CONFIRMED",
      verified: true,
      balanceAfterMinor: 0,
      issuedAt: nowIso(-55),
      createdAt: nowIso(-55),
    },
  ];

  const shifts = [
    {
      shiftId: "f5000001-1111-4111-8111-000000000001",
      openedAt: nowIso(-180),
      cashierId: "99999999-9999-4999-8999-999999999901",
      cashierLabel: "Guichet Principal 01",
      status: "OPEN",
      currency: "XAF",
      openingFloatMinor: 50000,
      cashCollectedMinor: 45000,
      cashRefundedMinor: 0,
      expectedCashMinor: 95000,
      varianceMinor: null,
    },
  ];

  const disputes = [];
  const refunds = [];
  const coverages = [];

  // Expenses & Vendor Bills (QuickBooks A/P + SYSCOHADA Class 6 + 4452 + 4011)
  const expenses = [
    {
      expenseId: "exp-2026-001",
      billNumber: "FRN-UBIPHARM-418",
      vendorName: "Ubipharm Cameroun SA",
      categoryCode: "6011",
      description: "Réapprovisionnement antibiotiques & solutés IV",
      netMinor: 420000,
      taxMinor: 80850,
      totalMinor: 500850,
      currency: "XAF",
      billDate: nowIso(-21600), // 15 days ago
      dueDate: nowIso(21600),
      status: "APPROVED", // awaiting payment
      paidTenderCode: null,
      paidAt: null,
    },
    {
      expenseId: "exp-2026-002",
      billNumber: "ENEO-DLA-0426",
      vendorName: "ENEO Cameroun",
      categoryCode: "6051",
      description: "Facture électricité bâtiment principal & bloc opératoire",
      netMinor: 160000,
      taxMinor: 30800,
      totalMinor: 190800,
      currency: "XAF",
      billDate: nowIso(-14400),
      dueDate: nowIso(-1440),
      status: "PAID",
      paidTenderCode: "BANK_TRANSFER",
      paidAt: nowIso(-2880),
    },
    {
      expenseId: "exp-2026-003",
      billNumber: "BIO-MAINT-109",
      vendorName: "MedTech Maintenance SARL",
      categoryCode: "613",
      description: "Calibration mensuelle analyseur hématologie & scanner",
      netMinor: 125000,
      taxMinor: 24063,
      totalMinor: 149063,
      currency: "XAF",
      billDate: nowIso(-7200),
      dueDate: nowIso(7200),
      status: "DRAFT",
      paidTenderCode: null,
      paidAt: null,
    },
  ];

  // Bank / Mobile Money / Cash Reconciliations
  const reconciliations = [
    {
      reconciliationId: "rec-bicec-2026-03",
      accountCode: "5211",
      accountName: "Banque BICEC — Compte courant",
      periodLabel: "2026-03",
      statementDate: nowIso(-7200),
      statementEndingMinor: 4809200,
      bookBalanceMinor: 4809200,
      differenceMinor: 0,
      clearedEntryIds: ["je-001", "je-004", "je-006"],
      status: "CLOSED",
      closedAt: nowIso(-7100),
    },
    {
      reconciliationId: "rec-momo-2026-04",
      accountCode: "5311",
      accountName: "Mobile Money (MTN / Orange Money)",
      periodLabel: "2026-04",
      statementDate: nowIso(0),
      statementEndingMinor: 370000,
      bookBalanceMinor: 370000,
      differenceMinor: 0,
      clearedEntryIds: ["je-006", "je-010"],
      status: "OPEN",
      closedAt: null,
    },
  ];

  // Balanced SYSCOHADA Double-Entry General Ledger (Journaux Auxiliaires)
  const journals = [
    {
      entryId: "je-001",
      entryNumber: "OD-2026-0001",
      journalCode: "OD",
      postedAt: nowIso(-86400),
      reference: "OUV-2026",
      label: "Reprise à nouveau bilan d'ouverture SYSCOHADA 2026",
      currency: "XAF",
      lines: [
        {accountCode: "2444", label: "Matériel médical", debitMinor: 12500000, creditMinor: 0},
        {accountCode: "321", label: "Stocks pharmacie", debitMinor: 2400000, creditMinor: 0},
        {accountCode: "5211", label: "Banque BICEC", debitMinor: 5000000, creditMinor: 0},
        {accountCode: "5711", label: "Caisse centrale", debitMinor: 50000, creditMinor: 0},
        {accountCode: "1011", label: "Capital & dotation", debitMinor: 0, creditMinor: 18500000},
        {accountCode: "121", label: "Report à nouveau", debitMinor: 0, creditMinor: 1450000},
      ],
    },
    {
      entryId: "je-002",
      entryNumber: "VT-2026-0812",
      journalCode: "VT",
      postedAt: nowIso(-28800),
      reference: "INV-2026-0812",
      label: "Facturation patient Amadou Diallo + Part assureur CNPS/NSIA",
      currency: "XAF",
      lines: [
        {accountCode: "4111", label: "Client Amadou Diallo", debitMinor: 65000, creditMinor: 0},
        {accountCode: "4118", label: "Assureur CNPS / NSIA", debitMinor: 120000, creditMinor: 0},
        {accountCode: "7062", label: "Imagerie Scanner", debitMinor: 0, creditMinor: 95000},
        {accountCode: "7063", label: "Hospitalisation", debitMinor: 0, creditMinor: 90000},
      ],
    },
    {
      entryId: "je-003",
      entryNumber: "VT-2026-0815",
      journalCode: "VT",
      postedAt: nowIso(-57600),
      reference: "INV-2026-0815",
      label: "Facturation patient Aminata Sow (avec TVA 19,25% pharmacie)",
      currency: "XAF",
      lines: [
        {accountCode: "4111", label: "Client Aminata Sow", debitMinor: 92500, creditMinor: 0},
        {accountCode: "7062", label: "Analyses laboratoire", debitMinor: 0, creditMinor: 70000},
        {accountCode: "7071", label: "Cession pharmacie HT", debitMinor: 0, creditMinor: 18868},
        {accountCode: "4432", label: "TVA facturée 19,25%", debitMinor: 0, creditMinor: 3632},
      ],
    },
    {
      entryId: "je-004",
      entryNumber: "AC-2026-0418",
      journalCode: "AC",
      postedAt: nowIso(-21600),
      reference: "FRN-UBIPHARM-418",
      label: "Achat médicaments Ubipharm Cameroun SA",
      currency: "XAF",
      lines: [
        {accountCode: "6011", label: "Achats médicaments HT", debitMinor: 420000, creditMinor: 0},
        {accountCode: "4452", label: "TVA récupérable 19,25%", debitMinor: 80850, creditMinor: 0},
        {accountCode: "4011", label: "Fournisseur Ubipharm", debitMinor: 0, creditMinor: 500850},
      ],
    },
    {
      entryId: "je-005",
      entryNumber: "AC-2026-0426",
      journalCode: "AC",
      postedAt: nowIso(-14400),
      reference: "ENEO-DLA-0426",
      label: "Facture électricité ENEO + Règlement virement BICEC",
      currency: "XAF",
      lines: [
        {accountCode: "6051", label: "Électricité HT", debitMinor: 160000, creditMinor: 0},
        {accountCode: "4452", label: "TVA récupérable 19,25%", debitMinor: 30800, creditMinor: 0},
        {accountCode: "5211", label: "Banque BICEC (paiement)", debitMinor: 0, creditMinor: 190800},
      ],
    },
    {
      entryId: "je-006",
      entryNumber: "BQ-2026-0410",
      journalCode: "BQ",
      postedAt: nowIso(-120),
      reference: "RCP-26-410",
      label: "Encaissement Mobile Money #RCP-26-410 — Amadou Diallo",
      currency: "XAF",
      lines: [
        {accountCode: "5311", label: "Mobile Money", debitMinor: 120000, creditMinor: 0},
        {accountCode: "4111", label: "Client Amadou Diallo", debitMinor: 0, creditMinor: 120000},
      ],
    },
    {
      entryId: "je-007",
      entryNumber: "CA-2026-0411",
      journalCode: "CA",
      postedAt: nowIso(-55),
      reference: "RCP-26-411",
      label: "Encaissement espèces caisse #RCP-26-411 — Jean-Baptiste Kouassi",
      currency: "XAF",
      lines: [
        {accountCode: "5711", label: "Caisse centrale", debitMinor: 45000, creditMinor: 0},
        {accountCode: "4111", label: "Client Jean-Baptiste Kouassi", debitMinor: 0, creditMinor: 45000},
      ],
    },
    {
      entryId: "je-008",
      entryNumber: "PA-2026-0331",
      journalCode: "PA",
      postedAt: nowIso(-10080),
      reference: "PAIE-2026-03",
      label: "Salaires mensuels personnel médical & soignant",
      currency: "XAF",
      lines: [
        {accountCode: "661", label: "Rémunérations personnel", debitMinor: 980000, creditMinor: 0},
        {accountCode: "422", label: "Personnel — Rémunérations dues", debitMinor: 0, creditMinor: 980000},
      ],
    },
    {
      entryId: "je-009",
      entryNumber: "VT-2026-0825",
      journalCode: "VT",
      postedAt: nowIso(-120),
      reference: "WIP-HOSP-2026",
      label: "En-cours hospitalisation patients admis (journées, tours & eMAR)",
      currency: "XAF",
      lines: [
        {accountCode: "4181", label: "Clients — Factures à établir (En-cours)", debitMinor: 1258500, creditMinor: 0},
        {accountCode: "7063", label: "Hospitalisation & séjours en cours", debitMinor: 0, creditMinor: 1120000},
        {accountCode: "7061", label: "Consultations & tours de salle en cours", debitMinor: 0, creditMinor: 110000},
        {accountCode: "7071", label: "Administrations eMAR HT en cours", debitMinor: 0, creditMinor: 23898},
        {accountCode: "4432", label: "TVA facturée sur eMAR", debitMinor: 0, creditMinor: 4602},
      ],
    },
    {
      entryId: "je-010",
      entryNumber: "BQ-2026-0412",
      journalCode: "BQ",
      postedAt: nowIso(-4200),
      reference: "DEP-2026-0401",
      label: "Avance patient hospitalisé #DEP-2026-0401 — Jean-Baptiste Kouassi",
      currency: "XAF",
      lines: [
        {accountCode: "5311", label: "Mobile Money (Provision USI)", debitMinor: 250000, creditMinor: 0},
        {accountCode: "4191", label: "Patient Kouassi — Avances reçues", debitMinor: 0, creditMinor: 250000},
      ],
    },
    {
      entryId: "je-011",
      entryNumber: "BQ-2026-0413",
      journalCode: "BQ",
      postedAt: nowIso(-1100),
      reference: "DEP-2026-0402",
      label: "Avance patient hospitalisé #DEP-2026-0402 — Chidi Okafor",
      currency: "XAF",
      lines: [
        {accountCode: "5211", label: "Banque BICEC (Provision Chirurgie)", debitMinor: 150000, creditMinor: 0},
        {accountCode: "4191", label: "Patient Okafor — Avances reçues", debitMinor: 0, creditMinor: 150000},
      ],
    },
  ];

  const printDocuments = new Map();
  const issuedDocuments = new Map();

  const st = {
    seq: 900,
    currencies,
    ledgerAccounts,
    systemAccounts,
    taxRates,
    chargeCodes,
    tariffPrices,
    serviceTariffs,
    tenderTypes,
    clearancePolicies,
    printTemplates,
    accounts,
    charges,
    invoices,
    payments,
    deposits,
    shifts,
    disputes,
    refunds,
    coverages,
    expenses,
    reconciliations,
    journals,
    printDocuments,
    issuedDocuments,
  };

  for (const pay of payments) {
    registerIssuedDocument(st, {
      docNumber: pay.receiptNumber,
      docCode: "P11",
      title: `Reçu de paiement ${pay.receiptNumber}`,
      counterparty: PATIENT_LABELS[pay.patientRef] || "Patient",
      amountMinor: pay.amountMinor,
      currency: pay.currency,
      issuedAt: pay.issuedAt,
      status: pay.status === "FAILED" ? "CANCELLED" : "VALID",
    });
  }
  for (const dep of deposits) {
    registerIssuedDocument(st, {
      docNumber: dep.receiptNumber,
      docCode: "DOC-M19-05",
      title: `Accusé de réception d'avance ${dep.receiptNumber}`,
      counterparty: PATIENT_LABELS[dep.patientRef] || "Patient",
      amountMinor: dep.amountMinor,
      currency: dep.currency,
      issuedAt: dep.issuedAt,
      status: "VALID",
    });
  }
  for (const inv of invoices) {
    registerIssuedDocument(st, {
      docNumber: inv.invoiceNumber,
      docCode: "P10",
      title: `Facture ${inv.status === "DRAFT" ? "proforma" : "normalisée"} ${inv.invoiceNumber}`,
      counterparty: PATIENT_LABELS[inv.patientRef] || "Patient",
      amountMinor: inv.totalMinor,
      currency: inv.currency,
      issuedAt: inv.issuedAt,
      status: inv.status === "CANCELLED" ? "CANCELLED" : "VALID",
    });
  }
  for (const exp of expenses) {
    registerIssuedDocument(st, {
      docNumber: exp.billNumber,
      docCode: "DOC-M19-08",
      title: `Pièce fournisseur ${exp.billNumber}`,
      counterparty: exp.vendorName,
      amountMinor: exp.totalMinor,
      currency: exp.currency,
      issuedAt: exp.billDate,
      status: exp.status === "CANCELLED" ? "CANCELLED" : "VALID",
    });
  }
  for (const sh of shifts) {
    registerIssuedDocument(st, {
      docNumber: `Z-${sh.shiftId.slice(0, 8).toUpperCase()}`,
      docCode: "DOC-M19-03",
      title: `Rapport Z de caisse — ${sh.cashierLabel}`,
      counterparty: sh.cashierLabel,
      amountMinor: sh.expectedCashMinor,
      currency: sh.currency,
      issuedAt: sh.closedAt || sh.openedAt,
      status: "VALID",
    });
  }

  return st;
}

function getM19State() {
  const g = globalThis;
  if (!g.__medicuriaSyntheticM19) {
    g.__medicuriaSyntheticM19 = buildInitialState();
  }
  return g.__medicuriaSyntheticM19;
}

function nextSeq(st) {
  st.seq += 1;
  return st.seq;
}

function postJournalEntry(st, {journalCode, reference, label, currency = "XAF", postedAt, lines}) {
  const cleanLines = lines.filter((l) => (Number(l.debitMinor || 0) > 0 || Number(l.creditMinor || 0) > 0));
  const sumD = cleanLines.reduce((s, l) => s + Number(l.debitMinor || 0), 0);
  const sumC = cleanLines.reduce((s, l) => s + Number(l.creditMinor || 0), 0);
  if (cleanLines.length === 0 || sumD !== sumC || sumD <= 0) {
    return {ok: false, error: "unbalanced_journal_entry"};
  }
  const n = nextSeq(st);
  const entry = {
    entryId: `je-${n}`,
    entryNumber: `${journalCode}-2026-${String(n).padStart(4, "0")}`,
    journalCode,
    postedAt: postedAt || nowIso(0),
    reference,
    label,
    currency,
    lines: cleanLines.map((l) => ({
      accountCode: String(l.accountCode),
      label: String(l.label || ""),
      debitMinor: Number(l.debitMinor || 0),
      creditMinor: Number(l.creditMinor || 0),
    })),
  };
  st.journals.unshift(entry);
  return {ok: true, entry};
}

function computeTrialBalance(st) {
  const byCode = new Map();
  for (const acc of st.ledgerAccounts) {
    byCode.set(acc.code, {
      accountCode: acc.code,
      accountName: acc.name,
      accountType: acc.accountType,
      normalSide: acc.normalSide,
      syscohadaClass: acc.syscohadaClass ?? Number(String(acc.code).slice(0, 1)),
      openDebitMinor: 0,
      openCreditMinor: 0,
      periodDebitMinor: 0,
      periodCreditMinor: 0,
      closeDebitMinor: 0,
      closeCreditMinor: 0,
    });
  }
  for (const je of st.journals) {
    const isOpening = je.reference === "OUV-2026";
    for (const ln of je.lines) {
      let row = byCode.get(ln.accountCode);
      if (!row) {
        row = {
          accountCode: ln.accountCode,
          accountName: ln.label || ln.accountCode,
          accountType: "ASSET",
          normalSide: "DEBIT",
          syscohadaClass: Number(String(ln.accountCode).slice(0, 1)) || 4,
          openDebitMinor: 0,
          openCreditMinor: 0,
          periodDebitMinor: 0,
          periodCreditMinor: 0,
          closeDebitMinor: 0,
          closeCreditMinor: 0,
        };
        byCode.set(ln.accountCode, row);
      }
      if (isOpening) {
        row.openDebitMinor += Number(ln.debitMinor || 0);
        row.openCreditMinor += Number(ln.creditMinor || 0);
      } else {
        row.periodDebitMinor += Number(ln.debitMinor || 0);
        row.periodCreditMinor += Number(ln.creditMinor || 0);
      }
    }
  }
  const rows = [];
  for (const r of byCode.values()) {
    const net = (r.openDebitMinor + r.periodDebitMinor) - (r.openCreditMinor + r.periodCreditMinor);
    r.closeDebitMinor = net > 0 ? net : 0;
    r.closeCreditMinor = net < 0 ? Math.abs(net) : 0;
    if (r.openDebitMinor || r.openCreditMinor || r.periodDebitMinor || r.periodCreditMinor) {
      rows.push(r);
    }
  }
  rows.sort((a, b) => a.accountCode.localeCompare(b.accountCode));
  return rows;
}

function computeStatements(st) {
  const tb = computeTrialBalance(st);
  const netDebit = (r) => r.closeDebitMinor - r.closeCreditMinor;
  const netCredit = (r) => r.closeCreditMinor - r.closeDebitMinor;

  const revenues = tb
    .filter((r) => r.syscohadaClass === 7)
    .map((r) => ({code: r.accountCode, name: r.accountName, amountMinor: netCredit(r)}));
  const expenses = tb
    .filter((r) => r.syscohadaClass === 6)
    .map((r) => ({code: r.accountCode, name: r.accountName, amountMinor: netDebit(r)}));

  const totalRevenueMinor = revenues.reduce((s, r) => s + r.amountMinor, 0);
  const totalExpenseMinor = expenses.reduce((s, r) => s + r.amountMinor, 0);
  const netIncomeMinor = totalRevenueMinor - totalExpenseMinor;

  const actifImmobilise = tb.filter((r) => r.syscohadaClass === 2);
  const actifStocks = tb.filter((r) => r.syscohadaClass === 3);
  const actifCirculant = tb.filter((r) => r.syscohadaClass === 4 && netDebit(r) > 0);
  const tresorerieActif = tb.filter((r) => r.syscohadaClass === 5 && netDebit(r) >= 0);

  const capitauxPropres = tb.filter((r) => r.syscohadaClass === 1);
  const passifCirculant = tb.filter((r) => r.syscohadaClass === 4 && netCredit(r) > 0);

  const totalActifMinor = [...actifImmobilise, ...actifStocks, ...actifCirculant, ...tresorerieActif].reduce((s, r) => s + netDebit(r), 0);
  const totalPassifMinor =
    capitauxPropres.reduce((s, r) => s + netCredit(r), 0) +
    passifCirculant.reduce((s, r) => s + netCredit(r), 0) +
    netIncomeMinor;

  const tvaCollectedRow = tb.find((r) => r.accountCode === "4432");
  const tvaDeductibleRow = tb.find((r) => r.accountCode === "4452");
  const tvaCollectedMinor = tvaCollectedRow ? netCredit(tvaCollectedRow) : 0;
  const tvaDeductibleMinor = tvaDeductibleRow ? netDebit(tvaDeductibleRow) : 0;

  const cashOnHandMinor = (tb.find((r) => r.accountCode === "5711")?.closeDebitMinor ?? 0) - (tb.find((r) => r.accountCode === "5711")?.closeCreditMinor ?? 0);
  const bankMinor = (tb.find((r) => r.accountCode === "5211")?.closeDebitMinor ?? 0) - (tb.find((r) => r.accountCode === "5211")?.closeCreditMinor ?? 0);
  const momoMinor = (tb.find((r) => r.accountCode === "5311")?.closeDebitMinor ?? 0) - (tb.find((r) => r.accountCode === "5311")?.closeCreditMinor ?? 0);

  return {
    currency: "XAF",
    generatedAt: nowIso(0),
    treasury: {
      cashOnHandMinor,
      bankMinor,
      mobileMoneyMinor: momoMinor,
      totalTreasuryMinor: cashOnHandMinor + bankMinor + momoMinor,
    },
    incomeStatement: {
      revenues,
      expenses,
      totalRevenueMinor,
      totalExpenseMinor,
      netIncomeMinor,
    },
    balanceSheet: {
      assets: [
        ...actifImmobilise.map((r) => ({group: "Actif immobilisé (Cl. 2)", code: r.accountCode, name: r.accountName, amountMinor: netDebit(r)})),
        ...actifStocks.map((r) => ({group: "Stocks (Cl. 3)", code: r.accountCode, name: r.accountName, amountMinor: netDebit(r)})),
        ...actifCirculant.map((r) => ({group: "Créances & Tiers (Cl. 4)", code: r.accountCode, name: r.accountName, amountMinor: netDebit(r)})),
        ...tresorerieActif.map((r) => ({group: "Trésorerie Actif (Cl. 5)", code: r.accountCode, name: r.accountName, amountMinor: netDebit(r)})),
      ],
      liabilitiesAndEquity: [
        ...capitauxPropres.map((r) => ({group: "Capitaux propres (Cl. 1)", code: r.accountCode, name: r.accountName, amountMinor: netCredit(r)})),
        {group: "Résultat net de l'exercice (131)", code: "131", name: "Résultat net (Produits - Charges)", amountMinor: netIncomeMinor},
        ...passifCirculant.map((r) => ({group: "Dettes circulantes (Cl. 4)", code: r.accountCode, name: r.accountName, amountMinor: netCredit(r)})),
      ],
      totalActifMinor,
      totalPassifMinor,
    },
    vatSummary: {
      tvaCollectedMinor,
      tvaDeductibleMinor,
      tvaNetPayableMinor: tvaCollectedMinor - tvaDeductibleMinor,
    },
  };
}

function computeAging(st) {
  const now = Date.now();
  const bucketFor = (iso) => {
    const days = Math.max(0, Math.floor((now - Date.parse(iso || nowIso(0))) / 86400000));
    if (days <= 30) return "d0_30";
    if (days <= 60) return "d31_60";
    if (days <= 90) return "d61_90";
    return "d90p";
  };
  const emptyBuckets = () => ({d0_30: 0, d31_60: 0, d61_90: 0, d90p: 0, total: 0});
  const patientSummary = emptyBuckets();
  const insurerSummary = emptyBuckets();
  const payableSummary = emptyBuckets();
  const receivableRows = [];

  for (const inv of st.invoices) {
    if (inv.status === "CANCELLED" || inv.status === "DRAFT") continue;
    const b = bucketFor(inv.issuedAt);
    const pDue = Number(inv.patientDueMinor || 0);
    const iDue = Number(inv.payerAllocatedMinor || 0);
    if (pDue > 0) {
      patientSummary[b] += pDue;
      patientSummary.total += pDue;
    }
    if (iDue > 0) {
      insurerSummary[b] += iDue;
      insurerSummary.total += iDue;
    }
    if (pDue > 0 || iDue > 0) {
      receivableRows.push({
        invoiceId: inv.invoiceId,
        invoiceNumber: inv.invoiceNumber,
        patientRef: inv.patientRef,
        patientName: PATIENT_LABELS[inv.patientRef] || "Patient",
        issuedAt: inv.issuedAt,
        bucket: b,
        patientDueMinor: pDue,
        insurerDueMinor: iDue,
        currency: inv.currency,
      });
    }
  }

  const payableRows = [];
  for (const exp of st.expenses) {
    if (exp.status === "PAID" || exp.status === "CANCELLED") continue;
    const b = bucketFor(exp.billDate);
    payableSummary[b] += exp.totalMinor;
    payableSummary.total += exp.totalMinor;
    payableRows.push({
      expenseId: exp.expenseId,
      billNumber: exp.billNumber,
      vendorName: exp.vendorName,
      categoryCode: exp.categoryCode,
      billDate: exp.billDate,
      dueDate: exp.dueDate,
      bucket: b,
      totalMinor: exp.totalMinor,
      currency: exp.currency,
      status: exp.status,
    });
  }

  return {
    currency: "XAF",
    patientSummary,
    insurerSummary,
    payableSummary,
    receivableRows,
    payableRows,
  };
}

function renderHtmlPrint({title, subtitle, docNumber, docCode, signature, qrDataUrl, copyNo, duplicate, official, cancelled, issuer, metaHtml, rowsHtml, totalsHtml, footer}) {
  const watermarkText = cancelled ? "ANNULÉ / VOID" : duplicate ? "DUPLICATA" : !official ? "PROFORMA / APERÇU" : "";
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8"/>
<title>${escapeHtml(docNumber ? `${docNumber} — ${title}` : title)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ffffff; color: #161b22; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-size: 10.5pt; line-height: 1.45; }
  .page { width: 100%; max-width: 186mm; margin: 0 auto; padding: 6mm 4mm; position: relative; }
  .watermark { position: fixed; top: 44%; left: 50%; transform: translate(-50%, -50%) rotate(-30deg); font-size: 52pt; font-weight: 800; color: rgba(180, 35, 24, 0.08); letter-spacing: 6px; pointer-events: none; z-index: 0; white-space: nowrap; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; border-bottom: 2px solid #163a5f; padding-bottom: 12px; margin-bottom: 14px; position: relative; z-index: 1; }
  .brand { flex: 1 1 auto; min-width: 0; }
  .brand h1 { margin: 0 0 4px; font-size: 15pt; color: #163a5f; letter-spacing: -0.01em; }
  .doc-title { flex: 1 1 auto; text-align: right; min-width: 0; }
  .doc-title h2 { margin: 6px 0 3px; font-size: 12.5pt; color: #0f172a; }
  .qr-card { flex: 0 0 auto; display: flex; flex-direction: column; align-items: center; border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 8px; background: #f8fafc; width: 112px; break-inside: avoid; }
  .qr-card img { width: 84px; height: 84px; image-rendering: pixelated; display: block; }
  .qr-num { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 7pt; font-weight: 700; color: #0f172a; margin-top: 4px; text-align: center; word-break: break-all; }
  .qr-sig { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 6.5pt; color: #475569; text-align: center; }
  .muted { color: #526071; font-size: 8.5pt; }
  .badge { display: inline-block; border: 1px solid #163a5f; border-radius: 3px; padding: 2px 7px; font-size: 8pt; font-weight: 700; color: #163a5f; background: #f1f5f9; }
  .meta-box { border: 1px solid #e2e8f0; border-radius: 4px; padding: 8px 10px; background: #f8fafc; margin-bottom: 12px; font-size: 9pt; display: flex; flex-wrap: wrap; gap: 14px; justify-content: space-between; break-inside: avoid; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0 14px; font-size: 9.5pt; table-layout: fixed; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th { background: #f1f5f9; color: #1e293b; font-weight: 700; border-top: 1px solid #cbd5e1; border-bottom: 2px solid #94a3b8; padding: 6px 8px; text-align: left; }
  td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; vertical-align: top; word-break: break-word; }
  th.num, td.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .avoid-break { break-inside: avoid; }
  .totals { margin-left: auto; width: 320px; max-width: 100%; font-size: 9.5pt; break-inside: avoid; }
  .totals div { display: flex; justify-content: space-between; gap: 12px; padding: 3px 0; }
  .totals .grand { border-top: 2px solid #163a5f; font-weight: 700; font-size: 10.5pt; margin-top: 5px; padding-top: 6px; color: #0f172a; }
  .foot { margin-top: 20px; border-top: 1px dashed #cbd5e1; padding-top: 10px; font-size: 8pt; color: #526071; display: flex; justify-content: space-between; gap: 12px; break-inside: avoid; }
  @media print {
    .page { padding: 0; max-width: none; }
  }
</style>
</head>
<body>
  <div class="page">
    ${watermarkText ? `<div class="watermark">${escapeHtml(watermarkText)}</div>` : ""}
    <div class="head">
      <div class="brand">
        <h1>${escapeHtml(issuer?.issuerName || "Hôpital Universitaire Saint-Raphaël")}</h1>
        <div class="muted">${escapeHtml(issuer?.issuerAddress || "Boulevard de la République, Akwa, Douala")}</div>
        <div class="muted">${escapeHtml(issuer?.issuerTaxId || "NIF P092614482011A · RCCM CM-DLA-2021-B-412")}</div>
      </div>
      <div class="doc-title">
        <div class="badge">${official ? "DOCUMENT OFFICIEL" : "APERÇU"}${duplicate ? ` · DUPLICATA #${copyNo}` : ` · EXEMPLAIRE #${copyNo}`}</div>
        <h2>${escapeHtml(title)}</h2>
        <div class="muted">${escapeHtml(subtitle)}</div>
      </div>
      ${qrDataUrl ? `<div class="qr-card">
        <img src="${qrDataUrl}" alt="QR ${escapeHtml(docNumber || "")}"/>
        <div class="qr-num">${escapeHtml(docNumber || "")}</div>
        ${signature ? `<div class="qr-sig">SIG ${escapeHtml(signature)}</div>` : ""}
      </div>` : ""}
    </div>
    ${metaHtml ? `<div class="meta-box">${metaHtml}</div>` : ""}
    ${rowsHtml}
    <div class="totals">${totalsHtml}</div>
    <div class="foot avoid-break">
      <div>
        <div>${escapeHtml(footer || issuer?.footerText || "Document comptable généré selon les normes SYSCOHADA")}</div>
        <div>${escapeHtml(issuer?.legalNoticeText || "Vérification d'authenticité en ligne via /verify")}</div>
      </div>
      <div style="text-align:right">
        <div><strong>N° Doc:</strong> ${escapeHtml(docNumber || "—")} (${escapeHtml(docCode || "—")})</div>
        ${signature ? `<div><strong>Code vérif.:</strong> ${escapeHtml(signature)}</div>` : ""}
      </div>
    </div>
  </div>
</body>
</html>`;
}

function registerPrintDoc(st, keyPrefix, meta, htmlBuilder) {
  const n = nextSeq(st);
  const docId = makeUuid(keyPrefix, n);
  const existingCount = Array.from(st.printDocuments.values()).filter((d) => d.trackKey === keyPrefix).length;
  const copyNo = existingCount + 1;
  const duplicate = copyNo > 1;
  const issued = registerIssuedDocument(st, {
    docNumber: meta.docNumber,
    docCode: meta.docCode,
    title: meta.title,
    counterparty: meta.counterparty,
    amountMinor: meta.amountMinor,
    currency: meta.currency,
    issuedAt: meta.issuedAt,
    issuerName: meta.issuerName,
    issuerTaxId: meta.issuerTaxId,
    status: meta.cancelled ? "CANCELLED" : "VALID",
    copyNo,
  });
  const html = htmlBuilder({copyNo, duplicate, issued});
  st.printDocuments.set(docId, {
    documentId: docId,
    trackKey: keyPrefix,
    docNumber: issued.docNumber,
    docCode: issued.docCode,
    signature: issued.signature,
    sha256: issued.sha256,
    qrDataUrl: issued.qrDataUrl,
    html,
    copyNo,
    duplicate,
  });
  return {
    documentId: docId,
    docNumber: issued.docNumber,
    docCode: issued.docCode,
    signature: issued.signature,
    sha256: issued.sha256,
    qrDataUrl: issued.qrDataUrl,
    copyNo,
    duplicate,
    official: meta.official ?? true,
  };
}

/** Demo only: answers the billing reads from memory. Null when the address is not a billing one. */
export function handleM19Get(path, url, jsonRes) {
  const st = getM19State();
  const prefix = "/api/v1/operations/M19/billing/";
  if (!path.startsWith(prefix)) return null;
  const sub = path.slice(prefix.length);

  // Public/staff QR & Document Authenticity Verification
  if (sub === "verify") {
    const docParam = (url.searchParams.get("doc") || "").trim().toUpperCase();
    const sigParam = (url.searchParams.get("sig") || "").trim().toUpperCase();
    if (!docParam) {
      const recent = Array.from(st.issuedDocuments.values())
        .slice(-20)
        .reverse()
        .map((d) => ({
          docNumber: d.docNumber,
          docCode: d.docCode,
          title: d.title,
          counterparty: d.counterparty,
          amountMinor: d.amountMinor,
          currency: d.currency,
          issuedAt: d.issuedAt,
          signature: d.signature,
          status: d.status,
          qrDataUrl: d.qrDataUrl,
        }));
      return jsonRes({recent});
    }
    const rec = st.issuedDocuments.get(docParam);
    if (!rec) {
      return jsonRes({
        found: false,
        valid: false,
        status: "NOT_FOUND",
        docNumber: docParam,
        signatureChecked: Boolean(sigParam),
        message: "Document introuvable dans le registre officiel.",
      });
    }
    // Check live void/cancel status from invoices/refunds/expenses
    const inv = st.invoices.find((i) => String(i.invoiceNumber || "").toUpperCase() === docParam);
    const liveCancelled = rec.status === "CANCELLED" || inv?.status === "CANCELLED";
    const sigMatches = !sigParam || sigParam === rec.signature.toUpperCase();
    const status = !sigMatches ? "SIGNATURE_MISMATCH" : liveCancelled ? "CANCELLED" : "VALID";
    return jsonRes({
      found: true,
      valid: status === "VALID",
      status,
      signatureChecked: Boolean(sigParam),
      docNumber: rec.docNumber,
      docCode: rec.docCode,
      title: rec.title,
      issuerName: rec.issuerName,
      issuerTaxId: rec.issuerTaxId,
      counterparty: rec.counterparty,
      amountMinor: rec.amountMinor,
      currency: rec.currency,
      issuedAt: rec.issuedAt,
      copyNo: rec.copyNo,
      signature: rec.signature,
      sha256: rec.sha256,
      qrDataUrl: rec.qrDataUrl,
      message:
        status === "VALID"
          ? "Document authentique et conforme."
          : status === "CANCELLED"
            ? "Document authentique mais annulé / invalidé."
            : "Signature cryptographique invalide — document potentiellement altéré.",
    });
  }

  // Print document retrieval
  const printDocMatch = /^print\/documents\/([0-9a-f-]{36})$/i.exec(sub);
  if (printDocMatch) {
    const docId = printDocMatch[1].toLowerCase();
    const doc = st.printDocuments.get(docId);
    if (!doc) return jsonRes({error: "notfound"}, 404);
    return jsonRes({
      documentId: doc.documentId,
      docNumber: doc.docNumber,
      docCode: doc.docCode,
      signature: doc.signature,
      html: doc.html,
    });
  }

  // Config endpoints
  if (sub === "config/currencies") return jsonRes(st.currencies);
  if (sub === "config/ledger-accounts") return jsonRes(st.ledgerAccounts);
  if (sub === "config/system-accounts") return jsonRes(st.systemAccounts);
  if (sub === "config/tax-rates") return jsonRes(st.taxRates);
  // The price list and the long lists by page, as the service answers them (contract GET /price-list, /price-list/new-item, /config/{kind}/page).
  const fold = (x) => String(x ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const pageOf = (rows, keyOf) => {
    const words = fold(url.searchParams.get("q")).split(/\s+/).filter(Boolean), limit = Number(url.searchParams.get("limit") ?? 50), after = url.searchParams.get("after");
    const found = rows.filter((r) => words.every((x) => fold(Object.values(r).join(" ")).includes(x)));
    const count = (list, f) => list.reduce((m, r) => ({...m, [f(r)]: (m[f(r)] ?? 0) + 1}), {});
    const kept = found.filter((r) => (!url.searchParams.get("status") || r.status === url.searchParams.get("status")) && (!url.searchParams.get("group") || r.group === url.searchParams.get("group")));
    const at = after ? kept.findIndex((r) => String(keyOf(r)) === after) + 1 : 0;
    const items = kept.slice(at, at + limit), hasMore = at + limit < kept.length;
    return jsonRes({items, total: kept.length, hasMore, nextCursor: hasMore ? String(keyOf(items.at(-1))) : null, counts: {byState: count(found, (r) => r.status), byGroup: count(found, (r) => r.group)}});
  };
  const groupOf = (code) => ({CONS: "CONSULTATION", LAB: "LABORATORY", IMG: "IMAGING", PHARM: "PHARMACY", BED: "WARD", HOSP: "WARD"})[String(code).split(/[_-]/)[0]] ?? "OTHER";
  if (sub === "price-list") return pageOf(st.tariffPrices.map((p) => {
    const cc = st.chargeCodes.find((c) => c.code === p.charge_code) ?? {};
    return {priceId: p.price_id, chargeCode: p.charge_code, description: cc.description ?? "", descriptionFr: null, group: cc.category ?? groupOf(p.charge_code), unit: cc.unit ?? null, taxCode: null,
      chargeCodeStatus: cc.status ?? "ACTIVE", currency: p.currency, unitPriceMinor: p.unitPriceMinor, status: p.status, effectiveFrom: p.effectiveFrom, proposedByMe: false};
  }).filter((r) => !url.searchParams.get("chargeCode") || r.chargeCode === url.searchParams.get("chargeCode")), (r) => r.priceId);
  if (sub === "price-list/new-item") {
    const same = st.chargeCodes.find((c) => url.searchParams.get("name") && fold(c.description) === fold(url.searchParams.get("name")));
    return jsonRes({nextCode: String(url.searchParams.get("group")).slice(0, 3) + "-" + (100 + st.chargeCodes.length), revenueAccountCode: st.chargeCodes[0]?.revenueAccountCode ?? null,
      sameName: same ? {chargeCode: same.code, currency: same.currency, status: same.status, hasPrice: st.tariffPrices.some((p) => p.charge_code === same.code)} : null});
  }
  const paged = /^config\/([a-z-]+)\/page$/.exec(sub);
  if (paged) {
    const rows = {"currencies": st.currencies, "ledger-accounts": st.ledgerAccounts, "system-accounts": st.systemAccounts, "tax-rates": st.taxRates, "charge-codes": st.chargeCodes, "tariff-prices": st.tariffPrices,
      "service-tariffs": st.serviceTariffs, "tender-types": st.tenderTypes, "clearance-policies": st.clearancePolicies}[paged[1]];
    return rows ? pageOf(rows, (r) => r.code ?? r.role ?? r.price_id ?? r.mapping_id ?? r.policy_id) : jsonRes({error: "notfound"}, 404);
  }
  if (sub === "config/charge-codes") return jsonRes(st.chargeCodes);
  if (sub === "config/tariff-prices") return jsonRes(st.tariffPrices);
  if (sub === "config/service-tariffs") return jsonRes(st.serviceTariffs);
  if (sub === "config/tender-types") return jsonRes(st.tenderTypes);
  if (sub === "config/clearance-policies") return jsonRes(st.clearancePolicies);
  if (sub === "print/templates") return jsonRes(st.printTemplates);

  // Accounts
  if (sub === "accounts") {
    const statusFilter = url.searchParams.get("status");
    const list = statusFilter ? st.accounts.filter((a) => a.status === statusFilter) : st.accounts;
    return jsonRes(list);
  }
  const accClr = /^accounts\/([0-9a-f-]{36})\/clearance$/i.exec(sub);
  if (accClr) {
    const id = accClr[1].toLowerCase();
    const acc = st.accounts.find((a) => a.accountId === id);
    if (!acc) return jsonRes({error: "notfound"}, 404);
    const m = computeAccountMetrics(st, acc);
    const unverifiedPayments = st.payments.filter((p) => p.patientRef === acc.patientRef && !p.verified);
    const state =
      m.netPayableMinor === 0 && m.grossCareMinor === 0
        ? "NO_CHARGE"
        : m.netPayableMinor === 0
          ? "PAID"
          : m.hasApprovedCoverage
            ? "CREDIT"
            : m.confirmedMinor > 0 || m.depositsHeldMinor > 0
              ? "PARTIAL"
              : m.insuredMinor > 0 && m.netPayableMinor === 0
                ? "INSURED"
                : "UNPAID";
    return jsonRes({
      state,
      cleared: m.cleared,
      currency: acc.currency,
      obligationMinor: m.billedTotalMinor,
      unbilledWipMinor: m.unbilledWipMinor,
      grossCareMinor: m.grossCareMinor,
      confirmedMinor: m.confirmedMinor,
      insuredMinor: m.insuredMinor,
      depositsTotalMinor: m.depositsTotalMinor,
      depositsAppliedMinor: m.depositsAppliedMinor,
      depositsHeldMinor: m.depositsHeldMinor,
      unverifiedMinor: unverifiedPayments.reduce((s, p) => s + p.amountMinor, 0),
      outstandingMinor: m.billedDueMinor,
      netPayableMinor: m.netPayableMinor,
      netCreditRemainingMinor: m.netCreditRemainingMinor,
      visitRef: acc.visitRef,
      unverifiedPayments,
      coverages: m.coverages,
    });
  }
  const accDet = /^accounts\/([0-9a-f-]{36})$/i.exec(sub);
  if (accDet) {
    const id = accDet[1].toLowerCase();
    const acc = st.accounts.find((a) => a.accountId === id);
    if (!acc) return jsonRes({error: "notfound"}, 404);
    const metrics = computeAccountMetrics(st, acc);
    const bedInfo = findActiveBedForPatient(acc.patientRef);
    return jsonRes({
      ...acc,
      patientName: PATIENT_LABELS[acc.patientRef] || acc.patientName || "Patient",
      bedInfo,
      metrics,
      charges: st.charges.filter((c) => c.accountId === id),
      invoices: st.invoices.filter((i) => i.accountId === id),
      deposits: (st.deposits || []).filter((d) => d.accountId === id),
      coverages: metrics.coverages,
    });
  }

  // Invoices
  if (sub === "invoices") {
    const statusFilter = url.searchParams.get("status");
    const list = statusFilter ? st.invoices.filter((i) => i.status === statusFilter) : st.invoices;
    return jsonRes(list);
  }
  const invDet = /^invoices\/([0-9a-f-]{36})$/i.exec(sub);
  if (invDet) {
    const id = invDet[1].toLowerCase();
    const inv = st.invoices.find((i) => i.invoiceId === id);
    if (!inv) return jsonRes({error: "notfound"}, 404);
    return jsonRes(inv);
  }

  // Disputes
  if (sub === "disputes") {
    const invId = url.searchParams.get("invoiceId");
    const list = invId ? st.disputes.filter((d) => d.invoiceId === invId) : st.disputes;
    return jsonRes(list);
  }

  // Shifts
  if (sub === "shifts") {
    const statusFilter = url.searchParams.get("status");
    const list = statusFilter ? st.shifts.filter((s) => s.status === statusFilter) : st.shifts;
    return jsonRes(list);
  }

  // Worklists
  if (sub === "worklists/unpaid") {
    const cat = (url.searchParams.get("category") || "").trim().toUpperCase();
    const openInvoices = st.invoices
      .filter((i) => i.status === "ISSUED" && Number(i.patientDueMinor) > 0)
      .map((i) => {
        const firstCode = i.lines?.[0]?.chargeCode || "";
        const derivedCat =
          i.orderCategory ||
          (firstCode === "PHARM_KIT"
            ? "MEDICATION"
            : firstCode === "LAB_BILAN"
              ? "LAB_TEST"
              : firstCode === "IMG_SCAN"
                ? "IMAGING"
                : firstCode.startsWith("CONS")
                  ? "CONSULTATION"
                  : "INVOICE");
        const summary = i.orderSummary || (i.lines || []).map((l) => l.description).filter(Boolean).join(" + ") || i.invoiceNumber;
        const acc = st.accounts.find((a) => a.accountId === i.accountId) || st.accounts.find((a) => a.patientRef === i.patientRef && a.status === "OPEN");
        const m = acc ? computeAccountMetrics(st, acc) : null;
        const bedInfo = findActiveBedForPatient(i.patientRef);
        const unbilledWipMinor = m?.unbilledWipMinor ?? 0;
        const billedDueMinor = m?.billedDueMinor ?? Number(i.patientDueMinor || 0);
        const depositsHeldMinor = m?.depositsHeldMinor ?? 0;
        const outstandingDebtMinor = unbilledWipMinor + billedDueMinor;
        const netPayableMinor = m?.netPayableMinor ?? Number(i.patientDueMinor || 0);
        return {
          ...i,
          orderCategory: derivedCat,
          orderSummary: summary,
          patientName: PATIENT_LABELS[i.patientRef] || i.patientName || undefined,
          isAdmitted: Boolean(bedInfo),
          wardCode: bedInfo?.wardCode || acc?.wardCode || null,
          bedCode: bedInfo?.bed || acc?.bedCode || null,
          unbilledWipMinor,
          billedDueMinor,
          depositsHeldMinor,
          outstandingDebtMinor,
          netPayableMinor,
        };
      })
      .filter((i) => !cat || cat === "ALL" || i.orderCategory === cat);
    return jsonRes({total: openInvoices.length, items: openInvoices});
  }
  if (sub === "worklists/patient-debt") {
    const filter = (url.searchParams.get("kind") || "ALL").trim().toUpperCase();
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();
    const rows = st.accounts
      .map((acc) => {
        const m = computeAccountMetrics(st, acc);
        const bedInfo = findActiveBedForPatient(acc.patientRef);
        const patientName = PATIENT_LABELS[acc.patientRef] || acc.patientName || "Patient";
        const isAdmitted = Boolean(bedInfo);
        const ward = bedInfo?.wardCode || acc.wardCode || null;
        const bed = bedInfo?.bed || acc.bedCode || null;
        const chargesList = st.charges.filter((c) => c.accountId === acc.accountId && c.status !== "REVERSED");
        const latestCharge = chargesList[0] || null;
        return {
          accountId: acc.accountId,
          patientRef: acc.patientRef,
          patientName,
          encounterRef: acc.encounterRef,
          currency: acc.currency,
          status: acc.status,
          folioType: acc.folioType || (isAdmitted ? "INPATIENT_FOLIO" : "OUTPATIENT"),
          isAdmitted,
          wardCode: ward,
          bedCode: bed,
          acuity: bedInfo?.acuity || null,
          assignedAt: bedInfo?.assignedAt || acc.admittedAt || null,
          dischargeProposed: Boolean(bedInfo?.dischargeProposed),
          unbilledWipMinor: m.unbilledWipMinor,
          unbilledCount: m.unbilledCount,
          billedTotalMinor: m.billedTotalMinor,
          billedDueMinor: m.billedDueMinor,
          insuredMinor: m.insuredMinor,
          depositsTotalMinor: m.depositsTotalMinor,
          depositsHeldMinor: m.depositsHeldMinor,
          depositsAppliedMinor: m.depositsAppliedMinor,
          grossCareMinor: m.grossCareMinor,
          outstandingDebtMinor: m.unbilledWipMinor + m.billedDueMinor,
          netPayableMinor: m.netPayableMinor,
          netCreditRemainingMinor: m.netCreditRemainingMinor,
          cleared: m.cleared,
          dischargeState: isAdmitted ? (m.cleared ? "PAID" : "UNPAID") : undefined,
          dischargeCleared: isAdmitted ? Boolean(m.cleared) : undefined,
          hasApprovedCoverage: m.hasApprovedCoverage,
          latestCareAt: latestCharge?.createdAt || bedInfo?.assignedAt || null,
          latestCareLabel: latestCharge?.description || null,
          chargeBreakdown: {
            BED_DAY: chargesList.filter((c) => c.sourceKind === "BED_DAY" || c.sourceKind === "BED").reduce((s, c) => s + c.netMinor + (c.taxMinor || 0), 0),
            WARD_ROUND: chargesList.filter((c) => c.sourceKind === "WARD_ROUND").reduce((s, c) => s + c.netMinor + (c.taxMinor || 0), 0),
            EMAR_DOSE: chargesList.filter((c) => c.sourceKind === "EMAR_DOSE").reduce((s, c) => s + c.netMinor + (c.taxMinor || 0), 0),
            LAB_TEST: chargesList.filter((c) => c.sourceKind === "LAB_TEST").reduce((s, c) => s + c.netMinor + (c.taxMinor || 0), 0),
            CLINICAL: chargesList.filter((c) => !["BED_DAY", "BED", "WARD_ROUND", "EMAR_DOSE"].includes(c.sourceKind)).reduce((s, c) => s + c.netMinor + (c.taxMinor || 0), 0),
          },
        };
      })
      .filter((row) => {
        if (filter === "INPATIENTS" && !row.isAdmitted) return false;
        if (filter === "UNCLEARED" && (row.netPayableMinor <= 0 || row.cleared)) return false;
        if (filter === "OVER_CREDIT" && row.netCreditRemainingMinor <= 0) return false;
        if (q && !`${row.patientName} ${row.wardCode || ""} ${row.bedCode || ""} ${row.accountId}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => Number(b.isAdmitted) - Number(a.isAdmitted) || b.netPayableMinor - a.netPayableMinor || b.unbilledWipMinor - a.unbilledWipMinor);

    const allRows = st.accounts.map((acc) => ({
      acc,
      m: computeAccountMetrics(st, acc),
      admitted: Boolean(findActiveBedForPatient(acc.patientRef)),
    }));
    const summary = {
      totalAccounts: allRows.length,
      admittedCount: allRows.filter((x) => x.admitted).length,
      totalWipMinor: allRows.reduce((s, x) => s + x.m.unbilledWipMinor, 0),
      totalBilledDueMinor: allRows.reduce((s, x) => s + x.m.billedDueMinor, 0),
      totalDepositsHeldMinor: allRows.reduce((s, x) => s + x.m.depositsHeldMinor, 0),
      totalNetOutstandingMinor: allRows.reduce((s, x) => s + x.m.netPayableMinor, 0),
      unclearInpatientCount: allRows.filter((x) => x.admitted && !x.m.cleared).length,
    };
    return jsonRes({currency: "XAF", summary, items: rows});
  }
  const folioDet = /^folios\/([0-9a-f-]{36})$/i.exec(sub);
  if (folioDet) {
    const id = folioDet[1].toLowerCase();
    const acc = st.accounts.find((a) => a.accountId === id);
    if (!acc) return jsonRes({error: "notfound"}, 404);
    const metrics = computeAccountMetrics(st, acc);
    const bedInfo = findActiveBedForPatient(acc.patientRef);
    return jsonRes({
      ...acc,
      patientName: PATIENT_LABELS[acc.patientRef] || acc.patientName || "Patient",
      bedInfo,
      metrics,
      charges: st.charges.filter((c) => c.accountId === id),
      invoices: st.invoices.filter((i) => i.accountId === id),
      deposits: (st.deposits || []).filter((d) => d.accountId === id),
      payments: st.payments.filter((p) => p.patientRef === acc.patientRef),
      coverages: metrics.coverages,
    });
  }
  if (sub === "deposits") {
    return jsonRes(st.deposits || []);
  }
  if (sub === "worklists/uninvoiced") {
    const posted = st.charges.filter((c) => c.status === "POSTED" || c.status === "CALCULATED").map((c) => ({
      ...c,
      amountMinor: Number(c.netMinor) + Number(c.taxMinor || 0),
    }));
    return jsonRes({total: posted.length, items: posted});
  }
  if (sub === "worklists/unpriced") {
    return jsonRes({total: 0, items: []});
  }
  // Consultation fee before triage: the preview has no triage arrivals, so the list is empty (the real list comes from M19).
  if (sub === "worklists/consultation-fees") {
    return jsonRes({total: 0, offset: 0, windowHours: null, notConfigured: 0, items: []});
  }

  // Payments & Receipts
  if (sub === "payments") {
    const statusFilter = url.searchParams.get("status");
    const list = statusFilter ? st.payments.filter((p) => p.status === statusFilter) : st.payments;
    return jsonRes(list);
  }
  // The day's money, added up over every confirmed payment as the billing service does (the preview keeps no categories, so a payment counts as OTHER).
  if (sub === "payments/totals") {
    const days = Math.min(366, Math.max(1, Number(url.searchParams.get("days")) || 1));
    const zone = "Africa/Douala";
    const dayOf = (v) => new Date(v).toLocaleDateString("en-CA", {timeZone: zone});
    const span = Array.from({length: days}, (_x, k) => dayOf(Date.now() - (days - 1 - k) * 86400000));
    const today = span[span.length - 1];
    const paid = st.payments.filter((p) => p.status === "CONFIRMED" && span.includes(dayOf(p.createdAt)));
    const kept = (st.deposits || []).filter((d) => span.includes(dayOf(d.issuedAt)));
    const back = st.refunds.filter((r) => r.status === "SETTLED" && r.settledAt && dayOf(r.settledAt) === today);
    const sum = (l) => l.reduce((s, p) => s + Number(p.amountMinor || 0), 0);
    const currencies = [...new Set([...paid, ...kept, ...back].map((p) => p.currency))].map((currency) => {
      const dep = kept.filter((d) => d.currency === currency), depNow = dep.filter((d) => dayOf(d.issuedAt) === today);
      const all = paid.filter((p) => p.currency === currency);
      const now = all.filter((p) => dayOf(p.createdAt) === today);
      const hour = (p) => Number(new Intl.DateTimeFormat("en-GB", {timeZone: zone, hour: "2-digit", hourCycle: "h23"}).format(new Date(p.createdAt ?? p.issuedAt ?? p.settledAt)));
      const backNow = back.filter((r) => r.currency === currency);
      return {
        currency, todayMinor: sum(now), todayReceipts: now.length,
        todayDepositsMinor: sum(depNow), todayDepositReceipts: depNow.length, todayGivenBackMinor: sum(back.filter((r) => r.currency === currency)),
        depositsByTender: [...new Set(depNow.map((d) => d.tenderCode))].map((tenderCode) => { const l = depNow.filter((d) => d.tenderCode === tenderCode); return {tenderCode, amountMinor: sum(l), receipts: l.length}; }),
        byDay: span.map((d) => { const l = all.filter((p) => dayOf(p.createdAt) === d); return {day: d, amountMinor: sum(l), receipts: l.length, depositsMinor: sum(dep.filter((x) => dayOf(x.issuedAt) === d))}; }),
        byHour: [...new Set([...now.map(hour), ...depNow.map((d) => hour({issuedAt: d.issuedAt})), ...backNow.map((r) => hour({settledAt: r.settledAt}))])].sort((a, b) => a - b).map((h) => { const l = now.filter((p) => hour(p) === h); return {hour: h, amountMinor: sum(l), receipts: l.length, depositsMinor: sum(depNow.filter((d) => hour({issuedAt: d.issuedAt}) === h)), givenBackMinor: sum(backNow.filter((r) => hour({settledAt: r.settledAt}) === h))}; }),
        byTender: [...new Set(now.map((p) => p.tenderCode))].map((tenderCode) => {
          const l = now.filter((p) => p.tenderCode === tenderCode), waiting = sum(l.filter((p) => p.verified === false));
          return {tenderCode, amountMinor: sum(l), receipts: l.length, kind: tenderCode === "CASH" ? "CASH" : "OTHER", checkedMinor: sum(l) - waiting, toCheckMinor: waiting};
        }),
        byCategory: now.length ? [{category: "OTHER", amountMinor: sum(now)}] : [],
      };
    });
    return jsonRes({today, days, timeZone: zone, currencies});
  }
  const recMatch = /^payments\/([0-9a-f-]{36})\/receipt$/i.exec(sub);
  if (recMatch) {
    const id = recMatch[1].toLowerCase();
    const pay = st.payments.find((p) => p.paymentId === id);
    if (!pay) return jsonRes({error: "notfound"}, 404);
    return jsonRes(pay);
  }

  // Refunds
  if (sub === "refunds") {
    const statusFilter = url.searchParams.get("status");
    const list = statusFilter ? st.refunds.filter((r) => r.status === statusFilter) : st.refunds;
    return jsonRes(list);
  }

  // SYSCOHADA Ledger, Trial Balance, Statements, Aging
  if (sub === "ledger/trial-balance") {
    return jsonRes({currency: "XAF", rows: computeTrialBalance(st)});
  }
  if (sub === "ledger/journals") {
    const jFilter = url.searchParams.get("journal");
    const accFilter = url.searchParams.get("accountCode");
    const qFilter = (url.searchParams.get("q") || "").trim().toLowerCase();
    let list = st.journals;
    if (jFilter) list = list.filter((j) => j.journalCode === jFilter);
    if (accFilter) list = list.filter((j) => j.lines.some((l) => l.accountCode === accFilter));
    if (qFilter) {
      list = list.filter((j) =>
        `${j.entryNumber} ${j.reference} ${j.label}`.toLowerCase().includes(qFilter) ||
        j.lines.some((l) => `${l.accountCode} ${l.label}`.toLowerCase().includes(qFilter)),
      );
    }
    return jsonRes({currency: "XAF", items: list});
  }
  if (sub === "ledger/statements") {
    return jsonRes(computeStatements(st));
  }
  if (sub === "ledger/aging") {
    return jsonRes(computeAging(st));
  }

  // QuickBooks-style Expenses & Vendor Bills
  if (sub === "expenses") {
    const statusFilter = url.searchParams.get("status");
    const list = statusFilter ? st.expenses.filter((e) => e.status === statusFilter) : st.expenses;
    return jsonRes({currency: "XAF", items: list});
  }

  // Bank / MoMo / Cash Reconciliations
  if (sub === "reconciliations") {
    return jsonRes({currency: "XAF", items: st.reconciliations, ledgerAccounts: st.ledgerAccounts.filter((a) => a.syscohadaClass === 5)});
  }

  return jsonRes([]);
}

/** Demo only: answers the billing commands and changes the invented figures in memory. Null when the address is not a billing one. */
export function handleM19Post(path, parsedBody, claims, jsonRes) {
  const st = getM19State();
  const prefix = "/api/v1/operations/M19/billing/";
  if (!path.startsWith(prefix)) return null;
  const sub = path.slice(prefix.length);
  const body = parsedBody && typeof parsedBody === "object" ? parsedBody : {};
  const actor = claims?.preferred_username || claims?.sub || "accountant";

  // Open Billing Account
  if (sub === "accounts") {
    const n = nextSeq(st);
    const created = {
      accountId: makeUuid("ac100000", n),
      patientRef: String(body.patientRef || P.amadou).toLowerCase(),
      encounterRef: body.encounterRef || null,
      visitRef: body.visitRef || null,
      currency: body.currency || "XAF",
      status: "OPEN",
      chargedMinor: 0,
    };
    st.accounts.unshift(created);
    return jsonRes(created, 201);
  }

  // Close Account
  const accClose = /^accounts\/([0-9a-f-]{36})\/close$/i.exec(sub);
  if (accClose) {
    const acc = st.accounts.find((a) => a.accountId === accClose[1].toLowerCase());
    if (!acc) return jsonRes({error: "notfound"}, 404);
    const hasOpen = st.invoices.some((i) => i.accountId === acc.accountId && (i.status === "DRAFT" || (i.status === "ISSUED" && i.patientDueMinor > 0)));
    if (hasOpen) return jsonRes({error: "account_has_open_items"}, 409);
    acc.status = "CLOSED";
    return jsonRes(acc, 200);
  }

  // Group Posted Charges into Draft Invoice
  const accDraftInv = /^accounts\/([0-9a-f-]{36})\/invoices$/i.exec(sub);
  if (accDraftInv) {
    const id = accDraftInv[1].toLowerCase();
    const acc = st.accounts.find((a) => a.accountId === id);
    if (!acc) return jsonRes({error: "notfound"}, 404);
    const postable = st.charges.filter((c) => c.accountId === id && c.status === "POSTED");
    if (postable.length === 0) return jsonRes({error: "no_postable_charges"}, 409);
    const n = nextSeq(st);
    const subtotalMinor = postable.reduce((s, c) => s + Number(c.netMinor), 0);
    const taxMinor = postable.reduce((s, c) => s + Number(c.taxMinor || 0), 0);
    const totalMinor = subtotalMinor + taxMinor;
    const draft = {
      invoiceId: makeUuid("in100000", n),
      accountId: id,
      invoiceNumber: `PROV-2026-${n}`,
      patientRef: acc.patientRef,
      status: "DRAFT",
      currency: acc.currency,
      subtotalMinor,
      taxMinor,
      totalMinor,
      payerAllocatedMinor: 0,
      patientDueMinor: totalMinor,
      depositAppliedMinor: 0,
      issuedAt: nowIso(0),
      dueDate: nowIso(20160),
      createdBy: actor,
      version: 1,
      disputeOpen: false,
      lines: postable.map((c, idx) => ({
        lineNo: idx + 1,
        chargeCode: c.chargeCode,
        revenueAccountCode: c.revenueAccountCode || "7061",
        description: c.description || c.chargeCode,
        quantity: c.quantity,
        netMinor: c.netMinor,
        taxMinor: c.taxMinor || 0,
        wipPosted: Boolean(c.wipPosted),
      })),
      allocations: [],
    };
    for (const c of postable) c.status = "INVOICED";
    st.invoices.unshift(draft);
    return jsonRes(draft, 201);
  }

  // Account Visit Link
  const accVisit = /^accounts\/([0-9a-f-]{36})\/visit$/i.exec(sub);
  if (accVisit) {
    const acc = st.accounts.find((a) => a.accountId === accVisit[1].toLowerCase());
    if (!acc) return jsonRes({error: "notfound"}, 404);
    acc.visitRef = body.visitRef;
    return jsonRes(acc, 200);
  }

  // Coverages
  const accCov = /^accounts\/([0-9a-f-]{36})\/coverages$/i.exec(sub);
  if (accCov) {
    const n = nextSeq(st);
    const cov = {
      coverageId: makeUuid("cv100000", n),
      accountId: accCov[1].toLowerCase(),
      kind: body.kind || "CREDIT",
      limitMinor: body.limitMinor ?? null,
      basisRef: body.basisRef || "POLICY",
      validUntil: body.validUntil || nowIso(43200),
      status: "REQUESTED",
      version: 1,
    };
    st.coverages.unshift(cov);
    return jsonRes(cov, 201);
  }
  const covDec = /^coverages\/([0-9a-f-]{36})\/(decision|revoke)$/i.exec(sub);
  if (covDec) {
    const cov = st.coverages.find((c) => c.coverageId === covDec[1].toLowerCase());
    if (!cov) return jsonRes({error: "notfound"}, 404);
    cov.status = covDec[2] === "revoke" ? "REVOKED" : body.decision === "APPROVE" ? "APPROVED" : "REJECTED";
    cov.version += 1;
    return jsonRes(cov, 200);
  }

  // Charge Capture
  if (sub === "charges") {
    const acc = st.accounts.find((a) => a.accountId === body.accountId);
    if (!acc) return jsonRes({error: "notfound"}, 404);
    const cc = st.chargeCodes.find((c) => c.code === body.chargeCode && c.status === "ACTIVE");
    if (!cc) return jsonRes({error: "charge_code_not_configured"}, 422);
    const tp = st.tariffPrices.find((p) => (p.charge_code === cc.code || p.chargeCode === cc.code) && p.status === "ACTIVE");
    const unitPrice = tp ? Number(tp.unitPriceMinor) : 15000;
    const qty = Math.max(1, Number(body.quantity || 1));
    const gross = unitPrice * qty;
    const taxRate = cc.taxCode ? st.taxRates.find((tr) => tr.code === cc.taxCode && tr.status === "ACTIVE") : null;
    const rateBp = taxRate ? Number(taxRate.rateBp || 0) : 0;
    const netMinor = rateBp > 0 ? Math.round((gross * 10000) / (10000 + rateBp)) : gross;
    const taxMinor = gross - netMinor;
    const n = nextSeq(st);
    const ch = {
      chargeId: makeUuid("ch100000", n),
      accountId: acc.accountId,
      patientRef: acc.patientRef,
      chargeCode: cc.code,
      description: cc.description,
      quantity: qty,
      netMinor,
      taxMinor,
      revenueAccountCode: cc.revenueAccountCode || "7061",
      currency: acc.currency,
      status: "CALCULATED",
      sourceKind: body.sourceKind || "CONSULTATION",
      sourceRef: body.sourceRef || `ACT-${n}`,
      createdBy: actor,
      version: 1,
    };
    st.charges.unshift(ch);
    acc.chargedMinor += gross;
    return jsonRes(ch, 201);
  }

  const chAct = /^charges\/([0-9a-f-]{36})\/(post|discount|reverse)$/i.exec(sub);
  if (chAct) {
    const ch = st.charges.find((c) => c.chargeId === chAct[1].toLowerCase());
    if (!ch) return jsonRes({error: "notfound"}, 404);
    const op = chAct[2];
    if (op === "post") {
      ch.status = "POSTED";
      ch.version += 1;
    } else if (op === "discount") {
      const disc = Number(body.discountMinor || 0);
      if (disc > ch.netMinor) return jsonRes({error: "discount_exceeds_charge"}, 409);
      ch.netMinor -= disc;
      const acc = st.accounts.find((a) => a.accountId === ch.accountId);
      if (acc) acc.chargedMinor = Math.max(0, acc.chargedMinor - disc);
      ch.version += 1;
    } else if (op === "reverse") {
      ch.status = "REVERSED";
      ch.version += 1;
      const acc = st.accounts.find((a) => a.accountId === ch.accountId);
      if (acc) acc.chargedMinor = Math.max(0, acc.chargedMinor - ch.netMinor - (ch.taxMinor || 0));
    }
    return jsonRes(ch, 200);
  }

  // Invoice Issue / Cancel / Dispute / Credit Note / Payer Allocations
  const invAct = /^invoices\/([0-9a-f-]{36})\/(issue|cancel|disputes|credit-note|allocations)$/i.exec(sub);
  if (invAct) {
    const inv = st.invoices.find((i) => i.invoiceId === invAct[1].toLowerCase());
    if (!inv) return jsonRes({error: "notfound"}, 404);
    const op = invAct[2];
    if (op === "issue") {
      if (inv.status !== "DRAFT") return jsonRes({error: "invalid_state"}, 409);
      issueInvoiceAndReclassify(st, inv);
      return jsonRes(inv, 200);
    }
    if (op === "cancel") {
      if (inv.payerAllocatedMinor > 0 || inv.patientDueMinor < inv.totalMinor) return jsonRes({error: "invoice_has_settlement_activity"}, 409);
      inv.status = "CANCELLED";
      inv.version += 1;
      const existing = st.issuedDocuments.get(String(inv.invoiceNumber || "").toUpperCase());
      if (existing) existing.status = "CANCELLED";
      return jsonRes(inv, 200);
    }
    if (op === "disputes") {
      const n = nextSeq(st);
      const disp = {disputeId: makeUuid("dp100000", n), invoiceId: inv.invoiceId, reason: body.reason || "Contestation", status: "OPEN", raisedAt: nowIso(0)};
      st.disputes.unshift(disp);
      inv.disputeOpen = true;
      inv.version += 1;
      return jsonRes(disp, 201);
    }
    if (op === "allocations") {
      if (inv.status === "CANCELLED") return jsonRes({error: "invalid_state"}, 409);
      const payerRef = String(body.payerRef || "").trim();
      const amount = Number(body.amountMinor || 0);
      if (!payerRef || amount <= 0) return jsonRes({error: "invalid_amount"}, 422);
      if (amount > Number(inv.patientDueMinor || 0)) return jsonRes({error: "allocation_exceeds_balance"}, 409);
      const n = nextSeq(st);
      const alloc = {
        allocationId: makeUuid("al100000", n),
        payerRef,
        amountMinor: amount,
        status: "ALLOCATED",
      };
      inv.allocations = [...(inv.allocations || []), alloc];
      inv.payerAllocatedMinor = Number(inv.payerAllocatedMinor || 0) + amount;
      inv.patientDueMinor = Math.max(0, Number(inv.patientDueMinor || 0) - amount);
      inv.version += 1;
      if (inv.status === "ISSUED") {
        postJournalEntry(st, {
          journalCode: "OD",
          reference: `TIERS-${inv.invoiceNumber}`,
          label: `Prise en charge ${payerRef} sur ${inv.invoiceNumber}`,
          currency: inv.currency,
          lines: [
            {accountCode: "4118", label: `Assureur ${payerRef}`, debitMinor: amount, creditMinor: 0},
            {accountCode: "4111", label: `Transfert part tiers-payant ${inv.invoiceNumber}`, debitMinor: 0, creditMinor: amount},
          ],
        });
      }
      return jsonRes(inv, 201);
    }
    if (op === "credit-note") {
      if (inv.status !== "ISSUED" && inv.status !== "SETTLED") return jsonRes({error: "invalid_state"}, 409);
      const amount = Math.min(Number(body.amountMinor || inv.patientDueMinor), inv.totalMinor);
      if (amount <= 0) return jsonRes({error: "invalid_amount"}, 400);
      const n = nextSeq(st);
      inv.patientDueMinor = Math.max(0, inv.patientDueMinor - amount);
      if (inv.patientDueMinor === 0 && inv.payerAllocatedMinor === 0) inv.status = "SETTLED";
      inv.version += 1;
      const cnRef = `AV-2026-${String(n).padStart(4, "0")}`;
      const issuedAt = nowIso(0);
      registerIssuedDocument(st, {
        docNumber: cnRef,
        docCode: "DOC-M19-06",
        title: `Avoir ${cnRef} sur facture ${inv.invoiceNumber}`,
        counterparty: PATIENT_LABELS[inv.patientRef] || "Patient",
        amountMinor: amount,
        currency: inv.currency,
        issuedAt,
        status: "VALID",
      });
      postJournalEntry(st, {
        journalCode: "OD",
        reference: cnRef,
        label: `Avoir sur facture ${inv.invoiceNumber} — ${body.reason || "Régularisation"}`,
        currency: inv.currency,
        lines: [
          {accountCode: "7061", label: `Annulation partielle ${inv.invoiceNumber}`, debitMinor: amount, creditMinor: 0},
          {accountCode: "4111", label: `Crédit client ${PATIENT_LABELS[inv.patientRef] || "Patient"}`, debitMinor: 0, creditMinor: amount},
        ],
      });
      return jsonRes({creditNoteNumber: cnRef, invoice: inv}, 201);
    }
  }

  // Dispute Resolve
  const dispRes = /^disputes\/([0-9a-f-]{36})\/resolve$/i.exec(sub);
  if (dispRes) {
    const disp = st.disputes.find((d) => d.disputeId === dispRes[1].toLowerCase());
    if (!disp) return jsonRes({error: "notfound"}, 404);
    disp.status = body.outcome === "UPHELD" ? "UPHELD" : "REJECTED";
    disp.resolutionRef = body.resolutionRef;
    const inv = st.invoices.find((i) => i.invoiceId === disp.invoiceId);
    if (inv) {
      inv.disputeOpen = false;
      inv.version += 1;
    }
    return jsonRes(disp, 200);
  }

  // Cashier Shift Open / Close
  if (sub === "shifts") {
    const openAlready = st.shifts.find((s) => s.status === "OPEN" && s.currency === (body.currency || "XAF"));
    if (openAlready) return jsonRes({error: "shift_already_open"}, 409);
    const n = nextSeq(st);
    const opening = Number(body.openingFloatMinor || 0);
    const sh = {
      shiftId: makeUuid("sh100000", n),
      openedAt: nowIso(0),
      cashierId: claims?.sub || "99999999-9999-4999-8999-999999999901",
      cashierLabel: claims?.name || "Caissier(ère)",
      status: "OPEN",
      currency: body.currency || "XAF",
      openingFloatMinor: opening,
      cashCollectedMinor: 0,
      cashRefundedMinor: 0,
      expectedCashMinor: opening,
      varianceMinor: null,
    };
    st.shifts.unshift(sh);
    return jsonRes(sh, 201);
  }

  const shiftClose = /^shifts\/([0-9a-f-]{36})\/close$/i.exec(sub);
  if (shiftClose) {
    const sh = st.shifts.find((s) => s.shiftId === shiftClose[1].toLowerCase());
    if (!sh) return jsonRes({error: "notfound"}, 404);
    const counted = Number(body.countedCashMinor ?? sh.expectedCashMinor);
    const variance = counted - Number(sh.expectedCashMinor);
    if (variance !== 0 && !String(body.varianceReason || "").trim()) {
      return jsonRes({error: "variance_reason_required"}, 422);
    }
    sh.status = "CLOSED";
    sh.closedAt = nowIso(0);
    sh.countedCashMinor = counted;
    sh.varianceMinor = variance;
    sh.varianceReason = body.varianceReason || null;
    if (body.depositToBank && counted > 0) {
      postJournalEntry(st, {
        journalCode: "CA",
        reference: `Z-${sh.shiftId.slice(0, 8).toUpperCase()}`,
        label: `Remise en banque clôture caisse ${sh.cashierLabel}`,
        currency: sh.currency,
        lines: [
          {accountCode: "5211", label: "Banque BICEC (remise espèces)", debitMinor: counted, creditMinor: 0},
          {accountCode: "5711", label: "Sortie caisse clôturée", debitMinor: 0, creditMinor: counted},
        ],
      });
    }
    return jsonRes(sh, 200);
  }

  // Payments (Single or Split-Tender POS Batch)
  if (sub === "payments" || sub === "payments/batch") {
    const legs = sub === "payments/batch" && Array.isArray(body.legs) ? body.legs : [body];
    const firstInv = st.invoices.find((i) => i.invoiceId === (body.invoiceId || legs[0]?.invoiceId));
    if (!firstInv) return jsonRes({error: "notfound"}, 404);
    const totalPay = legs.reduce((s, l) => s + Number(l.amountMinor || 0), 0);
    if (totalPay <= 0 || totalPay > Number(firstInv.patientDueMinor)) {
      return jsonRes({error: "amount_exceeds_balance"}, 409);
    }
    const openShift = st.shifts.find((s) => s.status === "OPEN" && s.currency === firstInv.currency);
    if (legs.some((l) => l.tenderCode === "CASH") && !openShift) {
      return jsonRes({error: "open_shift_required"}, 409);
    }

    const createdPayments = [];
    for (const leg of legs) {
      const n = nextSeq(st);
      const amt = Number(leg.amountMinor || 0);
      if (amt <= 0) continue;
      firstInv.patientDueMinor = Math.max(0, Number(firstInv.patientDueMinor) - amt);
      if (firstInv.patientDueMinor === 0 && Number(firstInv.payerAllocatedMinor || 0) === 0) {
        firstInv.status = "SETTLED";
      }
      firstInv.version += 1;

      const isCash = leg.tenderCode === "CASH";
      const recMinor = isCash ? Number(leg.receivedMinor ?? amt) : undefined;
      const changeMinor = isCash && recMinor !== undefined ? Math.max(0, recMinor - amt) : undefined;
      if (isCash && openShift) {
        openShift.cashCollectedMinor = (openShift.cashCollectedMinor || 0) + amt;
        openShift.expectedCashMinor = Number(openShift.expectedCashMinor || 0) + amt;
      }

      const tt = st.tenderTypes.find((t) => t.code === leg.tenderCode);
      const debitAcc = tt?.ledgerAccountCode || (isCash ? "5711" : leg.tenderCode === "MOBILE_MONEY" ? "5311" : "5211");
      const jCode = isCash ? "CA" : "BQ";

      const pmt = {
        paymentId: makeUuid("pa100000", n),
        invoiceId: firstInv.invoiceId,
        invoiceNumber: firstInv.invoiceNumber,
        receiptNumber: `RCP-26-${n}`,
        patientRef: firstInv.patientRef,
        tenderCode: leg.tenderCode,
        externalRef: leg.externalRef || undefined,
        amountMinor: amt,
        receivedMinor: recMinor,
        changeMinor,
        currency: firstInv.currency,
        status: "CONFIRMED",
        verified: true,
        balanceAfterMinor: firstInv.patientDueMinor,
        issuedAt: nowIso(0),
        createdAt: nowIso(0),
      };
      st.payments.unshift(pmt);
      createdPayments.push(pmt);
      registerIssuedDocument(st, {
        docNumber: pmt.receiptNumber,
        docCode: "P11",
        title: `Reçu de paiement ${pmt.receiptNumber}`,
        counterparty: PATIENT_LABELS[firstInv.patientRef] || "Patient",
        amountMinor: pmt.amountMinor,
        currency: pmt.currency,
        issuedAt: pmt.issuedAt,
        status: "VALID",
      });

      postJournalEntry(st, {
        journalCode: jCode,
        reference: pmt.receiptNumber,
        label: `Encaissement ${leg.tenderCode} #${pmt.receiptNumber} (${firstInv.invoiceNumber}) — ${PATIENT_LABELS[firstInv.patientRef] || "Patient"}`,
        currency: firstInv.currency,
        lines: [
          {accountCode: debitAcc, label: `Règlement ${leg.tenderCode}`, debitMinor: amt, creditMinor: 0},
          {accountCode: "4111", label: `Client ${PATIENT_LABELS[firstInv.patientRef] || "Patient"}`, debitMinor: 0, creditMinor: amt},
        ],
      });
    }
    return jsonRes(sub === "payments/batch" ? {payments: createdPayments, primary: createdPayments[0], invoice: firstInv} : createdPayments[0], 201);
  }

  // Direct Manual Payment (walk-in, ad-hoc fee, or direct billing + settlement in 1 step)
  if (sub === "payments/manual") {
    const patientRef = String(body.patientRef || P.amadou).toLowerCase();
    const currency = String(body.currency || "XAF").toUpperCase();
    const amt = Math.round(Number(body.amountMinor || 0));
    const tenderCode = String(body.tenderCode || "CASH").toUpperCase();
    const chargeCode = String(body.chargeCode || "").trim();
    const sourceKind = String(body.sourceKind || "OTHER").toUpperCase();
    const desc = String(body.description || "").trim() || "Règlement manuel guichet";
    if (amt <= 0) return jsonRes({error: "amount_too_large"}, 422);

    const openShift = st.shifts.find((s) => s.status === "OPEN" && s.currency === currency);
    if (tenderCode === "CASH" && !openShift) {
      return jsonRes({error: "open_shift_required"}, 409);
    }

    let acc = st.accounts.find((a) => a.patientRef === patientRef && a.status === "OPEN" && a.currency === currency);
    if (!acc) {
      const an = nextSeq(st);
      acc = {
        accountId: makeUuid("ac100000", an),
        patientRef,
        encounterRef: null,
        visitRef: null,
        currency,
        status: "OPEN",
        chargedMinor: 0,
      };
      st.accounts.unshift(acc);
    }

    const cc = chargeCode ? st.chargeCodes.find((c) => c.code === chargeCode) : null;
    const revAcc = cc?.revenueAccountCode || (sourceKind === "DISPENSE" ? "7071" : sourceKind === "LAB_TEST" || sourceKind === "IMAGING" ? "7062" : sourceKind === "BED" ? "7063" : "7061");
    const isTaxable = cc?.taxCode === "TVA_1925" || sourceKind === "DISPENSE";
    const netMinor = isTaxable ? Math.round((amt * 10000) / 11925) : amt;
    const taxMinor = amt - netMinor;

    const chSeq = nextSeq(st);
    st.charges.unshift({
      chargeId: makeUuid("ch100000", chSeq),
      accountId: acc.accountId,
      patientRef,
      chargeCode: cc?.code || "MAN_FEE",
      description: desc,
      quantity: 1,
      netMinor,
      taxMinor,
      revenueAccountCode: revAcc,
      currency,
      status: "INVOICED",
      sourceKind,
      sourceRef: `MAN-${chSeq}`,
      createdBy: actor,
      version: 1,
    });
    acc.chargedMinor += amt;

    const invSeq = nextSeq(st);
    const invNumber = `INV-2026-${String(invSeq).padStart(4, "0")}`;
    const issuedAt = nowIso(0);
    const inv = {
      invoiceId: makeUuid("in100000", invSeq),
      accountId: acc.accountId,
      invoiceNumber: invNumber,
      patientRef,
      status: "SETTLED",
      orderCategory: sourceKind === "DISPENSE" ? "MEDICATION" : sourceKind === "LAB_TEST" ? "LAB_TEST" : sourceKind === "IMAGING" ? "IMAGING" : "MANUAL",
      orderSummary: desc,
      currency,
      subtotalMinor: netMinor,
      taxMinor,
      totalMinor: amt,
      payerAllocatedMinor: 0,
      patientDueMinor: 0,
      issuedAt,
      dueDate: issuedAt,
      createdBy: actor,
      version: 2,
      disputeOpen: false,
      lines: [{lineNo: 1, chargeCode: cc?.code || "MAN_FEE", revenueAccountCode: revAcc, description: desc, quantity: 1, netMinor, taxMinor}],
      allocations: [],
    };
    st.invoices.unshift(inv);
    registerIssuedDocument(st, {
      docNumber: invNumber,
      docCode: "P10",
      title: `Facture normalisée ${invNumber}`,
      counterparty: PATIENT_LABELS[patientRef] || String(body.patientName || "Patient"),
      amountMinor: amt,
      currency,
      issuedAt,
      status: "VALID",
    });

    const pSeq = nextSeq(st);
    const isCash = tenderCode === "CASH";
    const recMinor = isCash ? Number(body.receivedMinor ?? amt) : undefined;
    const changeMinor = isCash && recMinor !== undefined ? Math.max(0, recMinor - amt) : undefined;
    if (isCash && openShift) {
      openShift.cashCollectedMinor = (openShift.cashCollectedMinor || 0) + amt;
      openShift.expectedCashMinor = Number(openShift.expectedCashMinor || 0) + amt;
    }

    const tt = st.tenderTypes.find((t) => t.code === tenderCode);
    const debitAcc = tt?.ledgerAccountCode || (isCash ? "5711" : tenderCode === "MOBILE_MONEY" ? "5311" : "5211");

    const pmt = {
      paymentId: makeUuid("pa100000", pSeq),
      invoiceId: inv.invoiceId,
      invoiceNumber: invNumber,
      receiptNumber: `RCP-26-${pSeq}`,
      patientRef,
      patientName: PATIENT_LABELS[patientRef] || body.patientName || undefined,
      tenderCode,
      externalRef: body.externalRef || undefined,
      amountMinor: amt,
      receivedMinor: recMinor,
      changeMinor,
      currency,
      status: "CONFIRMED",
      verified: true,
      balanceAfterMinor: 0,
      issuedAt,
      createdAt: issuedAt,
    };
    st.payments.unshift(pmt);
    registerIssuedDocument(st, {
      docNumber: pmt.receiptNumber,
      docCode: "P11",
      title: `Reçu de paiement ${pmt.receiptNumber}`,
      counterparty: PATIENT_LABELS[patientRef] || String(body.patientName || "Patient"),
      amountMinor: amt,
      currency,
      issuedAt,
      status: "VALID",
    });

    postJournalEntry(st, {
      journalCode: "VT",
      reference: invNumber,
      label: `Facturation directe ${desc} — ${PATIENT_LABELS[patientRef] || "Patient"}`,
      currency,
      lines: [
        {accountCode: "4111", label: `Client ${PATIENT_LABELS[patientRef] || "Patient"}`, debitMinor: amt, creditMinor: 0},
        {accountCode: revAcc, label: desc, debitMinor: 0, creditMinor: netMinor},
        ...(taxMinor > 0 ? [{accountCode: "4432", label: "TVA facturée", debitMinor: 0, creditMinor: taxMinor}] : []),
      ],
    });
    postJournalEntry(st, {
      journalCode: isCash ? "CA" : "BQ",
      reference: pmt.receiptNumber,
      label: `Encaissement manuel ${tenderCode} #${pmt.receiptNumber} (${desc})`,
      currency,
      lines: [
        {accountCode: debitAcc, label: `Règlement ${tenderCode}`, debitMinor: amt, creditMinor: 0},
        {accountCode: "4111", label: `Client ${PATIENT_LABELS[patientRef] || "Patient"}`, debitMinor: 0, creditMinor: amt},
      ],
    });
    return jsonRes(pmt, 201);
  }

  // Payment Lookup / Verify / Refund Request
  const payAct = /^payments\/([0-9a-f-]{36})\/(lookup|verification|refunds)$/i.exec(sub);
  if (payAct) {
    const pay = st.payments.find((p) => p.paymentId === payAct[1].toLowerCase());
    if (!pay) return jsonRes({error: "notfound"}, 404);
    const op = payAct[2];
    if (op === "lookup" || op === "verification") {
      pay.status = "CONFIRMED";
      pay.verified = true;
      return jsonRes(pay, 200);
    }
    if (op === "refunds") {
      const n = nextSeq(st);
      const ref = {
        refundId: makeUuid("rf100000", n),
        paymentId: pay.paymentId,
        invoiceId: pay.invoiceId,
        tenderCode: pay.tenderCode,
        amountMinor: Number(body.amountMinor || pay.amountMinor),
        currency: pay.currency,
        reason: body.reason || "Remboursement demandé",
        status: "REQUESTED",
        requestedAt: nowIso(0),
      };
      st.refunds.unshift(ref);
      return jsonRes(ref, 201);
    }
  }

  // Refund Decision / Settle
  const refAct = /^refunds\/([0-9a-f-]{36})\/(decision|settle)$/i.exec(sub);
  if (refAct) {
    const ref = st.refunds.find((r) => r.refundId === refAct[1].toLowerCase());
    if (!ref) return jsonRes({error: "notfound"}, 404);
    if (refAct[2] === "decision") {
      ref.status = body.decision === "APPROVE" ? "APPROVED" : "REJECTED";
      ref.decisionNote = body.note;
      return jsonRes(ref, 200);
    }
    if (refAct[2] === "settle") {
      ref.status = "SETTLED";
      ref.settledAt = nowIso(0);
      ref.settlementRef = body.settlementRef || "REF-OUT";
      const inv = ref.invoiceId ? st.invoices.find((i) => i.invoiceId === ref.invoiceId) : null;
      if (inv) {
        inv.patientDueMinor += ref.amountMinor;
        if (inv.status === "SETTLED") inv.status = "ISSUED";
        inv.version += 1;
      }
      if (ref.tenderCode === "CASH") {
        const openShift = st.shifts.find((s) => s.status === "OPEN" && s.currency === ref.currency);
        if (openShift) {
          openShift.cashRefundedMinor = (openShift.cashRefundedMinor || 0) + ref.amountMinor;
          openShift.expectedCashMinor = Math.max(0, Number(openShift.expectedCashMinor || 0) - ref.amountMinor);
        }
      }
      postJournalEntry(st, {
        journalCode: ref.tenderCode === "CASH" ? "CA" : "BQ",
        reference: ref.settlementRef,
        label: `Remboursement client (${ref.reason})`,
        currency: ref.currency,
        lines: [
          {accountCode: "4111", label: "Remboursement client", debitMinor: ref.amountMinor, creditMinor: 0},
          {accountCode: ref.tenderCode === "CASH" ? "5711" : "5211", label: "Décaissement remboursement", debitMinor: 0, creditMinor: ref.amountMinor},
        ],
      });
      return jsonRes(ref, 200);
    }
  }

  // Printable Official A4 Documents (P11, P10, DOC-M19-03, DOC-M19-06, DOC-M19-07, DOC-M19-08, DOC-M19-09)
  const printReceipt = /^payments\/([0-9a-f-]{36})\/receipt\/print$/i.exec(sub);
  if (printReceipt) {
    const pay = st.payments.find((p) => p.paymentId === printReceipt[1].toLowerCase());
    if (!pay) return jsonRes({error: "notfound"}, 404);
    const tpl = st.printTemplates.find((t) => t.docCode === "P11");
    const counterparty = PATIENT_LABELS[pay.patientRef] || "Patient";
    const doc = registerPrintDoc(
      st,
      `rcp-${pay.paymentId.slice(0, 4)}`,
      {
        docNumber: pay.receiptNumber,
        docCode: "P11",
        title: `Reçu de paiement ${pay.receiptNumber}`,
        counterparty,
        amountMinor: pay.amountMinor,
        currency: pay.currency,
        issuedAt: pay.issuedAt,
        issuerName: tpl?.issuerName,
        issuerTaxId: tpl?.issuerTaxId,
        official: true,
        cancelled: pay.status === "FAILED",
      },
      ({copyNo, duplicate, issued}) =>
        renderHtmlPrint({
          title: `REÇU DE PAIEMENT N° ${pay.receiptNumber}`,
          subtitle: `Facture : ${pay.invoiceNumber || "—"} · Date : ${String(pay.issuedAt).slice(0, 10)}`,
          docNumber: issued.docNumber,
          docCode: issued.docCode,
          signature: issued.signature,
          qrDataUrl: issued.qrDataUrl,
          copyNo,
          duplicate,
          official: true,
          cancelled: pay.status === "FAILED",
          issuer: tpl,
          metaHtml: `<div><strong>Patient :</strong> ${escapeHtml(counterparty)}</div><div><strong>Mode :</strong> ${escapeHtml(pay.tenderCode)}</div><div><strong>Réf. externe :</strong> ${escapeHtml(pay.externalRef || pay.receiptNumber)}</div>`,
          rowsHtml: `<table><thead><tr><th>Patient</th><th>Mode de règlement</th><th>Référence</th><th class="num">Montant</th></tr></thead>
            <tbody><tr><td>${escapeHtml(counterparty)}</td><td>${escapeHtml(pay.tenderCode)}</td><td>${escapeHtml(pay.externalRef || pay.receiptNumber)}</td><td class="num">${fmtMoney(st, pay.amountMinor, pay.currency)}</td></tr></tbody></table>`,
          totalsHtml: `<div><span>Montant encaissé</span><span>${fmtMoney(st, pay.amountMinor, pay.currency)}</span></div>
            ${pay.receivedMinor != null ? `<div><span>Espèces reçues</span><span>${fmtMoney(st, pay.receivedMinor, pay.currency)}</span></div>` : ""}
            ${pay.changeMinor != null ? `<div><span>Monnaie rendue</span><span>${fmtMoney(st, pay.changeMinor, pay.currency)}</span></div>` : ""}
            <div class="grand"><span>Solde patient restant</span><span>${fmtMoney(st, pay.balanceAfterMinor ?? 0, pay.currency)}</span></div>`,
        }),
    );
    return jsonRes(doc, 201);
  }

  const printInvoice = /^print\/invoices\/([0-9a-f-]{36})$/i.exec(sub);
  if (printInvoice) {
    const inv = st.invoices.find((i) => i.invoiceId === printInvoice[1].toLowerCase());
    if (!inv) return jsonRes({error: "notfound"}, 404);
    const tpl = st.printTemplates.find((t) => t.docCode === "P10");
    const docNumber = inv.invoiceNumber || `PROV-${inv.invoiceId.slice(0, 8).toUpperCase()}`;
    const counterparty = PATIENT_LABELS[inv.patientRef] || "Patient";
    const doc = registerPrintDoc(
      st,
      `inv-${inv.invoiceId.slice(0, 4)}`,
      {
        docNumber,
        docCode: "P10",
        title: `Facture ${inv.status === "DRAFT" ? "Proforma" : "Normalisée"} ${docNumber}`,
        counterparty,
        amountMinor: inv.totalMinor,
        currency: inv.currency,
        issuedAt: inv.issuedAt,
        issuerName: tpl?.issuerName,
        issuerTaxId: tpl?.issuerTaxId,
        official: inv.status !== "DRAFT",
        cancelled: inv.status === "CANCELLED",
      },
      ({copyNo, duplicate, issued}) =>
        renderHtmlPrint({
          title: `FACTURE ${inv.status === "DRAFT" ? "PROFORMA" : "NORMALISÉE"} ${docNumber}`,
          subtitle: `Patient : ${counterparty} · Statut : ${inv.status} · Émise le : ${String(inv.issuedAt || "").slice(0, 10)}`,
          docNumber: issued.docNumber,
          docCode: issued.docCode,
          signature: issued.signature,
          qrDataUrl: issued.qrDataUrl,
          copyNo,
          duplicate,
          official: inv.status !== "DRAFT",
          cancelled: inv.status === "CANCELLED",
          issuer: tpl,
          metaHtml: `<div><strong>Patient :</strong> ${escapeHtml(counterparty)}</div><div><strong>Échéance :</strong> ${escapeHtml(String(inv.dueDate || "").slice(0, 10) || "—")}</div><div><strong>Statut :</strong> ${escapeHtml(inv.status)}</div>`,
          rowsHtml: `<table><thead><tr><th style="width:36px">#</th><th>Prestation / Acte</th><th class="num" style="width:52px">Qté</th><th class="num">Net HT</th><th class="num">TVA</th><th class="num">Total TTC</th></tr></thead>
            <tbody>${(inv.lines || []).map((l) => `<tr><td>${l.lineNo}</td><td>${escapeHtml(l.description)}</td><td class="num">${l.quantity}</td><td class="num">${fmtMoney(st, l.netMinor, inv.currency)}</td><td class="num">${fmtMoney(st, l.taxMinor || 0, inv.currency)}</td><td class="num">${fmtMoney(st, Number(l.netMinor) + Number(l.taxMinor || 0), inv.currency)}</td></tr>`).join("")}</tbody></table>
            ${(inv.allocations || []).length > 0 ? `<div class="meta-box"><strong>Parts Tiers-Payant / Assureurs :</strong> ${(inv.allocations || []).map((a) => `${escapeHtml(a.payerRef)} (${fmtMoney(st, a.amountMinor, inv.currency)})`).join(" · ")}</div>` : ""}`,
          totalsHtml: `<div><span>Sous-total HT</span><span>${fmtMoney(st, inv.subtotalMinor, inv.currency)}</span></div>
            <div><span>TVA</span><span>${fmtMoney(st, inv.taxMinor || 0, inv.currency)}</span></div>
            <div><span>Total TTC</span><span>${fmtMoney(st, inv.totalMinor, inv.currency)}</span></div>
            <div><span>Part tiers-payant / Assureur</span><span>${fmtMoney(st, inv.payerAllocatedMinor || 0, inv.currency)}</span></div>
            <div class="grand"><span>Net à payer Patient</span><span>${fmtMoney(st, inv.patientDueMinor, inv.currency)}</span></div>`,
        }),
    );
    return jsonRes(doc, 201);
  }

  const printRefund = /^print\/refunds\/([0-9a-f-]{36})$/i.exec(sub);
  if (printRefund) {
    const ref = st.refunds.find((r) => r.refundId === printRefund[1].toLowerCase());
    if (!ref) return jsonRes({error: "notfound"}, 404);
    const pay = st.payments.find((p) => p.paymentId === ref.paymentId);
    const inv = ref.invoiceId ? st.invoices.find((i) => i.invoiceId === ref.invoiceId) : null;
    const tpl = st.printTemplates.find((t) => t.docCode === "P11");
    const docNumber = `AV-${ref.refundId.slice(0, 8).toUpperCase()}`;
    const counterparty = PATIENT_LABELS[pay?.patientRef || inv?.patientRef] || "Patient";
    const issuedAt = ref.settledAt || ref.requestedAt || nowIso(0);
    const doc = registerPrintDoc(
      st,
      `ref-${ref.refundId.slice(0, 4)}`,
      {
        docNumber,
        docCode: "DOC-M19-06",
        title: `Bordereau de remboursement / Avoir ${docNumber}`,
        counterparty,
        amountMinor: ref.amountMinor,
        currency: ref.currency,
        issuedAt,
        issuerName: tpl?.issuerName,
        issuerTaxId: tpl?.issuerTaxId,
        official: ref.status === "SETTLED" || ref.status === "APPROVED",
        cancelled: ref.status === "REJECTED",
      },
      ({copyNo, duplicate, issued}) =>
        renderHtmlPrint({
          title: `AVOIR & REMBOURSEMENT N° ${docNumber}`,
          subtitle: `Reçu d'origine : ${pay?.receiptNumber || "—"} · Facture : ${inv?.invoiceNumber || "—"}`,
          docNumber: issued.docNumber,
          docCode: issued.docCode,
          signature: issued.signature,
          qrDataUrl: issued.qrDataUrl,
          copyNo,
          duplicate,
          official: ref.status === "SETTLED" || ref.status === "APPROVED",
          cancelled: ref.status === "REJECTED",
          issuer: tpl,
          metaHtml: `<div><strong>Bénéficiaire :</strong> ${escapeHtml(counterparty)}</div><div><strong>Mode :</strong> ${escapeHtml(ref.tenderCode)}</div><div><strong>Statut :</strong> ${escapeHtml(ref.status)}</div><div><strong>Réf. règlement :</strong> ${escapeHtml(ref.settlementRef || "En attente")}</div>`,
          rowsHtml: `<table><thead><tr><th>Motif du remboursement</th><th>Référence paiement</th><th class="num">Montant remboursé</th></tr></thead>
            <tbody><tr><td>${escapeHtml(ref.reason || "Remboursement patient")}</td><td>${escapeHtml(pay?.receiptNumber || ref.paymentId)}</td><td class="num">${fmtMoney(st, ref.amountMinor, ref.currency)}</td></tr></tbody></table>`,
          totalsHtml: `<div class="grand"><span>Total net remboursé</span><span>${fmtMoney(st, ref.amountMinor, ref.currency)}</span></div>`,
        }),
    );
    return jsonRes(doc, 201);
  }

  const printDeposit = /^print\/deposits\/([0-9a-f-]{36})$/i.exec(sub);
  if (printDeposit) {
    const dep = (st.deposits || []).find((d) => d.depositId === printDeposit[1].toLowerCase());
    if (!dep) return jsonRes({error: "notfound"}, 404);
    const tpl = st.printTemplates.find((t) => t.docCode === "DOC-M19-05") || st.printTemplates[0];
    const counterparty = PATIENT_LABELS[dep.patientRef] || "Patient";
    const doc = registerPrintDoc(
      st,
      `dep-${dep.depositId.slice(0, 4)}`,
      {
        docNumber: dep.receiptNumber,
        docCode: "DOC-M19-05",
        title: `Accusé de réception d'avance ${dep.receiptNumber}`,
        counterparty,
        amountMinor: dep.amountMinor,
        currency: dep.currency,
        issuedAt: dep.issuedAt,
        issuerName: tpl?.issuerName,
        issuerTaxId: tpl?.issuerTaxId,
        official: true,
      },
      ({copyNo, duplicate, issued}) =>
        renderHtmlPrint({
          title: `REÇU D'AVANCE / PROVISION N° ${dep.receiptNumber}`,
          subtitle: `Dossier hospitalier : ${dep.accountId.slice(0, 13)} · Date : ${String(dep.issuedAt).slice(0, 10)}`,
          docNumber: issued.docNumber,
          docCode: issued.docCode,
          signature: issued.signature,
          qrDataUrl: issued.qrDataUrl,
          copyNo,
          duplicate,
          official: true,
          issuer: tpl,
          metaHtml: `<div><strong>Patient :</strong> ${escapeHtml(counterparty)}</div><div><strong>Mode :</strong> ${escapeHtml(dep.tenderCode)}</div><div><strong>Réf. :</strong> ${escapeHtml(dep.externalRef || dep.receiptNumber)}</div><div><strong>Compte OHADA :</strong> 4191 (Avance)</div>`,
          rowsHtml: `<table><thead><tr><th>Libellé de la provision</th><th>Mode</th><th>Référence</th><th class="num">Montant versé</th></tr></thead>
            <tbody><tr><td>${escapeHtml(dep.note || "Provision sur séjour hospitalier")}</td><td>${escapeHtml(dep.tenderCode)}</td><td>${escapeHtml(dep.externalRef || dep.receiptNumber)}</td><td class="num">${fmtMoney(st, dep.amountMinor, dep.currency)}</td></tr></tbody></table>`,
          totalsHtml: `<div><span>Avance encaissée (4191)</span><span>${fmtMoney(st, dep.amountMinor, dep.currency)}</span></div>
            <div><span>Déjà imputé sur factures</span><span>${fmtMoney(st, dep.appliedMinor || 0, dep.currency)}</span></div>
            <div class="grand"><span>Crédit disponible sur folio</span><span>${fmtMoney(st, Math.max(0, dep.amountMinor - (dep.appliedMinor || 0)), dep.currency)}</span></div>`,
        }),
    );
    return jsonRes(doc, 201);
  }

  const printAccountStmt = /^print\/accounts\/([0-9a-f-]{36})\/statement$/i.exec(sub);
  if (printAccountStmt) {
    const id = printAccountStmt[1].toLowerCase();
    const acc = st.accounts.find((a) => a.accountId === id);
    if (!acc) return jsonRes({error: "notfound"}, 404);
    const tpl = st.printTemplates.find((t) => t.docCode === "P10");
    const m = computeAccountMetrics(st, acc);
    const accInvs = st.invoices.filter((i) => i.accountId === id && i.status !== "CANCELLED");
    const accWip = st.charges.filter((c) => c.accountId === id && (c.status === "POSTED" || c.status === "CALCULATED"));
    const accDeps = (st.deposits || []).filter((d) => d.accountId === id && d.status === "CONFIRMED");
    const accPays = st.payments.filter((p) => p.patientRef === acc.patientRef && p.status !== "FAILED");
    const bedInfo = findActiveBedForPatient(acc.patientRef);
    const docNumber = `REL-${acc.accountId.slice(0, 8).toUpperCase()}`;
    const counterparty = PATIENT_LABELS[acc.patientRef] || "Patient";
    const issuedAt = nowIso(0);
    const doc = registerPrintDoc(
      st,
      `stm-${acc.accountId.slice(0, 4)}`,
      {
        docNumber,
        docCode: "DOC-M19-07",
        title: `Relevé de compte patient ${docNumber}`,
        counterparty,
        amountMinor: m.netPayableMinor,
        currency: acc.currency,
        issuedAt,
        issuerName: tpl?.issuerName,
        issuerTaxId: tpl?.issuerTaxId,
        official: true,
      },
      ({copyNo, duplicate, issued}) => {
        const invRows = accInvs.map((i) => `<tr><td>${escapeHtml(String(i.issuedAt || "").slice(0, 10))}</td><td>Facture ${escapeHtml(i.invoiceNumber || i.invoiceId.slice(0, 8))} (${escapeHtml(i.status)})</td><td class="num">${fmtMoney(st, i.totalMinor, i.currency)}</td><td class="num">—</td></tr>`);
        const wipRows = accWip.map((c) => `<tr><td>${escapeHtml(String(c.createdAt || issuedAt).slice(0, 10))}</td><td>[En-cours 4181 · ${escapeHtml(c.sourceKind)}] ${escapeHtml(c.description)} (×${c.quantity})</td><td class="num">${fmtMoney(st, Number(c.netMinor) + Number(c.taxMinor || 0), c.currency)}</td><td class="num">—</td></tr>`);
        const depRows = accDeps.map((d) => `<tr><td>${escapeHtml(String(d.issuedAt || "").slice(0, 10))}</td><td>Avance / Provision ${escapeHtml(d.receiptNumber)} (${escapeHtml(d.tenderCode)}) [4191]</td><td class="num">—</td><td class="num">${fmtMoney(st, d.amountMinor, d.currency)}</td></tr>`);
        const payRows = accPays.map((p) => `<tr><td>${escapeHtml(String(p.issuedAt || "").slice(0, 10))}</td><td>Paiement ${escapeHtml(p.receiptNumber)} (${escapeHtml(p.tenderCode)})</td><td class="num">—</td><td class="num">${fmtMoney(st, p.amountMinor, p.currency)}</td></tr>`);
        return renderHtmlPrint({
          title: `RELEVÉ & FOLIO PATIENT N° ${docNumber}`,
          subtitle: `Patient : ${counterparty}${bedInfo ? ` · Service ${bedInfo.wardCode} · Lit ${bedInfo.bed}` : ""} · Édité le ${issuedAt.slice(0, 10)}`,
          docNumber: issued.docNumber,
          docCode: issued.docCode,
          signature: issued.signature,
          qrDataUrl: issued.qrDataUrl,
          copyNo,
          duplicate,
          official: true,
          issuer: tpl,
          metaHtml: `<div><strong>Patient :</strong> ${escapeHtml(counterparty)}</div><div><strong>Type dossier :</strong> ${escapeHtml(acc.folioType || "STANDARD")}</div><div><strong>Lit / Unité :</strong> ${escapeHtml(bedInfo ? `${bedInfo.wardCode} / ${bedInfo.bed}` : "Externe")}</div><div><strong>Devise :</strong> ${escapeHtml(acc.currency)}</div>`,
          rowsHtml: `<table><thead><tr><th style="width:92px">Date</th><th>Opération (Factures, En-cours 4181, Avances 4191 & Paiements)</th><th class="num">Débit (Soins)</th><th class="num">Crédit (Reçus)</th></tr></thead>
            <tbody>${invRows.concat(wipRows, depRows, payRows).join("") || `<tr><td colspan="4">Aucune écriture sur ce compte.</td></tr>`}</tbody></table>`,
          totalsHtml: `<div><span>Soins facturés (4111/4118)</span><span>${fmtMoney(st, m.billedTotalMinor, acc.currency)}</span></div>
            <div><span>Soins en cours non facturés (WIP 4181)</span><span>${fmtMoney(st, m.unbilledWipMinor, acc.currency)}</span></div>
            <div><span>Prise en charge assureurs</span><span>- ${fmtMoney(st, m.insuredMinor, acc.currency)}</span></div>
            <div><span>Avances disponibles (4191)</span><span>- ${fmtMoney(st, m.depositsHeldMinor, acc.currency)}</span></div>
            <div><span>Paiements & acomptes déjà réglés</span><span>- ${fmtMoney(st, m.confirmedMinor + m.depositsAppliedMinor, acc.currency)}</span></div>
            <div class="grand"><span>Solde net patient à régler</span><span>${fmtMoney(st, m.netPayableMinor, acc.currency)}</span></div>`,
        });
      },
    );
    return jsonRes(doc, 201);
  }

  const printPreviewSummary = /^print\/accounts\/([0-9a-f-]{36})\/preview-summary$/i.exec(sub);
  if (printPreviewSummary) {
    const id = printPreviewSummary[1].toLowerCase();
    const acc = st.accounts.find((a) => a.accountId === id);
    if (!acc) return jsonRes({error: "notfound"}, 404);
    const tpl = st.printTemplates.find((t) => t.docCode === "DOC-M19-07") || st.printTemplates.find((t) => t.docCode === "P10") || st.printTemplates[0];
    const m = computeAccountMetrics(st, acc);
    const accCharges = st.charges.filter((c) => c.accountId === id && c.status !== "REVERSED");
    const accInvs = st.invoices.filter((i) => i.accountId === id && i.status !== "CANCELLED");
    const accDeps = (st.deposits || []).filter((d) => d.accountId === id && d.status === "CONFIRMED");
    const bedInfo = findActiveBedForPatient(acc.patientRef);
    const docNumber = `SUM-${acc.accountId.slice(0, 8).toUpperCase()}`;
    const counterparty = PATIENT_LABELS[acc.patientRef] || "Patient";
    const issuedAt = nowIso(0);
    const outstandingDebtMinor = m.unbilledWipMinor + m.billedDueMinor;
    const doc = registerPrintDoc(
      st,
      `sum-${acc.accountId.slice(0, 4)}`,
      {
        docNumber,
        docCode: "DOC-M19-07",
        title: `Synthèse des soins & décompte final ${docNumber}`,
        counterparty,
        amountMinor: m.netPayableMinor,
        currency: acc.currency,
        issuedAt,
        issuerName: tpl?.issuerName,
        issuerTaxId: tpl?.issuerTaxId,
        official: true,
      },
      ({copyNo, duplicate, issued}) => {
        const careRows = accCharges.map(
          (c) =>
            `<tr><td>${escapeHtml(String(c.createdAt || issuedAt).slice(0, 10))}</td><td><strong>[${escapeHtml(c.sourceKind)}]</strong> ${escapeHtml(c.description || c.chargeCode)}</td><td class="num">${c.quantity}</td><td class="num">${escapeHtml(c.status === "INVOICED" ? "Facturé (4111)" : "En-cours WIP (4181)")}</td><td class="num">${fmtMoney(st, Number(c.netMinor) + Number(c.taxMinor || 0), c.currency)}</td></tr>`,
        );
        const invList = accInvs.map((i) => `${i.invoiceNumber} (${i.status})`).join(", ") || "Aucune facture émise";
        const depList = accDeps.map((d) => `${d.receiptNumber} (${fmtMoney(st, d.amountMinor, d.currency)})`).join(", ") || "Aucune avance";
        return renderHtmlPrint({
          title: `SYNTHÈSE DE SÉJOUR & DÉCOMPTE FINAL N° ${docNumber}`,
          subtitle: `Patient : ${counterparty}${bedInfo ? ` · Service ${bedInfo.wardCode} · Lit ${bedInfo.bed}` : acc.wardCode ? ` · Service ${acc.wardCode} · Lit ${acc.bedCode || "—"}` : ""} · Édité le ${issuedAt.slice(0, 10)}`,
          docNumber: issued.docNumber,
          docCode: issued.docCode,
          signature: issued.signature,
          qrDataUrl: issued.qrDataUrl,
          copyNo,
          duplicate,
          official: true,
          issuer: tpl,
          metaHtml: `<div><strong>Patient :</strong> ${escapeHtml(counterparty)}</div><div><strong>Unité / Lit :</strong> ${escapeHtml(bedInfo ? `${bedInfo.wardCode} / ${bedInfo.bed}` : `${acc.wardCode || "Externe"} / ${acc.bedCode || "—"}`)}</div><div><strong>Factures (4111) :</strong> ${escapeHtml(invList)}</div><div><strong>Provisions (4191) :</strong> ${escapeHtml(depList)}</div>`,
          rowsHtml: `<table><thead><tr><th style="width:92px">Date</th><th>Acte clinique / Soin administré (Lits, Tours, eMAR, Labo, Imagerie)</th><th class="num">Qté</th><th class="num">Imputation OHADA</th><th class="num">Montant TTC</th></tr></thead>
            <tbody>${careRows.join("") || `<tr><td colspan="5">Aucun soin enregistré sur ce folio.</td></tr>`}</tbody></table>`,
          totalsHtml: `<div><span>Total soins bruts du séjour</span><span>${fmtMoney(st, m.grossCareMinor, acc.currency)}</span></div>
            <div><span>En-cours cliniques non facturés (WIP 4181)</span><span>${fmtMoney(st, m.unbilledWipMinor, acc.currency)}</span></div>
            <div><span>Factures émises restant dues (A/R 4111)</span><span>${fmtMoney(st, m.billedDueMinor, acc.currency)}</span></div>
            <div><span>Dette brute en cours (4181 + 4111)</span><span>${fmtMoney(st, outstandingDebtMinor, acc.currency)}</span></div>
            <div><span>Prise en charge assureur (4118)</span><span>- ${fmtMoney(st, m.insuredMinor, acc.currency)}</span></div>
            <div><span>Avances disponibles (4191)</span><span>- ${fmtMoney(st, m.depositsHeldMinor, acc.currency)}</span></div>
            <div><span>Règlements & acomptes déjà apurés</span><span>- ${fmtMoney(st, m.confirmedMinor + m.depositsAppliedMinor, acc.currency)}</span></div>
            <div class="grand"><span>Solde net sortie (${m.cleared ? "QUITUS ACCORDÉ" : "RÈGLEMENT REQUIS"})</span><span>${fmtMoney(st, m.netPayableMinor, acc.currency)}</span></div>`,
        });
      },
    );
    return jsonRes(doc, 201);
  }

  const printDischargeReceipt = /^print\/accounts\/([0-9a-f-]{36})\/discharge-receipt$/i.exec(sub);
  if (printDischargeReceipt) {
    const id = printDischargeReceipt[1].toLowerCase();
    const acc = st.accounts.find((a) => a.accountId === id);
    if (!acc) return jsonRes({error: "notfound"}, 404);
    const m = computeAccountMetrics(st, acc);
    if (!m.cleared && m.netPayableMinor > 0) {
      return jsonRes({
        error: "financial_clearance_required",
        code: "financial_clearance_required",
        netPayableMinor: m.netPayableMinor,
        unbilledWipMinor: m.unbilledWipMinor,
        billedDueMinor: m.billedDueMinor,
      }, 409);
    }
    const tpl = st.printTemplates.find((t) => t.docCode === "P11") || st.printTemplates[0];
    const bedInfo = findActiveBedForPatient(acc.patientRef);
    const accCharges = st.charges.filter((c) => c.accountId === id && c.status !== "REVERSED");
    const accInvs = st.invoices.filter((i) => i.accountId === id && i.status !== "CANCELLED");
    const docNumber = `QUIT-${acc.accountId.slice(0, 8).toUpperCase()}`;
    const counterparty = PATIENT_LABELS[acc.patientRef] || "Patient";
    const issuedAt = nowIso(0);
    const doc = registerPrintDoc(
      st,
      `qut-${acc.accountId.slice(0, 4)}`,
      {
        docNumber,
        docCode: "P11",
        title: `Quitus financier & reçu final de sortie ${docNumber}`,
        counterparty,
        amountMinor: m.grossCareMinor,
        currency: acc.currency,
        issuedAt,
        issuerName: tpl?.issuerName,
        issuerTaxId: tpl?.issuerTaxId,
        official: true,
      },
      ({copyNo, duplicate, issued}) =>
        renderHtmlPrint({
          title: `QUITUS FINANCIER & REÇU DE SORTIE N° ${docNumber}`,
          subtitle: `Patient : ${counterparty} · Unité : ${bedInfo ? `${bedInfo.wardCode} · Lit ${bedInfo.bed}` : `${acc.wardCode || "Hospitalisation"} · ${acc.bedCode || "—"}`} · Autorisé par : ${actor}`,
          docNumber: issued.docNumber,
          docCode: issued.docCode,
          signature: issued.signature,
          qrDataUrl: issued.qrDataUrl,
          copyNo,
          duplicate,
          official: true,
          issuer: tpl,
          metaHtml: `<div><strong>Patient :</strong> ${escapeHtml(counterparty)}</div><div><strong>Dossier :</strong> ${escapeHtml(acc.accountId.slice(0, 13))}</div><div><strong>Actes & soins :</strong> ${accCharges.length} prestation(s) · ${accInvs.length} facture(s)</div><div><strong>Statut sortie :</strong> QUITUS FINANCIER VALIDÉ (4111 / 4181 APURÉ)</div>`,
          rowsHtml: `<table><thead><tr><th>Poste comptable SYSCOHADA</th><th>Contrôle de régularisation</th><th class="num">Montant (${escapeHtml(acc.currency)})</th></tr></thead>
            <tbody>
              <tr><td>Total des soins hospitaliers (Lits, Tours, eMAR, Labo, Imagerie)</td><td>Comptabilisé</td><td class="num">${fmtMoney(st, m.grossCareMinor, acc.currency)}</td></tr>
              <tr><td>En-cours non facturés (Compte 4181)</td><td>${m.unbilledWipMinor === 0 ? "Soldé / Facturé" : "Couvert"}</td><td class="num">${fmtMoney(st, m.unbilledWipMinor, acc.currency)}</td></tr>
              <tr><td>Créances facturées restant dues (Compte 4111)</td><td>${m.billedDueMinor === 0 ? "Entièrement réglé" : "Couvert"}</td><td class="num">${fmtMoney(st, m.billedDueMinor, acc.currency)}</td></tr>
              <tr><td>Paiements espèces/électroniques & avances imputées (4191)</td><td>Confirmé en caisse</td><td class="num">${fmtMoney(st, m.confirmedMinor + m.depositsAppliedMinor + m.depositsHeldMinor, acc.currency)}</td></tr>
              <tr><td>Part tiers-payant / assurance (Compte 4118)</td><td>Alloué</td><td class="num">${fmtMoney(st, m.insuredMinor, acc.currency)}</td></tr>
            </tbody></table>`,
          totalsHtml: `<div><span>Total soins du séjour</span><span>${fmtMoney(st, m.grossCareMinor, acc.currency)}</span></div>
            <div><span>Solde 4111 / 4181 restant dû</span><span>${fmtMoney(st, m.netPayableMinor, acc.currency)}</span></div>
            <div class="grand"><span>STATUT : BON DE SORTIE FINANCIER SIGNÉ (${escapeHtml(actor)})</span><span>SOLDÉ · 0 ${escapeHtml(acc.currency)}</span></div>`,
        }),
    );
    return jsonRes(doc, 201);
  }

  const printShift = /^print\/shifts\/([0-9a-f-]{36})$/i.exec(sub);
  if (printShift) {
    const sh = st.shifts.find((s) => s.shiftId === printShift[1].toLowerCase());
    if (!sh) return jsonRes({error: "notfound"}, 404);
    const tpl = st.printTemplates.find((t) => t.docCode === "DOC-M19-03");
    const docNumber = `Z-${sh.shiftId.slice(0, 8).toUpperCase()}`;
    const doc = registerPrintDoc(
      st,
      `shf-${sh.shiftId.slice(0, 4)}`,
      {
        docNumber,
        docCode: "DOC-M19-03",
        title: `Rapport Z de caisse ${docNumber}`,
        counterparty: sh.cashierLabel || "Guichet",
        amountMinor: sh.expectedCashMinor || 0,
        currency: sh.currency,
        issuedAt: sh.closedAt || sh.openedAt,
        issuerName: tpl?.issuerName,
        issuerTaxId: tpl?.issuerTaxId,
        official: sh.status === "CLOSED",
      },
      ({copyNo, duplicate, issued}) =>
        renderHtmlPrint({
          title: `RAPPORT Z DE CAISSE — ${docNumber}`,
          subtitle: `${sh.cashierLabel || "Guichet"} · Ouverture : ${String(sh.openedAt).slice(0, 16)} · Clôture : ${String(sh.closedAt || "En cours").slice(0, 16)}`,
          docNumber: issued.docNumber,
          docCode: issued.docCode,
          signature: issued.signature,
          qrDataUrl: issued.qrDataUrl,
          copyNo,
          duplicate,
          official: sh.status === "CLOSED",
          issuer: tpl,
          rowsHtml: `<table><thead><tr><th>Rubrique de caisse</th><th class="num">Montant (${escapeHtml(sh.currency)})</th></tr></thead>
            <tbody>
              <tr><td>Fonds de caisse initial</td><td class="num">${fmtMoney(st, sh.openingFloatMinor || 0, sh.currency)}</td></tr>
              <tr><td>Encaissements espèces (+)</td><td class="num">${fmtMoney(st, sh.cashCollectedMinor || 0, sh.currency)}</td></tr>
              <tr><td>Décaissements / Remboursements (-)</td><td class="num">${fmtMoney(st, sh.cashRefundedMinor || 0, sh.currency)}</td></tr>
            </tbody></table>`,
          totalsHtml: `<div><span>Solde théorique attendu</span><span>${fmtMoney(st, sh.expectedCashMinor || 0, sh.currency)}</span></div>
            <div><span>Espèces comptées</span><span>${fmtMoney(st, sh.countedCashMinor ?? sh.expectedCashMinor, sh.currency)}</span></div>
            <div class="grand"><span>Écart de caisse</span><span>${fmtMoney(st, sh.varianceMinor ?? 0, sh.currency)}</span></div>`,
        }),
    );
    return jsonRes(doc, 201);
  }

  const printExpense = /^print\/expenses\/([A-Za-z0-9_.:-]+)$/i.exec(sub);
  if (printExpense) {
    const exp = st.expenses.find((e) => e.expenseId === printExpense[1]);
    if (!exp) return jsonRes({error: "notfound"}, 404);
    const tpl = st.printTemplates.find((t) => t.docCode === "P10");
    const docNumber = exp.billNumber;
    const doc = registerPrintDoc(
      st,
      `exp-${exp.expenseId}`,
      {
        docNumber,
        docCode: "DOC-M19-08",
        title: `Bon de dépense / Facture fournisseur ${docNumber}`,
        counterparty: exp.vendorName,
        amountMinor: exp.totalMinor,
        currency: exp.currency,
        issuedAt: exp.billDate,
        issuerName: tpl?.issuerName,
        issuerTaxId: tpl?.issuerTaxId,
        official: exp.status !== "DRAFT",
        cancelled: exp.status === "CANCELLED",
      },
      ({copyNo, duplicate, issued}) =>
        renderHtmlPrint({
          title: `PIÈCE DE DÉPENSE FOURNISSEUR — ${docNumber}`,
          subtitle: `Fournisseur : ${exp.vendorName} · Compte OHADA : ${exp.categoryCode} · Statut : ${exp.status}`,
          docNumber: issued.docNumber,
          docCode: issued.docCode,
          signature: issued.signature,
          qrDataUrl: issued.qrDataUrl,
          copyNo,
          duplicate,
          official: exp.status !== "DRAFT",
          cancelled: exp.status === "CANCELLED",
          issuer: tpl,
          metaHtml: `<div><strong>Fournisseur :</strong> ${escapeHtml(exp.vendorName)}</div><div><strong>Date facture :</strong> ${escapeHtml(String(exp.billDate || "").slice(0, 10))}</div><div><strong>Échéance :</strong> ${escapeHtml(String(exp.dueDate || "").slice(0, 10))}</div><div><strong>Règlement :</strong> ${escapeHtml(exp.paidTenderCode || "Non réglé")}</div>`,
          rowsHtml: `<table><thead><tr><th>Compte Cl. 6</th><th>Libellé de la dépense</th><th class="num">Net HT</th><th class="num">TVA 4452</th><th class="num">Total TTC</th></tr></thead>
            <tbody><tr><td><strong>${escapeHtml(exp.categoryCode)}</strong></td><td>${escapeHtml(exp.description)}</td><td class="num">${fmtMoney(st, exp.netMinor, exp.currency)}</td><td class="num">${fmtMoney(st, exp.taxMinor || 0, exp.currency)}</td><td class="num">${fmtMoney(st, exp.totalMinor, exp.currency)}</td></tr></tbody></table>`,
          totalsHtml: `<div><span>Montant Net HT</span><span>${fmtMoney(st, exp.netMinor, exp.currency)}</span></div>
            <div><span>TVA récupérable (4452)</span><span>${fmtMoney(st, exp.taxMinor || 0, exp.currency)}</span></div>
            <div class="grand"><span>Total TTC (4011)</span><span>${fmtMoney(st, exp.totalMinor, exp.currency)}</span></div>`,
        }),
    );
    return jsonRes(doc, 201);
  }

  if (sub === "print/ledger/statements") {
    const tpl = st.printTemplates.find((t) => t.docCode === "DOC-M19-03") || st.printTemplates[0];
    const statements = computeStatements(st);
    const tb = computeTrialBalance(st);
    const n = nextSeq(st);
    const docNumber = `ETAT-2026-${String(n).padStart(4, "0")}`;
    const issuedAt = nowIso(0);
    const viewKind = body.view === "trial" ? "trial" : "statements";
    const doc = registerPrintDoc(
      st,
      `etat-${viewKind}`,
      {
        docNumber,
        docCode: "DOC-M19-09",
        title: viewKind === "trial" ? `Balance Générale SYSCOHADA ${docNumber}` : `États Financiers SYSCOHADA ${docNumber}`,
        counterparty: "Direction Financière & Audit SYSCOHADA",
        amountMinor: statements.incomeStatement.netIncomeMinor,
        currency: statements.currency,
        issuedAt,
        issuerName: tpl?.issuerName,
        issuerTaxId: tpl?.issuerTaxId,
        official: true,
      },
      ({copyNo, duplicate, issued}) => {
        const pnlRows = [
          ...statements.incomeStatement.revenues.map((r) => `<tr><td>${escapeHtml(r.code)} · ${escapeHtml(r.name)}</td><td>Produit (Cl. 7)</td><td class="num">${fmtMoney(st, r.amountMinor, statements.currency)}</td></tr>`),
          ...statements.incomeStatement.expenses.map((r) => `<tr><td>${escapeHtml(r.code)} · ${escapeHtml(r.name)}</td><td>Charge (Cl. 6)</td><td class="num">(${fmtMoney(st, r.amountMinor, statements.currency)})</td></tr>`),
        ].join("");
        const bsRows = [
          ...statements.balanceSheet.assets.map((r) => `<tr><td>${escapeHtml(r.code)} · ${escapeHtml(r.name)}</td><td>Actif</td><td class="num">${fmtMoney(st, r.amountMinor, statements.currency)}</td></tr>`),
          ...statements.balanceSheet.liabilitiesAndEquity.map((r) => `<tr><td>${escapeHtml(r.code)} · ${escapeHtml(r.name)}</td><td>Passif</td><td class="num">${fmtMoney(st, r.amountMinor, statements.currency)}</td></tr>`),
        ].join("");
        const tbRows = tb.map((r) => `<tr><td><strong>${escapeHtml(r.accountCode)}</strong></td><td>${escapeHtml(r.accountName)}</td><td class="num">${fmtMoney(st, r.periodDebitMinor, statements.currency)}</td><td class="num">${fmtMoney(st, r.periodCreditMinor, statements.currency)}</td><td class="num">${fmtMoney(st, r.closeDebitMinor, statements.currency)}</td><td class="num">${fmtMoney(st, r.closeCreditMinor, statements.currency)}</td></tr>`).join("");

        return renderHtmlPrint({
          title: viewKind === "trial" ? `BALANCE GÉNÉRALE À 6 COLONNES — ${docNumber}` : `ÉTATS FINANCIERS SYSCOHADA — ${docNumber}`,
          subtitle: `Arrêté au ${issuedAt.slice(0, 10)} · Devise : ${statements.currency}`,
          docNumber: issued.docNumber,
          docCode: issued.docCode,
          signature: issued.signature,
          qrDataUrl: issued.qrDataUrl,
          copyNo,
          duplicate,
          official: true,
          issuer: tpl,
          rowsHtml: viewKind === "trial"
            ? `<table><thead><tr><th style="width:68px">Compte</th><th>Intitulé OHADA</th><th class="num">Mvt Débit</th><th class="num">Mvt Crédit</th><th class="num">Solde Débit</th><th class="num">Solde Crédit</th></tr></thead><tbody>${tbRows}</tbody></table>`
            : `<h3>Compte de Résultat Synthétique</h3><table><thead><tr><th>Compte / Rubrique</th><th style="width:120px">Section</th><th class="num">Montant</th></tr></thead><tbody>${pnlRows}</tbody></table>
               <h3>Bilan Actif / Passif</h3><table><thead><tr><th>Compte / Rubrique</th><th style="width:120px">Masse</th><th class="num">Montant</th></tr></thead><tbody>${bsRows}</tbody></table>`,
          totalsHtml: `<div><span>Total Produits (Cl. 7)</span><span>${fmtMoney(st, statements.incomeStatement.totalRevenueMinor, statements.currency)}</span></div>
            <div><span>Total Charges (Cl. 6)</span><span>${fmtMoney(st, statements.incomeStatement.totalExpenseMinor, statements.currency)}</span></div>
            <div><span>Trésorerie Totale (Cl. 5)</span><span>${fmtMoney(st, statements.treasury.totalTreasuryMinor, statements.currency)}</span></div>
            <div class="grand"><span>Résultat Net (131)</span><span>${fmtMoney(st, statements.incomeStatement.netIncomeMinor, statements.currency)}</span></div>`,
        });
      },
    );
    return jsonRes(doc, 201);
  }

  // Manual SYSCOHADA OD Journal Entry
  if (sub === "ledger/journals") {
    const res = postJournalEntry(st, {
      journalCode: body.journalCode || "OD",
      reference: body.reference || `OD-${nextSeq(st)}`,
      postedAt: body.postedAt || undefined,
      label: body.label || "Écriture comptable diverse",
      currency: body.currency || "XAF",
      lines: Array.isArray(body.lines) ? body.lines : [],
    });
    if (!res.ok) return jsonRes({error: res.error}, 422);
    return jsonRes(res.entry, 201);
  }

  // Expenses / Vendor Bills
  if (sub === "expenses") {
    const n = nextSeq(st);
    const net = Number(body.netMinor || 0);
    const tax = Number(body.taxMinor || 0);
    const total = net + tax;
    if (total <= 0 || !body.vendorName || !body.categoryCode) return jsonRes({error: "invalid_expense"}, 422);
    const exp = {
      expenseId: `exp-2026-${n}`,
      billNumber: body.billNumber || `FRN-2026-${n}`,
      vendorName: body.vendorName,
      categoryCode: body.categoryCode,
      description: body.description || "Charge d'exploitation",
      netMinor: net,
      taxMinor: tax,
      totalMinor: total,
      currency: body.currency || "XAF",
      billDate: body.billDate || nowIso(0),
      dueDate: body.dueDate || nowIso(21600),
      status: "APPROVED",
      paidTenderCode: null,
      paidAt: null,
    };
    st.expenses.unshift(exp);
    registerIssuedDocument(st, {
      docNumber: exp.billNumber,
      docCode: "DOC-M19-08",
      title: `Pièce fournisseur ${exp.billNumber}`,
      counterparty: exp.vendorName,
      amountMinor: exp.totalMinor,
      currency: exp.currency,
      issuedAt: exp.billDate,
      status: "VALID",
    });
    postJournalEntry(st, {
      journalCode: "AC",
      reference: exp.billNumber,
      postedAt: exp.billDate,
      label: `Facture fournisseur ${exp.vendorName} — ${exp.description}`,
      currency: exp.currency,
      lines: [
        {accountCode: exp.categoryCode, label: exp.description, debitMinor: net, creditMinor: 0},
        ...(tax > 0 ? [{accountCode: "4452", label: "TVA récupérable", debitMinor: tax, creditMinor: 0}] : []),
        {accountCode: "4011", label: `Fournisseur ${exp.vendorName}`, debitMinor: 0, creditMinor: total},
      ],
    });
    return jsonRes(exp, 201);
  }

  const expAct = /^expenses\/([A-Za-z0-9_.:-]+)\/(approve|pay)$/i.exec(sub);
  if (expAct) {
    const exp = st.expenses.find((e) => e.expenseId === expAct[1]);
    if (!exp) return jsonRes({error: "notfound"}, 404);
    if (expAct[2] === "approve") {
      exp.status = "APPROVED";
      postJournalEntry(st, {
        journalCode: "AC",
        reference: exp.billNumber,
        label: `Validation facture fournisseur ${exp.vendorName}`,
        currency: exp.currency,
        lines: [
          {accountCode: exp.categoryCode, label: exp.description, debitMinor: exp.netMinor, creditMinor: 0},
          ...(exp.taxMinor > 0 ? [{accountCode: "4452", label: "TVA récupérable", debitMinor: exp.taxMinor, creditMinor: 0}] : []),
          {accountCode: "4011", label: `Fournisseur ${exp.vendorName}`, debitMinor: 0, creditMinor: exp.totalMinor},
        ],
      });
      return jsonRes(exp, 200);
    }
    if (expAct[2] === "pay") {
      const tender = body.tenderCode || "BANK_TRANSFER";
      const creditAcc = tender === "CASH" ? "5711" : tender === "MOBILE_MONEY" ? "5311" : "5211";
      exp.status = "PAID";
      exp.paidTenderCode = tender;
      exp.paidAt = nowIso(0);
      postJournalEntry(st, {
        journalCode: tender === "CASH" ? "CA" : "BQ",
        reference: body.paymentRef || `REG-${exp.billNumber}`,
        label: `Règlement fournisseur ${exp.vendorName} (${exp.billNumber})`,
        currency: exp.currency,
        lines: [
          {accountCode: "4011", label: `Fournisseur ${exp.vendorName}`, debitMinor: exp.totalMinor, creditMinor: 0},
          {accountCode: creditAcc, label: `Règlement ${tender}`, debitMinor: 0, creditMinor: exp.totalMinor},
        ],
      });
      return jsonRes(exp, 200);
    }
  }

  // Bank / MoMo / Cash Reconciliations
  if (sub === "reconciliations") {
    const acc = st.ledgerAccounts.find((a) => a.code === body.accountCode);
    if (!acc) return jsonRes({error: "ledger_account_not_active"}, 422);
    const tb = computeTrialBalance(st);
    const tbRow = tb.find((r) => r.accountCode === acc.code);
    const bookBal = tbRow ? tbRow.closeDebitMinor - tbRow.closeCreditMinor : 0;
    const stmtEnd = Number(body.statementEndingMinor ?? bookBal);
    const n = nextSeq(st);
    const rec = {
      reconciliationId: `rec-${acc.code}-${n}`,
      accountCode: acc.code,
      accountName: acc.name,
      periodLabel: body.periodLabel || "2026-04",
      statementDate: nowIso(0),
      statementEndingMinor: stmtEnd,
      bookBalanceMinor: bookBal,
      differenceMinor: stmtEnd - bookBal,
      clearedEntryIds: Array.isArray(body.clearedEntryIds) ? body.clearedEntryIds : [],
      status: "OPEN",
      closedAt: null,
    };
    st.reconciliations.unshift(rec);
    return jsonRes(rec, 201);
  }
  const recClose = /^reconciliations\/([A-Za-z0-9_.:-]+)\/close$/i.exec(sub);
  if (recClose) {
    const rec = st.reconciliations.find((r) => r.reconciliationId === recClose[1]);
    if (!rec) return jsonRes({error: "notfound"}, 404);
    rec.status = "CLOSED";
    rec.closedAt = nowIso(0);
    rec.differenceMinor = 0;
    return jsonRes(rec, 200);
  }

  // Config create / approve / retire
  const cfgAct = /^config\/([a-z-]+)(?:\/([^/]+)\/(approve|retire))?$/i.exec(sub);
  if (cfgAct) {
    const kind = cfgAct[1];
    const map = {
      "currencies": st.currencies,
      "ledger-accounts": st.ledgerAccounts,
      "system-accounts": st.systemAccounts,
      "tax-rates": st.taxRates,
      "charge-codes": st.chargeCodes,
      "tariff-prices": st.tariffPrices,
      "service-tariffs": st.serviceTariffs,
      "tender-types": st.tenderTypes,
      "clearance-policies": st.clearancePolicies,
    };
    const arr = map[kind];
    if (!arr) return jsonRes({error: "notfound"}, 404);
    if (!cfgAct[2]) {
      const n = nextSeq(st);
      const entry = {
        ...body,
        ...(kind === "currencies" ? {minor_digits: body.minorDigits, decimals: body.minorDigits} : {}),
        ...(kind === "tariff-prices" ? {price_id: `tp-${n}`, charge_code: body.chargeCode} : {}),
        ...(kind === "service-tariffs" ? {mapping_id: `st-${n}`, source_kind: body.sourceKind, source_code: body.sourceCode, charge_code: body.chargeCode} : {}),
        ...(kind === "clearance-policies" ? {policy_id: `cp-${n}`, basis_ref: body.basisRef} : {}),
        status: "DRAFT",
      };
      arr.unshift(entry);
      return jsonRes(entry, 201);
    }
    const targetKey = decodeURIComponent(cfgAct[2]);
    const op = cfgAct[3];
    const row = arr.find((r) => String(r.code ?? r.role ?? r.price_id ?? r.mapping_id ?? r.policy_id) === targetKey);
    if (!row) return jsonRes({error: "notfound"}, 404);
    row.status = op === "approve" ? "ACTIVE" : "RETIRED";
    return jsonRes(row, 200);
  }

  // Inpatient Folio Actions: Deposits (4191), Interim Bill (4181 -> 4111), Manual Bed-Day Accrual & Midnight Census
  const folioDepMatch = /^folios\/([0-9a-f-]{36})\/deposits$/i.exec(sub);
  if (folioDepMatch) {
    const acc = st.accounts.find((a) => a.accountId === folioDepMatch[1].toLowerCase());
    if (!acc) return jsonRes({error: "notfound"}, 404);
    const amt = Math.round(Number(body.amountMinor || 0));
    const tender = String(body.tenderCode || "CASH").toUpperCase();
    if (amt <= 0) return jsonRes({error: "amount_too_large"}, 422);
    const openShift = st.shifts.find((s) => s.status === "OPEN" && s.currency === acc.currency);
    if (tender === "CASH" && !openShift) {
      return jsonRes({error: "open_shift_required"}, 409);
    }
    if (tender === "CASH" && openShift) {
      openShift.cashCollectedMinor = (openShift.cashCollectedMinor || 0) + amt;
      openShift.expectedCashMinor = Number(openShift.expectedCashMinor || 0) + amt;
    }
    const n = nextSeq(st);
    const dep = {
      depositId: makeUuid("dp200000", n),
      accountId: acc.accountId,
      patientRef: acc.patientRef,
      receiptNumber: `DEP-2026-${String(n).padStart(4, "0")}`,
      tenderCode: tender,
      externalRef: body.externalRef || undefined,
      amountMinor: amt,
      appliedMinor: 0,
      currency: acc.currency,
      note: String(body.note || "").trim() || "Avance / Provision hospitalisation",
      status: "CONFIRMED",
      collectedBy: actor,
      issuedAt: nowIso(0),
    };
    st.deposits = st.deposits || [];
    st.deposits.unshift(dep);
    registerIssuedDocument(st, {
      docNumber: dep.receiptNumber,
      docCode: "DOC-M19-05",
      title: `Accusé de réception d'avance ${dep.receiptNumber}`,
      counterparty: PATIENT_LABELS[acc.patientRef] || "Patient",
      amountMinor: dep.amountMinor,
      currency: dep.currency,
      issuedAt: dep.issuedAt,
      status: "VALID",
    });
    const tt = st.tenderTypes.find((t) => t.code === tender);
    const debitAcc = tt?.ledgerAccountCode || (tender === "CASH" ? "5711" : tender === "MOBILE_MONEY" ? "5311" : "5211");
    postJournalEntry(st, {
      journalCode: tender === "CASH" ? "CA" : "BQ",
      reference: dep.receiptNumber,
      label: `Avance patient #${dep.receiptNumber} (${tender}) — ${PATIENT_LABELS[acc.patientRef] || "Patient"}`,
      currency: acc.currency,
      lines: [
        {accountCode: debitAcc, label: `Encaissement avance ${tender}`, debitMinor: amt, creditMinor: 0},
        {accountCode: "4191", label: `Client ${PATIENT_LABELS[acc.patientRef] || "Patient"} — Avance reçue`, debitMinor: 0, creditMinor: amt},
      ],
    });
    return jsonRes({deposit: dep, metrics: computeAccountMetrics(st, acc)}, 201);
  }

  const folioInterimMatch = /^folios\/([0-9a-f-]{36})\/interim-bill$/i.exec(sub);
  if (folioInterimMatch) {
    const id = folioInterimMatch[1].toLowerCase();
    const acc = st.accounts.find((a) => a.accountId === id);
    if (!acc) return jsonRes({error: "notfound"}, 404);
    const postable = st.charges.filter((c) => c.accountId === id && (c.status === "POSTED" || c.status === "CALCULATED"));
    if (postable.length === 0) return jsonRes({error: "no_postable_charges"}, 409);
    const n = nextSeq(st);
    const subtotalMinor = postable.reduce((s, c) => s + Number(c.netMinor), 0);
    const taxMinor = postable.reduce((s, c) => s + Number(c.taxMinor || 0), 0);
    const totalMinor = subtotalMinor + taxMinor;
    const inv = {
      invoiceId: makeUuid("in100000", n),
      accountId: id,
      invoiceNumber: `PROV-2026-${n}`,
      patientRef: acc.patientRef,
      status: "DRAFT",
      orderCategory: "INPATIENT_INTERIM",
      orderSummary: `Facture intermédiaire séjour (${postable.length} actes)`,
      currency: acc.currency,
      subtotalMinor,
      taxMinor,
      totalMinor,
      payerAllocatedMinor: 0,
      patientDueMinor: totalMinor,
      depositAppliedMinor: 0,
      issuedAt: nowIso(0),
      dueDate: nowIso(1440),
      createdBy: actor,
      version: 1,
      disputeOpen: false,
      lines: postable.map((c, idx) => ({
        lineNo: idx + 1,
        chargeCode: c.chargeCode,
        revenueAccountCode: c.revenueAccountCode || "7063",
        description: c.description || c.chargeCode,
        quantity: c.quantity,
        netMinor: c.netMinor,
        taxMinor: c.taxMinor || 0,
        wipPosted: Boolean(c.wipPosted),
      })),
      allocations: [],
    };
    for (const c of postable) c.status = "INVOICED";
    st.invoices.unshift(inv);
    issueInvoiceAndReclassify(st, inv);
    return jsonRes({invoice: inv, metrics: computeAccountMetrics(st, acc)}, 201);
  }

  const folioBedMatch = /^folios\/([0-9a-f-]{36})\/bed-accrual$/i.exec(sub);
  if (folioBedMatch) {
    const acc = st.accounts.find((a) => a.accountId === folioBedMatch[1].toLowerCase());
    if (!acc) return jsonRes({error: "notfound"}, 404);
    const bedInfo = findActiveBedForPatient(acc.patientRef);
    const wardCode = String(body.wardCode || bedInfo?.wardCode || acc.wardCode || "MED-A").toUpperCase();
    const bedCode = String(body.bedCode || bedInfo?.bed || acc.bedCode || "LIT").toUpperCase();
    const qty = Math.max(1, Math.min(30, Number(body.quantity || 1)));
    const chargeCode = bedChargeCodeForWard(wardCode);
    const n = nextSeq(st);
    const res = accrueInpatientClinicalEvent({
      patientRef: acc.patientRef,
      encounterRef: acc.encounterRef,
      wardCode,
      bedCode,
      chargeCode,
      sourceKind: "BED_DAY",
      sourceRef: `BEDDAY-${acc.accountId.slice(0, 8)}-${n}`,
      description: `Forfait journalier lit ${bedCode} (${wardCode})`,
      quantity: qty,
      actor,
    });
    return jsonRes(res, 201);
  }

  if (sub === "folios/census-accrue") {
    const wardSt = globalThis.__medicuriaWardStateV2;
    const occupied = (wardSt?.beds || []).filter((b) => b.status === "IN_SERVICE" && b.assignmentId && b.patientId);
    const nBatch = nextSeq(st);
    const posted = [];
    for (const bed of occupied) {
      const ward = (wardSt?.wards || []).find((w) => w.wardId === bed.wardId);
      const wardCode = ward?.ward || "MED-A";
      const chargeCode = bedChargeCodeForWard(wardCode);
      const res = accrueInpatientClinicalEvent({
        patientRef: bed.patientId,
        encounterRef: bed.encounterId,
        wardCode,
        bedCode: bed.bed,
        chargeCode,
        sourceKind: "BED_DAY",
        sourceRef: `CENSUS-${nBatch}-${bed.bedId.slice(0, 8)}`,
        description: `Forfait journalier nuitée · ${bed.bed} (${wardCode})`,
        quantity: 1,
        actor,
      });
      if (res?.charge) posted.push(res.charge);
    }
    return jsonRes({batch: nBatch, accruedCount: posted.length}, 201);
  }

  return jsonRes({ok: true, status: "ACCEPTED"}, 200);
}

function findActiveBedForPatient(patientRef) {
  const pat = String(patientRef || "").toLowerCase();
  const wardSt = globalThis.__medicuriaWardStateV2;
  if (!wardSt || !pat) return null;
  const bed = (wardSt.beds || []).find((b) => String(b.patientId || "").toLowerCase() === pat && b.assignmentId);
  if (!bed) return null;
  const ward = (wardSt.wards || []).find((w) => w.wardId === bed.wardId);
  const outcome = (wardSt.outcomes || []).find((o) => o.encounterId === bed.encounterId && o.status === "PROPOSED");
  return {
    wardId: bed.wardId,
    wardCode: ward?.ward || "MED-A",
    wardName: ward?.name || "Ward",
    bedId: bed.bedId,
    bed: bed.bed,
    acuity: bed.meta?.acuity || "STANDARD",
    assignedAt: bed.assignedAt,
    lastRoundAt: bed.lastRoundAt,
    lastNews2: bed.lastNews2,
    dischargeProposed: Boolean(outcome),
  };
}

export function bedChargeCodeForWard(wardCode) {
  const w = String(wardCode || "").toUpperCase();
  if (w.startsWith("ICU") || w.startsWith("ISO")) return "BED_ICU";
  if (w.startsWith("SURG")) return "BED_SURG";
  if (w.startsWith("MAT")) return "BED_MAT";
  return "BED_STD";
}

function computeAccountMetrics(st, acc) {
  const id = acc.accountId;
  const unbilled = st.charges.filter((c) => c.accountId === id && (c.status === "POSTED" || c.status === "CALCULATED"));
  const unbilledWipMinor = unbilled.reduce((s, c) => s + Number(c.netMinor || 0) + Number(c.taxMinor || 0), 0);
  const accInvs = st.invoices.filter((i) => i.accountId === id && i.status !== "CANCELLED");
  const billedTotalMinor = accInvs.reduce((s, i) => s + Number(i.totalMinor || 0), 0);
  const insuredMinor = accInvs.reduce((s, i) => s + Number(i.payerAllocatedMinor || 0), 0);
  const billedDueMinor = accInvs.reduce((s, i) => s + Number(i.patientDueMinor || 0), 0);
  const accDeps = (st.deposits || []).filter((d) => d.accountId === id && d.status === "CONFIRMED");
  const depositsTotalMinor = accDeps.reduce((s, d) => s + Number(d.amountMinor || 0), 0);
  const depositsAppliedMinor = accDeps.reduce((s, d) => s + Number(d.appliedMinor || 0), 0);
  const depositsHeldMinor = Math.max(0, depositsTotalMinor - depositsAppliedMinor);
  const confirmedMinor = Math.max(0, billedTotalMinor - insuredMinor - billedDueMinor - depositsAppliedMinor);
  const grossCareMinor = billedTotalMinor + unbilledWipMinor;
  const netPayableMinor = Math.max(0, unbilledWipMinor + billedDueMinor - depositsHeldMinor);
  const netCreditRemainingMinor = Math.max(0, depositsHeldMinor - (unbilledWipMinor + billedDueMinor));
  const coverages = st.coverages.filter((c) => c.accountId === id);
  const hasApprovedCoverage = coverages.some((c) => c.status === "APPROVED");
  return {
    unbilledCount: unbilled.length,
    unbilledWipMinor,
    billedTotalMinor,
    insuredMinor,
    billedDueMinor,
    confirmedMinor,
    depositsTotalMinor,
    depositsAppliedMinor,
    depositsHeldMinor,
    grossCareMinor,
    netPayableMinor,
    netCreditRemainingMinor,
    coverages,
    hasApprovedCoverage,
    cleared: netPayableMinor === 0 || hasApprovedCoverage,
  };
}

/** Demo only: numbers an invoice, files its document and posts it to the invented ledger. */
function issueInvoiceAndReclassify(st, inv) {
  const n = nextSeq(st);
  inv.status = "ISSUED";
  inv.invoiceNumber = `INV-2026-${String(n).padStart(4, "0")}`;
  inv.issuedAt = nowIso(0);
  inv.version += 1;
  registerIssuedDocument(st, {
    docNumber: inv.invoiceNumber,
    docCode: "P10",
    title: `Facture normalisée ${inv.invoiceNumber}`,
    counterparty: PATIENT_LABELS[inv.patientRef] || "Patient",
    amountMinor: inv.totalMinor,
    currency: inv.currency,
    issuedAt: inv.issuedAt,
    status: "VALID",
  });

  // Post SYSCOHADA VT double-entry: reclassify 4181 -> 4111/4118 for WIP lines, and credit Class 7/4432 for direct non-WIP lines
  const lines = [
    ...(inv.patientDueMinor > 0 ? [{accountCode: "4111", label: `Client ${PATIENT_LABELS[inv.patientRef] || "Patient"}`, debitMinor: inv.patientDueMinor, creditMinor: 0}] : []),
    ...(inv.payerAllocatedMinor > 0 ? [{accountCode: "4118", label: "Part assureur tiers-payant", debitMinor: inv.payerAllocatedMinor, creditMinor: 0}] : []),
  ];
  let wipReclassTotal = 0;
  let directTaxMinor = 0;
  for (const ln of inv.lines || []) {
    const grossLine = Number(ln.netMinor || 0) + Number(ln.taxMinor || 0);
    if (ln.wipPosted) {
      wipReclassTotal += grossLine;
    } else {
      lines.push({accountCode: ln.revenueAccountCode || "7061", label: ln.description, debitMinor: 0, creditMinor: Number(ln.netMinor || 0)});
      directTaxMinor += Number(ln.taxMinor || 0);
    }
  }
  if (wipReclassTotal > 0) {
    lines.push({accountCode: "4181", label: `Sortie en-cours hospitalisation (${inv.invoiceNumber})`, debitMinor: 0, creditMinor: wipReclassTotal});
  }
  if (directTaxMinor > 0) {
    lines.push({accountCode: "4432", label: "TVA facturée", debitMinor: 0, creditMinor: directTaxMinor});
  }
  postJournalEntry(st, {
    journalCode: "VT",
    reference: inv.invoiceNumber,
    label: `Émission facture ${inv.invoiceNumber} — ${PATIENT_LABELS[inv.patientRef] || "Patient"}`,
    currency: inv.currency,
    lines,
  });

  // Automatically net any unapplied patient advance deposits (4191 -> 4111)
  const accDeps = (st.deposits || []).filter((d) => d.accountId === inv.accountId && d.status === "CONFIRMED" && Number(d.amountMinor) > Number(d.appliedMinor || 0));
  let remainingApply = Number(inv.patientDueMinor || 0);
  let appliedNow = 0;
  for (const dep of accDeps) {
    if (remainingApply <= 0) break;
    const avail = Number(dep.amountMinor) - Number(dep.appliedMinor || 0);
    const take = Math.min(avail, remainingApply);
    if (take > 0) {
      dep.appliedMinor = Number(dep.appliedMinor || 0) + take;
      remainingApply -= take;
      appliedNow += take;
    }
  }
  if (appliedNow > 0) {
    inv.depositAppliedMinor = Number(inv.depositAppliedMinor || 0) + appliedNow;
    inv.patientDueMinor = Math.max(0, Number(inv.patientDueMinor || 0) - appliedNow);
    if (inv.patientDueMinor === 0 && Number(inv.payerAllocatedMinor || 0) === 0) {
      inv.status = "SETTLED";
    }
    inv.version += 1;
    postJournalEntry(st, {
      journalCode: "OD",
      reference: `IMP-${inv.invoiceNumber}`,
      label: `Imputation avance patient (4191 -> 4111) sur ${inv.invoiceNumber}`,
      currency: inv.currency,
      lines: [
        {accountCode: "4191", label: `Imputation avance ${PATIENT_LABELS[inv.patientRef] || "Patient"}`, debitMinor: appliedNow, creditMinor: 0},
        {accountCode: "4111", label: `Apurement facture ${inv.invoiceNumber}`, debitMinor: 0, creditMinor: appliedNow},
      ],
    });
  }
}

export function isPatientAdmitted(patientRef) {
  return Boolean(findActiveBedForPatient(patientRef));
}

export function ensureInpatientFolio({
  patientRef,
  encounterRef = null,
  wardCode = "MED-A",
  bedCode = null,
  admittedAt = null,
  currency = "XAF",
}) {
  const st = getM19State();
  const pat = String(patientRef || P.amadou).toLowerCase();
  let acc = st.accounts.find((a) => a.patientRef === pat && a.status === "OPEN" && a.currency === currency);
  if (!acc) {
    const n = nextSeq(st);
    acc = {
      accountId: makeUuid("ac100000", n),
      patientRef: pat,
      encounterRef: encounterRef || null,
      visitRef: null,
      currency,
      status: "OPEN",
      folioType: "INPATIENT_FOLIO",
      wardCode,
      bedCode,
      admittedAt: admittedAt || nowIso(0),
      chargedMinor: 0,
    };
    st.accounts.unshift(acc);
  } else {
    acc.folioType = "INPATIENT_FOLIO";
    if (encounterRef) acc.encounterRef = encounterRef;
    if (wardCode) acc.wardCode = wardCode;
    if (bedCode) acc.bedCode = bedCode;
    if (admittedAt && !acc.admittedAt) acc.admittedAt = admittedAt;
  }
  return acc;
}

export function accrueInpatientClinicalEvent({
  patientRef,
  encounterRef = null,
  wardCode = "MED-A",
  bedCode = null,
  chargeCode = "ROUND_NURS",
  sourceKind = "WARD_ROUND",
  sourceRef = "",
  description = "",
  quantity = 1,
  amountMinorOverride = null,
  currency = "XAF",
  actor = "Clinicien",
}) {
  const st = getM19State();
  const pat = String(patientRef || P.amadou).toLowerCase();
  const acc = ensureInpatientFolio({patientRef: pat, encounterRef, wardCode, bedCode, currency});

  if (sourceRef) {
    const existing = st.charges.find((c) => c.accountId === acc.accountId && c.sourceRef === sourceRef && c.status !== "REVERSED");
    if (existing) {
      return {account: acc, charge: existing, metrics: computeAccountMetrics(st, acc), deduplicated: true};
    }
  }

  const cc = st.chargeCodes.find((c) => c.code === chargeCode && c.status === "ACTIVE") || st.chargeCodes.find((c) => c.code === "ROUND_NURS");
  const tp = st.tariffPrices.find((p) => (p.charge_code === cc?.code || p.chargeCode === cc?.code) && p.status === "ACTIVE");
  const qty = Math.max(1, Number(quantity || 1));
  const gross = amountMinorOverride ? Math.max(500, Math.round(Number(amountMinorOverride))) : Number(tp?.unitPriceMinor || 15000) * qty;
  const taxRate = cc?.taxCode ? st.taxRates.find((tr) => tr.code === cc.taxCode && tr.status === "ACTIVE") : null;
  const rateBp = taxRate ? Number(taxRate.rateBp || 0) : 0;
  const netMinor = rateBp > 0 ? Math.round((gross * 10000) / (10000 + rateBp)) : gross;
  const taxMinor = gross - netMinor;
  const revAcc = cc?.revenueAccountCode || "7063";
  const finalDesc = description || cc?.description || chargeCode;
  const chSeq = nextSeq(st);
  const charge = {
    chargeId: makeUuid("ch100000", chSeq),
    accountId: acc.accountId,
    patientRef: pat,
    chargeCode: cc?.code || chargeCode,
    description: finalDesc,
    quantity: qty,
    netMinor,
    taxMinor,
    revenueAccountCode: revAcc,
    currency: acc.currency,
    status: "POSTED",
    wipPosted: true,
    sourceKind,
    sourceRef: sourceRef || `CLIN-${chSeq}`,
    createdBy: actor,
    createdAt: nowIso(0),
    version: 1,
  };
  st.charges.unshift(charge);
  acc.chargedMinor = Number(acc.chargedMinor || 0) + gross;

  postJournalEntry(st, {
    journalCode: "VT",
    reference: charge.sourceRef,
    label: `En-cours patient (${sourceKind}) — ${finalDesc} · ${PATIENT_LABELS[pat] || "Patient"}`,
    currency: acc.currency,
    lines: [
      {accountCode: "4181", label: `En-cours hospitalisation ${PATIENT_LABELS[pat] || "Patient"}`, debitMinor: gross, creditMinor: 0},
      {accountCode: revAcc, label: finalDesc, debitMinor: 0, creditMinor: netMinor},
      ...(taxMinor > 0 ? [{accountCode: "4432", label: "TVA facturée", debitMinor: 0, creditMinor: taxMinor}] : []),
    ],
  });

  return {account: acc, charge, metrics: computeAccountMetrics(st, acc), deduplicated: false};
}

export function evaluatePatientDischargeClearance(patientRef) {
  const st = getM19State();
  const pat = String(patientRef || "").toLowerCase();
  const acc = st.accounts.find((a) => a.patientRef === pat && a.status === "OPEN");
  if (!acc) {
    return {cleared: true, netPayableMinor: 0, unbilledWipMinor: 0, billedDueMinor: 0, depositsHeldMinor: 0, accountId: null, currency: "XAF", hasApprovedCoverage: false};
  }
  const m = computeAccountMetrics(st, acc);
  return {
    accountId: acc.accountId,
    currency: acc.currency,
    ...m,
  };
}

/**
 * Routes clinical orders cleanly:
 * - Admitted inpatients accrue automatically onto their live running inpatient folio (OHADA 4181 WIP).
 * - Outpatients generate an immediate ISSUED pay-per-order invoice in the Cashier POS Queue (worklists/unpaid).
 */
export function queueClinicalOrderForCashier({
  patientRef,
  patientName,
  orderCategory = "MEDICATION",
  sourceKind = "DISPENSE",
  orderRef = "",
  description = "Acte prescrit",
  amountMinor = 10000,
  currency = "XAF",
  actor = "Prescripteur",
  forceOutpatientInvoice = false,
}) {
  const st = getM19State();
  const pat = String(patientRef || P.amadou).toLowerCase();
  const activeBed = !forceOutpatientInvoice ? findActiveBedForPatient(pat) : null;

  if (activeBed) {
    const isMed = orderCategory === "MEDICATION" || sourceKind === "DISPENSE";
    const chargeCode = isMed ? "PHARM_KIT" : orderCategory === "LAB_TEST" || sourceKind === "LAB_TEST" ? "LAB_BILAN" : "IMG_SCAN";
    const accrued = accrueInpatientClinicalEvent({
      patientRef: pat,
      wardCode: activeBed.wardCode,
      bedCode: activeBed.bed,
      chargeCode,
      sourceKind,
      sourceRef: orderRef || `INP-${nextSeq(st)}`,
      description,
      quantity: 1,
      amountMinorOverride: amountMinor,
      currency,
      actor,
    });
    return {
      invoiceId: null,
      invoiceNumber: null,
      queuedToFolio: true,
      accountId: accrued.account.accountId,
      chargeId: accrued.charge.chargeId,
      netPayableMinor: accrued.metrics.netPayableMinor,
    };
  }

  let acc = st.accounts.find((a) => a.patientRef === pat && a.status === "OPEN" && a.currency === currency);
  if (!acc) {
    const an = nextSeq(st);
    acc = {
      accountId: makeUuid("ac100000", an),
      patientRef: pat,
      encounterRef: null,
      visitRef: null,
      currency,
      status: "OPEN",
      folioType: "OUTPATIENT",
      chargedMinor: 0,
    };
    st.accounts.unshift(acc);
  }

  const totalMinor = Math.max(500, Math.round(Number(amountMinor || 0)));
  const isMed = orderCategory === "MEDICATION" || sourceKind === "DISPENSE";
  const chargeCode = isMed ? "PHARM_KIT" : orderCategory === "LAB_TEST" || sourceKind === "LAB_TEST" ? "LAB_BILAN" : "IMG_SCAN";
  const revAcc = isMed ? "7071" : "7062";
  const netMinor = isMed ? Math.round((totalMinor * 10000) / 11925) : totalMinor;
  const taxMinor = totalMinor - netMinor;

  const chSeq = nextSeq(st);
  const charge = {
    chargeId: makeUuid("ch100000", chSeq),
    accountId: acc.accountId,
    patientRef: pat,
    chargeCode,
    description,
    quantity: 1,
    netMinor,
    taxMinor,
    revenueAccountCode: revAcc,
    currency,
    status: "INVOICED",
    wipPosted: false,
    sourceKind,
    sourceRef: orderRef || `ORD-${chSeq}`,
    createdBy: actor,
    createdAt: nowIso(0),
    version: 1,
  };
  st.charges.unshift(charge);
  acc.chargedMinor += totalMinor;

  const invSeq = nextSeq(st);
  const prefix = orderCategory === "MEDICATION" ? "ORD-RX" : orderCategory === "LAB_TEST" ? "ORD-LAB" : orderCategory === "IMAGING" ? "ORD-IMG" : "INV-2026";
  const invoiceNumber = `${prefix}-${invSeq}`;
  const issuedAt = nowIso(0);
  const inv = {
    invoiceId: makeUuid("in100000", invSeq),
    accountId: acc.accountId,
    invoiceNumber,
    patientRef: pat,
    patientName: patientName || PATIENT_LABELS[pat] || undefined,
    status: "ISSUED",
    orderCategory,
    orderSummary: description,
    orderRef: orderRef || invoiceNumber,
    currency,
    subtotalMinor: netMinor,
    taxMinor,
    totalMinor,
    payerAllocatedMinor: 0,
    patientDueMinor: totalMinor,
    depositAppliedMinor: 0,
    issuedAt,
    dueDate: nowIso(1440),
    createdBy: actor,
    version: 1,
    disputeOpen: false,
    lines: [{lineNo: 1, chargeCode, revenueAccountCode: revAcc, description, quantity: 1, netMinor, taxMinor, wipPosted: false}],
    allocations: [],
  };
  st.invoices.unshift(inv);

  registerIssuedDocument(st, {
    docNumber: invoiceNumber,
    docCode: "P10",
    title: `Facture ordre prescrit ${invoiceNumber}`,
    counterparty: PATIENT_LABELS[pat] || patientName || "Patient",
    amountMinor: totalMinor,
    currency,
    issuedAt,
    status: "VALID",
  });

  postJournalEntry(st, {
    journalCode: "VT",
    reference: invoiceNumber,
    label: `Prescription / Demande (${orderCategory}) — ${description}`,
    currency,
    lines: [
      {accountCode: "4111", label: `Client ${PATIENT_LABELS[pat] || patientName || "Patient"}`, debitMinor: totalMinor, creditMinor: 0},
      {accountCode: revAcc, label: description, debitMinor: 0, creditMinor: netMinor},
      ...(taxMinor > 0 ? [{accountCode: "4432", label: "TVA facturée", debitMinor: 0, creditMinor: taxMinor}] : []),
    ],
  });

  return inv;
}
