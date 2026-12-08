/**
 * Stateful in-process M19 Billing, Cashier POS, SYSCOHADA General Ledger & Intuit-style Finance Engine
 * for synthetic preview ONLY. Never active when MEDICURIA_OIDC_ISSUER is configured.
 */

const P = {
  amadou: "a0000001-1111-4111-8111-000000000001",
  aminata: "a0000002-1111-4111-8111-000000000002",
  jean: "a0000003-1111-4111-8111-000000000003",
  fatoumata: "a0000004-1111-4111-8111-000000000004",
  kwame: "a0000005-1111-4111-8111-000000000005",
  chidi: "a0000007-1111-4111-8111-000000000007",
};

const PATIENT_LABELS = {
  [P.amadou]: "Amadou Diallo",
  [P.aminata]: "Aminata Sow",
  [P.jean]: "Jean-Baptiste Kouassi",
  [P.fatoumata]: "Fatoumata Bah",
  [P.kwame]: "Kwame Mensah",
  [P.chidi]: "Chidi Okafor",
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

function fmtAmount(minor, currency = "XAF", decimals = 0) {
  const n = Number(minor || 0);
  const abs = Math.abs(n);
  const val = decimals > 0 ? (abs / 10 ** decimals).toFixed(decimals) : String(Math.round(abs));
  const [w, f] = val.split(".");
  const grouped = w.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${n < 0 ? "-" : ""}${grouped}${f ? "," + f : ""} ${currency}`;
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
    {code: "PHARM_KIT", description: "Kit consommables & pharmacie (TVA)", currency: "XAF", taxCode: "TVA_1925", revenueAccountCode: "7071", status: "ACTIVE"},
  ];

  const tariffPrices = [
    {price_id: "tp-001", charge_code: "CONS_GEN", chargeCode: "CONS_GEN", currency: "XAF", unitPriceMinor: 15000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-002", charge_code: "CONS_SPEC", chargeCode: "CONS_SPEC", currency: "XAF", unitPriceMinor: 25000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-003", charge_code: "LAB_BILAN", chargeCode: "LAB_BILAN", currency: "XAF", unitPriceMinor: 35000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-004", charge_code: "IMG_SCAN", chargeCode: "IMG_SCAN", currency: "XAF", unitPriceMinor: 95000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-005", charge_code: "HOSP_JOUR", chargeCode: "HOSP_JOUR", currency: "XAF", unitPriceMinor: 45000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
    {price_id: "tp-006", charge_code: "PHARM_KIT", chargeCode: "PHARM_KIT", currency: "XAF", unitPriceMinor: 20000, effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "TARIF-2026-V1", status: "ACTIVE"},
  ];

  const serviceTariffs = [
    {mapping_id: "st-001", source_kind: "CONSULTATION", source_code: "OPD-GEN", charge_code: "CONS_GEN", status: "ACTIVE"},
    {mapping_id: "st-002", source_kind: "LAB_TEST", source_code: "CBC-COMP", charge_code: "LAB_BILAN", status: "ACTIVE"},
    {mapping_id: "st-003", source_kind: "IMAGING", source_code: "CT-CHEST", charge_code: "IMG_SCAN", status: "ACTIVE"},
    {mapping_id: "st-004", source_kind: "BED", source_code: "MED-A", charge_code: "HOSP_JOUR", status: "ACTIVE"},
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
    {templateId: makeUuid("pt000001", 1), docCode: "P11", locale: "fr", issuerName: "Hôpital Universitaire Saint-Raphaël", issuerTaxId: "NIF M092614482011A · RCCM CM-DLA-2021-B-412", issuerAddress: "Boulevard de la République, Akwa, Douala", seriesLabel: "RCP-26", footerText: "Merci pour votre confiance — Document comptable SYSCOHADA", legalNoticeText: "Exonéré de TVA sur actes médicaux (CGI Art. 128)", status: "ACTIVE"},
    {templateId: makeUuid("pt000002", 2), docCode: "P10", locale: "fr", issuerName: "Hôpital Universitaire Saint-Raphaël", issuerTaxId: "NIF M092614482011A · RCCM CM-DLA-2021-B-412", issuerAddress: "Boulevard de la République, Akwa, Douala", seriesLabel: "INV-2026", footerText: "Règlement par espèces, Mobile Money ou virement BICEC", legalNoticeText: "Facture normalisée SYSCOHADA", status: "ACTIVE"},
    {templateId: makeUuid("pt000003", 3), docCode: "DOC-M19-03", locale: "fr", issuerName: "Hôpital Universitaire Saint-Raphaël", issuerTaxId: "NIF M092614482011A", issuerAddress: "Boulevard de la République, Akwa, Douala", seriesLabel: "Z-CAISSE", footerText: "Contrôle contradictoire fin de poste", legalNoticeText: "Audit caisse SYSCOHADA", status: "ACTIVE"},
  ];

  const accounts = [
    {accountId: "ac100001-1111-4111-8111-000000000001", patientRef: P.amadou, encounterRef: E.amadou, visitRef: null, currency: "XAF", status: "OPEN", chargedMinor: 185000},
    {accountId: "ac100002-1111-4111-8111-000000000002", patientRef: P.aminata, encounterRef: E.aminata, visitRef: null, currency: "XAF", status: "OPEN", chargedMinor: 92500},
    {accountId: "ac100003-1111-4111-8111-000000000003", patientRef: P.chidi, encounterRef: null, visitRef: null, currency: "XAF", status: "OPEN", chargedMinor: 340000},
    {accountId: "ac100004-1111-4111-8111-000000000004", patientRef: P.kwame, encounterRef: null, visitRef: null, currency: "XAF", status: "OPEN", chargedMinor: 75000},
  ];

  const charges = [
    {chargeId: "c1000001-1111-4111-8111-000000000001", accountId: accounts[0].accountId, patientRef: P.amadou, chargeCode: "IMG_SCAN", description: "Scanner / Imagerie diagnostique", quantity: 1, netMinor: 95000, taxMinor: 0, revenueAccountCode: "7062", currency: "XAF", status: "INVOICED", sourceKind: "IMAGING", sourceRef: "CT-2026-041", createdBy: "billing", version: 2},
    {chargeId: "c1000002-1111-4111-8111-000000000002", accountId: accounts[0].accountId, patientRef: P.amadou, chargeCode: "HOSP_JOUR", description: "Hospitalisation standard (jour)", quantity: 2, netMinor: 90000, taxMinor: 0, revenueAccountCode: "7063", currency: "XAF", status: "INVOICED", sourceKind: "BED", sourceRef: "MED-A-104", createdBy: "billing", version: 2},
    {chargeId: "c1000003-1111-4111-8111-000000000003", accountId: accounts[1].accountId, patientRef: P.aminata, chargeCode: "LAB_BILAN", description: "Bilan hématologie & biochimie", quantity: 2, netMinor: 70000, taxMinor: 0, revenueAccountCode: "7062", currency: "XAF", status: "INVOICED", sourceKind: "LAB_TEST", sourceRef: "LAB-8821", createdBy: "billing", version: 2},
    {chargeId: "c1000004-1111-4111-8111-000000000004", accountId: accounts[1].accountId, patientRef: P.aminata, chargeCode: "PHARM_KIT", description: "Kit consommables & pharmacie (TVA)", quantity: 1, netMinor: 18868, taxMinor: 3632, revenueAccountCode: "7071", currency: "XAF", status: "INVOICED", sourceKind: "DISPENSE", sourceRef: "RX-4420", createdBy: "billing", version: 2},
    {chargeId: "c1000005-1111-4111-8111-000000000005", accountId: accounts[2].accountId, patientRef: P.chidi, chargeCode: "HOSP_JOUR", description: "Hospitalisation standard (jour)", quantity: 7, netMinor: 315000, taxMinor: 0, revenueAccountCode: "7063", currency: "XAF", status: "INVOICED", sourceKind: "BED", sourceRef: "SURG-B-211", createdBy: "billing", version: 1},
    {chargeId: "c1000006-1111-4111-8111-000000000006", accountId: accounts[2].accountId, patientRef: P.chidi, chargeCode: "CONS_SPEC", description: "Consultation spécialiste", quantity: 1, netMinor: 25000, taxMinor: 0, revenueAccountCode: "7061", currency: "XAF", status: "INVOICED", sourceKind: "CONSULTATION", sourceRef: "OPD-SPC-09", createdBy: "billing", version: 1},
    {chargeId: "c1000007-1111-4111-8111-000000000007", accountId: accounts[3].accountId, patientRef: P.kwame, chargeCode: "CONS_SPEC", description: "Consultation spécialiste", quantity: 3, netMinor: 75000, taxMinor: 0, revenueAccountCode: "7061", currency: "XAF", status: "POSTED", sourceKind: "CONSULTATION", sourceRef: "OPD-SPC-14", createdBy: "billing", version: 1},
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
      statementEndingMinor: 120000,
      bookBalanceMinor: 120000,
      differenceMinor: 0,
      clearedEntryIds: ["je-005"],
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
  ];

  const printDocuments = new Map();

  return {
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
    shifts,
    disputes,
    refunds,
    coverages,
    expenses,
    reconciliations,
    journals,
    printDocuments,
  };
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

function postJournalEntry(st, {journalCode, reference, label, currency = "XAF", lines}) {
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
    postedAt: nowIso(0),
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

function renderHtmlPrint({title, subtitle, copyNo, duplicate, official, issuer, rowsHtml, totalsHtml, footer}) {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8"/>
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #1a1e24; margin: 24px; line-height: 1.45; }
  .head { display: flex; justify-content: space-between; border-bottom: 2px solid #163a5f; padding-bottom: 12px; margin-bottom: 16px; }
  .brand h1 { margin: 0 0 4px; font-size: 18px; color: #163a5f; }
  .muted { color: #5a6573; font-size: 12px; }
  .badge { display: inline-block; border: 1px solid #163a5f; padding: 2px 8px; font-size: 11px; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
  th, td { border-bottom: 1px solid #dfe4ea; padding: 7px 8px; text-align: left; }
  th.num, td.num { text-align: right; font-variant-numeric: tabular-nums; }
  .totals { margin-left: auto; width: 300px; font-size: 13px; }
  .totals div { display: flex; justify-content: space-between; padding: 3px 0; }
  .totals .grand { border-top: 2px solid #163a5f; font-weight: 700; margin-top: 4px; padding-top: 6px; }
  .foot { margin-top: 24px; border-top: 1px dashed #c4ccd6; padding-top: 10px; font-size: 11px; color: #5a6573; }
</style>
</head>
<body>
  <div class="head">
    <div class="brand">
      <h1>${escapeHtml(issuer?.issuerName || "Hôpital Universitaire Saint-Raphaël")}</h1>
      <div class="muted">${escapeHtml(issuer?.issuerAddress || "Boulevard de la République, Akwa, Douala")}</div>
      <div class="muted">${escapeHtml(issuer?.issuerTaxId || "NIF M092614482011A · RCCM CM-DLA-2021-B-412")}</div>
    </div>
    <div style="text-align:right">
      <div class="badge">${official ? "DOCUMENT OFFICIEL" : "APERÇU"}${duplicate ? ` · DUPLICATA #${copyNo}` : ` · EXEMPLAIRE #${copyNo}`}</div>
      <h2 style="margin:6px 0 2px;font-size:16px">${escapeHtml(title)}</h2>
      <div class="muted">${escapeHtml(subtitle)}</div>
    </div>
  </div>
  ${rowsHtml}
  <div class="totals">${totalsHtml}</div>
  <div class="foot">${escapeHtml(footer || issuer?.footerText || "Document comptable généré selon les normes SYSCOHADA")}</div>
</body>
</html>`;
}

function registerPrintDoc(st, keyPrefix, htmlBuilder) {
  const n = nextSeq(st);
  const docId = makeUuid(keyPrefix, n);
  const existingCount = Array.from(st.printDocuments.values()).filter((d) => d.trackKey === keyPrefix).length;
  const copyNo = existingCount + 1;
  const duplicate = copyNo > 1;
  const html = htmlBuilder({copyNo, duplicate});
  st.printDocuments.set(docId, {documentId: docId, trackKey: keyPrefix, html, copyNo, duplicate});
  return {documentId: docId, copyNo, duplicate, official: true};
}

export function handleM19Get(path, url, jsonRes) {
  const st = getM19State();
  const prefix = "/api/v1/operations/M19/billing/";
  if (!path.startsWith(prefix)) return null;
  const sub = path.slice(prefix.length);

  // Print document retrieval
  const printDocMatch = /^print\/documents\/([0-9a-f-]{36})$/i.exec(sub);
  if (printDocMatch) {
    const docId = printDocMatch[1].toLowerCase();
    const doc = st.printDocuments.get(docId);
    if (!doc) return jsonRes({error: "notfound"}, 404);
    return jsonRes({documentId: doc.documentId, html: doc.html});
  }

  // Config endpoints
  if (sub === "config/currencies") return jsonRes(st.currencies);
  if (sub === "config/ledger-accounts") return jsonRes(st.ledgerAccounts);
  if (sub === "config/system-accounts") return jsonRes(st.systemAccounts);
  if (sub === "config/tax-rates") return jsonRes(st.taxRates);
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
    const accInvs = st.invoices.filter((i) => i.accountId === id && i.status !== "CANCELLED");
    const obligationMinor = accInvs.reduce((s, i) => s + Number(i.totalMinor || 0), 0) || acc.chargedMinor;
    const insuredMinor = accInvs.reduce((s, i) => s + Number(i.payerAllocatedMinor || 0), 0);
    const outstandingMinor = accInvs.reduce((s, i) => s + Number(i.patientDueMinor || 0), 0);
    const confirmedMinor = Math.max(0, obligationMinor - insuredMinor - outstandingMinor);
    const unverifiedPayments = st.payments.filter((p) => p.patientRef === acc.patientRef && !p.verified);
    const covs = st.coverages.filter((c) => c.accountId === id);
    const hasApprovedCov = covs.some((c) => c.status === "APPROVED");
    const state = outstandingMinor === 0 ? "PAID" : hasApprovedCov ? "CREDIT" : confirmedMinor > 0 ? "PARTIAL" : insuredMinor > 0 && outstandingMinor === 0 ? "INSURED" : "UNPAID";
    return jsonRes({
      state,
      cleared: outstandingMinor === 0 || hasApprovedCov,
      currency: acc.currency,
      obligationMinor,
      confirmedMinor,
      insuredMinor,
      unverifiedMinor: unverifiedPayments.reduce((s, p) => s + p.amountMinor, 0),
      outstandingMinor,
      visitRef: acc.visitRef,
      unverifiedPayments,
      coverages: covs,
    });
  }
  const accDet = /^accounts\/([0-9a-f-]{36})$/i.exec(sub);
  if (accDet) {
    const id = accDet[1].toLowerCase();
    const acc = st.accounts.find((a) => a.accountId === id);
    if (!acc) return jsonRes({error: "notfound"}, 404);
    return jsonRes({
      ...acc,
      charges: st.charges.filter((c) => c.accountId === id),
      invoices: st.invoices.filter((i) => i.accountId === id),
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
    const openInvoices = st.invoices.filter((i) => i.status === "ISSUED" && Number(i.patientDueMinor) > 0);
    return jsonRes({total: openInvoices.length, items: openInvoices});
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

  // Payments & Receipts
  if (sub === "payments") {
    const statusFilter = url.searchParams.get("status");
    const list = statusFilter ? st.payments.filter((p) => p.status === statusFilter) : st.payments;
    return jsonRes(list);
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

  // Invoice Issue / Cancel / Dispute / Credit Note
  const invAct = /^invoices\/([0-9a-f-]{36})\/(issue|cancel|disputes|credit-note)$/i.exec(sub);
  if (invAct) {
    const inv = st.invoices.find((i) => i.invoiceId === invAct[1].toLowerCase());
    if (!inv) return jsonRes({error: "notfound"}, 404);
    const op = invAct[2];
    if (op === "issue") {
      if (inv.status !== "DRAFT") return jsonRes({error: "invalid_state"}, 409);
      const n = nextSeq(st);
      inv.status = "ISSUED";
      inv.invoiceNumber = `INV-2026-${String(n).padStart(4, "0")}`;
      inv.issuedAt = nowIso(0);
      inv.version += 1;
      // Post SYSCOHADA VT double-entry
      const lines = [
        {accountCode: "4111", label: `Client ${PATIENT_LABELS[inv.patientRef] || "Patient"}`, debitMinor: inv.patientDueMinor, creditMinor: 0},
        ...(inv.payerAllocatedMinor > 0 ? [{accountCode: "4118", label: "Part assureur tiers-payant", debitMinor: inv.payerAllocatedMinor, creditMinor: 0}] : []),
      ];
      for (const ln of inv.lines) {
        lines.push({accountCode: ln.revenueAccountCode || "7061", label: ln.description, debitMinor: 0, creditMinor: ln.netMinor});
      }
      if (inv.taxMinor > 0) {
        lines.push({accountCode: "4432", label: "TVA facturée", debitMinor: 0, creditMinor: inv.taxMinor});
      }
      postJournalEntry(st, {
        journalCode: "VT",
        reference: inv.invoiceNumber,
        label: `Émission facture ${inv.invoiceNumber} — ${PATIENT_LABELS[inv.patientRef] || "Patient"}`,
        currency: inv.currency,
        lines,
      });
      return jsonRes(inv, 200);
    }
    if (op === "cancel") {
      if (inv.payerAllocatedMinor > 0 || inv.patientDueMinor < inv.totalMinor) return jsonRes({error: "invoice_has_settlement_activity"}, 409);
      inv.status = "CANCELLED";
      inv.version += 1;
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
    if (op === "credit-note") {
      if (inv.status !== "ISSUED" && inv.status !== "SETTLED") return jsonRes({error: "invalid_state"}, 409);
      const amount = Math.min(Number(body.amountMinor || inv.patientDueMinor), inv.totalMinor);
      if (amount <= 0) return jsonRes({error: "invalid_amount"}, 400);
      const n = nextSeq(st);
      inv.patientDueMinor = Math.max(0, inv.patientDueMinor - amount);
      if (inv.patientDueMinor === 0 && inv.payerAllocatedMinor === 0) inv.status = "SETTLED";
      inv.version += 1;
      const cnRef = `AV-2026-${String(n).padStart(4, "0")}`;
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

  // Printable Receipt / Invoice / Credit Note / Shift Z-Report
  const printReceipt = /^payments\/([0-9a-f-]{36})\/receipt\/print$/i.exec(sub);
  if (printReceipt) {
    const pay = st.payments.find((p) => p.paymentId === printReceipt[1].toLowerCase());
    if (!pay) return jsonRes({error: "notfound"}, 404);
    const tpl = st.printTemplates.find((t) => t.docCode === "P11");
    const doc = registerPrintDoc(st, `rcp-${pay.paymentId.slice(0, 4)}`, ({copyNo, duplicate}) =>
      renderHtmlPrint({
        title: `REÇU DE PAIEMENT N° ${pay.receiptNumber}`,
        subtitle: `Facture: ${pay.invoiceNumber || "—"} · Date: ${pay.issuedAt.slice(0, 10)}`,
        copyNo,
        duplicate,
        official: true,
        issuer: tpl,
        rowsHtml: `<table><thead><tr><th>Patient</th><th>Mode</th><th>Référence</th><th class="num">Montant</th></tr></thead>
          <tbody><tr><td>${escapeHtml(PATIENT_LABELS[pay.patientRef] || "Patient")}</td><td>${escapeHtml(pay.tenderCode)}</td><td>${escapeHtml(pay.externalRef || pay.receiptNumber)}</td><td class="num">${fmtAmount(pay.amountMinor, pay.currency)}</td></tr></tbody></table>`,
        totalsHtml: `<div><span>Montant encaissé</span><span>${fmtAmount(pay.amountMinor, pay.currency)}</span></div>
          ${pay.changeMinor != null ? `<div><span>Monnaie rendue</span><span>${fmtAmount(pay.changeMinor, pay.currency)}</span></div>` : ""}
          <div class="grand"><span>Solde patient restant</span><span>${fmtAmount(pay.balanceAfterMinor ?? 0, pay.currency)}</span></div>`,
      }),
    );
    return jsonRes(doc, 201);
  }

  const printInvoice = /^print\/invoices\/([0-9a-f-]{36})$/i.exec(sub);
  if (printInvoice) {
    const inv = st.invoices.find((i) => i.invoiceId === printInvoice[1].toLowerCase());
    if (!inv) return jsonRes({error: "notfound"}, 404);
    const tpl = st.printTemplates.find((t) => t.docCode === "P10");
    const doc = registerPrintDoc(st, `inv-${inv.invoiceId.slice(0, 4)}`, ({copyNo, duplicate}) =>
      renderHtmlPrint({
        title: `FACTURE ${inv.status === "DRAFT" ? "PROFORMA" : "NORMALISÉE"} ${inv.invoiceNumber || ""}`,
        subtitle: `Patient: ${PATIENT_LABELS[inv.patientRef] || "Patient"} · Statut: ${inv.status} · Émise le: ${String(inv.issuedAt || "").slice(0, 10)}`,
        copyNo,
        duplicate,
        official: inv.status !== "DRAFT",
        issuer: tpl,
        rowsHtml: `<table><thead><tr><th>#</th><th>Prestation / Acte</th><th class="num">Qté</th><th class="num">Net HT</th><th class="num">TVA</th><th class="num">Total TTC</th></tr></thead>
          <tbody>${(inv.lines || []).map((l) => `<tr><td>${l.lineNo}</td><td>${escapeHtml(l.description)}</td><td class="num">${l.quantity}</td><td class="num">${fmtAmount(l.netMinor, inv.currency)}</td><td class="num">${fmtAmount(l.taxMinor || 0, inv.currency)}</td><td class="num">${fmtAmount(Number(l.netMinor) + Number(l.taxMinor || 0), inv.currency)}</td></tr>`).join("")}</tbody></table>`,
        totalsHtml: `<div><span>Sous-total HT</span><span>${fmtAmount(inv.subtotalMinor, inv.currency)}</span></div>
          <div><span>TVA</span><span>${fmtAmount(inv.taxMinor || 0, inv.currency)}</span></div>
          <div><span>Total TTC</span><span>${fmtAmount(inv.totalMinor, inv.currency)}</span></div>
          <div><span>Part tiers-payant / Assureur</span><span>${fmtAmount(inv.payerAllocatedMinor || 0, inv.currency)}</span></div>
          <div class="grand"><span>Net à payer Patient</span><span>${fmtAmount(inv.patientDueMinor, inv.currency)}</span></div>`,
      }),
    );
    return jsonRes(doc, 201);
  }

  const printShift = /^print\/shifts\/([0-9a-f-]{36})$/i.exec(sub);
  if (printShift) {
    const sh = st.shifts.find((s) => s.shiftId === printShift[1].toLowerCase());
    if (!sh) return jsonRes({error: "notfound"}, 404);
    const tpl = st.printTemplates.find((t) => t.docCode === "DOC-M19-03");
    const doc = registerPrintDoc(st, `shf-${sh.shiftId.slice(0, 4)}`, ({copyNo, duplicate}) =>
      renderHtmlPrint({
        title: `RAPPORT Z DE CAISSE — ${sh.cashierLabel || "Guichet"}`,
        subtitle: `Ouverture: ${String(sh.openedAt).slice(0, 16)} · Clôture: ${String(sh.closedAt || "En cours").slice(0, 16)}`,
        copyNo,
        duplicate,
        official: sh.status === "CLOSED",
        issuer: tpl,
        rowsHtml: `<table><thead><tr><th>Rubrique</th><th class="num">Montant (${escapeHtml(sh.currency)})</th></tr></thead>
          <tbody>
            <tr><td>Fonds de caisse initial</td><td class="num">${fmtAmount(sh.openingFloatMinor || 0, sh.currency)}</td></tr>
            <tr><td>Encaissements espèces (+)</td><td class="num">${fmtAmount(sh.cashCollectedMinor || 0, sh.currency)}</td></tr>
            <tr><td>Décaissements / Remboursements (-)</td><td class="num">${fmtAmount(sh.cashRefundedMinor || 0, sh.currency)}</td></tr>
          </tbody></table>`,
        totalsHtml: `<div><span>Solde théorique attendu</span><span>${fmtAmount(sh.expectedCashMinor || 0, sh.currency)}</span></div>
          <div><span>Espèces comptées</span><span>${fmtAmount(sh.countedCashMinor ?? sh.expectedCashMinor, sh.currency)}</span></div>
          <div class="grand"><span>Écart de caisse</span><span>${fmtAmount(sh.varianceMinor ?? 0, sh.currency)}</span></div>`,
      }),
    );
    return jsonRes(doc, 201);
  }

  // Manual SYSCOHADA OD Journal Entry
  if (sub === "ledger/journals") {
    const res = postJournalEntry(st, {
      journalCode: body.journalCode || "OD",
      reference: body.reference || `OD-${nextSeq(st)}`,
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
      billDate: nowIso(0),
      dueDate: body.dueDate || nowIso(21600),
      status: "APPROVED",
      paidTenderCode: null,
      paidAt: null,
    };
    st.expenses.unshift(exp);
    postJournalEntry(st, {
      journalCode: "AC",
      reference: exp.billNumber,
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

  return jsonRes({ok: true, status: "ACCEPTED"}, 200);
}
