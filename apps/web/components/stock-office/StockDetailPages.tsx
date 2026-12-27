"use client";
/**
 * Drawn stock-office record pages and prints: supplier record, quotation comparison, purchase
 * requisition, purchase order (with its goods receipts and invoice), goods-received note, count
 * sheet, batch record, loan record and quality complaint. Every figure comes from the recorded
 * M21/M22 rows (items, procurement summary/documents, office reads); transitions and evidence
 * stay on the canonical screens that already enforce them, linked from each record. Prints are
 * previewed on the universal hospital letterhead and printed through the app's hidden print
 * frame (printElement), never a bare window.print.
 */
import {Stock360} from "./Stock360";
import Link from "next/link";
import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {ArrowLeft,Check,FilePlus,FileText,Printer,RotateCcw,X} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {call,OperationsError} from "../../lib/facility-configuration/api";
import {commandOnce} from "../../lib/operations/command-once";
import {uuidV4} from "../../lib/uuid";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {failure} from "../../lib/stock-requests/api";
import {PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../print/Letterhead";
import {printElement} from "../consultation/print-document";
import {Empty,Head,Kpis,Line,Table,cx,drawnCss as css,paperClass,pillClass,type Lang} from "../drawn-work/DrawnWork";
import {StockShell} from "./StockShell";
import {stockRecordName} from "./stock-office-text";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import {listRows} from "./stock-lists";
import {codeWord,dueDay,matchStateOf,stockDay} from "./stock-words";
import {facilityDayOf,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useStockDisplay,useStockRuleOff,useStockUnitNames} from "./StockOfficeShared";
// S370: record heads carry the icon of their page (the drawn menu icons), not an empty circle.
import {StockFormBar,StockFormButton,SupplierSteps} from "./StockDrawnForms";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {useCapabilities} from "../ui/ActionButton";
import {countDecision} from "./count-decision";
import {STOCK_ICON} from "./StockOfficePages";
import {StockLinkedRecords} from "./StockLinkedRecords";
import {SupplierProfile} from "./SupplierProfile";
import {DeliveryDateButton,RecordPaymentButton} from "./PurchaseActions";
import {Facts,PaidPill,To,cutNote,part,rowsOf,useAsked} from "./PurchaseList";
import {ofSupplier,paidState,payWay,recordHref,stoppedWord} from "./purchase-words";
import {stepHref} from "./open-step";
import {unreadWords} from "./stock-lists";
import {OrderSentButton,SubmitRequisitionButton} from "./OrderSentButton";
import {NO_BUDGET} from "./order-sent";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {officeRefusal} from "../../lib/stock-requests/labels";
import {amountText,useCurrencyNames} from "../../lib/currency-names";

type Row = Record<string, unknown>;
const str = (v: unknown) => typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
const num = (v: unknown) => typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
const OFFICE = "M22/stores/office/", BUY = "M21/procurement/office/";
/** The registered name of a member of staff, or "" when this person may not read it. */
function useNameOf(): (id: unknown) => string {
 const staff = useStaffNames();
 return id => colleague(staff,str(id))?.displayName ?? "";
}
/** The name of a supplier from its internal reference; "" while unread. A paper or a page never shows the reference itself. */
function useSupplierName(): (ref: unknown) => string {
 const [names, setNames] = useState<Record<string, string>>({});
 useEffect(() => { let live = true; void listRows(BUY + "suppliers?limit=100").then(rows => { if (live) setNames(Object.fromEntries(rows.map(r => [str(r.supplierId).toLowerCase(), str(r.title)]))); }, () => { /* no name is shown */ }); return () => { live = false; }; }, []);
 // Older records carry the supplier's name itself instead of the reference.
 return ref => names[str(ref).toLowerCase()] ?? (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(str(ref)) ? "" : str(ref));
}
const money: (minor: unknown, currency: unknown, lang: Lang) => string = amountText;
const dayOf = (v: unknown, lang: Lang) => stockDay(v, lang, facilityDayOf);
const W = {
 en: {loading: "Loading…", noRead: "This record could not be read. This does not mean it does not exist.", denied: "Your job does not include this record.", login: "Sign in again to continue.", off: "Stores is not switched on for this hospital.", unsearched: "This record was not found: only the first 100 of the list were searched.", back: "Back", print: "Print", open: "Open", detail: "Detail", lines: "Lines", history: "History", actions: "Actions", today: "Today this work is done on: ", nothing: "Nothing recorded yet.", record: "Recorded.", refuse: "Refuse", approve: "Approve"},
 fr: {loading: "Chargement…", noRead: "Cet enregistrement n’a pas pu être lu. Cela ne signifie pas qu’il n’existe pas.", denied: "Votre fonction ne donne pas accès à cet enregistrement.", login: "Reconnectez-vous pour continuer.", off: "Le magasin n’est pas activé pour cet hôpital.", unsearched: "Cet enregistrement n’a pas été trouvé : seuls les 100 premiers de la liste ont été cherchés.", back: "Retour", print: "Imprimer", open: "Ouvrir", detail: "Détail", lines: "Lignes", history: "Historique", actions: "Actions", today: "Aujourd’hui, ce travail se fait sur : ", nothing: "Rien d’enregistré pour l’instant.", record: "Enregistré.", refuse: "Refuser", approve: "Approuver"},
};
type Words = (typeof W)["en"];
/** Every page here shows days: it is drawn again when the hospital's time zone has been read. */
/** The link to the older page of the same work: only where the hospital shows such links (setting stock_show_other_screen_links), as on the lists. */
function OtherScreen({children}: {children: ReactNode}) { return useStockDisplay()("stock_show_other_screen_links") ? <p className={css.line}>{children}</p> : null; }
function useLang(): Lang { useFacilityProfile(); const [raw] = useShellLanguage(); return raw === "fr" ? "fr" : "en"; }
function useRead<T>(fn: () => Promise<T>, deps: unknown[]) {
 const [state, setState] = useState<{state: "loading"} | {state: "ok"; value: T} | {state: "failed"; kind: string; code: string}>({state: "loading"});
 const load = useCallback(() => { setState(s => s.state === "ok" ? s : {state: "loading"}); fn().then(value => setState({state: "ok", value}), e => { const f = failure(e); setState({state: "failed", kind: f.kind, code: f.code}); }); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
 useEffect(load, [load]);
 return {state, load};
}
function Problem({state, lang, w, onRetry}: {state: Extract<ReturnType<typeof useRead<unknown>>["state"], {state: "failed"}>; lang: Lang; w: Words; onRetry: () => void}) {
 const msg = state.kind === "login" ? w.login : state.code === "module_not_authorized" ? w.off : state.kind === "denied" ? w.denied : w.noRead;
 return <StateMessage kind={state.kind === "login" ? "login" : state.kind === "denied" ? "denied" : "unavailable"} lang={lang} message={msg} onRetry={state.kind === "unavailable" ? onRetry : undefined}/>;
}
const KV = ({rows}: {rows: [string, ReactNode][]}) => <dl className={css.kv}>{rows.filter(([, v]) => v !== "").map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
const backBtn = (href: string, w: Words) => <Link className={cx("button-secondary", css.btn)} href={href}><ArrowLeft aria-hidden="true"/>{w.back}</Link>;
/** A repeated press after a lost answer sends the first command again (command-once.ts), so nothing is recorded twice. */
async function post(path: string, body: Row) { return commandOnce<Row>(path, body); }
/** The service gives at most this many loans or complaints, and no single one by its reference. */
const LISTED = 100;
/** One loan or complaint out of its list. "unsearched": the list was full, so the record may be beyond the rows that were given. */
async function findListed(list: "loans" | "complaints", is: (r: Row) => boolean): Promise<Row | "unsearched" | null> {
 const rows = await call<Row[]>(OFFICE + list + "?limit=" + LISTED);
 return rows.find(is) ?? (rows.length >= LISTED ? "unsearched" : null);
}

// ---------------------------------------------------------------- supplier record
export function SupplierDetail({supplierId}: {supplierId: string}) {
 useCurrencyNames();
 const lang = useLang(), w = W[lang];
 const read = useRead(async () => (await listRows(BUY + "suppliers?limit=100")).find(r => str(r.supplierId) === supplierId) ?? null, [supplierId]);
 return <StockShell>
  <Head variant="stock" icon={STOCK_ICON.suppliers} title={lang === "fr" ? "Fournisseur" : "Supplier"} sub={read.state.state === "ok" ? str(read.state.value?.title) || undefined : undefined} actions={backBtn("/workforce/procurement/suppliers", w)}/>
  {read.state.state === "loading" ? <StateMessage kind="loading" lang={lang} message={w.loading}/>
   : read.state.state === "failed" ? <Problem state={read.state} lang={lang} w={w} onRetry={read.load}/>
   : !read.state.value ? <Empty>{w.noRead}</Empty>
   : <>{(() => { const r = read.state.value; return <>
    <Kpis label={str(r.title)} items={[
     {key: "orders", icon: CircleIcon, label: lang === "fr" ? "Commandes" : "Orders", value: num(r.orders) ?? "—"},
     {key: "spend", icon: CircleIcon, label: lang === "fr" ? "Total commandé" : "Ordered total", value: money(r.spendMinor, str(r.currency), lang)},
     {key: "docs", icon: CircleIcon, label: lang === "fr" ? "Documents" : "Documents", value: num(r.documents) ?? "—"},
     {key: "exp", icon: CircleIcon, label: lang === "fr" ? "Documents expirés" : "Expired documents", value: num(r.expiredDocuments) ?? "—", tone: (num(r.expiredDocuments) ?? 0) > 0 ? "urg" : "ok"}]}/>
    <section className={css.card} aria-label={lang === "fr" ? "Étapes" : "Steps"}><h2 className={css.cardTitle}>{lang === "fr" ? "Étapes" : "Steps"}</h2><SupplierSteps row={r} lang={lang} onSaved={() => void read.load()}/>
     <OtherScreen><Link className={css.link} href={screenPath("M21-S06")}>{w.today}{lang === "fr" ? "Annuaire des fournisseurs" : "Supplier directory"}</Link></OtherScreen></section>
    {/* Everything known about this supplier, in the drawn tabs; each row leads to its record. */}
    <SupplierProfile supplierId={supplierId} row={r} lang={lang} onSaved={() => void read.load()}/>
   </>; })()}</>}
 </StockShell>;
}
/** The supplier's name, leading to its profile; an older record that holds a name instead of a reference stays plain text. */
const supplierLink = (ref: unknown, name: string): ReactNode => name && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(str(ref)) ? <To href={recordHref.supplier(ref)}>{name}</To> : name;
const CircleIcon = ({className}: {className?: string}) => <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><circle cx="12" cy="12" r="9"/></svg>;
const pill = (text: string, tone: "ok" | "warn" | "urg" | "crit" | "" = "") => <span className={pillClass(tone === "ok" ? "done" : tone === "warn" ? "waiting" : tone === "urg" ? "urgent" : tone === "crit" ? "critical" : "info")}>{text}</span>;

// ---------------------------------------------------------------- requisition / order / comparison
type Summary = {status: string; lines: {lineNo: number; description: string; quantity: number; unitPriceMinor: number}[]; orderedMinor: string; acceptedMinor: string;
 receipts: {receipt_ref: string; line_no: number; quantity_received: number; quantity_accepted: number; condition_code: string}[];
 invoice: {invoice_ref: string; amount_minor: number; currency: string} | null; threeWayAgrees: boolean; withinTolerance?: boolean; tolerancePercent?: number; budget: {cost_centre: string; currency: string; limit_minor: number; committed_minor: number} | null};
/** One purchase request, order or price comparison, with its quotations. */
export function RequisitionDetail({itemId, kind}: {itemId: string; kind: "requisition" | "order" | "comparison"}) {
 useCurrencyNames();
 const lang = useLang(), w = W[lang]; const supplierName = useSupplierName();
 const read = useRead(async () => {
  const summary = await call<Summary>("M21/procurement/" + itemId).catch(() => null);
  const quotes = await call<Row[]>("M21/procurement/" + itemId + "/quotations").catch(() => [] as Row[]);
  const orders = await listRows(BUY + "orders?limit=100").catch(() => [] as Row[]);
  const order = orders.find(o => str(o.itemId) === itemId) ?? null;
  const comparison = kind === "comparison" ? await call<Row>("M21/procurement/" + itemId + "/quotation-comparison").catch(() => null) : null;
  return {summary, quotes, order, comparison};
 }, [itemId, kind]);
 const title = kind === "comparison" ? (lang === "fr" ? "Comparaison des devis" : "Quotation comparison") : kind === "order" ? (lang === "fr" ? "Bon de commande" : "Purchase order") : (lang === "fr" ? "Demande d’achat" : "Purchase requisition");
 const back = kind === "order" ? "/workforce/procurement/purchase-orders" : kind === "comparison" ? "/workforce/procurement/quotations" : "/workforce/procurement/purchase-requisitions";
 return <StockShell>
  <Head variant="stock" icon={kind === "order" ? STOCK_ICON["purchase-orders"] : kind === "comparison" ? STOCK_ICON.quotations : STOCK_ICON["purchase-requisitions"]} title={title} sub={read.state.state === "ok" ? str(read.state.value.order?.purchaseRef) || str(read.state.value.order?.title) || read.state.value.summary?.lines[0]?.description : undefined} actions={<>{kind === "order" && <Link className={cx("button-secondary", css.btn)} href={"/workforce/procurement/purchase-orders/" + itemId + "/print"}><Printer aria-hidden="true"/>{lang === "fr" ? "Bon de commande (imprimer)" : "Purchase order (print)"}</Link>}
   {kind === "requisition" && <Link className={cx("button-secondary", css.btn)} href={"/workforce/procurement/purchase-requisitions/" + itemId + "/print"}><Printer aria-hidden="true"/>{lang === "fr" ? "Demande d’achat (imprimer)" : "Requisition (print)"}</Link>}
   {kind === "comparison" && <Link className={cx("button-secondary", css.btn)} href={"/workforce/procurement/quotations/" + itemId + "/print"}><Printer aria-hidden="true"/>{lang === "fr" ? "Demande de devis (imprimer)" : "RFQ (print)"}</Link>}
   {backBtn(back, w)}</>}/>
  {read.state.state === "loading" ? <StateMessage kind="loading" lang={lang} message={w.loading}/>
   : read.state.state === "failed" ? <Problem state={read.state} lang={lang} w={w} onRetry={read.load}/>
   : <>{(() => { const {summary, quotes, order, comparison} = read.state.value;
    const cur = str(order?.currency);
    return <>
     {/* The decision of this very record, on its own page: approve or reject a requisition that waits, decide or cancel an order, choose a quotation. */}
     {(kind !== "requisition" || summary?.status === "SUBMITTED") && <StockFormBar page={kind === "requisition" ? "purchase-requisitions" : kind === "order" ? "purchase-orders" : "quotations"} lang={lang} record
      row={{...(order ?? {}), itemId}} refText={str(order?.purchaseRef)} onSaved={read.load}/>}
     {/* Approved: the order goes to the supplier with one press. */}
     {kind === "requisition" && summary?.status === "DRAFT" && <div className={css.actions}><SubmitRequisitionButton itemId={itemId} lang={lang} onSent={read.load}/></div>}
     {summary?.status === "APPROVED" && <div className={css.actions}><OrderSentButton itemId={itemId} lang={lang} onSent={read.load}/></div>}
     {order?.withoutBudget === true && <p className={css.line} role="status">{NO_BUDGET[lang === "fr" ? 1 : 0]}</p>}
     <section className={css.card} aria-label={w.detail}><h2 className={css.cardTitle}>{w.detail}</h2>
      <KV rows={[[lang === "fr" ? "État" : "Status", (kind === "order" && stoppedWord(order, lang === "fr")) || codeWord(summary?.status ?? order?.status, lang)], [lang === "fr" ? "Référence commande" : "Purchase reference", str(order?.purchaseRef)], [lang === "fr" ? "Fournisseur" : "Supplier", supplierLink(order?.supplierRef, str(order?.supplierTitle) || supplierName(order?.supplierRef))],
       ...(kind === "order" && order ? [[lang === "fr" ? "Commandé le" : "Ordered on", dayOf(order.orderedAt, lang)], [lang === "fr" ? "Livraison prévue le" : "Delivery due on", dueDay(order) ? dayOf(dueDay(order), lang) : lang === "fr" ? "Aucun jour convenu" : "No day agreed"], [lang === "fr" ? "Première réception" : "First delivery", dayOf(order.firstReceivedAt, lang)]] as [string, ReactNode][] : []),
       [lang === "fr" ? "Commandé" : "Ordered", money(summary?.orderedMinor ?? order?.amountMinor, cur, lang)], [lang === "fr" ? "Accepté" : "Accepted", money(summary?.acceptedMinor, cur, lang)], [lang === "fr" ? "Facture" : "Invoice", summary?.invoice ? summary.invoice.invoice_ref + " · " + money(summary.invoice.amount_minor, summary.invoice.currency, lang) : "—"], [lang === "fr" ? "Rapprochement à trois" : "Three-way match", summary ? (summary.threeWayAgrees ? (lang === "fr" ? "Concordant" : "Agrees") : summary.withinTolerance ? (lang === "fr" ? `Dans la tolérance (${summary.tolerancePercent ?? ""} %)` : `Within tolerance (${summary.tolerancePercent ?? ""}%)`) : (lang === "fr" ? "Non concordant / en attente" : "Does not agree / waiting")) : "—"]]}/>
      <OtherScreen><Link className={css.link} href={screenPath(kind === "order" ? "M21-S04" : "M21-S02")}>{w.today}{lang === "fr" ? "Écran achats existant" : "Existing buying screen"}</Link></OtherScreen>
      {kind === "order" && order && summary?.status === "ORDERED" && !stoppedWord(order, false) && <div className={css.actions}><DeliveryDateButton itemId={itemId} due={dueDay(order)} lang={lang} onSaved={read.load}/></div>}
     </section>
     <section className={cx(css.card, css.flush)} aria-label={w.lines}>
      <div className={css.bar}><h2 className={css.cardTitle}>{w.lines}</h2></div>
      {!summary || summary.lines.length === 0 ? <Empty>{w.nothing}</Empty>
       : <Table caption={w.lines} cols={["#", lang === "fr" ? "Description" : "Description", lang === "fr" ? "Quantité" : "Quantity", lang === "fr" ? "Prix unitaire" : "Unit price", "Total"]} numeric={[2, 3, 4]}
         rows={summary.lines.map(l => ({key: String(l.lineNo), cells: [l.lineNo, l.description, l.quantity, money(l.unitPriceMinor, cur, lang), money(num(l.quantity) !== null && num(l.unitPriceMinor) !== null ? num(l.quantity)! * num(l.unitPriceMinor)! : null, cur, lang)]}))}/>}
     </section>
     {(kind === "comparison" || quotes.length > 0) && <section className={cx(css.card, css.flush)} aria-label={lang === "fr" ? "Devis" : "Quotations"}>
      <div className={css.bar}><h2 className={css.cardTitle}>{lang === "fr" ? "Devis reçus" : "Quotations received"}</h2>
       {comparison && <span className={css.count}>{lang === "fr" ? "Comparables" : "Comparable"}: {String(comparison.comparableQuotationCount ?? quotes.length)}{comparison.policyMinQuotes != null ? " · " + (lang === "fr" ? "minimum requis" : "policy minimum") + ": " + String(comparison.policyMinQuotes) : ""}</span>}</div>
      {quotes.length === 0 ? <Empty>{w.nothing}</Empty>
       : <Table caption={lang === "fr" ? "Devis" : "Quotations"} cols={[lang === "fr" ? "Fournisseur" : "Supplier", lang === "fr" ? "Référence" : "Reference", lang === "fr" ? "Montant" : "Amount", lang === "fr" ? "Valable jusqu’au" : "Valid until", lang === "fr" ? "État" : "State"]}
         rows={quotes.map((q, i) => ({key: str(q.quoteRef) + i, cells: [supplierLink(q.supplierRef ?? q.supplier_ref, supplierName(q.supplierRef ?? q.supplier_ref)) || "—", str(q.quoteRef) || str(q.quote_ref), money(q.amountMinor ?? q.amount_minor, q.currency, lang), dayOf(q.validUntil ?? q.valid_until, lang), q.expired === true ? pill(lang === "fr" ? "Expiré" : "Expired", "urg") : pill(lang === "fr" ? "Valide" : "Valid", "ok")]}))}/>}
     </section>}
     {summary && summary.receipts.length > 0 && <section className={cx(css.card, css.flush)} aria-label={lang === "fr" ? "Réceptions" : "Goods receipts"}>
      <div className={css.bar}><h2 className={css.cardTitle}>{lang === "fr" ? "Réceptions (GRN)" : "Goods receipts (GRN)"}</h2></div>
      <Table caption="GRN" cols={["GRN", "#", lang === "fr" ? "Reçu" : "Received", lang === "fr" ? "Accepté" : "Accepted", lang === "fr" ? "État" : "Condition", ""]}
       rows={summary.receipts.map((r, i) => ({key: r.receipt_ref + i, cells: [r.receipt_ref, r.line_no, r.quantity_received, r.quantity_accepted, codeWord(r.condition_code, lang),
        <Link key="p" className={cx("button-secondary", css.rowBtn)} href={"/workforce/stores/receiving-queue/" + itemId + "/" + encodeURIComponent(r.receipt_ref)}>{w.open}</Link>]}))}/>
     </section>}
     {kind === "order" && order && <OrderMoney itemId={itemId} order={order} received={(summary?.receipts.length ?? 0) > 0} lang={lang}/>}
     {kind !== "comparison" && <StockLinkedRecords kind="REQUISITION" refValue={itemId} lang={lang}/>}
    </>;})()}</>}
 </StockShell>;
}

/** The invoice of an order with what is paid and still to pay, its payments, and what went back to the supplier. */
function OrderMoney({itemId, order, received, lang}: {itemId: string; order: Row; received: boolean; lang: Lang}) {
 const fr = lang === "fr", supplier = str(order.supplierRef), ref = str(order.purchaseRef), may = useCapabilities("operations", ["m21:order", "m21:match"]);
 const [bill, loadBill] = useAsked(() => listRows(BUY + "invoices?limit=200", ref).then(all => all.filter(r => str(r.itemId) === itemId)), [itemId, ref]);
 const [paid, loadPaid] = useAsked<Row[]>(() => supplier ? call(BUY + "supplier-payments?limit=200&supplierRef=" + encodeURIComponent(supplier)) : Promise.resolve([]), [supplier]);
 const [returned] = useAsked(() => call<Row[]>(BUY + "supplier-returns-credit?limit=200").then(rowsOf), []), back = part(returned, v => v.filter(r => str(r.itemId) === itemId));
 const inv = bill?.value?.[0], state = paidState(inv ?? {}), pays = (paid?.value ?? []).filter(p => !!inv && str(p.invoiceRef) === str(inv.invoiceRef));
 // The invoice list leads here: the card comes into view once it is drawn.
 const card = useRef<HTMLElement>(null), known = !!bill;
 useEffect(() => { if (known && window.location.hash === "#invoice") card.current?.scrollIntoView({block: "start"}); }, [known]);
 return <><section ref={card} id="invoice" className={css.card} aria-label={fr ? "Facture" : "Invoice"}><h2 className={css.cardTitle}>{fr ? "Facture du fournisseur" : "Supplier invoice"}</h2>
   {!bill || bill.why ? <Line>{unreadWords(bill?.why ?? null, fr)}</Line>
    : !inv ? <><Empty>{fr ? "Aucune facture saisie" : "No invoice entered"}</Empty>
      {received && may.can("m21:order") !== false && <div className={css.actions}><Link className={cx("button-primary", css.btn)} href={stepHref("/workforce/procurement/invoice-matching", "new", itemId)}><FilePlus aria-hidden="true"/>{fr ? "Saisir la facture du fournisseur" : "Enter supplier invoice"}</Link></div>}</>
    : <><Facts rows={[[fr ? "Facture" : "Invoice", str(inv.invoiceRef)], [fr ? "Saisie le" : "Entered on", dayOf(inv.recordedAt, lang)], [fr ? "Montant" : "Amount", money(inv.amountMinor, inv.currency, lang)], [fr ? "Payé" : "Paid", money(state.paid, inv.currency, lang)],
       [fr ? "Reste à payer" : "Still to pay", <b key="l">{money(state.left, inv.currency, lang)}</b>], [fr ? "Paiement" : "Payment", <PaidPill key="p" row={inv} lang={lang}/>], [fr ? "Rapprochement" : "Matching", codeWord(matchStateOf(inv), lang)]]}/>
      <div className={css.actions}>{matchStateOf(inv) !== "MATCHED" && may.can("m21:match") !== false && <Link className={cx("button-secondary", css.btn)} href={stepHref("/workforce/procurement/invoice-matching", "match", itemId)}><Check aria-hidden="true"/>{fr ? "Rapprocher la facture" : "Match the invoice"}</Link>}
       <RecordPaymentButton invoiceRef={str(inv.invoiceRef)} currency={str(inv.currency).trim()} leftMinor={state.left ?? 0} lang={lang} onSaved={() => { loadBill(); loadPaid(); }}/></div>
      {paid?.why ? <Line>{unreadWords(paid.why, fr)}</Line> : pays.length > 0 && <Table caption={fr ? "Paiements" : "Payments"} cols={fr ? ["Paiement", "Date", "Moyen", "Reçu", "Montant"] : ["Payment", "Date", "How", "Receipt", "Amount"]} numeric={[4]}
       rows={pays.map((p, i) => ({key: str(p.paymentRef) + i, cells: [str(p.paymentRef), dayOf(p.paidOn, lang), payWay(p.method, fr), str(p.receiptRef) || "—", money(p.amountMinor, p.currency, lang)]}))}/>}{cutNote(paid, lang) && <Line>{cutNote(paid, lang)}</Line>}</>}
  </section>
  <section className={cx(css.card, css.flush)} aria-label={fr ? "Retours" : "Returns"}><div className={css.bar}><h2 className={css.cardTitle}>{fr ? "Retours au fournisseur" : "Returns to the supplier"}</h2>
    {received && <Link className={cx("button-secondary", css.btn)} href={stepHref("/workforce/stores/supplier-returns", "new")}><RotateCcw aria-hidden="true"/>{fr ? "Retour au fournisseur" : "Return to supplier"}</Link>}</div>
   {!back || back.why ? <Line>{unreadWords(back?.why ?? null, fr)}</Line> : back.value.length === 0 ? <Empty>{fr ? "Aucun retour" : "No return"}</Empty>
    : <Table caption={fr ? "Retours au fournisseur" : "Returns to the supplier"} cols={fr ? ["Retour", "Date", "Quantité", "Motif", "Avoir"] : ["Return", "Date", "Quantity", "Reason", "Credit note"]} numeric={[2]}
      rows={back.value.map((x, i) => ({key: str(x.returnId) + i, cells: [<To key="r" href={stepHref("/workforce/stores/supplier-returns", "show", str(x.returnId))}>{str(x.returnRef)}</To>, dayOf(x.returnedAt, lang), str(x.quantity), codeWord(x.reasonCode, lang), str(x.creditNoteRef) || codeWord(x.creditState, lang)]}))}/>}
   {cutNote(returned, lang) && <Line>{cutNote(returned, lang)}</Line>}
  </section></>;
}
// ---------------------------------------------------------------- GRN, count sheet, batch, loan, complaint records
/** What was ordered on each line, by its number. */
const goodsOf = (order: Summary | null): Record<string, string> => Object.fromEntries((order?.lines ?? []).map(l => [String(l.lineNo), l.description]));
const goodsName = (l: Row, goods: Record<string, string>): ReactNode => { const name = goods[str(l.lineNo)] ?? "—"; return str(l.stockItemId) && name !== "—" ? <To href={recordHref.item(l.stockItemId)}>{name}</To> : name; };
export function GrnDetail({itemId, receiptRef}: {itemId: string; receiptRef: string}) {
 const lang = useLang(), w = W[lang]; const supplierName = useSupplierName(), nameOf = useNameOf();
 const read = useRead(async () => {
  // The delivery paper holds line numbers only: the goods are named by the lines of the order.
  const [doc, order] = await Promise.all([call<Row>("M21/procurement/" + itemId + "/goods-receipt-document/" + encodeURIComponent(receiptRef)), call<Summary>("M21/procurement/" + itemId).catch(() => null)]);
  return {...doc, goods: goodsOf(order)} as Row & {goods: Record<string, string>};
 }, [itemId, receiptRef]);
 return <StockShell>
  <Head variant="stock" icon={STOCK_ICON["receiving-queue"]} title={lang === "fr" ? "Bon de réception" : "Goods receipt note"} sub={receiptRef} actions={<><Link className={cx("button-secondary", css.btn)} href={"/workforce/stores/receiving-queue/" + itemId + "/" + encodeURIComponent(receiptRef) + "/print"}><Printer aria-hidden="true"/>{w.print}</Link>{backBtn("/workforce/stores/receiving-queue", w)}</>}/>
  {read.state.state === "loading" ? <StateMessage kind="loading" lang={lang} message={w.loading}/>
   : read.state.state === "failed" ? <Problem state={read.state} lang={lang} w={w} onRetry={read.load}/>
   : <section className={css.card} aria-label={w.detail}><h2 className={css.cardTitle}>{w.detail}</h2>
     <KV rows={[[lang === "fr" ? "Référence" : "Reference", receiptRef], [lang === "fr" ? "Commande" : "Order", <To key="o" href={recordHref.order(itemId)}>{str(read.state.value.purchaseRef) || "—"}</To>], [lang === "fr" ? "Fournisseur" : "Supplier", supplierLink(read.state.value.supplierRef, supplierName(read.state.value.supplierRef))], [lang === "fr" ? "Reçu par" : "Received by", nameOf(read.state.value.receivedBy) || (lang === "fr" ? "Un membre du personnel" : "A member of staff")], [lang === "fr" ? "Reçu le" : "Received at", dayOf(read.state.value.receivedAt, lang)]]}/>
     <Table caption="GRN" cols={["#", lang === "fr" ? "Article" : "Item", lang === "fr" ? "Reçu" : "Received", lang === "fr" ? "Accepté" : "Accepted", lang === "fr" ? "État" : "Condition", "Lot", lang === "fr" ? "Péremption" : "Expiry", lang === "fr" ? "Quarantaine" : "Quarantine"]}
      rows={(Array.isArray(read.state.value.lines) ? read.state.value.lines as Row[] : []).map((l, i) => ({key: String(i), cells: [str(l.lineNo), goodsName(l, read.state.state === "ok" ? read.state.value.goods : {}), str(l.quantityReceived), str(l.quantityAccepted), codeWord(l.condition, lang), str(l.lot) ? <To key="l" href={recordHref.batch(l.lot)}>{str(l.lot)}</To> : "—", dayOf(l.expiryDate, lang), (str(l.intakeState) && codeWord(l.intakeState, lang)) || (l.quarantined === true ? (lang === "fr" ? "Oui" : "Yes") : "—")]}))}/>
     <Line>{lang === "fr" ? "Modèle non approuvé pour diffusion : ce document ne vaut pas original." : "Unapproved template: this document is not valid as an original."}</Line>
     <div className={css.actions}><Link className={cx("button-secondary", css.btn)} href={recordHref.invoice(itemId)}><FileText aria-hidden="true"/>{lang === "fr" ? "Facture et paiements" : "Invoice and payments"}</Link>
      <Link className={cx("button-secondary", css.btn)} href={stepHref("/workforce/stores/supplier-returns", "new")}><RotateCcw aria-hidden="true"/>{lang === "fr" ? "Retour au fournisseur" : "Return to supplier"}</Link></div>
    </section>}
  <StockLinkedRecords kind="RECEIPT" refValue={receiptRef} lang={lang}/>
 </StockShell>;
}
/** One stock count with its differences, and the signature. */
export function CountDetail({countId}: {countId: string}) {
 useCurrencyNames();
 const lang = useLang(), w = W[lang]; const nameOf = useNameOf();
 const [problem, setProblem] = useState<string | null>(null);
 const read = useRead(async () => { const rows = await listRows(OFFICE + "counts?limit=100"); return rows.find(r => str(r.countId) === countId) ?? null; }, [countId]);
 const me = useCurrentStaff(), rights = useCapabilities("operations", ["m22:adjust"]), oneMay = useStockRuleOff("stock_count_needs_second_person"); const [busy, setBusy] = useState(false);
 // Refuses the count, so that the shelf is counted again. The stock is not changed.
 const recount = async () => { setBusy(true); setProblem(null); try { await post("integrations/M22/stock-counts/" + countId + "/review", {accept: false}); read.load(); } catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); } finally { setBusy(false); } };
 const row = read.state.state === "ok" ? read.state.value : null, step = row ? countDecision(row, {me, mayAdjust: rights.can("m22:adjust"), oneMay}) : "none";
 return <StockShell>
  <Head variant="stock" icon={STOCK_ICON["stock-counts"]} title={lang === "fr" ? "Feuille de comptage" : "Count sheet"} sub={read.state.state === "ok" && read.state.value ? stockRecordName(read.state.value, dayOf(read.state.value.requestedAt, lang), nameOf(read.state.value.requestedBy)) : undefined} actions={<><Link className={cx("button-secondary", css.btn)} href={"/workforce/stores/stock-counts/" + countId + "/print"}><Printer aria-hidden="true"/>{w.print}</Link>{backBtn("/workforce/stores/count-reconciliation", w)}</>}/>
  {read.state.state === "loading" ? <StateMessage kind="loading" lang={lang} message={w.loading}/>
   : read.state.state === "failed" ? <Problem state={read.state} lang={lang} w={w} onRetry={read.load}/>
   : !read.state.value ? <Empty>{w.noRead}</Empty>
   : <section className={css.card} aria-label={w.detail}><h2 className={css.cardTitle}>{w.detail}</h2>
     <KV rows={[[lang === "fr" ? "Article" : "Item", str(read.state.value.title) + " · " + str(read.state.value.sku)], ["Lot", str(read.state.value.lot)], [lang === "fr" ? "Casier" : "Bin", str(read.state.value.bin)], [lang === "fr" ? "État" : "State", codeWord(read.state.value.state, lang)], [lang === "fr" ? "Demandé" : "Requested", dayOf(read.state.value.requestedAt, lang)], [lang === "fr" ? "Signé par" : "Signed by", str(read.state.value.signedBy) ? nameOf(read.state.value.signedBy) || (lang === "fr" ? "Un membre du personnel" : "A member of staff") : "—"], [lang === "fr" ? "Écart en valeur" : "Variance in value", read.state.value.varianceValueMinor != null && read.state.value.varianceValueMinor !== "" ? money(read.state.value.varianceValueMinor, read.state.value.costCurrency, lang) : "—"]]}/>
     <Line>{lang === "fr" ? "Le compteur ne voit pas le chiffre du système sur la feuille imprimée ; l’écart est calculé par le service." : "The counter does not see the system figure on the printed sheet; the variance is computed by the service."}</Line>
     {problem && <p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}
     {/* The approver sees the difference before deciding; the person who counts has no use for it and is told who decides. */}
     {step === "decide" && read.state.value.recountSuggested === true && <Line>{lang === "fr" ? "Écart important : un nouveau comptage est conseillé." : "Large difference: a recount is suggested."}</Line>}
     {step === "decide" && <><KV rows={[[lang === "fr" ? "Compté" : "Counted", str(read.state.value.countedOnHand)], [lang === "fr" ? "Attendu" : "Expected", str(read.state.value.expectedOnHand)], [lang === "fr" ? "Écart" : "Difference", str(read.state.value.variance)]]}/>
      <div className={css.actions}><StockFormButton page="stock-counts" id="countok" lang={lang} primary label={lang === "fr" ? "Approuver l’inventaire" : "Approve the count"} row={read.state.value} refText={stockRecordName(read.state.value, dayOf(read.state.value.requestedAt, lang), nameOf(read.state.value.requestedBy))} onSaved={read.load}/>
       {str(read.state.value.state) === "PENDING" && <button type="button" className={cx("button-secondary", css.btn)} disabled={busy} onClick={() => void recount()}><RotateCcw aria-hidden="true"/>{lang === "fr" ? "Demander un nouveau comptage" : "Ask for a recount"}</button>}</div></>}
     {step === "own" && <Line>{lang === "fr" ? "Vous avez compté ce stock : une autre personne qui peut corriger le stock approuve." : "You counted this stock: another person who may correct the stock approves it."}</Line>}
     {step === "job" && <Line>{lang === "fr" ? "Cet inventaire attend une personne qui peut corriger le stock." : "This count waits for a person who may correct the stock."}</Line>}
     <OtherScreen>{w.today}<Link className={css.link} href={screenPath("M22-S05")}>{lang === "fr" ? "Inventaire et ajustement" : "Stock count and adjustment"}</Link></OtherScreen>
    </section>}
 </StockShell>;
}
/** Where a batch came from and where it went, for a recall. */
export function BatchDetail({lot}: {lot: string}) {
 const lang = useLang(), w = W[lang];
 const read = useRead(async () => {
  const [trace, recon] = await Promise.all([
   call<Row>("M22/stores/lots/" + encodeURIComponent(lot) + "/trace?limit=100").catch(() => null),
   listRows(OFFICE + "batch-reconciliation?limit=100", lot).catch(() => [] as Row[]),
  ]);
  return {trace, rows: recon.filter(r => str(r.lot) === lot)};
 }, [lot]);
 return <StockShell>
  <Head variant="stock" icon={STOCK_ICON["batches-and-expiry"]} title={lang === "fr" ? "Lot" : "Batch"} sub={lot} actions={backBtn("/workforce/stores/batch-trace", w)}/>
  {read.state.state === "loading" ? <StateMessage kind="loading" lang={lang} message={w.loading}/>
   : read.state.state === "failed" ? <Problem state={read.state} lang={lang} w={w} onRetry={read.load}/>
   : <section className={cx(css.card, css.flush)} aria-label={lang === "fr" ? "Mouvements du lot" : "Batch movements"}>
     <div className={css.bar}><h2 className={css.cardTitle}>{lang === "fr" ? "Mouvements du lot" : "Batch movements"}</h2></div>
     {read.state.value.rows.length === 0 && !(Array.isArray(read.state.value.trace?.movements) && (read.state.value.trace!.movements as Row[]).length > 0) ? <Empty>{w.nothing}</Empty>
      : <Table caption={lot} cols={[lang === "fr" ? "Date" : "Date", lang === "fr" ? "Article" : "Item", lang === "fr" ? "Casier" : "Bin", lang === "fr" ? "Mouvement" : "Movement", lang === "fr" ? "Quantité" : "Quantity", lang === "fr" ? "Référence" : "Reference"]}
        rows={((read.state.value.trace?.movements as Row[] | undefined) ?? []).map((m, i) => ({key: str(m.movementId) + i, cells: [dayOf(m.occurredAt, lang), str(m.sku), str(m.bin), codeWord(m.movement, lang), str(m.quantity), str(m.referenceCode)]}))}/>}
     {read.state.value.rows.map((r, i) => <p key={i} className={css.line}>{str(r.title)} · {str(r.bin)}: {lang === "fr" ? "registre" : "ledger"} {num(r.ledgerNet) ?? "—"} / {lang === "fr" ? "rayon" : "shelf"} {num(r.onShelf) ?? "—"}{r.expiryDate ? " · " + (lang === "fr" ? "péremption" : "expiry") + " " + dayOf(r.expiryDate, lang) : ""}</p>)}
    </section>}
 <Stock360 kind="batch" lot={lot} shown={["moves"]}/>
 </StockShell>;
}
/** One loan or consignment with its partner: approve, refuse or mark as returned. */
export function LoanDetail({loanId}: {loanId: string}) {
 const lang = useLang(), w = W[lang];
 const [problem, setProblem] = useState<string | null>(null);
 const read = useRead(() => findListed("loans", r => str(r.loanId) === loanId), [loanId]);
 const act = async (suffix: string) => { setProblem(null); try { await post(OFFICE + "loans/" + loanId + "/" + suffix, {commandId: uuidV4()}); read.load(); } catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); } };
 return <StockShell>
  <Head variant="stock" icon={STOCK_ICON["loans-and-consignment"]} title={lang === "fr" ? "Prêt ou dépôt" : "Loan or consignment"} sub={read.state.state === "ok" && read.state.value && read.state.value !== "unsearched" ? str(read.state.value.recordNo) || str(read.state.value.counterparty) : undefined} actions={backBtn("/workforce/stores/loans-and-consignment", w)}/>
  {problem && <p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}
  {read.state.state === "loading" ? <StateMessage kind="loading" lang={lang} message={w.loading}/>
   : read.state.state === "failed" ? <Problem state={read.state} lang={lang} w={w} onRetry={read.load}/>
   : read.state.value === "unsearched" ? <Empty>{w.unsearched}</Empty>
   : !read.state.value ? <Empty>{w.noRead}</Empty>
   : <section className={css.card} aria-label={w.detail}><h2 className={css.cardTitle}>{w.detail}</h2>
     <KV rows={[[lang === "fr" ? "Nature" : "Kind", codeWord(read.state.value.kind, lang)], [lang === "fr" ? "Partenaire" : "Counterparty", str(read.state.value.counterparty)], [lang === "fr" ? "Article" : "Item", str(read.state.value.itemTitle)], [lang === "fr" ? "Quantité" : "Quantity", str(read.state.value.quantity)], [lang === "fr" ? "Échéance" : "Due date", dayOf(read.state.value.dueDate, lang)], [lang === "fr" ? "État" : "Status", codeWord(read.state.value.status, lang)]]}/>
     <div className={css.actions}>
      {str(read.state.value.status) === "PENDING_APPROVAL" && <><button type="button" className={cx("button-primary", css.rowBtn)} onClick={() => void act("approve")}><Check aria-hidden="true"/>{w.approve}</button><button type="button" className={cx("button-secondary", css.rowBtn)} onClick={() => void act("cancel")}><X aria-hidden="true"/>{lang === "fr" ? "Annuler" : "Cancel"}</button></>}
      {str(read.state.value.status) === "OPEN" && <button type="button" className={cx("button-primary", css.rowBtn)} onClick={() => void act("return")}><RotateCcw aria-hidden="true"/>{lang === "fr" ? "Marquer rendu" : "Mark returned"}</button>}
     </div>
    </section>}
 </StockShell>;
}
/** One complaint about an item: whom it was reported to, and how it ended. */
export function ComplaintDetail({complaintId}: {complaintId: string}) {
 const lang = useLang(), w = W[lang];
 const [reportedTo, setReportedTo] = useState(""), [outcome, setOutcome] = useState("");
 const [problem, setProblem] = useState<string | null>(null);
 const read = useRead(() => findListed("complaints", r => str(r.complaintId) === complaintId), [complaintId]);
 const act = async (path: string, body: Row) => { setProblem(null); try { await post(path, body); read.load(); } catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); } };
 return <StockShell>
  <Head variant="stock" icon={STOCK_ICON["quality-complaints"]} title={lang === "fr" ? "Réclamation qualité" : "Quality complaint"} sub={read.state.state === "ok" && read.state.value && read.state.value !== "unsearched" ? str(read.state.value.recordNo) || str(read.state.value.itemTitle) : undefined} actions={backBtn("/workforce/stores/quality-complaints", w)}/>
  {problem && <p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}
  {read.state.state === "loading" ? <StateMessage kind="loading" lang={lang} message={w.loading}/>
   : read.state.state === "failed" ? <Problem state={read.state} lang={lang} w={w} onRetry={read.load}/>
   : read.state.value === "unsearched" ? <Empty>{w.unsearched}</Empty>
   : !read.state.value ? <Empty>{w.noRead}</Empty>
   : <section className={css.card} aria-label={w.detail}><h2 className={css.cardTitle}>{w.detail}</h2>
     <KV rows={[[lang === "fr" ? "Article" : "Item", str(read.state.value.itemTitle)], ["Lot", str(read.state.value.lot)], [lang === "fr" ? "État" : "Status", codeWord(read.state.value.status, lang)], [lang === "fr" ? "Signalé à" : "Reported to", str(read.state.value.reportedTo)], [lang === "fr" ? "Décision" : "Outcome", str(read.state.value.outcome)]]}/>
     <p>{str(read.state.value.description)}</p>
     {str(read.state.value.status) === "OPEN" && <div className={css.actions}><label className={css.filter}>{lang === "fr" ? "Signalé à" : "Reported to"}<input className={css.select} value={reportedTo} onChange={e => setReportedTo(e.target.value)}/></label>
      <button type="button" className={cx("button-primary", css.rowBtn)} disabled={!reportedTo.trim()} onClick={() => void act(OFFICE + "complaints/" + complaintId + "/report", {reportedTo: reportedTo.trim(), commandId: uuidV4()})}>{lang === "fr" ? "Signaler" : "Report"}</button></div>}
     {str(read.state.value.status) !== "CLOSED" && <div className={css.actions}><label className={css.filter}>{lang === "fr" ? "Décision du pharmacien" : "Pharmacist decision"}<input className={css.select} value={outcome} onChange={e => setOutcome(e.target.value)}/></label>
      <button type="button" className={cx("button-secondary", css.rowBtn)} disabled={outcome.trim().length < 5} onClick={() => void act(OFFICE + "complaints/" + complaintId + "/close", {outcome: outcome.trim(), commandId: uuidV4()})}>{lang === "fr" ? "Clôturer" : "Close"}</button></div>}
    </section>}
 </StockShell>;
}

// ---------------------------------------------------------------- prints (preview on the letterhead, then the print frame)
const SHEET_CSS = `.so-doc{font:11pt/1.45 Inter,system-ui,Arial,sans-serif;color:#17202A}.so-facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px 16px;margin:10px 0}.so-facts small{display:block;color:#52606D;font-size:9pt}.so-t{width:100%;border-collapse:collapse;font-size:10pt;margin:8px 0}.so-t th,.so-t td{padding:5px 6px;border-bottom:1px solid #CBD5E1;text-align:left}.so-t .n{text-align:right}.so-signs{display:grid;grid-template-columns:repeat(2,1fr);gap:16px;margin-top:48px}.so-signs span{border-top:1px solid #17202A;padding-top:4px;font-size:9.5pt}@media(max-width:600px){.so-facts,.so-signs{grid-template-columns:minmax(0,1fr)}}`;
/** Common paper of the stock documents: letterhead, number, facts, table and signatures. */
function PrintShell({lang, title, number, date, facts, cols, rows, signs, backHref, numeric}: {lang: Lang; title: string; number: string; date?: string; facts: [string, string][]; cols: string[]; rows: ReactNode[][]; signs: string[]; backHref: string; /** The columns that hold numbers: only these are written to the right. */ numeric: readonly number[]}) {
 const w = W[lang]; const model = usePrintLetterhead(lang); const paper = useRef<HTMLElement>(null);
 const bar = <div className={css.actions}><Link className={cx("button-secondary", css.btn)} href={backHref}><ArrowLeft aria-hidden="true"/>{w.back}</Link>
  <button type="button" className={cx("button-primary", css.btn)} onClick={() => { if (paper.current) printElement(paper.current, title + " " + number, lang); }}><Printer aria-hidden="true"/>{w.print}</button></div>;
 return <><StockShell>{bar}</StockShell>
<article className={cx(paperClass, "mc-lh-paper", "so-doc")} ref={paper}>
   <style>{SHEET_CSS}</style><PrintWatermark model={model}/><PrintLetterhead model={model} lang={lang}/>
   <PrintTitle level="h1" lang={lang} title={title} number={number} date={date}/>
   <div className="so-facts">{facts.map(([k, v]) => <span key={k}><small>{k}</small>{v || "—"}</span>)}</div>
   <table className="so-t"><thead><tr>{cols.map((c, i) => <th key={i} className={numeric.includes(i) ? "n" : undefined}>{c}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={numeric.includes(j) ? "n" : undefined}>{c}</td>)}</tr>)}</tbody></table>
   <div className="so-signs">{signs.map(s => <span key={s}>{s}</span>)}</div>
   {/* Stock papers name no patient, and an order goes to a supplier. */}<PrintFooter model={model} lang={lang} business printedAt={showTime(new Date(), {zone: true})}/>
  </article></>;
}
/** What the hospital and one supplier owe each other, on paper: every invoice, credit note and payment, and the balance the stores service gives. */
export function SupplierStatementPrint({supplierId}: {supplierId: string}) {
 useCurrencyNames();
 const lang = useLang(), w = W[lang], fr = lang === "fr";
 // All or nothing: a statement with a part that could not be read would be wrong.
 const read = useRead(async () => {
  const [suppliers, invoices, returns, balance] = await Promise.all([listRows(BUY + "suppliers?limit=100"), listRows(BUY + "invoices?limit=200"), call<Row[]>(BUY + "supplier-returns-credit?limit=200"),
   call<{balances?: Row[]; payments?: Row[]}>(OFFICE + "supplier-balance?supplierId=" + supplierId).catch(e => { if (e instanceof OperationsError && (e.status === 404 || e.message === "not_found")) return {balances: [], payments: []}; throw e; })]);
  return {row: suppliers.find(r => str(r.supplierId) === supplierId) ?? null, invoices: ofSupplier(invoices, supplierId), credits: ofSupplier(rowsOf(returns), supplierId).filter(r => str(r.creditNoteRef) && str(r.creditState) === "RECEIVED"), returned: rowsOf(returns), balances: rowsOf(balance.balances), payments: rowsOf(balance.payments)};
 }, [supplierId]);
 if (read.state.state === "loading") return <StateMessage kind="loading" lang={lang} message={w.loading}/>;
 if (read.state.state === "failed") return <Problem state={read.state} lang={lang} w={w} onRetry={read.load}/>;
 const {row, invoices, credits, returned, balances, payments} = read.state.value, cut = cutNote({value: returned}, lang);
 if (!row) return <Empty>{w.noRead}</Empty>;
 // Only a credit note that was received is in that total: goods replaced by the supplier may also carry a reference, and lower no debt.
 // The service sends no amount for a single credit note: its total stands in the balance above.
 const lines = [...invoices.map(r => ({at: str(r.recordedAt), cells: [fr ? "Facture" : "Invoice", str(r.invoiceRef), money(r.amountMinor, r.currency, lang), ""]})),
  ...credits.map(r => ({at: str(r.creditRecordedAt) || str(r.returnedAt), cells: [fr ? "Avoir" : "Credit note", str(r.creditNoteRef), "", fr ? "compris dans le total des avoirs" : "within the credit notes total"]})),
  ...payments.map(r => ({at: str(r.paidOn), cells: [(num(r.amountMinor) ?? 0) < 0 ? (fr ? "Paiement annulé" : "Payment reversed") : fr ? "Paiement" : "Payment", [str(r.paymentRef), str(r.invoiceRef)].filter(Boolean).join(" · "), "", money(r.amountMinor, r.currency, lang)]}))].sort((a, b) => a.at.localeCompare(b.at));
 return <PrintShell lang={lang} title={"RELEVÉ FOURNISSEUR · SUPPLIER STATEMENT"} number={str(row.title)} date={dayOf(new Date().toISOString(), lang)}
  facts={[...(balances.length === 0 ? [[fr ? "Solde dû" : "Balance we owe", fr ? "Aucune facture : rien n’est dû" : "No invoice: nothing is owed"]] as [string, string][] : balances.flatMap((b): [string, string][] => { const c = balances.length > 1 ? " (" + str(b.currency) + ")" : "";
   return [[(fr ? "Facturé" : "Invoiced") + c, money(b.invoicedMinor, b.currency, lang)], [(fr ? "Avoirs" : "Credit notes") + c, money(b.creditedMinor, b.currency, lang)], [(fr ? "Payé" : "Paid") + c, money(b.paidMinor, b.currency, lang)], [(fr ? "Solde dû" : "Balance we owe") + c, money(b.owedMinor, b.currency, lang)],
    [(fr ? "Relevé du fournisseur" : "Supplier’s own statement") + c, b.statementMinor == null ? (fr ? "Non saisi" : "Not entered") : money(b.statementMinor, b.currency, lang)], [(fr ? "Écart" : "Difference") + c, b.differenceMinor == null ? "—" : money(b.differenceMinor, b.currency, lang)]]; })), ...(cut ? [[fr ? "Avoirs, ligne par ligne" : "Credit notes, line by line", cut] as [string, string]] : [])]}
  cols={fr ? ["Date", "Opération", "Référence", "Facturé", "Avoir ou paiement"] : ["Date", "Entry", "Reference", "Invoiced", "Credit or payment"]} numeric={[3, 4]}
  rows={lines.map(l => [dayOf(l.at, lang), ...l.cells])}
  signs={[fr ? "Établi par" : "Prepared by", fr ? "Pour le fournisseur" : "For the supplier"]} backHref={recordHref.supplier(supplierId)}/>;
}
/** Purchase order on paper. */
export function PoPrint({itemId}: {itemId: string}) {
 useCurrencyNames();
 const lang = useLang(), w = W[lang]; const supplierName = useSupplierName(), unitName = useStockUnitNames(true, lang);
 const read = useRead(async () => call<Row>("M21/procurement/" + itemId + "/documents/purchase-order"), [itemId]);
 if (read.state.state === "loading") return <StateMessage kind="loading" lang={lang} message={w.loading}/>;
 // There is no order paper before the order is sent: the page says that, not that the person has no access.
 if (read.state.state === "failed" && read.state.code === "purchase_order_not_issued") return <StateMessage kind="unavailable" lang={lang} onRetry={read.load}
  message={lang === "fr" ? "Cette commande n’a pas encore été envoyée. Marquez-la comme envoyée, puis imprimez-la." : "This order has not been sent yet. Mark it as sent, then print it."}/>;
 if (read.state.state === "failed") return <Problem state={read.state} lang={lang} w={w} onRetry={read.load}/>;
 const d = read.state.value;
 const lines = Array.isArray(d.lines) ? d.lines as Row[] : [];
 return <PrintShell lang={lang} title={"BON DE COMMANDE · PURCHASE ORDER"} number={str(d.purchaseRef)} date={dayOf(d.orderedAt, lang)}
  facts={[[lang === "fr" ? "Fournisseur" : "Supplier", supplierName(d.supplierRef)], [lang === "fr" ? "Centre de coût" : "Cost centre", unitName(str(d.costCentre))], [lang === "fr" ? "Total" : "Total", money(d.totalMinor, d.currency, lang)]]}
  cols={["#", lang === "fr" ? "Article" : "Item", lang === "fr" ? "Qté" : "Qty", lang === "fr" ? "Prix" : "Price", "Total"]} numeric={[2, 3, 4]}
  // S369: the drawn line total (quantity x unit price, in minor units, shown only; the stored order total stays the service's figure).
  rows={lines.map(l => [str(l.lineNo), str(l.description), str(l.quantity), money(l.unitPriceMinor, d.currency, lang),
   Number.isFinite(Number(l.quantity)) && Number.isFinite(Number(l.unitPriceMinor)) ? money(Number(l.quantity) * Number(l.unitPriceMinor), d.currency, lang) : "—"])}
  signs={[lang === "fr" ? "Demandé par" : "Requested by", lang === "fr" ? "Approuvé par" : "Approved by"]}
  backHref={"/workforce/procurement/purchase-orders/" + itemId}/>;
}
/** Goods received note on paper. */
export function GrnPrint({itemId, receiptRef}: {itemId: string; receiptRef: string}) {
 const lang = useLang(), w = W[lang]; const nameOf = useNameOf();
 const read = useRead(async () => { const [doc, order] = await Promise.all([call<Row>("M21/procurement/" + itemId + "/goods-receipt-document/" + encodeURIComponent(receiptRef)), call<Summary>("M21/procurement/" + itemId).catch(() => null)]); return {...doc, goods: goodsOf(order)} as Row & {goods: Record<string, string>}; }, [itemId, receiptRef]);
 if (read.state.state === "loading") return <StateMessage kind="loading" lang={lang} message={w.loading}/>;
 if (read.state.state === "failed") return <Problem state={read.state} lang={lang} w={w} onRetry={read.load}/>;
 const d = read.state.value; const lines = Array.isArray(d.lines) ? d.lines as Row[] : [];
 return <PrintShell lang={lang} title={"BON DE RÉCEPTION · GOODS RECEIPT NOTE"} number={receiptRef} date={dayOf(d.receivedAt, lang)}
  facts={[[lang === "fr" ? "Commande" : "Order", str(d.purchaseRef)], [lang === "fr" ? "Reçu par" : "Received by", nameOf(d.receivedBy)]]}
  cols={["#", lang === "fr" ? "Article" : "Item", lang === "fr" ? "Reçu" : "Received", lang === "fr" ? "Accepté" : "Accepted", lang === "fr" ? "État" : "Condition", "Lot", lang === "fr" ? "Péremption" : "Expiry"]} numeric={[2, 3]}
  rows={lines.map(l => [str(l.lineNo), d.goods[str(l.lineNo)] ?? "—", str(l.quantityReceived), str(l.quantityAccepted), codeWord(l.condition, lang), str(l.lot) || "—", dayOf(l.expiryDate, lang)])}
  signs={[lang === "fr" ? "Reçu par" : "Received by", lang === "fr" ? "Livré par" : "Delivered by"]}
  backHref={"/workforce/stores/receiving-queue/" + itemId + "/" + encodeURIComponent(receiptRef)}/>;
}
/** Issue note on paper. */
export function IssueNotePrint({referenceCode}: {referenceCode: string}) {
 const lang = useLang(), w = W[lang]; const unitName = useStockUnitNames(true, lang);
 const read = useRead(async () => call<Row>("M22/stores/issue-notes/" + encodeURIComponent(referenceCode)), [referenceCode]);
 if (read.state.state === "loading") return <StateMessage kind="loading" lang={lang} message={w.loading}/>;
 if (read.state.state === "failed") return <Problem state={read.state} lang={lang} w={w} onRetry={read.load}/>;
 const d = read.state.value; const lines = Array.isArray(d.lines) ? d.lines as Row[] : [];
 return <PrintShell lang={lang} title={"BON DE SORTIE · ISSUE NOTE"} number={referenceCode} date={dayOf(lines[0]?.issuedAt, lang)}
  facts={[[lang === "fr" ? "Total" : "Total", str(d.totalQuantity)], [lang === "fr" ? "Service destinataire" : "Destination unit", unitName(str(lines.find(l => l.destinationUnit)?.destinationUnit))]]}
  cols={[lang === "fr" ? "Article" : "Item", "Lot", lang === "fr" ? "Casier" : "Bin", lang === "fr" ? "Quantité" : "Quantity"]} numeric={[3]}
  rows={lines.map(l => [<span key="t">{str(l.title)}<small> {str(l.sku)}</small></span>, str(l.lot), str(l.bin), str(l.quantity)])}
  signs={[lang === "fr" ? "Délivré par" : "Issued by", lang === "fr" ? "Reçu par" : "Received by"]}
  backHref={"/workforce/stores/issue-notes"}/>;
}
/** Stock count sheet on paper. */
export function CountPrint({countId}: {countId: string}) {
 const lang = useLang(), w = W[lang]; const nameOf = useNameOf();
 const read = useRead(async () => { const rows = await listRows(OFFICE + "counts?limit=100"); return rows.find(r => str(r.countId) === countId) ?? null; }, [countId]);
 if (read.state.state === "loading") return <StateMessage kind="loading" lang={lang} message={w.loading}/>;
 if (read.state.state === "failed") return <Problem state={read.state} lang={lang} w={w} onRetry={read.load}/>;
 const r = read.state.value;
 if (!r) return <Empty>{w.noRead}</Empty>;
 return <PrintShell lang={lang} title={"FEUILLE DE COMPTAGE · COUNT SHEET"} number={stockRecordName(r, dayOf(r.requestedAt, lang), nameOf(r.requestedBy))} date={dayOf(r.requestedAt, lang)}
  facts={[[lang === "fr" ? "Casier" : "Bin", str(r.bin)], [lang === "fr" ? "État" : "State", codeWord(r.state, lang)]]}
  cols={[lang === "fr" ? "Casier" : "Bin", lang === "fr" ? "Article" : "Item", lang === "fr" ? "Lot" : "Batch", lang === "fr" ? "Compté" : "Counted", "Observation"]} numeric={[3]}
  rows={[[str(r.bin), <span key="t">{str(r.title)}<small> {str(r.sku)}</small></span>, str(r.lot), "", ""]]}
  signs={[lang === "fr" ? "Compté par" : "Counted by", lang === "fr" ? "Approuvé par" : "Approved by"]}
  backHref={"/workforce/stores/stock-counts/" + countId}/>;
}

// ---------------------------------------------------------------- drawn document prints (checklist 68)
type OfficeKind = "STOCK_CARD" | "TEMPERATURE_LOG" | "RECALL_NOTICE" | "TRANSFER_NOTE" | "RETURN_NOTE" | "ADJUSTMENT" | "DISPOSAL_CERTIFICATE";
const OFFICE_TITLES: Record<OfficeKind, [string, string]> = {
 STOCK_CARD: ["Stock card", "Fiche de stock"], TEMPERATURE_LOG: ["Temperature log", "Relevé de température"],
 RECALL_NOTICE: ["Recall notice", "Avis de rappel"], TRANSFER_NOTE: ["Transfer note", "Note de transfert"],
 RETURN_NOTE: ["Return note", "Bon de retour"], ADJUSTMENT: ["Adjustment", "Ajustement"],
 DISPOSAL_CERTIFICATE: ["Disposal certificate", "Certificat d’élimination"],
};
/** The other stock documents on paper; the kind chooses title and columns. */
export function OfficeDocPrint({kind, docRef, backHref}: {kind: OfficeKind; docRef: string; backHref: string}) {
 const lang = useLang(), w = W[lang]; const fr = lang === "fr"; const nameOf = useNameOf(), unitName = useStockUnitNames(true, lang);
 const read = useRead(async () => call<Row>(OFFICE + "print-document?kind=" + kind + "&key=" + encodeURIComponent(docRef)), [kind, docRef]);
 if (read.state.state === "loading") return <StateMessage kind="loading" lang={lang} message={w.loading}/>;
 if (read.state.state === "failed") return <Problem state={read.state} lang={lang} w={w} onRetry={read.load}/>;
 const d = read.state.value; const title = OFFICE_TITLES[kind][fr ? 1 : 0];
 const rowsOf = (v: unknown) => (Array.isArray(v) && v.length && typeof v[0] === "object" ? v as Row[] : []);
 let facts: [string, string][] = []; let cols: string[] = []; let rows: ReactNode[][] = []; let signs: string[] = []; let numeric: number[] = [];
 if (kind === "STOCK_CARD") {
  const card = (d.card ?? {}) as Row; const mvs = rowsOf(card.movements);
  facts = [[fr ? "Article" : "Item", `${str(card.title)} · ${str(card.sku)}`], [fr ? "Unité" : "Unit", str(card.unit)]];
  cols = [fr ? "Date" : "Date", "Lot", fr ? "Casier" : "Bin", fr ? "Mouvement" : "Movement", fr ? "Quantité" : "Quantity", fr ? "Solde" : "Balance", fr ? "Référence" : "Reference"];
  rows = mvs.map(m => [dayOf(m.occurredAt, lang), str(m.lot), str(m.bin), codeWord(m.movement, lang), str(m.quantity), str(m.balance), str(m.referenceCode)]);
  numeric = [4, 5];
  signs = [fr ? "Magasinier" : "Storekeeper"];
 } else if (kind === "TEMPERATURE_LOG") {
  const readings = rowsOf(d.readings);
  facts = [[fr ? "Relevés" : "Readings", String(readings.length)]];
  cols = [fr ? "Date et heure" : "Date and time", fr ? "Unité" : "Unit", fr ? "Température" : "Temperature", fr ? "Par" : "By", fr ? "Résultat" : "Result"];
  rows = readings.map(r => [dayOf(r.recordedAt, lang), str(r.unitCode), `${str(r.temperatureCelsius)} °C`, nameOf(r.recordedBy) || "—", codeWord(r.result, lang)]);
  numeric = [2];
  signs = [fr ? "Saisi par" : "Recorded by", fr ? "Contrôlé par" : "Checked by"];
 } else if (kind === "RECALL_NOTICE") {
  const recall = (d.recall ?? {}) as Row; const lines = rowsOf(recall.lines); const dests = rowsOf(recall.destinations);
  facts = [["Lot", str(recall.lot)], [fr ? "Motif" : "Reason", str(recall.reason)], [fr ? "Bloqué ici" : "Held here", str(recall.heldQuantity)], [fr ? "État" : "State", codeWord(recall.status, lang)]];
  cols = [fr ? "Casier" : "Bin", fr ? "Quantité bloquée" : "Held quantity"];
  rows = lines.map(l => [str(l.bin), str(l.quantity)]);
  if (dests.length) { facts.push([fr ? "Services destinataires" : "Departments that received it", dests.map(x => str(fr ? x.unitFr : x.unitEn) || unitName(str(x.unitRef))).join(", ")]); }
  numeric = [1];
  signs = [fr ? "Lancé par" : "Started by", fr ? "Clôturé par" : "Closed by"];
 } else if (kind === "TRANSFER_NOTE") {
  const lines = rowsOf(d.lines);
  facts = lines.length ? [[fr ? "De" : "From", str(lines[0].fromBin)], [fr ? "Vers" : "To", str(lines[0].toBin)], [fr ? "État" : "State", codeWord(lines[0].state, lang)]] : [];
  cols = [fr ? "Article" : "Item", "Lot", fr ? "Quantité" : "Quantity", fr ? "Référence" : "Reference"];
  rows = lines.map(l => [`${str(l.title)} ${str(l.sku)}`, str(l.lot), str(l.quantity), str(l.referenceCode)]);
  numeric = [2];
  signs = [fr ? "Expédié par" : "Dispatched by", fr ? "Reçu par" : "Received by"];
 } else if (kind === "RETURN_NOTE") {
  const lines = rowsOf(d.lines);
  facts = lines.length ? [[fr ? "Service" : "Unit", unitName(str(lines[0].unitRef))], [fr ? "État" : "Condition", codeWord(lines[0].conditionCode, lang)], [fr ? "Décision" : "Disposition", codeWord(lines[0].disposition, lang)]] : [];
  cols = [fr ? "Article" : "Item", "Lot", fr ? "Casier" : "Bin", fr ? "Quantité" : "Quantity"];
  rows = lines.map(l => [`${str(l.title)} ${str(l.sku)}`, str(l.lot), str(l.bin), str(l.quantity)]);
  numeric = [3];
  signs = [fr ? "Retourné par" : "Returned by", fr ? "Décidé par" : "Decided by"];
 } else if (kind === "ADJUSTMENT") {
  const adj = rowsOf(d.adjustment)[0] ?? {};
  facts = [[fr ? "Article" : "Item", `${str(adj.title)} · ${str(adj.sku)}`], ["Lot", str(adj.lot)], [fr ? "Motif" : "Reason", codeWord(adj.reasonCode, lang)], [fr ? "État" : "State", codeWord(adj.state, lang)]];
  cols = [fr ? "Variation" : "Change", fr ? "Quantité" : "Quantity"];
  rows = [[codeWord(adj.direction, lang), str(adj.quantity)]];
  numeric = [1];
  signs = [fr ? "Demandé par" : "Requested by", fr ? "Approuvé par" : "Approved by"];
 } else {
  const lines = rowsOf(d.disposals);
  facts = lines.length ? [[fr ? "Méthode" : "Method", codeWord(lines[0].method, lang)], [fr ? "Certificat" : "Certificate", str(lines[0].certificateRef)], [fr ? "État" : "State", codeWord(lines[0].status, lang)]] : [];
  cols = [fr ? "Article" : "Item", "Lot", fr ? "Casier" : "Bin", fr ? "Quantité" : "Quantity", fr ? "Motif" : "Reason"];
  rows = lines.map(l => [`${str(l.title)} ${str(l.sku)}`, str(l.lot), str(l.bin), str(l.quantity), str(l.reason)]);
  numeric = [3];
  signs = [fr ? "Approuvé par" : "Approved by", fr ? "Témoin" : "Witness"];
 }
 return <PrintShell lang={lang} title={title} number={kind === "ADJUSTMENT" ? stockRecordName(rowsOf(d.adjustment)[0] ?? {}, dayOf(rowsOf(d.adjustment)[0]?.requestedAt, lang), nameOf(rowsOf(d.adjustment)[0]?.requestedBy)) : /* A recall is known by its batch; its internal reference is too long to read out. */ kind === "RECALL_NOTICE" ? str((d.recall as Row | undefined)?.recordNo) || str((d.recall as Row | undefined)?.lot) : docRef} facts={facts} cols={cols} numeric={numeric} rows={rows} signs={signs} backHref={backHref}/>;
}
/** Purchase request on paper. */
export function RequisitionPrint({itemId}: {itemId: string}) {
 useCurrencyNames();
 const lang = useLang(), w = W[lang]; const unitName = useStockUnitNames(true, lang);
 const read = useRead(async () => call<Row>(BUY + "documents/" + itemId + "/purchase-requisition"), [itemId]);
 if (read.state.state === "loading") return <StateMessage kind="loading" lang={lang} message={w.loading}/>;
 if (read.state.state === "failed") return <Problem state={read.state} lang={lang} w={w} onRetry={read.load}/>;
 const d = read.state.value; const lines = Array.isArray(d.lines) ? d.lines as Row[] : [];
 return <PrintShell lang={lang} title={"DEMANDE D’ACHAT · PURCHASE REQUISITION"} number={str(d.purchaseRef) || str(d.title) || str(lines[0]?.description)}
  facts={[[lang === "fr" ? "Centre de coût" : "Cost centre", unitName(str(d.costCentre))], [lang === "fr" ? "Département" : "Department", unitName(str(d.departmentCode))], [lang === "fr" ? "Urgence" : "Urgency", codeWord(d.urgencyCode, lang)]]}
  cols={["#", lang === "fr" ? "Article" : "Item", lang === "fr" ? "Qté" : "Qty", lang === "fr" ? "Prix" : "Price", "Total"]} numeric={[2, 3, 4]}
  // S369: the drawn line total (quantity x unit price, in minor units, shown only; the stored order total stays the service's figure).
  rows={lines.map(l => [str(l.lineNo), str(l.description), str(l.quantity), money(l.unitPriceMinor, d.currency, lang),
   Number.isFinite(Number(l.quantity)) && Number.isFinite(Number(l.unitPriceMinor)) ? money(Number(l.quantity) * Number(l.unitPriceMinor), d.currency, lang) : "—"])}
  signs={[lang === "fr" ? "Demandé par" : "Requested by", lang === "fr" ? "Approuvé par" : "Approved by"]}
  backHref={"/workforce/procurement/purchase-requisitions/" + itemId}/>;
}
/** Request for quotation on paper. */
export function RfqPrint({itemId}: {itemId: string}) {
 const lang = useLang(), w = W[lang]; const unitName = useStockUnitNames(true, lang);
 const read = useRead(async () => call<Row>(BUY + "documents/" + itemId + "/request-for-quotation"), [itemId]);
 if (read.state.state === "loading") return <StateMessage kind="loading" lang={lang} message={w.loading}/>;
 if (read.state.state === "failed") return <Problem state={read.state} lang={lang} w={w} onRetry={read.load}/>;
 const d = read.state.value; const lines = Array.isArray(d.lines) ? d.lines as Row[] : []; const quotes = Array.isArray(d.quotations) ? d.quotations as Row[] : [];
 return <PrintShell lang={lang} title={"DEMANDE DE DEVIS · REQUEST FOR QUOTATION"} number={str(d.purchaseRef) || str(d.title) || str(lines[0]?.description)}
  facts={[[lang === "fr" ? "Devis reçus" : "Quotations received", String(quotes.length)], [lang === "fr" ? "Département" : "Department", unitName(str(d.departmentCode))]]}
  cols={["#", lang === "fr" ? "Description" : "Description", lang === "fr" ? "Quantité" : "Quantity"]} numeric={[2]}
  rows={lines.map(l => [str(l.lineNo), str(l.description), str(l.quantity)])}
  signs={[lang === "fr" ? "Demandé par" : "Requested by"]}
  backHref={"/workforce/procurement/quotations/" + itemId}/>;
}
