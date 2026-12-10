/** Emergency mode data: is a major incident active right now? Polled by every staff device. */
import { api } from '../api/client';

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

export async function getEmergencyStatus(): Promise<EmergencyIncident | null> {
  return (await api.get<{ data: EmergencyIncident | null }>('/emergency/status')).data;
}
