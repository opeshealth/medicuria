/**
 * The service closes a visit only when a doctor is responsible for it, and starting from the queue does not name one. The doctor who signs the
 * discharge takes the visit first. Somebody already responsible stays (the service answers with a conflict, which is fine here).
 */
import { ApiError } from '../api/client';
import { encounterCommand, summary } from '../doctor/consultEncounter';

export async function takeCharge(patientId: string, encounterId: string, doctorId: string): Promise<void> {
  const visit = await summary(patientId, encounterId);
  if (visit.stage !== 'ACTIVE' || !doctorId) return;
  try { await encounterCommand(patientId, encounterId, visit.revision, 'encounter.assign_clinician', { clinicianId: doctorId.toLowerCase() }); } catch (e) {
    if (!(e instanceof ApiError) || ![403, 409, 422].includes(e.status)) throw e;
  }
}
