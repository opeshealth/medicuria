import { mx, seg } from '../medicuria/gateway';

/**
 * Bed board from Medicuria clinical-core (needs bed:read): GET clinical/wards/occupancy, then GET clinical/wards/{wardId}/beds per ward.
 * Replaces g8 getWards(), which ended in notYet(). Bed rows carry ids only; the screen reads the names (names.ts).
 */
export interface BoardBed { id: string; label: string; status: 'occupied' | 'free' | 'cleaning' | 'out_of_service'; patientId: string | null }
export interface BoardWard { id: string; name: string; code?: string | null; counts: Record<string, number>; beds: BoardBed[] }

type MxWard = { wardId: string; ward: string; name: string | null };
type MxBed = { bedId: string; bed: string; status: string; encounterId: string | null; patientId: string | null };

function bedState(b: MxBed): BoardBed['status'] {
  if (b.encounterId || b.patientId) return 'occupied';
  const s = (b.status ?? '').toUpperCase();
  if (s === 'IN_SERVICE' || s === 'AVAILABLE' || s === 'FREE') return 'free';
  if (s.includes('CLEAN')) return 'cleaning';
  return 'out_of_service';
}

export async function getWardBoard(): Promise<BoardWard[]> {
  const { wards } = await mx.get<{ wards: MxWard[] }>('clinical', 'clinical/wards/occupancy');
  return Promise.all((wards ?? []).map(async (w): Promise<BoardWard> => {
    const { beds } = await mx.get<{ beds: MxBed[] }>('clinical', `clinical/wards/${seg(w.wardId)}/beds`);
    const list = (beds ?? []).map((b): BoardBed => ({ id: b.bedId, label: b.bed, status: bedState(b), patientId: b.patientId?.toLowerCase() ?? null }));
    const counts: Record<string, number> = {};
    for (const b of list) counts[b.status] = (counts[b.status] ?? 0) + 1;
    return { id: w.wardId, name: w.name ?? w.ward, code: w.name ? w.ward : null, counts, beds: list };
  }));
}
