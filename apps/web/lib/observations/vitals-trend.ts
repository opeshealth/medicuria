export type TrendRow = { observedAt: string; value: number; code?: string; unit?: string };
export const DEFAULT_GEOMETRY = { width: 640, height: 220, pad: 28 };
export function filterByTimeRange<T extends { observedAt?: string }>(rows: T[], hours: number): T[] {
  if (!hours || !Number.isFinite(hours)) return rows;
  const cutoff = Date.now() - hours * 3600_000;
  return rows.filter(r => !r.observedAt || new Date(r.observedAt).getTime() >= cutoff);
}
export function buildTrend(rows: TrendRow[]) { return { points: rows || [], min: 0, max: 100 }; }
export function layout(trend: { points: TrendRow[] }, geom = DEFAULT_GEOMETRY) { return { ...geom, coords: [] as Array<{ x: number; y: number; row: TrendRow }> }; }
