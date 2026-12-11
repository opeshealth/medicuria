/**
 * Theatre nursing during an operation (M14-S04 anaesthetic record, M14-S05 intra-operative counts), the same calls the web makes
 * (apps/web/components/surgery-and-theatre/M14Workbench.tsx). Server: services/operations-core/.../M14Api.java, M14Service.recordAnaesthesia / recordIntraop.
 *
 *  GET  operations/M14/cases/{id}               (m14:read)        includes anaesthesia[] and intraop[] rows
 *  GET  operations/M14/config                   (m14:read)        MONITORING_FIELD and COUNT_ITEM codes approved by the facility
 *  POST operations/M14/cases/{id}/anaesthesia   (m14:anaesthesia) {commandId, entryKind ASSESSMENT|RECORD, fieldCode, value (<=500), observedAt ISO, correctsEntryId?}
 *  POST operations/M14/cases/{id}/intraop       (m14:intraop)     {commandId, eventKind COUNT, itemCode, countBefore, countAfter, note (required when they differ)}
 * Every command carries a commandId (idempotency key); a retry of the same content reuses it.
 */
import { mx, seg } from '../medicuria/gateway';
import type { Details } from '../theatre/api';

export type AnaesEntry = { entryId: string; entryKind: string; fieldCode: string; value: string; observedAt: string; clinicianId: string; correctsEntryId: string | null };
export type IntraopEvent = {
  eventId: string; eventKind: string; staffId: string | null; itemCode: string | null; value: string | null; note: string | null;
  countBefore: number | null; countAfter: number | null; recordedAt: string;
};
export type PeriopDetails = Details & { anaesthesia: AnaesEntry[]; intraop: IntraopEvent[] };

const BASE = 'operations/M14';

export const getPeriopCase = (id: string) => mx.get<PeriopDetails>('operations', `${BASE}/cases/${seg(id)}`);

export const recordAnaesthesia = (id: string, b: { entryKind: 'ASSESSMENT' | 'RECORD'; fieldCode: string; value: string; observedAt: string; correctsEntryId?: string }, commandId: string) =>
  mx.command<{ entryId: string }>('operations', 'POST', `${BASE}/cases/${seg(id)}/anaesthesia`, { ...b, commandId }, commandId);

export const recordCount = (id: string, b: { itemCode: string; countBefore: number; countAfter: number; note?: string }, commandId: string) =>
  mx.command<{ eventId: string }>('operations', 'POST', `${BASE}/cases/${seg(id)}/intraop`, { ...b, eventKind: 'COUNT', commandId }, commandId);

/** Latest count per item (rows arrive ordered by recordedAt). */
export const latestCounts = (events: IntraopEvent[]) => {
  const m = new Map<string, IntraopEvent>();
  for (const e of events) if (e.eventKind === 'COUNT' && e.itemCode) m.set(e.itemCode, e);
  return m;
};
