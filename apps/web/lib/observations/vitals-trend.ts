/**
 * M06 vitals trend model. Pure and dependency-free so it can be tested without React.
 *
 * Safety rules (deliberate):
 *  - only VERIFIED measurements are plotted; every other status stays in the source table;
 *  - only plain decimal numbers are plotted; text and categorical values are never coerced;
 *  - a series with more than one unit is NOT plotted (no unit conversion is ever attempted here);
 *  - no reference range, threshold, colour banding or "abnormal" mark is drawn: the chart shows what was recorded and nothing else.
 */
export type TrendRow = { id: string; code: string; value: string; unit: string; measuredAt: string; status: string };
export type TrendPoint = { id: string; t: number; v: number; measuredAt: string };
export type Trend =
  | { kind: "ok"; unit: string; points: TrendPoint[]; min: number; max: number; excluded: number }
  | { kind: "none"; reason: "no_numeric_verified" | "mixed_units"; excluded: number };

const NUMBER = /^-?(0|[1-9][0-9]{0,14})(\.[0-9]{1,12})?$/;

/** Builds the points of a trend from verified numbers only and counts what is left out. Values in different units give no trend. */
export function buildTrend(rows: readonly TrendRow[]): Trend {
  const points: TrendPoint[] = [];
  const units = new Set<string>();
  for (const r of rows) {
    if (r.status !== "VERIFIED" || !NUMBER.test(r.value)) continue;
    const t = Date.parse(r.measuredAt);
    const v = Number(r.value);
    if (!Number.isFinite(t) || !Number.isFinite(v)) continue;
    points.push({ id: r.id, t, v, measuredAt: r.measuredAt });
    units.add(r.unit);
  }
  const excluded = rows.length - points.length;
  if (points.length === 0) return { kind: "none", reason: "no_numeric_verified", excluded };
  if (units.size > 1) return { kind: "none", reason: "mixed_units", excluded };
  points.sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  let min = points[0].v, max = points[0].v;
  for (const p of points) { if (p.v < min) min = p.v; if (p.v > max) max = p.v; }
  return { kind: "ok", unit: [...units][0], points, min, max, excluded };
}

/**
 * Inclusive measurement-time window over rows already loaded. Bounds are UTC instants or null; this never fetches and never computes clinical gaps.
 * An unparseable bound or from > to is "invalid" and returns no rows, so a typing error can never look like a complete series.
 */
export function filterByTimeRange<T extends { measuredAt: string }>(rows: readonly T[], from: string | null, to: string | null): { rows: T[]; invalid: boolean } {
  const lo = from ? Date.parse(from) : -Infinity, hi = to ? Date.parse(to) : Infinity;
  if (Number.isNaN(lo) || Number.isNaN(hi) || lo > hi) return { rows: [], invalid: true };
  return { rows: rows.filter((r) => { const t = Date.parse(r.measuredAt); return Number.isFinite(t) && t >= lo && t <= hi; }), invalid: false };
}

export type Geometry = { width: number; height: number; padLeft: number; padRight: number; padTop: number; padBottom: number };
export const DEFAULT_GEOMETRY: Geometry = { width: 640, height: 240, padLeft: 56, padRight: 16, padTop: 16, padBottom: 40 };

/** Screen coordinates for the points of an "ok" trend. A flat series is centred vertically; a single point horizontally. */
export function layout(trend: Extract<Trend, { kind: "ok" }>, g: Geometry = DEFAULT_GEOMETRY): { x: number; y: number; id: string }[] {
  const w = g.width - g.padLeft - g.padRight, h = g.height - g.padTop - g.padBottom;
  const t0 = trend.points[0].t, t1 = trend.points[trend.points.length - 1].t;
  const span = trend.max - trend.min;
  return trend.points.map((p) => ({
    id: p.id,
    x: g.padLeft + (t1 === t0 ? w / 2 : ((p.t - t0) / (t1 - t0)) * w),
    y: g.padTop + (span === 0 ? h / 2 : h - ((p.v - trend.min) / span) * h),
  }));
}
