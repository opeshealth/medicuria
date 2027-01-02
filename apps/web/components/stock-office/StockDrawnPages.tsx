"use client";
/**
 * Every drawn stock-office page whose service now exists (7-stock-office.html), drawn head, chips,
 * filters, columns and cards kept, rows only from the operations services through the proxy:
 * M22 stores office reads (items-overview, ledger, batch reconciliation, transfers, holds, counts,
 * ward consumption, controlled, audit, barcode, temperature, par levels, kits, donations, loans,
 * complaints, inspections, disposal, recalls, periods) and M21 procurement office reads
 * (requisitions, orders, receipts, invoices, suppliers, quotations, contracts, returns, statements,
 * three-way, budgets, supplier categories), plus the department request list for issue notes and
 * issued-vs-received, and the existing stores/procurement writes for transfers, returns, invoices
 * and contracts. Nothing is computed except counting read rows and line differences the drawing
 * itself asks for (issued-received, ledger-shelf); a figure no service holds (stock value: M22
 * carries no unit cost) stays an honest line, never a made-up number. Writes carry a commandId;
 * the server re-checks permission, person and state, and its refusal is shown.
 */
import {DateInput} from "../ui/DateInput";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {ArrowRight,Ban,Check,CircleCheck,ClipboardCheck,Eye,FileText,MessageSquareWarning,OctagonAlert,PackageCheck,Plus,Printer,SlidersHorizontal,Thermometer,Truck,Undo2,X,type LucideIcon} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {numberAnswers} from "../settings/ModuleSettingsPanel";
import {call,OperationsError} from "../../lib/facility-configuration/api";
import {commandOnce} from "../../lib/operations/command-once";
import {uuidV4} from "../../lib/uuid";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {failure,listRequests,createRequest,newCommandId} from "../../lib/stock-requests/api";
import {listRows,readList} from "./stock-lists";
import {gapWords,keepShown,staleWords,startWords,type Gap} from "./stock-start";
import {isOpenOrder} from "../../lib/print-lists/stores";
import {StockPager,stockActionWords,stockClassName,useStockRuleOff,useStockSettings,useStockUnitNames} from "./StockOfficeShared";
import {coldHeading,coldLimits,storageWords} from "./stock-settings";
import {StockItemsOutput} from "./StockItemsOutput";
import {StockReportTabs} from "./StockReportTabs";
import {PrepareForSignOff,RECONCILIATION_PAGES,StockListPreview,printStockList} from "./StockHeadActions";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {facilityDayOf,facilityToday,facilityZone,useFacilityProfile} from "../../lib/facility-profile";
import {useCurrencyCode} from "../../lib/facility-currency";
import {amountText,useCurrencyNames} from "../../lib/currency-names";
import {useCapabilities} from "../ui/ActionButton";
import {AMOUNT_WORDS,typedMinor} from "../../lib/typed-amount";
import {getUnitDirectory} from "../../lib/stock-requests/api";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {OFFICE_STATUS,officeRefusal} from "../../lib/stock-requests/labels";
import {LOST_CODE} from "../../lib/answer-lost";
import {Chips,Cols,Empty,Head,Kpis,Line,SearchBox,Table,cx,drawnCss as css,pillClass,type Lang} from "../drawn-work/DrawnWork";
import {DrawnDialog} from "../drawn-work/DrawnKit";
import {StockShell} from "./StockShell";
import {UrgentIssue} from "../stores/StockRequestQueue";
import {StockFormBar,StockFormButton,SupplierSteps} from "./StockDrawnForms";
import {LifecycleButton,StoresPanel} from "./StockLifecycle";
import {FinancePostingButton} from "./StockFinancePosting";
import {STOCK_SPEC,stockRecordName,type StockSpecPage} from "./stock-office-text";
import {STOCK_ICON,stockHref} from "./StockOfficePages";
import {useStockFilters} from "./StockFilterBar";
import {showForm,stepHref,useOpenOnce,useOpenStep} from "./open-step";
import {OrderSentButton,SubmitRequisitionButton} from "./OrderSentButton";
import {NO_BUDGET} from "./order-sent";
import {orderOmit,paidState,paidWord,recordHref} from "./purchase-words";
import {batchKey,batchValues,codeWord,dueDay,invoiceChips,matchStateOf,piecesOnShelf,purchaseTitle,stockDay,transferNumber} from "./stock-words";
import {StockItemPicker} from "./StockItemPicker";
import {CLOSES_MONTH,DECIDES,useStockRights} from "./stock-who-may";
import {StockValuationSheet} from "./StockValuation";
import {itemName} from "./stock-item-search";
import {heldAfterReceipt,isShortDated,nextReceiptNumber,openLines,receiptDefaults,receiptMissing,receiptToClose,releaseJobs,shortDatedRule,waitsForRelease} from "./receiving";
import {readStaffNames,type StaffNameEntry} from "../../lib/hr/staff-names";
import {jobTitle} from "../../lib/service-names";
import {confirmEnding} from "../ui/confirm-ending";
const DAY_ZONE = "Africa/Douala"; // platform default time zone (AGENTS section 4) when no facility zone is supplied

export type Row = Record<string, unknown>;
const str = (v: unknown) => typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
const num = (v: unknown) => typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
const money: (minor: unknown, currency: unknown, lang: Lang) => string = amountText;
const dayOf = (v: unknown, lang: Lang) => stockDay(v, lang, facilityDayOf);

const W = {
 en: {search: "Search this list", all: "All", open: "Open", close: "Close", loading: "Loading…", noRead: "This list could not be read. This does not mean it is empty.",
  denied: "Your job does not include this list.", off: "Stores is not switched on for this hospital.", login: "Sign in again to continue.",
  retry: "Try again", nothing: "Nothing here yet.", partial: "Not available yet.",
  save: "Save", cancel: "Cancel", create: "Record", actions: "Actions", detail: "Detail",
  balanced: "Balanced", difference: "Difference", waiting: "Waiting", noValue: "No unit cost is recorded in stores, so stock value cannot be shown.",
  valueNone: "—"},
 fr: {search: "Rechercher dans cette liste", all: "Tout", open: "Ouvrir", close: "Fermer", loading: "Chargement…", noRead: "Cette liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.",
  denied: "Votre fonction ne donne pas accès à cette liste.", off: "Le magasin n’est pas activé pour cet hôpital.", login: "Reconnectez-vous pour continuer.",
  retry: "Réessayer", nothing: "Rien ici pour l’instant.", partial: "Pas encore disponible : le service ne donne pas cette vue.",
  save: "Enregistrer", cancel: "Annuler", create: "Enregistrer", actions: "Actions", detail: "Détail",
  balanced: "Équilibré", difference: "Écart", waiting: "En attente", noValue: "Aucun coût unitaire n’est enregistré au magasin : la valeur du stock ne peut pas être affichée.",
  valueNone: "—"},
};
type Words = (typeof W)["en"];

type Read = {state: "loading"} | {state: "ok"; rows: Row[]; more?: boolean; stale?: boolean; /** What else this page shows and could not read. */ gap?: [string, string]} | {state: "failed"; kind: string; code: string};
/** Every page of the list (stock-lists.ts); more = the list only grows and older rows are found by the search. */
async function readRows(path: string, words = ""): Promise<Read> {
 try { const r = await readList(path, words); return {state: "ok", rows: r.rows, more: r.more}; }
 catch (e) {
  const f = failure(e);
  return {state: "failed", kind: f.kind, code: f.code};
 }
}
/** A repeated press after a lost answer sends the first command again (command-once.ts), so nothing is recorded twice. */
async function post(path: string, body: Row) { return commandOnce<Row>(path, body); }

const OFFICE = "M22/stores/office/";
const BUY = "M21/procurement/office/";

/** Which drawn chip (by index) a row belongs to; index 0 is All. */
type Cfg = {
 path?: string;
 chipOf?: (r: Row) => number[];
 knownChips?: number[];
 cells: (r: Row, w: Words, lang: Lang) => ReactNode[];
 detailHref?: (r: Row) => string | undefined;
 kpis?: (rows: Row[], w: Words, lang: Lang) => (string | number)[];
 numeric?: number[];
 secondList?: {path: string; titleKey?: string; cells: (r: Row, w: Words, lang: Lang) => ReactNode[]; cols: (lang: Lang) => string[]};
};
const rk = (r: Row, i: number) => str(r.itemId) + str(r.requestNo) + str(r.receiptRef) + str(r.invoiceRef) + str(r.donationId) + str(r.loanId) + str(r.complaintId) + str(r.inspectionId) + str(r.disposalId) + str(r.recallId) + str(r.parId) + str(r.kitId) + str(r.movementId) + str(r.countId) + str(r.purchaseRef) + str(r.contractRef) + str(r.returnRef) + i;
const pill = (text: string, tone: "ok" | "warn" | "urg" | "crit" | "" = "") => <span className={pillClass(tone === "ok" ? "done" : tone === "warn" ? "waiting" : tone === "urg" ? "urgent" : tone === "crit" ? "critical" : "info")}>{text}</span>;
/** A quantity in stock: one below zero is marked, so the paper prints it in red. */
const stockQty = (v: unknown): ReactNode => { const n = num(v); return n != null && n < 0 ? <span data-critical="">{n}</span> : n ?? "—"; };
/** A state sent as a code, shown as a word in the reader's language (stock-words.ts). */
const codePill = (code: unknown, good: boolean | null, lang: Lang) => statePill(codeWord(code, lang), good);
/** What an audit line is about. The registers have a technical title of their own ("… (audit subject)") that tells staff nothing. */
const aboutText = (title: unknown) => /\(audit subject\)$/.test(str(title)) ? "" : str(title);
/** The department of a row by its name (named() puts it there); the code only when the name could not be read. */
const unitOf = (r: Row) => str(r.unitName) || str(r.unitCode) || str(r.unitRef) || "—";
const statePill = (text: string, good: boolean | null) => pill(text, good === true ? "ok" : good === false ? "urg" : "warn");

/** S318: the drawn state word for a stock line, worked out from available, minimum and reorder point (never the raw code). */
function stockWord(r: Row, lang: Lang): ReactNode {
 const fr = lang === "fr"; const avail = num(r.available) ?? 0; const min = num(r.minimum ?? r.minimumLevel); const rop = num(r.reorderPoint);
 if (r.retired === true || r.active === false || str(r.status) === "INACTIVE" || str(r.status) === "RETIRED") return pill(fr ? "Inactif" : "Inactive");
 if (avail <= 0) return pill(fr ? "Rupture" : "Out of stock", "crit");
 if (min != null && avail < min) return pill(fr ? "Sous le minimum" : "Below minimum", "urg");
 if (rop != null && avail <= rop) return pill(fr ? "À commander" : "Reorder", "warn");
 return pill(fr ? "En stock" : "In stock", "ok");
}
/** S299: option labels are written "English · French"; show only the chosen language, never the code or both at once. */
const optWord = (o: [string, string], fr: boolean) => { const parts = o[1].split(" · "); return parts.length === 2 ? parts[fr ? 1 : 0] : o[1]; };

const CFG: Partial<Record<StockSpecPage, Cfg>> = {
 items: {path: OFFICE + "items-overview?limit=100",
  kpis: (rows, w, lang) => [rows.length, rows.filter(r => r.reorderPoint != null && (num(r.available) ?? 0) <= (num(r.reorderPoint) ?? 0)).length,
   rows.filter(r => (num(r.available) ?? 0) === 0).length,
   (() => { const priced = rows.filter(r => (num(r.stockValueMinor) ?? 0) > 0);
     return priced.length ? money(priced.reduce((s, r) => s + (num(r.stockValueMinor) ?? 0), 0), str(priced.find(r => str(r.costCurrency))?.costCurrency), lang) : "—"; })()],
  chipOf: r => [(num(r.available) ?? 0) === 0 ? 3 : 4, r.reorderPoint != null && (num(r.available) ?? 0) <= (num(r.reorderPoint) ?? 0) ? 1 : -1,
   (m => m !== null && (num(r.available) ?? 0) < m ? 2 : -1)(num(r.minimum ?? r.minimumLevel))],
  knownChips: [0, 1, 2, 3, 4],
  cells: (r, w, lang) => [<span key="t"><b>{str(r.title) || "—"}</b><small className={css.sub}>{str(r.sku)}{str(r.venClass) ? " · VEN " + str(r.venClass) : ""}{str(r.abcClass) ? " · " + str(r.abcClass) : ""}</small></span>,
   // S318: category name in the chosen language, never the raw class code.
   (lang === "fr" ? str(r.categoryNameFr) : str(r.categoryNameEn)) || str(r.categoryName) || "—",
   <span key="u">{str(r.unit) || "—"}{str(r.packFactor) && str(r.purchaseUnit) ? <small className={css.sub}>1 {str(r.purchaseUnit)} = {num(r.packFactor)} {str(r.issueUnit) || str(r.unit)}</small> : null}</span>,
   stockQty(r.available), stockWord(r, lang)],
  detailHref: r => "/workforce/stores/items/" + str(r.itemId)},
 "stores-and-bins": {path: OFFICE + "stores-bins?limit=100",
  cells: (r, w, lang) => [<span key="b"><b>{str(r.bin)}</b><small className={css.sub}>{[str(r.store), r.retired === true || r.storeRetired === true ? (lang === "fr" ? "Inactif" : "Inactive") : ""].filter(Boolean).join(" · ")}</small></span>, num(r.batches) ?? "—", num(r.items) ?? "—"]},
 "cold-chain": {path: OFFICE + "temperature?limit=100",
  cells: (r, w, lang) => [dayOf(r.recordedAt, lang), str(r.unitCode), (str(r.temperatureCelsius) || "—") + " °C", str(r.personName) || "—",
   codePill(str(r.result), str(r.result) === "OK" ? true : false, lang)],
  secondList: {path: OFFICE + "items-overview?limit=100", cells: (r, w, lang) => [<span key="t">{str(r.title) || str(r.sku)}<small className={css.sub}>{str(r.sku)}</small></span>, str(r.lot) || "—", stockQty(r.available), stockWord(r, lang)],
   // S314: drawn columns Item, Batch, Quantity, Status; the batch that expires first comes first.
   cols: lang => lang === "fr" ? ["Article", "Lot", "Quantité", "Statut"] : ["Item", "Batch", "Quantity", "Status"]}},
 kits: {path: OFFICE + "kits?limit=100",
  cells: (r, w, lang) => [<span key="k"><b>{(lang === "fr" ? str(r.nameFr) : str(r.nameEn)) || "—"}</b><small className={css.sub}>{Array.isArray(r.lines) ? (r.lines as Row[]).map(l => str(l.title) + " × " + str(l.quantityPerKit)).join(", ") : ""}</small></span>,
   Array.isArray(r.lines) ? (r.lines as Row[]).length : "—", num(r.availableKits) ?? "—", pill(str(r.active) === "true" || r.active === true ? (lang === "fr" ? "Actif" : "Active") : (lang === "fr" ? "Retiré" : "Retired"))]},
 transfers: {path: OFFICE + "transfers?limit=100",
  chipOf: r => [str(r.state) === "IN_TRANSIT" ? 1 : 2],
  cells: (r, w, lang) => [str(r.referenceCode), <span key="i">{str(r.title)}<small className={css.sub}>{str(r.lot)}</small></span>,
   (str(r.fromBin) + " → " + str(r.toBin)), num(r.quantity) ?? "—",
   str(r.state) === "IN_TRANSIT" ? pill(lang === "fr" ? "En transit" : "In transit", "warn") : str(r.state) === "RETURNED" ? pill(lang === "fr" ? "Renvoyé au départ" : "Sent back", "warn")
   : num(r.receivedQuantity) !== null && num(r.receivedQuantity) !== num(r.quantity) ? pill(lang === "fr" ? `Reçu ${num(r.receivedQuantity)} sur ${num(r.quantity)}` : `Received ${num(r.receivedQuantity)} of ${num(r.quantity)}`, "warn") : pill(lang === "fr" ? "Reçu" : "Received", "ok")],
  knownChips: [0, 1, 2]},
 returns: {path: "M22/stores/reports/returns-review?limit=100",
  chipOf: r => [str(r.conditionCode) || r.waiting === true ? -1 : 1, (num(r.heldQuantity) ?? 0) > 0 ? 3 : -1],
  knownChips: [0, 1, 3],
  cells: (r, w, lang) => [str(r.referenceCode), <span key="i">{str(r.title) || "—"}<small className={css.sub}>{str(r.lot)} · {str(r.bin)}</small></span>,
   unitOf(r), num(r.quantity) ?? "—",
   r.waiting === true ? pill(lang === "fr" ? "À recevoir" : "To be received", "warn") : (num(r.heldQuantity) ?? 0) > 0 ? pill(lang === "fr" ? "Quarantaine" : "Quarantine", "warn") : pill(str(r.conditionCode) ? codeWord(r.conditionCode, lang) : lang === "fr" ? "En attente d’inspection" : "Waiting inspection", "warn")]},
  // A return opens its own record on this page (receive it, record its condition, decide): never the older transfer-and-return workbench.
 "loans-and-consignment": {path: OFFICE + "loans?limit=100",
  chipOf: r => [str(r.status) === "PENDING_APPROVAL" ? 1 : str(r.status) === "OPEN" ? 2 : str(r.status) === "RETURNED" ? 3 : -1,
   str(r.kind) === "LEND" ? 4 : str(r.kind) === "BORROW" ? 5 : str(r.kind) === "CONSIGNMENT" ? 6 : -1],
  // S308: drawn order Record, Partner, Item, Due, Status; kind and quantity stay as small print.
  cells: (r, w, lang) => [<span key="r"><b>{str(r.recordNo) || str(r.referenceCode) || dayOf(r.dueDate, lang)}</b><small className={css.sub}>{codeWord(r.kind, lang)}</small></span>,
   str(r.counterparty) || "—", <span key="t">{str(r.itemTitle) || "—"}<small className={css.sub}>{num(r.quantity) ?? ""}</small></span>, dayOf(r.dueDate, lang),
   codePill(str(r.status), str(r.status) === "OPEN" || str(r.status) === "RETURNED" ? true : str(r.status) === "CANCELLED" ? false : null, lang)],
  detailHref: r => "/workforce/stores/loans-and-consignment/" + str(r.loanId)},
 donations: {path: OFFICE + "donations?limit=100",
  // S304: drawn order Donation, Donor, Item, Quantity, Value, Restriction; date and status stay as small print.
  cells: (r, w, lang) => [<span key="d"><b>{str(r.recordNo) || str(r.referenceCode) || "—"}</b><small className={css.sub}>{dayOf(r.receivedAt, lang)} · {codeWord(r.status, lang)}</small></span>,
   str(r.donor) || "—", <span key="i">{str(r.itemTitle)}<small className={css.sub}>{str(r.programme)}</small></span>,
   num(r.quantity) ?? "—", money(r.valueMinor, r.currency, lang), str(r.restriction) || "—"]},
 "quality-complaints": {path: OFFICE + "complaints?limit=100",
  chipOf: r => [str(r.status) === "OPEN" ? 1 : str(r.status) === "REPORTED" ? 2 : str(r.status) === "CLOSED" ? 3 : -1],
  // S305: drawn order Complaint, Item, Supplier, Status.
  cells: (r, w, lang) => [<span key="c"><b>{str(r.recordNo) || str(r.referenceCode) || dayOf(r.createdAt, lang)}</b><small className={css.sub}>{str(r.description)}</small></span>,
   <span key="t">{str(r.itemTitle)}<small className={css.sub}>{str(r.lot)}</small></span>, str(r.supplierName) || "—",
   codePill(str(r.status), str(r.status) === "CLOSED" ? true : null, lang)],
  detailHref: r => "/workforce/stores/quality-complaints/" + str(r.complaintId)},
 "store-inspections": {path: OFFICE + "inspections?limit=100",
  chipOf: r => [str(r.result) === "PASS" ? 1 : str(r.result) === "ACTION_NEEDED" ? 2 : -1,
   str(r.kind) === "TEMPERATURE_MAPPING" ? 3 : str(r.kind) === "PEST_CONTROL" ? 4 : -1],
  // S306: drawn order Inspection (kind, date and person), Store, Result, Note.
  cells: (r, w, lang) => [<span key="k"><b>{codeWord(r.kind, lang)}</b><small className={css.sub}>{dayOf(r.inspectedAt, lang)}{str(r.personName) ? " · " + str(r.personName) : ""}</small></span>,
   str(r.storeCode), codePill(str(r.result), str(r.result) === "PASS" ? true : false, lang), str(r.note) || "—"]},
 disposal: {path: OFFICE + "disposals?limit=100",
  // S307: drawn order Disposal, Item and batch, Quantity, Value, Status; method, reason and certificate stay as small print.
  cells: (r, w, lang) => [<span key="d"><b>{str(r.recordNo) || str(r.certificateRef) || codeWord(r.method, lang)}</b><small className={css.sub}>{codeWord(r.method, lang)} · {str(r.reason)}</small></span>,
   <span key="t">{str(r.title)}<small className={css.sub}>{str(r.lot)} · {str(r.bin)}</small></span>,
   num(r.quantity) ?? "—", r.valueMinor != null ? money(r.valueMinor, r.currency, lang) : "—",
   codePill(str(r.status), str(r.status) === "COMPLETED" ? true : str(r.status) === "REJECTED" ? false : null, lang)]},
 // Goods received (GET M21 office receipts): the drawn columns Note, Supplier, Order, Received by, Status.
 "receiving-queue": {path: BUY + "receipts?limit=100",
  chipOf: r => [(num(r.refused) ?? 0) === 0 ? 2 : 3],
  knownChips: [0, 2, 3],
  cells: (r, w, lang) => [<span key="n"><b>{str(r.receiptRef)}</b><small className={css.sub}>{dayOf(r.receivedAt, lang)}</small></span>,
   str(r.supplierTitle) || str(r.supplierRef) || "—", str(r.purchaseRef) || "—", str(r.personName) || "—",
   (num(r.refused) ?? 0) === 0 ? pill(lang === "fr" ? "Accepté" : "Accepted", "ok") : (num(r.accepted) ?? 0) > 0 ? pill(lang === "fr" ? "Accepté en partie" : "Part accepted", "warn") : pill(lang === "fr" ? "Rejeté" : "Rejected", "urg")],
  detailHref: r => "/workforce/stores/receiving-queue/" + str(r.itemId) + "/" + encodeURIComponent(str(r.receiptRef))},
 "recall-and-quarantine": {path: OFFICE + "held-batches?limit=100",
  cells: (r, w, lang) => [<span key="t"><b>{str(r.title) || "—"}</b><small className={css.sub}>{str(r.sku)}</small></span>, str(r.lot), num(r.held) ?? "—",
   pill(r.recalled === true ? (lang === "fr" ? "Rappelé" : "Recalled") : (lang === "fr" ? "Quarantaine" : "Quarantine"), "urg")],
  detailHref: r => "/workforce/stores/batch-trace/" + encodeURIComponent(str(r.lot))},
 "batch-trace": {path: OFFICE + "batch-reconciliation?limit=100",
  kpis: rows => [rows.length, rows.filter(r => (num(r.ledgerNet) ?? 0) === (num(r.onShelf) ?? 0)).length,
   rows.filter(r => (num(r.ledgerNet) ?? 0) !== (num(r.onShelf) ?? 0)).length, rows.filter(r => (num(r.held) ?? 0) > 0).length],
  chipOf: r => [(num(r.ledgerNet) ?? 0) !== (num(r.onShelf) ?? 0) ? 1 : 3],
  cells: (r, w, lang) => [<span key="t"><b>{str(r.title) || "—"}</b><small className={css.sub}>{str(r.sku)}</small></span>,
   <span key="b">{str(r.lot)}<small className={css.sub}>{str(r.bin)}</small></span>, num(r.ledgerNet) ?? "—", num(r.onShelf) ?? "—",
   (num(r.ledgerNet) ?? 0) - (num(r.onShelf) ?? 0),
   statePill((num(r.ledgerNet) ?? 0) === (num(r.onShelf) ?? 0) ? w.balanced : w.difference, (num(r.ledgerNet) ?? 0) === (num(r.onShelf) ?? 0))],
  detailHref: r => "/workforce/stores/batch-trace/" + encodeURIComponent(str(r.lot))},
 "count-reconciliation": {path: OFFICE + "counts?limit=100",
  kpis: rows => [rows.length, rows.filter(r => (num(r.variance) ?? 0) === 0).length, rows.filter(r => (num(r.variance) ?? 0) !== 0).length,
   rows.filter(r => str(r.state) === "PENDING").length],
  chipOf: r => [(num(r.variance) ?? 0) !== 0 ? 1 : 3, r.adjusted === true ? 2 : -1, str(r.state) === "PENDING" ? 4 : -1],
  cells: (r, w, lang) => [<span key="t"><b>{str(r.title) || "—"}</b><small className={css.sub}>{str(r.lot)} · {str(r.bin)}</small></span>,
   stockRecordName(r, dayOf(r.requestedAt, lang)), num(r.expectedOnHand) ?? "—", num(r.countedOnHand) ?? "—", num(r.variance) ?? "—",
   codePill(str(r.state), (num(r.variance) ?? 0) === 0 ? true : null, lang)],
  detailHref: r => "/workforce/stores/stock-counts/" + str(r.countId)},
 "controlled-register": {path: OFFICE + "controlled?limit=100",
  kpis: rows => [rows.length, rows.filter(r => (num(r.onHand) ?? 0) === (num(r.available) ?? 0)).length,
   rows.filter(r => (num(r.onHand) ?? 0) !== (num(r.available) ?? 0)).length, 0],
  chipOf: r => [(num(r.onHand) ?? 0) !== (num(r.available) ?? 0) ? 1 : 3],
  cells: (r, w) => [<span key="t"><b>{str(r.title) || "—"}</b></span>, str(r.sku) || "—",
   stockQty(r.onHand), stockQty(r.available), (num(r.onHand) ?? 0) - (num(r.available) ?? 0),
   statePill((num(r.onHand) ?? 0) === (num(r.available) ?? 0) ? w.balanced : w.difference, (num(r.onHand) ?? 0) === (num(r.available) ?? 0))]},
 "stock-ledger": {path: OFFICE + "ledger?limit=100",
  chipOf: r => [str(r.movement) === "ISSUE" ? 2 : str(r.movement) === "RECEIVE" ? 3 : str(r.movement) === "TRANSFER_OUT" ? 4 : -1],
  knownChips: [0, 2, 3, 4],
  cells: (r, w, lang) => [dayOf(r.occurredAt, lang), <span key="t"><b>{str(r.title) || "—"}</b><small className={css.sub}>{str(r.lot)} · {str(r.bin)}</small></span>,
   pill(codeWord(r.movement, lang)), num(r.quantity) ?? "—", stockQty(r.balance),
   <span key="ref">{str(r.referenceCode)}<small className={css.sub}>{str(r.personName)}</small></span>]},
 "ward-par-levels": {path: OFFICE + "par-levels?limit=100",
  chipOf: r => [(num(r.toTopUp) ?? 0) > 0 ? 1 : 2],
  cells: (r, w, lang) => [<span key="t"><b>{str(r.title) || "—"}</b><small className={css.sub}>{str(r.sku)}</small></span>, unitOf(r),
   num(r.parQuantity) ?? "—", num(r.cupboardQuantity) ?? "—", num(r.toTopUp) ?? "—",
   r.active === false ? pill(lang === "fr" ? "Retiré" : "Retired") : pill((num(r.toTopUp) ?? 0) > 0 ? (lang === "fr" ? "À compléter" : "To top up") : (lang === "fr" ? "Au niveau" : "At par"), (num(r.toTopUp) ?? 0) > 0 ? "warn" : "ok")],
  secondList: {path: OFFICE + "topup-days", cells: r => [unitOf(r), str(r.topupDay) || "—"],
   cols: lang => lang === "fr" ? ["Service", "Jour de complément"] : ["Department", "Top-up day"]}},
 "ward-consumption": {path: OFFICE + "ward-consumption?limit=100",
  kpis: rows => [rows.length, rows.filter(r => (num(r.issued) ?? 0) === (num(r.returned) ?? 0)).length,
   rows.filter(r => (num(r.issued) ?? 0) !== (num(r.returned) ?? 0)).length, 0],
  chipOf: r => [(num(r.issued) ?? 0) !== (num(r.returned) ?? 0) ? 1 : 3],
  cells: (r, w, lang) => [<b key="t">{unitOf(r)}</b>, codeWord(r.kind, lang), num(r.issued) ?? "—", num(r.returned) ?? "—",
   (num(r.issued) ?? 0) - (num(r.returned) ?? 0),
   statePill((num(r.issued) ?? 0) === (num(r.returned) ?? 0) ? w.balanced : w.difference, null)]},
 "audit-trail": {path: OFFICE + "audit?limit=100",
  cells: (r, w, lang) => [dayOf(r.occurredAt, lang), str(r.personName) || "—", <span key="a">{stockActionWords(str(r.action), lang)}<small className={css.sub}>{aboutText(r.itemTitle)}</small></span>]},
 // ---- procurement ----
 suppliers: {path: BUY + "suppliers?limit=100",
  kpis: rows => [rows.length, rows.filter(r => str(r.status) === "SUPPLIER_QUALIFIED").length,
   rows.filter(r => str(r.status) === "SUPPLIER_DRAFT").length, rows.reduce((n, r) => n + (num(r.expiredDocuments) ?? 0), 0)],
  chipOf: r => [str(r.status) === "SUPPLIER_QUALIFIED" ? 1 : str(r.status) === "SUPPLIER_DRAFT" ? 2 : str(r.status) === "SUPPLIER_SUSPENDED" ? 3 : -1],
  cells: (r, w, lang) => [<span key="s"><b>{str(r.title) || "—"}</b><small className={css.sub}>{str(r.phone) || str(r.email)}</small></span>,
   // S311: drawn Category, Score (% or Not rated) and Contract word; counts are never shown in their place.
   (lang === "fr" ? str(r.categoryNameFr) : str(r.categoryNameEn)) || str(r.category) || "—",
   num(r.scorePercent) != null ? num(r.scorePercent) + " %" : (lang === "fr" ? "Non noté" : "Not rated"),
   str(r.contractState) === "ENDING_SOON" ? (lang === "fr" ? "Contrat bientôt échu" : "Contract ending soon")
    : (num(r.contracts) ?? 0) > 0 ? (lang === "fr" ? "Sous contrat" : "Under contract") : (lang === "fr" ? "Sans contrat" : "No contract"),
   codePill(str(r.status), str(r.status) === "SUPPLIER_QUALIFIED" ? true : str(r.status) === "SUPPLIER_SUSPENDED" ? false : null, lang)],
  detailHref: r => "/workforce/procurement/suppliers/" + str(r.supplierId)},
 "supplier-categories": {path: BUY + "supplier-categories?limit=100",
  chipOf: r => [str(r.state) === "ACTIVE" ? 1 : str(r.state) === "RETIRED" ? 2 : -1],
  cells: (r, w, lang) => [<b key="c">{lang === "fr" ? str(r.nameFr) : str(r.nameEn)}</b>, str(r.itemCategories) || "—", num(r.suppliers) ?? "—",
   pill(codeWord(r.state, lang), str(r.state) === "ACTIVE" ? "ok" : "")]},
 "purchase-requisitions": {path: BUY + "requisitions?limit=100",
  chipOf: r => [str(r.status) === "SUBMITTED" ? 1 : str(r.status) === "APPROVED" ? 2 : str(r.status) === "CLOSED" ? 3 : str(r.status) === "REJECTED" ? 4 : -1],
  cells: (r, w, lang) => [<span key="r"><b>{str(r.purchaseRef) || purchaseTitle(r.title, lang) || "—"}</b><small className={css.sub}>{str(r.purchaseRef) ? purchaseTitle(r.title, lang) : ""}</small></span>,
   // S312: the Reason column shows the reason; urgency is not a reason. "—" until the service gives one.
   str(r.reason) || "—", num(r.lines) ?? "—", money(r.orderAmountMinor ?? r.estimateMinor, r.currency, lang),
   codePill(str(r.status), str(r.status) === "APPROVED" || str(r.status) === "CLOSED" ? true : str(r.status) === "REJECTED" ? false : null, lang)],
  detailHref: r => "/workforce/procurement/purchase-requisitions/" + str(r.itemId)},
 "purchase-orders": {path: BUY + "orders?limit=100",
  chipOf: r => [str(r.status) === "APPROVED" ? 3 : str(r.status) === "ORDERED" ? 4 : str(r.status) === "RECEIVED" ? 6 : str(r.status) === "MATCHED" || str(r.status) === "CLOSED" ? 6 : -1,
   isOpenOrder(r) && !!dueDay(r) && dueDay(r).slice(0, 10) <= facilityToday() ? 2 : -1, isOpenOrder(r) && !!str(r.firstReceivedAt) ? 5 : -1],
  knownChips: [0, 2, 3, 4, 5, 6],
  cells: (r, w, lang) => [<span key="o"><b>{str(r.purchaseRef)}</b><small className={css.sub}>{purchaseTitle(r.title, lang)}</small>{r.withoutBudget === true && <small className={css.sub}>{NO_BUDGET[lang === "fr" ? 1 : 0]}</small>}</span>,
   // S313: Due shows the due date (never the order date); one status word.
   str(r.supplierTitle) || str(r.supplierRef), dueDay(r) ? dayOf(dueDay(r), lang) : "—", money(r.amountMinor, r.currency, lang),
   codePill(str(r.state) || str(r.status), str(r.state) === "MATCHED" || str(r.state) === "CLOSED" ? true : null, lang)],
  detailHref: r => "/workforce/procurement/purchase-orders/" + str(r.itemId)},
 quotations: {path: BUY + "quotations-overview?limit=100",
  chipOf: r => [(num(r.quotations) ?? 0) >= 2 ? 2 : 1, str(r.status) === "ORDERED" || str(r.status) === "RECEIVED" ? 3 : -1],
  cells: (r, w, lang) => [<span key="q"><b>{purchaseTitle(r.title, lang) || "—"}</b><small className={css.sub}>{codeWord(r.status, lang)}</small></span>,
   // S309: drawn order Requisition, Items, Quotations, Lowest; validity stays as small print under the count.
   num(r.lines) ?? "—", <span key="n">{num(r.quotations) ?? "—"}{str(r.lastValidUntil) ? <small className={css.sub}>{dayOf(r.lastValidUntil, lang)}</small> : null}</span>,
   money(r.lowestMinor, r.currency, lang)],
  detailHref: r => "/workforce/procurement/quotations/" + str(r.itemId)},
 "invoice-matching": {path: BUY + "invoices?limit=100",
  chipOf: invoiceChips,
  knownChips: [0, 1, 2, 3],
  cells: (r, w, lang) => [<span key="v"><b>{str(r.invoiceRef)}</b><small className={css.sub}>{str(r.supplierTitle) || str(r.supplierRef)}</small></span>,
   money(r.orderedMinor, r.currency, lang), money(r.acceptedMinor, r.currency, lang), money(r.amountMinor, r.currency, lang),
   <span key="m">{codePill(matchStateOf(r), matchStateOf(r) === "MATCHED" ? true : null, lang)}{paidState(r).key && <small className={css.sub}>{paidWord(paidState(r), lang === "fr") + (paidState(r).key === "PART" ? (lang === "fr" ? ", reste " : ", still ") + money(paidState(r).left, r.currency, lang) : "")}</small>}</span>],
  detailHref: r => recordHref.invoice(r.itemId)},
 "three-way-match": {path: BUY + "three-way?limit=100",
  kpis: rows => [rows.length, rows.filter(r => str(r.state) === "BALANCED").length,
   rows.filter(r => str(r.state) === "DIFFERENCE").length, rows.filter(r => str(r.state) === "WAITING").length],
  chipOf: r => [str(r.state) === "DIFFERENCE" ? 1 : str(r.state) === "BALANCED" ? 3 : str(r.state) === "WAITING" ? 4 : -1],
  knownChips: [0, 1, 3, 4],
  cells: (r, w, lang) => [<span key="t"><b>{purchaseTitle(r.title, lang) || "—"}</b><small className={css.sub}>{str(r.purchaseRef)}</small></span>,
   str(r.purchaseRef) || "—", money(r.orderedMinor, r.currency, lang), money(r.acceptedMinor, r.currency, lang),
   money(r.invoiceMinor, r.currency, lang), money(r.differenceMinor, r.currency, lang),
   codePill(str(r.state), str(r.state) === "BALANCED" ? true : str(r.state) === "DIFFERENCE" ? false : null, lang)],
  detailHref: r => "/workforce/procurement/purchase-orders/" + str(r.itemId)},
 // What we owe (invoices less credit notes and payments) against the total typed from the supplier's paper; without that paper the line waits.
 "supplier-statements": {path: OFFICE + "reconciliations/supplier-statements?limit=200",
  kpis: rows => [rows.length, ...["BALANCED", "DIFFERENCE", "WAITING"].map(s => rows.filter(r => str(r.state) === s).length)],
  chipOf: r => [["DIFFERENCE", "REASON_RECORDED", "BALANCED", "WAITING"].indexOf(str(r.state)) + 1],
  cells: (r, w, lang) => [<b key="s">{str(r.title) || "—"}</b>, lang === "fr" ? "Factures, moins avoirs et paiements" : "Invoices, less credit notes and payments",
   money(r.a, r.currency, lang), num(r.b) === null ? lang === "fr" ? "Non saisi" : "Not entered" : money(r.b, r.currency, lang),
   num(r.difference) === null ? "—" : money(r.difference, r.currency, lang),
   <span key="st">{str(r.state) === "BALANCED" ? statePill(w.balanced, true) : str(r.state) === "DIFFERENCE" ? statePill(w.difference, false)
    : str(r.state) === "REASON_RECORDED" ? statePill(lang === "fr" ? "Motif noté" : "Reason recorded", null) : statePill(w.waiting, null)}{str(r.reason) && <small className={css.sub}>{str(r.reason)}</small>}</span>],
  detailHref: r => "/workforce/procurement/suppliers/" + str(r.supplierId)},
 contracts: {path: BUY + "contracts?limit=100",
  chipOf: r => [str(r.state) === "RUNNING" ? 1 : str(r.state) === "ENDING_SOON" ? 2 : str(r.state) === "ENDED" ? 3 : -1],
  cells: (r, w, lang) => [<b key="c">{str(r.contractRef)}</b>, str(r.supplierTitle) || "—",
   dayOf(r.validFrom, lang) + " → " + dayOf(r.validUntil, lang), money(r.ceilingMinor, r.currency, lang),
   codePill(str(r.state), str(r.state) === "RUNNING" ? true : str(r.state) === "ENDED" ? false : null, lang)]},
 budgets: {path: BUY + "budgets?limit=100",
  // S303: drawn order Category, Budget, Spent, On order, Left. Spent is the accepted deliveries at the order price;
  // On order is what was ordered and has not come yet.
  cells: (r, w, lang) => [unitOf({...r, unitCode: r.costCentre}), money(r.limitMinor, r.currency, lang), r.spentMinor != null ? money(r.spentMinor, r.currency, lang) : lang === "fr" ? "Rien reçu" : "Nothing received",
   money(r.onOrderMinor ?? r.committedMinor, r.currency, lang), money(r.remainingMinor, r.currency, lang)]},
 "supplier-returns": {path: BUY + "supplier-returns-credit?limit=100",
  chipOf: r => [str(r.creditState) === "EXPECTED" ? 1 : 2],
  knownChips: [0, 1, 2],
  // S310: drawn order Return, Supplier, Item, Quantity, Value; date and credit state stay as small print under the return.
  cells: (r, w, lang) => [<span key="r"><b>{str(r.returnRef)}</b><small className={css.sub}>{dayOf(r.returnedAt, lang)} · {str(r.creditState) === "EXPECTED" ? (lang === "fr" ? "Avoir attendu" : "Waiting credit")
    : str(r.creditState) === "WAIVED" ? (lang === "fr" ? "Abandonné" : "Waived") : (lang === "fr" ? "Crédité" : "Credited")}</small></span>,
   str(r.supplierTitle) || str(r.supplierRef) || "—",
   <span key="i">{str(r.title)}<small className={css.sub}>{"#" + str(r.lineNo)}</small></span>, num(r.quantity) ?? "—",
   r.valueMinor != null ? money(r.valueMinor, r.currency, lang) : "—"],
  detailHref: r => "/workforce/procurement/purchase-orders/" + str(r.itemId)},
 "stock-and-accounts": {path: OFFICE + "batch-reconciliation?limit=100",
  kpis: rows => [rows.length, rows.filter(r => (num(r.ledgerNet) ?? 0) === (num(r.onShelf) ?? 0)).length,
   rows.filter(r => (num(r.ledgerNet) ?? 0) !== (num(r.onShelf) ?? 0)).length, 0],
  chipOf: r => [(num(r.ledgerNet) ?? 0) !== (num(r.onShelf) ?? 0) ? 1 : 3],
  cells: (r, w) => [<span key="t"><b>{str(r.title) || "—"}</b><small className={css.sub}>{str(r.lot)} · {str(r.bin)}</small></span>,
   str(r.sku) || "—", num(r.ledgerNet) ?? "—", "—", (num(r.ledgerNet) ?? 0) - (num(r.onShelf) ?? 0),
   statePill((num(r.ledgerNet) ?? 0) === (num(r.onShelf) ?? 0) ? w.balanced : w.difference, null)]},
};

function FailureNote({read, w, lang, onRetry}: {read: Extract<Read, {state: "failed"}>; w: Words; lang: Lang; onRetry: () => void}) {
 const kind = read.kind === "login" ? "login" : read.kind === "denied" ? "denied" : "unavailable";
 const msg = kind === "login" ? w.login : read.code === "module_not_authorized" ? w.off : kind === "denied" ? w.denied : w.noRead;
 return <StateMessage kind={kind} lang={lang} message={msg} onRetry={kind === "unavailable" ? onRetry : undefined}/>;
}

/** S298: drawn labels for the record panel. Only fields with a label are shown; database keys and internal ids never are. */
const DETAIL_LABELS: Record<string, [string, string]> = {
 referenceCode: ["Reference", "Référence"], purchaseRef: ["Order", "Commande"], requestNo: ["Request", "Demande"], invoiceRef: ["Invoice", "Facture"],
 contractRef: ["Contract", "Contrat"], returnRef: ["Return", "Retour"], receiptRef: ["Goods received note", "Bon de réception"],
 title: ["Item", "Article"], itemTitle: ["Item", "Article"], sku: ["Code", "Code"], lot: ["Batch", "Lot"], bin: ["Bin", "Casier"],
 storeCode: ["Store", "Magasin"], unitCode: ["Department", "Service"], supplierTitle: ["Supplier", "Fournisseur"], supplierName: ["Supplier", "Fournisseur"],
 donor: ["Donor", "Donateur"], counterparty: ["Partner", "Partenaire"], quantity: ["Quantity", "Quantité"], available: ["Available", "Disponible"],
 onHand: ["On hand", "En stock"], held: ["Held", "Retenu"], unit: ["Unit", "Unité"], restriction: ["Restriction", "Restriction"], reason: ["Reason", "Motif"],
 note: ["Note", "Note"], description: ["Description", "Description"], costCentre: ["Category", "Catégorie"], programme: ["Programme", "Programme"],
 dueDate: ["Due", "Échéance"], dueDeliveryOn: ["Due", "Échéance"], expiryDate: ["Expiry", "Péremption"], receivedAt: ["Received", "Reçu le"], createdAt: ["Recorded", "Enregistré le"],
 occurredAt: ["Date", "Date"], recordedAt: ["Recorded", "Relevé le"], validFrom: ["From", "Du"], validUntil: ["Until", "Au"],
 temperatureCelsius: ["Temperature (°C)", "Température (°C)"], method: ["Method", "Méthode"], certificateRef: ["Certificate", "Certificat"],
};
const DATE_KEYS = new Set(["dueDate", "dueDeliveryOn", "expiryDate", "receivedAt", "createdAt", "occurredAt", "recordedAt", "validFrom", "validUntil"]);
/** The numbers by which another page may name a row of a list. */
const STEP_KEYS = ["transferId", "movementId", "formId", "disposalId", "countId", "parId", "returnId", "adjustmentId", "contractId", "itemId"];
/** All known facts of a row in the side panel. */
function DetailPanel({row, lang, w, onClose, children, kind}: {row: Row; lang: Lang; w: Words; onClose: () => void; children?: ReactNode; kind?: string}) {
 const kv = Object.entries(row).filter(([k, v]) => DETAIL_LABELS[k] && v !== null && v !== "" && typeof v !== "object");
 // Panel title: the kind of record and its number, as drawn.
 const ref = str(row.recordNo ?? row.referenceCode ?? row.purchaseRef ?? row.requestNo ?? row.invoiceRef ?? row.contractRef ?? row.returnRef ?? row.receiptRef ?? row.lot ?? row.title);
 const head = [kind, ref].filter(Boolean).join(" · ") || w.detail;
 return <section className={css.card} aria-label={head}>
  <div className={css.cardHead}><h2>{head}</h2><button type="button" className={cx("button-secondary", css.rowBtn)} onClick={onClose}>{w.close}</button></div>
  <dl className={css.kv}>{kv.map(([k, v]) => <div key={k}><dt>{DETAIL_LABELS[k][lang === "fr" ? 1 : 0]}</dt><dd>{DATE_KEYS.has(k) ? dayOf(v, lang) : k === "unitCode" ? unitOf(row) : k === "method" ? codeWord(v, lang) : String(v)}</dd></div>)}</dl>
  <div data-stock-panel="">{children}</div>
 </section>;
}

type FormField = {key: string; label: [string, string]; kind?: "text" | "number" | "date" | "select" | "items" | "suppliers" | "orders" | "check" | "batch" | "units" | "bins" | "lots" | "stores"; options?: [string, string][]; wide?: boolean; /** May be left empty: the box is not marked as required. */ optional?: boolean};
/** A batch number as the service takes it (letters, digits and - _ . : /), or nothing. */
const codeOrNone = (v: string | undefined) => !(v ?? "").trim() || /^[A-Za-z0-9_.:/-]{1,160}$/.test((v ?? "").trim());
const NOT_LISTED: [string, string] = ["Type the name or the code to find the item. An item that is not in the list is first added under Items. A batch number takes letters, digits and - _ . : / without spaces.",
 "Écrivez le nom ou le code pour trouver l’article. Un article absent de la liste est d’abord ajouté dans Articles. Un numéro de lot prend des lettres, des chiffres et - _ . : / sans espace."];
/** The entry form of each page: its fields, and the command made from them. A form with a missing or wrong value makes no command. */
const FORMS: Partial<Record<StockSpecPage, {fields: FormField[]; submit: (v: Record<string, string>) => {path: string; body: Row} | null; note?: [string, string]}>> = {
 "cold-chain": {fields: [
   {key: "unitCode", label: ["Unit", "Unité"]}, {key: "temperatureCelsius", label: ["Temperature (°C)", "Température (°C)"], kind: "number"},
   {key: "freezer", label: ["Freezer", "Congélateur"], kind: "check"}],
  submit: v => v.unitCode.trim() && v.temperatureCelsius.trim() ? {path: OFFICE + "temperature", body: {unitCode: v.unitCode.trim(), temperatureCelsius: Number(v.temperatureCelsius), freezer: v.freezer === "true", commandId: uuidV4()}} : null},
 // The gift and the loan name one of the hospital's items, chosen from the list (itemId): a name typed by hand could match no item, and the
 // release would then have nothing to put on the shelf. The batch, the bin and the expiry are kept with the record when they are known.
 donations: {fields: [
   {key: "donor", label: ["Donor", "Donateur"]}, {key: "itemId", label: ["Item", "Article"], kind: "items"},
   {key: "quantity", label: ["Quantity", "Quantité"], kind: "number"}, {key: "valueMinor", label: ["Value", "Valeur"], kind: "number"},
   {key: "currency", label: ["Currency", "Devise"]}, {key: "lot", label: ["Batch (if known)", "Lot (si connu)"], optional: true},
   {key: "bin", label: ["Bin (if known)", "Casier (si connu)"], kind: "bins", optional: true}, {key: "expiryDate", label: ["Expiry", "Péremption"], kind: "date", optional: true},
   {key: "restriction", label: ["Restriction (required for short-dated)", "Restriction (requise si péremption courte)"], wide: true, optional: true}],
  note: NOT_LISTED,
  submit: v => v.donor.trim() && v.itemId && codeOrNone(v.lot) && /^\d+$/.test(v.quantity.trim()) ? {path: OFFICE + "donations", body: {donor: v.donor.trim(), itemId: v.itemId, itemTitle: (v.itemIdTitle ?? "").trim(), quantity: Number(v.quantity), valueMinor: v.valueMinor.trim() ? Number(v.valueMinor) : null, currency: v.currency.trim() || null, expiryDate: v.expiryDate || null, restriction: v.restriction.trim() || null, lot: v.lot.trim() || null, bin: v.bin.trim() || null, commandId: uuidV4()}} : null},
 "loans-and-consignment": {fields: [
   {key: "kind", label: ["Kind", "Nature"], kind: "select", options: [["LEND", "We lend · Nous prêtons"], ["BORROW", "We borrow · Nous empruntons"], ["CONSIGNMENT", "Consignment · Dépôt"]]},
   {key: "counterparty", label: ["Counterparty", "Partenaire"]}, {key: "itemId", label: ["Item", "Article"], kind: "items"},
   {key: "quantity", label: ["Quantity", "Quantité"], kind: "number"}, {key: "dueDate", label: ["Due date", "Échéance"], kind: "date", optional: true},
   // What comes in (we borrow, consignment) has its batch, bin and expiry; what we lend is taken from the shelf when the loan is approved.
   {key: "lot", label: ["Batch received (we borrow, consignment)", "Lot reçu (emprunt, dépôt)"], optional: true},
   {key: "bin", label: ["Bin (we borrow, consignment)", "Casier (emprunt, dépôt)"], kind: "bins", optional: true},
   {key: "expiryDate", label: ["Expiry of that batch", "Péremption de ce lot"], kind: "date", optional: true}],
  note: NOT_LISTED,
  submit: v => v.counterparty.trim() && v.itemId && codeOrNone(v.lot) && /^\d+$/.test(v.quantity.trim()) ? {path: OFFICE + "loans", body: {kind: v.kind || "LEND", counterparty: v.counterparty.trim(), itemId: v.itemId, itemTitle: (v.itemIdTitle ?? "").trim(), quantity: Number(v.quantity), dueDate: v.dueDate || null,
   ...(v.kind === "BORROW" || v.kind === "CONSIGNMENT" ? {lot: v.lot.trim() || null, bin: v.bin.trim() || null, expiryDate: v.expiryDate || null} : {lot: null, bin: null, expiryDate: null}), commandId: uuidV4()}} : null},
 "quality-complaints": {fields: [
   {key: "itemTitle", label: ["Item", "Article"]}, {key: "lot", label: ["Batch (if known)", "Lot (si connu)"], kind: "lots"},
   {key: "description", label: ["What is wrong", "Ce qui ne va pas"], wide: true}],
  submit: v => v.itemTitle.trim() && v.description.trim().length >= 5 ? {path: OFFICE + "complaints", body: {itemTitle: v.itemTitle.trim(), lot: v.lot.trim() || null, description: v.description.trim(), commandId: uuidV4()}} : null},
 "store-inspections": {fields: [
   {key: "storeCode", label: ["Store", "Magasin"], kind: "stores"},
   {key: "kind", label: ["Kind", "Nature"], kind: "select", options: [["GENERAL", "General · Général"], ["HOUSEKEEPING", "Housekeeping · Propreté"], ["PEST_CONTROL", "Pest control · Nuisibles"], ["TEMPERATURE_MAPPING", "Temperature mapping · Cartographie"]]},
   {key: "result", label: ["Result", "Résultat"], kind: "select", options: [["", "Choose… · Choisir…"], ["PASS", "Passed · Conforme"], ["ACTION_NEEDED", "Action needed · Action requise"]]},
   {key: "note", label: ["Note", "Note"], wide: true}],
  submit: v => v.storeCode.trim() && v.result ? {path: OFFICE + "inspections", body: {storeCode: v.storeCode.trim(), kind: v.kind || "GENERAL", result: v.result, note: v.note.trim() || null, commandId: uuidV4()}} : null},
 disposal: {fields: [
   {key: "batch", label: ["Batch on the shelf", "Lot en rayon"], kind: "batch", wide: true}, {key: "quantity", label: ["Quantity", "Quantité"], kind: "number"},
   // Nothing is chosen for the person: the method is on the certificate.
   {key: "method", label: ["Method", "Méthode"], kind: "select", options: [["", "Choose… · Choisir…"], ["RETURN_TO_SUPPLIER", "Return to supplier · Retour fournisseur"], ["INCINERATION", "Incineration · Incinération"], ["ENCAPSULATION", "Encapsulation · Encapsulation"], ["OTHER", "Other · Autre"]]},
   {key: "reason", label: ["Reason", "Motif"], wide: true}],
  submit: v => v.itemId && v.lot.trim() && v.bin.trim() && /^\d+$/.test(v.quantity.trim()) && v.method && v.reason.trim().length >= 5 ? {path: OFFICE + "disposals", body: {itemId: v.itemId, lot: v.lot.trim(), bin: v.bin.trim(), quantity: Number(v.quantity), reason: v.reason.trim(), method: v.method, commandId: uuidV4()}} : null},
 "recall-and-quarantine": {fields: [
   {key: "lot", label: ["Batch to hold", "Lot à bloquer"], kind: "lots"}, {key: "reason", label: ["Reason", "Motif"], wide: true}],
  submit: v => v.lot.trim() && v.reason.trim().length >= 5 ? {path: OFFICE + "recalls", body: {lot: v.lot.trim(), reason: v.reason.trim(), commandId: uuidV4()}} : null},
 "ward-par-levels": {fields: [
   {key: "unitCode", label: ["Department", "Service"], kind: "units"}, {key: "itemId", label: ["Item", "Article"], kind: "items"},
   {key: "parQuantity", label: ["Par level", "Niveau de dotation"], kind: "number"}, {key: "topupDay", label: ["Top-up day", "Jour de réappro"]}],
  submit: v => v.unitCode.trim() && v.itemId && /^\d+$/.test(v.parQuantity.trim()) ? {path: OFFICE + "par-levels", body: {unitCode: v.unitCode.trim(), itemId: v.itemId, parQuantity: Number(v.parQuantity), topupDay: v.topupDay.trim(), commandId: uuidV4()}} : null},
 kits: {fields: [
   {key: "nameEn", label: ["Kit name (EN)", "Nom du kit (EN)"]}, {key: "nameFr", label: ["Kit name (FR)", "Nom du kit (FR)"]},
   {key: "itemId", label: ["Item", "Article"], kind: "items"}, {key: "qty", label: ["Per kit", "Par kit"], kind: "number"}],
  submit: v => v.nameEn.trim() && v.nameFr.trim() && v.itemId && /^\d+$/.test(v.qty.trim()) ? {path: OFFICE + "kits", body: {nameEn: v.nameEn.trim(), nameFr: v.nameFr.trim(), lines: [{itemId: v.itemId, quantityPerKit: Number(v.qty)}], commandId: uuidV4()}} : null},
 "supplier-categories": {fields: [
   {key: "nameEn", label: ["Category (EN)", "Catégorie (EN)"]}, {key: "nameFr", label: ["Category (FR)", "Catégorie (FR)"]},
   {key: "itemCategories", label: ["Item categories covered", "Catégories d’articles couvertes"], wide: true}],
  submit: v => v.nameEn.trim() && v.nameFr.trim() ? {path: BUY + "supplier-categories", body: {nameEn: v.nameEn.trim(), nameFr: v.nameFr.trim(), itemCategories: v.itemCategories.trim(), commandId: uuidV4()}} : null},
 budgets: {fields: [
   {key: "costCentre", label: ["Department that pays", "Service qui paie"], kind: "units"}, {key: "currency", label: ["Currency", "Devise"]},
   {key: "limitMinor", label: ["Budget", "Budget"], kind: "number"}],
  submit: v => v.costCentre.trim() && /^[A-Za-z]{3}$/.test(v.currency.trim()) && /^\d+$/.test(v.limitMinor.trim()) ? {path: BUY + "budgets", body: {costCentre: v.costCentre.trim(), currency: v.currency.trim().toUpperCase(), limitMinor: Number(v.limitMinor), commandId: uuidV4()}} : null},
 contracts: {fields: [
   {key: "supplierId", label: ["Supplier", "Fournisseur"], kind: "suppliers"}, {key: "contractRef", label: ["Contract reference", "Référence du contrat"]},
   {key: "currency", label: ["Currency", "Devise"]}, {key: "ceilingMinor", label: ["Ceiling (optional)", "Plafond (facultatif)"], kind: "number"},
   {key: "validFrom", label: ["From", "De"], kind: "date"}, {key: "validUntil", label: ["To", "Au"], kind: "date"}],
  submit: v => v.supplierId && v.contractRef.trim() && /^[A-Za-z]{3}$/.test(v.currency.trim()) && v.validFrom && v.validUntil ? {path: "M21/procurement/suppliers/" + v.supplierId + "/contracts", body: {contractRef: v.contractRef.trim(), currency: v.currency.trim().toUpperCase(), ceilingMinor: v.ceilingMinor.trim() ? Number(v.ceilingMinor) : null, validFrom: v.validFrom, validUntil: v.validUntil, commandId: uuidV4()}} : null},
 "invoice-matching": {fields: [
   {key: "itemId", label: ["Order (requisition)", "Commande (demande d’achat)"], kind: "orders"},
   {key: "invoiceRef", label: ["Invoice reference", "Référence de la facture"]},
   {key: "amountMinor", label: ["Invoice amount", "Montant de la facture"], kind: "number"},
   {key: "currency", label: ["Currency", "Devise"]}],
  submit: v => v.itemId && v.invoiceRef.trim() && /^\d+$/.test(v.amountMinor.trim()) && /^[A-Za-z]{3}$/.test(v.currency.trim()) ? {path: "M21/procurement/" + v.itemId + "/invoice", body: {invoiceRef: v.invoiceRef.trim(), amountMinor: Number(v.amountMinor), currency: v.currency.trim().toUpperCase(), commandId: uuidV4()}} : null},
 transfers: {fields: [
   // The picked batch says the item, the batch number and the bin it leaves; the transfer number is made by the form.
   {key: "batch", label: ["Batch on the shelf", "Lot en rayon"], kind: "batch", wide: true}, {key: "toBin", label: ["To bin", "Vers l’emplacement"], kind: "bins"},
   {key: "quantity", label: ["Quantity", "Quantité"], kind: "number"}, {key: "referenceCode", label: ["Reference", "Référence"]},
   {key: "twoStep", label: ["Two steps: receiving store confirms (in transit until then)", "Deux étapes : le magasin destinataire confirme (en transit jusque-là)"], kind: "check"}],
  submit: v => v.itemId && v.lot.trim() && v.bin.trim() && v.toBin.trim() && /^\d+$/.test(v.quantity.trim()) && v.referenceCode.trim() ? {path: "M22/stores/items/" + v.itemId + "/transfers", body: {lot: v.lot.trim(), fromBin: v.bin.trim(), toBin: v.toBin.trim(), quantity: Number(v.quantity), referenceCode: v.referenceCode.trim(), twoStep: v.twoStep === "true", commandId: uuidV4()}} : null},
 items: {fields: [
   {key: "itemId", label: ["Item", "Article"], kind: "items"},
   {key: "titleFr", label: ["Name (FR)", "Nom (FR)"]},
   {key: "purchaseUnit", label: ["Purchase unit", "Unité d’achat"]}, {key: "issueUnit", label: ["Issue unit", "Unité de sortie"]},
   {key: "packFactor", label: ["Pack conversion: 1 purchase unit = ? issue units", "Conversion : 1 unité d’achat = ? unités de sortie"], kind: "number"},
   {key: "venClass", label: ["VEN class", "Classe VEN"], kind: "select", options: [["", "—"], ["V", "Vital · Vital"], ["E", "Essential · Essentiel"], ["N", "Necessary · Nécessaire"]]},
   {key: "abcClass", label: ["ABC class", "Classe ABC"], kind: "select", options: [["", "—"], ["A", "A"], ["B", "B"], ["C", "C"]]},
   {key: "barcode", label: ["Barcode", "Code-barres"]}, {key: "storageCondition", label: ["Storage condition", "Condition de stockage"]},
   {key: "defaultStore", label: ["Default store", "Magasin par défaut"]}, {key: "defaultZone", label: ["Zone", "Zone"]},
   {key: "defaultRack", label: ["Rack", "Rayonnage"]}, {key: "defaultShelf", label: ["Shelf", "Étagère"]},
   {key: "defaultBin", label: ["Default bin", "Emplacement par défaut"]},
   {key: "preferredSupplierRef", label: ["Preferred supplier (ID or reference)", "Fournisseur préféré (ID ou référence)"]},
   {key: "leadTimeDays", label: ["Lead time (days)", "Délai (jours)"], kind: "number"},
   {key: "safetyStock", label: ["Safety stock", "Stock de sécurité"], kind: "number"},
   {key: "minimumLevel", label: ["Minimum level", "Niveau minimum"], kind: "number"},
   {key: "lotTracked", label: ["Lot tracked", "Lot suivi"], kind: "check"},
   {key: "expiryTracked", label: ["Expiry tracked", "Péremption suivie"], kind: "check"},
   {key: "sterile", label: ["Sterile", "Stérile"], kind: "check"},
   {key: "hazardous", label: ["Hazardous", "Dangereux"], kind: "check"},
   {key: "assetFlag", label: ["Asset (not consumable stock)", "Immobilisation (pas un consommable)"], kind: "check"},
   {key: "freezeSensitive", label: ["Freeze-sensitive", "Sensible au gel"], kind: "check"}],
  submit: v => v.itemId ? {path: OFFICE + "items/" + v.itemId + "/profile", body: {
   titleFr: v.titleFr.trim() || null, purchaseUnit: v.purchaseUnit.trim() || null, issueUnit: v.issueUnit.trim() || null,
   packFactor: v.packFactor.trim() ? Number(v.packFactor) : null,
   venClass: v.venClass || null, abcClass: v.abcClass || null,
   barcode: v.barcode.trim() || null, storageCondition: v.storageCondition.trim() || null,
   defaultStore: v.defaultStore.trim() || null, defaultZone: v.defaultZone.trim() || null,
   defaultRack: v.defaultRack.trim() || null, defaultShelf: v.defaultShelf.trim() || null, defaultBin: v.defaultBin.trim() || null,
   preferredSupplierRef: v.preferredSupplierRef.trim() || null,
   leadTimeDays: v.leadTimeDays.trim() ? Number(v.leadTimeDays) : null,
   safetyStock: v.safetyStock.trim() ? Number(v.safetyStock) : null,
   minimumLevel: v.minimumLevel.trim() ? Number(v.minimumLevel) : null,
   lotTracked: v.lotTracked === "true", expiryTracked: v.expiryTracked === "true",
   sterile: v.sterile === "true", hazardous: v.hazardous === "true", assetFlag: v.assetFlag === "true",
   freezeSensitive: v.freezeSensitive === "true", commandId: uuidV4()}} : null},
};

/** S301: turn every "...Minor" amount typed in whole currency (for example 12 500 FCFA) into minor units before sending; null when one is refused. */
function toMinorUnits(vals: Record<string, string>): Record<string, string> | null {
 const out = {...vals}; const cur = (vals.currency ?? "").trim().toUpperCase();
 for (const k of Object.keys(out)) {
  if (!k.endsWith("Minor") || !out[k]?.trim()) continue;
  const typed = typedMinor(out[k], cur);
  if (!typed.ok) return null;
  out[k] = String(typed.minor);
 }
 return out;
}
/** One line for each choice of a form that has nothing in it, with the way to fill it. */
function GapLines({gaps, lang}: {gaps: Record<string, Gap | undefined>; lang: Lang}) {
 const fr = lang === "fr", lines = Object.entries(gaps).flatMap(([list, why]) => { const g = why ? gapWords(list, why, fr) : null; return g ? [g] : []; });
 return <>{lines.filter((g, i) => lines.findIndex(x => x.text === g.text) === i).map(g => <p key={g.text} className={css.line} role="status">{g.text}{g.href && <> <Link className={css.link} href={g.href}>{fr ? "Ouvrir la page" : "Open the page"}<ArrowRight aria-hidden="true"/></Link></>}</p>)}</>;
}
/** Shows the entry form of a page and reads the choices it needs (items, suppliers or orders). */
function RegisterForm({page, lang, w, onDone, onClose, start}: {page: StockSpecPage; lang: Lang; w: Words; onDone: () => void; onClose?: () => void; /** What the page before already knew. */ start?: Record<string, string>}) {
 const form = FORMS[page]; const currency = useCurrencyCode() ?? "";
 // What the system knows is filled in: the batch chosen on the page before, the hospital's currency, the number of a transfer.
 const fresh = () => ({...(start ?? {}), ...(page === "transfers" ? {referenceCode: transferNumber(facilityToday(), uuidV4())} : {})}) as Record<string, string>;
 const [vals, setVals] = useState<Record<string, string>>(fresh);
 const [units, setUnits] = useState<Row[]>([]); const [bins, setBins] = useState<Row[]>([]); const [lots, setLots] = useState<Row[]>([]); const [stores, setStores] = useState<Row[]>([]);
 const filled: Record<string, string> = {...Object.fromEntries((form?.fields ?? []).map(f => [f.key, ""])), currency, ...vals};
 const [items, setItems] = useState<Row[]>([]); const [busy, setBusy] = useState(false);
 const [problem, setProblem] = useState<string | null>(null); const [done, setDone] = useState(false);
 /** Lists of this form that hold nothing yet or could not be read: the form says so instead of offering an empty choice. */
 const [gaps, setGaps] = useState<Record<string, Gap | undefined>>({});
 useEffect(() => {
  const got = (list: string, r: Read, usable: Row[]) => setGaps(o => ({...o, [list]: r.state !== "ok" ? "failed" : usable.length ? undefined : "empty"}));
  const needsItems = form?.fields.some(f => f.kind === "items");
  const needsSuppliers = form?.fields.some(f => f.kind === "suppliers");
  const needsOrders = form?.fields.some(f => f.kind === "orders");
  if (needsItems) void readRows(OFFICE + "items-overview?limit=100").then(r => { if (r.state === "ok") setItems(r.rows); got("items", r, r.state === "ok" ? r.rows : []); });
  else if (needsSuppliers) void readRows(BUY + "suppliers?limit=100").then(r => { if (r.state === "ok") setItems(r.rows); got("suppliers", r, r.state === "ok" ? r.rows : []); });
  else if (needsOrders) void readRows(BUY + "orders?limit=100").then(r => { if (r.state === "ok") setItems(r.rows); got("orders", r, r.state === "ok" ? r.rows : []); });
  const has = (...kinds: string[]) => form?.fields.some(f => kinds.includes(f.kind ?? ""));
  if (has("batch", "lots")) void readRows(OFFICE + "batch-reconciliation?limit=200").then(r => { const left = r.state === "ok" ? r.rows.filter(b => (num(b.onShelf) ?? 0) > 0) : []; if (r.state === "ok") setLots(left); if (has("batch")) got("batch", r, left); });
  if (has("bins")) void readRows(OFFICE + "stores-bins?limit=200").then(r => { const inUse = r.state === "ok" ? r.rows.filter(b => b.retired !== true && b.storeRetired !== true) : []; if (r.state === "ok") setBins(inUse); got("bins", r, inUse); });
  if (has("stores")) void readRows(OFFICE + "stores").then(r => { if (r.state === "ok") setStores(r.rows.filter(b => b.retired !== true && str(b.name))); });
  if (has("units")) void getUnitDirectory().then(u => setUnits(u as unknown as Row[]), () => setUnits([]));
 }, [form]);
 if (!form) return null;
 const set = (k: string) => (e: {target: {value: string; checked?: boolean; type?: string}}) => setVals(o => ({...o, [k]: e.target.type === "checkbox" ? String(e.target.checked) : e.target.value}));
 async function submit() {
  const amounts = toMinorUnits({unitCode: "", itemId: "", lot: "", bin: "", ...filled});
  if (!amounts) { setProblem(AMOUNT_WORDS[lang === "fr" ? "fr" : "en"]); return; }
  const callBody = form!.submit(amounts);
  if (!callBody) { setProblem(lang === "fr" ? "Complétez les champs requis." : "Fill in the required fields."); return; }
  setBusy(true); setProblem(null);
  try { const saved = await post(callBody.path, callBody.body) as Row;
   const warnings = Array.isArray(saved.warnings) ? saved.warnings as Row[] : [];
   if (warnings.length) setProblem((lang === "fr" ? "Enregistré. Doublon possible : " : "Saved. Possible duplicate: ") + warnings.map(x => `${str(x.kind)} ${str(x.sku)} ${str(x.title)}`).join("; "));
   setDone(true); setVals(fresh()); onDone();
   // Saved: the window closes by itself. It stays open only for a warning that must be read.
   if (!warnings.length) onClose?.(); }
  catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); }
  finally { setBusy(false); }
 }
 // Create-form pickers start on "Choose…" as drawn (S300), not the list filter word "All".
 return <section className={css.card} aria-label={lang === "fr" ? "Nouvel enregistrement" : "New record"}>
  <div className={css.cardHead}><h2>{lang === "fr" ? "Nouvel enregistrement" : "New record"}</h2>{onClose && <button type="button" className={cx("button-secondary", css.rowBtn)} onClick={onClose}><X aria-hidden="true"/>{w.close}</button>}</div>
  {done && <p role="status"><CircleCheck aria-hidden="true"/> {lang === "fr" ? "Enregistré." : "Recorded."}</p>}
  {problem && <p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}
  <GapLines gaps={gaps} lang={lang}/>
  {form.note && <p className={css.line}>{form.note[lang === "fr" ? 1 : 0]}</p>}
  <div className={css.fields}>{form.fields.map(f => <label key={f.key} className={cx(f.wide && "w", f.kind === "check" && "c")}>{f.label[lang === "fr" ? 1 : 0]}{f.key.endsWith("Minor") && /^[A-Za-z]{3}$/.test(filled.currency.trim()) ? ", " + (filled.currency.trim().toUpperCase() === "XAF" ? "FCFA" : filled.currency.trim().toUpperCase()) : ""}
   {f.kind === "check" ? <input type="checkbox" checked={vals[f.key] === "true"} onChange={set(f.key)}/>
    : f.kind === "select" ? <select className={css.select} value={vals[f.key] ?? ""} onChange={set(f.key)}>{(f.options ?? []).map(o => <option key={o[0]} value={o[0]}>{optWord(o, lang === "fr")}</option>)}</select>
    // The item is found by typing its name or code (StockItemPicker), not picked from a list of every item of the hospital; its name travels with it.
    : f.kind === "items" ? <StockItemPicker id={"stock-new-" + page + "-" + f.key} className={css.select} items={items} lang={lang} value={vals[f.key] ?? ""}
       onChange={(id, row) => setVals(o => ({...o, [f.key]: id, [f.key + "Title"]: row ? str(row.title) : ""}))}/>
    : f.kind === "batch" ? <select className={css.select} value={batchKey(vals)} onChange={e => setVals(o => ({...o, ...batchValues(e.target.value)}))}><option value="">{lang === "fr" ? "Choisir…" : "Choose…"}</option>{lots.map(b => <option key={batchKey(b)} value={batchKey(b)}>{[str(b.title), (lang === "fr" ? "lot " : "batch ") + str(b.lot), str(b.bin), str(b.onShelf) + (lang === "fr" ? " en rayon" : " on the shelf")].join(" · ")}</option>)}</select>
    : f.kind === "units" ? <select className={css.select} value={vals[f.key] ?? ""} onChange={set(f.key)}><option value="">{lang === "fr" ? "Choisir…" : "Choose…"}</option>{units.map(u => <option key={str(u.unitCode)} value={str(u.unitCode)}>{str(u[lang]) || str(u.unitCode)}</option>)}</select>
    : f.kind === "bins" ? <select className={css.select} value={vals[f.key] ?? ""} onChange={set(f.key)}><option value="">{lang === "fr" ? "Choisir…" : "Choose…"}</option>{bins.filter(b => f.key === "bin" || str(b.bin) !== vals.bin).map(b => <option key={str(b.bin)} value={str(b.bin)}>{[str(b.bin), str(b.store)].filter(Boolean).join(" · ")}</option>)}</select>
    // A batch or a store the list does not hold can still be written: a recall may name a batch that is no longer on the shelf.
    : f.kind === "lots" || f.kind === "stores" ? <><input className={css.select} value={vals[f.key] ?? ""} onChange={set(f.key)} list={"stock-" + f.kind}/><datalist id={"stock-" + f.kind}>{f.kind === "lots" ? [...new Map(lots.map(b => [str(b.lot), str(b.title)])).entries()].map(([lot, title]) => <option key={lot} value={lot}>{title}</option>) : stores.map(b => <option key={str(b.name)} value={str(b.name)}/>)}</datalist></>
    : f.kind === "suppliers" ? <select className={css.select} value={vals[f.key] ?? ""} onChange={set(f.key)}><option value="">{lang === "fr" ? "Choisir…" : "Choose…"}</option>{items.map(r => <option key={str(r.supplierId)} value={str(r.supplierId)}>{str(r.title)}</option>)}</select>
    : f.kind === "orders" ? <select className={css.select} value={vals[f.key] ?? ""} onChange={set(f.key)}><option value="">{lang === "fr" ? "Choisir…" : "Choose…"}</option>{items.map(r => <option key={str(r.itemId)} value={str(r.itemId)}>{str(r.purchaseRef)} · {str(r.title)}</option>)}</select>
    : <DateInput className={css.select} type={f.kind === "date" ? "date" : f.kind === "number" ? "number" : "text"} value={filled[f.key] ?? ""} onChange={set(f.key)} required={!f.optional}/>}
  </label>)}</div>
  <div className={css.actions}><button type="button" className={cx("button-primary", css.btn)} disabled={busy} onClick={() => void submit()}><Plus aria-hidden="true"/>{w.create}</button></div>
 </section>;
}

/** Drawn head button of a page whose words list no action (7-stock-office.html: "New kit", "New disposal", "Set budget"): it opens the page's form. */
const FORM_BUTTON: Partial<Record<StockSpecPage, [string, string]>> = {kits: ["New kit", "Nouveau kit"], disposal: ["New disposal", "Nouvelle destruction"], budgets: ["Set budget", "Fixer le budget"],
 "ward-par-levels": ["New par level", "Nouvelle dotation"]};
/** The main step of a page, in its head as drawn (they stood in a bar under the list, or nowhere): form, words. The bar does not repeat them. */
const HEAD_FORMS: Partial<Record<StockSpecPage, [string, string, string][]>> = {suppliers: [["newsup", "Register supplier", "Enregistrer un fournisseur"]],
 "purchase-requisitions": [["newpr", "New requisition", "Nouvelle demande d’achat"]], returns: [["newret", "Return stock", "Retour de stock"]], "supplier-returns": [["newsret", "Return to supplier", "Retour au fournisseur"]],
 "stores-and-bins": [["addbin", "Add bin", "Ajouter un casier"], ["addstore", "Add store", "Ajouter un magasin"]]};
/** The right the service asks for the form behind a head button. The button is left out when the person is known not to hold it. */
const HEAD_RIGHT: Partial<Record<StockSpecPage, string>> = {contracts: "m21:qualify", "invoice-matching": "m21:order", budgets: "m21:configure", "supplier-categories": "m21:configure", "cold-chain": "m22:receive", donations: "m22:receive",
 "store-inspections": "m22:count", disposal: "m22:count", kits: "m22:reorder", "ward-par-levels": "m22:reorder", suppliers: "m21:create", "purchase-orders": "m21:create"};
/** Icon of the drawn head button of a page; a plus where the drawing adds something. */
const HEAD_ICON: Partial<Record<StockSpecPage, LucideIcon>> = {"cold-chain": Thermometer, "store-inspections": ClipboardCheck, "quality-complaints": MessageSquareWarning, "recall-and-quarantine": OctagonAlert};

/** Adds the names a reader needs to a row: who did it, and the department. Codes and accounts themselves are never shown. */
function useNamedRows(lang: Lang): (r: Row) => Row {
 const staff = useStaffNames(), directory = useStaffDirectory(), unitName = useStockUnitNames(true, lang);
 return useCallback((r: Row) => {
  const id = (str(r.receivedBy) || str(r.recordedBy) || str(r.inspectedBy) || str(r.actor)).toLowerCase(), unit = str(r.unitCode) || str(r.unitRef) || str(r.costCentre);
  const personName = id ? staff.people.find(p => p.practitionerId.toLowerCase() === id)?.displayName || directory.find(id)?.displayName || "" : "";
  return {...r, ...(id ? {personName} : {}), ...(unit ? {unitName: unitName(unit)} : {})};
 }, [staff.people, directory.entries, unitName]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** One drawn page of the stock office: list, filters, entry form and row actions, set up in CFG. */
/** One urgent issue that waits for its second person, as a row of the issue notes. An older one, kept in the register only, has no movement number. */
function urgentRow(r: Row): Row {
 let f: Row = {}; try { f = typeof r.fields === "string" ? JSON.parse(r.fields) as Row : {}; } catch { /* the row still shows its batch */ }
 return {formId: r.formId, issueRef: str(f.ref) || str(r.subjectRef), lot: r.subjectRef, unitCode: f.dept, quantity: f.q, lineCount: 1, status: "TO_REGULARISE", stockClasses: [], submittedAt: r.recordedAt};
}
export function StockDrawnPage({page}: {page: StockSpecPage}) {
 useCurrencyNames();
 useFacilityProfile(); // drawn again when the hospital's time zone has been read
 const [raw] = useShellLanguage(); const lang: Lang = raw === "fr" ? "fr" : "en"; const w = W[lang];
 const spec = STOCK_SPEC[page][lang]; const cfg = CFG[page];
 const [data, setData] = useState<Read>({state: "loading"});
 const [second, setSecond] = useState<Row[] | null>(null); const [secondFailed, setSecondFailed] = useState(false);
 const [chip, setChip] = useState(0), [q, setQ] = useState(""), [pg, setPg] = useState(1);
 const [sel, setSel] = useState<Row | null>(null);
 /** The hospital keeps no intake quarantine (receipt_quarantine_on_receipt = 0): the heading must not promise an inspection. */
 const cold = coldLimits(useStockSettings());
 const straightToStock = useStockRuleOff("receipt_quarantine_on_receipt"), ownCheck = useStockRuleOff("stock_check_needs_second_person");
 const [tick, setTick] = useState(0);
 const [formOpen, setFormOpen] = useState(false); const [saved, setSaved] = useState(false);
 /** The order whose receipt form is open, the values a new record starts with, and the record form to open with the chosen row. */
 const [receiving, setReceiving] = useState<string | null>(null);
 const [startWith, setStartWith] = useState<Record<string, string> | undefined>(undefined);
 const [startForm, setStartForm] = useState<string | undefined>(undefined);
 const [headStart, setHeadStart] = useState(false);
 const headMay = useCapabilities("operations", [HEAD_RIGHT[page]]), mayHead = headMay.can(HEAD_RIGHT[page]) !== false;
 // Words sent to the service: only for a list longer than what was read (ledger, audit trail); every other list is searched here.
 const [words, setWords] = useState("");
 // Issue notes and issued-vs-received come from the department request service.
 const deptPage = page === "issue-notes" || page === "issued-vs-received";
 const load = useCallback(async (again = false) => {
  // The reading every minute never turns a good list into an error (stock-start.ts keepShown).
  const put = (r: Read) => setData(o => again ? keepShown(o, r) : r);
  if (deptPage) {
   try {
    if (page === "issue-notes") {
     // An urgent issue waits here until another person regularises it: without its form number nobody could.
     const [list, urgent] = await Promise.all([listRequests({scope: "queue"}), readRows(OFFICE + "forms?kind=URGENT_ISSUE&state=PENDING&limit=100")]);
     const issued = list.filter(r => r.status === "ISSUED" || r.status === "PART_ISSUED" || r.status === "RECEIVED");
     // The urgent issues did not answer: the other notes are still shown, and the page says what is missing.
     put({state: "ok", ...(urgent.state === "ok" ? {} : {gap: ["The urgent issues that still need a second person could not be read. There may be some.", "Les sorties urgentes à régulariser n’ont pas pu être lues. Il peut y en avoir."] as [string, string]}), rows: [...(urgent.state === "ok" ? urgent.rows : []).map(urgentRow), ...issued.map(r => ({requestNo: r.requestNo, issueRef: r.issueRef ?? null, unitCode: r.unitCode, lineCount: r.lineCount, status: r.status, stockClasses: r.stockClasses ?? [], issuedValueMinor: r.issuedValueMinor ?? null, currency: r.currency ?? null, submittedAt: r.submittedAt ?? r.createdAt}))]});
    } else {
     // One read for all lines issued to departments, never one call per request.
     put(await readRows("M22/stores/issued-lines?limit=100"));
    }
   } catch (e) { const f = failure(e); put({state: "failed", kind: f.kind, code: f.code}); }
   return;
  }
  if (!cfg?.path) { setData({state: "ok", rows: []}); return; }
  void readRows(cfg.path, words).then(put);
  if (cfg.secondList) void readRows(cfg.secondList.path).then(r => { if (r.state === "ok") { setSecond(r.rows); setSecondFailed(false); } else if (!again) { setSecond([]); setSecondFailed(true); } });
 }, [cfg, deptPage, page, tick, words]);
 useEffect(() => { void load(); }, [load]);
 useEffect(() => { const id = setInterval(() => { if (document.visibilityState === "visible") void load(true); }, 60000); return () => clearInterval(id); }, [load]);

 // People and departments are written by name; the service sends the account and the code.
 const named = useNamedRows(lang);
 const rows = useMemo(() => data.state === "ok" ? data.rows.map(named) : [], [data, named]);
 // A button of another page brought the person here for one record: its form opens at once (see open-step.ts).
 const asked = useOpenStep();
 useOpenOnce(asked, data.state === "ok", ({step, on}) => {
  if (page === "receiving-queue") { if (step === "receive" && on) setReceiving(on); else showForm(document.getElementById("stock-intake")); return; }
  if (step === "new" && HEAD_FORMS[page]) { setHeadStart(true); return; }
  if (step === "new") { const [itemId = "", bin = "", lot = ""] = on.split("|"); setStartWith(page === "contracts" ? {supplierId: itemId} : {itemId, bin, lot}); setFormOpen(true); return; }
  const row = on ? rows.find(r => STEP_KEYS.some(k => str((r as Row)[k]) === on)) : undefined; if (!row) return;
  setStartForm(step === "match" ? "match" : undefined); setSel(row);
 });
 // The panel of the chosen row stands under the list: it comes into view with the cursor on its first action.
 useEffect(() => { if (sel) showForm(document.querySelector("[data-stock-panel]")); }, [sel]);
 const more = data.state === "ok" && data.more === true;
 useEffect(() => { if (!more && !words) return; const id = setTimeout(() => setWords(q.trim()), 400); return () => clearTimeout(id); }, [q, more, words]);
 const flt = useStockFilters({labels: spec.filters ?? [], enLabels: STOCK_SPEC[page].en.filters ?? [], rows, lang, partial: w.partial, onChange: () => setPg(1)});
 // Two pages draw their short list first (orders on their way, open recalls); the long list of this card is the second one.
 const mainList = spec.lists?.[page === "receiving-queue" || page === "recall-and-quarantine" ? 1 : 0];
 const cols = mainList?.cols ?? [];
 // Number of drawn data columns: a trailing empty header in the spec is already the action column.
 const dataColCount = cols.length > 0 && cols[cols.length - 1] === "" ? cols.length - 1 : cols.length;
 const known = chip === 0 || !cfg?.knownChips || cfg.knownChips.includes(chip);
 const chipOfRow = (r: Row): number[] => {
  if (page === "issue-notes") return [str(r.status) === "ISSUED" ? 1 : str(r.status) === "RECEIVED" ? 2 : str(r.status) === "PART_ISSUED" ? 3 : -1];
  if (page === "issued-vs-received") return [(num(r.issued) ?? 0) !== (num(r.received) ?? 0) && (num(r.issued) ?? 0) > 0 ? 1 : 3, (num(r.received) ?? 0) > 0 && (num(r.issued) ?? 0) === (num(r.received) ?? 0) ? 3 : -1, str(r.status) === "RECEIVED" ? 3 : 4];
  return cfg?.chipOf ? cfg.chipOf(r) : [];
 };
 // A matched invoice is not matched again. The list is read again after a save, so its row says it before the open panel does.
 const matched = page === "invoice-matching" && !!sel && matchStateOf(rows.find(r => str(r.itemId) === str(sel.itemId) && str(r.invoiceRef) === str(sel.invoiceRef)) ?? sel) === "MATCHED";
 const n = q.trim().toLowerCase();
 const shown = useMemo(() => known ? flt.shown.filter(r => (chip === 0 || chipOfRow(r).includes(chip)) && (!n || Object.values(r).map(str).join(" ").toLowerCase().includes(n))) : [], [flt.shown, chip, q, known, page]); // eslint-disable-line react-hooks/exhaustive-deps
 // S295: rows per page follow the drawing: 10 on batch trace, ledger and reconciliation; 12 on items,
 // audit trail and supplier categories; 8 on every other list. Paging is shown, so nothing is cut silently.
 const PER = page === "batch-trace" || page === "stock-ledger" || page === "count-reconciliation" ? 10
  : page === "items" || page === "audit-trail" || page === "supplier-categories" ? 12 : 8, pages = Math.max(1, Math.ceil(shown.length / PER)), at = Math.min(pg, pages);
 const chips = (spec.chips ?? []).map((label, i) => ({key: String(i), label, count: data.state === "ok" && (i === 0 || !cfg?.knownChips || cfg.knownChips.includes(i) || page === "issue-notes" || page === "issued-vs-received") ? (i === 0 ? rows.length : rows.filter(r => chipOfRow(r).includes(i)).length) : undefined}));
 const detailHref = (r: Row) => page === "issue-notes" ? r.formId ? undefined : "/workforce/stores/requests/" + str(r.requestNo) : cfg?.detailHref?.(r);
 const openLabel = w.open;
 const cellsFor = (r: Row): ReactNode[] => {
  if (page === "issue-notes") return [<span key="r"><b>{str(r.issueRef) || str(r.requestNo)}</b><small className={css.sub}>{r.formId ? str(r.lot) : str(r.requestNo)}</small></span>, unitOf(r), num(r.lineCount) ?? "—", r.issuedValueMinor != null ? money(r.issuedValueMinor, r.currency, lang) : lang === "fr" ? "Coût non enregistré" : "Cost not recorded", r.formId ? pill(lang === "fr" ? "À régulariser" : "To regularise", "warn") : pill(OFFICE_STATUS[lang][r.status as keyof (typeof OFFICE_STATUS)["en"]] ?? str(r.status))];
  if (page === "issued-vs-received") return [<span key="t"><b>{str(r.title)}</b><small className={css.sub}>{str(r.sku)}</small></span>, str(r.requestNo), num(r.issued) ?? "—", num(r.received) ?? "—",
   (num(r.issued) ?? 0) - (num(r.received) ?? 0), statePill((num(r.issued) ?? 0) === (num(r.received) ?? 0) ? w.balanced : w.difference, null)];
  return cfg ? cfg.cells(r, w, lang) : [];
 };
 const preview = (label: string) => <StockListPreview label={label} title={spec.title} lang={lang} cols={cols.slice(0, dataColCount)} rows={shown.map((r, i) => ({key: rk(r, i), cells: cellsFor(r)}))}
  note={[more ? lang === "fr" ? `Seules les ${rows.length} lignes les plus récentes ont été lues ; cette liste n’est pas complète.` : `Only the latest ${rows.length} lines were read; this list is not complete.` : "", data.state === "ok" && data.gap ? data.gap[lang === "fr" ? 1 : 0] : ""].filter(Boolean).join(" ") || undefined}/>;
 /** Every page with a list prints it from the head; these three kinds already have their own print button there. */
 const headPrint = (cfg?.path || deptPage) && dataColCount > 0 && page !== "items" && !(page === "suppliers" && spec.actions?.length) && !(RECONCILIATION_PAGES.includes(page) && spec.actions?.length === 2) ? preview(lang === "fr" ? "Imprimer la liste" : "Print list") : null;
 const kpis = cfg?.kpis && data.state === "ok" && spec.kpis ? spec.kpis.map((label, i) => ({key: label, icon: STOCK_ICON[page], label, value: cfg.kpis!(rows, w, lang)[i] ?? "—"})) : null;
 // S289/S290: the drawn head buttons are real buttons; on pages with a create form they open it in the drawn pop-up
 // (same request as before). Pages without a form keep the words as plain text rather than a dead button.
 const HeadIcon = HEAD_ICON[page] ?? Plus;
 const actionButtons = page === "items" ? <><StockFormButton page="items" id="newitem" lang={lang} label={lang === "fr" ? "Nouvel article" : "New item"} primary onSaved={() => setTick(t => t + 1)}/>
  <button type="button" className={cx("button-secondary", css.btn)} onClick={() => setFormOpen(true)}><SlidersHorizontal aria-hidden="true"/>{lang === "fr" ? "Réglages d’un article" : "Item settings"}</button>
  <StockItemsOutput lang={lang} all={rows} shown={shown} ready={data.state === "ok"} more={more}
   filter={shown.length === rows.length && !n ? "" : [q.trim(), chip ? chips[chip]?.label ?? "" : ""].filter(Boolean).join(" · ") || (lang === "fr" ? "filtres de la page" : "page filters")}/></>
  : RECONCILIATION_PAGES.includes(page) && spec.actions?.length === 2 ? <><PrepareForSignOff page={page} title={spec.title} label={spec.actions[0]} lang={lang} onSaved={() => setTick(t => t + 1)}/>{preview(spec.actions[1])}</>
  : HEAD_FORMS[page] ? <>{HEAD_FORMS[page]!.map(([id, en, fr], i) => <StockFormButton key={id + (i === 0 && headStart)} page={page} id={id} lang={lang} label={lang === "fr" ? fr : en} primary={i === 0} start={i === 0 && headStart} onSaved={() => { setSaved(true); setTick(t => t + 1); }}/>)}
   {page === "suppliers" && spec.actions?.length ? preview(spec.actions[0]) : null}</>
  : page === "purchase-orders" ? mayHead ? <Link className={cx("button-primary", css.btn)} href={stepHref("/workforce/procurement/purchase-requisitions", "new")}><Plus aria-hidden="true"/>{lang === "fr" ? "Nouvelle demande d’achat" : "New requisition"}</Link> : undefined
  : spec.actions?.length ? !mayHead && FORMS[page] ? undefined : spec.actions.map(a => FORMS[page]
  ? <button key={a} type="button" className={cx("button-secondary", css.btn)} onClick={() => setFormOpen(true)}><HeadIcon aria-hidden="true"/>{a}</button>
  : <span key={a} className={css.line}>{a}</span>)
  : page === "issue-notes" ? <UrgentIssue lang={lang} onDone={() => setTick(t => t + 1)}/>
  : page === "reports" ? <FinancePostingButton lang={lang} inHead/>
  : FORM_BUTTON[page] ? !mayHead ? undefined : <button type="button" className={cx("button-primary", css.btn)} onClick={() => setFormOpen(true)}><Plus aria-hidden="true"/>{FORM_BUTTON[page]![lang === "fr" ? 1 : 0]}</button> : undefined;
 return <StockShell>
  <Head variant="stock" icon={STOCK_ICON[page]} title={spec.title} sub={(page === "cold-chain" ? coldHeading(cold, lang === "fr") : page === "receiving-queue" && straightToStock ? (lang === "fr" ? "Contrôlez à l’arrivée. Les articles acceptés entrent directement en stock" : "Check on arrival. Accepted goods go straight into stock") : page === "receiving-queue" && ownCheck ? (lang === "fr" ? "Les nouveaux articles restent en quarantaine jusqu’à leur contrôle" : "New goods stay in quarantine until they are checked") : page === "suppliers" && headMay.can(HEAD_RIGHT[page]) === true ? (lang === "fr" ? "Enregistrer, approuver et suivre les fournisseurs" : "Register, approve and monitor suppliers") : spec.sub) || undefined} actions={page === "stock-ledger" ? <><FinancePostingButton lang={lang} inHead/>{headPrint}</> : headPrint ? <>{actionButtons}{headPrint}</> : actionButtons}/>
  {saved && !formOpen && <p className={css.line} role="status"><CircleCheck aria-hidden="true"/> {lang === "fr" ? "Enregistré." : "Recorded."}</p>}
  {kpis && <Kpis label={spec.title} items={kpis}/>}
  {page === "cold-chain" && data.state === "ok" && <ColdChainChart rows={rows} lang={lang}/>}
  {page === "items" && !rows.some(r => (num(r.stockValueMinor) ?? 0) > 0) && <p className={css.line} role="status">{w.noValue}</p>}
  {page === "controlled-register" && <p className={css.line} role="status">{lang === "fr" ? "Les médicaments contrôlés relèvent de la pharmacie ; seuls les articles du magasin marqués contrôlés apparaissent ici." : "Controlled medicines belong to pharmacy; only stores items flagged controlled appear here."}</p>}
  {page === "stock-and-accounts" && <p className={css.line} role="status">{lang === "fr" ? "La colonne des comptes reste vide jusqu’à ce que le comptable confirme les numéros." : "The account column stays empty until the accountant confirms the numbers."}</p>}
  {/* Reports, settings and the period close have no list of their own here: their cards follow. */}
  {(cfg?.path || deptPage) && <section className={cx(css.card, css.flush)} aria-label={mainList?.title ?? spec.title}>
   {mainList?.title && <div className={css.bar}><h2 className={css.cardTitle}>{mainList.title}</h2></div>}
   {/* S293: the drawing puts the status chips first, then search and filters, then the table. */}
   {chips.length > 0 && <Chips label={spec.title} items={chips} active={String(chip)} onChange={k => { setChip(+k); setPg(1); }}/>}
   <div className={css.bar}>
    <SearchBox value={q} onChange={v => { setQ(v); setPg(1); }} label={w.search}/>
    {flt.controls}
    {data.state === "ok" && <span className={css.count} aria-live="polite">{lang === "fr" ? `${shown.length} sur ${rows.length}` : `${shown.length} of ${rows.length}`}</span>}
    {more && <span className={css.count}>{lang === "fr" ? "Les plus récents ; cherchez pour trouver les plus anciens." : "The latest ones; search to find older ones."}</span>}
   </div>
   {data.state === "ok" && data.stale && <p className={css.line} role="status">{staleWords(lang === "fr")}</p>}
   {data.state === "ok" && data.gap && <p className={css.line} role="status">{data.gap[lang === "fr" ? 1 : 0]}</p>}
   {data.state === "loading" ? <StateMessage kind="loading" lang={lang} message={w.loading}/>
    : data.state === "failed" ? <FailureNote read={data} w={w} lang={lang} onRetry={() => setTick(t => t + 1)}/>
    : !known ? <><Table caption={spec.title} cols={cols} rows={[]}/><Empty>{lang === "fr" ? "Cette liste ne distingue pas encore ces dossiers. Choisissez « Tout » pour les voir tous." : "This list cannot tell these records apart yet. Choose “All” to see every record."}</Empty></>
    : shown.length === 0 ? <><Table caption={spec.title} cols={cols} rows={[]}/><Empty>{(rows.length === 0 && !words ? startWords(page, lang === "fr") : null) ?? spec.empty ?? w.nothing}</Empty></>
    : <Table caption={spec.title} cols={dataColCount === cols.length ? [...cols, ""] : cols} numeric={cfg?.numeric} rows={shown.slice((at - 1) * PER, at * PER).map((r, i) => {
      const href = detailHref(r);
      // S297: keep every drawn header (the last one is a real column such as "Left" or "Status");
      // the row buttons get their own unlabelled column after the drawn ones.
      const cells = [...cellsFor(r)].slice(0, dataColCount);
      while (cells.length < dataColCount) cells.push("—");
      cells.push(href
       ? <span key="a" className={css.actions}>{page === "purchase-requisitions" && str(r.status) === "DRAFT" && <SubmitRequisitionButton itemId={str(r.itemId)} name={purchaseTitle(r.title, lang)} lang={lang}/>}{page === "purchase-requisitions" && str(r.status) === "APPROVED" && <OrderSentButton itemId={str(r.itemId)} name={purchaseTitle(r.title, lang)} lang={lang}/>}<Link className={cx("button-secondary", css.rowBtn)} href={href}><FileText aria-hidden="true"/>{openLabel}</Link><button type="button" className={cx("button-secondary", css.rowBtn)} onClick={() => { setStartForm(undefined); setSel(sel === r ? null : r); }}><Eye aria-hidden="true"/>{w.detail}</button></span>
       : <button type="button" key="a" className={cx("button-secondary", css.rowBtn)} onClick={() => { setStartForm(undefined); setSel(sel === r ? null : r); }}><Eye aria-hidden="true"/>{w.detail}</button>);
      return {key: rk(r, i), cells};
     })}/>}
   <StockPager page={at} pages={pages} onPage={setPg} lang={lang}/>
  </section>}
  <StockFormBar page={page} lang={lang} omit={page === "issue-notes" ? ["urgissue"] : HEAD_FORMS[page]?.map(f => f[0])} row={sel ?? undefined} onSaved={() => setTick(t => t + 1)}/>
  {sel && <DetailPanel row={sel} lang={lang} w={w} kind={spec.title} onClose={() => setSel(null)}>
   {page === "suppliers" ? <SupplierSteps row={sel} lang={lang} onSaved={() => { setSel(null); setTick(t => t + 1); }}/> : <StockFormBar key={rk(sel, 0)} page={page} lang={lang} record start={startForm} omit={page === "issue-notes" && !sel.formId ? ["regular"] : matched ? ["match"] : page === "purchase-orders" ? orderOmit(sel) : undefined} row={sel} onSaved={() => { if (page === "issue-notes") setSel(null); setTick(t => t + 1); }} refText={str(sel.requestNo ?? sel.purchaseRef ?? sel.invoiceRef ?? sel.contractRef ?? sel.receiptRef ?? sel.returnRef ?? sel.sku ?? sel.title ?? sel.lot)}/>}
   {page === "items" && sel.retired === true && <p className={css.line} role="status">{(lang === "fr" ? "Article inactif. Motif : " : "Item out of use. Reason: ") + str(sel.retiredReason)}</p>}
   {page === "items" && str(sel.itemId) && <div className={css.actions}><LifecycleButton kind="items" refId={str(sel.itemId)} name={str(sel.title)} retired={sel.retired === true} lang={lang} onDone={() => { setSel(null); setTick(t => t + 1); }}/></div>}
   {page === "stores-and-bins" && str(sel.bin) && <div className={css.actions}><LifecycleButton kind="bins" refId={str(sel.bin)} name={str(sel.bin)} retired={sel.retired === true} lang={lang} onDone={() => { setSel(null); setTick(t => t + 1); }}/></div>}
   {page === "returns" && sel.waiting === true && <ReceiveReturn key={str(sel.formId)} row={sel} lang={lang} onDone={() => { setSel(null); setTick(t => t + 1); }}/>}
   {page === "returns" && str(sel.movementId) && <ReturnActions key={str(sel.movementId)} row={sel} lang={lang} onDone={() => setTick(t => t + 1)}/>}
   {page === "loans-and-consignment" && <LoanActions row={sel} lang={lang} onDone={() => setTick(t => t + 1)}/>}
   {page === "donations" && str(sel.status) === "RECEIVED" && <DecisionButtons label={lang === "fr" ? "Approuver le don" : "Approve donation"} path={OFFICE + "donations/" + str(sel.donationId) + "/decision"} lang={lang} onDone={() => setTick(t => t + 1)}/>}
   {page === "disposal" && <DisposalActions key={str(sel.disposalId)} row={sel} lang={lang} onDone={status => { if (status) setSel(o => o && {...o, status}); setTick(t => t + 1); }}/>}
   {page === "ward-par-levels" && str(sel.parId) && <><CupboardAction parId={str(sel.parId)} lang={lang} onDone={() => setTick(t => t + 1)}/>
    {(num(sel.toTopUp) ?? 0) > 0 && <TopUpRequestAction row={sel} lang={lang}/>}</>}
   {page === "transfers" && str(sel.state) === "IN_TRANSIT" && str(sel.transferId) && <ReceiveTransferAction key={str(sel.transferId)} sent={num(sel.quantity) ?? 0} from={str(sel.fromBin)} transferId={str(sel.transferId)} lang={lang} onDone={() => setTick(t => t + 1)}/>}
   {page === "supplier-returns" && str(sel.creditState) === "EXPECTED" && str(sel.returnId) && <CreditAction returnId={str(sel.returnId)} lang={lang} onDone={() => setTick(t => t + 1)}/>}
   {page === "items" && str(sel.itemId) && <p className={css.line}><Link className={css.link} href={"/workforce/stores/items/" + str(sel.itemId) + "/stock-card"}>{lang === "fr" ? "Fiche de stock" : "Stock card"}<ArrowRight aria-hidden="true"/></Link></p>}
   {page === "transfers" && str(sel.transferId) && <p className={css.line}><Link className={css.link} href={"/workforce/stores/transfers/" + str(sel.transferId) + "/print"}>{lang === "fr" ? "Bon de transfert (imprimer)" : "Transfer note (print)"}<ArrowRight aria-hidden="true"/></Link></p>}
   {page === "returns" && str(sel.movementId) && <p className={css.line}><Link className={css.link} href={"/workforce/stores/returns/" + str(sel.movementId) + "/print"}>{lang === "fr" ? "Bon de retour (imprimer)" : "Return note (print)"}<ArrowRight aria-hidden="true"/></Link></p>}
   {page === "disposal" && str(sel.status) === "COMPLETED" && str(sel.disposalId) && <p className={css.line}><Link className={css.link} href={"/workforce/stores/disposal/" + str(sel.disposalId) + "/print"}>{lang === "fr" ? "Certificat de destruction (imprimer)" : "Disposal certificate (print)"}<ArrowRight aria-hidden="true"/></Link></p>}
   {page === "supplier-categories" && str(sel.categoryId) && <CategoryAction id={str(sel.categoryId)} state={str(sel.state)} lang={lang} onDone={() => setTick(t => t + 1)}/>}
   {page === "budgets" && <section className={css.card} aria-label={lang === "fr" ? "Budget de la catégorie" : "Category budget"}>
    <div className={css.cardHead}><h2>{(lang === "fr" ? "Budget de la catégorie " : "Category budget ") + str(sel.costCentre)}</h2></div>
    <Table caption={lang === "fr" ? "Budget de la catégorie" : "Category budget"} cols={lang === "fr" ? ["Budget", "Engagé", "Reste"] : ["Budget", "On order", "Left"]}
     rows={[{key: "b", cells: [money(sel.limitMinor, sel.currency, lang), money(sel.onOrderMinor ?? sel.committedMinor, sel.currency, lang), money(sel.remainingMinor, sel.currency, lang)]}]}/>
    <BudgetOrders costCentre={str(sel.costCentre)} currency={str(sel.currency)} lang={lang}/>
   </section>}
   {page === "period-close" && <p className={css.line}>{lang === "fr" ? "Utilisez les boutons ci-dessous." : "Use the buttons below."}</p>}
  </DetailPanel>}
  {page === "period-close" && <PeriodPanel lang={lang} w={w} onDone={() => setTick(t => t + 1)}/>}
  {page === "reports" && <ReportsDocuments lang={lang} w={w}/>}
  {page === "reports" && <StockReportTabs lang={lang}/>}
  {page === "settings" && <SettingsPanel lang={lang} w={w}/>}
  {cfg?.secondList && second !== null && <section className={cx(css.card, css.flush)} aria-label={spec.lists?.[1]?.title ?? spec.title}>
   {spec.lists?.[1]?.title && <div className={css.bar}><h2 className={css.cardTitle}>{spec.lists[1].title}</h2></div>}
   {page === "cold-chain" ? <Table caption={spec.lists?.[1]?.title ?? spec.title} cols={cfg.secondList.cols(lang)} rows={second.filter(r => str(r.coldChain) === "true").map((r, i) => ({key: rk(r, i), cells: cfg.secondList!.cells(named(r), w, lang)}))}/>
    : <Table caption={spec.lists?.[1]?.title ?? spec.title} cols={cfg.secondList.cols(lang)} rows={second.map((r, i) => ({key: rk(r, i), cells: cfg.secondList!.cells(named(r), w, lang)}))}/>}
   {secondFailed ? <Empty>{w.noRead}</Empty> : page === "cold-chain" && second.filter(r => str(r.coldChain) === "true").length === 0 && <Empty>{lang === "fr" ? "Aucun article marqué chaîne du froid." : "No item is flagged cold-chain."}</Empty>}
  </section>}
  {(spec.lists?.length ?? 0) > 1 && !cfg?.secondList && page !== "period-close" && page !== "reports" && page !== "settings" && page !== "receiving-queue" && page !== "recall-and-quarantine" && <section className={cx(css.card, css.flush)} aria-label={spec.lists![1].title ?? spec.title}>
   {spec.lists?.[1]?.title && <div className={css.bar}><h2 className={css.cardTitle}>{spec.lists[1].title}</h2></div>}
   <Table caption={spec.lists?.[1]?.title ?? spec.title} cols={spec.lists?.[1]?.cols ?? []} rows={[]}/><Empty>{w.partial}</Empty></section>}
  {page === "receiving-queue" && <><ReceivingSecondList lang={lang} w={w} tick={tick} onReceive={setReceiving}/><ReceivingForm lang={lang} onDone={() => setTick(t => t + 1)}/>
   {receiving && <DrawnDialog label={lang === "fr" ? "Recevoir la commande" : "Receive the order"} onClose={() => setReceiving(null)} wide><ReceivingForm key={receiving} lang={lang} order={receiving} onDone={() => setTick(t => t + 1)} onClose={() => setReceiving(null)}/></DrawnDialog>}
   <IntakePanel lang={lang} onDone={() => setTick(t => t + 1)}/></>}
  {page === "recall-and-quarantine" && <RecallsPanel lang={lang} onDone={() => setTick(t => t + 1)}/>}
  {page === "cold-chain" && <ExcursionPanel lang={lang} onDone={() => setTick(t => t + 1)}/>}
  {page === "stores-and-bins" && <StoresPanel lang={lang} reload={tick} onDone={() => setTick(t => t + 1)}/>}
  {page === "stores-and-bins" && <RestrictedAreasPanel lang={lang}/>}
  {page === "suppliers" && <SupplierPerformancePanel lang={lang}/>}
  {page === "reports" && <KpiPanel lang={lang}/>}
  {page === "suppliers" && <p className={css.line}><Link className={css.link} href="/workforce/stores/supplier-returns">{lang === "fr" ? "Retours fournisseurs : tous les fournisseurs" : "Supplier returns: all suppliers"}<ArrowRight aria-hidden="true"/></Link> · <Link className={css.link} href="/workforce/procurement/contracts">{lang === "fr" ? "Contrats : tous les fournisseurs" : "Contracts: all suppliers"}<ArrowRight aria-hidden="true"/></Link></p>}
  {/* S290: the create form opens from the head button in the drawn pop-up; without a head button it stays on the page. */}
  {FORMS[page] && (spec.actions?.length || page === "items" || FORM_BUTTON[page])
   ? formOpen && <DrawnDialog label={lang === "fr" ? "Nouvel enregistrement" : "New record"} onClose={() => { setFormOpen(false); setStartWith(undefined); }}><RegisterForm page={page} lang={lang} w={w} start={startWith} onDone={() => { setSaved(true); setTick(t => t + 1); }} onClose={() => { setFormOpen(false); setStartWith(undefined); }}/></DrawnDialog>
   : <RegisterForm page={page} lang={lang} w={w} onDone={() => setTick(t => t + 1)}/>}
  {page !== "reports" && spec.cards?.map(c => <p key={c} className={css.line} role="status">{c}: {w.partial}</p>)}
 </StockShell>;
}

/** Accept or refuse a record that waits for a decision. */
function DecisionButtons({label, path, lang, onDone}: {label: string; path: string; lang: Lang; onDone: () => void}) {
 const [busy, setBusy] = useState(false); const [problem, setProblem] = useState<string | null>(null);
 const go = async (accept: boolean) => { setBusy(true); setProblem(null); try { await post(path, {accept, commandId: uuidV4()}); onDone(); } catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); } finally { setBusy(false); } };
 return <div>{problem && <p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}<div className={css.actions}>
  <button type="button" className={cx("button-primary", css.rowBtn)} disabled={busy} onClick={() => void go(true)}>{label}</button>
  <button type="button" className={cx("button-secondary", css.rowBtn)} disabled={busy} onClick={() => void go(false)}>{lang === "fr" ? "Refuser" : "Refuse"}</button></div></div>;
}
/** The next steps of a loan or consignment, according to its state. */
function LoanActions({row, lang, onDone}: {row: Row; lang: Lang; onDone: () => void}) {
 const id = str(row.loanId); const status = str(row.status); const [problem, setProblem] = useState<string | null>(null);
 const btn = (label: string, suffix: string) => <button key={suffix} type="button" className={cx("button-secondary", css.rowBtn)} onClick={async () => { setProblem(null); try { await post(OFFICE + "loans/" + id + "/" + suffix, {commandId: uuidV4()}); onDone(); } catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); } }}>{label}</button>;
 return <div className={css.actions}>{problem && <p className={css.crit} role="alert">{officeRefusal(lang, problem)}</p>}{status === "PENDING_APPROVAL" && btn(lang === "fr" ? "Approuver" : "Approve", "approve")}
  {status === "OPEN" && btn(lang === "fr" ? "Marquer rendu" : "Mark returned", "return")}
  {status === "PENDING_APPROVAL" && btn(lang === "fr" ? "Annuler" : "Cancel", "cancel")}</div>;
}
/** Codes that leave open whether the step was done: the page then reads the record instead of guessing. */
const UNSURE = new Set(["operations_answer_lost", "operations_unavailable", "operations_upstream_unavailable", "operations_protocol_error", "response_too_large"]);
/** Approves a disposal, records its certificate, then shows what is still held of the batch. onDone gets the new state when the page must show it at once. */
function DisposalActions({row, lang, onDone}: {row: Row; lang: Lang; onDone: (status?: string) => void}) {
 const fr = lang === "fr";
 const id = str(row.disposalId); const [cert, setCert] = useState(""); const [problem, setProblem] = useState<string | null>(null);
 const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);
 const completed = () => { setDone(true); setProblem(null); onDone("COMPLETED"); };
 async function complete() {
  setBusy(true); setProblem(null);
  try { await post(OFFICE + "disposals/" + id + "/complete", {certificateRef: cert.trim(), commandId: uuidV4()}); completed(); }
  catch (e) {
   const code = e instanceof OperationsError ? e.message : "operations_unavailable";
   // The answer was lost, or this is the press after it: the record says whether the goods have left the stock.
   if (UNSURE.has(code) || code === "disposal_not_approved") {
    const now = await readRows(OFFICE + "disposals?limit=100");
    if (now.state === "ok" && now.rows.some(r => str(r.disposalId) === id && str(r.status) === "COMPLETED")) { completed(); setBusy(false); return; }
   }
   setProblem(UNSURE.has(code) ? (fr ? "Nous n’avons pas pu lire la réponse. Appuyez à nouveau : le stock n’est diminué qu’une fois." : "We could not read the answer. Press again: the stock is lowered only once.") : code);
  }
  setBusy(false);
 }
 if (str(row.status) === "REQUESTED") return <DecisionButtons label={fr ? "Approuver la destruction" : "Approve disposal"} path={OFFICE + "disposals/" + id + "/decision"} lang={lang} onDone={() => onDone()}/>;
 if (str(row.status) === "APPROVED") return <div>{problem && <p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}
  <label className={css.filter}>{fr ? "Référence du certificat" : "Certificate reference"}<input className={css.select} value={cert} onChange={e => setCert(e.target.value)}/></label>
  <button type="button" className={cx("button-primary", css.rowBtn)} disabled={busy || !cert.trim()} onClick={() => void complete()}>{fr ? "Terminer et sortir du stock" : "Complete and remove from stock"}</button></div>;
 if (str(row.status) === "COMPLETED") return <>{done && <p role="status"><CircleCheck aria-hidden="true"/> {fr ? "Terminé : la quantité est sortie du stock, une seule fois." : "Completed: the quantity has left the stock, once."}</p>}
  <RestOfBatch lot={str(row.lot)} lang={lang}/></>;
 return null;
}
/**
 * What is still held of a batch after a part of it has left. Who may decide in the stores (the hospital's pick of jobs) and did not start the hold frees it here, by the
 * same step as "Close" on the recall page; the service checks both again. A recall or a temperature excursion has its own rules and stays on that page.
 */
function RestOfBatch({lot, lang}: {lot: string; lang: Lang}) {
 const fr = lang === "fr", me = useCurrentStaff(), rights = useStockRights([DECIDES]);
 const [hold, setHold] = useState<Row | null>(null); const [freed, setFreed] = useState(false); const [busy, setBusy] = useState(false); const [problem, setProblem] = useState<string | null>(null);
 useEffect(() => { let live = true;
  void readRows(OFFICE + "recalls?limit=100").then(r => { if (live && r.state === "ok") setHold(r.rows.find(x => str(x.lot) === lot && str(x.status) === "OPEN" && (num(x.heldQuantity) ?? 0) > 0) ?? null); });
  return () => { live = false; };
 }, [lot]);
 async function free() {
  if (!await confirmEnding(lang, fr ? "Libérer le reste du lot" : "Free the rest of the batch", lot + " · " + str(hold!.heldQuantity) + (str(hold!.reason) ? " · " + str(hold!.reason) : ""), fr ? "La quantité bloquée retourne en rayon et peut de nouveau être servie." : "The held quantity goes back on the shelf and can be issued again.")) return;
  setBusy(true); setProblem(null);
  try { await post(OFFICE + "recalls/" + str(hold!.recallId) + "/close", {commandId: uuidV4()}); setFreed(true); }
  catch (e) { const code = e instanceof OperationsError ? e.message : "operations_unavailable";
   setProblem(UNSURE.has(code) ? (fr ? "Nous n’avons pas pu lire la réponse. Appuyez à nouveau : le lot n’est libéré qu’une fois." : "We could not read the answer. Press again: the batch is freed only once.") : code); }
  setBusy(false);
 }
 if (!hold) return null;
 if (freed) return <p role="status"><CircleCheck aria-hidden="true"/> {fr ? "Le reste du lot est de nouveau utilisable." : "The rest of the batch can be used again."}</p>;
 const mine = hold.ownDecisionAllowed !== true && !!me && str(hold.startedBy).toLowerCase() === me.toLowerCase(), may = rights.can(DECIDES);
 return <div>
  <p className={css.line}>{(fr ? "Encore bloqué dans le lot " : "Still held in batch ") + lot + (fr ? " : " : ": ") + str(hold.heldQuantity) + ". " + str(hold.reason)}</p>
  {problem && <p className={css.crit} role="alert">{officeRefusal(lang, problem)}</p>}
  {str(hold.kind) !== "QUARANTINE" ? <p className={css.line}><Link className={css.link} href="/workforce/stores/recall-and-quarantine">{fr ? "Rappels et quarantaine" : "Recall and quarantine"}<ArrowRight aria-hidden="true"/></Link></p>
   : rights.phase === "loading" ? null
   : mine ? <p className={css.line}>{fr ? "Vous avez bloqué ce lot : une autre personne qui peut corriger le stock libère le reste." : "You held this batch: another person who may correct the stock frees the rest."}</p>
   : may === false ? <p className={css.line}>{hold.ownDecisionAllowed === true ? (fr ? "Une personne qui peut corriger le stock libère le reste." : "A person who may correct the stock frees the rest.")
    : fr ? "Une personne qui peut corriger le stock libère le reste, si elle n’a pas bloqué le lot." : "A person who may correct the stock frees the rest, if they did not hold the batch."}</p>
   : <button type="button" className={cx("button-secondary", css.rowBtn)} disabled={busy} onClick={() => void free()}><Check aria-hidden="true"/>{fr ? "Libérer le reste du lot" : "Free the rest of the batch"}</button>}
 </div>;
}
/** Records how much a ward's cupboard holds now. */
function CupboardAction({parId, lang, onDone}: {parId: string; lang: Lang; onDone: () => void}) {
 const [qty, setQty] = useState(""); const [problem, setProblem] = useState<string | null>(null);
 return <div>{problem && <p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}
  <label className={css.filter}>{lang === "fr" ? "En armoire maintenant" : "In cupboard now"}<input className={css.select} type="number" min={0} value={qty} onChange={e => setQty(e.target.value)}/></label>
  <button type="button" className={cx("button-primary", css.rowBtn)} disabled={!/^\d+$/.test(qty.trim())} onClick={async () => { try { await post(OFFICE + "par-levels/" + parId + "/cupboard", {quantity: Number(qty), commandId: uuidV4()}); onDone(); } catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); } }}>{lang === "fr" ? "Enregistrer" : "Record"}</button></div>;
}
/** Puts a supplier category in use or out of use. */
function CategoryAction({id, state, lang, onDone}: {id: string; state: string; lang: Lang; onDone: () => void}) {
 const [problem, setProblem] = useState("");
 return <>{problem && <p className={css.crit} role="alert">{officeRefusal(lang, problem)}</p>}<button type="button" className={cx("button-secondary", css.rowBtn)} onClick={async () => { try { await post(BUY + "supplier-categories/" + id + "/state", {state: state === "ACTIVE" ? "RETIRED" : "ACTIVE", commandId: uuidV4()}); setProblem(""); onDone(); } catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); } }}>
  {state === "ACTIVE" ? (lang === "fr" ? "Retirer (statut)" : "Retire (status)") : (lang === "fr" ? "Réactiver" : "Reactivate")}</button></>;
}
// S329: return condition and decision codes shown as words; the code is still what is sent.
const RETURN_CONDITION: [string, string, string][] = [["SERVICEABLE", "Fit for use", "Utilisable"], ["DAMAGED", "Damaged", "Endommagé"], ["EXPIRED", "Expired", "Périmé"],
 ["RECALLED", "Recalled", "Rappelé"], ["OPENED_OR_USED", "Opened or used", "Ouvert ou utilisé"], ["QUARANTINE_REVIEW", "Needs quarantine review", "À examiner en quarantaine"]];
const RETURN_OUTCOME: [string, string, string][] = [["RESTOCK", "Put back in stock", "Remettre en stock"], ["DISPOSE", "Dispose", "Détruire"], ["RETURN_TO_SUPPLIER", "Return to supplier", "Retour fournisseur"]];
/** S321: drawn column chart of cold-chain readings, one chart per unit so readings of different units are never joined. */
function ColdChainChart({rows, lang}: {rows: Row[]; lang: Lang}) {
 const fr = lang === "fr";
 const byUnit = new Map<string, Row[]>();
 for (const r of rows) { if (num(r.temperatureCelsius) == null) continue; const u = str(r.unitCode) || "—"; byUnit.set(u, [...(byUnit.get(u) ?? []), r]); }
 if (byUnit.size === 0) return null;
 const label = (r: Row, i: number) => { const d = new Date(str(r.recordedAt)); return (Number.isNaN(d.getTime()) ? "#" + (i + 1)
  : new Intl.DateTimeFormat(fr ? "fr-FR" : "en-GB", {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: facilityZone() ?? DAY_ZONE}).format(d)); };
 return <section className={css.card} aria-label={fr ? "Relevés de température" : "Temperature readings"}>
  <div className={css.cardHead}><h2>{fr ? "Relevés de température, °C" : "Temperature readings, °C"}</h2></div>
  {[...byUnit.entries()].map(([unit, list]) => {
   // Oldest first, left to right; a repeated time label gets its position so each column stays distinct.
   const sorted = [...list].sort((a, b) => str(a.recordedAt).localeCompare(str(b.recordedAt)));
   const seen = new Set<string>();
   const data: [string, number][] = sorted.map((r, i) => { let k = label(r, i); if (seen.has(k)) k += " (" + (i + 1) + ")"; seen.add(k); return [k, num(r.temperatureCelsius) ?? 0]; });
   return <div key={unit}><p className={css.line}><b>{unit}</b></p><Cols label={(fr ? "Relevés, " : "Readings, ") + unit} data={data}/></div>;
  })}
 </section>;
}
/**
 * The store receives a department's return: the goods come into the stock, held, and the condition found is recorded. Each step has its own
 * command, so pressing again after a failure finishes the same return and never receives it twice.
 */
function ReceiveReturn({row, lang, onDone}: {row: Row; lang: Lang; onDone: () => void}) {
 const fr = lang === "fr", ref = str(row.referenceCode), itemId = str(row.itemId);
 const [cond, setCond] = useState(""); const [busy, setBusy] = useState(false); const [problem, setProblem] = useState<string | null>(null);
 const [moved, setMoved] = useState(false); const [ids] = useState(() => ({move: uuidV4(), custody: uuidV4()})); const version = useRef<number | null>(null);
 async function receive() {
  setBusy(true); setProblem(null);
  try {
   if (!moved) {
    // The version is kept only while no answer came: the same command must then be sent again unchanged.
    version.current ??= (await call<{version: number}>("M22/items/" + itemId)).version;
    try { await post("M22/items/" + itemId + "/movements", {movement: "RETURN", lot: str(row.lot), bin: str(row.bin), quantity: num(row.quantity), referenceCode: ref, expectedVersion: version.current, commandId: ids.move}); }
    catch (e) { if (e instanceof OperationsError && e.status >= 400 && e.status < 500 && e.status !== 401) version.current = null; throw e; }
    setMoved(true);
   }
   const movement = (await listRows(OFFICE + "ledger?limit=100", ref)).find(r => r.referenceCode === ref && r.movement === "RETURN");
   if (!movement) throw new OperationsError("not_found", 404);
   await post("M22/stores/movements/" + str(movement.movementId) + "/custody", {unitRef: str(row.unitRef), conditionCode: cond, note: str(row.reason).slice(0, 500) || null, commandId: ids.custody});
   onDone();
  } catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); } finally { setBusy(false); }
 }
 return <div>
  {str(row.reason) && <p className={css.line}>{(fr ? "Motif : " : "Reason: ") + str(row.reason)}</p>}
  {problem && <p className={css.crit} role="alert">{moved ? (fr ? "Le retour est reçu ; son état n’est pas encore enregistré. Appuyez de nouveau pour terminer. " : "The return is received; its condition is not recorded yet. Press again to finish. ") : ""}
   {problem === "return_provenance_required" ? (fr ? `Rien n’est reçu : une autre personne doit d’abord confirmer la preuve de ce retour, avec la référence ${ref}. ` : `Nothing is received: another person must first confirm the evidence of this return, with the reference ${ref}. `) : officeRefusal(lang, problem)}
   {problem === "return_provenance_required" && <Link className={css.link} href="/workforce/stores/stock-transfer-and-return">{fr ? "Ouvrir les preuves" : "Open evidence"}</Link>}</p>}
  <div className={css.fields}>
   <label>{fr ? "État constaté" : "Condition found"}<select className={css.select} value={cond} disabled={busy} onChange={e => setCond(e.target.value)}><option value="">{fr ? "Choisir…" : "Choose…"}</option>{RETURN_CONDITION.map(c => <option key={c[0]} value={c[0]}>{c[fr ? 2 : 1]}</option>)}</select></label>
   <button type="button" className={cx("button-primary", css.rowBtn)} disabled={busy || !cond} onClick={() => void receive()}><Check aria-hidden="true"/>{moved ? (fr ? "Terminer la réception" : "Finish receiving") : (fr ? "Recevoir" : "Receive")}</button>
  </div></div>;
}
/** Checks a return from a ward: condition, and back to stock or not. */
function ReturnActions({row, lang, onDone}: {row: Row; lang: Lang; onDone: () => void}) {
 const movementId = str(row.movementId); const [units, setUnits] = useState<Row[]>([]);
 useEffect(() => { void getUnitDirectory().then(u => setUnits(u as unknown as Row[]), () => setUnits([])); }, []);
 // The return already says its department and its number; both can be changed.
 const [unit, setUnit] = useState(str(row.unitRef)), [cond, setCond] = useState("SERVICEABLE"), [outcome, setOutcome] = useState("RESTOCK"), [ref, setRef] = useState(str(row.referenceCode)), [narr, setNarr] = useState("");
 const [problem, setProblem] = useState<string | null>(null); const [done, setDone] = useState(false);
 const run = async (fn: () => Promise<unknown>) => { setProblem(null); try { await fn(); setDone(true); onDone(); } catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); } };
 const L = lang === "fr" ? {unit: "Service de retour", cond: "État constaté", outcome: "Décision", ref: "Référence", narr: "Motif (5 caractères au moins)", record: "Enregistrer l’état", decide: "Décider"} : {unit: "Returning unit", cond: "Condition found", outcome: "Decision", ref: "Reference", narr: "Reason (at least 5 characters)", record: "Record condition", decide: "Decide"};
 return <div>{done && <p role="status"><CircleCheck aria-hidden="true"/> {lang === "fr" ? "Enregistré." : "Recorded."}</p>}
  {problem && <p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}
  <div className={css.fields}>
   <label>{L.unit}<select className={css.select} value={unit} onChange={e => setUnit(e.target.value)}><option value="">{lang === "fr" ? "Choisir…" : "Choose…"}</option>{unit && !units.some(u => str(u.unitCode) === unit) && <option value={unit}>{str(row.unitName) || unit}</option>}{units.map(u => <option key={str(u.unitCode)} value={str(u.unitCode)}>{str(u[lang]) || str(u.unitCode)}</option>)}</select></label>
   <label>{L.cond}<select className={css.select} value={cond} onChange={e => setCond(e.target.value)}>{RETURN_CONDITION.map(c => <option key={c[0]} value={c[0]}>{c[lang === "fr" ? 2 : 1]}</option>)}</select></label>
   <button type="button" className={cx("button-secondary", css.rowBtn)} disabled={!unit.trim()} onClick={() => void run(() => post("M22/stores/movements/" + movementId + "/custody", {unitRef: unit.trim(), conditionCode: cond, note: null, commandId: uuidV4()}))}>{L.record}</button>
   <label>{L.outcome}<select className={css.select} value={outcome} onChange={e => setOutcome(e.target.value)}>{RETURN_OUTCOME.map(c => <option key={c[0]} value={c[0]}>{c[lang === "fr" ? 2 : 1]}</option>)}</select></label>
   <label>{L.ref}<input className={css.select} value={ref} onChange={e => setRef(e.target.value)}/></label>
   <label>{L.narr}<input className={css.select} value={narr} onChange={e => setNarr(e.target.value)}/></label>
   <button type="button" className={cx("button-primary", css.rowBtn)} disabled={!ref.trim() || narr.trim().length < 5} onClick={() => void run(() => post("M22/stores/returns/" + movementId + "/disposition", {outcome, referenceCode: ref.trim(), narrative: narr.trim(), commandId: uuidV4()}))}>{L.decide}</button>
  </div></div>;
}
/** Orders that are still to be delivered. */
function ReceivingSecondList({lang, w, tick, onReceive}: {lang: Lang; w: Words; tick: number; onReceive: (itemId: string) => void}) {
 const [orders, setOrders] = useState<Read>({state: "loading"});
 useEffect(() => { void readRows(BUY + "orders?limit=100").then(setOrders); }, [tick]);
 const waiting = orders.state === "ok" ? orders.rows.filter(isOpenOrder) : [];
 return <section className={cx(css.card, css.flush)} aria-label={lang === "fr" ? "Commandes en attente de livraison" : "Orders waiting for delivery"}>
  <div className={css.bar}><h2 className={css.cardTitle}>{lang === "fr" ? "Commandes en attente de livraison" : "Orders waiting for delivery"}</h2></div>
  {orders.state === "loading" ? <StateMessage kind="loading" lang={lang} message={w.loading}/>
   : orders.state === "failed" ? <FailureNote read={orders} w={w} lang={lang} onRetry={() => void readRows(BUY + "orders?limit=100").then(setOrders)}/>
   // S331: drawn headers Order, Supplier, Due; the due date is shown (never the order date).
   : waiting.length === 0 ? <><Table caption={lang === "fr" ? "Commandes" : "Orders"} cols={[lang === "fr" ? "Commande" : "Order", lang === "fr" ? "Fournisseur" : "Supplier", lang === "fr" ? "Échéance" : "Due", ""]} rows={[]}/><Empty>{w.nothing}</Empty></>
   : <Table caption={lang === "fr" ? "Commandes" : "Orders"} cols={[lang === "fr" ? "Commande" : "Order", lang === "fr" ? "Fournisseur" : "Supplier", lang === "fr" ? "Échéance" : "Due", ""]} rows={waiting.map((r, i) => ({key: rk(r, i), cells: [<b key="p">{str(r.purchaseRef)}</b>, str(r.supplierTitle) || str(r.supplierRef), dueDay(r) ? dayOf(dueDay(r), lang) : "—", <span key="a" className={css.actions}><button type="button" className={cx("button-primary", css.rowBtn)} onClick={() => onReceive(str(r.itemId))}><Truck aria-hidden="true"/>{lang === "fr" ? "Recevoir" : "Receive"}</button><Link className={cx("button-secondary", css.rowBtn)} href={"/workforce/procurement/purchase-orders/" + str(r.itemId)}>{w.open}</Link></span>]}))}/>}
 </section>;
}
/** Monthly closing: checklist, close, sign and export. */
function PeriodPanel({lang, w, onDone}: {lang: Lang; w: Words; onDone: () => void}) {
 // Who may close and sign the month is the hospital's pick of jobs (M22 stock_month_approvers); the stores service says whether the reader is among them.
 const monthRights = useStockRights([CLOSES_MONTH]), noMonth = monthRights.can(CLOSES_MONTH) === false;
 const notYours = lang === "fr" ? "Réservé aux responsables choisis par l’hôpital" : "For the leaders the hospital picked";
 const [periods, setPeriods] = useState<Read>({state: "loading"}); const people = useStaffNames(), directory = useStaffDirectory(), me = useCurrentStaff();
 /** Who closed or signed a month, by name; a person whose name cannot be read is said so, never as a piece of an internal number. */
 const who = (id: unknown) => !str(id) ? "—" : colleague(people,str(id))?.displayName ?? directory.find(str(id))?.displayName ?? (lang === "fr" ? "Membre du personnel" : "Member of staff");
 const [selMonth, setSelMonth] = useState(""); const [check, setCheck] = useState<Row | null>(null); const [checkFailed, setCheckFailed] = useState(false);
 const [problem, setProblem] = useState<string | null>(null);
 const load = useCallback(() => { void readRows(OFFICE + "periods").then(r => { setPeriods(r); if (r.state === "ok" && r.rows[0]) setSelMonth(m => m || str(r.rows[0].month)); }); }, []);
 useEffect(load, [load]);
 useEffect(() => { if (selMonth) void readRows(OFFICE + "periods/checklist?month=" + encodeURIComponent(selMonth)).then(r => { setCheck(r.state === "ok" ? r.rows[0] ?? null : null); setCheckFailed(r.state !== "ok"); }); }, [selMonth]);
 const act = async (path: string, body: Row) => { setProblem(null); try { await post(path, body); load(); onDone(); } catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); } };
 const L = lang === "fr" ? {close: "Clôturer le mois", sign: "Signer (autre personne)", signOwn: "Signer", other: "Une autre personne signe", checklist: "Liste de contrôle", waitingCounts: "Comptages en attente", pendingAdj: "Ajustements en attente", openRecalls: "Rappels ouverts", returnsHeld: "Retours en quarantaine", exportCsv: "Exporter les mouvements (CSV, pour la comptabilité — aucune écriture ici)"} : {close: "Close month", sign: "Sign (another person)", signOwn: "Sign", other: "Another person signs", checklist: "Checklist", waitingCounts: "Counts waiting", pendingAdj: "Adjustments pending", openRecalls: "Open recalls", returnsHeld: "Returns in quarantine", exportCsv: "Export movements (CSV, for finance — no posting here)"};
 const exportPeriod = async (month: string) => {
  try {
   const exported = await call<Row[]>(OFFICE + "periods/export?month=" + encodeURIComponent(month));
   const head = ["occurredAt", "sku", "title", "lot", "bin", "movement", "direction", "quantity", "unitCostMinor", "lineValueMinor", "costCentre", "referenceCode", "actor"];
   const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
   const csv = [head.join(","), ...exported.map(r => head.map(h => esc(r[h])).join(","))].join("\n");
   const url = URL.createObjectURL(new Blob([csv], {type: "text/csv"}));
   const a = document.createElement("a"); a.href = url; a.download = `medicuria-mouvements-${month}.csv`; a.click();
   URL.revokeObjectURL(url);
  } catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); }
 };
 // S361: month names as drawn ("2026-11" reads "November 2026"), and each checklist line says "N open" or "Clear".
 const monthName = (m: string) => { const d = new Date(m + "-01T00:00:00"); return /^\d{4}-\d{2}$/.test(m) && !Number.isNaN(d.getTime()) ? new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", {month: "long", year: "numeric"}).format(d) : m; };
 const openWord = (v: unknown) => { const n = num(v); return n == null ? "—" : n === 0 ? pill(lang === "fr" ? "Rien en attente" : "Clear", "ok") : pill(lang === "fr" ? `${n} ouvert(s)` : `${n} open`, "warn"); };
 const monthsTitle = lang === "fr" ? "Mois" : "Months";
 return <><section className={css.card} aria-label={monthsTitle}>
  <div className={css.cardHead}><h2>{monthsTitle}</h2></div>
  {problem && <p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}
  {periods.state === "loading" ? <StateMessage kind="loading" lang={lang} message={w.loading}/>
   : periods.state === "failed" ? <FailureNote read={periods} w={w} lang={lang} onRetry={load}/>
   : <><Table caption={monthsTitle} cols={[lang === "fr" ? "Mois" : "Month", lang === "fr" ? "État" : "State", lang === "fr" ? "Clôturé par" : "Closed by", lang === "fr" ? "Signé par" : "Signed by", ""]}
     rows={periods.rows.map((r, i) => ({key: str(r.month) + i, cells: [<button key="m" type="button" className={css.link} aria-pressed={selMonth === str(r.month)} onClick={() => setSelMonth(str(r.month))}>{monthName(str(r.month))}</button>, pill(codeWord(r.state, lang), str(r.state) === "CLOSED" && str(r.signedBy) ? "ok" : str(r.state) === "CLOSED" ? "warn" : ""), who(r.closedBy), who(r.signedBy),
      noMonth && (str(r.state) === "OPEN" || !r.signedBy) ? <small key="n" className={css.sub}>{notYours}</small>
      : str(r.state) === "OPEN" ? <button key="c" type="button" className={cx("button-primary", css.rowBtn)} onClick={() => void confirmEnding(lang, L.close, monthName(str(r.month)), lang === "fr" ? "Aucun bouton ne rouvre un mois clôturé." : "No button opens a closed month again.").then(yes => { if (yes) void act(OFFICE + "periods/close", {month: str(r.month), commandId: uuidV4()}); })}>{L.close}</button>
       : !r.signedBy ? r.ownDecisionAllowed !== true && !!me && str(r.closedBy).toLowerCase() === me.toLowerCase() ? L.other : <button key="s" type="button" className={cx("button-secondary", css.rowBtn)} onClick={() => void act(OFFICE + "periods/sign", {month: str(r.month), commandId: uuidV4()})}>{r.ownDecisionAllowed === true ? L.signOwn : L.sign}</button> : "—"]}))}/>
    {selMonth && <div className={css.bar}><button type="button" className={cx("button-secondary", css.rowBtn)} onClick={() => void exportPeriod(selMonth)}>{L.exportCsv}</button></div>}
   </>}
 </section>
 <section className={css.card} aria-label={L.checklist}>
  <div className={css.cardHead}><h2>{L.checklist}{selMonth ? " · " + monthName(selMonth) : ""}</h2></div>
  {check ? <dl className={css.kv}>
     <div><dt>{L.waitingCounts}</dt><dd>{openWord(check.waitingCounts)}</dd></div>
     <div><dt>{L.pendingAdj}</dt><dd>{openWord(check.pendingAdjustments)}</dd></div>
     <div><dt>{L.openRecalls}</dt><dd>{openWord(check.openRecalls)}</dd></div>
     <div><dt>{L.returnsHeld}</dt><dd>{openWord(check.returnsAwaitingDecision)}</dd></div></dl>
   : <Empty>{checkFailed ? w.noRead : selMonth ? w.nothing : (lang === "fr" ? "Choisissez un mois." : "Choose a month.")}</Empty>}
 </section></>;
}
/** The printable stock reports. */
function ReportsDocuments({lang, w}: {lang: Lang; w: Words}) {
 const [hasValue, setHasValue] = useState(false);
 useEffect(() => { let live = true; void (async () => {
  const r = await readRows(OFFICE + "items-overview?limit=100");
  if (live && r.state === "ok") setHasValue(r.rows.some(x => (num(x.stockValueMinor) ?? 0) > 0));
 })(); return () => { live = false; }; }, []);
 const docs: [string, string, string][] = [
  [lang === "fr" ? "Bon de sortie" : "Issue note", lang === "fr" ? "Par demande" : "Per request", "/workforce/stores/issue-notes"],
  [lang === "fr" ? "Liste des péremptions" : "Expiry list", lang === "fr" ? "Lots proches de la péremption" : "Lots near expiry", "/workforce/stores/batches-and-expiry"],
  [lang === "fr" ? "Feuille de comptage" : "Count sheet", lang === "fr" ? "Par comptage" : "Per count", "/workforce/stores/stock-counts"],
  [lang === "fr" ? "Registre des stocks" : "Stock ledger", lang === "fr" ? "Tous les mouvements" : "Every movement", "/workforce/stores/stock-ledger"],
  [lang === "fr" ? "Relevé de température" : "Temperature log", lang === "fr" ? "Chaîne du froid" : "Cold chain", "/workforce/stores/cold-chain/print"],
  [lang === "fr" ? "Bon de commande" : "Purchase order", lang === "fr" ? "Par commande" : "Per order", "/workforce/procurement/purchase-orders"],
  [lang === "fr" ? "Bon de réception" : "Goods receipt note", lang === "fr" ? "Par réception" : "Per receipt", "/workforce/stores/receiving-queue"],
  [lang === "fr" ? "Rapprochement à trois" : "Three-way match", lang === "fr" ? "Commandes facturées" : "Invoiced orders", "/workforce/procurement/three-way-match"],
  [lang === "fr" ? "Fiche de stock" : "Stock card", lang === "fr" ? "Par article" : "Per item", "/workforce/stores/items"],
  [lang === "fr" ? "Note de transfert" : "Transfer note", lang === "fr" ? "Par transfert" : "Per transfer", "/workforce/stores/transfers"],
  [lang === "fr" ? "Bon de retour" : "Return note", lang === "fr" ? "Par retour" : "Per return", "/workforce/stores/returns"],
  [lang === "fr" ? "Ajustement" : "Adjustment", lang === "fr" ? "Par ajustement" : "Per adjustment", "/workforce/stores/adjustments"],
  [lang === "fr" ? "Certificat d’élimination" : "Disposal certificate", lang === "fr" ? "Par destruction" : "Per disposal", "/workforce/stores/disposal"],
  [lang === "fr" ? "Avis de rappel" : "Recall notice", lang === "fr" ? "Par rappel" : "Per recall", "/workforce/stores/recall-and-quarantine"],
  [lang === "fr" ? "Demande de devis" : "Request for quotation", lang === "fr" ? "Par demande d’achat" : "Per requisition", "/workforce/procurement/quotations"],
 ];
 // S364/S365: list documents open their own print sheet, built from the page's existing list read.
 // [title, for, list page whose read builds the sheet]. Per-record documents (issue note, transfer note…) keep
 // their link to the page where each record is printed.
 const F = lang === "fr";
 const sheets: [string, string, StockSpecPage | "valuation"][] = [
  [F ? "Écarts d’inventaire" : "Count variance report", F ? "Comptages" : "Counts", "count-reconciliation"],
  // The valued list (quantity, unit cost, value, total): not the items list, which "Stock on hand" already is.
  [F ? "Valorisation du stock" : "Stock valuation", F ? "Articles en stock, avec leur valeur" : "Items in stock, with their value", "valuation"],
  [F ? "Consommation" : "Consumption", F ? "Par service" : "By department", "ward-consumption"],
  [F ? "Stock disponible" : "Stock on hand", F ? "Tous les articles" : "All items", "items"],
  [F ? "Mouvements" : "Movements", F ? "Registre" : "Ledger", "stock-ledger"],
  [F ? "Commandes ouvertes" : "Open orders", F ? "Achats" : "Buying", "purchase-orders"],
  [F ? "Demandes d’achat en cours" : "Outstanding requisitions", F ? "Achats" : "Buying", "purchase-requisitions"],
  [F ? "Rapport des dons" : "Donor report", F ? "Dons" : "Donations", "donations"],
  [F ? "Registre des articles contrôlés" : "Controlled register", F ? "Articles contrôlés" : "Controlled items", "controlled-register"],
  [F ? "Rapport de rapprochement" : "Reconciliation report", F ? "Lots" : "Batches", "batch-trace"],
  [F ? "Liste des fournisseurs" : "Supplier list", F ? "Fournisseurs" : "Suppliers", "suppliers"],
  [F ? "Relevé fournisseur" : "Supplier statement", F ? "Fournisseurs" : "Suppliers", "supplier-statements"],
  [F ? "Comparaison des devis" : "Quotation comparison", F ? "Devis" : "Quotations", "quotations"],
 ];
 const [sheet, setSheet] = useState<StockSpecPage | "valuation" | null>(null);
 // Every document in one list, as drawn; the one row of tabs belongs to the figures below it.
 return <section className={cx(css.card, css.flush)} aria-label={lang === "fr" ? "Documents" : "Documents"}>
  <div className={css.bar}><h2 className={css.cardTitle}>Documents</h2></div>
  <Table caption={lang === "fr" ? "Documents" : "Documents"} cols={[lang === "fr" ? "Document" : "Document", lang === "fr" ? "Pour" : "For", ""]}
   rows={[...docs.map(d => ({key: d[0], cells: [<b key="d">{d[0]}</b>, d[1], <Link key="a" className={cx("button-secondary", css.rowBtn)} href={d[2]}>{lang === "fr" ? "Aperçu" : "Preview"}<ArrowRight aria-hidden="true"/></Link>]})),
    ...sheets.map(d => ({key: "s" + d[0], cells: [<b key="d">{d[0]}</b>, d[1], <button key="a" type="button" className={cx("button-secondary", css.rowBtn)} onClick={() => setSheet(d[2])}>{lang === "fr" ? "Aperçu" : "Preview"}<Printer aria-hidden="true"/></button>]}))]}/>
  {!hasValue && <p className={css.line}>{w.noValue}</p>}
  {sheet === "valuation" ? <StockValuationSheet title={sheets.find(d => d[2] === sheet)?.[0] ?? ""} lang={lang} onClose={() => setSheet(null)}/>
   : sheet && <ListSheet page={sheet} title={sheets.find(d => d[2] === sheet)?.[0] ?? ""} lang={lang} w={w} onClose={() => setSheet(null)}/>}
 </section>;
}
/** S365: printable sheet of a list page, from the same read the page itself uses (no new data, no sample numbers). */
function ListSheet({page, title, lang, w, onClose}: {page: StockSpecPage; title: string; lang: Lang; w: Words; onClose: () => void}) {
 const cfg = CFG[page]; const [read, setRead] = useState<Read>({state: "loading"}); const named = useNamedRows(lang);
 useEffect(() => { if (cfg?.path) void readRows(cfg.path).then(setRead); else setRead({state: "ok", rows: []}); }, [cfg]);
 const allCols = STOCK_SPEC[page][lang].lists?.[0]?.cols ?? [];
 const cols = allCols.length && allCols[allCols.length - 1] === "" ? allCols.slice(0, -1) : allCols;
 const lines = read.state !== "ok" ? [] : read.rows.map((r, i) => { const c = cfg ? cfg.cells(named(r), w, lang).slice(0, cols.length) : []; while (c.length < cols.length) c.push("—"); return {key: rk(r, i), cells: c}; });
 // Never cap silently: the page and the paper say so when the read returned its full page.
 const firstOnly = read.state === "ok" && read.more ? lang === "fr" ? `Les ${read.rows.length} premières lignes sont imprimées ; affinez la liste sur sa page pour le reste.` : `The first ${read.rows.length} lines are printed; narrow the list on its page for the rest.` : undefined;
 return <DrawnDialog label={title} onClose={onClose} wide>
  <div className={css.cardHead}><h2>{title}</h2><span className={css.actions}>
   <button type="button" className={cx("button-primary", css.rowBtn)} disabled={!lines.length} aria-haspopup="dialog" onClick={() => printStockList({title, cols, lang, rows: lines.map(l => l.cells), note: firstOnly})}><Printer aria-hidden="true"/> {lang === "fr" ? "Imprimer" : "Print"}</button>
   <button type="button" className={cx("button-secondary", css.rowBtn)} onClick={onClose}>{w.close}</button></span></div>
  <p className={css.line}>{dayOf(new Date().toISOString(), lang)}</p>
  {read.state === "loading" ? <StateMessage kind="loading" lang={lang} message={w.loading}/>
   : read.state === "failed" ? <FailureNote read={read} w={w} lang={lang} onRetry={() => cfg?.path && void readRows(cfg.path).then(setRead)}/>
   : read.rows.length === 0 ? <><Table caption={title} cols={cols} rows={[]}/><Empty>{w.nothing}</Empty></>
   : <><Table caption={title} cols={cols} rows={lines}/>{firstOnly && <p className={css.line} role="status">{firstOnly}</p>}</>}
 </DrawnDialog>;
}
type SettingRow = {key: string; labelEn?: string; labelFr?: string; type?: string; min?: number; max?: number; value?: unknown; version?: number; default?: unknown};
/** Settings of stores and purchasing. A change needs a reason and the version that was read. */
function SettingsPanel({lang, w}: {lang: Lang; w: Words}) {
 const [m22, setM22] = useState<SettingRow[] | null>(null); const [m21, setM21] = useState<SettingRow[] | null>(null);
 const [bins, setBins] = useState<Row[]>([]); const [reorder, setReorder] = useState<Row[]>([]); const [items, setItems] = useState<Row[]>([]);
 const [vals, setVals] = useState<Record<string, string>>({}); const [reason, setReason] = useState("");
 const [problem, setProblem] = useState<string | null>(null); const [done, setDone] = useState(false);
 /** Rules that could not be read say why; they are not "not available". */
 const [unread, setUnread] = useState<{M21?: Extract<Read, {state: "failed"}>; M22?: Extract<Read, {state: "failed"}>}>({});
 const load = useCallback(async () => {
  const failed = (e: unknown): Extract<Read, {state: "failed"}> => { const f = failure(e); return {state: "failed", kind: f.kind, code: f.code}; };
  setUnread({});
  try { const d = await call<{settings: SettingRow[]}>("M22/facility-settings"); setM22(d.settings); } catch (e) { setM22([]); setUnread(o => ({...o, M22: failed(e)})); }
  try { const d = await call<{settings: SettingRow[]}>("M21/facility-settings"); setM21(d.settings); } catch (e) { setM21([]); setUnread(o => ({...o, M21: failed(e)})); }
  void readRows(OFFICE + "stores-bins?limit=100").then(r => { if (r.state === "ok") setBins(r.rows); });
  void readRows("M22/stores/reports/reorder?limit=100").then(r => { if (r.state === "ok") setReorder(r.rows); });
  void readRows(OFFICE + "items-overview?limit=100").then(r => { if (r.state === "ok") setItems(r.rows); });
 }, []);
 useEffect(() => { void load(); }, [load]);
 const save = async (module: "M21" | "M22", s: SettingRow) => {
  const raw = vals[module + ":" + s.key] ?? "";
  setProblem(null);
  try {
   const value = s.type === "INTEGER" || /^-?\d+$/.test(raw.trim()) ? Number(raw) : raw;
   await post(module + "/facility-settings/" + s.key, {value, expectedVersion: s.version ?? 0, reason: reason.trim(), commandId: uuidV4()});
   setDone(true); await load();
  } catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); }
 };
 // A number that only means yes or no is chosen by its word, not typed.
 const said = (s: SettingRow, v: unknown) => numberAnswers(s, lang).find(o => o.value === String(v))?.label ?? String(v ?? "—");
 const settingRows = (module: "M21" | "M22", rows: SettingRow[] | null) => <div>
  {rows === null ? <StateMessage kind="loading" lang={lang} message={w.loading}/> : unread[module] ? <FailureNote read={unread[module]!} w={w} lang={lang} onRetry={() => void load()}/> : rows.length === 0 ? <Line>{w.partial}</Line>
   : rows.map(s => <div key={s.key} className={css.bar}><span><b>{lang === "fr" ? str(s.labelFr) || s.key : str(s.labelEn) || s.key}</b><small className={css.sub}>{lang === "fr" ? "défaut" : "default"}: {said(s, s.default)}</small></span>
    {numberAnswers(s, lang).length ? <select className={css.select} aria-label={(lang === "fr" ? str(s.labelFr) : str(s.labelEn)) || s.key} value={vals[module + ":" + s.key] ?? String(s.value ?? "")} onChange={e => setVals(o => ({...o, [module + ":" + s.key]: e.target.value}))}>{numberAnswers(s, lang).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
    : <input className={css.select} aria-label={(lang === "fr" ? str(s.labelFr) : str(s.labelEn)) || s.key} defaultValue={String(s.value ?? "")} onChange={e => setVals(o => ({...o, [module + ":" + s.key]: e.target.value}))}/>}
    <button type="button" className={cx("button-secondary", css.rowBtn)} disabled={!reason.trim()} onClick={() => void save(module, s)}>{w.save}</button></div>)}
 </div>;
 const cats = useMemo(() => { const m = new Map<string, number>(); for (const r of items) { const c = str(r.stockClass) || "—"; m.set(c, (m.get(c) ?? 0) + 1); } return [...m.entries()]; }, [items]);
 return <div>
  {done && <p role="status"><CircleCheck aria-hidden="true"/> {lang === "fr" ? "Enregistré." : "Recorded."}</p>}
  {problem && <p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}
  <label className={css.filter}>{lang === "fr" ? "Motif du changement (requis)" : "Reason for change (required)"}<input className={css.select} value={reason} onChange={e => setReason(e.target.value)}/></label>
  <section className={css.card} aria-label={lang === "fr" ? "Règles du magasin" : "Stores rules"}><div className={css.cardHead}><h2>{lang === "fr" ? "Règles du magasin" : "Stores rules"}</h2></div>{settingRows("M22", m22)}</section>
  <section className={css.card} aria-label={lang === "fr" ? "Règles d’achat" : "Buying rules"}><div className={css.cardHead}><h2>{lang === "fr" ? "Règles d’achat" : "Buying rules"}</h2></div>{settingRows("M21", m21)}</section>
  <section className={cx(css.card, css.flush)} aria-label={lang === "fr" ? "Catégories" : "Categories"}>
   <div className={css.bar}><h2 className={css.cardTitle}>{lang === "fr" ? "Catégories et sous-catégories" : "Categories and subcategories"}</h2></div>
   <Table caption={lang === "fr" ? "Catégories" : "Categories"} cols={[lang === "fr" ? "Catégorie" : "Category", lang === "fr" ? "Articles" : "Items"]} rows={cats.map(([c, n]) => ({key: c, cells: [c === "—" ? c : stockClassName(c, lang), n]}))}/>
   {cats.length === 0 && <Empty>{w.nothing}</Empty>}
  </section>
  <section className={cx(css.card, css.flush)} aria-label={lang === "fr" ? "Magasins" : "Stores"}>
   <div className={css.bar}><h2 className={css.cardTitle}>{lang === "fr" ? "Magasins et casiers" : "Stores and bins"}</h2></div>
   <Table caption={lang === "fr" ? "Emplacements" : "Bins"} cols={[lang === "fr" ? "Casier" : "Bin", lang === "fr" ? "Lots" : "Batches", lang === "fr" ? "Unités" : "Units"]} rows={bins.map((r, i) => ({key: rk(r, i), cells: [str(r.bin), num(r.batches) ?? "—", num(r.onHand) ?? "—"]}))}/>
  </section>
  <section className={cx(css.card, css.flush)} aria-label={lang === "fr" ? "Règles de réapprovisionnement" : "Reorder rules"}>
   <div className={css.bar}><h2 className={css.cardTitle}>{lang === "fr" ? "Règles de réapprovisionnement" : "Reorder rules"}</h2></div>
   <Table caption={lang === "fr" ? "Réapprovisionner" : "Reorder"} cols={[lang === "fr" ? "Article" : "Item", "Min.", lang === "fr" ? "Seuil" : "Reorder", "Max."]} rows={reorder.map((r, i) => ({key: rk(r, i), cells: [str(r.title) || str(r.sku), "—", num(r.reorderPoint) ?? "—", num(r.maxLevel) ?? "—"]}))}/>
  </section>
 </div>;
}

/** Par level top-up: creates the department request through the stock-requests client (S1 service). */
function TopUpRequestAction({row, lang}: {row: Row; lang: Lang}) {
 const [busy, setBusy] = useState(false); const [problem, setProblem] = useState<string | null>(null); const [done, setDone] = useState("");
 const go = async () => {
  setBusy(true); setProblem(null);
  try {
   const created = await createRequest({unitCode: str(row.unitCode), neededBy: facilityToday(), priority: "ROUTINE",
    reason: lang === "fr" ? "Complément du niveau de l’armoire" : "Par level top-up", lines: [{stockItemId: str(row.itemId), quantity: num(row.toTopUp) ?? 0}], submit: true, commandId: newCommandId()});
   setDone(created.requestNo);
  } catch (e) { setProblem(e instanceof OperationsError ? e.message : (failure(e).code || "operations_unavailable")); }
  finally { setBusy(false); }
 };
 return <div>{problem && <p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}
  {done ? <p role="status"><CircleCheck aria-hidden="true"/> {(lang === "fr" ? "Demande créée : " : "Request created: ") + done}</p>
   : <button type="button" className={cx("button-primary", css.rowBtn)} disabled={busy} onClick={() => void go()}>{lang === "fr" ? "Demander le complément" : "Request top-up"}</button>}</div>;
}
/** The receiving store confirms a transfer; until then the goods are in transit. */
/** What arrived is counted; what did not arrive, or goods sent back, stand again in the place they left. */
function ReceiveTransferAction({transferId, sent, from, lang, onDone}: {transferId: string; sent: number; from: string; lang: Lang; onDone: () => void}) {
 const [busy, setBusy] = useState(false); const [problem, setProblem] = useState<string | null>(null);
 const [came, setCame] = useState(String(sent)); const [why, setWhy] = useState(""); const fr = lang === "fr";
 const count = /^\d+$/.test(came.trim()) ? Number(came.trim()) : NaN, whole = count === sent, reason = why.trim().length >= 5;
 const send = async (step: "receive" | "return") => {
  setBusy(true); setProblem(null);
  try { await post(OFFICE + "transfers/" + transferId + "/" + step, {commandId: uuidV4(), note: why.trim() || null, ...(step === "receive" ? {quantity: count} : {})}); onDone(); }
  catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); } finally { setBusy(false); }
 };
 return <div>{problem && <p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}
  <div className={css.bar}>
   <label className={css.filter}>{fr ? `Quantité arrivée (envoyée : ${sent})` : `Quantity that arrived (sent: ${sent})`}<input className={css.select} inputMode="numeric" value={came} onChange={e => setCame(e.target.value)}/></label>
   <label className={css.filter}>{fr ? "Motif (s’il en manque, ou pour renvoyer)" : "Reason (when some is missing, or to send back)"}<input className={css.select} value={why} maxLength={500} onChange={e => setWhy(e.target.value)}/></label>
  </div>
  {!whole && count > 0 && count < sent && <p className={css.line} role="status">{fr ? `Les ${sent - count} manquants reviennent dans le stock de ${from}, où ils sont recherchés ou passés en perte.` : `The ${sent - count} missing go back to the stock of ${from}, where they are found or written off.`}</p>}
  <div className={css.bar}>
   <button type="button" className={cx("button-primary", css.rowBtn)} disabled={busy || !(count >= 1 && count <= sent) || (!whole && !reason)} onClick={() => void send("receive")}><PackageCheck aria-hidden="true"/>{fr ? "Confirmer la réception" : "Confirm receipt"}</button>
   <button type="button" className={cx("button-secondary", css.rowBtn)} disabled={busy || !reason} onClick={() => void send("return")}><Undo2 aria-hidden="true"/>{fr ? `Tout renvoyer à ${from}` : `Send all back to ${from}`}</button>
  </div></div>;
}
/** Records the supplier's credit note for returned goods. */
function CreditAction({returnId, lang, onDone}: {returnId: string; lang: Lang; onDone: () => void}) {
 const [ref, setRef] = useState(""); const [state, setState] = useState("RECEIVED"); const [problem, setProblem] = useState<string | null>(null); const [busy, setBusy] = useState(false);
 const L = lang === "fr" ? {ref: "Référence de l’avoir", go: "Enregistrer l’avoir"} : {ref: "Credit note reference", go: "Record credit note"};
 return <div>{problem && <p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}
  <div className={css.bar}>
   <label className={css.filter}>{L.ref}<input className={css.select} value={ref} onChange={e => setRef(e.target.value)}/></label>
   <label className={css.filter}>{lang === "fr" ? "Résultat" : "Outcome"}<select className={css.select} value={state} onChange={e => setState(e.target.value)}>
    <option value="RECEIVED">{lang === "fr" ? "Avoir reçu" : "Credit received"}</option><option value="REPLACED">{lang === "fr" ? "Remplacé" : "Replaced"}</option><option value="WAIVED">{lang === "fr" ? "Abandonné" : "Waived"}</option></select></label>
   <button type="button" className={cx("button-primary", css.rowBtn)} disabled={busy || (state !== "WAIVED" && !ref.trim())} onClick={async () => {
    setBusy(true); setProblem(null);
    try { await post(BUY + "supplier-returns/" + returnId + "/credit", {creditNoteRef: ref.trim() || null, creditState: state, commandId: uuidV4()}); onDone(); }
    catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); } finally { setBusy(false); }
   }}>{L.go}</button>
  </div></div>;
}
/**
 * Goods receipt with checks and stock creation, against an ordered purchase order. Opened from an order (`order`) the form already knows the
 * order, the lines still to arrive, what is left of each, the stock item and the usual bin; the person counts, and writes the batch and the
 * expiry. An order with several lines still to come shows them all at once: every line that is filled in is saved together, as one receipt
 * and one command, and a line left empty is not sent. Everything else stays reachable behind "More details".
 */
const CONDITIONS: [string, string][] = [["GOOD", "Good · Bon"], ["DAMAGED", "Damaged · Endommagé"], ["SHORT", "Short · Manquant"], ["REJECTED", "Rejected · Rejeté"]];
function ReceivingForm({lang, onDone, order = "", onClose}: {lang: Lang; onDone: () => void; order?: string; onClose?: () => void}) {
 const fr = lang === "fr";
 const L = fr ? {title: "Marchandises reçues : ajoute au stock", order: "Commande", ref: "N° de réception", line: "N° de ligne", received: "Reçu", accepted: "Accepté", condition: "État", item: "Article en stock", lot: "Lot", bin: "Emplacement", expiry: "Péremption", purchaseUnits: "Quantités en unités d’achat (conversion)", quarantine: "Quarantaine jusqu’à inspection", packaging: "Emballage conforme", label: "Étiquette conforme", lotOk: "Lot conforme", expiryOk: "Péremption lisible", tempOk: "Température conforme (froid)", coa: "Certificat d’analyse présent", shortReason: "Motif de la péremption courte (5 lettres ou plus)", shortBy: "Acceptée par", go: "Enregistrer la réception"}
  : {title: "Goods received: adds them to the stock", order: "Order", ref: "Receipt number", line: "Line no.", received: "Received", accepted: "Accepted", condition: "Condition", item: "Stock item", lot: "Batch", bin: "Bin", expiry: "Expiry", purchaseUnits: "Quantities in purchase units (pack conversion)", quarantine: "Quarantine until inspected", packaging: "Packaging sound", label: "Label correct", lotOk: "Lot matches documents", expiryOk: "Expiry legible", tempOk: "Temperature in range (cold)", coa: "Certificate of analysis present", shortReason: "Reason for the short expiry (5 letters or more)", shortBy: "Accepted by", go: "Record receipt"};
 const [vals, setVals] = useState<Record<string, string>>({order}); const [items, setItems] = useState<Row[]>([]); const [orders, setOrders] = useState<Row[]>([]);
 const [gaps, setGaps] = useState<Record<string, Gap | undefined>>({});
 const [doc, setDoc] = useState<Row | null | "failed">(null); const [more, setMore] = useState(false);
 const [problem, setProblem] = useState<string | null>(null); const [done, setDone] = useState<string | null>(null); const [busy, setBusy] = useState(false);
 useEffect(() => {
  void readRows(OFFICE + "items-overview?limit=100").then(r => { if (r.state === "ok") setItems(r.rows); });
  void readRows(BUY + "orders?limit=100").then(r => { // A closed order with refused goods still waits for their replacement.
   const waiting = r.state === "ok" ? [...r.rows.filter(isOpenOrder), ...r.rows.filter(x => !isOpenOrder(x) && (num(x.replacementLeft) ?? 0) > 0)] : []; if (r.state === "ok") setOrders(waiting); setGaps({"open-orders": r.state !== "ok" ? "failed" : waiting.length ? undefined : "empty"}); });
 }, []);
 const me = useCurrentStaff(), directory = useStaffDirectory(); const [rules, setRules] = useState<{key?: string; value?: unknown}[] | null>(null); const [people, setPeople] = useState<Row[] | "failed" | null>(null);
 // Short-dated goods need a reason, and who accepts them is a setting: the hospital's limits, its rule and the people who may be named.
 const readRules = useCallback(() => {
  void call<{settings?: {key?: string; value?: unknown}[]}>("M22/facility-settings").then(v => setRules(v.settings ?? null), () => setRules(null));
  void call<Row[]>(OFFICE + "forms/staff-options?for=short-dated").then(v => setPeople(Array.isArray(v) ? v : "failed"), () => setPeople("failed"));
 }, []);
 useEffect(() => { readRules(); }, [readRules]);
 const acceptance = shortDatedRule(rules), alone = acceptance === "RECEIVER_ALONE", releaseWords = useReleaseWords(lang);
 const orderId = vals.order ?? "";
 // The order itself says what is still to arrive. When it cannot be read, every field stays free to fill in.
 useEffect(() => {
  setDoc(null); if (!orderId) return; let live = true;
  void call<Row>("M21/procurement/" + orderId).then(d => { if (live) setDoc(d); }, () => { if (live) setDoc("failed"); });
  return () => { live = false; };
 }, [orderId]);
 const read = doc && doc !== "failed" ? doc : null;
 const open = useMemo(() => read ? openLines(read) : [], [read]);
 /** Several lines still to come: the whole delivery is filled in on one screen, each line in its own row (by line number). */
 const multi = open.length > 1; const [rowVals, setRowVals] = useState<Record<string, Record<string, string>>>({});
 /** The line the service refused, when it named one. */
 const [problemLine, setProblemLine] = useState<number | null>(null);
 const line = multi ? undefined : open.find(l => String(l.lineNo) === vals.lineNo);
 const orderRow = orders.find(o => str(o.itemId) === orderId);
 // Known values fill the fields that are still empty: what the person has written is never replaced.
 useEffect(() => {
  if (!read) return;
  setVals(o => {
   const at = open.find(l => String(l.lineNo) === o.lineNo) ?? open[0]; const known = at ? receiptDefaults(at, read, items) : {};
   const next: Record<string, string> = {...o, receiptRef: o.receiptRef || nextReceiptNumber(orderRow?.purchaseRef, read)};
   for (const [k, v] of Object.entries(known)) if (!next[k] && v) next[k] = v;
   return next;
  });
 }, [read, open, items, orderRow?.purchaseRef, vals.lineNo]);
 // Another order or another line starts empty: a batch or a bin of the one before must not stay behind.
 const start = (next: Record<string, string>) => { setVals(next); setRowVals({}); setProblem(null); };
 const set = (k: string) => (e: {target: {value: string; checked?: boolean; type?: string}}) => {
  const v = e.target.type === "checkbox" ? String(e.target.checked) : e.target.value;
  // What was received is accepted while the condition is good: the usual answer, which can be changed.
  setVals(o => ({...o, [k]: v, ...(k === "received" && (o.condition || "GOOD") === "GOOD" && (o.accepted ?? "") === (o.received ?? "") ? {accepted: v} : {})}));
 };
 const codeHint = fr ? " (lettres, chiffres et - _ . : / sans espace)" : " (letters, digits and - _ . : / without spaces)";
 const NAMES: Record<string, string> = {order: L.order, line: L.line, received: L.received, accepted: L.accepted, condition: L.condition, lot: L.lot + (vals.lot?.trim() ? codeHint : ""), bin: L.bin + (vals.bin?.trim() ? codeHint : ""), ref: L.ref + (vals.receiptRef?.trim() ? codeHint : ""), shortReason: L.shortReason, shortBy: L.shortBy};
 const shortRefused = problem === "short_dated_receipt_refused" || problem === "short_dated_person_not_allowed";
 // The rows of the delivery: what the order knows (item, usual bin, packs) under what the person wrote. A row counts once "received" is written.
 const rowsNow = multi ? open.map(l => {
  const typed = rowVals[String(l.lineNo)] ?? {}, v: Record<string, string> = {...receiptDefaults(l, read, items), ...typed, order: orderId, receiptRef: vals.receiptRef ?? "", shortReason: vals.shortReason ?? "", shortBy: vals.shortBy ?? ""};
  const hasItem = !!(v.itemId || l.stockItemId), short = isShortDated(v.expiry, facilityToday(), rules);
  return {l, v, hasItem, short, filled: (typed.received ?? "").trim() !== ""};
 }) : [];
 const sent = rowsNow.filter(r => r.filled);
 const setRow = (lineNo: number, k: string, value: string) => setRowVals(o => {
  const was = o[String(lineNo)] ?? {};
  return {...o, [String(lineNo)]: {...was, [k]: value, ...(k === "received" && (was.condition || "GOOD") === "GOOD" && (was.accepted ?? "") === (was.received ?? "") ? {accepted: value} : {})}};
 });
 const shortDated = multi ? (sent.some(r => r.short === true) ? true : sent.some(r => r.short === null) ? null : false) : isShortDated(vals.expiry, facilityToday(), rules), askShort = shortDated !== false || shortRefused;
 // What is still missing is said line by line: the service's own refusal does not say which line it means.
 const lineWord = (n: number) => (fr ? "Ligne " : "Line ") + n;
 const missing = !multi ? receiptMissing(vals, !!line?.stockItemId, shortDated, acceptance).map(k => NAMES[k])
  : [...(sent.length ? [] : [fr ? "ce qui est arrivé, sur une ligne au moins" : "what arrived, on at least one line"]),
     ...(receiptMissing({...vals, lineNo: "1", received: "0", accepted: "0", condition: "SHORT"}, false).includes("ref") ? [NAMES.ref] : []),
     ...sent.map(r => ({n: r.l.lineNo, gaps: receiptMissing(r.v, r.hasItem, r.short, acceptance).filter(k => k !== "ref" && k !== "order")})).filter(x => x.gaps.length)
      .map(x => lineWord(x.n) + (fr ? " : " : ": ") + x.gaps.map(k => k === "lot" ? L.lot : k === "bin" ? L.bin : NAMES[k]).join(", "))];
 /** One line as the service takes it. `short`: the reason and the person are sent only with a batch that expires soon. */
 const lineBody = (v: Record<string, string>, at: {stockItemId: string} | undefined, short: boolean) => ({
  lineNo: Number(v.lineNo), quantityReceived: Number(v.received), quantityAccepted: Number(v.accepted), condition: v.condition || "GOOD",
  stockItemId: v.itemId || null, lot: v.lot?.trim() || null, bin: v.bin?.trim() || null, expiryDate: v.expiry || null,
  // The item could not be read: the service takes the unit of the order line.
  purchaseUnits: at?.stockItemId && !v.purchaseUnits && !items.some(i => str(i.itemId) === at.stockItemId) ? null : v.purchaseUnits === "true", quarantine: vals.quarantine !== "false",
  packagingOk: vals.packaging === "true" ? true : null, labelOk: vals.label === "true" ? true : null,
  lotOk: vals.lotOk === "true" ? true : null, expiryOk: vals.expiryOk === "true" ? true : null,
  temperatureOk: vals.tempOk === "true" ? true : null, coaOk: vals.coa === "true" ? true : null,
  shortDatedReason: short ? vals.shortReason?.trim() || null : null, shortDatedApprovedBy: short && !alone ? vals.shortBy || null : null});
 // Everything arrived: the order itself becomes "received". Without this step it stays in the waiting list and its invoice is refused.
 const closeOrder = async (d: Row) => {
  const receiptRef = receiptToClose(d); if (!receiptRef) return true;
  try { await post("M21/items/" + str(d.itemId) + "/transitions", {action: "RECEIVE", expectedVersion: d.aggregateVersion, fields: {receiptRef}, commandId: uuidV4()}); return true; }
  catch (e) {
   const code = e instanceof OperationsError ? e.message : "operations_unavailable";
   setProblem(code === "trusted_evidence_required" ? "receive_evidence" : LOST_CODE.test(code) ? "receive_close_unknown" : "receive_not_closed"); return false;
  }
 };
 const closedNow = () => setOrders(o => o.filter(x => str(x.itemId) !== orderId));
 const finish = async () => {
  if (!read) return; setBusy(true); setProblem(null);
  try {
   // Read again: a step whose answer was lost may already be done.
   const now = await call<Row>("M21/procurement/" + orderId); setDoc(now);
   if (await closeOrder(now)) { setDone(fr ? "Commande reçue en entier." : "Order fully received."); closedNow(); if (order) setDoc({...now, status: "RECEIVED"}); else setVals({order: ""}); onDone(); }
  } catch { setProblem("receive_not_closed"); } finally { setBusy(false); }
 };
 const submit = async () => {
  setBusy(true); setProblem(null); setProblemLine(null); setDone(null);
  try {
   // The whole delivery is one receipt and one command: every line that was filled in, saved together or not at all.
   const saved = await post("M21/procurement/" + vals.order + "/receipts", {commandId: uuidV4(), receiptRef: vals.receiptRef.trim(),
    lines: multi ? sent.map(r => lineBody(r.v, r.l, r.short !== false || shortRefused)) : [lineBody(vals, line, askShort)]}) as Row | null;
   // The service answers with the order as it is now: the next line follows by itself.
   const left = Array.isArray(saved?.lines) ? openLines(saved) : null;
   setDone((fr ? "Enregistré. " : "Recorded. ") + (left === null ? "" : left.length ? (fr ? `Encore ${left.length} ligne(s) à recevoir.` : `${left.length} line(s) still to receive.`) : fr ? "Toute la commande est arrivée." : "The whole order has arrived.")
    + ((multi ? sent.map(r => r.l.lineNo) : [vals.lineNo]).some(n => heldAfterReceipt(saved, vals.receiptRef.trim(), n)) ? " " + releaseWords(me) : ""));
   // The goods are saved whatever comes next; an order that could not be closed stays open here with its button.
   const closed = left && !left.length && saved ? await closeOrder(saved) : true;
   if (left && !left.length && closed) closedNow();
   setMore(false); setRowVals({}); setVals({order: left && !left.length && !order && closed ? "" : orderId}); if (left && saved) setDoc(closed && !left.length ? {...saved, status: "RECEIVED"} : saved); onDone();
  } catch (e) {
   const code = e instanceof OperationsError ? e.message : "operations_unavailable"; setProblem(code);
   // The service names the line its refusal is about, in a delivery of several lines.
   setProblemLine(e instanceof OperationsError && e.line ? e.line : null);
   // The hospital may have changed its rule while this form was open.
   if (code.startsWith("short_dated_")) readRules();
   // The field to correct sits behind "More details": show it.
   if (["receipt_ref_conflict", "pack_factor_missing", "stock_item_not_found"].includes(code)) setMore(true);
  } finally { setBusy(false); }
 };
 const fld = (key: string, label: string, kind?: "number" | "date" | "check" | "select", options?: [string, string][]) =>
  <label key={key} className={kind === "check" ? "c" : undefined}>{label}
   {/* Quarantine is on unless it is taken off: that is also what is sent. */}
   {kind === "check" ? <input type="checkbox" checked={key === "quarantine" ? vals[key] !== "false" : vals[key] === "true"} onChange={set(key)}/>
    : kind === "select" ? <select className={css.select} value={vals[key] ?? (options?.[0]?.[0] ?? "")} onChange={set(key)}>{(options ?? []).map(o => <option key={o[0]} value={o[0]}>{optWord(o, fr)}</option>)}</select>
    : <DateInput className={css.select} type={kind === "date" ? "date" : kind === "number" ? "number" : "text"} value={vals[key] ?? ""} onChange={set(key)}/>}</label>;
 const unit = line?.unit ? " " + line.unit : "";
 // Boxes or pieces: the unit stands beside the number to write, and packs are told in pieces before the receipt is saved.
 const stocked = items.find(i => str(i.itemId) === (vals.itemId || line?.stockItemId)), inPacks = vals.purchaseUnits === "true";
 const counted = inPacks ? str(stocked?.purchaseUnit) || line?.unit : str(stocked?.issueUnit) || str(stocked?.unit) || line?.unit, unitWord = counted ? ` (${counted})` : "";
 const pieces = piecesOnShelf(vals.accepted, stocked?.packFactor, inPacks);
 const allIn = !!read && open.length === 0 && Array.isArray(read.lines) && read.lines.length > 0;
 return <section className={css.card} aria-label={L.title}>
  <div className={css.cardHead}><h2>{order && orderRow ? L.title + " · " + str(orderRow.purchaseRef) + (str(orderRow.supplierTitle) ? " · " + str(orderRow.supplierTitle) : "") : L.title}</h2></div>
  {done && <p role="status"><CircleCheck aria-hidden="true"/> {done}</p>}
  {problem && <p className={css.crit} role="alert">{problem === "receiver_is_orderer" ? (fr ? "Dans cet hôpital, la personne qui a demandé ou commandé ne peut pas réceptionner." : "At this hospital the person who asked for or ordered the goods cannot receive them.")
   : problem === "receive_evidence" ? (fr ? "La livraison est enregistrée, mais l’hôpital demande que le bureau des dossiers enregistre la preuve de livraison avant de clore la commande." : "The delivery is saved, but the hospital asks the records office to record the proof of delivery before the order is closed.")
   : problem === "receive_close_unknown" ? (fr ? "La livraison est enregistrée. Nous ne savons pas encore si la commande est marquée comme reçue. Appuyez sur « Marquer la commande reçue » : rien ne sera enregistré deux fois." : "The delivery is saved. We do not know yet whether the order is marked as received. Press “Mark order received”: nothing will be recorded twice.")
   : problem === "receive_not_closed" ? (fr ? "La livraison est enregistrée, mais la commande n’a pas pu être marquée comme reçue. Appuyez sur « Marquer la commande reçue »." : "The delivery is saved, but the order could not be marked as received. Press “Mark order received”.")
   : (problemLine ? lineWord(problemLine) + (fr ? " : " : ": ") : "") + officeRefusal(lang,problem)}</p>}
  {!order && <GapLines gaps={gaps} lang={lang}/>}
  {allIn && !done && <p className={css.line} role="status">{fr ? "Toutes les lignes de cette commande sont déjà arrivées." : "All lines of this order have already arrived."}</p>}
  {!multi && line && <p className={css.line} role="status"><b>{line.description}</b>{fr ? ` : commandé ${line.ordered}${unit}, reçu ${line.received}, encore attendu ${line.left}${unit}.` : `: ordered ${line.ordered}${unit}, received ${line.received}, still to come ${line.left}${unit}.`}</p>}
  {!allIn && !multi && pieces !== null && <p className={css.line} role="status">{`${vals.accepted} ${counted} × ${num(stocked?.packFactor)} = `}<b>{pieces} {str(stocked?.issueUnit) || str(stocked?.unit)}</b>{fr ? " en stock." : " into the stock."}</p>}
  {!allIn && <><div className={css.fields}>
   {!order && <label>{L.order}<select className={css.select} value={orderId} onChange={e => start({order: e.target.value})}>
    <option value="">{fr ? "Choisir" : "Choose"}</option>{orders.map(o => <option key={str(o.itemId)} value={str(o.itemId)}>{str(o.purchaseRef)} · {str(o.supplierTitle) || str(o.supplierRef)}</option>)}</select></label>}
   {/* One line left is no question; several are a choice; an order that cannot be read keeps the number to type. */}
   {/* One line left is no question; several are filled in together below; an order that cannot be read keeps the number to type. */}
   {!multi && open.length === 0 && fld("lineNo", L.line, "number")}
   {!multi && <>{fld("received", L.received + unitWord, "number")}{fld("accepted", L.accepted + unitWord, "number")}
   {fld("condition", L.condition, "select", CONDITIONS)}
   {fld("lot", L.lot)}{fld("bin", L.bin)}{fld("expiry", L.expiry, "date")}</>}
  </div>
  {multi && <>
   <p className={css.line}>{fr ? "Remplissez chaque ligne arrivée ; une ligne laissée vide n’est pas enregistrée. Tout est enregistré ensemble, comme une seule réception." : "Fill in every line that arrived; a line left empty is not saved. Everything is saved together, as one receipt."}</p>
   <div className="cx-tb"><table className="list-rows" data-receipt-lines="">
    <caption className="visually-hidden">{fr ? "Lignes de la livraison" : "Lines of the delivery"}</caption>
    <thead><tr><th scope="col">{fr ? "Ligne" : "Line"}</th><th scope="col">{L.received}</th><th scope="col">{L.accepted}</th><th scope="col">{L.condition}</th><th scope="col">{L.lot}</th><th scope="col">{L.bin}</th><th scope="col">{L.expiry}</th><th scope="col">{fr ? "En unités d’achat" : "In purchase units"}</th></tr></thead>
    <tbody>{rowsNow.map(({l, v}) => {
     const typed = rowVals[String(l.lineNo)] ?? {}, name = (what: string) => lineWord(l.lineNo) + (fr ? " : " : ": ") + what, item = items.find(i => str(i.itemId) === (v.itemId || l.stockItemId));
     const packs = v.purchaseUnits === "true", inUnit = packs ? str(item?.purchaseUnit) || l.unit : str(item?.issueUnit) || str(item?.unit) || l.unit, onShelf = piecesOnShelf(typed.accepted, item?.packFactor, packs);
     const box = (k: string, what: string, kind: "number" | "text" | "date" = "text") => <DateInput className={css.select} type={kind} aria-label={name(what)} value={(k === "bin" ? v.bin : typed[k]) ?? ""} onChange={(e: {target: {value: string}}) => setRow(l.lineNo, k, e.target.value)}/>;
     return <tr key={l.lineNo} data-receipt-line={l.lineNo} data-urgent={problemLine === l.lineNo ? "true" : undefined}>
      <th scope="row"><b>{l.lineNo} · {l.description}</b><small className={css.sub}>{fr ? `encore attendu ${l.left}${l.unit ? " " + l.unit : ""}` : `still to come ${l.left}${l.unit ? " " + l.unit : ""}`}{inUnit ? (fr ? " · à compter en " : " · count in ") + inUnit : ""}{onShelf !== null ? ` · ${typed.accepted} × ${num(item?.packFactor)} = ${onShelf} ${str(item?.issueUnit) || str(item?.unit)}` : ""}</small>
       {/* A line of the order that names no stock item: the item is found by typing, or the line adds nothing to the stock. */}
       {!l.stockItemId && <StockItemPicker id={"receipt-line-item-" + l.lineNo} className={css.select} items={items} lang={lang} value={typed.itemId ?? ""} label={name(L.item)} placeholder={fr ? "Sans création de stock : nom ou code de l’article" : "No stock creation: item name or code"} onChange={id => setRow(l.lineNo, "itemId", id)}/>}</th>
      <td>{box("received", L.received, "number")}</td><td>{box("accepted", L.accepted, "number")}</td>
      <td><select className={css.select} aria-label={name(L.condition)} value={typed.condition ?? "GOOD"} onChange={e => setRow(l.lineNo, "condition", e.target.value)}>{CONDITIONS.map(o => <option key={o[0]} value={o[0]}>{optWord(o, fr)}</option>)}</select></td>
      <td>{box("lot", L.lot)}</td><td>{box("bin", L.bin)}</td><td>{box("expiry", L.expiry, "date")}</td>
      <td><input type="checkbox" aria-label={name(L.purchaseUnits)} checked={packs} onChange={e => setRow(l.lineNo, "purchaseUnits", String(e.target.checked))}/></td>
     </tr>;})}</tbody>
   </table></div></>}
  <details open={more} onToggle={e => setMore(e.currentTarget.open)}><summary>{fr ? "Plus de détails" : "More details"}</summary><div className={css.fields}>
   {fld("receiptRef", L.ref)}
   {/* The item is found by typing its name or code; left empty, the item of the order line is taken, and a line without one adds nothing to the stock. */}
   {!multi && <label>{L.item}<StockItemPicker id="receipt-stock-item" className={css.select} items={items} lang={lang} value={vals.itemId ?? ""}
     placeholder={line?.stockItemId ? (fr ? "Article de la ligne de commande" : "Item of the order line") : fr ? "Sans création de stock" : "No stock creation"} onChange={id => setVals(o => ({...o, itemId: id}))}/></label>}
   {multi && <p className={cx(css.line, "w")}>{fr ? "Les réponses ci-dessous valent pour toutes les lignes de cette réception." : "The answers below are for every line of this receipt."}</p>}
   {!multi && fld("purchaseUnits", L.purchaseUnits, "check")}{fld("quarantine", L.quarantine, "check")}
   {fld("packaging", L.packaging, "check")}{fld("label", L.label, "check")}{fld("lotOk", L.lotOk, "check")}
   {fld("expiryOk", L.expiryOk, "check")}{fld("tempOk", L.tempOk, "check")}{fld("coa", L.coa, "check")}
  </div></details>
  {askShort && <fieldset className={css.fields} data-short-dated=""><legend>{fr ? "Péremption courte" : "Short expiry"}</legend>
   <p className={css.line}>{alone ? (fr ? "Ce lot périme bientôt. Écrivez pourquoi vous l’acceptez." : "This batch expires soon. Write why you accept it.")
     : acceptance === "OTHER_PERSON_CONFIRMS" ? (fr ? "Ce lot périme bientôt. Écrivez pourquoi il est accepté et choisissez la personne qui confirme. Le stock reste bloqué jusqu’à sa confirmation, dans son propre compte." : "This batch expires soon. Write why it is accepted and choose the person who confirms. The stock stays held until they confirm in their own account.")
     : fr ? "Ce lot périme bientôt. Écrivez pourquoi il est accepté et nommez la personne qui l’a accepté : une autre personne que vous." : "This batch expires soon. Write why it is accepted and name the person who accepted it: somebody other than you."}</p>
   {fld("shortReason", L.shortReason)}
   {alone ? null : people === "failed" ? <p role="alert" className={css.crit}>{fr ? "La liste du personnel n’a pas pu être lue. Rouvrez ce formulaire." : "The staff list could not be read. Open this form again."}</p>
    : people !== null && people.length === 0 ? <p role="alert" className={css.crit}>{fr ? "Aucune autre personne n’a le droit d’accepter ce lot. Demandez à l’administrateur de donner ce droit ou de changer le paramètre." : "Nobody else has the right to accept this batch. Ask the administrator to give that right or to change the setting."}</p>
    : <label>{acceptance === "OTHER_PERSON_CONFIRMS" ? (fr ? "À confirmer par" : "To be confirmed by") : L.shortBy}<select className={css.select} value={vals.shortBy ?? ""} onChange={set("shortBy")}><option value="">{fr ? "Choisir" : "Choose"}</option>
     {(people ?? []).filter(p => str(p.actorId) && str(p.actorId).toLowerCase() !== me?.toLowerCase()).map(p => <option key={str(p.actorId)} value={str(p.actorId)}>{directory.find(str(p.actorId))?.displayName || str(p.label)}</option>)}</select></label>}
  </fieldset>}
  {orderId && missing.length > 0 && <p className={css.line}>{(fr ? "À remplir : " : "Fill in: ") + missing.join(", ")}</p>}</>}
  <div className={css.actions}>{onClose && <button type="button" className={cx("button-secondary", css.btn)} onClick={onClose}><X aria-hidden="true"/>{fr ? "Fermer" : "Close"}</button>}
   {allIn && !order && <button type="button" className={cx("button-secondary", css.btn)} onClick={() => { setDone(null); start({order: ""}); }}>{fr ? "Autre commande" : "Another order"}</button>}
   {allIn && receiptToClose(read) !== "" && <button type="button" className={cx("button-primary", css.btn)} disabled={busy} onClick={() => void finish()}><CircleCheck aria-hidden="true"/>{fr ? "Marquer la commande reçue" : "Mark order received"}</button>}
   {!allIn && <button type="button" className={cx("button-primary", css.btn)} disabled={busy || missing.length > 0} onClick={() => void submit()}><CircleCheck aria-hidden="true"/>{L.go}</button>}</div>
 </section>;
}
/** Says that received goods are held and which jobs may release them. The jobs come from the rights the hospital gave, never from a fixed list. */
function useReleaseWords(lang: Lang): (receiver: unknown) => string {
 const own = useStockRuleOff("stock_check_needs_second_person");
 const [people, setPeople] = useState<Row[]>([]); const [names, setNames] = useState<StaffNameEntry[]>([]);
 useEffect(() => {
  let live = true;
  void call<Row[]>(OFFICE + "forms/staff-options?for=release").then(v => { if (live && Array.isArray(v)) setPeople(v); }, () => { /* the sentence stays without the jobs */ });
  void readStaffNames().then(v => { if (live) setNames(v); });
  return () => { live = false; };
 }, []);
 return receiver => waitsForRelease(releaseJobs(people, names, str(receiver), role => jobTitle(role, lang)), lang === "fr", own);
}
/** Quarantined GRN stock awaiting the second person's inspection decision. */
function IntakePanel({lang, onDone}: {lang: Lang; onDone: () => void}) {
 const fr = lang === "fr";
 const L = fr ? {title: "Réceptions en quarantaine — inspection", item: "Article", lot: "Lot", qty: "Quantité", state: "État", release: "Libérer", reject: "Rejeter", note: "Note de décision",
   recalled: (kind: string) => (kind === "QUARANTINE" ? "Ce lot est aussi en quarantaine" : kind === "EXCURSION" ? "Ce lot a aussi un écart de température ouvert" : "Ce lot est aussi rappelé") + ". Même si l’inspection est bonne, il reste bloqué jusqu’à la clôture de ce dossier.",
   stays: (lot: string) => "Inspection enregistrée. Le lot " + lot + " reste bloqué : un rappel ou une quarantaine est encore ouvert. Il redevient utilisable à la clôture."}
  : {title: "Receipts in quarantine — inspection", item: "Item", lot: "Batch", qty: "Quantity", state: "State", release: "Release", reject: "Reject", note: "Decision note",
   recalled: (kind: string) => (kind === "QUARANTINE" ? "This batch is also in quarantine" : kind === "EXCURSION" ? "This batch also has an open temperature excursion" : "This batch is also recalled") + ". Even when the inspection passes, it stays held until that record is closed.",
   stays: (lot: string) => "Inspection recorded. Batch " + lot + " stays held: a recall or quarantine is still open. It can be used once that is closed."};
 const me = useCurrentStaff(), directory = useStaffDirectory();
 const [rows, setRows] = useState<Row[] | null>(null); const [unread, setUnread] = useState<Extract<Read, {state: "failed"}> | null>(null); const [note, setNote] = useState(""); const [problem, setProblem] = useState<string | null>(null); const [stays, setStays] = useState<string | null>(null);
 const mine = (r: Row) => !!me && str(r.confirmBy).toLowerCase() === me.toLowerCase();
 // Release and Reject belong to a person who may correct the stock and did not receive these goods, unless the hospital lets one person do both; the service checks both again.
 // Who may decide is the hospital's pick of jobs (M22 stock_decision_approvers); the stores service says whether the reader is among them.
 const rights = useStockRights([DECIDES]);
 const mayDecide = (r: Row) => rights.phase !== "loading" && rights.can(DECIDES) !== false && (r.ownDecisionAllowed === true || !me || str(r.receivedBy).toLowerCase() !== me.toLowerCase());
 const load = useCallback(async () => { const r = await readRows(OFFICE + "intake-holds?limit=100"); setUnread(r.state === "failed" ? r : null); setRows(r.state === "ok" ? r.rows : []); }, []);
 useEffect(() => { void load(); }, [load]);
 const decide = async (holdId: string, release: boolean) => {
  setProblem(null); setStays(null);
  try {
   const done = await post(OFFICE + "intake-holds/" + holdId + "/decision", {release, decisionNote: note.trim() || null, commandId: uuidV4()}) as Row | null;
   if (release && str(done?.openRecallKind)) setStays(str(done?.lot));
   await load(); onDone();
  }
  catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); }
 };
 const releaseWords = useReleaseWords(lang);
 return <section id="stock-intake" className={cx(css.card, css.flush)} aria-label={L.title}>
  <div className={css.bar}><h2 className={css.cardTitle}>{L.title}</h2>
   <label className={css.filter}>{L.note}<input className={css.select} value={note} onChange={e => setNote(e.target.value)}/></label></div>
  {problem && <p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}
  {stays && <p className={css.line} role="status">{L.stays(stays)}</p>}
  {rows === null ? <StateMessage kind="loading" lang={lang} message={fr ? "Chargement…" : "Loading…"}/>
   : unread ? <FailureNote read={unread} w={W[lang]} lang={lang} onRetry={() => void load()}/>
   : rows.length === 0 ? <Empty>{fr ? "Rien en quarantaine." : "Nothing in quarantine."}</Empty>
   : <Table caption={L.title} cols={[L.item, L.lot, L.qty, L.state, ""]} rows={rows.map((r, i) => ({key: str(r.holdId) + i, cells: [
     <span key="t"><b>{str(r.title) || "—"}</b><small className={css.sub}>{str(r.sku)} · {str(r.receiptRef)}</small>
      {str(r.openRecallKind) && str(r.state) !== "REJECTED" && <small className={css.sub}>{L.recalled(str(r.openRecallKind))}{str(r.openRecallReason) ? " (" + str(r.openRecallReason) + ")" : ""}</small>}
      {str(r.state) === "HELD" && !str(r.confirmBy) && <small className={css.sub}>{releaseWords(r.receivedBy)}</small>}
      {/* Goods that expire soon wait for the person named on the receipt: only that person can release them. */}
      {str(r.confirmBy) && str(r.state) === "HELD" && <small className={css.sub}>{(fr ? "Périme bientôt. À confirmer par " : "Expires soon. To be confirmed by ") + (mine(r) ? (fr ? "vous" : "you") : directory.find(str(r.confirmBy))?.displayName || (fr ? "la personne nommée" : "the person named")) + (str(r.shortDatedReason) ? " (" + str(r.shortDatedReason) + ")" : "")}</small>}</span>, str(r.lot), num(r.quantity) ?? "—",
     pill(codeWord(r.state, lang), str(r.state) === "RELEASED" ? "ok" : str(r.state) === "REJECTED" ? "urg" : "warn"),
     str(r.state) === "HELD" && mayDecide(r) ? <span key="a" className={css.actions}>
      {(!str(r.confirmBy) || mine(r)) && <button type="button" className={cx("button-primary", css.rowBtn)} onClick={() => void decide(str(r.holdId), true)}>{str(r.confirmBy) ? (fr ? "Confirmer et libérer" : "Confirm and release") : L.release}</button>}
      <button type="button" className={cx("button-secondary", css.rowBtn)} onClick={() => void decide(str(r.holdId), false)}>{L.reject}</button></span> : "—"]}))}/>}
 </section>;
}
/** Recalls and excursion holds: departments that received the lot and what each reported, held (recovered-at-stores) quantity,
 *  pharmacist decision for excursions, and close by a second person. Someone who may only request stock sees the open recalls of
 *  their own departments and reports what is left there. */
function RecallsPanel({lang, onDone}: {lang: Lang; onDone: () => void}) {
 const fr = lang === "fr";
 const L = fr ? {title: "Rappels", lot: "Lot", reason: "Motif", held: "Bloqué ici", destinations: "Services destinataires", decision: "Décision du pharmacien", close: "Clôturer", decide: "Enregistrer la décision", print: "Avis de rappel",
   answer: "Réponse", awaiting: "En attente de réponse", found: (n: number) => n + " trouvés et mis de côté", foundOf: (unit: string, n: number | null) => unit + " : quantité trouvée et mise de côté (sur " + (n ?? "—") + ")", send: "Envoyer"}
  : {title: "Recalls", lot: "Batch", reason: "Reason", held: "Held here", destinations: "Departments that received it", decision: "Pharmacist decision", close: "Close", decide: "Record decision", print: "Recall notice",
   answer: "Answer", awaiting: "Awaiting answer", found: (n: number) => n + " found and set aside", foundOf: (unit: string, n: number | null) => unit + ": quantity found and set aside (of " + (n ?? "—") + ")", send: "Send"};
 const [rows, setRows] = useState<Row[] | null>(null); const [decisions, setDecisions] = useState<Record<string, string>>({}); const [problem, setProblem] = useState<string | null>(null);
 const [answers, setAnswers] = useState<Record<string, string>>({}); const [failed, setFailed] = useState<string | null>(null);
 const me = useCurrentStaff();
 /** Who started a hold decides on it and closes it only where the hospital lets one person do both; a temperature excursion has its own setting. The service answers for each record. */
 const mine = (r: Row) => r.ownDecisionAllowed !== true && !!me && str(r.startedBy).toLowerCase() === me.toLowerCase();
 const load = useCallback(async () => {
  let r = await readRows(OFFICE + "recalls?limit=100"); let own = false;
  // No right to read the store: the open recalls of the person's own departments, one row per department.
  if (r.state === "failed") { const d = await readRows(OFFICE + "recalls/department"); if (d.state === "ok") { r = d; own = true; } }
  setFailed(r.state === "failed" ? r.code : null);
  setRows(r.state !== "ok" ? [] : own ? r.rows.map(d => ({...d, kind: "RECALL", department: true, destinations: [d]})) : r.rows);
 }, []);
 useEffect(() => { void load(); }, [load]);
 const act = async (fn: () => Promise<unknown>) => { setProblem(null); try { await fn(); await load(); onDone(); } catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); } };
 return <section className={cx(css.card, css.flush)} aria-label={L.title}>
  <div className={css.bar}><h2 className={css.cardTitle}>{L.title}</h2></div>
  {problem && <p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}
  {rows === null ? <StateMessage kind="loading" lang={lang} message={fr ? "Chargement…" : "Loading…"}/>
   : failed ? <p className={css.crit} role="alert">{officeRefusal(lang, failed)}</p>
   : rows.length === 0 ? <Empty>{fr ? "Aucun rappel ouvert." : "No recall open."}</Empty>
   : rows.map((r, i) => <div key={str(r.recallId) + i} className={css.card}>
    <p className={css.line}><b>{str(r.lot)}</b> · {str(r.kind) === "EXCURSION" ? "Excursion" : str(r.kind) === "QUARANTINE" ? (fr ? "Quarantaine" : "Quarantine") : (fr ? "Rappel" : "Recall")}{r.department !== true && <> · {L.held}: {num(r.heldQuantity) ?? "—"}</>}</p>
    <p className={css.line}>{str(r.reason)}</p>
    {Array.isArray(r.destinations) && (r.destinations as Row[]).length > 0 &&
     <Table caption={L.destinations} cols={[fr ? "Département" : "Department", fr ? "Quantité servie" : "Quantity issued", fr ? "Dernier envoi" : "Last issue", ...(str(r.kind) === "RECALL" ? [L.answer] : [])]}
      rows={(r.destinations as Row[]).map((d, j) => ({key: str(d.unitRef) + j, cells: [str(fr ? d.unitFr : d.unitEn) || str(d.unitRef), num(d.quantity) ?? "—", dayOf(d.lastAt, lang),
       ...(str(r.kind) === "RECALL" ? [num(d.quantityFound) === null ? L.awaiting : L.found(num(d.quantityFound)!)] : [])]}))}/>}
    {/* Report what is left: the department itself, or the stock office for a department that has nobody to do it. */}
    {str(r.status) === "OPEN" && str(r.kind) === "RECALL" && Array.isArray(r.destinations) && (r.destinations as Row[]).filter(d => num(d.quantityFound) === null).map(d => {
     const key = str(r.recallId) + "|" + str(d.unitRef), typed = (answers[key] ?? "").trim();
     return <div key={key} className={css.actions}>
      <label className={css.filter}>{L.foundOf(str(fr ? d.unitFr : d.unitEn) || str(d.unitRef), num(d.quantity))}<input className={css.select} type="number" inputMode="numeric" min={0} step={1} max={num(d.quantity) ?? undefined} value={answers[key] ?? ""} onChange={e => setAnswers(o => ({...o, [key]: e.target.value}))}/></label>
      <button type="button" className={cx("button-primary", css.rowBtn)} disabled={!/^\d+$/.test(typed)} onClick={() => void act(async () => { await post(OFFICE + "recalls/" + str(r.recallId) + "/answers", {unitCode: str(d.unitRef), quantityFound: Number(typed), commandId: uuidV4()}); })}><CircleCheck aria-hidden="true"/>{L.send}</button>
     </div>;
    })}
    {str(r.pharmacistDecision) && <p className={css.line}>{L.decision}: {str(r.pharmacistDecision)}</p>}
    {str(r.status) === "OPEN" && r.department !== true && <div className={css.actions}>
     {str(r.kind) === "EXCURSION" && !str(r.pharmacistDecision) && !mine(r) && <>
      <label className={css.filter}>{L.decision}<input className={css.select} value={decisions[str(r.recallId)] ?? ""} onChange={e => setDecisions(o => ({...o, [str(r.recallId)]: e.target.value}))}/></label>
      <button type="button" className={cx("button-primary", css.rowBtn)} disabled={!(decisions[str(r.recallId)] ?? "").trim()} onClick={() => void act(async () => { await post(OFFICE + "recalls/" + str(r.recallId) + "/excursion-decision", {decision: (decisions[str(r.recallId)] ?? "").trim(), commandId: uuidV4()}); })}>{L.decide}</button></>}
     {mine(r) ? <p className={css.line}>{str(r.kind) === "EXCURSION" ? (fr ? "Vous avez bloqué ce lot : une autre personne décide et le clôture." : "You held this batch: another person decides and closes it.") : fr ? "Vous avez ouvert ce dossier : une autre personne le clôture." : "You opened this record: another person closes it."}</p>
      : <button type="button" className={cx("button-secondary", css.rowBtn)} onClick={() => void confirmEnding(lang, L.close, str(r.lot) + (str(r.reason) ? " · " + str(r.reason) : ""), fr ? "La quantité bloquée retourne en rayon et peut de nouveau être servie." : "The held quantity goes back on the shelf and can be issued again.").then(yes => { if (yes) void act(async () => { await post(OFFICE + "recalls/" + str(r.recallId) + "/close", {commandId: uuidV4()}); }); })}>{L.close}</button>}
     <Link className={cx("button-secondary", css.rowBtn)} href={"/workforce/stores/recall-and-quarantine/" + str(r.recallId) + "/print"}><Printer aria-hidden="true"/>{L.print}</Link>
    </div>}
   </div>)}
 </section>;
}
/** Cold-chain excursion: quarantine every available unit of a lot until the pharmacist decides. */
function ExcursionPanel({lang, onDone}: {lang: Lang; onDone: () => void}) {
 const fr = lang === "fr";
 const L = fr ? {title: "Excursion de température — bloquer les lots touchés", lot: "Lot touché", reason: "Motif (alarme, unité)", go: "Bloquer en quarantaine", done: "Lots bloqués. La décision du pharmacien et la clôture se font sur la page des rappels."}
  : {title: "Temperature excursion — quarantine affected lots", lot: "Affected batch", reason: "Reason (alarm, unit)", go: "Quarantine lots", done: "Lots held. The pharmacist decision and release happen on the recall page."};
 const [lot, setLot] = useState(""); const [reason, setReason] = useState(""); const [problem, setProblem] = useState<string | null>(null); const [done, setDone] = useState(false);
 return <section className={css.card} aria-label={L.title}>
  <div className={css.cardHead}><h2>{L.title}</h2></div>
  {done && <p role="status"><CircleCheck aria-hidden="true"/> {L.done}</p>}
  {problem && <p className={css.crit} role="alert">{officeRefusal(lang,problem)}</p>}
  <div className={css.bar}>
   <label className={css.filter}>{L.lot}<input className={css.select} value={lot} onChange={e => setLot(e.target.value)}/></label>
   <label className={css.filter}>{L.reason}<input className={css.select} value={reason} onChange={e => setReason(e.target.value)}/></label>
   <button type="button" className={cx("button-primary", css.rowBtn)} disabled={!lot.trim() || reason.trim().length < 5} onClick={async () => {
    setProblem(null);
    try { await post(OFFICE + "excursions", {lot: lot.trim(), reason: reason.trim(), commandId: uuidV4()}); setDone(true); onDone(); }
    catch (e) { setProblem(e instanceof OperationsError ? e.message : "operations_unavailable"); }
   }}><Ban aria-hidden="true"/>{L.go}</button>
  </div>
 </section>;
}
/** Restricted storage areas shown from the item profiles that declare them (display only). */
function RestrictedAreasPanel({lang}: {lang: Lang}) {
 const fr = lang === "fr";
 const L = fr ? {title: "Zones restreintes déclarées sur les fiches articles", area: "Zone / condition", items: "Articles"} : {title: "Restricted areas declared on item profiles", area: "Zone / condition", items: "Items"};
 const cold = coldLimits(useStockSettings());
 const [areas, setAreas] = useState<[string, number][] | null>(null); const [unread, setUnread] = useState(false);
 useEffect(() => { let live = true; void (async () => {
  const r = await readRows(OFFICE + "items-overview?limit=100");
  if (!live || r.state !== "ok") { if (live) { setAreas([]); setUnread(true); } return; }
  const m = new Map<string, number>();
  for (const row of r.rows) {
   const zone = str(row.defaultZone) || str(row.storageCondition);
   if (zone) m.set(zone, (m.get(zone) ?? 0) + 1);
  }
  if (live) setAreas([...m.entries()].sort((a, b) => a[0].localeCompare(b[0])));
 })(); return () => { live = false; }; }, []);
 return <section className={cx(css.card, css.flush)} aria-label={L.title}>
  <div className={css.bar}><h2 className={css.cardTitle}>{L.title}</h2></div>
  {areas === null ? <StateMessage kind="loading" lang={lang} message={fr ? "Chargement…" : "Loading…"}/>
   : areas.length === 0 ? <Empty>{unread ? W[lang].noRead : fr ? "Aucune zone restreinte déclarée." : "No restricted area declared."}</Empty>
   : <Table caption={L.title} cols={[L.area, L.items]} rows={areas.map(([z, n]) => ({key: z, cells: [storageWords(z, cold, fr), n]}))}/>}
 </section>;
}
/** Supplier performance from recorded receipts. */
function SupplierPerformancePanel({lang}: {lang: Lang}) {
 const fr = lang === "fr";
 const L = fr ? {title: "Performance des fournisseurs (réceptions enregistrées)", supplier: "Fournisseur", complete: "Complet (accepté/reçu)", quality: "Problèmes qualité", returns: "Retours", onTime: "À temps"}
  : {title: "Supplier performance (from recorded receipts)", supplier: "Supplier", complete: "Complete (accepted/received)", quality: "Quality issues", returns: "Returns", onTime: "On time"};
 const [rows, setRows] = useState<Row[] | null>(null); const [unread, setUnread] = useState(false);
 useEffect(() => { let live = true; void (async () => {
  const r = await readRows(BUY + "supplier-performance?limit=100");
  if (live) { setRows(r.state === "ok" ? r.rows : []); setUnread(r.state !== "ok"); }
 })(); return () => { live = false; }; }, []);
 return <section className={cx(css.card, css.flush)} aria-label={L.title}>
  <div className={css.bar}><h2 className={css.cardTitle}>{L.title}</h2></div>
  {rows === null ? <StateMessage kind="loading" lang={lang} message={fr ? "Chargement…" : "Loading…"}/>
   : rows.length === 0 ? <Empty>{unread ? W[lang].noRead : fr ? "Aucune commande." : "No orders."}</Empty>
   : <Table caption={L.title} cols={[L.supplier, L.complete, L.quality, L.returns, L.onTime]} rows={rows.map((r, i) => ({key: str(r.supplierRef) + i, cells: [
    str(r.supplierTitle) ? <Link key="s" className={css.link} href={recordHref.supplier(r.supplierRef)}>{str(r.supplierTitle)}</Link> : str(r.supplierRef),
    (num(r.received) ?? 0) > 0 ? `${Math.round(((num(r.accepted) ?? 0) / (num(r.received) ?? 1)) * 100)} %` : "—",
    num(r.qualityIssues) ?? "—", num(r.returns) ?? "—", str(r.onTimeBasis) === "NO_DUE_DATE_RECORDED" ? (fr ? "Non enregistré" : "Not recorded") : "—"]}))}/>}
 </section>;
}
/** Honest KPIs: computed from recorded rows; what cannot be computed names its reason. */
function KpiPanel({lang}: {lang: Lang}) {
 const fr = lang === "fr";
 const L = fr ? {title: "Chiffres clés (d’après ce qui est enregistré)", fill: "Taux de remplissage des commandes (%)", accuracy: "Exactitude des comptages (%)", expiryLoss: "Perte par péremption (% des quantités reçues)", stockOut: "Jours de rupture (articles vitaux)", lead: "Délai moyen", notRecorded: "Non enregistré"}
  : {title: "Key figures (from what was recorded)", fill: "Order fill rate (%)", accuracy: "Count accuracy (%)", expiryLoss: "Expiry loss (% of quantity received)", stockOut: "Stock-out days (vital items)", lead: "Average lead time", notRecorded: "Not recorded"};
 const [k, setK] = useState<Row | null>(null); const [unread, setUnread] = useState(false);
 useEffect(() => { let live = true; void (async () => {
  try { const r = await call<Row>(OFFICE + "kpis"); if (live) setK(r); } catch { if (live) { setK({}); setUnread(true); } }
 })(); return () => { live = false; }; }, []);
 const pct = (v: unknown) => { const n = num(v); return n === null ? L.notRecorded : `${n} %`; };
 return <section className={cx(css.card, css.flush)} aria-label={L.title}>
  <div className={css.bar}><h2 className={css.cardTitle}>{L.title}</h2></div>
  {k === null ? <StateMessage kind="loading" lang={lang} message={fr ? "Chargement…" : "Loading…"}/>
   : unread ? <Empty>{W[lang].noRead}</Empty>
   : <dl className={css.kv}>
    <div><dt>{L.fill}</dt><dd>{pct(k.orderFillPercent)}</dd></div>
    <div><dt>{L.accuracy}</dt><dd>{pct(k.countAccuracyPercent)}</dd></div>
    <div><dt>{L.expiryLoss}</dt><dd>{pct(k.expiryLossPercentByQuantity)}</dd></div>
    <div><dt>{L.stockOut}</dt><dd>{L.notRecorded}</dd></div>
    <div><dt>{L.lead}</dt><dd>{L.notRecorded}</dd></div>
   </dl>}
 </section>;
}

export {stockHref};

/** Orders committed against one budget category (GET M21 office budgets/orders), in the drawn budget detail table. */
function BudgetOrders({costCentre, currency, lang}: {costCentre: string; currency: string; lang: Lang}) {
 const fr = lang === "fr";
 const [read, setRead] = useState<Read>({state: "loading"});
 useEffect(() => { let live = true; setRead({state: "loading"});
  void readRows(BUY + "budgets/orders?costCentre=" + encodeURIComponent(costCentre) + "&currency=" + encodeURIComponent(currency) + "&limit=100").then(r => { if (live) setRead(r); });
  return () => { live = false; }; }, [costCentre, currency]);
 const caption = fr ? "Commandes de la catégorie" : "Orders in this category";
 const cols = fr ? ["Commande", "Fournisseur", "Montant", "État"] : ["Order", "Supplier", "Amount", "State"];
 const rows = read.state === "ok" ? read.rows.map(r => ({key: str(r.itemId), cells: [str(r.purchaseRef), str(r.supplierTitle) || str(r.supplierRef), money(r.amountMinor, r.currency, lang), str(r.state)]})) : [];
 return <>
  <Table caption={caption} cols={cols} rows={rows}/>
  {read.state === "loading" && <p className={css.line} role="status">{fr ? "Chargement…" : "Loading…"}</p>}
  {read.state === "failed" && <p className={css.line} role="status">{fr ? "Les commandes de cette catégorie n’ont pas pu être lues." : "The orders of this category could not be read."}</p>}
  {read.state === "ok" && read.rows.length === 0 && <p className={css.line} role="status">{fr ? "Aucune commande dans cette catégorie." : "No order in this category."}</p>}
 </>;
}

