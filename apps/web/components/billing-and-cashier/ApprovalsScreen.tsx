"use client";
import {ArrowRight,Check,ShieldCheck,X} from "lucide-react";
import drawn from "./drawn-classes";
import {useMemo,useState} from "react";
import {call} from "../../lib/billing-and-cashier/client";
import type {Failure,Result} from "../../lib/billing-and-cashier/client";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {decimalsFor} from "../../lib/billing-and-cashier/amount";
import {Confirm,FailureView,Field,Loading,Money,styles,useBilling,useBillingFlow,useLoad,When} from "./ui";
import {DBars,DCard,DGrid,DList,DRing,DShortcuts,NotBuilt,StatePill,Who,shortMinor,useMinor,type Point} from "./DrawnKit";

/** A row as the billing service returns it: the fields this screen reads, by name. Any other field stays unknown until it is checked. */
type Row={
  [key:string]:unknown;
  chargeCode:string;chargeId:string;currency:string;description:string;discountRequestBasis:string;patientRef:string;
  amountMinor:number;discountRequestedMinor:number;expectedCashMinor:number;quantity:number;totalMinor:number;
};
const CONFIG_KINDS = ["currencies","ledger-accounts","system-accounts","tax-rates","charge-codes","tariff-prices","tender-types","clearance-policies","service-tariffs"] as const;
const none = Promise.resolve({ok: true as const, status: 200, data: [] as Row[]});

/** Words of the drawn page (English and French); the shared billing dictionary keeps the decision wording. */
const TX = {
 en: {list: "Requests", waiting: "Waiting", approved: "Approved", refused: "Refused", settled: "Paid out", request: "Request", patient: "Patient", amount: "Amount",
  reason: "Reason", askedBy: "Asked by", state: "State", actions: "Actions", discount: "Discount", refund: "Refund", shifts: "Shifts to close", drafts: "Draft invoices",
  disputes: "Disputes", prices: "Price changes", setup: "Setup proposals", toCheck: "Mobile money, card and bank payments to check", nothingToCheck: "Nothing to check",
  check: "Check", byKind: "Requests by kind", number: "Number", byState: "Amount asked, by state",
  creditNotBuilt: "Credit, exemption and cancellation requests: to be built. Only discounts and refunds have an approval in the billing service today."},
 fr: {list: "Demandes", waiting: "En attente", approved: "Approuvée", refused: "Refusée", settled: "Versée", request: "Demande", patient: "Patient", amount: "Montant",
  reason: "Motif", askedBy: "Demandé par", state: "État", actions: "Actions", discount: "Remise", refund: "Remboursement", shifts: "Sessions à clôturer", drafts: "Factures en brouillon",
  disputes: "Contestations", prices: "Changements de prix", setup: "Propositions de paramétrage", toCheck: "Paiements mobile money, carte et banque à vérifier", nothingToCheck: "Rien à vérifier",
  check: "Vérifier", byKind: "Demandes par type", number: "Nombre", byState: "Montants demandés, par état",
  creditNotBuilt: "Demandes de crédit, d’exonération et d’annulation : à construire. Seules les remises et les remboursements ont une approbation dans le service de facturation aujourd’hui."}
};
type Item = {key: string; kind: "discount" | "refund"; row: Row; patient: string; minor: number; currency: string; reason: string; by: string; state: "waiting" | "approved" | "refused" | "settled"};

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
 * Approvals, as drawn (1-cashier-billing-finance.html): shortcut counts of the other second-person steps, one list of discount and refund requests
 * (search, state chips, worded row actions), payments whose outcome must be checked, and two charts. Discount requests are decided here (approve
 * applies the requested amount unchanged; reject needs a reason); the other steps open the page where they are taken. Each part is read only for a
 * person who holds the matching permission, and an item the person proposed is shown as waiting for a colleague.
 */
export function ApprovalsScreen() {
 const {t, lang, digits} = useBilling(); const {can, go} = useBillingFlow();
 const x = lang === "fr" ? TX.fr : TX.en;
 const act = useDecision();
 const minor = useMinor();
 const directory = useStaffDirectory();
 const [done, setDone] = useState(0);
 const [dlg, setDlg] = useState<{decision: "APPROVE" | "REJECT"; row: Row} | null>(null);
 const [note, setNote] = useState("");
 const [query, setQuery] = useState("");
 const [chip, setChip] = useState("all");
 // A checker's queue stays current; it pauses while a decision is open.
 useAutoRefresh(() => setDone(n => n + 1), !dlg && !act.busy, 30000);
 const discounts = useLoad<Row[]>(s => can("m19:discount_approve") ? call("GET", "worklists/discount-requests", {signal: s}) : none, [done, can]);
 const refunds = useLoad<Row[]>(s => can("m19:refund_approve") ? call("GET", "refunds", {signal: s}) : none, [done, can]);
 const shifts = useLoad<Row[]>(s => can("m19:shift_approve") ? call("GET", "shifts", {signal: s, query: {status: "SUBMITTED"}}) : none, [done, can]);
 const drafts = useLoad<Row[]>(s => can("m19:issue") ? call("GET", "invoices", {signal: s, query: {status: "DRAFT", limit: 50}}) : none, [done, can]);
 const disputes = useLoad<Row[]>(s => can("m19:dispute_resolve") ? call("GET", "disputes", {signal: s}) : none, [done, can]);
 const toCheck = useLoad<Row[]>(s => can("m19:read") ? call("GET", "payments", {signal: s, query: {status: "UNKNOWN_PENDING_LOOKUP"}}) : none, [done, can]);
 const config = useLoad<{kind: string; n: number}[]>(async s => {
  if (!can("m19:config_approve")) return {ok: true as const, status: 200, data: []};
  const parts = await Promise.all([...CONFIG_KINDS.map(k => call<{total: number} | Row[]>("GET", "config/" + k + "/page", {signal: s, query: {status: "DRAFT", limit: 1}}).then(r => ({k: k as string, r}))), call<{total: number} | Row[]>("GET", "print/templates", {signal: s}).then(r => ({k: "print-templates", r}))]);
  const failed = parts.find(p => !p.r.ok);
  if (failed && !failed.r.ok) return failed.r;
  return {ok: true as const, status: 200, data: parts.map(p => ({kind: p.k, n: !p.r.ok ? 0 : Array.isArray(p.r.data) ? p.r.data.filter(x => x.status === "DRAFT").length : p.r.data.total}))};
 }, [done, can]);
 const names = usePatientNames((discounts.data ?? []).map(d => d.patientRef));
 const asker = (id: unknown) => {const e = directory.find(typeof id === "string" ? id : ""); return e?.displayName?.trim() || "—";};
 const items: Item[] = useMemo(() => [
  ...(discounts.data ?? []).map(d => ({key: "d" + d.chargeId, kind: "discount" as const, row: d, patient: names(d.patientRef), minor: Number(d.discountRequestedMinor), currency: d.currency,
   reason: String(d.discountRequestBasis ?? ""), by: d.requestedByMe === true ? t("approvals.yourRequest") : asker(d.requestedBy), state: "waiting" as const})),
  ...(refunds.data ?? []).map(r => ({key: "r" + String(r.refundId), kind: "refund" as const, row: r, patient: "—", minor: Number(r.amountMinor), currency: r.currency,
   reason: String(r.reason ?? ""), by: asker(r.requestedBy),
   state: (r.status === "REQUESTED" ? "waiting" : r.status === "REJECTED" ? "refused" : r.status === "SETTLED" ? "settled" : "approved") as Item["state"]}))
 // eslint-disable-next-line react-hooks/exhaustive-deps
 ], [discounts.data, refunds.data, names, directory, t]);
 const stateWord = {waiting: x.waiting, approved: x.approved, refused: x.refused, settled: x.settled};
 const stateTone = {waiting: "warn", approved: "ok", refused: "urg", settled: "ok"} as const;
 const q = query.trim().toLowerCase();
 const shown = items.filter(i => (chip === "all" || i.state === chip) && (!q || [i.patient, i.reason, i.by, x[i.kind]].join(" ").toLowerCase().includes(q)));
 const chips = [{key: "all", label: lang === "fr" ? "Toutes" : "All", count: items.length}, ...(["waiting", "approved", "refused"] as const).map(k => ({key: k, label: stateWord[k], count: items.filter(i => i.state === k).length}))];
 const openDisputes = (disputes.data ?? []).filter(d => d.status === "OPEN");
 const decide = () => {
  if (!dlg) return;
  void act.run(() => call("POST", "charges/" + dlg.row.chargeId + "/discount/decision", {body: {decision: dlg.decision, note: note.trim() || undefined, expectedVersion: dlg.row.version}}),
   () => { setDlg(null); setNote(""); setDone(n => n + 1); });
 };
 // Charts in the main currency of the requests (never adding currencies together).
 const cur = Object.entries(items.reduce((m, i) => ({...m, [i.currency]: (m[i.currency] ?? 0) + 1}), {} as Record<string, number>)).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
 const byKind: Point[] = (["discount", "refund"] as const).map(k => [x[k], items.filter(i => i.kind === k).length] as Point).filter(p => p[1]);
 const byState: Point[] = (["waiting", "approved", "refused", "settled"] as const).map(k => [stateWord[k], items.filter(i => i.state === k && i.currency === cur).reduce((s, i) => s + i.minor, 0)] as Point).filter(p => p[1]);
 const sections = [can("m19:discount_approve"), can("m19:refund_approve"), can("m19:shift_approve"), can("m19:issue"), can("m19:dispute_resolve"), can("m19:config_approve")];
 const loading = discounts.loading || refunds.loading, failure = discounts.failure ?? refunds.failure;
 const count = (l: {loading: boolean}, n: number) => l.loading ? "…" : String(n);
 return <>
  <p className={drawn.note}><ShieldCheck aria-hidden="true"/><span>{t("approvals.note")}</span></p>
  {!sections.some(Boolean) && <p className={styles.notice}>{t("approvals.nothingForYou")}</p>}
  <DShortcuts items={[
   ...(can("m19:shift_approve") ? [{key: "shifts", label: x.shifts + ": " + count(shifts, (shifts.data ?? []).filter(s => s.canClose !== false).length), onClick: () => go("S07")}] : []),
   ...(can("m19:issue") ? [{key: "drafts", label: x.drafts + ": " + count(drafts, (drafts.data ?? []).length), onClick: () => go("S03")}] : []),
   ...(can("m19:dispute_resolve") ? [{key: "disputes", label: x.disputes + ": " + count(disputes, openDisputes.length), onClick: () => go("S03")}] : []),
   ...(can("m19:config_approve") ? [{key: "prices", label: x.prices + ": " + count(config, (config.data ?? []).filter(c => c.kind === "tariff-prices" || c.kind === "service-tariffs").reduce((n, c) => n + c.n, 0)), onClick: () => go("setup")},
    {key: "setup", label: x.setup + ": " + count(config, (config.data ?? []).filter(c => c.kind !== "tariff-prices" && c.kind !== "service-tariffs").reduce((n, c) => n + c.n, 0)), onClick: () => go("setup")}] : [])]}/>
  {(shifts.failure || drafts.failure || disputes.failure || config.failure) && <FailureView failure={(shifts.failure ?? drafts.failure ?? disputes.failure ?? config.failure)!} onRetry={() => setDone(n => n + 1)}/>}

  {(can("m19:discount_approve") || can("m19:refund_approve")) && <DList id="approvals" label={x.list} query={query} onQuery={setQuery} shown={shown.length} total={items.length} chips={chips} chip={chip} onChip={setChip}>
   {loading ? <Loading/> : failure ? <FailureView failure={failure} onRetry={() => setDone(n => n + 1)}/> : shown.length === 0 ? <p className={drawn.g + " " + drawn.pad}>{t("approvals.none")}</p> :
    <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{x.list}</caption>
     <thead><tr><th scope="col">{x.request}</th><th scope="col">{x.patient}</th><th scope="col" className={styles.num}>{x.amount}</th><th scope="col">{x.reason}</th><th scope="col">{x.askedBy}</th><th scope="col">{x.state}</th><th scope="col">{x.actions}</th></tr></thead>
     <tbody>{shown.map(i => {const d = i.row; const mine = i.kind === "discount" && (d.requestedByMe === true || d.capturedByMe === true); return <tr key={i.key}>
      <td data-primary><b>{x[i.kind]}</b><small className={drawn.small}>{i.kind === "discount" ? `${d.description || d.chargeCode} × ${d.quantity}` : String(d.refundId ?? "").slice(0, 8).toUpperCase()}</small></td>
      <td>{i.patient === "—" ? "—" : <Who name={i.patient}/>}</td>
      <td className={styles.num}><Money minor={i.minor} currency={i.currency}/></td><td>{i.reason || "—"}</td><td>{i.by}<small className={drawn.small}><When value={d.requestedAt}/></small></td>
      <td><StatePill text={stateWord[i.state]} tone={stateTone[i.state]}/></td>
      <td data-action>{i.kind === "refund" ? (i.state === "waiting" ? <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => go("S06")}><ArrowRight aria-hidden="true"/>{t("approvals.open")}</button> : null)
       : mine ? <span className={styles.hint}>{t(d.requestedByMe ? "approvals.yourRequest" : "approvals.yourCharge")}</span> : <div className={styles.row}>
       <button type="button" className={styles.btn} disabled={act.busy} onClick={() => { act.clear(); setNote(""); setDlg({decision: "APPROVE", row: d}); }}><Check aria-hidden="true"/>{t("approvals.approveDiscount")}</button>
       <button type="button" className={`${styles.btn} ${styles.btnDanger}`} disabled={act.busy} onClick={() => { act.clear(); setNote(""); setDlg({decision: "REJECT", row: d}); }}><X aria-hidden="true"/>{t("approvals.rejectDiscount")}</button></div>}</td></tr>;})}</tbody></table></div>}
   <div className={drawn.padX}><NotBuilt text={x.creditNotBuilt}/></div>
  </DList>}

  <DCard id="ap-check" title={x.toCheck}>
   {toCheck.loading ? <Loading/> : toCheck.failure ? <FailureView failure={toCheck.failure} onRetry={toCheck.reload}/> : (toCheck.data ?? []).length === 0 ? <p className={drawn.g}>{x.nothingToCheck}</p> :
    <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{x.toCheck}</caption><tbody>{(toCheck.data ?? []).map(p => <tr key={String(p.paymentId)}>
     <td data-primary><b>{String(p.receiptNumber ?? p.externalRef ?? "—")}</b><small className={drawn.small}><When value={p.createdAt}/></small></td><td>{String(p.tenderCode ?? "")}</td>
     <td className={styles.num}><Money minor={p.amountMinor} currency={p.currency}/></td>
     <td data-action><button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => go("S04")}><ArrowRight aria-hidden="true"/>{x.check}</button></td></tr>)}</tbody></table></div>}
  </DCard>

  {(can("m19:discount_approve") || can("m19:refund_approve")) && !loading && !failure && <DGrid>
   <DCard id="ap-kind" title={x.byKind} sub={x.number}><DBars list={byKind} show={v => String(v)}/></DCard>
   <DCard id="ap-state" title={x.byState} sub={cur}><DRing list={byState} label={x.byState} show={v => minor(v, cur)} short={shortMinor(byState.reduce((s, p) => s + p[1], 0), decimalsFor(digits, cur))} unit={cur}/></DCard>
  </DGrid>}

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
