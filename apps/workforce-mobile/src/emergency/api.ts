/**
 * Emergency status (operations-core M29, EmergencyStatusApi): normal, major-incident alert or mass casualty. Every staff device polls it
 * (EmergencyMonitor); declaring, changing and standing down need m29:emergency_declare and keep a reason in the permanent history.
 */
import { mx } from '../medicuria/gateway';

const B = 'operations/M29/emergency-status';

export type EmergencyLevel = 'NORMAL' | 'ALERT' | 'MASS_CASUALTY';
export type EmergencyKind = 'ROAD_TRAFFIC' | 'FIRE' | 'BUILDING_COLLAPSE' | 'VIOLENCE' | 'OUTBREAK' | 'CHEMICAL' | 'FLOOD' | 'OTHER';
export const LEVELS: EmergencyLevel[] = ['NORMAL', 'ALERT', 'MASS_CASUALTY'];
export const KINDS: EmergencyKind[] = ['ROAD_TRAFFIC', 'FIRE', 'BUILDING_COLLAPSE', 'VIOLENCE', 'OUTBREAK', 'CHEMICAL', 'FLOOD', 'OTHER'];

export type EmergencyState = {
  level: EmergencyLevel; kind?: EmergencyKind; incident?: string; location?: string; expectedCasualties?: number | null;
  changedAt?: string; changedBy?: string; version: number; canDeclare: boolean;
};
export type EmergencyChange = EmergencyState & { reason: string; actorId: string; recordedAt: string };

export const LEVEL_TEXT: Record<'en' | 'fr', Record<EmergencyLevel, string>> = {
  en: { NORMAL: 'Normal', ALERT: 'Major incident alert', MASS_CASUALTY: 'Mass casualty declared' },
  fr: { NORMAL: 'Normal', ALERT: 'Alerte incident majeur', MASS_CASUALTY: 'Afflux massif de victimes' },
};
export const KIND_TEXT: Record<'en' | 'fr', Record<EmergencyKind, string>> = {
  en: { ROAD_TRAFFIC: 'Road traffic accident', FIRE: 'Fire', BUILDING_COLLAPSE: 'Building collapse', VIOLENCE: 'Violence', OUTBREAK: 'Outbreak', CHEMICAL: 'Chemical', FLOOD: 'Flood', OTHER: 'Other' },
  fr: { ROAD_TRAFFIC: 'Accident de la route', FIRE: 'Incendie', BUILDING_COLLAPSE: 'Effondrement', VIOLENCE: 'Violence', OUTBREAK: 'Épidémie', CHEMICAL: 'Chimique', FLOOD: 'Inondation', OTHER: 'Autre' },
};

export const statusGet = () => mx.get<EmergencyState>('operations', B);
export const statusHistory = () => mx.get<{ changes: EmergencyChange[] }>('operations', `${B}/history`);
export const statusChange = (body: { level: EmergencyLevel; kind?: EmergencyKind; incident?: string; location?: string; expectedCasualties?: number | null; expectedVersion: number; reason: string }, commandId: string) =>
  mx.command<EmergencyState>('operations', 'POST', B, { ...body, commandId }, commandId);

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

/** The active incident for the full-screen alarm, or null when the hospital is on normal status. The version identifies the declaration. */
export async function getEmergencyStatus(lang: 'en' | 'fr' = 'en'): Promise<EmergencyIncident | null> {
  const s = await statusGet();
  if (s.level === 'NORMAL') return null;
  return {
    id: s.version,
    reference: `${s.level}-${s.version}`,
    name: s.incident || LEVEL_TEXT[lang][s.level],
    type_label: `${LEVEL_TEXT[lang][s.level]}${s.kind ? ` · ${KIND_TEXT[lang][s.kind]}` : ''}`,
    expected_casualties: s.expectedCasualties ?? 0,
    location: s.location || null,
    declared_at: s.changedAt ?? new Date().toISOString(),
    declared_by: s.changedBy ?? null,
  };
}
