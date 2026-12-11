/**
 * M04 bed board and moving a patient (clinical-core org.medicuria.facility.BedOccupancyHttpHandler / BedOccupancyJdbc).
 *   GET  clinical/wards/occupancy                  bed:read   {wards:[{wardId,ward,name,bedsInService,occupied,free,...}]}
 *   GET  clinical/wards/{wardId}/beds              bed:read   {ward,beds:[{bedId,bed,status,revision,assignmentId,encounterId,patientId,assignedAt}]}
 *   GET  clinical/encounters/{id}/bed              bed:read   current placement {assignmentId,bedId,patientId,assignedAt,ward,bed}
 *   POST clinical/encounters/{id}/bed-transfer     bed:assign {commandId,toBedId,reason: TRANSFERRED|BED_CHANGE}
 * The move is one step on the server (no request/accept). Bed exclusivity, ward privilege, consent and encounter checks are the service's.
 */
import { idempotencyKey, mx, seg } from '../medicuria/gateway';

export interface WardSummary { wardId: string; ward: string; name: string; bedsInService: number; bedsOutOfService: number; occupied: number; free: number }
export interface Bed { bedId: string; bed: string; status: string; revision: number; assignmentId: string | null; encounterId: string | null; patientId: string | null; assignedAt: string | null }
export interface Placement { assignmentId: string; bedId: string; patientId: string; assignedAt: string; ward: string; bed: string }
export const MOVE_REASONS = ['BED_CHANGE', 'TRANSFERRED'] as const;

export async function wards(): Promise<WardSummary[]> { return (await mx.get<{ wards?: WardSummary[] }>('clinical', 'clinical/wards/occupancy')).wards ?? []; }
export async function beds(wardId: string): Promise<Bed[]> { return (await mx.get<{ beds?: Bed[] }>('clinical', `clinical/wards/${seg(wardId)}/beds`)).beds ?? []; }
export const freeBed = (b: Bed) => b.status === 'IN_SERVICE' && !b.assignmentId;
export function placement(encounterId: string): Promise<Placement> { return mx.get<Placement>('clinical', `clinical/encounters/${seg(encounterId)}/bed`); }
export function moveToBed(encounterId: string, toBedId: string, reason: typeof MOVE_REASONS[number], commandId = idempotencyKey()) {
  return mx.command<{ assignmentId: string; bedId: string; replay: boolean }>('clinical', 'POST', `clinical/encounters/${seg(encounterId)}/bed-transfer`, { commandId, toBedId, reason }, commandId);
}
