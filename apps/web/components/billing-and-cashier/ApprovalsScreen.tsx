"use client";
import {ArrowRight,Check,ShieldCheck,X} from "lucide-react";
import drawn from "./drawn.module.css";
import {useState} from "react";
import type {ReactNode} from "react";
import {call} from "../../lib/billing-and-cashier/client";
import type {Failure,Result} from "../../lib/billing-and-cashier/client";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {Confirm,Empty,FailureView,Field,Loading,Money,styles,useBilling,useBillingFlow,useLoad,When} from "./ui";

/** A row as the billing service returns it: the fields this screen reads, by name. Any other field stays unknown until it is checked. */
type Row={
  [key:string]:unknown;
  chargeCode:string;chargeId:string;currency:string;description:string;discountRequestBasis:string;patientRef:string;
  amountMinor:number;discountRequestedMinor:number;expectedCashMinor:number;quantity:number;totalMinor:number;
};
const CONFIG_KINDS = ["currencies","ledger-accounts","system-accounts","tax-rates","charge-codes","tariff-prices","tender-types","clearance-policies","service-tariffs"] as const;
const none = Promise.resolve({ok: true as const, status: 200, data: [] as Row[]});

/** One server action at a time; the client keeps one idempotency key per intent (see lib/billing-and-cashier/intent-key.ts). */
function useDecision() {
 const [busy, setBusy] = useState(false);
 const [failure, setFailure] = useState<Failure | null>(null);
 async function run<T>(fn: () => Promise<Result<T>>, ok: () => void) {
  if (busy) return; setBusy(true); setFailure(null);
  const r = await fn(); setBusy(false);
  if (!r.ok) { setFailure(r); return; }
  ok();
 }
 return {busy, failure, run, clear: () => setFailure(null)};
}

/**
 * The billing approvals inbox: everything waiting for a second person, in one place. Discount requests are decided here (approve applies
 * the requested amount unchanged; reject needs a reason). The other items open the page where that step is taken. Each section is shown
 * only to a person who holds the matching approval permission, and an item the person proposed is shown as waiting for a colleague.
 */
export function ApprovalsScreen() {
 const {t} = useBilling(); const {can, go} = useBillingFlow();
 const act = useDecision();
 const [done, setDone] = useState(0);
 const [dlg, setDlg] = useState<{decision: "APPROVE" | "REJECT"; row: Row} | null>(null);
 const [note, setNote] = useState("");
 // A checker's queue stays current; it pauses while a decision is open.
 useAutoRefresh(() => setDone(n => n + 1), !dlg && !act.busy, 30000);
 const discounts = useLoad<Row[]>(s => can("m19:discount_approve") ? call("GET", "worklists/discount-requests", {signal: s}) : none, [done, can]);
 const refunds = useLoad<Row[]>(s => can("m19:refund_approve") ? call("GET", "refunds", {signal: s, query: {status: "REQUESTED"}}) : none, [done, can]);
 const shifts = useLoad<Row[]>(s => can("m19:shift_approve") ? call("GET", "shifts", {signal: s, query: {status: "SUBMITTED"}}) : none, [done, can]);
 const drafts = useLoad<Row[]>(s => can("m19:issue") ? call("GET", "invoices", {signal: s, query: {status: "DRAFT", limit: 50}}) : none, [done, can]);
 const disputes = useLoad<Row[]>(s => can("m19:dispute_resolve") ? call("GET", "disputes", {signal: s}) : none, [done, can]);
 const config = useLoad<Row[]>(async s => {
  if (!can("m19:config_approve")) return none;
  const parts = await Promise.all([...CONFIG_KINDS.map(k => call<Row[]>("GET", "config/" + k, {signal: s}).then(r => ({k, r}))), call<Row[]>("GET", "print/templates", {signal: s}).then(r => ({k: "print-templates", r}))]);
  const failed = parts.find(p => !p.r.ok);
  if (failed && !failed.r.ok) return failed.r;
  return {ok: true as const, status: 200, data: parts.flatMap(p => p.r.ok ? (p.r.data ?? []).filter(x => x.status === "DRAFT").map(x => ({...x, kind: p.k})) : [])};
 }, [done, can]);
 const names = usePatientNames((discounts.data ?? []).map(d => d.patientRef));
 const openDisputes = (disputes.data ?? []).filter(d => d.status === "OPEN");
 const decide = () => {
  if (!dlg) return;
  void act.run(() => call("POST", "charges/" + dlg.row.chargeId + "/discount/decision", {body: {decision: dlg.decision, note: note.trim() || undefined, expectedVersion: dlg.row.version}}),
   () => { setDlg(null); setNote(""); setDone(n => n + 1); });
 };
 const sections = [can("m19:discount_approve"), can("m19:refund_approve"), can("m19:shift_approve"), can("m19:issue"), can("m19:dispute_resolve"), can("m19:config_approve")];
 return <>
  <section className={styles.panel} aria-labelledby="ap-t"><h2 id="ap-t">{t("approvals.title")}</h2><p className={drawn.note}><ShieldCheck aria-hidden="true"/><span>{t("approvals.note")}</span></p>
   {!sections.some(Boolean) && <p className={styles.notice}>{t("approvals.nothingForYou")}</p>}</section>

  {can("m19:discount_approve") && <section className={styles.panel} aria-labelledby="ap-d"><h2 id="ap-d">{t("approvals.discounts")}</h2>
   {discounts.loading ? <Loading/> : discounts.failure ? <FailureView failure={discounts.failure} onRetry={discounts.reload}/> : (discounts.data ?? []).length === 0 ? <Empty/> :
    <div className="list-rows-wrap"><table className="list-rows"><caption className={styles.hint}>{t("approvals.discountsNote")}</caption>
     <thead><tr><th scope="col">{t("s04.patient")}</th><th scope="col">{t("s02.code")}</th><th scope="col" className={styles.num}>{t("approvals.gross")}</th><th scope="col" className={styles.num}>{t("s02.discountAmount")}</th><th scope="col">{t("s02.discountBasis")}</th><th scope="col">{t("approvals.requested")}</th><th scope="col">{t("common.actions")}</th></tr></thead>
     <tbody>{(discounts.data ?? []).map(d => {const mine = d.requestedByMe === true || d.capturedByMe === true; return <tr key={d.chargeId}>
      <td data-primary>{names(d.patientRef)}</td><td>{d.description || d.chargeCode} × {d.quantity}</td>
      <td className={styles.num}><Money minor={Number(d.unitPriceMinor) * Number(d.quantity)} currency={d.currency}/></td>
      <td className={styles.num}><Money minor={d.discountRequestedMinor} currency={d.currency}/></td><td>{d.discountRequestBasis}</td><td data-time><When value={d.requestedAt}/></td>
      <td data-action>{mine ? <span className={styles.hint}>{t(d.requestedByMe ? "approvals.yourRequest" : "approvals.yourCharge")}</span> : <div className={styles.row}>
       <button type="button" className={styles.btn} disabled={act.busy} onClick={() => { act.clear(); setNote(""); setDlg({decision: "APPROVE", row: d}); }}><Check aria-hidden="true"/>{t("approvals.approveDiscount")}</button>
       <button type="button" className={`${styles.btn} ${styles.btnDanger}`} disabled={act.busy} onClick={() => { act.clear(); setNote(""); setDlg({decision: "REJECT", row: d}); }}><X aria-hidden="true"/>{t("approvals.rejectDiscount")}</button></div>}</td></tr>;})}</tbody></table></div>}
  </section>}

  <Waiting show={can("m19:refund_approve")} id="ap-r" title={t("approvals.refunds")} load={refunds} rows={refunds.data ?? []} open={() => go("S06")}
   line={r => <><Money minor={r.amountMinor} currency={r.currency}/> · {r.reason} · <When value={r.requestedAt}/></>}/>
  <Waiting show={can("m19:shift_approve")} id="ap-s" title={t("approvals.shifts")} load={shifts} rows={(shifts.data ?? []).filter(s => s.canClose !== false)} open={() => go("S07")}
   line={s => <>{s.currency} · {t("s07.expected")}: <Money minor={s.expectedCashMinor ?? 0} currency={s.currency}/> · <When value={s.submittedAt ?? s.openedAt}/></>}/>
  <Waiting show={can("m19:issue")} id="ap-i" title={t("approvals.invoices")} load={drafts} rows={drafts.data ?? []} open={() => go("S03")}
   line={i => <>{i.invoiceNumber || t("approvals.draftInvoice")} · <Money minor={i.totalMinor ?? 0} currency={i.currency}/></>}/>
  <Waiting show={can("m19:dispute_resolve")} id="ap-q" title={t("approvals.disputes")} load={disputes} rows={openDisputes} open={() => go("S03")}
   line={d => <>{d.reason} · <When value={d.raisedAt}/></>}/>
  <Waiting show={can("m19:config_approve")} id="ap-c" title={t("approvals.config")} load={config} rows={config.data ?? []} open={() => go("setup")}
   line={c => <>{t("kind." + c.kind)} · {c.proposedByMe === true ? t("setup.proposedByYou") : t("setup.proposedByColleague")}</>}/>

  <Confirm open={!!dlg} title={dlg?.decision === "APPROVE" ? t("approvals.approveDiscount") : t("approvals.rejectDiscount")}
   body={dlg?.decision === "APPROVE" ? t("approvals.approveBody") : t("approvals.rejectBody")}
   confirmLabel={dlg?.decision === "APPROVE" ? t("approvals.approveDiscount") : t("approvals.rejectDiscount")} danger={dlg?.decision === "REJECT"}
   busy={act.busy} disabled={dlg?.decision === "REJECT" && note.trim() === ""} onCancel={() => setDlg(null)} onConfirm={decide}>
   {dlg && <p className={styles.hint}>{dlg.row.description || dlg.row.chargeCode}: <Money minor={dlg.row.discountRequestedMinor} currency={dlg.row.currency}/> · {dlg.row.discountRequestBasis}</p>}
   <Field id="ap-note" label={dlg?.decision === "REJECT" ? t("common.reason") : t("approvals.noteOptional")}><input id="ap-note" className={styles.input} value={note} onChange={e => setNote(e.target.value)} maxLength={240} required={dlg?.decision === "REJECT"}/></Field>
   <div aria-live="polite">{act.failure && <FailureView failure={act.failure}/>}</div>
  </Confirm>
 </>;
}

function Waiting({show, id, title, load, rows, open, line}: {show: boolean; id: string; title: string; load: {loading: boolean; failure?: Failure; reload: () => void}; rows: Row[]; open: () => void; line: (r: Row) => ReactNode}) {
 const {t} = useBilling();
 if (!show) return null;
 return <section className={styles.panel} aria-labelledby={id}><div className={styles.toolbar}><h2 id={id}>{title} ({load.loading ? "…" : rows.length})</h2>
  {rows.length > 0 && <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={open}><ArrowRight aria-hidden="true"/>{t("approvals.open")}</button>}</div>
  {load.loading ? <Loading/> : load.failure ? <FailureView failure={load.failure} onRetry={load.reload}/> : rows.length === 0 ? <p className={styles.hint}>{t("approvals.none")}</p> :
   <ul className={styles.stack}>{rows.slice(0, 10).map((r, i) => <li key={String(r.refundId ?? r.shiftId ?? r.invoiceId ?? r.disputeId ?? r.code ?? r.templateId ?? i)}>{line(r)}</li>)}</ul>}
 </section>;
}
