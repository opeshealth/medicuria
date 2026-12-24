/**
 * Transport and ambulances (M25, operations-core) beyond the generic TRIP item steps (src/stores/ops.ts):
 * GET operations/integrations/M25/available-vehicles (OperationsIntegrationService.availableVehicles, m25:read),
 * GET operations/M25/transport/board -> {gpsProvider, trips, vehicles} (TransportBoardService.activeTrips, m25:read, limit 1..100),
 * POST operations/M25/transport/trips/{id}/dispatch-response {accept, reason} (TransportService.respondToDispatch, m25:respond;
 * only the assigned driver of a DISPATCHED trip; a decline needs a 5-200 character reason).
 */
import { mx, seg } from '../medicuria/gateway';
import { fold } from '../drawn/wire/util';

const O = 'operations';
export type Vehicle = { vehicle_id: string; plate: string | null; vehicle_type: string | null; version: number };
export type BoardRow = {
  trip_id: string; status: string; version: number; title: string | null; priority: string | null; vehicle_ref: string | null; driver_ref: string | null;
  origin_ref: string | null; destination_ref: string | null; transfer_kind: string | null; assigned_at: string | null; driver_response: string | null;
};
export const availableVehicles = () => mx.get<Vehicle[]>(O, `${O}/integrations/M25/available-vehicles`, { limit: 50 });
export const board = () => mx.get<{ gpsProvider: string; trips: BoardRow[] }>(O, `${O}/M25/transport/board`, { limit: 100 });
export const respond = (tripId: string, accept: boolean, reason: string | null, key: string) =>
  mx.command<{ responseId: string; decision: string }>(O, 'POST', `${O}/M25/transport/trips/${seg(tripId)}/dispatch-response`, { accept, reason }, key);

/** GET hr/staff-directory: `userRef` is the account the service compares with the driver who answers the trip. */
export type Driver = { id: string; userRef?: string | null; displayName: string; role?: string | null; department?: string | null };
export const driverDirectory = async () => (await mx.get<{ items?: Driver[] }>('hr', 'hr/staff-directory')).items ?? [];
/** People who can sign in and whose name holds what was typed (two letters at least), eight at most. */
export const driverMatches = (all: Driver[], text: string): Driver[] => { const q = fold(text.trim()); return q.length < 2 ? [] : all.filter((p) => p.userRef && fold(p.displayName).includes(q)).slice(0, 8); };
