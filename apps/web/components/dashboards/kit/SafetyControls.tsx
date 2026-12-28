"use client";
/** Controls where a slip can hurt a patient or a record, such as entry of a hospital date and time. Times are read in the hospital's time zone, not the
 * computer's, once the hospital profile is known. */
import {DateInput} from "../../ui/DateInput";
import {useCallback,useEffect,useId,useMemo,useState,useSyncExternalStore,type ReactNode} from "react";
import {ChevronLeft,ChevronRight,Clock,RefreshCw,Search,X} from "lucide-react";
import {facilityZone,useFacilityProfile} from "../../../lib/facility-profile";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {useStaffNames} from "../../notes/use-staff-names";
import styles from "./kit.module.css";
import {departmentName} from "../../../lib/service-names";

/**
 * Facility timezone utilities — prevents browser-UTC conversion drift when clinicians enter
 * medication times, vitals timestamps, surgical sign-in/out times, or scheduling slots.
 */
export const DEFAULT_FACILITY_TIMEZONE =
 (typeof process !== "undefined" && process.env?.NEXT_PUBLIC_FACILITY_TIMEZONE) ||
 (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "") ||
 "UTC";

/**
 * The hospital's zone from its profile; this machine's only while the profile is not read. A time typed in FacilityDateTimeInput is read in the
 * hospital's zone, so the conversion must use the same one: on a computer set to another zone the saved time was wrong.
 */
function hospitalZone(): string {
 return facilityZone() ?? DEFAULT_FACILITY_TIMEZONE;
}

/** Minutes between UTC and the given zone at that moment, daylight saving included. Falls back to the computer's own offset for an unknown zone. */
function getOffsetMinutesForZone(date: Date, timeZone: string): number {
 try {
  const parts = new Intl.DateTimeFormat("en-US", {
   timeZone,
   year: "numeric",
   month: "2-digit",
   day: "2-digit",
   hour: "2-digit",
   minute: "2-digit",
   second: "2-digit",
   hourCycle: "h23",
  }).formatToParts(date);
  const pick = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(pick("year"), pick("month") - 1, pick("day"), pick("hour"), pick("minute"), pick("second"));
  return Math.round((asUtc - date.getTime()) / 60000);
 } catch {
  return -date.getTimezoneOffset();
 }
}

function formatOffset(offsetMinutes: number): string {
 const sign = offsetMinutes >= 0 ? "+" : "-";
 const abs = Math.abs(offsetMinutes);
 const hh = String(Math.floor(abs / 60)).padStart(2, "0");
 const mm = String(abs % 60).padStart(2, "0");
 return `${sign}${hh}:${mm}`;
}

export function getFacilityZoneLabel(timeZone = hospitalZone()): string {
 try {
  const now = new Date();
  const offset = formatOffset(getOffsetMinutesForZone(now, timeZone));
  const short = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" })
   .formatToParts(now)
   .find((p) => p.type === "timeZoneName")?.value;
  return short && !short.startsWith("GMT") ? `${short} (UTC${offset})` : `UTC${offset}`;
 } catch {
  return timeZone;
 }
}

/** Converts a Date or ISO string into a `YYYY-MM-DDTHH:mm` value in the facility timezone. */
export function isoToFacilityInput(value?: string | Date | null, timeZone = hospitalZone()): string {
 if (!value) return "";
 if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/.test(value)) return value;
 const date = value instanceof Date ? value : new Date(value);
 if (Number.isNaN(date.getTime())) return "";
 try {
  const parts = new Intl.DateTimeFormat("en-CA", {
   timeZone,
   year: "numeric",
   month: "2-digit",
   day: "2-digit",
   hour: "2-digit",
   minute: "2-digit",
   hourCycle: "h23",
  }).formatToParts(date);
  const pick = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${pick("year")}-${pick("month")}-${pick("day")}T${pick("hour")}:${pick("minute")}`;
 } catch {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
 }
}

/** Converts a `YYYY-MM-DDTHH:mm` input string, read in the facility timezone, into a UTC instant such as `2026-12-07T09:30:00Z`. */
export function facilityInputToIso(localValue: string, timeZone = hospitalZone()): string {
 if (!localValue) return "";
 const match = localValue.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/);
 if (!match) return localValue;
 const [, y, m, d, hh, mm, ss = "00", ms = "0"] = match;
 const approxUtc = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss), Number(ms.padEnd(3, "0"))));
 // The services accept an instant ending in Z only, so the facility wall-clock time is converted to UTC here.
 const offsetMinutes = getOffsetMinutesForZone(approxUtc, timeZone);
 return new Date(approxUtc.getTime() - offsetMinutes * 60000).toISOString().replace(/\.000Z$/, "Z");
}

export function facilityNowInput(timeZone = hospitalZone()): string {
 return isoToFacilityInput(new Date(), timeZone);
}

export function formatFacilityDateTime(value?: string | Date | null, lang: "en" | "fr" = "en", timeZone = hospitalZone()): string {
 if (!value) return "—";
 const date = value instanceof Date ? value : new Date(value);
 if (Number.isNaN(date.getTime())) return String(value);
 try {
  return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", {
   timeZone,
   dateStyle: "medium",
   timeStyle: "short",
  }).format(date);
 } catch {
  return date.toLocaleString(lang === "fr" ? "fr-FR" : "en-GB");
 }
}

const noChange = () => () => {};
/**
 * Facility-timezone-aware Date/Time input replacing raw <DateInput type="datetime-local" />.
 * Emits either explicit-offset ISO strings (mode="iso") or facility local strings (mode="local")
 * while always showing the hospital timezone label beside the control.
 */
export function FacilityDateTimeInput({
 id,
 name,
 label,
 value,
 onChange,
 mode = "local",
 timeZone,
 required,
 disabled,
 min,
 max,
 step,
 lang = "en",
}: {
 id?: string;
 name?: string;
 label?: string;
 value?: string;
 onChange?: (nextValue: string) => void;
 mode?: "local" | "iso";
 timeZone?: string;
 required?: boolean;
 disabled?: boolean;
 min?: string;
 max?: string;
 step?: string | number;
 lang?: "en" | "fr";
}) {
 const profile = useFacilityProfile();
 // Without the hospital's zone the default is this machine's own, and the server's differs from the browser's: such a zone is named only once the
 // page is live, so the first picture is the same on both sides (React error 418).
 const live = useSyncExternalStore(noChange, () => true, () => false);
 const zoneKnown = live || !!(timeZone || profile.timeZone);
 const effectiveZone = timeZone || profile.timeZone || DEFAULT_FACILITY_TIMEZONE;
 const autoId = useId();
 const inputId = id ?? autoId;
 const [uncontrolled, setUncontrolled] = useState("");
 const currentVal = value !== undefined ? value : uncontrolled;
 const displayVal = useMemo(() => isoToFacilityInput(currentVal, effectiveZone), [currentVal, effectiveZone]);
 const zoneLabel = useMemo(() => (zoneKnown ? getFacilityZoneLabel(effectiveZone) : ""), [zoneKnown, effectiveZone]);

 const handleInput = (raw: string) => {
  const next = !raw ? "" : (mode === "iso" ? facilityInputToIso(raw, effectiveZone) : raw);
  if (value === undefined) setUncontrolled(raw);
  onChange?.(next);
 };

 return (
  <div className={styles.dateTimeWrap}>
   {label && (
    <label htmlFor={inputId} className={styles.dateTimeLabel}>
     <span>{label}</span>
     <span className={styles.dateTimeZone} title={`${lang === "fr" ? "Fuseau de l’établissement" : "Facility timezone"}: ${zoneKnown ? effectiveZone : ""}`}>
      <Clock size={16} aria-hidden="true" />
      <span>{zoneLabel}</span>
     </span>
    </label>
   )}
   <div className={styles.dateTimeRow}>
    <DateInput
     id={inputId}
     name={name}
     type="datetime-local"
     value={displayVal}
     required={required}
     disabled={disabled}
     min={min ? isoToFacilityInput(min, effectiveZone) : undefined}
     max={max ? isoToFacilityInput(max, effectiveZone) : undefined}
     step={step}
     onChange={(e) => handleInput(e.target.value)}
     className={styles.dateTimeInput}
    />
    {!label && (
     <span className={styles.dateTimeZoneInline} title={`${lang === "fr" ? "Fuseau horaire" : "Timezone"}: ${zoneKnown ? effectiveZone : ""}`}>
      {zoneLabel}
     </span>
    )}
   </div>
  </div>
 );
}

/**
 * Human-readable Structured Data Inspector replacing raw <pre>{JSON.stringify(...)}</pre> dumps.
 * Renders clean key-value definition pairs, tabular arrays, formatted timestamps, and localized booleans.
 */
function humanizeKey(key: string): string {
 return key
  .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
  .replace(/[_-]+/g, " ")
  .replace(/\b\w/g, (c) => c.toUpperCase());
}

function isIsoDateString(val: string): boolean {
 return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val);
}

function formatScalar(value: unknown, lang: "en" | "fr"): string {
 if (value === null || value === undefined || value === "") return "—";
 if (typeof value === "boolean") return value ? (lang === "fr" ? "Oui" : "Yes") : (lang === "fr" ? "Non" : "No");
 if (typeof value === "number") return Number.isFinite(value) ? value.toLocaleString(lang === "fr" ? "fr-FR" : "en-US") : "—";
 if (typeof value === "string") {
  if (isIsoDateString(value)) return formatFacilityDateTime(value, lang);
  return value;
 }
 return String(value);
}

export function StructuredInspector({
 data,
 title,
 emptyLabel,
 lang = "en",
 maxDepth = 2,
 allowTechnicalToggle = false,
}: {
 data: unknown;
 title?: string;
 emptyLabel?: string;
 lang?: "en" | "fr";
 maxDepth?: number;
 allowTechnicalToggle?: boolean;
}) {
 const fr = lang === "fr";
 if (data === null || data === undefined) {
  return <p className={styles.inspectorEmpty}>{emptyLabel ?? (fr ? "Aucune donnée disponible." : "No data available.")}</p>;
 }

 const renderValue = (val: unknown, depth: number): ReactNode => {
  if (val === null || val === undefined || typeof val !== "object") {
   return <span className={styles.inspectorScalar}>{formatScalar(val, lang)}</span>;
  }
  if (Array.isArray(val)) {
   if (val.length === 0) return <span className={styles.inspectorMuted}>{fr ? "Aucun élément" : "None"}</span>;
   const allPrimitives = val.every((item) => item === null || typeof item !== "object");
   if (allPrimitives) {
    return (
     <span className={styles.inspectorScalar}>
      {val.map((item) => formatScalar(item, lang)).join(" · ")}
     </span>
    );
   }
   const firstObj = val[0] as Record<string, unknown>;
   const keys = Object.keys(firstObj).slice(0, 6);
   if (depth < maxDepth && keys.length > 0) {
    return (
     <div className={styles.tableWrap}>
      <table className={styles.table}>
       <thead>
        <tr>
         {keys.map((k) => (
          <th key={k}>{humanizeKey(k)}</th>
         ))}
        </tr>
       </thead>
       <tbody>
        {val.slice(0, 25).map((row, idx) => {
         const rec = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
         return (
          <tr key={idx}>
           {keys.map((k) => (
            <td key={k}>{typeof rec[k] === "object" && rec[k] !== null ? formatScalar(Array.isArray(rec[k]) ? `${(rec[k] as unknown[]).length} items` : Object.keys(rec[k] as object).length + " fields", lang) : formatScalar(rec[k], lang)}</td>
           ))}
          </tr>
         );
        })}
       </tbody>
      </table>
     </div>
    );
   }
   return <span className={styles.inspectorMuted}>{val.length} {fr ? "éléments" : "items"}</span>;
  }

  const entries = Object.entries(val as Record<string, unknown>).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return <span className={styles.inspectorMuted}>{fr ? "Vide" : "Empty"}</span>;
  return (
   <dl className={depth === 0 ? styles.inspectorGrid : styles.inspectorNestedGrid}>
    {entries.map(([k, v]) => (
     <div key={k} className={styles.inspectorRow}>
      <dt>{humanizeKey(k)}</dt>
      <dd>{depth < maxDepth ? renderValue(v, depth + 1) : formatScalar(typeof v === "object" && v !== null ? (Array.isArray(v) ? `${v.length} items` : Object.keys(v).length + " fields") : v, lang)}</dd>
     </div>
    ))}
   </dl>
  );
 };

 return (
  <div className={styles.inspector}>
   {title && <h3 className={styles.inspectorTitle}>{title}</h3>}
   {renderValue(data, 0)}
   {allowTechnicalToggle && (
    <details className={styles.inspectorTech}>
     <summary>{fr ? "Détails techniques (administrateur)" : "Technical details (administrator)"}</summary>
     <code className={styles.inspectorCode}>{JSON.stringify(data, null, 2)}</code>
    </details>
   )}
  </div>
 );
}

/**
 * Unified SearchFilterBar + PaginationBar for hospital worklists and operational tables.
 */
export function SearchFilterBar({
 query,
 onQueryChange,
 placeholder,
 filterValue,
 onFilterChange,
 filterOptions,
 filterLabel,
 totalCount,
 filteredCount,
 lang = "en",
 action,
}: {
 query: string;
 onQueryChange: (value: string) => void;
 placeholder?: string;
 filterValue?: string;
 onFilterChange?: (value: string) => void;
 filterOptions?: readonly { value: string; label: string }[];
 filterLabel?: string;
 totalCount?: number;
 filteredCount?: number;
 lang?: "en" | "fr";
 action?: ReactNode;
}) {
 const fr = lang === "fr";
 const searchId = useId();
 const selectId = useId();
 return (
  <div className={styles.searchBar} role="search">
   <div className={styles.searchInputWrap}>
    <Search size={18} aria-hidden="true" className={styles.searchIcon} />
    <label htmlFor={searchId} className="visually-hidden">
     {placeholder ?? (fr ? "Rechercher" : "Search")}
    </label>
    <input
     id={searchId}
     type="search"
     value={query}
     onChange={(e) => onQueryChange(e.target.value)}
     placeholder={placeholder ?? (fr ? "Rechercher par nom, identifiant ou statut…" : "Search by name, ID, or status…")}
     className={styles.searchInput}
    />
    {query && (
     <button
      type="button"
      className={styles.searchClear}
      aria-label={fr ? "Effacer la recherche" : "Clear search"}
      onClick={() => onQueryChange("")}
     >
      <X size={16} aria-hidden="true" />
     </button>
    )}
   </div>
   {filterOptions && onFilterChange && (
    <div className={styles.searchFilterWrap}>
     {filterLabel && (
      <label htmlFor={selectId} className="visually-hidden">
       {filterLabel}
      </label>
     )}
     <select
      id={selectId}
      value={filterValue ?? ""}
      onChange={(e) => onFilterChange(e.target.value)}
      className={styles.searchSelect}
      aria-label={filterLabel ?? (fr ? "Filtrer" : "Filter")}
     >
      {filterOptions.map((opt) => (
       <option key={opt.value} value={opt.value}>
        {opt.label}
       </option>
      ))}
     </select>
    </div>
   )}
   {typeof filteredCount === "number" && (
    <span className={styles.searchCount} role="status" aria-live="polite">
     {typeof totalCount === "number" && totalCount !== filteredCount
      ? fr
        ? `${filteredCount} sur ${totalCount}`
        : `${filteredCount} of ${totalCount}`
      : fr
       ? `${filteredCount} résultat(s)`
       : `${filteredCount} item(s)`}
    </span>
   )}
   {action && <div className={styles.searchAction}>{action}</div>}
  </div>
 );
}

export function PaginationBar({
 page,
 pageSize,
 total,
 onPageChange,
 lang = "en",
}: {
 page: number;
 pageSize: number;
 total: number;
 onPageChange: (nextPage: number) => void;
 lang?: "en" | "fr";
}) {
 const fr = lang === "fr";
 const totalPages = Math.max(1, Math.ceil(total / pageSize));
 if (total <= pageSize) return null;
 const start = (page - 1) * pageSize + 1;
 const end = Math.min(total, page * pageSize);
 return (
  <nav className={styles.pagination} aria-label={fr ? "Pagination de la liste" : "List pagination"}>
   <span className={styles.paginationMeta}>
    {fr ? `${start}–${end} sur ${total}` : `${start}–${end} of ${total}`}
   </span>
   <div className={styles.paginationButtons}>
    <button
     type="button"
     disabled={page <= 1}
     onClick={() => onPageChange(page - 1)}
     className={styles.pageBtn}
    >
     <ChevronLeft size={16} aria-hidden="true" />
     <span>{fr ? "Précédent" : "Previous"}</span>
    </button>
    <span className={styles.paginationPage}>
     {page} / {totalPages}
    </span>
    <button
     type="button"
     disabled={page >= totalPages}
     onClick={() => onPageChange(page + 1)}
     className={styles.pageBtn}
    >
     <span>{fr ? "Suivant" : "Next"}</span>
     <ChevronRight size={16} aria-hidden="true" />
    </button>
   </div>
  </nav>
 );
}

export function useFilteredPagination<T>(
 items: readonly T[],
 matcher: (item: T, normalizedQuery: string) => boolean,
 pageSize = 15,
) {
 const [query, setQuery] = useState("");
 const [page, setPage] = useState(1);

 const filtered = useMemo(() => {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter((item) => matcher(item, q));
 }, [items, query, matcher]);

 const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
 const safePage = Math.min(page, totalPages);

 useEffect(() => {
  if (page !== safePage) setPage(safePage);
 }, [page, safePage]);

 const pageItems = useMemo(
  () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
  [filtered, safePage, pageSize],
 );

 const onQueryChange = useCallback((next: string) => {
  setQuery(next);
  setPage(1);
 }, []);

 return {
  query,
  onQueryChange,
  page: safePage,
  setPage,
  pageSize,
  filtered,
  pageItems,
  total: items.length,
  filteredCount: filtered.length,
 };
}

/**
 * Non-destructive visibilitychange freshness hook & banner.
 * Replaces destructive document.addEventListener("visibilitychange") state wipes so clinicians
 * never lose unsaved assessments, forms, or selected rows when switching browser tabs.
 */
export function useSafeVisibilityRefresh({
 isDirty,
 onPassiveRefresh,
}: {
 isDirty: boolean;
 onPassiveRefresh: () => void;
}) {
 const [stale, setStale] = useState(false);

 useEffect(() => {
  const onVis = () => {
   if (document.visibilityState !== "visible") return;
   if (isDirty) {
    setStale(true);
   } else {
    onPassiveRefresh?.();
   }
  };
  document.addEventListener("visibilitychange", onVis);
  return () => document.removeEventListener("visibilitychange", onVis);
 }, [isDirty, onPassiveRefresh]);

 const refreshNow = useCallback(() => {
  setStale(false);
  onPassiveRefresh?.();
 }, [onPassiveRefresh]);

 const dismiss = useCallback(() => setStale(false), []);

 return { stale, refreshNow, dismiss };
}

export function RefreshNotice({
 visible,
 onRefresh,
 onDismiss,
 lang = "en",
}: {
 visible: boolean;
 onRefresh: () => void;
 onDismiss?: () => void;
 lang?: "en" | "fr";
}) {
 if (!visible) return null;
 const fr = lang === "fr";
 return (
  <div className={styles.refreshBanner} role="status" aria-live="polite">
   <span>
    {fr
     ? "De nouvelles données peuvent être disponibles. Vos saisies en cours sont conservées."
     : "New updates may be available in the background. Your in-progress edits are preserved."}
   </span>
   <div className={styles.refreshBannerActions}>
    <button type="button" onClick={onRefresh} className={styles.refreshBtn}>
     <RefreshCw size={16} aria-hidden="true" />
     <span>{fr ? "Actualiser" : "Refresh"}</span>
    </button>
    {onDismiss && (
     <button type="button" onClick={onDismiss} className={styles.refreshDismiss} aria-label={fr ? "Ignorer" : "Dismiss"}>
      <X size={16} aria-hidden="true" />
     </button>
    )}
   </div>
  </div>
 );
}

/**
 * Live facility StaffPicker backed by M24 HR active staff directory and M05 practitioner registry.
 * Never ships fictional staff names; fails transparently if directory endpoints are unavailable.
 */
export type StaffDirectoryEntry = {
 id: string;
 name: string;
 role: string;
 department: string;
 /** The id the person signs in with (token subject); null when they have no sign-in. `id` can be the HR record, which the clinical services do not know. */
 userRef?: string | null;
};

export const CLINICAL_STAFF_DIRECTORY: readonly StaffDirectoryEntry[] = [];

export function StaffPicker({
 id,
 label,
 value,
 onChange,
 roleFilter,
 placeholder,
 lang = "en",
 required,
 error,
 hint,
 accountOnly = false,
 nobodyHint,
}: {
 id?: string;
 label: string;
 value: string;
 onChange: (staffId: string, entry?: StaffDirectoryEntry) => void;
 roleFilter?: string;
 placeholder?: string;
 lang?: "en" | "fr";
 required?: boolean;
 error?: string | null;
 hint?: string;
 /**
  * The service compares this person with the signed-in account (who signs, who accepts, who may enter): the value is then the account
  * (userRef), never the HR record. Somebody without a sign-in account is listed but cannot be chosen, and the reason is said.
  */
 accountOnly?: boolean;
 /** Said when the staff list was read and nobody of the wanted job (roleFilter) has an account. Other colleagues can still be chosen. */
 nobodyHint?: string;
}) {
 const [noAccount, setNoAccount] = useState<string | null>(null);
 const autoId = useId();
 const listId = useId();
 const errId = useId();
 const hintId = useId();
 const inputId = id ?? autoId;
 const hrDir = useStaffDirectory();
 const m05Dir = useStaffNames();

 const directory = useMemo<StaffDirectoryEntry[]>(() => {
  const byId = new Map<string, StaffDirectoryEntry>();
  for (const e of hrDir.entries) {
   if (!e.id) continue;
   const ref = accountOnly && e.userRef ? e.userRef : e.id;
   byId.set(ref.toLowerCase(), {
    id: ref,
    name: e.displayName || e.id,
    role: e.role || "",
    department: e.department || "",
    userRef: e.userRef,
   });
  }
  for (const p of m05Dir.people) {
   const key = p.practitionerId.toLowerCase();
   if (!byId.has(key)) {
    byId.set(key, {
     id: p.practitionerId,
     name: p.displayName || p.practitionerId,
     role: lang === "fr" ? "Praticien" : "Practitioner",
     department: "",
     userRef: p.practitionerId,
    });
   }
  }
  return Array.from(byId.values());
 }, [hrDir.entries, m05Dir.people, lang, accountOnly]);

 // Somebody with an account always comes before a namesake without one: one person can stand in both lists while the HR record is not linked.
 const ordered = useMemo(
  () => (accountOnly ? [...directory.filter((s) => s.userRef), ...directory.filter((s) => !s.userRef)] : directory),
  [directory, accountOnly],
 );
 // roleFilter: one or more words, separated by "|" (job titles are written in English or French).
 const ofTheJob = useMemo(() => {
  if (!roleFilter) return ordered;
  const words = roleFilter.toLowerCase().split("|");
  return ordered.filter(
   (s) => (!accountOnly || s.userRef) && words.some((f) => s.role.toLowerCase().includes(f) || s.department.toLowerCase().includes(f)),
  );
 }, [ordered, roleFilter, accountOnly]);
 const options = ofTheJob.length > 0 ? ofTheJob : ordered;

 const selected = useMemo(
  () => directory.find((s) => s.id === value || s.name === value),
  [directory, value],
 );

 const loading = hrDir.phase === "loading" && m05Dir.state === "loading";
 const unavailable = hrDir.phase === "failed" && m05Dir.state === "unavailable" && directory.length === 0;
 const statusHint = loading
  ? (lang === "fr" ? "Chargement de l’annuaire du personnel…" : "Loading facility staff directory…")
  : unavailable
   ? (lang === "fr" ? "Annuaire du personnel indisponible — saisissez un identifiant autorisé." : "Staff directory unavailable — enter an authorized staff ID.")
   : nobodyHint && !value && hrDir.phase === "ready" && m05Dir.state !== "loading" && ofTheJob.length === 0
    ? nobodyHint
    : hint;
 const problem = noAccount && !value
  ? (lang === "fr" ? `${noAccount} n’a pas de compte de connexion et ne peut pas être choisi(e).` : `${noAccount} has no sign-in account and cannot be chosen.`)
  : error;
 const describedBy = [problem ? errId : null, statusHint ? hintId : null].filter(Boolean).join(" ") || undefined;

 return (
  <div className="field">
   <label htmlFor={inputId} data-required-marker="managed">{label}{required ? <span className="form-required" aria-hidden="true"> *</span> : null}</label>
   <input
    id={inputId}
    list={listId}
    required={required}
    aria-invalid={problem ? true : undefined}
    aria-describedby={describedBy}
    value={selected ? (selected.role ? `${selected.name} (${selected.role})` : selected.name) : value}
    placeholder={placeholder ?? (lang === "fr" ? "Sélectionner un clinicien…" : "Search staff by name or role…")}
    onChange={(e) => {
     const raw = e.target.value;
     const match = ordered.find(
      (s) =>
       `${s.name} (${s.role})` === raw ||
       s.name.toLowerCase() === raw.toLowerCase() ||
       s.id.toLowerCase() === raw.toLowerCase(),
     );
     const refused = accountOnly && match && !match.userRef;
     setNoAccount(refused ? match.name : null);
     if (refused) onChange("");
     else if (match) onChange(match.id, match);
     else onChange(raw);
    }}
   />
   {statusHint && <small id={hintId} className="text-helper">{statusHint}</small>}
   {problem && <small id={errId} role="alert" className="field-error">{problem}</small>}
   <datalist id={listId}>
    {options.map((s) => (
     <option key={s.id} value={s.role ? `${s.name} (${s.role})` : s.name}>
      {accountOnly && !s.userRef ? (lang === "fr" ? "Pas de compte de connexion" : "No sign-in account") : departmentName(s.department, lang === "fr" ? "fr" : "en")}
     </option>
    ))}
   </datalist>
  </div>
 );
}
