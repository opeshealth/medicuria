"use client";
import {ArrowRight,Check,Clock,CreditCard,Landmark,Plus,Printer,Receipt} from "lucide-react";
import {useEffect,useMemo,useState} from "react";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {call} from "../../lib/billing-and-cashier/client";
import type {Failure} from "../../lib/billing-and-cashier/client";
import {decimalsFor} from "../../lib/billing-and-cashier/amount";
import {minorToMajorInput} from "../../lib/billing-and-cashier/format";
import {PrintPreview} from "./PrintPreview";
import type {PrintedDoc} from "./PrintPreview";
import {AmountField,Badge,Confirm,Empty,FailureView,Field,Loading,Money,styles,useAmount,useBilling,useBillingFlow,useLoad,When} from "./ui";
import {journalItems, netOnAccount, toJournalEntry} from "../../lib/billing-and-cashier/journal";
import drawn from "./drawn.module.css";

/** A row as the billing service returns it: the fields this screen reads, by name. Any other field stays unknown until it is checked. */
type Row={
  [key:string]:unknown;
  accountCode:string;accountName:string;billNumber:string;bucket:string;categoryCode:string;code:string;currency:string;description:string;
  entryId:string;entryNumber:string;expenseId:string;invoiceId:string;invoiceNumber:string;label:string;name:string;paidTenderCode:string;
  patientName:string;periodLabel:string;reconciliationId:string;status:string;vendorName:string;
  bookBalanceMinor:number;d0_30:number;d31_60:number;d61_90:number;d90p:number;differenceMinor:number;insurerDueMinor:number;netMinor:number;
  patientDueMinor:number;statementEndingMinor:number;total:number;totalMinor:number;
  insurerSummary:Row;patientSummary:Row;payableSummary:Row;
};
type SubView = "aging" | "expenses" | "reconciliation";

const L = {
  en: {
    subAging: "A/R & A/P Aging",
    subExpenses: "Vendor Bills & Expenses",
    subReconcile: "Bank & MoMo Reconciliation",
    headExpenses: "Supplier bills: record, approve, pay",
    headReconcile: "Check the books against bank and mobile money statements",
    patientAr: "Patient Receivables (4111)",
    insurerAr: "Insurer / Payer Receivables (4118)",
    vendorAp: "Vendor Payables (4011)",
    b0_30: "0–30 days",
    b31_60: "31–60 days",
    b61_90: "61–90 days",
    b90p: "90+ days",
    arTable: "Open Receivables Detail (Patients & Insurers)",
    apTable: "Unpaid Vendor Bills (Accounts Payable)",
    invoice: "Invoice",
    patient: "Patient",
    issued: "Issued",
    bucket: "Age",
    patientDue: "Patient due",
    insurerDue: "Insurer share",
    takePayment: "Collect",
    billNo: "Bill #",
    vendor: "Vendor / Supplier",
    category: "Expense Account (Cl. 6)",
    billDate: "Bill date",
    dueDate: "Due date",
    vatMode: "VAT rate",
    vatAuto: "19.25% — Standard VAT",
    vatExempt: "0% — Tax-exempt",
    vatManual: "Custom VAT amount",
    searchBills: "Search bill, vendor, memo…",
    printBill: "Print Voucher",
    total: "Total TTC",
    status: "Status",
    recordBill: "Record Vendor Bill (SYSCOHADA AC)",
    billNumber: "Supplier invoice # (optional)",
    description: "Description",
    netHt: "Net amount (HT)",
    taxTva: "Recoverable VAT (4452)",
    autoVat: "Recalculate 19.25% VAT",
    submitBill: "Save & post AC entry",
    billsList: "Vendor Bills & Operating Expenses",
    allStatuses: "All statuses",
    approveBill: "Approve & Post AC",
    payBill: "Pay Bill",
    payTitle: "Pay Vendor Bill",
    payBody: "Recording payment posts a credit to Bank/MoMo/Cash and clears Accounts Payable (4011).",
    tender: "Payment Account",
    payRef: "Transfer / Payment reference",
    startRec: "Start Treasury Reconciliation (Class 5)",
    recAccount: "Treasury Account",
    periodLabel: "Statement period (e.g. 2026-04)",
    stmtEnd: "Bank / MoMo statement ending balance",
    startRecBtn: "Create reconciliation",
    clearedLines: "Cleared Ledger Lines for Selected Treasury Account",
    clearedSum: "Cleared movement total",
    clearedNetDelta: "Cleared vs statement delta",
    entry: "Entry #",
    memo: "Memo",
    movement: "Net movement",
    recList: "Bank, Mobile Money & Cash Reconciliations",
    bookBal: "Book balance (Ledger)",
    stmtBal: "Statement balance",
    diff: "Difference",
    closeRec: "Close reconciliation",
    closeRecBody: "Confirm that this treasury period matches the external statement?",
    closeNote: "Explanation of the difference (required when the balances differ)",
    saved: "Saved.",
  },
  fr: {
    subAging: "Balance âgée Clients & Fournisseurs",
    subExpenses: "Factures fournisseurs & Dépenses",
    subReconcile: "Rapprochement Bancaire & MoMo",
    headExpenses: "Factures fournisseurs : enregistrer, approuver, payer",
    headReconcile: "Comparer les livres aux relevés de banque et de mobile money",
    patientAr: "Créances Patients (4111)",
    insurerAr: "Créances Assureurs & Tiers-payant (4118)",
    vendorAp: "Dettes Fournisseurs (4011)",
    b0_30: "0–30 jours",
    b31_60: "31–60 jours",
    b61_90: "61–90 jours",
    b90p: "+90 jours",
    arTable: "Détail des créances clients et assureurs",
    apTable: "Factures fournisseurs à régler",
    invoice: "Facture",
    patient: "Patient",
    issued: "Émise le",
    bucket: "Âge",
    patientDue: "Dû patient",
    insurerDue: "Part assureur",
    takePayment: "Encaisser",
    billNo: "N° Facture",
    vendor: "Fournisseur",
    category: "Compte de charge (Cl. 6)",
    billDate: "Date facture",
    dueDate: "Échéance",
    vatMode: "Régime TVA",
    vatAuto: "19,25 % — TVA normale",
    vatExempt: "0 % — Exonéré",
    vatManual: "Saisie manuelle TVA",
    searchBills: "Rechercher facture, fournisseur…",
    printBill: "Imprimer pièce",
    total: "Total TTC",
    status: "Statut",
    recordBill: "Saisir une facture fournisseur (Journal AC)",
    billNumber: "N° pièce fournisseur (facultatif)",
    description: "Libellé de la dépense",
    netHt: "Montant HT",
    taxTva: "TVA récupérable (4452)",
    autoVat: "Calculer TVA 19,25 %",
    submitBill: "Enregistrer & comptabiliser (AC)",
    billsList: "Factures fournisseurs & Charges d'exploitation",
    allStatuses: "Tous les statuts",
    approveBill: "Approuver (AC)",
    payBill: "Payer",
    payTitle: "Régler la facture fournisseur",
    payBody: "Le règlement débite le compte 4011 et crédite le compte de trésorerie choisi (5211 / 5311 / 5711).",
    tender: "Compte de règlement",
    payRef: "Référence du virement / reçu",
    startRec: "Nouveau rapprochement de trésorerie (Cl. 5)",
    recAccount: "Compte de trésorerie",
    periodLabel: "Période du relevé (ex. 2026-04)",
    stmtEnd: "Solde final du relevé bancaire / MoMo",
    startRecBtn: "Démarrer le rapprochement",
    clearedLines: "Écritures pointées du compte de trésorerie sélectionné",
    clearedSum: "Total des mouvements pointés",
    clearedNetDelta: "Écart relevé vs pointage",
    entry: "Pièce",
    memo: "Libellé",
    movement: "Mouvement net",
    recList: "Rapprochements Banque, Mobile Money & Caisse",
    bookBal: "Solde comptable (Grand Livre)",
    stmtBal: "Solde du relevé",
    diff: "Écart",
    closeRec: "Clôturer le rapprochement",
    closeRecBody: "Confirmer la validation définitive de ce rapprochement de trésorerie ?",
    closeNote: "Explication de l’écart (obligatoire si les soldes diffèrent)",
    saved: "Enregistré.",
  },
} as const;

const EXPENSE_CATEGORIES = [
  {code: "6011", en: "6011 — Medicines & medical consumables", fr: "6011 — Achats de médicaments & réactifs"},
  {code: "6051", en: "6051 — Water, electricity & medical gases", fr: "6051 — Eau, électricité & fluides médicaux"},
  {code: "613", en: "613 — Biomedical maintenance & rent", fr: "613 — Maintenance biomédicale & locations"},
  {code: "627", en: "627 — Bank fees & Mobile Money commissions", fr: "627 — Frais bancaires & commissions MoMo"},
  {code: "661", en: "661 — Medical & nursing staff payroll", fr: "661 — Charges de personnel médical & soignant"},
];

const isoDateOffset = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

export function ExpensesReconciliationScreen() {
  const {lang, digits} = useBilling();
  const flow = useBillingFlow();
  const tx = L[lang];
  const [view, setView] = useState<SubView>("aging");
  const [statusFilter, setStatusFilter] = useState("");
  const [billQuery, setBillQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [savedMsg, setSavedMsg] = useState("");
  const [printedDoc, setPrintedDoc] = useState<PrintedDoc | null>(null);

  // Vendor bill form
  const [vendorName, setVendorName] = useState("");
  const [billNumber, setBillNumber] = useState("");
  const [categoryCode, setCategoryCode] = useState("6011");
  const [billDate, setBillDate] = useState(() => isoDateOffset(0));
  const [dueDate, setDueDate] = useState(() => isoDateOffset(30));
  const [vatMode, setVatMode] = useState<"TVA_1925" | "EXO" | "MANUAL">("TVA_1925");
  const [description, setDescription] = useState("");
  const [netStr, setNetStr] = useState("");
  const [taxStr, setTaxStr] = useState("0");
  const [payDlg, setPayDlg] = useState<Row | null>(null);
  const [payTender, setPayTender] = useState("BANK_TRANSFER");
  const [payRef, setPayRef] = useState("VIR-" + new Date().toISOString().slice(0, 10));

  // Reconciliation form
  // No account is assumed: the first treasury account the hospital set up is chosen once the list arrives.
  const [recAccount, setRecAccount] = useState("");
  const [recPeriod, setRecPeriod] = useState("2026-04");
  const [stmtStr, setStmtStr] = useState("");
  const [clearedIds, setClearedIds] = useState<string[]>([]);
  const [closeDlg, setCloseDlg] = useState<Row | null>(null);
  const [closeNote, setCloseNote] = useState("");

  const aging = useLoad<Row>((s) => call("GET", "ledger/aging", {signal: s}), [savedMsg]);
  const expenses = useLoad<Row>(
    (s) => call("GET", "expenses", {signal: s, query: {status: statusFilter || undefined}}),
    [statusFilter, savedMsg],
  );
  const reconciliations = useLoad<Row>((s) => call("GET", "reconciliations", {signal: s}), [savedMsg]);
  const recJournals = useLoad<Row>(
    (s) => (recAccount ? call<Row>("GET", "ledger/journals", {signal: s, query: {accountCode: recAccount}}) : Promise.resolve({ok: true as const, status: 200, data: [] as unknown as Row})),
    [recAccount, savedMsg],
  );

  // No currency is assumed: the account's own, else the hospital's default currency (M29 facility profile). Empty is refused by the service.
  const facilityProfile = useFacilityProfile();
  const currency = String(aging.data?.currency ?? expenses.data?.currency ?? facilityProfile.values.defaultCurrency ?? "");
  const dec = decimalsFor(digits, currency) ?? 0;
  const netAmt = useAmount(netStr, currency);
  const taxAmt = useAmount(taxStr, currency);
  const stmtAmt = useAmount(stmtStr, currency);

  useEffect(() => {
    if (vatMode === "EXO") {
      setTaxStr("0");
    } else if (vatMode === "TVA_1925") {
      if (netAmt.minor !== null && netAmt.minor > 0) {
        setTaxStr(minorToMajorInput(Math.round((netAmt.minor * 1925) / 10000), dec) || "0");
      } else {
        setTaxStr("0");
      }
    }
  }, [vatMode, netAmt.minor, dec]);

  useEffect(() => {
    setClearedIds([]);
  }, [recAccount]);

  const filteredExpenses = useMemo(() => {
    const all = (expenses.data?.items as Row[]) ?? [];
    const term = billQuery.trim().toLowerCase();
    if (!term) return all;
    return all.filter((e) =>
      `${e.billNumber} ${e.vendorName} ${e.categoryCode} ${e.description}`.toLowerCase().includes(term),
    );
  }, [expenses.data, billQuery]);
  const recAccounts = useMemo(() => (reconciliations.data?.ledgerAccounts as Row[]) ?? [], [reconciliations.data]);
  useEffect(() => {
    if (recAccounts.length > 0 && !recAccounts.some((x) => x.code === recAccount)) setRecAccount(String(recAccounts[0].code));
  }, [recAccounts, recAccount]);

  const recEntries = useMemo<Row[]>(() => {
    // GET ledger/journals answers a plain list (an {items} wrapper is accepted too); each journal's lines are normalised first.
    return journalItems(recJournals.data).map((raw): Row => {
      const je = toJournalEntry(raw);
      return {...je, netMinor: netOnAccount(je, recAccount)} as unknown as Row;
    });
  }, [recJournals.data, recAccount]);

  const clearedTotalMinor = useMemo(() => {
    const set = new Set(clearedIds);
    return recEntries.filter((e) => set.has(e.entryId)).reduce((s, e) => s + e.netMinor, 0);
  }, [recEntries, clearedIds]);

  const bucketLabel = (b: string) => (b === "d0_30" ? tx.b0_30 : b === "d31_60" ? tx.b31_60 : b === "d61_90" ? tx.b61_90 : tx.b90p);

  const runAction = async (path: string, body: unknown, onSuccess?: (data: Row) => void) => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    setSavedMsg("");
    const r = await call<Row>("POST", path, {body});
    setBusy(false);
    if (!r.ok) {
      setFailure(r);
      return;
    }
    setSavedMsg(tx.saved + " (" + showTime(new Date()) + ")");
    onSuccess?.(r.data);
  };

  const printVoucher = async (expenseId: string) => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const r = await call<PrintedDoc>("POST", `print/expenses/${encodeURIComponent(expenseId)}`, {body: {locale: lang}});
    setBusy(false);
    if (!r.ok) {
      setFailure(r);
      return;
    }
    setPrintedDoc(r.data);
  };

  const patSum = aging.data?.patientSummary ?? ({} as Row);
  const insSum = aging.data?.insurerSummary ?? ({} as Row);
  const apSum = aging.data?.payableSummary ?? ({} as Row);

  return (
    <div className={styles.stack}>
      <div className={styles.cxTabs} role="tablist" aria-label={tx.subAging}>
        <button type="button" role="tab" aria-selected={view === "aging"} onClick={() => setView("aging")}>
          <Clock aria-hidden="true" />
          {tx.subAging}
        </button>
        <button type="button" role="tab" aria-selected={view === "expenses"} onClick={() => setView("expenses")}>
          <Receipt aria-hidden="true" />
          {tx.subExpenses}
        </button>
        <button type="button" role="tab" aria-selected={view === "reconciliation"} onClick={() => setView("reconciliation")}>
          <Landmark aria-hidden="true" />
          {tx.subReconcile}
        </button>
      </div>

      {view !== "aging" && <p className={styles.cxHead}>{view === "expenses" ? tx.headExpenses : tx.headReconcile}</p>}
      {savedMsg && <p role="status" className={styles.notice}>{savedMsg}</p>}
      {failure && <FailureView failure={failure} />}
      <PrintPreview doc={printedDoc} title={tx.printBill} onClose={() => setPrintedDoc(null)} />

      {view === "aging" && (
        <>
          {aging.loading && !aging.data ? (
            <Loading />
          ) : aging.failure ? (
            <FailureView failure={aging.failure} onRetry={aging.reload} />
          ) : (
            <>
              <div className={`${styles.kpiRow} ${drawn.kpis}`}>
                <div className={`${styles.kpiCard} ${drawn.kpi}`}>
                  <span className={drawn.kpiIcon}><Receipt aria-hidden="true" /></span>
                  <div>
                  <span className={styles.kpiLabel}>{tx.patientAr}</span>
                  <span className={styles.kpiValue}><Money minor={patSum.total ?? 0} currency={currency} /></span>
                  <span className={styles.kpiHint}>
                    {tx.b0_30}: <Money minor={patSum.d0_30 ?? 0} currency={currency} /> · {tx.b31_60}: <Money minor={patSum.d31_60 ?? 0} currency={currency} /> · {tx.b61_90}: <Money minor={patSum.d61_90 ?? 0} currency={currency} />
                  </span>
                  </div>
                </div>
                <div className={`${styles.kpiCard} ${drawn.kpi}`}>
                  <span className={drawn.kpiIcon}><Landmark aria-hidden="true" /></span>
                  <div>
                  <span className={styles.kpiLabel}>{tx.insurerAr}</span>
                  <span className={styles.kpiValue}><Money minor={insSum.total ?? 0} currency={currency} /></span>
                  <span className={styles.kpiHint}>
                    {tx.b0_30}: <Money minor={insSum.d0_30 ?? 0} currency={currency} /> · {tx.b31_60}: <Money minor={insSum.d31_60 ?? 0} currency={currency} /> · {tx.b61_90}: <Money minor={insSum.d61_90 ?? 0} currency={currency} />
                  </span>
                  </div>
                </div>
                <div className={`${styles.kpiCard} ${drawn.kpi} ${drawn.warn}`}>
                  <span className={drawn.kpiIcon}><Clock aria-hidden="true" /></span>
                  <div>
                  <span className={styles.kpiLabel}>{tx.vendorAp}</span>
                  <span className={styles.kpiValue}><Money minor={apSum.total ?? 0} currency={currency} /></span>
                  <span className={styles.kpiHint}>
                    {tx.b0_30}: <Money minor={apSum.d0_30 ?? 0} currency={currency} /> · {tx.b31_60}: <Money minor={apSum.d31_60 ?? 0} currency={currency} /> · {tx.b90p}: <Money minor={apSum.d90p ?? 0} currency={currency} />
                  </span>
                  </div>
                </div>
              </div>

              <section className={styles.panel} aria-labelledby="ar-aging-t">
                <h2 id="ar-aging-t">{tx.arTable}</h2>
                {((aging.data?.receivableRows as Row[]) ?? []).length === 0 ? (
                  <Empty />
                ) : (
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th scope="col">{tx.invoice}</th>
                          <th scope="col">{tx.patient}</th>
                          <th scope="col">{tx.issued}</th>
                          <th scope="col">{tx.bucket}</th>
                          <th scope="col" className={styles.num}>{tx.patientDue}</th>
                          <th scope="col" className={styles.num}>{tx.insurerDue}</th>
                          <th scope="col">{tx.status}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {((aging.data?.receivableRows as Row[]) ?? []).map((r) => (
                          <tr key={r.invoiceId}>
                            <td><strong>{r.invoiceNumber}</strong></td>
                            <td>{r.patientName}</td>
                            <td><When value={r.issuedAt} /></td>
                            <td><span className={`${styles.badge} ${r.bucket === "d0_30" ? styles.info : styles.warn}`}>{bucketLabel(r.bucket)}</span></td>
                            <td className={styles.num}><Money minor={r.patientDueMinor} currency={r.currency} /></td>
                            <td className={styles.num}><Money minor={r.insurerDueMinor} currency={r.currency} /></td>
                            <td>
                              {r.patientDueMinor > 0 && (
                                <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => flow.go("S04", {invoiceId: r.invoiceId})}>
                                  <ArrowRight aria-hidden="true" />
                                  {tx.takePayment}
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className={styles.panel} aria-labelledby="ap-aging-t">
                <h2 id="ap-aging-t">{tx.apTable}</h2>
                {((aging.data?.payableRows as Row[]) ?? []).length === 0 ? (
                  <Empty />
                ) : (
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th scope="col">{tx.billNo}</th>
                          <th scope="col">{tx.vendor}</th>
                          <th scope="col">{tx.category}</th>
                          <th scope="col">{tx.dueDate}</th>
                          <th scope="col">{tx.bucket}</th>
                          <th scope="col" className={styles.num}>{tx.total}</th>
                          <th scope="col">{tx.status}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {((aging.data?.payableRows as Row[]) ?? []).map((r) => (
                          <tr key={r.expenseId}>
                            <td><strong>{r.billNumber}</strong></td>
                            <td>{r.vendorName}</td>
                            <td>{r.categoryCode}</td>
                            <td><When value={r.dueDate} /></td>
                            <td><span className={`${styles.badge} ${r.bucket === "d0_30" ? styles.info : styles.warn}`}>{bucketLabel(r.bucket)}</span></td>
                            <td className={styles.num}><Money minor={r.totalMinor} currency={r.currency} /></td>
                            <td><Badge status={r.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}

      {view === "expenses" && (
        <>
          <section className={styles.panel} aria-labelledby="exp-new-t">
            <h2 id="exp-new-t">{tx.recordBill}</h2>
            <form
              className={styles.grid}
              onSubmit={(e) => {
                e.preventDefault();
                if (!vendorName.trim() || netAmt.minor === null || netAmt.minor <= 0 || taxAmt.minor === null || taxAmt.minor < 0) return;
                void runAction(
                  "expenses",
                  {
                    vendorName: vendorName.trim(),
                    billNumber: billNumber.trim() || undefined,
                    categoryCode,
                    billDate: billDate ? `${billDate}T08:00:00Z` : undefined,
                    dueDate: dueDate ? `${dueDate}T17:00:00Z` : undefined,
                    description: description.trim() || vendorName.trim(),
                    netMinor: netAmt.minor,
                    taxMinor: taxAmt.minor,
                    currency,
                  },
                  () => {
                    setVendorName("");
                    setBillNumber("");
                    setDescription("");
                    setNetStr("");
                    setTaxStr("0");
                  },
                );
              }}
            >
              <Field id="exp-vendor" label={tx.vendor}>
                <input id="exp-vendor" className={styles.input} value={vendorName} onChange={(e) => setVendorName(e.target.value)} required />
              </Field>
              <Field id="exp-billno" label={tx.billNumber}>
                <input id="exp-billno" className={styles.input} value={billNumber} onChange={(e) => setBillNumber(e.target.value)} />
              </Field>
              <Field id="exp-cat" label={tx.category}>
                <select id="exp-cat" className={styles.input} value={categoryCode} onChange={(e) => setCategoryCode(e.target.value)}>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c.code} value={c.code}>{c[lang]}</option>
                  ))}
                </select>
              </Field>
              <Field id="exp-bdate" label={tx.billDate}>
                <input id="exp-bdate" type="date" className={styles.input} value={billDate} onChange={(e) => setBillDate(e.target.value)} required />
              </Field>
              <Field id="exp-ddate" label={tx.dueDate}>
                <input id="exp-ddate" type="date" className={styles.input} value={dueDate} onChange={(e) => setDueDate(e.target.value)} required />
              </Field>
              <Field id="exp-desc" label={tx.description}>
                <input id="exp-desc" className={styles.input} value={description} onChange={(e) => setDescription(e.target.value)} required />
              </Field>
              <AmountField id="exp-net" label={`${tx.netHt} (${currency})`} value={netStr} onChange={setNetStr} amount={netAmt} />
              <Field id="exp-vatmode" label={tx.vatMode}>
                <select id="exp-vatmode" className={styles.input} value={vatMode} onChange={(e) => setVatMode(e.target.value as "TVA_1925" | "EXO" | "MANUAL")}>
                  <option value="TVA_1925">{tx.vatAuto}</option>
                  <option value="EXO">{tx.vatExempt}</option>
                  <option value="MANUAL">{tx.vatManual}</option>
                </select>
              </Field>
              <div className={styles.stack}>
                <AmountField id="exp-tax" label={`${tx.taxTva} (${currency})`} value={taxStr} onChange={(v) => {setVatMode("MANUAL"); setTaxStr(v);}} amount={taxAmt} />
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSecondary}`}
                  disabled={netAmt.minor === null || netAmt.minor <= 0}
                  onClick={() => {
                    if (netAmt.minor && netAmt.minor > 0) {
                      setVatMode("TVA_1925");
                      setTaxStr(minorToMajorInput(Math.round((netAmt.minor * 1925) / 10000), dec) || "0");
                    }
                  }}
                >
                  {tx.autoVat}
                </button>
              </div>
              <div className={styles.row}>
                <button
                  type="submit"
                  className={styles.btn}
                  disabled={busy || !vendorName.trim() || !description.trim() || netAmt.minor === null || netAmt.minor <= 0 || taxAmt.minor === null}
                >
                  <Plus aria-hidden="true" />
                  {tx.submitBill}
                </button>
              </div>
            </form>
          </section>

          <section className={styles.panel} aria-labelledby="exp-list-t">
            <div className={styles.toolbar}>
              <h2 id="exp-list-t">{tx.billsList}</h2>
              <div className={styles.row}>
                <div className={styles.searchInput}>
                  <Field id="exp-q" label={tx.searchBills}>
                    <input id="exp-q" type="search" className={styles.input} value={billQuery} onChange={(e) => setBillQuery(e.target.value)} placeholder={tx.searchBills} />
                  </Field>
                </div>
                <Field id="exp-st" label={tx.status}>
                  <select id="exp-st" className={styles.input} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                    <option value="">{tx.allStatuses}</option>
                    <option value="DRAFT">DRAFT</option>
                    <option value="APPROVED">APPROVED</option>
                    <option value="PAID">PAID</option>
                  </select>
                </Field>
              </div>
            </div>
            {expenses.loading && !expenses.data ? (
              <Loading />
            ) : expenses.failure ? (
              <FailureView failure={expenses.failure} onRetry={expenses.reload} />
            ) : filteredExpenses.length === 0 ? (
              <Empty />
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">{tx.billNo}</th>
                      <th scope="col">{tx.vendor}</th>
                      <th scope="col">{tx.category}</th>
                      <th scope="col">{tx.description}</th>
                      <th scope="col">{tx.dueDate}</th>
                      <th scope="col" className={styles.num}>{tx.total}</th>
                      <th scope="col">{tx.status}</th>
                      <th scope="col">{tx.payBill}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExpenses.map((e) => (
                      <tr key={e.expenseId}>
                        <td><strong>{e.billNumber}</strong></td>
                        <td>{e.vendorName}</td>
                        <td>{e.categoryCode}</td>
                        <td>{e.description}</td>
                        <td><When value={e.dueDate} /></td>
                        <td className={styles.num}><Money minor={e.totalMinor} currency={e.currency} /></td>
                        <td><Badge status={e.status} /></td>
                        <td>
                          <div className={styles.row}>
                            {e.status === "DRAFT" && (
                              <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={busy} onClick={() => void runAction(`expenses/${e.expenseId}/approve`, {})}>
                                <Check aria-hidden="true" />
                                {tx.approveBill}
                              </button>
                            )}
                            {e.status === "APPROVED" && (
                              <button type="button" className={styles.btn} disabled={busy} onClick={() => setPayDlg(e)}>
                                <CreditCard aria-hidden="true" />
                                {tx.payBill}
                              </button>
                            )}
                            {e.status === "PAID" && <span className={styles.hint}>{e.paidTenderCode}</span>}
                            <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={busy} onClick={() => void printVoucher(e.expenseId)}>
                              <Printer aria-hidden="true" />
                              {tx.printBill}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {view === "reconciliation" && (
        <>
          <section className={styles.panel} aria-labelledby="rec-new-t">
            <h2 id="rec-new-t">{tx.startRec}</h2>
            <form
              className={styles.grid}
              onSubmit={(e) => {
                e.preventDefault();
                if (!recAccount || stmtAmt.minor === null) return;
                void runAction(
                  "reconciliations",
                  {
                    accountCode: recAccount,
                    periodLabel: recPeriod.trim() || "2026-04",
                    statementEndingMinor: stmtAmt.minor,
                    clearedEntryIds: clearedIds,
                  },
                  () => setStmtStr(""),
                );
              }}
            >
              <Field id="rec-acc" label={tx.recAccount}>
                <select id="rec-acc" className={styles.input} value={recAccount} onChange={(e) => setRecAccount(e.target.value)}>
                  {recAccounts.map((a) => (
                    <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
                  ))}
                </select>
              </Field>
              <Field id="rec-per" label={tx.periodLabel}>
                <input id="rec-per" className={styles.input} value={recPeriod} onChange={(e) => setRecPeriod(e.target.value)} required />
              </Field>
              <AmountField id="rec-bal" label={`${tx.stmtEnd} (${currency})`} value={stmtStr} onChange={setStmtStr} amount={stmtAmt} />
              <div className={styles.row}>
                <button type="submit" className={styles.btn} disabled={busy || !recAccount || stmtAmt.minor === null}>
                  <Plus aria-hidden="true" />
                  {tx.startRecBtn}
                </button>
              </div>
            </form>

            <div className={styles.subCard}>
              <div className={styles.toolbar}>
                <strong>{tx.clearedLines} ({recAccount})</strong>
                <div className={styles.row}>
                  <span className={`${styles.badge} ${styles.info}`}>
                    {tx.clearedSum}: <Money minor={clearedTotalMinor} currency={currency} />
                  </span>
                  {stmtAmt.minor !== null && (
                    <span className={`${styles.badge} ${stmtAmt.minor - clearedTotalMinor === 0 ? styles.ok : styles.warn}`}>
                      {tx.clearedNetDelta}: <Money minor={stmtAmt.minor - clearedTotalMinor} currency={currency} />
                    </span>
                  )}
                </div>
              </div>
              {recEntries.length === 0 ? (
                <Empty />
              ) : (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th scope="col">{tx.entry}</th>
                        <th scope="col">{tx.memo}</th>
                        <th scope="col">{tx.issued}</th>
                        <th scope="col" className={styles.num}>{tx.movement}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recEntries.map((je) => {
                        const checked = clearedIds.includes(je.entryId);
                        return (
                          <tr key={je.entryId}>
                            <td>
                              <label className={styles.row}>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(ev) =>
                                    setClearedIds((prev) =>
                                      ev.target.checked ? [...prev, je.entryId] : prev.filter((id) => id !== je.entryId),
                                    )
                                  }
                                />
                                <strong>{je.entryNumber}</strong>
                              </label>
                            </td>
                            <td>{je.label}</td>
                            <td><When value={je.postedAt} /></td>
                            <td className={styles.num}><Money minor={je.netMinor} currency={je.currency || currency} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="rec-list-t">
            <h2 id="rec-list-t">{tx.recList}</h2>
            {reconciliations.loading && !reconciliations.data ? (
              <Loading />
            ) : reconciliations.failure ? (
              <FailureView failure={reconciliations.failure} onRetry={reconciliations.reload} />
            ) : ((reconciliations.data?.items as Row[]) ?? []).length === 0 ? (
              <Empty />
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">{tx.recAccount}</th>
                      <th scope="col">{tx.periodLabel}</th>
                      <th scope="col" className={styles.num}>{tx.bookBal}</th>
                      <th scope="col" className={styles.num}>{tx.stmtBal}</th>
                      <th scope="col" className={styles.num}>{tx.diff}</th>
                      <th scope="col">{tx.status}</th>
                      <th scope="col">{tx.closeRec}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {((reconciliations.data?.items as Row[]) ?? []).map((r) => (
                      <tr key={r.reconciliationId}>
                        <td><strong>{r.accountCode}</strong> · {r.accountName}</td>
                        <td>{r.periodLabel}</td>
                        <td className={styles.num}><Money minor={r.bookBalanceMinor} currency={currency} /></td>
                        <td className={styles.num}><Money minor={r.statementEndingMinor} currency={currency} /></td>
                        <td className={styles.num}>
                          <span className={r.differenceMinor === 0 ? styles.ok : styles.bad}>
                            <Money minor={r.differenceMinor} currency={currency} />
                          </span>
                        </td>
                        <td><Badge status={r.status} /></td>
                        <td>
                          {r.status === "OPEN" ? (
                            <button type="button" className={styles.btn} disabled={busy} onClick={() => setCloseDlg(r)}>
                              <Check aria-hidden="true" />
                              {tx.closeRec}
                            </button>
                          ) : (
                            <When value={r.closedAt} />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <Confirm
        open={!!payDlg}
        title={tx.payTitle}
        body={tx.payBody}
        confirmLabel={tx.payBill}
        busy={busy}
        disabled={payRef.trim() === ""}
        onCancel={() => setPayDlg(null)}
        onConfirm={() => {
          if (!payDlg) return;
          void runAction(`expenses/${payDlg.expenseId}/pay`, {tenderCode: payTender, paymentRef: payRef.trim()}, () => setPayDlg(null));
        }}
      >
        <div className={styles.grid}>
          <Field id="pay-tnd" label={tx.tender}>
            <select id="pay-tnd" className={styles.input} value={payTender} onChange={(e) => setPayTender(e.target.value)}>
              <option value="BANK_TRANSFER">5211 — Banque BICEC (Virement)</option>
              <option value="MOBILE_MONEY">5311 — Mobile Money</option>
              <option value="CASH">5711 — Caisse centrale</option>
            </select>
          </Field>
          <Field id="pay-ref" label={tx.payRef}>
            <input id="pay-ref" className={styles.input} value={payRef} onChange={(e) => setPayRef(e.target.value)} required />
          </Field>
        </div>
      </Confirm>

      <Confirm
        open={!!closeDlg}
        title={tx.closeRec}
        body={tx.closeRecBody}
        confirmLabel={tx.closeRec}
        busy={busy}
        disabled={Number(closeDlg?.differenceMinor ?? 0) !== 0 && closeNote.trim() === ""}
        onCancel={() => { setCloseDlg(null); setCloseNote(""); }}
        onConfirm={() => {
          if (!closeDlg) return;
          const note = closeNote.trim();
          void runAction(`reconciliations/${closeDlg.reconciliationId}/close`, note ? {note} : {}, () => { setCloseDlg(null); setCloseNote(""); });
        }}
      >
        <Field id="rec-close-note" label={tx.closeNote}>
          <textarea id="rec-close-note" className={styles.input} rows={3} maxLength={500} value={closeNote} onChange={(e) => setCloseNote(e.target.value)} />
        </Field>
      </Confirm>
    </div>
  );
}

