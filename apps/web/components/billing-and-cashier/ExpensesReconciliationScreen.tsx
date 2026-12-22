"use client";
import {DateInput} from "../ui/DateInput";
import {ArrowRight,Check,Clock,CreditCard,Plus,Printer} from "lucide-react";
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
import drawn from "./drawn-classes";
import {DBars,DCard,DGrid,DList,DShortcuts,StatePill,useMinor,type Point} from "./DrawnKit";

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
    oweByAge: "What patients and insurers owe, by age",
    who: "Who",
    collect: "Collect",
    ageDetail: "Detail: each open invoice and unpaid bill",
    actions: "Actions",
    st: {DRAFT: "Draft", APPROVED: "Approved", PAID: "Paid"},
    bySupplier: "Bills by supplier",
    byState: "Bills by state",
    amountWord: "Amount",
    numberWord: "Number",
    newBill: "New bill",
    newRec: "New",
    closeForm: "Close the form",
    bookByAccount: "Book balance by account",
    latestPeriod: "Latest period",
    recByState: "Reconciliations",
    recSt: {OPEN: "Open", CLOSED: "Closed"},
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
    oweByAge: "Ce que doivent les patients et les assureurs, par ancienneté",
    who: "Qui",
    collect: "Encaisser",
    ageDetail: "Détail : chaque facture ouverte et chaque facture fournisseur impayée",
    actions: "Actions",
    st: {DRAFT: "Brouillon", APPROVED: "Approuvée", PAID: "Payée"},
    bySupplier: "Factures par fournisseur",
    byState: "Factures par état",
    amountWord: "Montant",
    numberWord: "Nombre",
    newBill: "Nouvelle facture",
    newRec: "Nouveau",
    closeForm: "Fermer le formulaire",
    bookByAccount: "Solde comptable par compte",
    latestPeriod: "Dernière période",
    recByState: "Rapprochements",
    recSt: {OPEN: "Ouvert", CLOSED: "Clôturé"},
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
  const {lang, digits, currencyName: currencyNameOf} = useBilling();
  const flow = useBillingFlow();
  const tx = L[lang];
  const [view, setView] = useState<SubView>("aging");
  // The drawn sidebar opens this page as Expenses (?tab=expenses) or as Bank reconciliation (?tab=expenses&view=reconciliation):
  // the address picks the sub-view, on arrival and when either menu item is followed while the page is open.
  useEffect(() => {
    const pick = (href: string) => {
      const u = new URL(href, window.location.origin);
      const v = u.searchParams.get("view");
      if (v === "aging" || v === "expenses" || v === "reconciliation") setView(v);
      else if (u.searchParams.get("tab") === "expenses") setView("aging");
    };
    pick(window.location.href);
    const onIntent = (event: Event) => {
      const href = (event as CustomEvent<string>).detail;
      if (typeof href === "string") pick(href);
    };
    const onLocation = () => pick(window.location.href);
    window.addEventListener("medicuria:navigation-intent", onIntent);
    window.addEventListener("popstate", onLocation);
    return () => {
      window.removeEventListener("medicuria:navigation-intent", onIntent);
      window.removeEventListener("popstate", onLocation);
    };
  }, []);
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
  // The drawn page opens on its list; the forms open from "New bill" and "New".
  const [newBill, setNewBill] = useState(false);
  const [newRec, setNewRec] = useState(false);
  const [recQuery, setRecQuery] = useState("");

  const aging = useLoad<Row>((s) => call("GET", "ledger/aging", {signal: s}), [savedMsg]);
  const expenses = useLoad<Row>(
    // Every bill is read once; the state chips filter on the page so each chip shows its count.
    (s) => call("GET", "expenses", {signal: s}),
    [savedMsg],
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
  // Labels show the hospital's display name for the currency (M19 currency_display_names), never a typed code.
  const currencyName = currencyNameOf(currency);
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
    const all = ((expenses.data?.items as Row[]) ?? []).filter((e) => !statusFilter || e.status === statusFilter);
    const term = billQuery.trim().toLowerCase();
    if (!term) return all;
    return all.filter((e) =>
      `${e.billNumber} ${e.vendorName} ${e.categoryCode} ${e.description}`.toLowerCase().includes(term),
    );
  }, [expenses.data, billQuery, statusFilter]);
  const allBills = useMemo(() => (expenses.data?.items as Row[]) ?? [], [expenses.data]);
  const recItems = useMemo(() => (reconciliations.data?.items as Row[]) ?? [], [reconciliations.data]);
  const recShown = useMemo(() => {
    const term = recQuery.trim().toLowerCase();
    return term ? recItems.filter((r) => `${r.accountCode} ${r.accountName} ${r.periodLabel}`.toLowerCase().includes(term)) : recItems;
  }, [recItems, recQuery]);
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

  // Charts: sums per name, largest first; amounts in one currency only.
  const groupSum = (list: Row[], key: (r: Row) => string, val: (r: Row) => number): Point[] =>
    [...list.reduce((m, r) => m.set(key(r), (m.get(key(r)) ?? 0) + (val(r) || 0)), new Map<string, number>())].filter((x) => x[1]).sort((a, b) => b[1] - a[1]);
  const minorText = useMinor();
  // Book balance of each account at its latest reconciliation (the list is newest first).
  const latestBook: Point[] = [...recItems.reduce((m, r) => (m.has(String(r.accountCode)) ? m : m.set(String(r.accountCode), [String(r.accountName || r.accountCode), Number(r.bookBalanceMinor) || 0] as Point)), new Map<string, Point>()).values()];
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
      {/* Expenses and Bank reconciliation are separate pages of the drawn menu (?tab=expenses, ?tab=expenses&view=reconciliation): no sub-view strip. */}

      {savedMsg && <p role="status" className={styles.notice}>{savedMsg}</p>}
      {failure && <FailureView failure={failure} />}
      <PrintPreview doc={printedDoc} title={tx.printBill} onClose={() => setPrintedDoc(null)} />

      {view !== "reconciliation" && (
        <>
          <DShortcuts items={[{key: "new", label: newBill ? tx.closeForm : tx.newBill, onClick: () => setNewBill(v => !v)}]} />
          {aging.loading && !aging.data ? (
            <Loading />
          ) : aging.failure ? (
            <FailureView failure={aging.failure} onRetry={aging.reload} />
          ) : (
              <ul className={drawn.kpis} aria-label={tx.vendorAp}>
                {([["d0_30", tx.b0_30, ""], ["d31_60", tx.b31_60, "warn"], ["d61_90", tx.b61_90, "warn"], ["d90p", tx.b90p, "urg"]] as const).map(([k, label, tone]) => (
                  <li key={k} className={drawn.kpi + (tone ? " " + drawn[tone] : "")}>
                    <span className={drawn.kpiIcon} aria-hidden="true"><Clock /></span>
                    <div><small className={drawn.small}>{label}</small><b className={drawn.kpiValue}><Money minor={Number(apSum[k] ?? 0)} currency={currency} /></b></div>
                  </li>
                ))}
              </ul>
          )}
          {newBill && (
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
                  <DateInput id="exp-bdate" type="date" className={styles.input} value={billDate} onChange={(e) => setBillDate(e.target.value)} required />
                </Field>
                <Field id="exp-ddate" label={tx.dueDate}>
                  <DateInput id="exp-ddate" type="date" className={styles.input} value={dueDate} onChange={(e) => setDueDate(e.target.value)} required />
                </Field>
                <Field id="exp-desc" label={tx.description}>
                  <input id="exp-desc" className={styles.input} value={description} onChange={(e) => setDescription(e.target.value)} required />
                </Field>
                <AmountField id="exp-net" label={`${tx.netHt} (${currencyName})`} value={netStr} onChange={setNetStr} amount={netAmt} />
                <Field id="exp-vatmode" label={tx.vatMode}>
                  <select id="exp-vatmode" className={styles.input} value={vatMode} onChange={(e) => setVatMode(e.target.value as "TVA_1925" | "EXO" | "MANUAL")}>
                    <option value="TVA_1925">{tx.vatAuto}</option>
                    <option value="EXO">{tx.vatExempt}</option>
                    <option value="MANUAL">{tx.vatManual}</option>
                  </select>
                </Field>
                <div className={styles.stack}>
                  <AmountField id="exp-tax" label={`${tx.taxTva} (${currencyName})`} value={taxStr} onChange={(v) => {setVatMode("MANUAL"); setTaxStr(v);}} amount={taxAmt} />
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
          )}
          <DList id="bills" label={tx.billsList} query={billQuery} onQuery={setBillQuery} shown={filteredExpenses.length} total={allBills.length}
            chips={[{key: "", label: tx.allStatuses, count: allBills.length}, ...(["DRAFT", "APPROVED", "PAID"] as const).map(k => ({key: k, label: tx.st[k], count: allBills.filter(b => b.status === k).length}))]}
            chip={statusFilter} onChip={setStatusFilter}>
            {expenses.loading && !expenses.data ? (
              <Loading />
            ) : expenses.failure ? (
              <FailureView failure={expenses.failure} onRetry={expenses.reload} />
            ) : filteredExpenses.length === 0 ? (
              <Empty />
            ) : (
              <div className="list-rows-wrap">
                <table className="list-rows">
                  <caption className="visually-hidden">{tx.billsList}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{tx.billNo}</th>
                      <th scope="col">{tx.vendor}</th>
                      <th scope="col">{tx.dueDate}</th>
                      <th scope="col" className={styles.num}>{tx.total}</th>
                      <th scope="col">{tx.status}</th>
                      <th scope="col">{tx.actions}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExpenses.map((e) => (
                      <tr key={e.expenseId}>
                        <td data-primary><b>{e.billNumber}</b><small className={drawn.small}>{e.categoryCode} · {e.description}</small></td>
                        <td>{e.vendorName}</td>
                        <td><When value={e.dueDate} /></td>
                        <td className={styles.num}><Money minor={e.totalMinor} currency={e.currency} /></td>
                        <td><StatePill text={tx.st[e.status as "DRAFT"] ?? e.status} tone={e.status === "PAID" ? "ok" : "warn"} /></td>
                        <td data-action>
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
          </DList>
          {aging.data && (
            <DCard id="ar-age" title={tx.oweByAge}>
              <div className="list-rows-wrap"><table className="list-rows">
                <caption className="visually-hidden">{tx.oweByAge}</caption>
                <thead><tr><th scope="col">{tx.who}</th><th scope="col" className={styles.num}>{tx.b0_30}</th><th scope="col" className={styles.num}>{tx.b31_60}</th><th scope="col" className={styles.num}>{tx.b61_90}</th><th scope="col" className={styles.num}>{tx.b90p}</th><th scope="col">{tx.collect}</th></tr></thead>
                <tbody>{([[tx.patientAr, patSum, "S01"], [tx.insurerAr, insSum, ""]] as const).map(([who, sum, to]) => (
                  <tr key={who}>
                    <td data-primary><b>{who}</b></td>
                    {(["d0_30", "d31_60", "d61_90", "d90p"] as const).map(k => <td key={k} className={styles.num}><Money minor={Number(sum[k] ?? 0)} currency={currency} /></td>)}
                    <td data-action>{to === "S01" ? <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => flow.go("S01")}><ArrowRight aria-hidden="true" />{tx.takePayment}</button> : null}</td>
                  </tr>))}</tbody>
              </table></div>
              <details className={drawn.more}><summary>{tx.ageDetail}</summary>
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
              </details>
            </DCard>
          )}
          {allBills.length > 0 && (
            <DGrid>
              <DCard id="bills-supplier" title={tx.bySupplier} sub={tx.amountWord}><DBars list={groupSum(allBills.filter(b => b.currency === currency), b => String(b.vendorName), b => Number(b.totalMinor))} show={v => minorText(v, currency)} /></DCard>
              <DCard id="bills-state" title={tx.byState} sub={tx.numberWord}><DBars list={groupSum(allBills, b => tx.st[b.status as "DRAFT"] ?? String(b.status), () => 1)} show={v => String(v)} /></DCard>
            </DGrid>
          )}
        </>
      )}

      {view === "reconciliation" && (
        <>
          <DShortcuts items={[{key: "new", label: newRec ? tx.closeForm : tx.newRec, onClick: () => setNewRec(v => !v)}]} />
          {newRec && (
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
                <AmountField id="rec-bal" label={`${tx.stmtEnd} (${currencyName})`} value={stmtStr} onChange={setStmtStr} amount={stmtAmt} />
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
          )}
          <DList id="reconciliations" label={tx.recList} query={recQuery} onQuery={setRecQuery} shown={recShown.length} total={recItems.length}>
            {reconciliations.loading && !reconciliations.data ? (
              <Loading />
            ) : reconciliations.failure ? (
              <FailureView failure={reconciliations.failure} onRetry={reconciliations.reload} />
            ) : recShown.length === 0 ? (
              <Empty />
            ) : (
              <div className="list-rows-wrap">
                <table className="list-rows">
                  <caption className="visually-hidden">{tx.recList}</caption>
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
                    {recShown.map((r) => (
                      <tr key={r.reconciliationId}>
                        <td data-primary><b>{r.accountCode}</b><small className={drawn.small}>{r.accountName}</small></td>
                        <td>{r.periodLabel}</td>
                        <td className={styles.num}><Money minor={r.bookBalanceMinor} currency={currency} /></td>
                        <td className={styles.num}><Money minor={r.statementEndingMinor} currency={currency} /></td>
                        <td className={styles.num}>
                          <span className={r.differenceMinor === 0 ? styles.ok : styles.bad}>
                            <Money minor={r.differenceMinor} currency={currency} />
                          </span>
                        </td>
                        <td><StatePill text={tx.recSt[r.status as "OPEN"] ?? r.status} tone={r.status === "OPEN" ? "warn" : "ok"} /></td>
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
          </DList>
          {recItems.length > 0 && (
            <DGrid>
              <DCard id="rec-book" title={tx.bookByAccount} sub={tx.latestPeriod}><DBars list={latestBook} show={v => minorText(v, currency)} /></DCard>
              <DCard id="rec-state" title={tx.recByState} sub={tx.numberWord}><DBars list={groupSum(recItems, r => tx.recSt[r.status as "OPEN"] ?? String(r.status), () => 1)} show={v => String(v)} /></DCard>
            </DGrid>
          )}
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

