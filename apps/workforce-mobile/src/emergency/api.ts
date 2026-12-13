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

// ---------------------------------------------------------------- mass-casualty board (operations-core CasualtyBoard, V504)

const C = 'operations/M29/casualties';
export type TriageTag = 'IMMEDIATE' | 'DELAYED' | 'MINIMAL' | 'EXPECTANT' | 'DEAD';
/** Male or female (operations-core V510). A casualty whose sex is not yet known has none (null): "not recorded" is not a sex. */
export type Sex = 'MALE' | 'FEMALE';
export type Disposition = 'IN_DEPARTMENT' | 'THEATRE' | 'WARD' | 'INTENSIVE_CARE' | 'TRANSFERRED' | 'DISCHARGED' | 'DIED';
export const TAGS: TriageTag[] = ['IMMEDIATE', 'DELAYED', 'MINIMAL', 'EXPECTANT', 'DEAD'];
export const SEXES: Sex[] = ['MALE', 'FEMALE'];
export const DISPOSITIONS: Disposition[] = ['IN_DEPARTMENT', 'THEATRE', 'WARD', 'INTENSIVE_CARE', 'TRANSFERRED', 'DISCHARGED', 'DIED'];
export type Casualty = {
  casualtyId: string; incidentVersion: number; tagNumber: number; tag: string; triageTag: TriageTag; sex: Sex | null; estimatedAge: number | null;
  description: string | null; patientId: string | null; disposition: Disposition; dispositionDetail: string | null; version: number;
  registeredAt: string; updatedAt: string;
};
export type CasualtyBoardView = {
  activeIncident: number; incidentVersion: number; casualties: Casualty[]; byTriageTag: Record<TriageTag, number>;
  byDisposition: Record<Disposition, number>; canRecord: boolean;
};
export const TAG_TEXT: Record<'en' | 'fr', Record<TriageTag, string>> = {
  en: { IMMEDIATE: 'Immediate (red)', DELAYED: 'Delayed (yellow)', MINIMAL: 'Minor (green)', EXPECTANT: 'Expectant (blue)', DEAD: 'Dead (black)' },
  fr: { IMMEDIATE: 'Immédiat (rouge)', DELAYED: 'Différé (jaune)', MINIMAL: 'Léger (vert)', EXPECTANT: 'Dépassé (bleu)', DEAD: 'Décédé (noir)' },
};
export const SEX_TEXT: Record<'en' | 'fr', Record<Sex, string>> = {
  en: { MALE: 'Male', FEMALE: 'Female' }, fr: { MALE: 'Homme', FEMALE: 'Femme' },
};
/** Shown when no sex is recorded yet; display text only, never an option. */
export const SEX_NOT_RECORDED: Record<'en' | 'fr', string> = { en: 'Sex not recorded', fr: 'Sexe non renseigné' };
export const sexText = (sex: Sex | null | undefined, lang: 'en' | 'fr') => (sex && SEX_TEXT[lang][sex]) || SEX_NOT_RECORDED[lang];
export const DISPOSITION_TEXT: Record<'en' | 'fr', Record<Disposition, string>> = {
  en: { IN_DEPARTMENT: 'In emergency', THEATRE: 'Theatre', WARD: 'Ward', INTENSIVE_CARE: 'Intensive care', TRANSFERRED: 'Transferred', DISCHARGED: 'Discharged', DIED: 'Died' },
  fr: { IN_DEPARTMENT: 'Aux urgences', THEATRE: 'Bloc', WARD: 'Service', INTENSIVE_CARE: 'Réanimation', TRANSFERRED: 'Transféré', DISCHARGED: 'Sorti', DIED: 'Décédé' },
};

export const casualtyBoard = (incident?: number) => mx.get<CasualtyBoardView>('operations', C, incident ? { incident: String(incident) } : undefined);
export const casualtyRegister = (b: { triageTag: TriageTag; sex: Sex | null; estimatedAge: number | null; description: string }, commandId: string) =>
  mx.command<Casualty>('operations', 'POST', C, { ...b, commandId }, commandId);
export type CasualtyCommand =
  | { action: 'TRIAGE'; triageTag: TriageTag }
  | { action: 'IDENTIFY'; patientId: string }
  | { action: 'DISPOSITION'; disposition: Disposition; dispositionDetail?: string }
  | { action: 'DESCRIBE'; description: string };
export const casualtyCommand = (c: Casualty, cmd: CasualtyCommand, commandId: string) =>
  mx.command<Casualty>('operations', 'POST', `${C}/${encodeURIComponent(c.casualtyId)}/commands`, { ...cmd, expectedVersion: c.version, commandId }, commandId);
