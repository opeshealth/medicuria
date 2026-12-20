"use client";
import {orderSearchUrl,parseOrderSearch} from "../../lib/dashboards/order-search";
import {uuidV4} from "../../lib/uuid";
import {useEffect,useId,useMemo,useRef,useState,type KeyboardEvent} from "react";
import {useRouter} from "next/navigation";
import {ArrowRight,LayoutGrid,Search,UserRound,X} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {csrfHeader} from "../../lib/clinical-bff";
import {setPatientHandoff} from "../encounters/patient-handoff";
import styles from "./app-shell.module.css";

export type SearchableScreen = {
 id: string;
 label: string;
 moduleLabel: string;
 route: string;
};

type PatientHit = {
 id: string;
 name: string;
 mrn?: string;
 dob?: string;
 phone?: string;
};

type ResultItem =
 | { kind: "patient"; key: string; title: string; subtitle: string; href: string; patientId: string }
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
  close: "Close search",
  searching: "Searching patients…",
  hint: "Use ↑ ↓ to navigate, Enter to open, Esc to close",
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
  close: "Fermer la recherche",
  searching: "Recherche de patients…",
  hint: "Utilisez ↑ ↓ pour naviguer, Entrée pour ouvrir, Échap pour fermer",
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
 lang,
 drawnFind = false,
 patientsDesk = null,
 onNavigate,
}: {
 open: boolean;
 onClose: () => void;
 screens: readonly SearchableScreen[];
 patientSearchHref: string | null;
 canSearchPatients: boolean;
 lang: "en" | "fr";
 /** Drawing 8 (8-F13): titled "Find a patient or order" dialog from the drawn top-bar search. */
 drawnFind?: boolean;
 /** Reception (drawing 4): the drawn Patients page. A patient opens there on their record (&patient=), the full search on the words (&q=). */
 patientsDesk?: string | null;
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
  if (!open || !drawnFind) return;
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
 }, [open, drawnFind, query]);
 const [patients, setPatients] = useState<PatientHit[]>([]);
 const [loading, setLoading] = useState(false);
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
  if (!open || !canSearchPatients) return;
  const q = query.trim();
  if (q.length < 2) {
   setPatients([]);
   setLoading(false);
   return;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(async () => {
   setLoading(true);
   try {
    const res = await fetch("/api/registry/proxy/search", {
     method: "POST",
     headers: { Accept: "application/json", "Content-Type": "application/json", "Idempotency-Key": uuidV4(), ...csrfHeader() },
     credentials: "same-origin",
     cache: "no-store",
     body: JSON.stringify({ query: q, legalName: q, limit: 6 }),
     signal: ctrl.signal,
    });
    if (!res.ok) {
     setPatients([]);
     return;
    }
    const body = await res.json();
    const raw: unknown[] = Array.isArray(body)
     ? body
     : Array.isArray(body?.items)
      ? body.items
      : Array.isArray(body?.patients)
       ? body.patients
       : [];
    const mapped: PatientHit[] = raw
     .filter((r): r is Record<string, unknown> => !!r && typeof r === "object")
     .slice(0, 6)
     .map((r) => ({
      id: String(r.patientId ?? r.id ?? ""),
      name: String(r.legalName ?? r.fullName ?? r.name ?? "Unnamed patient"),
      mrn: typeof r.mrn === "string" ? r.mrn : typeof r.recordNumber === "string" ? r.recordNumber : undefined,
      dob: typeof r.dateOfBirth === "string" ? r.dateOfBirth : undefined,
      phone: typeof r.phone === "string" ? r.phone : undefined,
     }))
     .filter((p) => p.id.length > 0);
    setPatients(mapped);
   } catch {
    if (!ctrl.signal.aborted) setPatients([]);
   } finally {
    if (!ctrl.signal.aborted) setLoading(false);
   }
  }, 180);
  return () => {
   clearTimeout(timer);
   ctrl.abort();
  };
 }, [open, query, canSearchPatients]);

 const matchingScreens = useMemo(() => {
  const q = query.trim().toLowerCase();
  if (!q) return screens.slice(0, 8);
  return screens
   .filter((s) => s.label.toLowerCase().includes(q) || s.moduleLabel.toLowerCase().includes(q))
   .slice(0, 8);
 }, [screens, query]);

 const allResults = useMemo<ResultItem[]>(() => {
  const out: ResultItem[] = [];
  const patientTarget =
   screens.find((s) => s.id === "M05-S01")?.route ??
   screens.find((s) => s.id === "M01-S03")?.route ??
   patientSearchHref ??
   screenPath("M01-S03");
  for (const p of patients) {
   const meta = [p.mrn && `MRN ${p.mrn}`, p.dob, p.phone].filter(Boolean).join(" · ");
   out.push({
    kind: "patient",
    key: `p-${p.id}`,
    title: p.name,
    subtitle: meta || p.id.slice(0, 8).toUpperCase(),
    href: patientsDesk ? `${patientsDesk}&patient=${encodeURIComponent(p.id)}` : patientTarget,
    patientId: p.id,
   });
  }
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
 }, [patients, matchingScreens, screens, patientSearchHref, patientsDesk]);

 useEffect(() => {
  setActiveIndex(0);
 }, [query, patients.length]);

 const go = (href: string, patientId?: string) => {
  if (patientId) setPatientHandoff(patientId);
  onClose();
  setQuery("");
  onNavigate?.(href);
  router.push(href);
 };

 const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
  if (e.key === "ArrowDown") {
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

 const patientResults = allResults.filter((r) => r.kind === "patient");
 const screenResults = allResults.filter((r) => r.kind === "screen");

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
    <h2 id={titleId} className={drawnFind ? styles.searchDialogTitle : "visually-hidden"}>{drawnFind ? t.findTitle : t.title}</h2>
    <input
     ref={inputRef}
     type="search"
     role="combobox"
     aria-expanded={allResults.length > 0}
     aria-controls="global-search-listbox"
     aria-activedescendant={allResults[activeIndex] ? `gs-opt-${activeIndex}` : undefined}
     aria-autocomplete="list"
     value={query}
     onChange={(e) => setQuery(e.target.value)}
     onKeyDown={onKeyDown}
     placeholder={drawnFind ? t.findPlaceholder : t.placeholder}
     aria-label={drawnFind ? t.findPlaceholder : t.placeholder}
     className={styles.searchDialogInput}
    />
    <button type="button" onClick={onClose} className={styles.searchDialogClose} aria-label={t.close}>
     <X size={20} aria-hidden="true" />
    </button>
   </div>
   <div className={styles.searchDialogBody}>
    {drawnFind && <p className={styles.searchDialogMeta} data-order-search={orders === "off" ? "not-connected" : "connected"}><strong>{t.ordersLabel}:</strong> {orders === null ? t.ordersHint : orders === "denied" ? t.ordersDenied : orders === "off" ? t.ordersNotConnected : t.ordersFound(orders)}</p>}
    {loading && <p className={styles.searchDialogMeta} role="status">{t.searching}</p>}
    {allResults.length > 0 && (
     <div id="global-search-listbox" role="listbox" aria-label={t.title}>
      {patientResults.length > 0 && (
       <div className={styles.searchGroup} role="group" aria-label={t.patients}>
        <p className={styles.searchGroupLabel} aria-hidden="true">{t.patients}</p>
        <ul className={styles.searchList} role="presentation">
         {patientResults.map((item) => {
          const idx = allResults.indexOf(item);
          return (
           <li
            key={item.key}
            id={`gs-opt-${idx}`}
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
      {screenResults.length > 0 && (
       <div className={styles.searchGroup} role="group" aria-label={t.screens}>
        <p className={styles.searchGroupLabel} aria-hidden="true">{t.screens}</p>
        <ul className={styles.searchList} role="presentation">
         {screenResults.map((item) => {
          const idx = allResults.indexOf(item);
          return (
           <li
            key={item.key}
            id={`gs-opt-${idx}`}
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
             <small>{item.subtitle}</small>
            </span>
            <ArrowRight size={16} aria-hidden="true" />
           </li>
          );
         })}
        </ul>
       </div>
      )}
     </div>
    )}
    {!loading && allResults.length === 0 && (
     <p className={styles.searchDialogMeta}>{query.trim() ? t.noMatch : t.empty}</p>
    )}
   </div>
   <div className={styles.searchDialogFoot}>
    <span>{t.hint}</span>
    {patientSearchHref && (
     <button
      type="button"
      className={styles.searchFullBtn}
      onClick={() => { const base = patientsDesk ?? patientSearchHref, q = query.trim(); go(q ? `${base}${base.includes("?") ? "&" : "?"}q=${encodeURIComponent(q)}` : base); }}
     >
      <span>{t.fullSearch}</span>
      <ArrowRight size={16} aria-hidden="true" />
     </button>
    )}
   </div>
  </dialog>
 );
}
