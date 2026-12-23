/**
 * Patients reception registered who wait for triage and have no triage case yet. The triage queue lists cases only, so without these rows such a
 * patient is in no nurse's list. The same rules as the web (apps/web/lib/triage/waiting-arrivals.mjs): the service decides who is listed and who
 * may open a case.
 */
import { ApiError } from '../api/client';
import { mx, seg } from '../medicuria/gateway';

type Row = Record<string, unknown>;
export type Waiting = { arrivalId: string; caseId: string; patientId: string; arrivedAt: string; stage: 'ARRIVED'; revision: 0; visitReason: string | null; emergency: false };
type CaseRow = { caseId?: unknown; patientId?: unknown; stage?: unknown; arrivedAt?: unknown; updatedAt?: unknown };

const U = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const id = (v: unknown): string => (typeof v === 'string' && U.test(v.toLowerCase()) ? v.toLowerCase() : '');
const words = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
/** The case takes the arrival's own id, so two presses or two nurses name the same case and the service keeps one. The command id is always the same too. */
export const commandIdOf = (arrivalId: string) => `${arrivalId.slice(0, 14)}8${arrivalId.slice(15)}`;

/** What the patient said when booking or registering; a yes or no alone says nothing without its question. */
function saidAt(a: Row, fr: boolean): string | null {
  const booked = words(a.bookingReason);
  if (booked) return booked;
  for (const x of Array.isArray(a.answers) ? (a.answers as Row[]) : []) {
    const value = words(x?.value);
    if (value && value !== 'YES' && value !== 'NO') return words(fr ? x.valueFr : x.valueEn) ?? words(x.valueEn) ?? value;
  }
  return null;
}
/** An emergency may be taken in first and registered at the desk later: a case this much older is still the same coming. */
const SAME_COMING_MS = 12 * 3_600_000;
/** A case left open from an earlier visit is not this arrival's: its readings would be taken for today's. */
function sameComing(c: CaseRow, w: Pick<Waiting, 'caseId' | 'arrivedAt'>): boolean {
  if (id(c.caseId) === w.caseId) return true;
  const last = Math.max(...[c.arrivedAt, c.updatedAt].map((x) => Date.parse(String(x))).filter(Number.isFinite)), at = Date.parse(w.arrivedAt);
  return !Number.isFinite(last) || !Number.isFinite(at) || last >= at - SAME_COMING_MS;
}
/** Today's arrivals waiting for triage, longest wait first, one line per patient, without those `cases` already shows. */
export async function waitingArrivals(cases: CaseRow[], fr = false): Promise<Waiting[]> {
  const body = await mx.get<{ arrivals?: Row[] }>('clinical', 'triage/consultation-arrivals').catch((e: unknown) => {
    // A job that may not read the arrivals keeps its queue; any other failure is shown, so that nobody is missing without a word.
    if (e instanceof ApiError && (e.status === 403 || e.status === 404)) return { arrivals: [] };
    throw e;
  });
  const seen = new Set<string>();
  return (body.arrivals ?? []).flatMap((a): Waiting[] => {
    // An older service has no awaitingTriage: its stored admission is the best it says.
    const waits = typeof a.awaitingTriage === 'boolean' ? a.awaitingTriage : a.state === 'REGISTERED' && a.admission === 'AWAITING_TRIAGE' && !a.queueState;
    const arrivalId = id(a.arrivalId), patientId = id(a.patientId), arrivedAt = String(a.recordedAt ?? '');
    return waits && arrivalId && patientId && Number.isFinite(Date.parse(arrivedAt))
      ? [{ arrivalId, caseId: arrivalId, patientId, arrivedAt, stage: 'ARRIVED', revision: 0, visitReason: saidAt(a, fr), emergency: false }] : [];
  }).filter((w) => !cases.some((c) => id(c.patientId) === w.patientId && sameComing(c, w)))
    .sort((x, y) => Date.parse(x.arrivedAt) - Date.parse(y.arrivedAt)).filter((w) => !seen.has(w.patientId) && !!seen.add(w.patientId));
}

const OPEN = ['ARRIVED', 'WAITING', 'CALLED', 'ASSESSING'];
async function openCaseOf(w: Pick<Waiting, 'caseId' | 'patientId' | 'arrivedAt'>): Promise<string | null> {
  const { items } = await mx.get<{ items?: CaseRow[] }>('clinical', 'triage/facility-queue', { view: 'FACILITY_QUEUE' });
  return id((items ?? []).find((c) => id(c.patientId) === w.patientId && OPEN.includes(String(c.stage)) && sameComing(c, w))?.caseId) || null;
}
/** The nurse starts: opens the patient's triage case, or finds the one a colleague or a lost answer already opened. Returns the case id. */
export async function openArrival(w: Pick<Waiting, 'arrivalId' | 'caseId' | 'patientId' | 'arrivedAt'>): Promise<string> {
  const before = await openCaseOf(w);
  if (before) return before;
  const commandId = commandIdOf(w.arrivalId);
  try {
    await mx.command('clinical', 'POST', `triage/patients/${seg(w.patientId)}/cases/${seg(w.caseId)}/intake`, { commandId, expectedRevision: 0 }, commandId);
    return w.caseId;
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) throw e;
    const after = await openCaseOf(w).catch(() => null);
    if (after) return after;
    throw e;
  }
}
