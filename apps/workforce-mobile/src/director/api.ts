/**
 * Director dashboard reads (read-only, facility aggregates only, never a patient identifier).
 * - clinical-core StatisticsHttpHandler: GET /api/v1/clinical/statistics/{area}?from&to&zone (statistics:read), areas inpatient, triage.
 * - operations-core OperationsStatisticsApi: GET /api/v1/operations/statistics/{area}?from&to&zone (ops:statistics_read), areas surgery, finance.
 * Both answer the statistics contract v1 shape below (StatResult.toMap). Each area is read on its own so one refusal does not hide the others.
 */
import { mx, seg, type Service } from '../medicuria/gateway';

export type StatIndicator = { key: string; en: string; fr: string; unit: string; counts: string };
export type StatRow = { indicator: string; breakdown: Record<string, string>; value: string | null; numerator: string | null; denominator: string | null; status: string };
export type StatReport = { area: string; from: string; to: string; zone: string; cutoff: string; indicators: StatIndicator[]; rows: StatRow[] };

export type AreaSpec = { service: Service; area: string; keys: string[] };
export const DIRECTOR_AREAS: AreaSpec[] = [
  { service: 'clinical', area: 'inpatient', keys: ['inpatient.bed_occupancy_rate', 'inpatient.current_inpatients', 'inpatient.beds_in_service', 'inpatient.admissions'] },
  { service: 'clinical', area: 'triage', keys: ['triage.emergency_registrations', 'triage.waiting_for_clinician_now', 'triage.emergency_visits_admitted'] },
  { service: 'operations', area: 'surgery', keys: ['surgery.cases_completed', 'surgery.theatre_minutes_used', 'surgery.theatre_minutes_booked', 'surgery.cases_cancelled'] },
  { service: 'operations', area: 'finance', keys: ['finance.collected_amount', 'finance.payments_confirmed', 'finance.refunded_amount'] },
];

/** Today as a local date in the device's IANA time zone (the hospital's phones run on hospital time). Call outside render. */
export function todayPeriod(): { day: string; zone: string } {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return { day, zone };
}

export function readArea(spec: AreaSpec, day: string, zone: string): Promise<StatReport> {
  return mx.get<StatReport>(spec.service, `${spec.service}/statistics/${seg(spec.area)}`, { from: day, to: day, zone });
}

/** Total rows only: no breakdown, or a breakdown that names just the currency (amounts). */
export function totals(r: StatReport, keys: string[]): { ind: StatIndicator; row: StatRow }[] {
  const out: { ind: StatIndicator; row: StatRow }[] = [];
  for (const k of keys) {
    const ind = r.indicators.find((i) => i.key === k);
    if (!ind) continue;
    for (const row of r.rows) {
      const b = Object.keys(row.breakdown);
      if (row.indicator === k && (b.length === 0 || (b.length === 1 && b[0] === 'currency'))) out.push({ ind, row });
    }
  }
  return out;
}
