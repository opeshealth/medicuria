"use client";
/** Quick search (Ctrl + K) for patients and for the screens this person may open. */
import {orderSearchUrl,parseOrderSearch} from "../../lib/dashboards/order-search";
import {findPatients,type FoundPatient,type PatientSearch} from "../../lib/registry/find-patients";
import {matchOwn,OWN_SEARCH_WORDS,readOwnPatients,type OwnList,type OwnPatients} from "../../lib/registry/own-patients";
import {matchRecords,readOwnRecords,RECORD_WORDS,type OwnRecords,type RecordKind} from "../../lib/app-shell/own-records.ts";
import {searchAddress} from "../../lib/app-shell/search-words.ts";
import {recordNumber} from "../../lib/registry/patient-search";
import {useEffect,useId,useMemo,useRef,useState,type KeyboardEvent} from "react";
import {useRouter} from "next/navigation";
import {ArrowRight,FileText,LayoutGrid,Search,UserRound,X} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {handOffActivePatient} from "../../lib/patient-context/active-patient";
import styles from "./app-shell.module.css";

export type SearchableScreen = {
 id: string;
 label: string;
 moduleLabel: string;
 route: string;
};

type ResultItem =
 | { kind: "patient"; key: string; title: string; subtitle: string; href: string; patientId: string }
 | { kind: "record"; key: string; title: string; subtitle: string; href: string }
 | { kind: "screen"; key: string; title: string; subtitle: string; href: string };

const T = {
 en: {
  title: "Quick search",
  placeholder: "Search patients (name, MRN, DOB, phone) or hospital screens…",
  patients: "Patients",
  screens: "Screens & workspaces",
  empty: "Type at least 2 characters to search patients, or filter authorized screens below.",
  noMatch: "No matching patients or screens found.",
  fullSearch: "Open full patient search",
  noName: "Name not known",
  problem: { denied: "Your job may not search patients. You can still open the screens below.", signin: "Your sign-in has ended. Sign in again to search patients.", limited: "Too many searches in one minute. Wait a moment and type again.", failed: "The patient search could not be run. Try again.", short: "Type a name, a phone number, a record number or a date of birth (day/month/year)." },
  ownEmpty: "Type at least 2 characters to search, or choose a page below.",
  ownNone: "Nobody on your lists and no page matches.",
  ownPart: "One of your lists could not be read in full, so a patient may be missing here.",
  nobody: "No patient matched.",
  nobodyOwn: "No patient on your own lists matched. Your job searches only its own patients.",
  noScreen: "No page has this name.",
  close: "Close search",
  searching: "Searching patients…",
  hint: "Use ↑ ↓ to navigate, Enter to open, Esc to close",
  allTitle: "All my pages",
  allPlaceholder: "Find a page by its name",
  noPage: "No page has this name.",
  findTitle: "Find a patient or order",
  findPlaceholder: "Name, patient number or order number",
  ordersLabel: "Orders",
  ordersNotConnected: "Not connected: order search",
  ordersHint: "Type two letters to search your patients' orders",
  ordersFound: (n: number) => n === 1 ? "1 order found" : `${n} orders found`,
  ordersDenied: "Your role may not search orders",
 },
 fr: {
  title: "Recherche rapide",
  placeholder: "Rechercher un patient (nom, dossier, date de naissance, tél.) ou un écran…",
  patients: "Patients",
  screens: "Écrans et espaces",
  empty: "Saisissez au moins 2 caractères pour rechercher un patient, ou filtrez vos écrans autorisés.",
  noMatch: "Aucun patient ni écran correspondant.",
  fullSearch: "Ouvrir la recherche patient complète",
  noName: "Nom inconnu",
  problem: { denied: "Votre poste ne permet pas de rechercher des patients. Vous pouvez ouvrir les écrans ci-dessous.", signin: "Votre session est terminée. Reconnectez-vous pour rechercher des patients.", limited: "Trop de recherches en une minute. Patientez un instant puis saisissez à nouveau.", failed: "La recherche de patients n’a pas pu être faite. Réessayez.", short: "Saisissez un nom, un téléphone, un numéro de dossier ou une date de naissance (jour/mois/année)." },
  ownEmpty: "Saisissez au moins 2 caractères pour chercher, ou choisissez une page ci-dessous.",
  ownNone: "Personne sur vos listes et aucune page ne correspond.",
  ownPart: "Une de vos listes n’a pas pu être lue en entier : un patient peut manquer ici.",
  nobody: "Aucun patient ne correspond.",
  nobodyOwn: "Aucun patient de vos listes ne correspond. Votre poste ne cherche que ses propres patients.",
  noScreen: "Aucune page ne porte ce nom.",
  close: "Fermer la recherche",
  searching: "Recherche de patients…",
  hint: "Utilisez ↑ ↓ pour naviguer, Entrée pour ouvrir, Échap pour fermer",
  allTitle: "Toutes mes pages",
  allPlaceholder: "Trouver une page par son nom",
  noPage: "Aucune page ne porte ce nom.",
  findTitle: "Trouver un patient ou une demande",
  findPlaceholder: "Nom, numéro de patient ou numéro de demande",
  ordersLabel: "Demandes",
  ordersNotConnected: "Non connecté : recherche de demandes",
  ordersHint: "Saisissez deux lettres pour chercher les demandes de vos patients",
  ordersFound: (n: number) => n === 1 ? "1 demande trouvée" : `${n} demandes trouvées`,
  ordersDenied: "Votre rôle ne peut pas chercher les demandes",
 },
} as const;

export function GlobalSearchModal({
 open,
 onClose,
 screens,
 patientSearchHref,
 canSearchPatients,
 ownPatients = null,
 records = null,
 lang,
 drawnFind = false,
 patientsDesk = null,
 allPages = false,
 onNavigate,
}: {
 open: boolean;
 onClose: () => void;
 screens: readonly SearchableScreen[];
 patientSearchHref: string | null;
 canSearchPatients: boolean;
 /** The lists of this job's own work to look in, when it may not search the registry. */
 ownPatients?: OwnList | null;
 /** The records of this job's own work (requests to decide, staff accounts) to look in beside the pages. */
 records?: RecordKind | null;
 lang: "en" | "fr";
 /** Drawing 8 (8-F13): titled "Find a patient or order" dialog from the drawn top-bar search. */
 drawnFind?: boolean;
 /** Reception (drawing 4): the drawn Patients page. A patient opens there on their record (&patient=), the full search on the words (&search=, search-words.ts). */
 patientsDesk?: string | null;
 /** "All my pages" of the account menu: every page of the session under its work area, not only the first matches, and no patient search. */
 allPages?: boolean;
 /** Tells the shell where a choice goes, so its menu follows when only the query of the address changes. */
 onNavigate?: (href: string) => void;
}) {
 const t = T[lang];
 const router = useRouter();
 const dialogRef = useRef<HTMLDialogElement>(null);
 const inputRef = useRef<HTMLInputElement>(null);
 const titleId = useId();
 const [query, setQuery] = useState("");
 /** Doctor order search (clinical-core GET /api/v1/clinical/orders/search through the beds proxy); the server limits it to the doctor's own patients. */
 const [orders, setOrders] = useState<number | "denied" | "off" | null>(null);
 useEffect(() => {
  if (!open || !drawnFind || !canSearchPatients) return;
  const url = orderSearchUrl(query);
  if (!url) { setOrders(null); return; }
  const controller = new AbortController();
  const timer = setTimeout(() => {
   void fetch(url, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" }, signal: controller.signal })
    .then(async r => { if (r.status === 401 || r.status === 403) { setOrders("denied"); return; } if (!r.ok) { setOrders("off"); return; }
     const rows = parseOrderSearch(await r.json().catch(() => null)); setOrders(rows ? rows.length : "off"); })
    .catch(() => { if (!controller.signal.aborted) setOrders("off"); });
  }, 250);
  return () => { clearTimeout(timer); controller.abort(); };
 }, [open, drawnFind, query, canSearchPatients]);
 const [patients, setPatients] = useState<FoundPatient[]>([]);
 /** Why no patients are shown, when the search was not simply answered: never told as "nobody found". */
 const [problem, setProblem] = useState<Exclude<PatientSearch["state"], "ready"> | null>(null);
 const [loading, setLoading] = useState(false);
 /** The words the patient search has answered: "nobody matched" is said for these words only, never while a search is still running. */
 const [answered, setAnswered] = useState("");
 /** The patients of the job's own lists, read once each time the box is opened. */
 const [own, setOwn] = useState<OwnPatients | null>(null);
 useEffect(() => {
  setOwn(null);
  if (!open || !ownPatients) return;
  const ctrl = new AbortController();
  void readOwnPatients(ownPatients, { signal: ctrl.signal }).catch((): OwnPatients => ({ state: "failed", whole: false, patients: [] })).then((read) => { if (!ctrl.signal.aborted) setOwn(read); });
  return () => ctrl.abort();
 }, [open, ownPatients]);
 /** The job's own records, read once each time the box is opened. */
 const [ownRecords, setOwnRecords] = useState<OwnRecords | null>(null);
 useEffect(() => {
  setOwnRecords(null);
  if (!open || !records) return;
  const ctrl = new AbortController();
  void readOwnRecords(records, lang, { signal: ctrl.signal }).then((read) => { if (!ctrl.signal.aborted) setOwnRecords(read); });
  return () => ctrl.abort();
 }, [open, records, lang]);
 const foundRecords = useMemo(() => (ownRecords ? matchRecords(ownRecords.records, query) : []), [ownRecords, query]);
 const ownPart = Boolean(ownPatients && own?.state === "ready" && !own.whole && query.trim().length >= 2);
 const [activeIndex, setActiveIndex] = useState(0);

 useEffect(() => {
  const el = dialogRef.current;
  if (!el) return;
  if (open && !el.open) {
   el.showModal();
   setActiveIndex(0);
   setTimeout(() => inputRef.current?.focus(), 0);
  } else if (!open && el.open) {
   el.close();
  }
 }, [open]);

 useEffect(() => {
  if (!open || !(canSearchPatients || ownPatients)) return;
  const q = query.trim();
  setProblem(null);
  setPatients([]);
  setAnswered("");
  if (ownPatients) {
   setLoading(q.length >= 2 && !own);
   if (q.length < 2 || !own) return;
   if (own.state === "ready") { setPatients(matchOwn(own.patients, q, 6)); setAnswered(q); } else setProblem(own.state);
   return;
  }
  if (q.length < 2) {
   setLoading(false);
   return;
  }
  const ctrl = new AbortController();
  setLoading(true);
  const timer = setTimeout(() => {
   void findPatients(q, { signal: ctrl.signal, limit: 6 }).catch((): PatientSearch => ({ state: "failed", patients: [] })).then((found) => {
    if (ctrl.signal.aborted) return;
    setPatients(found.patients);
    setProblem(found.state === "ready" ? null : found.state);
    if (found.state === "ready") setAnswered(q);
    setLoading(false);
   });
  }, 350);
  return () => {
   clearTimeout(timer);
   ctrl.abort();
  };
 }, [open, query, canSearchPatients, ownPatients, own]);

 /** This job has neither the registry nor lists of its own to look in: the box finds pages only. */
 const limitedToPages = !canSearchPatients && !ownPatients;

 const matchingScreens = useMemo(() => {
  const q = query.trim().toLowerCase();
  const found = q ? screens.filter((s) => s.label.toLowerCase().includes(q) || s.moduleLabel.toLowerCase().includes(q)) : screens;
  return allPages ? found : found.slice(0, 8);
 }, [screens, query, allPages]);

 const allResults = useMemo<ResultItem[]>(() => {
  const out: ResultItem[] = [];
  // The laboratory opens the patient on its orders page and billing on the accounts; their own services know the patient there.
  const ownTarget = ownPatients === "laboratory" ? "M11-S01" : ownPatients === "billing" ? "M19-S01" : null;
  const patientTarget =
   (ownTarget ? screens.find((s) => s.id === ownTarget)?.route ?? screenPath(ownTarget) : null) ??
   screens.find((s) => s.id === "M05-S01")?.route ??
   screens.find((s) => s.id === "M01-S03")?.route ??
   patientSearchHref ??
   screenPath("M01-S03");
  for (const p of patients) {
   const born = p.dob && /^\d{4}-\d{2}-\d{2}$/.test(p.dob) ? p.dob.split("-").reverse().join("/") : null;
   out.push({
    kind: "patient",
    key: `p-${p.id}`,
    title: p.name ?? t.noName,
    subtitle: [recordNumber(p.id), born].filter(Boolean).join(" · "),
    href: patientsDesk ? `${patientsDesk}&patient=${encodeURIComponent(p.id)}` : patientTarget,
    patientId: p.id,
   });
  }
  for (const r of foundRecords) out.push({ kind: "record", key: `r-${r.id}`, title: r.title, subtitle: r.detail, href: r.href });
  for (const s of matchingScreens) {
   out.push({
    kind: "screen",
    key: `s-${s.id}`,
    title: s.label,
    subtitle: s.moduleLabel,
    href: s.route,
   });
  }
  return out;
 }, [patients, foundRecords, matchingScreens, screens, patientSearchHref, patientsDesk, ownPatients, t]);

 useEffect(() => {
  setActiveIndex(0);
 }, [query, patients.length, foundRecords.length]);

 const go = (href: string, patientId?: string) => {
  if (patientId) handOffActivePatient({ patient: patientId });
  onClose();
  setQuery("");
  onNavigate?.(href);
  router.push(href);
 };

 const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
  // The window says "Esc to close": the first press closes it. Left to the browser, it would only empty the field.
  if (e.key === "Escape") {
   e.preventDefault();
   onClose();
  } else if (e.key === "ArrowDown") {
   e.preventDefault();
   if (allResults.length) setActiveIndex((i) => (i + 1) % allResults.length);
  } else if (e.key === "ArrowUp") {
   e.preventDefault();
   if (allResults.length) setActiveIndex((i) => (i - 1 + allResults.length) % allResults.length);
  } else if (e.key === "Enter" && allResults[activeIndex]) {
   e.preventDefault();
   const item = allResults[activeIndex];
   go(item.href, (item as { patientId?: string }).patientId);
  }
 };

 /** The list of pages can match while no patient does: that is said on its own line, so pages alone never read as "the patient is missing". */
 const nobody = !allPages && !loading && !problem && answered !== "" && answered === query.trim() && patients.length === 0;
 // A job with records of its own is told about those records, never about patients. A refused list is not this job's: then only pages are found.
 const recordWords = records && ownRecords?.state !== "denied" ? RECORD_WORDS[records] : null;
 const recordLine = !recordWords || !ownRecords || query.trim().length < 2 ? null
  : ownRecords.state === "failed" ? recordWords.failed[lang] : ownRecords.state === "signin" ? recordWords.signin[lang]
  : !ownRecords.whole ? recordWords.part[lang] : foundRecords.length === 0 ? recordWords.none[lang] : null;
 // A job that may search no patient at all is told so, instead of being shown pages as the answer to a name.
 const mayNot = !allPages && limitedToPages && !recordWords && query.trim().length >= 2;
 const patientResults = allResults.filter((r) => r.kind === "patient");
 const recordResults = allResults.filter((r) => r.kind === "record");
 const screenResults = allResults.filter((r) => r.kind === "screen");
 // The quick search shows one list of screens; "All my pages" one list for each work area, in the order of the menu.
 const screenGroups = allPages
  ? [...new Set(screenResults.map((r) => r.subtitle))].map((label) => ({ label, items: screenResults.filter((r) => r.subtitle === label) }))
  : screenResults.length > 0 ? [{ label: t.screens as string, items: screenResults }] : [];
 // A job that may not search the registry is told what this box does look in, never "search patients".
 const limited = !allPages && !canSearchPatients;
 const title = allPages ? t.allTitle : limited ? t.title : drawnFind ? t.findTitle : t.title;
 const placeholder = allPages ? t.allPlaceholder : limited ? (recordWords && !ownPatients ? recordWords.search[lang] : OWN_SEARCH_WORDS[ownPatients ?? "none"][lang]) : drawnFind ? t.findPlaceholder : t.placeholder;
 // Two of these dialogs can be on one page (search and all pages), so their lists have their own ids.
 const listId = allPages ? "all-pages-listbox" : "global-search-listbox", optionId = allPages ? "ap-opt-" : "gs-opt-";

 return (
  <dialog
   ref={dialogRef}
   className={styles.searchDialog}
   aria-labelledby={titleId}
   onCancel={(e) => {
    e.preventDefault();
    onClose();
   }}
   onClick={(e) => {
    if (e.target === dialogRef.current) onClose();
   }}
  >
   <div className={styles.searchDialogHeader}>
    <Search size={20} aria-hidden="true" />
    <h2 id={titleId} className={drawnFind || allPages ? styles.searchDialogTitle : "visually-hidden"}>{title}</h2>
    <input
     ref={inputRef}
     type="search"
     role="combobox"
     aria-expanded={allResults.length > 0}
     aria-controls={listId}
     aria-activedescendant={allResults[activeIndex] ? optionId + activeIndex : undefined}
     aria-autocomplete="list"
     value={query}
     onChange={(e) => setQuery(e.target.value)}
     onKeyDown={onKeyDown}
     placeholder={placeholder}
     aria-label={placeholder}
     className={styles.searchDialogInput}
    />
    <button type="button" onClick={onClose} className={styles.searchDialogClose} aria-label={t.close}>
     <X size={20} aria-hidden="true" />
    </button>
   </div>
   <div className={styles.searchDialogBody}>
    {drawnFind && !limited && <p className={styles.searchDialogMeta} data-order-search={orders === "off" ? "not-connected" : "connected"}><strong>{t.ordersLabel}:</strong> {orders === null ? t.ordersHint : orders === "denied" ? t.ordersDenied : orders === "off" ? t.ordersNotConnected : t.ordersFound(orders)}</p>}
    {loading && <p className={styles.searchDialogMeta} role="status">{t.searching}</p>}
    {!loading && problem && <p className={styles.searchDialogMeta} role="status" data-patient-search={problem}>{t.problem[problem]}</p>}
    {nobody && !ownPart && <p className={styles.searchDialogMeta} role="status" data-patient-search="none">{ownPatients ? t.nobodyOwn : t.nobody}</p>}
    {mayNot && <p className={styles.searchDialogMeta} role="status" data-patient-search="pages-only">{t.problem.denied}</p>}
    {!loading && ownPart && <p className={styles.searchDialogMeta} role="status" data-patient-search="part">{t.ownPart}</p>}
    {recordLine && <p className={styles.searchDialogMeta} role="status" data-record-search={ownRecords?.state}>{recordLine}</p>}
    {allResults.length > 0 && (
     <div id={listId} role="listbox" aria-label={title}>
      {patientResults.length > 0 && (
       <div className={styles.searchGroup} role="group" aria-label={t.patients}>
        <p className={styles.searchGroupLabel} aria-hidden="true">{t.patients}</p>
        <ul className={styles.searchList} role="presentation">
         {patientResults.map((item) => {
          const idx = allResults.indexOf(item);
          return (
           <li
            key={item.key}
            id={optionId + idx}
            role="option"
            aria-selected={idx === activeIndex}
            className={styles.searchItem}
            data-active={idx === activeIndex ? "true" : undefined}
            onMouseEnter={() => setActiveIndex(idx)}
            onClick={() => go(item.href, (item as { patientId?: string }).patientId)}
           >
            <UserRound size={18} aria-hidden="true" />
            <span>
             <strong>{item.title}</strong>
             <small>{item.subtitle}</small>
            </span>
            <ArrowRight size={16} aria-hidden="true" />
           </li>
          );
         })}
        </ul>
       </div>
      )}
      {recordResults.length > 0 && recordWords && (
       <div className={styles.searchGroup} role="group" aria-label={recordWords.heading[lang]}>
        <p className={styles.searchGroupLabel} aria-hidden="true">{recordWords.heading[lang]}</p>
        <ul className={styles.searchList} role="presentation">
         {recordResults.map((item) => {
          const idx = allResults.indexOf(item);
          return (
           <li
            key={item.key}
            id={optionId + idx}
            role="option"
            aria-selected={idx === activeIndex}
            className={styles.searchItem}
            data-active={idx === activeIndex ? "true" : undefined}
            onMouseEnter={() => setActiveIndex(idx)}
            onClick={() => go(item.href)}
           >
            {records === "accounts" ? <UserRound size={18} aria-hidden="true" /> : <FileText size={18} aria-hidden="true" />}
            <span>
             <strong>{item.title}</strong>
             {item.subtitle && <small>{item.subtitle}</small>}
            </span>
            <ArrowRight size={16} aria-hidden="true" />
           </li>
          );
         })}
        </ul>
       </div>
      )}
      {screenGroups.map((group) => (
       <div key={group.label} className={styles.searchGroup} role="group" aria-label={group.label}>
        <p className={styles.searchGroupLabel} aria-hidden="true">{group.label}</p>
        <ul className={styles.searchList} role="presentation">
         {group.items.map((item) => {
          const idx = allResults.indexOf(item);
          return (
           <li
            key={item.key}
            id={optionId + idx}
            role="option"
            aria-selected={idx === activeIndex}
            className={styles.searchItem}
            data-active={idx === activeIndex ? "true" : undefined}
            onMouseEnter={() => setActiveIndex(idx)}
            onClick={() => go(item.href, (item as { patientId?: string }).patientId)}
           >
            <LayoutGrid size={18} aria-hidden="true" />
            <span>
             <strong>{item.title}</strong>
             {!allPages && <small>{item.subtitle}</small>}
            </span>
            <ArrowRight size={16} aria-hidden="true" />
           </li>
          );
         })}
        </ul>
       </div>
      ))}
     </div>
    )}
    {!loading && !problem && allResults.length === 0 && !mayNot && !recordLine && (!nobody || ownPart) && (
     <p className={styles.searchDialogMeta}>{allPages ? t.noPage : limited ? (query.trim() ? (ownPatients ? t.ownNone : t.noScreen) : t.ownEmpty) : query.trim() ? t.noMatch : t.empty}</p>
    )}
   </div>
   <div className={styles.searchDialogFoot}>
    <span>{t.hint}</span>
    {patientSearchHref && canSearchPatients && (
     <button
      type="button"
      className={styles.searchFullBtn}
      onClick={() => go(searchAddress(patientsDesk ?? patientSearchHref, query))}
     >
      <span>{t.fullSearch}</span>
      <ArrowRight size={16} aria-hidden="true" />
     </button>
    )}
   </div>
  </dialog>
 );
}
