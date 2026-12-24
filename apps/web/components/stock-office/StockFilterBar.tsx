"use client";
/**
 * The drawn filter selects (Category, Store, Department, Supplier, From, To) of the stock office lists, live on the rows the service
 * returns. A filter no row can answer stays disabled with the honest "not available yet" title. Round 3, 2026-12-19.
 */
import {DateInput} from "../ui/DateInput";
import {useEffect,useMemo,useState} from "react";
import {call} from "../../lib/facility-configuration/api";
import {drawnCss as css,type Lang} from "../drawn-work/DrawnWork";
import {applyFilters,datesAvailable,filterKind,filterOptions,optionLabel,toBinStores,type BinStores,type FilterKind,type FilterRow} from "./stock-filters";

let binCache: Promise<BinStores> | null = null;
function loadBins(): Promise<BinStores> {
 binCache ??= call<unknown>("M22/stores/office/bin-stores").then(toBinStores, () => { binCache = null; return {}; });
 return binCache;
}

/** Filters made from the columns of a list. They work on the rows already read, and the page says so when there are more. */
export function useStockFilters<T extends FilterRow>({labels, enLabels, rows, lang, partial, onChange}:
 {labels: string[]; enLabels: string[]; rows: T[]; lang: Lang; partial: string; onChange?: () => void}) {
 const kinds = useMemo(() => enLabels.map(filterKind), [enLabels]);
 const [chosen, setChosen] = useState<Partial<Record<FilterKind, string>>>({});
 const [bins, setBins] = useState<BinStores>({});
 const needsBins = kinds.includes("store");
 useEffect(() => { if (needsBins) void loadBins().then(setBins); }, [needsBins]);
 const shown = useMemo(() => applyFilters(rows, chosen, bins), [rows, chosen, bins]);
 const all = lang === "fr" ? "Tout" : "All";
 const set = (k: FilterKind, v: string) => { setChosen(c => ({...c, [k]: v})); onChange?.(); };
 const controls = labels.map((label, i) => {
  const k = kinds[i];
  if (k === "from" || k === "to") {
   const ok = datesAvailable(rows);
   return <label key={label + i} className={css.filter}>{label}<DateInput className={css.select} type="date" disabled={!ok} title={ok ? undefined : partial}
    value={chosen[k] ?? ""} onChange={e => set(k, e.target.value)}/></label>;
  }
  const opts = k ? filterOptions(k, rows, bins) : [];
  const ok = !!k && opts.length > 0;
  return <label key={label + i} className={css.filter}>{label}<select className={css.select} disabled={!ok} title={ok ? undefined : partial}
   value={k ? chosen[k] ?? "" : ""} onChange={e => k && set(k, e.target.value)}><option value="">{all}</option>
   {opts.map(o => <option key={o} value={o}>{optionLabel(o, lang)}</option>)}</select></label>;
 });
 return {controls, shown};
}
