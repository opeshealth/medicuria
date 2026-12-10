/** Emergency mode data: is a major incident active right now? Polled by every staff device. */
import { notYet } from '../medicuria/gateway';

export type EmergencyIncident = {
  id: number | string;
  reference: string;
  name: string;
  type_label: string;
  expected_casualties: number;
  location: string | null;
  declared_at: string;
  declared_by?: string | null;
};

/**
 * Medicuria has no mass-casualty status service yet. This rejects (the monitor treats a failed poll as
 * "keep what we know") rather than claiming there is no active emergency.
 */
export async function getEmergencyStatus(): Promise<EmergencyIncident | null> {
  return notYet('emergency (mass-casualty) status');
}
