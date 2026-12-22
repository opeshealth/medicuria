"use client";
import {DateInput} from "../ui/DateInput";
import {BookOpen,BookText,CalendarCheck,CheckCircle2,Download,FileSpreadsheet,ListTree,Plus,Printer,Scale,Trash2,Users,Wallet} from "lucide-react";
import {useMemo,useState} from "react";
import {call} from "../../lib/billing-and-cashier/client";
import type {Failure} from "../../lib/billing-and-cashier/client";
import {formatMinor,parseMajor} from "../../lib/billing-and-cashier/format";
import {decimalsFor} from "../../lib/billing-and-cashier/amount";
import {PrintPreview} from "./PrintPreview";
import type {PrintedDoc} from "./PrintPreview";
import {Badge,Empty,FailureView,Field,Loading,Money,styles,useBilling,useLoad,When} from "./ui";
import {journalItems,toJournalEntry} from "../../lib/billing-and-cashier/journal";
import {DBars,DCard,DGrid,useMinor,type Point} from "./DrawnKit";

/** A row as the billing service returns it: the fields this screen reads, by name. Any other field stays unknown until it is checked. */
type Row={
  [key:string]:unknown;
  account:string;accountCode:string;accountName:string;accountType:string;code:string;currency:string;entryId:string;entryNumber:string;
  journalCode:string;journalId:string;kind:string;label:string;name:string;normalSide:string;postedAt:string;reference:string;
  sourceType:string;status:string;syscohadaClass:string;
  amountMinor:number;bankMinor:number;cashOnHandMinor:number;closeC:number;closeCreditMinor:number;closeD:number;closeDebitMinor:number;creditMinor:number;
  debitMinor:number;mobileMoneyMinor:number;netIncomeMinor:number;openC:number;openCreditMinor:number;openD:number;openDebitMinor:number;perC:number;
  perD:number;periodCreditMinor:number;periodDebitMinor:number;totalActifMinor:number;totalExpenseMinor:number;totalPassifMinor:number;totalRevenueMinor:number;tvaCollectedMinor:number;
  tvaDeductibleMinor:number;tvaNetPayableMinor:number;
  balanceSheet:Row;incomeStatement:Row;treasury:Row;vatSummary:Row;
  assets:Row[];expenses:Row[];liabilitiesAndEquity:Row[];lines:Row[];revenues:Row[];
};
type SubView = "gl" | "trial" | "journals" | "coa" | "aux" | "cash" | "months" | "statements";
/** The ledger pages in the order of the owner’s drawing (FINAL-cashier.html, Ledger). */
const SUB_VIEWS: SubView[] = ["gl", "trial", "journals", "coa", "aux", "cash", "months", "statements"];
const SUB_ICON: Record<SubView, typeof BookOpen> = {gl: BookText, trial: FileSpreadsheet, journals: BookOpen, coa: ListTree, aux: Users, cash: Wallet, months: CalendarCheck, statements: Scale};

const L = {
  en: {
    balancesByAccount: "Balances by account", moneyHeld: "Money held", largestBalances: "Largest balances", class5: "Cash, bank and mobile money (class 5)",
    tabGl: "General ledger", tabTrial: "Trial balance", tabJournals: "Journals", tabCoa: "Chart of accounts", tabAux: "Patients, insurers, suppliers", tabCash: "Cash & transfers", tabMonths: "Months", tabStatements: "Statements",
    ledgerHead: "SYSCOHADA books. Entries are never edited: a mistake is reversed.",
    soonGl: "Not available yet: the account ledger (brought forward, every movement and the running balance of one account) needs opening balances and an account ledger read. To be built.",
    soonAux: "Not available yet: the patients, insurers and suppliers sub-ledgers and the aged balance. To be built.",
    soonCash: "Not available yet: moving money from the drawer to the safe and the bank, and the cash book, count sheet, deposit slip and petty cash voucher. To be built.",
    soonMonths: "Not available yet: locking a month, year-end closing and the tax return file (DSF). To be built.",
    soonReverse: "Reversing a posted entry is to be built. Entries are never edited.",
    removeLine: "Remove line",
    subStatements: "Financial Statements",
    subTrial: "Trial Balance (6-Col)",
    subJournals: "Journals & OD Entry",
    subCoa: "SYSCOHADA Chart (Cl. 1–7)",
    cashOnHand: "Cash on hand (5711)",
    bankBalance: "Bank BICEC (5211)",
    momoBalance: "Mobile Money (5311)",
    totalTreasury: "Total Treasury",
    netIncome: "Net Income (131)",
    vatPayable: "Net VAT Payable (4432−4452)",
    incomeStatement: "Income Statement (Compte de Résultat)",
    revenues: "Revenues (Class 7)",
    expenses: "Operating Expenses (Class 6)",
    totalRev: "Total Revenues",
    totalExp: "Total Expenses",
    netResult: "Net Profit / (Loss)",
    balanceSheet: "Balance Sheet (Bilan SYSCOHADA)",
    assets: "Assets (Actif)",
    liabilitiesEquity: "Equity & Liabilities (Passif)",
    totalActif: "Total Assets (Actif)",
    totalPassif: "Total Equity & Liabilities (Passif)",
    balanced: "Balanced",
    unbalanced: "Out of balance",
    vatSummary: "VAT Position (TVA)",
    vatCollected: "VAT Collected (4432)",
    vatDeductible: "VAT Deductible (4452)",
    trialTitle: "6-Column Trial Balance (Balance Générale SYSCOHADA)",
    filterClass: "SYSCOHADA Class",
    allClasses: "All classes",
    exportCsv: "Export CSV",
    printStatements: "Print SYSCOHADA Report",
    code: "Code",
    account: "Account",
    cls: "Cl.",
    openD: "Open Debit",
    openC: "Open Credit",
    perD: "Period Debit",
    perC: "Period Credit",
    closeD: "Close Debit",
    closeC: "Close Credit",
    totals: "Grand Totals",
    journalsTitle: "Auxiliary & General Journals (Journaux Auxiliaires)",
    journal: "Journal",
    allJournals: "All journals",
    searchPlaceholder: "Search entry, ref, account…",
    newOd: "New OD Journal Entry",
    hideOd: "Close OD Form",
    reference: "Reference",
    entryDate: "Entry date",
    odCurrency: "Currency",
    label: "Entry description",
    lineAccount: "Account",
    lineLabel: "Line memo",
    debit: "Debit",
    credit: "Credit",
    addLine: "Add line",
    postEntry: "Post balanced entry",
    entryBalanced: "Balanced",
    entryMismatch: "Debits must equal credits and exceed zero",
    postedOk: "Journal entry posted.",
    coaTitle: "Hospital Chart of Accounts (Plan Comptable OHADA)",
    accType: "Type",
    normalSide: "Normal side",
    entryNo: "Entry #",
    date: "Date",
    noRows: "No records match the current filter.",
  },
  fr: {
    balancesByAccount: "Soldes par compte", moneyHeld: "Trésorerie détenue", largestBalances: "Plus grands soldes", class5: "Caisse, banque et mobile money (classe 5)",
    tabGl: "Grand livre", tabTrial: "Balance", tabJournals: "Journaux", tabCoa: "Plan comptable", tabAux: "Patients, assureurs, fournisseurs", tabCash: "Trésorerie et virements", tabMonths: "Mois", tabStatements: "États financiers",
    ledgerHead: "Comptabilité SYSCOHADA. Une écriture n’est jamais modifiée : une erreur est contre-passée.",
    soonGl: "Pas encore disponible : le grand livre d’un compte (report à nouveau, chaque mouvement et le solde progressif) demande les soldes d’ouverture et une lecture par compte. À construire.",
    soonAux: "Pas encore disponible : les comptes auxiliaires patients, assureurs et fournisseurs et la balance âgée. À construire.",
    soonCash: "Pas encore disponible : les virements du tiroir-caisse vers le coffre et la banque, le brouillard de caisse, le billetage, le bordereau de versement et le bon de caisse. À construire.",
    soonMonths: "Pas encore disponible : la clôture d’un mois, la clôture de l’exercice et la liasse fiscale (DSF). À construire.",
    soonReverse: "La contre-passation d’une écriture validée est à construire. Une écriture n’est jamais modifiée.",
    removeLine: "Retirer la ligne",
    subStatements: "États financiers",
    subTrial: "Balance Générale (6 col.)",
    subJournals: "Journaux & Saisie OD",
    subCoa: "Plan Comptable (Cl. 1–7)",
    cashOnHand: "Caisse centrale (5711)",
    bankBalance: "Banque BICEC (5211)",
    momoBalance: "Mobile Money (5311)",
    totalTreasury: "Trésorerie totale",
    netIncome: "Résultat net (131)",
    vatPayable: "TVA nette à payer (4432−4452)",
    incomeStatement: "Compte de Résultat (SYSCOHADA)",
    revenues: "Produits d'exploitation (Classe 7)",
    expenses: "Charges d'exploitation (Classe 6)",
    totalRev: "Total des Produits",
    totalExp: "Total des Charges",
    netResult: "Résultat net de l'exercice",
    balanceSheet: "Bilan Synthétique (SYSCOHADA)",
    assets: "Actif (Cl. 2, 3, 4 Débit, 5)",
    liabilitiesEquity: "Passif (Cl. 1, Résultat, Cl. 4 Crédit)",
    totalActif: "Total Actif",
    totalPassif: "Total Passif",
    balanced: "Équilibré",
    unbalanced: "Déséquilibré",
    vatSummary: "Situation de TVA",
    vatCollected: "TVA facturée collectée (4432)",
    vatDeductible: "TVA récupérable déductible (4452)",
    trialTitle: "Balance Générale à 6 Colonnes (SYSCOHADA)",
    filterClass: "Classe SYSCOHADA",
    allClasses: "Toutes les classes",
    exportCsv: "Exporter CSV",
    printStatements: "Imprimer États SYSCOHADA",
    code: "Compte",
    account: "Intitulé",
    cls: "Cl.",
    openD: "Débit ouv.",
    openC: "Crédit ouv.",
    perD: "Mvt Débit",
    perC: "Mvt Crédit",
    closeD: "Solde Débit",
    closeC: "Solde Crédit",
    totals: "Totaux Généraux",
    journalsTitle: "Journaux Auxiliaires & Grand Livre",
    journal: "Journal",
    allJournals: "Tous les journaux",
    searchPlaceholder: "Rechercher pièce, réf., compte…",
    newOd: "Nouvelle écriture OD",
    hideOd: "Fermer la saisie OD",
    reference: "Référence pièce",
    entryDate: "Date comptable",
    odCurrency: "Devise",
    label: "Libellé de l'écriture",
    lineAccount: "Compte",
    lineLabel: "Libellé ligne",
    debit: "Débit",
    credit: "Crédit",
    addLine: "Ajouter une ligne",
    postEntry: "Comptabiliser l'écriture",
    entryBalanced: "Écriture équilibrée",
    entryMismatch: "Total Débit doit égaler Total Crédit (> 0)",
    postedOk: "Écriture comptabilisée.",
    coaTitle: "Plan Comptable Hospitalier OHADA",
    accType: "Nature",
    normalSide: "Sens normal",
    entryNo: "N° Pièce",
    date: "Date",
    noRows: "Aucune ligne ne correspond au filtre.",
  },
} as const;

const JOURNAL_LABELS: Record<string, {en: string; fr: string}> = {
  VT: {en: "VT — Sales & Billing", fr: "VT — Ventes & Facturation"},
  CA: {en: "CA — Cash Desk", fr: "CA — Caisse espèces"},
  BQ: {en: "BQ — Bank & Mobile Money", fr: "BQ — Banque & Mobile Money"},
  AC: {en: "AC — Purchases & Bills", fr: "AC — Achats & Fournisseurs"},
  PA: {en: "PA — Payroll", fr: "PA — Paie & Personnel"},
  OD: {en: "OD — General / Adjustments", fr: "OD — Opérations diverses"},
};

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
  const blob = new Blob(["\uFEFF" + csv], {type: "text/csv;charset=utf-8;"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * The billing service's trial balance is one cumulative balance per ledger account since its first entry (debitMinor, creditMinor):
 * shown as the period and closing columns, with an opening of zero.
 */
function fromServiceTrialRow(r: Row): Row {
  return {
    accountCode: r.accountCode, accountName: r.name ?? r.accountName, accountType: r.accountType,
    syscohadaClass: r.syscohadaClass ?? String(r.accountCode ?? "").slice(0, 1),
    openDebitMinor: 0, openCreditMinor: 0,
    periodDebitMinor: Number(r.debitMinor ?? 0), periodCreditMinor: Number(r.creditMinor ?? 0),
    closeDebitMinor: Number(r.debitMinor ?? 0), closeCreditMinor: Number(r.creditMinor ?? 0),
  } as Row;
}
/** One journal written by a billing step (charge, payment, refund, payer allocation) or a manual entry, in the shape the journal cards show. */
function fromServiceJournal(j: Row): Row {
  return toJournalEntry(j) as unknown as Row;
}

type DraftLine = {accountCode: string; label: string; debit: string; credit: string};

export function LedgerScreen() {
  const {lang, digits} = useBilling();
  const tx = L[lang];
  const [view, setView] = useState<SubView>("statements");
  const [clsFilter, setClsFilter] = useState("");
  const [journalFilter, setJournalFilter] = useState("");
  const [q, setQ] = useState("");
  const [showOd, setShowOd] = useState(false);

  // Manual OD Entry state
  const [odRef, setOdRef] = useState("OD-" + new Date().toISOString().slice(0, 10));
  const [odDate, setOdDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [odCurrency, setOdCurrency] = useState(() => (Object.keys(digits).length === 1 ? Object.keys(digits)[0] : ""));
  const [odLabel, setOdLabel] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([
    {accountCode: "5211", label: "", debit: "", credit: ""},
    {accountCode: "5711", label: "", debit: "", credit: ""},
  ]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [savedMsg, setSavedMsg] = useState("");
  const [printedDoc, setPrintedDoc] = useState<PrintedDoc | null>(null);

  const statements = useLoad<Row>((s) => call("GET", "ledger/statements", {signal: s}), [savedMsg]);
  const trial = useLoad<Row | Row[]>((s) => call("GET", "ledger/trial-balance", {signal: s}), [savedMsg]);
  // The service serves the journals as a list (no journal-code or text filter on the server): both filters apply here.
  const journalsRaw = useLoad<Row | Row[]>((s) => call("GET", "ledger/journals", {signal: s}), [savedMsg]);
  const journals = useMemo(() => {
    const raw = journalsRaw.data;
    const list: Row[] = journalItems(raw).map((x) => fromServiceJournal(x as Row));
    const term = q.trim().toLowerCase();
    const items = list.filter((je) =>
      (!journalFilter || String(je.journalCode) === journalFilter) &&
      (!term || `${je.entryNumber ?? ""} ${je.reference ?? ""} ${je.label ?? ""} ${(je.lines ?? []).map((l: Row) => l.accountCode).join(" ")}`.toLowerCase().includes(term)));
    return {...journalsRaw, data: raw === undefined ? undefined : {items}};
  }, [journalsRaw, journalFilter, q]);
  const coa = useLoad<Row[]>((s) => call("GET", "config/ledger-accounts", {signal: s}), [savedMsg]);

  // The ledger's currency: what the service reports, else the hospital's only approved currency. Nothing is assumed beyond that.
  const onlyCurrency = Object.keys(digits).length === 1 ? Object.keys(digits)[0] : "";
  const currency = String(statements.data?.currency ?? (Array.isArray(trial.data) ? undefined : trial.data?.currency) ?? onlyCurrency);
  const odDec = decimalsFor(digits, odCurrency) ?? 0;

  const parsedLines = useMemo(() => {
    const parseVal = (s: string) => {
      const cleaned = s.trim().replace(/\s+/g, "");
      if (!cleaned) return 0;
      const minor = parseMajor(cleaned, odDec);
      return minor === null ? NaN : minor;
    };
    return lines.map((l) => ({
      accountCode: l.accountCode,
      label: l.label.trim() || odLabel.trim(),
      debitMinor: parseVal(l.debit),
      creditMinor: parseVal(l.credit),
    }));
  }, [lines, odDec, odLabel]);

  const sumDebit = parsedLines.reduce((s, l) => s + (Number.isFinite(l.debitMinor) ? l.debitMinor : 0), 0);
  const sumCredit = parsedLines.reduce((s, l) => s + (Number.isFinite(l.creditMinor) ? l.creditMinor : 0), 0);
  const linesValid =
    parsedLines.length >= 2 &&
    parsedLines.every((l) => l.accountCode && Number.isFinite(l.debitMinor) && Number.isFinite(l.creditMinor)) &&
    sumDebit > 0 &&
    sumDebit === sumCredit &&
    odLabel.trim().length > 0;

  const tbRows: Row[] = useMemo(() => {
    const all: Row[] = Array.isArray(trial.data) ? trial.data.map(fromServiceTrialRow) : ((trial.data?.rows as Row[]) ?? []);
    const term = q.trim().toLowerCase();
    return all.filter((r) => {
      if (clsFilter && String(r.syscohadaClass) !== clsFilter) return false;
      if (term && !`${r.accountCode} ${r.accountName}`.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [trial.data, clsFilter, q]);

  const tbTotals = useMemo(
    () =>
      tbRows.reduce(
        (acc, r) => ({
          openD: acc.openD + Number(r.openDebitMinor || 0),
          openC: acc.openC + Number(r.openCreditMinor || 0),
          perD: acc.perD + Number(r.periodDebitMinor || 0),
          perC: acc.perC + Number(r.periodCreditMinor || 0),
          closeD: acc.closeD + Number(r.closeDebitMinor || 0),
          closeC: acc.closeC + Number(r.closeCreditMinor || 0),
        }),
        {openD: 0, openC: 0, perD: 0, perC: 0, closeD: 0, closeC: 0},
      ),
    [tbRows],
  );

  const coaRows = useMemo(() => {
    const all = coa.data ?? [];
    const term = q.trim().toLowerCase();
    return all.filter((r) => {
      if (clsFilter && String(r.syscohadaClass ?? String(r.code).slice(0, 1)) !== clsFilter) return false;
      if (term && !`${r.code} ${r.name}`.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [coa.data, clsFilter, q]);

  const submitOd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linesValid || busy) return;
    setBusy(true);
    setFailure(null);
    setSavedMsg("");
    const res = await call<Row>("POST", "ledger/journals", {
      body: {
        journalCode: "OD",
        reference: odRef.trim() || "OD",
        postedAt: odDate ? `${odDate}T12:00:00Z` : undefined,
        label: odLabel.trim(),
        currency: odCurrency,
        lines: parsedLines,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setFailure(res);
      return;
    }
    setSavedMsg(tx.postedOk + " (" + res.data.entryNumber + ")");
    setOdLabel("");
    setLines([
      {accountCode: "5211", label: "", debit: "", credit: ""},
      {accountCode: "5711", label: "", debit: "", credit: ""},
    ]);
    setShowOd(false);
  };

  const printSyscohada = async (targetView: "statements" | "trial") => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const r = await call<PrintedDoc>("POST", "print/ledger/statements", {
      body: {locale: lang, view: targetView},
    });
    setBusy(false);
    if (!r.ok) {
      setFailure(r);
      return;
    }
    setPrintedDoc(r.data);
  };

  const st = statements.data;
  const treasury = st?.treasury ?? ({} as Row);
  const is = st?.incomeStatement ?? ({} as Row);
  const bs = st?.balanceSheet ?? ({} as Row);
  const vat = st?.vatSummary ?? ({} as Row);
  const bsBalanced = Number(bs.totalActifMinor ?? 0) === Number(bs.totalPassifMinor ?? 0);
  // The hospital's approved currencies only (Setup); none are assumed.
  const availCurrencies = Object.keys(digits);
  // The drawn charts under every ledger tab: each account's closing balance (debit minus credit, as a size), largest first, and the class 5 accounts.
  const minorText = useMinor();
  const allTb: Row[] = Array.isArray(trial.data) ? trial.data.map(fromServiceTrialRow) : ((trial.data?.rows as Row[]) ?? []);
  const balanceOf = (r: Row) => Math.abs(Number(r.closeDebitMinor ?? 0) - Number(r.closeCreditMinor ?? 0));
  const balancePoints = (rows: Row[]): Point[] => rows.map((r) => [String(r.accountCode) + " " + String(r.accountName ?? ""), balanceOf(r)] as Point).filter((p) => p[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const byAccount = balancePoints(allTb);
  const held = balancePoints(allTb.filter((r) => String(r.syscohadaClass) === "5"));

  return (
    <div className={styles.stack}>
      <div className={styles.toolbar}>
        <div className={styles.cxTabs} role="tablist" aria-label={tx.subStatements}>
          {SUB_VIEWS.map((v) => (
            <button key={v} type="button" role="tab" aria-selected={view === v} data-ledger-tab={v} onClick={() => setView(v)}>
              {(() => { const I = SUB_ICON[v]; return <I aria-hidden="true" />; })()}
              {({gl: tx.tabGl, trial: tx.tabTrial, journals: tx.tabJournals, coa: tx.tabCoa, aux: tx.tabAux, cash: tx.tabCash, months: tx.tabMonths, statements: tx.tabStatements})[v]}
            </button>
          ))}
        </div>
        {(view === "statements" || view === "trial") && (
          <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={busy} onClick={() => void printSyscohada(view)}>
            <Printer aria-hidden="true" />
            {tx.printStatements}
          </button>
        )}
      </div>

      {failure && <FailureView failure={failure} />}
      <PrintPreview doc={printedDoc} title={tx.printStatements} onClose={() => setPrintedDoc(null)} />

      <p className={styles.cxHead} data-ledger-head>{tx.ledgerHead}</p>
      {view === "gl" && <p className={styles.cxSoon} data-ledger-soon="gl">{tx.soonGl}</p>}
      {view === "aux" && <p className={styles.cxSoon} data-ledger-soon="aux">{tx.soonAux}</p>}
      {view === "months" && <p className={styles.cxSoon} data-ledger-soon="months">{tx.soonMonths}</p>}
      {view === "cash" && (
        <>
          {statements.loading && !st ? <Loading /> : statements.failure ? <FailureView failure={statements.failure} onRetry={statements.reload} /> : (
            <div className={styles.kpiRow} data-ledger-cash>
              <div className={styles.kpiCard}><span className={styles.kpiLabel}>{tx.cashOnHand}</span><span className={styles.kpiValue}><Money minor={treasury.cashOnHandMinor ?? 0} currency={currency} /></span></div>
              <div className={styles.kpiCard}><span className={styles.kpiLabel}>{tx.bankBalance}</span><span className={styles.kpiValue}><Money minor={treasury.bankMinor ?? 0} currency={currency} /></span></div>
              <div className={styles.kpiCard}><span className={styles.kpiLabel}>{tx.momoBalance}</span><span className={styles.kpiValue}><Money minor={treasury.mobileMoneyMinor ?? 0} currency={currency} /></span></div>
            </div>
          )}
          <p className={styles.cxSoon} data-ledger-soon="cash">{tx.soonCash}</p>
        </>
      )}
      {view === "statements" && (
        <>
          {statements.loading && !st ? (
            <Loading />
          ) : statements.failure ? (
            <FailureView failure={statements.failure} onRetry={statements.reload} />
          ) : (
            <>
              <div className={styles.kpiRow}>
                <div className={styles.kpiCard}>
                  <span className={styles.kpiLabel}>{tx.cashOnHand}</span>
                  <span className={styles.kpiValue}><Money minor={treasury.cashOnHandMinor ?? 0} currency={currency} /></span>
                </div>
                <div className={styles.kpiCard}>
                  <span className={styles.kpiLabel}>{tx.bankBalance}</span>
                  <span className={styles.kpiValue}><Money minor={treasury.bankMinor ?? 0} currency={currency} /></span>
                </div>
                <div className={styles.kpiCard}>
                  <span className={styles.kpiLabel}>{tx.momoBalance}</span>
                  <span className={styles.kpiValue}><Money minor={treasury.mobileMoneyMinor ?? 0} currency={currency} /></span>
                </div>
                <div className={styles.kpiCard}>
                  <span className={styles.kpiLabel}>{tx.netIncome}</span>
                  <span className={styles.kpiValue}><Money minor={is.netIncomeMinor ?? 0} currency={currency} /></span>
                  <span className={styles.kpiHint}>{tx.vatPayable}: <Money minor={vat.tvaNetPayableMinor ?? 0} currency={currency} /></span>
                </div>
              </div>

              <div className={styles.splitGrid}>
                <section className={styles.panel} aria-labelledby="pnl-title">
                  <h2 id="pnl-title">{tx.incomeStatement}</h2>
                  <h3>{tx.revenues}</h3>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <tbody>
                        {((is.revenues as Row[]) ?? []).map((r) => (
                          <tr key={r.code}>
                            <td>{r.code} · {r.name}</td>
                            <td className={styles.num}><Money minor={r.amountMinor} currency={currency} /></td>
                          </tr>
                        ))}
                        <tr>
                          <th>{tx.totalRev}</th>
                          <th className={styles.num}><Money minor={is.totalRevenueMinor ?? 0} currency={currency} /></th>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <h3>{tx.expenses}</h3>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <tbody>
                        {((is.expenses as Row[]) ?? []).map((r) => (
                          <tr key={r.code}>
                            <td>{r.code} · {r.name}</td>
                            <td className={styles.num}><Money minor={r.amountMinor} currency={currency} /></td>
                          </tr>
                        ))}
                        <tr>
                          <th>{tx.totalExp}</th>
                          <th className={styles.num}><Money minor={is.totalExpenseMinor ?? 0} currency={currency} /></th>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <dl className={styles.totals}>
                    <div className={styles.grand}>
                      <dt>{tx.netResult}</dt>
                      <dd><Money minor={is.netIncomeMinor ?? 0} currency={currency} /></dd>
                    </div>
                  </dl>
                </section>

                <section className={styles.panel} aria-labelledby="bs-title">
                  <div className={styles.toolbar}>
                    <h2 id="bs-title">{tx.balanceSheet}</h2>
                    <span className={`${styles.badge} ${bsBalanced ? styles.ok : styles.bad}`}>
                      {bsBalanced ? tx.balanced : tx.unbalanced}
                    </span>
                  </div>
                  <h3>{tx.assets}</h3>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <tbody>
                        {((bs.assets as Row[]) ?? []).map((r) => (
                          <tr key={r.code}>
                            <td>{r.code} · {r.name}</td>
                            <td className={styles.num}><Money minor={r.amountMinor} currency={currency} /></td>
                          </tr>
                        ))}
                        <tr>
                          <th>{tx.totalActif}</th>
                          <th className={styles.num}><Money minor={bs.totalActifMinor ?? 0} currency={currency} /></th>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <h3>{tx.liabilitiesEquity}</h3>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <tbody>
                        {((bs.liabilitiesAndEquity as Row[]) ?? []).map((r) => (
                          <tr key={r.code}>
                            <td>{r.code} · {r.name}</td>
                            <td className={styles.num}><Money minor={r.amountMinor} currency={currency} /></td>
                          </tr>
                        ))}
                        <tr>
                          <th>{tx.totalPassif}</th>
                          <th className={styles.num}><Money minor={bs.totalPassifMinor ?? 0} currency={currency} /></th>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <div className={styles.subCard}>
                    <strong>{tx.vatSummary}</strong>
                    <div className={styles.row}>
                      <span>{tx.vatCollected}: <strong><Money minor={vat.tvaCollectedMinor ?? 0} currency={currency} /></strong></span>
                      <span>·</span>
                      <span>{tx.vatDeductible}: <strong><Money minor={vat.tvaDeductibleMinor ?? 0} currency={currency} /></strong></span>
                      <span>·</span>
                      <span>{tx.vatPayable}: <strong><Money minor={vat.tvaNetPayableMinor ?? 0} currency={currency} /></strong></span>
                    </div>
                  </div>
                </section>
              </div>
            </>
          )}
        </>
      )}

      {view === "trial" && (
        <section className={styles.panel} aria-labelledby="tb-title">
          <div className={styles.toolbar}>
            <h2 id="tb-title">{tx.trialTitle}</h2>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              disabled={tbRows.length === 0}
              onClick={() =>
                downloadCsv(
                  "syscohada-balance-generale.csv",
                  [tx.code, tx.account, tx.cls, tx.openD, tx.openC, tx.perD, tx.perC, tx.closeD, tx.closeC],
                  tbRows.map((r) => [
                    r.accountCode,
                    r.accountName,
                    r.syscohadaClass,
                    r.openDebitMinor,
                    r.openCreditMinor,
                    r.periodDebitMinor,
                    r.periodCreditMinor,
                    r.closeDebitMinor,
                    r.closeCreditMinor,
                  ]),
                )
              }
            >
              <Download aria-hidden="true" />
              {tx.exportCsv}
            </button>
          </div>
          <div className={styles.toolbar}>
            <Field id="tb-cls" label={tx.filterClass}>
              <select id="tb-cls" className={styles.input} value={clsFilter} onChange={(e) => setClsFilter(e.target.value)}>
                <option value="">{tx.allClasses}</option>
                {[1, 2, 3, 4, 5, 6, 7].map((c) => (
                  <option key={c} value={String(c)}>Classe {c}</option>
                ))}
              </select>
            </Field>
            <div className={styles.searchInput}>
              <Field id="tb-q" label={tx.account}>
                <input id="tb-q" type="search" className={styles.input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx.searchPlaceholder} />
              </Field>
            </div>
          </div>
          {trial.loading && !trial.data ? (
            <Loading />
          ) : trial.failure ? (
            <FailureView failure={trial.failure} onRetry={trial.reload} />
          ) : tbRows.length === 0 ? (
            <Empty />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">{tx.code}</th>
                    <th scope="col">{tx.account}</th>
                    <th scope="col" className={styles.num}>{tx.openD}</th>
                    <th scope="col" className={styles.num}>{tx.openC}</th>
                    <th scope="col" className={styles.num}>{tx.perD}</th>
                    <th scope="col" className={styles.num}>{tx.perC}</th>
                    <th scope="col" className={styles.num}>{tx.closeD}</th>
                    <th scope="col" className={styles.num}>{tx.closeC}</th>
                  </tr>
                </thead>
                <tbody>
                  {tbRows.map((r) => (
                    <tr key={r.accountCode}>
                      <td><strong>{r.accountCode}</strong></td>
                      <td>{r.accountName}</td>
                      <td className={styles.num}><Money minor={r.openDebitMinor} currency={currency} /></td>
                      <td className={styles.num}><Money minor={r.openCreditMinor} currency={currency} /></td>
                      <td className={styles.num}><Money minor={r.periodDebitMinor} currency={currency} /></td>
                      <td className={styles.num}><Money minor={r.periodCreditMinor} currency={currency} /></td>
                      <td className={styles.num}><Money minor={r.closeDebitMinor} currency={currency} /></td>
                      <td className={styles.num}><Money minor={r.closeCreditMinor} currency={currency} /></td>
                    </tr>
                  ))}
                  <tr>
                    <th colSpan={2}>{tx.totals}</th>
                    <th className={styles.num}><Money minor={tbTotals.openD} currency={currency} /></th>
                    <th className={styles.num}><Money minor={tbTotals.openC} currency={currency} /></th>
                    <th className={styles.num}><Money minor={tbTotals.perD} currency={currency} /></th>
                    <th className={styles.num}><Money minor={tbTotals.perC} currency={currency} /></th>
                    <th className={styles.num}><Money minor={tbTotals.closeD} currency={currency} /></th>
                    <th className={styles.num}><Money minor={tbTotals.closeC} currency={currency} /></th>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {view === "journals" && (
        <section className={styles.panel} aria-labelledby="jr-title">
          <p className={styles.cxSoon} data-ledger-soon="reverse">{tx.soonReverse}</p>
          <div className={styles.toolbar}>
            <h2 id="jr-title">{tx.journalsTitle}</h2>
            <div className={styles.row}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                disabled={((journals.data?.items as Row[]) ?? []).length === 0}
                onClick={() => {
                  const rows: (string | number)[][] = [];
                  for (const je of (journals.data?.items as Row[]) ?? []) {
                    for (const ln of je.lines ?? []) {
                      rows.push([je.entryNumber, je.journalCode, je.postedAt, je.reference, je.label, ln.accountCode, ln.label, ln.debitMinor, ln.creditMinor]);
                    }
                  }
                  downloadCsv("syscohada-journaux.csv", [tx.entryNo, tx.journal, tx.date, tx.reference, tx.label, tx.lineAccount, tx.lineLabel, tx.debit, tx.credit], rows);
                }}
              >
                <Download aria-hidden="true" />
                {tx.exportCsv}
              </button>
              <button type="button" className={styles.btn} onClick={() => {setShowOd((v) => !v); setFailure(null); setSavedMsg("");}}>
                <Plus aria-hidden="true" />
                {showOd ? tx.hideOd : tx.newOd}
              </button>
            </div>
          </div>

          {savedMsg && <p role="status" className={styles.notice}><CheckCircle2 aria-hidden="true" /> {savedMsg}</p>}
          {failure && <FailureView failure={failure} />}

          {showOd && (
            <form className={styles.subCard} onSubmit={submitOd}>
              <h3>{tx.newOd}</h3>
              <div className={styles.grid}>
                <Field id="od-ref" label={tx.reference}>
                  <input id="od-ref" className={styles.input} value={odRef} onChange={(e) => setOdRef(e.target.value)} required />
                </Field>
                <Field id="od-date" label={tx.entryDate}>
                  <DateInput id="od-date" type="date" className={styles.input} value={odDate} onChange={(e) => setOdDate(e.target.value)} required />
                </Field>
                <Field id="od-cur" label={tx.odCurrency}>
                  <select id="od-cur" className={styles.input} value={odCurrency} onChange={(e) => setOdCurrency(e.target.value)}>
                    {availCurrencies.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </Field>
                <Field id="od-lbl" label={tx.label}>
                  <input id="od-lbl" className={styles.input} value={odLabel} onChange={(e) => setOdLabel(e.target.value)} required />
                </Field>
              </div>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">{tx.lineAccount}</th>
                      <th scope="col">{tx.lineLabel}</th>
                      <th scope="col" className={styles.num}>{tx.debit} ({odCurrency})</th>
                      <th scope="col" className={styles.num}>{tx.credit} ({odCurrency})</th>
                      <th scope="col">{tx.cls}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((ln, idx) => (
                      <tr key={idx}>
                        <td>
                          <select
                            className={styles.input}
                            aria-label={`${tx.lineAccount} ${idx + 1}`}
                            value={ln.accountCode}
                            onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? {...x, accountCode: e.target.value} : x)))}
                          >
                            {(coa.data ?? []).map((a) => (
                              <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input
                            className={styles.input}
                            aria-label={`${tx.lineLabel} ${idx + 1}`}
                            value={ln.label}
                            onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? {...x, label: e.target.value} : x)))}
                          />
                        </td>
                        <td>
                          <input
                            className={styles.input}
                            inputMode="decimal"
                            aria-label={`${tx.debit} ${idx + 1}`}
                            value={ln.debit}
                            onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? {...x, debit: e.target.value, credit: e.target.value ? "" : x.credit} : x)))}
                          />
                        </td>
                        <td>
                          <input
                            className={styles.input}
                            inputMode="decimal"
                            aria-label={`${tx.credit} ${idx + 1}`}
                            value={ln.credit}
                            onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? {...x, credit: e.target.value, debit: e.target.value ? "" : x.debit} : x)))}
                          />
                        </td>
                        <td>
                          {lines.length > 2 && (
                            <button
                              type="button"
                              className={`${styles.btn} ${styles.btnSecondary}`}
                              aria-label={tx.removeLine}
                              onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                            >
                              <Trash2 aria-hidden="true" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className={styles.toolbar}>
                <div className={styles.row}>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnSecondary}`}
                    onClick={() => setLines((prev) => [...prev, {accountCode: coa.data?.[0]?.code ?? "6011", label: "", debit: "", credit: ""}])}
                  >
                    <Plus aria-hidden="true" />
                    {tx.addLine}
                  </button>
                  <span className={`${styles.badge} ${linesValid ? styles.ok : styles.warn}`}>
                    {linesValid ? tx.entryBalanced : tx.entryMismatch} · {tx.debit}: {formatMinor(sumDebit, odDec, odCurrency, lang)} / {tx.credit}: {formatMinor(sumCredit, odDec, odCurrency, lang)}
                  </span>
                </div>
                <button type="submit" className={styles.btn} disabled={!linesValid || busy}>
                  {tx.postEntry}
                </button>
              </div>
            </form>
          )}

          <div className={styles.toolbar}>
            <Field id="jr-code" label={tx.journal}>
              <select id="jr-code" className={styles.input} value={journalFilter} onChange={(e) => setJournalFilter(e.target.value)}>
                <option value="">{tx.allJournals}</option>
                {Object.entries(JOURNAL_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v[lang]}</option>
                ))}
              </select>
            </Field>
            <div className={styles.searchInput}>
              <Field id="jr-q" label={tx.label}>
                <input id="jr-q" type="search" className={styles.input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx.searchPlaceholder} />
              </Field>
            </div>
          </div>

          {journals.loading && !journals.data ? (
            <Loading />
          ) : journals.failure ? (
            <FailureView failure={journals.failure} onRetry={journals.reload} />
          ) : ((journals.data?.items as Row[]) ?? []).length === 0 ? (
            <p className={styles.hint}>{tx.noRows}</p>
          ) : (
            <div className={styles.stack}>
              {((journals.data?.items as Row[]) ?? []).map((je) => (
                <article key={je.entryId} className={styles.subCard}>
                  <div className={styles.toolbar}>
                    <div>
                      <strong>{je.entryNumber}</strong> · <span className={`${styles.badge} ${styles.info}`}>{je.journalCode}</span> · {je.reference}
                      <p>{je.label}</p>
                    </div>
                    <span className={styles.hint}><When value={je.postedAt} /></span>
                  </div>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th scope="col">{tx.lineAccount}</th>
                          <th scope="col">{tx.lineLabel}</th>
                          <th scope="col" className={styles.num}>{tx.debit}</th>
                          <th scope="col" className={styles.num}>{tx.credit}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(je.lines ?? []).map((ln: Row, i: number) => (
                          <tr key={i}>
                            <td><strong>{ln.accountCode}</strong></td>
                            <td>{ln.label}</td>
                            <td className={styles.num}>{ln.debitMinor ? <Money minor={ln.debitMinor} currency={je.currency || currency} /> : "—"}</td>
                            <td className={styles.num}>{ln.creditMinor ? <Money minor={ln.creditMinor} currency={je.currency || currency} /> : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {view === "coa" && (
        <section className={styles.panel} aria-labelledby="coa-title">
          <h2 id="coa-title">{tx.coaTitle}</h2>
          <div className={styles.toolbar}>
            <Field id="coa-cls" label={tx.filterClass}>
              <select id="coa-cls" className={styles.input} value={clsFilter} onChange={(e) => setClsFilter(e.target.value)}>
                <option value="">{tx.allClasses}</option>
                {[1, 2, 3, 4, 5, 6, 7].map((c) => (
                  <option key={c} value={String(c)}>Classe {c}</option>
                ))}
              </select>
            </Field>
            <div className={styles.searchInput}>
              <Field id="coa-q" label={tx.account}>
                <input id="coa-q" type="search" className={styles.input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx.searchPlaceholder} />
              </Field>
            </div>
          </div>
          {coa.loading && !coa.data ? (
            <Loading />
          ) : coa.failure ? (
            <FailureView failure={coa.failure} onRetry={coa.reload} />
          ) : coaRows.length === 0 ? (
            <Empty />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">{tx.code}</th>
                    <th scope="col">{tx.account}</th>
                    <th scope="col">{tx.cls}</th>
                    <th scope="col">{tx.accType}</th>
                    <th scope="col">{tx.normalSide}</th>
                    <th scope="col">{tx.totals}</th>
                  </tr>
                </thead>
                <tbody>
                  {coaRows.map((a) => (
                    <tr key={a.code}>
                      <td><strong>{a.code}</strong></td>
                      <td>{a.name}</td>
                      <td>Classe {a.syscohadaClass ?? String(a.code).slice(0, 1)}</td>
                      <td>{a.accountType}</td>
                      <td>{a.normalSide}</td>
                      <td><Badge status={a.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {!trial.loading && !trial.failure && allTb.length > 0 && (
        <DGrid>
          <DCard id="ledger-balances" title={tx.balancesByAccount} sub={tx.largestBalances}><DBars list={byAccount} show={(v) => minorText(v, currency)} /></DCard>
          <DCard id="ledger-held" title={tx.moneyHeld} sub={tx.class5}><DBars list={held} show={(v) => minorText(v, currency)} /></DCard>
        </DGrid>
      )}
    </div>
  );
}
