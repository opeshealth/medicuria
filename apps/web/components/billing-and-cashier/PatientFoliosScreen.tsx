"use client";
import {FormActions} from "../dashboards/kit/Form";
import {
  Activity,
  Banknote,
  BedDouble,
  CheckCircle2,
  CircleAlert,
  Eye,
  FileCheck,
  Moon,
  Plus,
  Printer,
  ShieldCheck,
  Undo2,
  Wallet,
} from "lucide-react";
import {useCallback, useEffect, useMemo, useState} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {call} from "../../lib/billing-and-cashier/client";
import {formatMinor} from "../../lib/billing-and-cashier/format";
import {announceQueueChanged,onQueueChanged} from "../../lib/billing-and-cashier/queue-events";
import type {Failure} from "../../lib/billing-and-cashier/client";
import {PrintPreview,type PrintedDoc} from "./PrintPreview";
import {DetailPanel} from "../ui/DetailPanel";
import drawn from "./drawn-classes";
import {
  AmountField,
  Badge,
  Confirm,
  Empty,
  FailureView,
  Field,
  Loading,
  Money,
  styles,
  useAmount,
  useBilling,
  useBillingFlow,
  useLoad,
  useOptionLabel,
  When,
} from "./ui";

/** A row as the billing service returns it: the fields this screen reads, by name. Any other field stays unknown until it is checked. */
type Row={
  [key:string]:unknown;
  accountId:string;bedCode:string;chargeCode:string;chargeId:string;code:string;createdBy:string;currency:string;depositId:string;
  description:string;latestCareLabel:string;patientName:string;receiptNumber:string;sourceRef:string;status:string;wardCode:string;
  amountMinor:number;appliedMinor:number;availableMinor:number;refundedMinor:number;billedDueMinor:number;depositsHeldMinor:number;grossCareMinor:number;insuredMinor:number;netMinor:number;netPayableMinor:number;
  quantity:number;taxMinor:number;totalBilledDueMinor:number;totalDepositsHeldMinor:number;totalNetOutstandingMinor:number;totalWipMinor:number;unbilledCount:number;unbilledWipMinor:number;
  cleared:boolean;dischargeProposed:boolean;
  bedInfo:Row;metrics:Row;
};
type FolioFilter = "ALL" | "INPATIENTS" | "UNCLEARED" | "OVER_CREDIT";

export function PatientFoliosScreen() {
  const {t, lang, digits, currencyName} = useBilling();
  const flow = useBillingFlow();
  const opt = useOptionLabel();

  const [filter, setFilter] = useState<FolioFilter>("ALL");
  const [q, setQ] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");
  // The folio opens in front of the list only when asked for (row Open, or a link that names the account or patient).
  const [panelOpen, setPanelOpen] = useState(false);
  const [depTender, setDepTender] = useState("");
  const [depAmount, setDepAmount] = useState("");
  const [depExt, setDepExt] = useState("");
  const [depNote, setDepNote] = useState("");

  const [busyAction, setBusyAction] = useState(false);
  const [actionFailure, setActionFailure] = useState<Failure | null>(null);
  const [actionBanner, setActionBanner] = useState("");
  const [confirmInterim, setConfirmInterim] = useState(false);
  // Apply a deposit to an issued bill, or ask for what it still holds to be given back (V511). A refund is approved by someone else and paid
  // out by the cashier on the refunds screen, so this screen only asks.
  const [depDlg, setDepDlg] = useState<{kind: "apply" | "refund"; dep: Row} | null>(null);
  const [dlgAmount, setDlgAmount] = useState("");
  const [dlgInvoice, setDlgInvoice] = useState("");
  const [dlgReason, setDlgReason] = useState("");
  const [printedDoc, setPrintedDoc] = useState<PrintedDoc | null>(null);
  const [printedTitle, setPrintedTitle] = useState("");

  // The service serves the ALL and UNCLEARED lists. In-patients and over-credit are narrowed here from the rows it sends, and the
  // search too (the service takes no search text).
  const serverKind = filter === "UNCLEARED" ? "UNCLEARED" : "ALL";
  const worklistRaw = useLoad<{currency?: string; summary?: Row; items?: Row[]; total?: number}>(
    (s) => call("GET", "worklists/patient-debt", {signal: s, query: {kind: serverKind, limit: 200}}),
    [serverKind],
  );
  const worklist = useMemo(() => {
    const raw = worklistRaw.data;
    if (!raw) return worklistRaw;
    const term = q.trim().toLowerCase();
    const items = (raw.items ?? []).filter((r) =>
      (filter !== "INPATIENTS" || Boolean(r.isAdmitted)) &&
      (filter !== "OVER_CREDIT" || Boolean(r.overCredit ?? r.overCreditLimit)) &&
      (!term || `${r.patientName ?? ""} ${r.patientRef ?? ""} ${r.wardCode ?? ""} ${r.bedCode ?? ""}`.toLowerCase().includes(term)));
    return {...worklistRaw, data: {currency: raw.currency ?? "", summary: raw.summary ?? ({} as Row), items}};
  }, [worklistRaw, filter, q]);
  const tenders = useLoad<Row[]>((s) => call("GET", "config/tender-types", {signal: s}), []);
  const detail = useLoad<Row>(
    // The folio view (folios/{id}) is not served yet: when it is refused, the billing account detail (accounts/{id}) is shown instead.
    (s) => (selectedId
      ? call<Row>("GET", `folios/${selectedId}`, {signal: s}).then((r) => (!r.ok && (r.kind === "notfound" || r.kind === "forbidden") ? call<Row>("GET", `accounts/${selectedId}`, {signal: s}) : r))
      : Promise.resolve({ok: true as const, status: 200, data: {} as Row})),
    [selectedId],
  );

  const reloadAll = useCallback(() => {
    worklist.reload();
    if (selectedId) detail.reload();
  }, [worklist, detail, selectedId]);

  useAutoRefresh(reloadAll, !busyAction && !confirmInterim, 5000);
  // A payment or invoice taken in this tab, another tab or by another cashier refreshes the list and the open folio straight away
  // (one shared queue event: window event plus BroadcastChannel).
  useEffect(() => onQueueChanged(() => reloadAll()), [reloadAll]);

  const items = worklist.data?.items ?? [];
  const summary = worklist.data?.summary ?? ({} as Row);
  const cur = worklist.data?.currency || detail.data?.currency || "";

  const [urlTargetAccount, setUrlTargetAccount] = useState("");
  const [urlTargetPatient, setUrlTargetPatient] = useState("");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const aid = q.get("accountId")?.trim() || "";
    const pid = q.get("patientId")?.trim().toLowerCase() || "";
    if (aid) {
      setUrlTargetAccount(aid);
      setSelectedId(aid);
    } else if (pid) {
      setUrlTargetPatient(pid);
    }
  }, []);

  useEffect(() => {
    if (urlTargetAccount && items.some((i) => String(i.accountId) === urlTargetAccount)) {
      setSelectedId(urlTargetAccount);
      setPanelOpen(true);
      setUrlTargetAccount("");
      return;
    }
    if (urlTargetPatient) {
      const match = items.find((i) => String(i.patientRef || "").toLowerCase() === urlTargetPatient);
      if (match?.accountId) {
        setSelectedId(String(match.accountId));
        setPanelOpen(true);
        setUrlTargetPatient("");
        return;
      }
    }
    if (!selectedId && items.length > 0) {
      const firstInpatient = items.find((i) => i.isAdmitted) ?? items[0];
      if (firstInpatient?.accountId) setSelectedId(String(firstInpatient.accountId));
    }
  }, [items, selectedId, urlTargetAccount, urlTargetPatient]);

  const activeTenders = useMemo(() => (tenders.data ?? []).filter((x) => x.status === "ACTIVE"), [tenders.data]);
  const depTt = activeTenders.find((x) => x.code === depTender);
  const depIsCash = depTt?.kind === "CASH";
  const depAmt = useAmount(depAmount, detail.data?.currency || cur);
  const depMinor = depAmt.minor;
  const depInvalid =
    !selectedId ||
    !depTt ||
    depMinor === null ||
    depMinor <= 0 ||
    (!depIsCash && !depTt.requiresGateway && depExt.trim() === "");

  const runPost = async <T,>(path: string, body: Record<string, unknown>, onOk: (data: T) => void) => {
    if (busyAction) return;
    setBusyAction(true);
    setActionFailure(null);
    setActionBanner("");
    // The client keeps one idempotency key per intent (this address and these inputs): a retry reuses it until the service confirms.
    const r = await call<T>("POST", path, {body});
    setBusyAction(false);
    if (!r.ok) {
      setActionFailure(r);
      return;
    }
    onOk(r.data);
    reloadAll();
    flow.refreshQueue();
    window.dispatchEvent(new Event("medicuria:m19-queue-changed"));
  };

  const handleCensus = () => {
    void runPost<{batch: number; accruedCount: number}>("folios/census-accrue", {}, (data) => {
      setActionBanner(t("folios.censusDone", {n: data.accruedCount}));
    });
  };

  const handlePostBedDay = () => {
    if (!selectedId) return;
    void runPost<Row>(`folios/${selectedId}/bed-accrual`, {quantity: 1}, () => {
      setActionBanner(t("folios.bedDayDone"));
    });
  };

  const handleCollectDeposit = (e: React.FormEvent) => {
    e.preventDefault();
    if (depInvalid || depMinor === null) return;
    void runPost<{deposit: Row}>(
      `folios/${selectedId}/deposits`,
      {
        amountMinor: depMinor,
        tenderCode: depTender,
        externalRef: depIsCash ? undefined : depExt.trim(),
        note: depNote.trim() || undefined,
      },
      (data) => {
        setActionBanner(t("folios.depositSaved", {receipt: String(data.deposit?.receiptNumber || "")}));
        setDepAmount("");
        setDepExt("");
        setDepNote("");
      },
    );
  };

  const openDepDlg = (kind: "apply" | "refund", dep: Row) => {
    setDlgAmount("");
    setDlgReason("");
    setDlgInvoice(kind === "apply" ? String(dueInvoices[0]?.invoiceId ?? "") : "");
    setDepDlg({kind, dep});
  };

  const handleDepDlg = () => {
    if (!depDlg || dlgInvalid || dlgMinor === null) return;
    const id = String(depDlg.dep.depositId);
    if (depDlg.kind === "apply") {
      void runPost<Row>(`deposits/${id}/applications`, {invoiceId: dlgInvoice, amountMinor: dlgMinor}, () => {
        setDepDlg(null);
        setActionBanner(t("folios.applyDone"));
      });
    } else {
      void runPost<Row>(`deposits/${id}/refunds`, {amountMinor: dlgMinor, reason: dlgReason.trim()}, () => {
        setDepDlg(null);
        setActionBanner(t("folios.refundRequested"));
      });
    }
  };

  const handleInterimBill = () => {
    if (!selectedId) return;
    void runPost<{invoice: Row}>(`folios/${selectedId}/interim-bill`, {}, (data) => {
      setConfirmInterim(false);
      setActionBanner(t("folios.interimDone", {number: String(data.invoice?.invoiceNumber || "")}));
    });
  };

  // Served today: the not-yet-invoiced charges become a DRAFT invoice that a different person issues (S03) before the patient pays (S04).
  const handleDraftInvoice = () => {
    if (!selectedId) return;
    void runPost<Row>(`accounts/${selectedId}/invoices`, {}, () => {
      setActionBanner(t("folios.draftDone"));
      announceQueueChanged();
    });
  };

  const handlePrintDeposit = (depositId: string) => {
    void runPost<PrintedDoc>(`print/deposits/${depositId}`, {locale: lang}, (doc) => {
      setPrintedTitle(t("folios.printDeposit"));
      setPrintedDoc(doc);
    });
  };

  const handlePrintStatement = () => {
    if (!selectedId) return;
    // The served account statement (P-statement): print/statements with the account.
    void runPost<PrintedDoc>("print/statements", {accountId: selectedId, locale: lang}, (doc) => {
      setPrintedTitle(t("s01.statement"));
      setPrintedDoc(doc);
    });
  };

  const handlePreviewSummary = () => {
    if (!selectedId) return;
    void runPost<PrintedDoc>(`print/accounts/${selectedId}/preview-summary`, {locale: lang}, (doc) => {
      setPrintedTitle(t("folios.previewSummary"));
      setPrintedDoc(doc);
    });
  };

  const handleDischargeReceipt = () => {
    if (!selectedId) return;
    void runPost<PrintedDoc>(`print/accounts/${selectedId}/discharge-receipt`, {locale: lang}, (doc) => {
      setPrintedTitle(t("folios.dischargeReceipt"));
      setPrintedDoc(doc);
    });
  };

  const d = detail.data ?? ({} as Row);
  const m = d.metrics ?? ({} as Row);
  const bedInfo = d.bedInfo ?? null;
  const charges: Row[] = Array.isArray(d.charges) ? d.charges : [];
  const deposits: Row[] = Array.isArray(d.deposits) ? d.deposits : [];
  const invoices: Row[] = Array.isArray(d.invoices) ? d.invoices : [];
  const selected = items.find((i) => String(i.accountId) === selectedId);
  const latestUnpaidInv = invoices.find((i) => i.status === "ISSUED" && Number(i.patientDueMinor || 0) > 0);
  const dueInvoices = invoices.filter((i) => i.status === "ISSUED" && Number(i.patientDueMinor || 0) > 0);
  const dlgCurrency = depDlg ? String(depDlg.dep.currency || "") : "";
  const dlgAmt = useAmount(dlgAmount, dlgCurrency || d.currency || cur);
  const dlgMinor = dlgAmt.minor;
  const dlgAvailable = depDlg ? Number(depDlg.dep.availableMinor ?? 0) : 0;
  const dlgDue = Number(dueInvoices.find((i) => String(i.invoiceId) === dlgInvoice)?.patientDueMinor ?? 0);
  const dlgError =
    dlgMinor !== null && dlgMinor <= 0
      ? t("amount.positive")
      : dlgMinor !== null && dlgMinor > dlgAvailable
        ? t("folios.overAvailable")
        : depDlg?.kind === "apply" && dlgMinor !== null && dlgMinor > dlgDue
          ? t("folios.overDue")
          : null;
  const dlgInvalid =
    !depDlg ||
    dlgMinor === null ||
    dlgError !== null ||
    (depDlg.kind === "apply" ? dlgInvoice === "" : dlgReason.trim() === "");

  return (
    <>
      <section className={styles.panel} aria-labelledby="folios-head">
        <div className={styles.toolbar}>
          <div>
            <div className={styles.queueHeading}>
              <h2 id="folios-head">{t("folios.title")}</h2>
              <span className={styles.liveChip}>
                <Activity size={13} aria-hidden="true" />
                {t("s04.liveSync")}
              </span>
            </div>
            <p className={styles.hint}>{t("folios.subtitle")}</p>
          </div>
          <button type="button" className={styles.btn} disabled={busyAction} onClick={handleCensus}>
            <Moon size={16} aria-hidden="true" />
            {t("folios.censusBtn")}
          </button>
        </div>

        <div className={`${styles.kpiRow} ${drawn.kpis}`}>
          <div className={`${styles.kpiCard} ${drawn.kpi}`}>
            <span className={drawn.kpiIcon}><BedDouble aria-hidden="true" /></span>
            <div>
            <span className={styles.kpiLabel}>{t("folios.kpiAdmitted")}</span>
            <strong className={styles.kpiValue}>{Number(summary.admittedCount ?? 0)}</strong>
            <span className={styles.kpiHint}>
              {Number(summary.unclearInpatientCount ?? 0)} {t("folios.uncleared").toLowerCase()}
            </span>
            </div>
          </div>
          <div className={`${styles.kpiCard} ${drawn.kpi}`}>
            <span className={drawn.kpiIcon}><Activity aria-hidden="true" /></span>
            <div>
            <span className={styles.kpiLabel}>{t("folios.kpiWip")}</span>
            <strong className={styles.kpiValue}>
              <Money minor={summary.totalWipMinor ?? 0} currency={cur} />
            </strong>
            <span className={styles.kpiHint}>SYSCOHADA 4181</span>
            </div>
          </div>
          <div className={`${styles.kpiCard} ${drawn.kpi}`}>
            <span className={drawn.kpiIcon}><FileCheck aria-hidden="true" /></span>
            <div>
            <span className={styles.kpiLabel}>{t("folios.kpiBilledDue")}</span>
            <strong className={styles.kpiValue}>
              <Money minor={summary.totalBilledDueMinor ?? 0} currency={cur} />
            </strong>
            <span className={styles.kpiHint}>SYSCOHADA 4111</span>
            </div>
          </div>
          <div className={`${styles.kpiCard} ${drawn.kpi} ${drawn.ok}`}>
            <span className={drawn.kpiIcon}><Wallet aria-hidden="true" /></span>
            <div>
            <span className={styles.kpiLabel}>{t("folios.kpiDeposits")}</span>
            <strong className={styles.kpiValue}>
              <Money minor={summary.totalDepositsHeldMinor ?? 0} currency={cur} />
            </strong>
            <span className={styles.kpiHint}>SYSCOHADA 4191</span>
            </div>
          </div>
          <div className={`${styles.kpiCard} ${drawn.kpi} ${drawn.warn}`}>
            <span className={drawn.kpiIcon}><CircleAlert aria-hidden="true" /></span>
            <div>
            <span className={styles.kpiLabel}>{t("folios.kpiNetDebt")}</span>
            <strong className={styles.kpiValue}>
              <Money minor={summary.totalNetOutstandingMinor ?? 0} currency={cur} />
            </strong>
            <span className={styles.kpiHint}>4181 + 4111 − 4191</span>
            </div>
          </div>
        </div>

        <div className={styles.toolbar}>
          <div className={`${styles.queueTabs} ${drawn.chips}`} role="group" aria-label={t("folios.title")}>
            {(
              [
                ["ALL", t("folios.filterAll")],
                ["INPATIENTS", t("folios.filterInpatients")],
                ["UNCLEARED", t("folios.filterUncleared")],
                ["OVER_CREDIT", t("folios.filterOverCredit")],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={styles.queueTab}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className={styles.searchInput}>
            <Field id="folios-q" label={t("s04.patient")}>
              <input
                id="folios-q"
                type="search"
                className={styles.input}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("common.search")}
              />
            </Field>
          </div>
        </div>

        {actionFailure && <FailureView failure={actionFailure} />}
        {actionBanner && (
          <p role="status" className={styles.notice}>
            {actionBanner}
          </p>
        )}

        {worklist.loading && !worklist.data ? (
          <Loading />
        ) : worklist.failure ? (
          <FailureView failure={worklist.failure} onRetry={worklist.reload} />
        ) : items.length === 0 ? (
          <Empty />
        ) : (
          <div className="list-rows-wrap">
            <table className="list-rows">
              <caption className={styles.hint}>{t("folios.title")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("s04.patient")}</th>
                  <th scope="col">{t("folios.wardBed")}</th>
                  <th scope="col" className={styles.num}>
                    {t("folios.wipShort")}
                  </th>
                  <th scope="col" className={styles.num}>
                    {t("folios.billedDue")}
                  </th>
                  <th scope="col" className={styles.num}>
                    {t("folios.outstandingDebt")}
                  </th>
                  <th scope="col" className={styles.num}>
                    {t("folios.deposits")}
                  </th>
                  <th scope="col" className={styles.num}>
                    {t("folios.netPayable")}
                  </th>
                  <th scope="col">{t("common.status")}</th>
                  <th scope="col">{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => {
                  const isSelected = row.accountId === selectedId;
                  const outDebt = Number(row.outstandingDebtMinor ?? (Number(row.unbilledWipMinor ?? 0) + Number(row.billedDueMinor ?? 0)));
                  return (
                    <tr key={row.accountId} data-handed={isSelected || undefined}>
                      <td data-label={t("s04.patient")} data-primary="">
                        <div className={styles.compactStack}>
                          <strong>{row.patientName}</strong>
                          {row.latestCareLabel && (
                            <span className={styles.hint}>
                              {row.latestCareLabel} · <When value={row.latestCareAt} />
                            </span>
                          )}
                        </div>
                      </td>
                      <td data-label={t("folios.wardBed")}>
                        {row.isAdmitted ? (
                          <div className={styles.compactStack}>
                            <span className={styles.statusLine}>
                              <BedDouble size={14} aria-hidden="true" />
                              <strong>
                                {row.wardCode} · {row.bedCode}
                              </strong>
                            </span>
                            {row.dischargeProposed && (
                              <span className={`${styles.badge} ${styles.warn}`}>{t("folios.dischargeProposed")}</span>
                            )}
                          </div>
                        ) : (
                          <span className={styles.hint}>{t("folios.outpatientTag")}</span>
                        )}
                      </td>
                      <td className={styles.num} data-label={t("folios.wipShort")}>
                        <Money minor={row.unbilledWipMinor ?? 0} currency={row.currency} />
                      </td>
                      <td className={styles.num} data-label={t("folios.billedDue")}>
                        <Money minor={row.billedDueMinor ?? 0} currency={row.currency} />
                      </td>
                      <td className={styles.num} data-label={t("folios.outstandingDebt")}>
                        <strong>
                          <Money minor={outDebt} currency={row.currency} />
                        </strong>
                      </td>
                      <td className={styles.num} data-label={t("folios.deposits")}>
                        <Money minor={row.depositsHeldMinor ?? 0} currency={row.currency} />
                      </td>
                      <td className={styles.num} data-label={t("folios.netPayable")}>
                        <strong>
                          <Money minor={row.netPayableMinor ?? 0} currency={row.currency} />
                        </strong>
                      </td>
                      <td data-label={t("common.status")}>
                        <span className={`${styles.badge} ${row.cleared ? styles.ok : styles.warn}`}>
                          <span className={styles.statusLine}>
                            {row.cleared ? (
                              <CheckCircle2 size={13} aria-hidden="true" />
                            ) : (
                              <CircleAlert size={13} aria-hidden="true" />
                            )}
                            {row.cleared ? t("folios.cleared") : t("folios.uncleared")}
                          </span>
                        </span>
                      </td>
                      <td data-label={t("common.actions")} data-action="">
                        <button
                          type="button"
                          className="button-open"
                          aria-haspopup="dialog"
                          onClick={() => {
                            setSelectedId(row.accountId);
                            setPanelOpen(true);
                            setPrintedDoc(null);
                            setActionFailure(null);
                          }}
                        >
                          <Eye size={15} aria-hidden="true" />
                          {t("folios.inspect")}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <DetailPanel
        open={panelOpen && !!selectedId}
        onClose={() => setPanelOpen(false)}
        title={`${t("folios.inspectorTitle")} — ${d.patientName || "…"}`}
        closeLabel={lang === "fr" ? "Fermer" : "Close"}
        wide
      >
      {selectedId && (
        <section aria-label={t("folios.inspectorTitle")}>
          <div className={styles.toolbar}>
            <div>
              <p className={styles.hint}>
                {bedInfo
                  ? `${bedInfo.wardCode} · ${bedInfo.bed}${bedInfo.acuity ? ` (${bedInfo.acuity})` : ""}`
                  : t("folios.outpatientTag")}{" "}
                · {currencyName(d.currency || cur)} ·{" "}
                <span className={m.cleared ? styles.ok : styles.warn}>
                  {m.cleared ? t("folios.cleared") : t("folios.uncleared")}
                </span>
              </p>
            </div>
            <div className={styles.row}>
              {bedInfo && (
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSecondary}`}
                  disabled={busyAction}
                  onClick={handlePostBedDay}
                >
                  <Plus size={15} aria-hidden="true" />
                  {t("folios.postBedDay")}
                </button>
              )}
              <button
                type="button"
                className={styles.btn}
                disabled={busyAction || Number(m.unbilledCount ?? 0) === 0}
                onClick={() => setConfirmInterim(true)}
              >
                <FileCheck size={15} aria-hidden="true" />
                {t("folios.issueInterim")}
              </button>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                disabled={busyAction || detail.data?.status !== "OPEN" || Number(selected?.unbilledWipMinor ?? m.unbilledWipMinor ?? 0) <= 0}
                onClick={handleDraftInvoice}
              >
                <FileCheck size={15} aria-hidden="true" />
                {t("folios.draftInvoice")}
              </button>
              {latestUnpaidInv && (
                <button
                  type="button"
                  className={styles.btn}
                  onClick={() => flow.go("S04", {invoiceId: String(latestUnpaidInv.invoiceId)})}
                >
                  <Banknote size={15} aria-hidden="true" />
                  {t("folios.payRemaining")}
                </button>
              )}
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                disabled={busyAction}
                onClick={handlePreviewSummary}
              >
                <Eye size={15} aria-hidden="true" />
                {t("folios.previewSummary")}
              </button>
              {m.cleared && (
                <button
                  type="button"
                  className={styles.btn}
                  disabled={busyAction}
                  onClick={handleDischargeReceipt}
                >
                  <ShieldCheck size={15} aria-hidden="true" />
                  {t("folios.dischargeReceipt")}
                </button>
              )}
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                disabled={busyAction}
                onClick={handlePrintStatement}
              >
                <Printer size={15} aria-hidden="true" />
                {t("s01.statement")}
              </button>
            </div>
          </div>

          <PrintPreview doc={printedDoc} title={printedTitle || t("s01.statement")} onClose={() => setPrintedDoc(null)} />

          {detail.loading && !detail.data?.accountId ? (
            <Loading />
          ) : detail.failure ? (
            <FailureView failure={detail.failure} onRetry={detail.reload} />
          ) : (
            <>
              <div className={`${styles.kpiRow} ${drawn.kpis}`}>
                <div className={styles.kpiCard}>
                  <span className={styles.kpiLabel}>{t("folios.grossCare")}</span>
                  <strong className={styles.kpiValue}>
                    <Money minor={m.grossCareMinor ?? 0} currency={d.currency || cur} />
                  </strong>
                </div>
                <div className={styles.kpiCard}>
                  <span className={styles.kpiLabel}>{t("folios.wipShort")}</span>
                  <strong className={styles.kpiValue}>
                    <Money minor={m.unbilledWipMinor ?? 0} currency={d.currency || cur} />
                  </strong>
                </div>
                <div className={styles.kpiCard}>
                  <span className={styles.kpiLabel}>{t("folios.insured")}</span>
                  <strong className={styles.kpiValue}>
                    <Money minor={m.insuredMinor ?? 0} currency={d.currency || cur} />
                  </strong>
                </div>
                <div className={styles.kpiCard}>
                  <span className={styles.kpiLabel}>{t("folios.deposits")}</span>
                  <strong className={styles.kpiValue}>
                    <Money minor={m.depositsHeldMinor ?? 0} currency={d.currency || cur} />
                  </strong>
                </div>
                <div className={styles.kpiCard}>
                  <span className={styles.kpiLabel}>{t("folios.netPayable")}</span>
                  <strong className={styles.kpiValue}>
                    <Money minor={m.netPayableMinor ?? 0} currency={d.currency || cur} />
                  </strong>
                </div>
              </div>

              <div className={styles.splitGrid}>
                <div className={styles.subCard}>
                  <h3>
                    <Wallet size={16} aria-hidden="true" /> {t("folios.collectDeposit")}
                  </h3>
                  <form className={styles.grid} onSubmit={handleCollectDeposit}>
                    <Field id="dep-tender" label={t("s04.tender")}>
                      <select
                        id="dep-tender"
                        className={styles.input}
                        value={depTender}
                        onChange={(e) => setDepTender(e.target.value)}
                      >
                        {activeTenders.map((x) => (
                          <option key={x.code} value={x.code}>
                            {opt(String(x.code))}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <AmountField
                      id="dep-amount"
                      label={`${t("common.amount")} ${currencyName(d.currency || cur)}`}
                      value={depAmount}
                      onChange={setDepAmount}
                      amount={depAmt}
                      error={depMinor !== null && depMinor <= 0 ? t("amount.positive") : null}
                    />
                    {!depIsCash && (
                      <Field id="dep-ext" label={t("s04.external")}>
                        <input
                          id="dep-ext"
                          className={styles.input}
                          value={depExt}
                          onChange={(e) => setDepExt(e.target.value)}
                          maxLength={100}
                          required={!depTt?.requiresGateway}
                        />
                      </Field>
                    )}
                    <Field id="dep-note" label={t("folios.depositNote")}>
                      <input
                        id="dep-note"
                        className={styles.input}
                        value={depNote}
                        onChange={(e) => setDepNote(e.target.value)}
                        maxLength={140}
                      />
                    </Field>
                    <FormActions
                      primary={t("folios.depositSubmit")}
                      disabled={depInvalid || busyAction}
                      busy={busyAction}
                      busyLabel={t("common.working")}
                      primaryClassName={styles.btn}
                    />
                  </form>
                </div>

                <div className={styles.subCard}>
                  <h3>
                    <ShieldCheck size={16} aria-hidden="true" /> {t("folios.depositsList")}
                  </h3>
                  {deposits.length === 0 ? (
                    <Empty />
                  ) : (
                    <div className={styles.tableWrap}>
                      <table className={styles.table}>
                        <caption className={styles.hint}>{t("folios.depositsList")}</caption>
                        <thead>
                          <tr>
                            <th scope="col">{t("s05.number")}</th>
                            <th scope="col">{t("s04.tender")}</th>
                            <th scope="col" className={styles.num}>
                              {t("common.amount")}
                            </th>
                            <th scope="col">{t("common.actions")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {deposits.map((dep) => (
                            <tr key={dep.depositId}>
                              <td>
                                <strong>{dep.receiptNumber}</strong>
                                <span className={styles.refSub}>
                                  <When value={dep.issuedAt} />
                                </span>
                              </td>
                              <td>{opt(String(dep.tenderCode))}</td>
                              <td className={styles.num}>
                                <Money minor={dep.amountMinor} currency={dep.currency} />
                                {Number(dep.appliedMinor || 0) > 0 && (
                                  <span className={styles.refSub}>
                                    {t("folios.applied")} <Money minor={dep.appliedMinor} currency={dep.currency} />
                                  </span>
                                )}
                                {Number(dep.refundedMinor || 0) > 0 && (
                                  <span className={styles.refSub}>
                                    {t("folios.refunded")} <Money minor={dep.refundedMinor} currency={dep.currency} />
                                  </span>
                                )}
                                {dep.availableMinor !== undefined && (
                                  <span className={styles.refSub}>
                                    {t("folios.available")} <Money minor={dep.availableMinor} currency={dep.currency} />
                                  </span>
                                )}
                              </td>
                              <td>
                                <div className={styles.row}>
                                {Number(dep.availableMinor || 0) > 0 && dueInvoices.length > 0 && (
                                  <button
                                    type="button"
                                    className={styles.btn}
                                    disabled={busyAction}
                                    onClick={() => openDepDlg("apply", dep)}
                                  >
                                    <FileCheck size={14} aria-hidden="true" />
                                    {t("folios.applyDeposit")}
                                  </button>
                                )}
                                {Number(dep.availableMinor || 0) > 0 && (
                                  <button
                                    type="button"
                                    className={`${styles.btn} ${styles.btnSecondary}`}
                                    disabled={busyAction}
                                    onClick={() => openDepDlg("refund", dep)}
                                  >
                                    <Undo2 size={14} aria-hidden="true" />
                                    {t("folios.refundDeposit")}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className={`${styles.btn} ${styles.btnSecondary}`}
                                  disabled={busyAction}
                                  onClick={() => handlePrintDeposit(String(dep.depositId))}
                                >
                                  <Printer size={14} aria-hidden="true" />
                                  {t("folios.printDeposit")}
                                </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              <h3>{t("folios.itemization")}</h3>
              {charges.length === 0 ? (
                <Empty />
              ) : (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <caption className={styles.hint}>{t("folios.itemization")}</caption>
                    <thead>
                      <tr>
                        <th scope="col">{t("s04.origin")}</th>
                        <th scope="col">{t("s04.item")}</th>
                        <th scope="col" className={styles.num}>
                          {t("s02.qty")}
                        </th>
                        <th scope="col" className={styles.num}>
                          {t("s02.net")}
                        </th>
                        <th scope="col" className={styles.num}>
                          {t("s02.tax")}
                        </th>
                        <th scope="col">{t("common.status")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {charges.map((c) => {
                        const srcKey = `folios.src${String(c.sourceKind || "CLINICAL")}`;
                        return (
                          <tr key={c.chargeId}>
                            <td>
                              <span className={styles.folioChip}>{t(srcKey)}</span>
                              <span className={styles.refSub}>{c.sourceRef}</span>
                            </td>
                            <td>
                              <strong>{c.description || c.chargeCode}</strong>
                              <span className={styles.refSub}>
                                {c.createdBy || "Clinicien"} · <When value={c.createdAt} />
                              </span>
                            </td>
                            <td className={styles.num}>{c.quantity}</td>
                            <td className={styles.num}>
                              <Money minor={c.netMinor} currency={c.currency} />
                            </td>
                            <td className={styles.num}>
                              <Money minor={c.taxMinor ?? 0} currency={c.currency} />
                            </td>
                            <td>
                              <Badge status={c.status} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </section>
      )}
      </DetailPanel>

      <Confirm
        open={confirmInterim}
        title={t("folios.issueInterim")}
        body={t("folios.issueInterimBody")}
        confirmLabel={t("common.confirm")}
        busy={busyAction}
        onCancel={() => setConfirmInterim(false)}
        onConfirm={handleInterimBill}
      />

      <Confirm
        open={depDlg !== null}
        title={depDlg?.kind === "apply" ? t("folios.applyTitle") : t("folios.refundTitle")}
        body={depDlg?.kind === "apply" ? t("folios.applyBody") : t("folios.refundBody")}
        confirmLabel={depDlg?.kind === "apply" ? t("folios.applyDeposit") : t("folios.refundDeposit")}
        busy={busyAction}
        disabled={dlgInvalid}
        onCancel={() => setDepDlg(null)}
        onConfirm={handleDepDlg}
      >
        {depDlg?.kind === "apply" && (
          <Field id="dep-dlg-inv" label={t("folios.applyInvoice")}>
            <select id="dep-dlg-inv" className={styles.input} value={dlgInvoice} onChange={(e) => setDlgInvoice(e.target.value)} required>
              {dueInvoices.map((i) => (
                <option key={String(i.invoiceId)} value={String(i.invoiceId)}>
                  {t("folios.applyOption", {
                    number: String(i.invoiceNumber || i.invoiceId),
                    due: formatMinor(String(i.patientDueMinor ?? 0), digits[String(i.currency)] ?? 0, String(i.currency ?? ""), lang),
                  })}
                </option>
              ))}
            </select>
          </Field>
        )}
        <AmountField
          id="dep-dlg-amt"
          label={`${t("common.amount")} ${dlgAmt.currency ? currencyName(dlgAmt.currency) : ""}`.trim()}
          value={dlgAmount}
          onChange={setDlgAmount}
          amount={dlgAmt}
          error={dlgError}
        />
        {depDlg?.kind === "refund" && (
          <Field id="dep-dlg-reason" label={t("common.reason")}>
            <input id="dep-dlg-reason" className={styles.input} value={dlgReason} onChange={(e) => setDlgReason(e.target.value)} maxLength={240} required />
          </Field>
        )}
      </Confirm>
    </>
  );
}
