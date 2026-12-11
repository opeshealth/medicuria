/** EN/FR copy for the phone clinic day, plus plain words for scheduling-core refusal codes. */
import { useA11y } from '../a11y/A11yProvider';
import { ApiError } from '../api/client';
import { serviceCode } from '../referrals/text';

const en = {
  title: 'Clinic day', today: 'Today', tomorrow: 'Tomorrow', loading: 'Loading…', retry: 'Try again', none: 'No appointment in this day.',
  noRead: 'You do not have permission to read the appointment list.', patient: 'Patient', patientHidden: 'Patient not shown (no grant)',
  time: 'Time', resource: 'Clinic / resource', status: 'Status', openChart: 'Open record', total: 'Appointments', more: 'More appointments exist than are shown (first 100).',
  arrive: 'Mark arrived', fulfil: 'Mark seen', 'no-show': 'Did not attend', confirm: 'Confirm', back: 'Back', done: 'Done.',
  noShowReason: 'Reason code (optional, capital letters, for example NO_CONTACT)', badCode: 'Use capital letters, digits and _ only.',
  REQUESTED: 'Requested', CONFIRMED: 'Booked', ARRIVED: 'Arrived', FULFILLED: 'Seen', CANCELLED: 'Cancelled', NO_SHOW: 'Did not attend',
} as const;
type Strings = { [K in keyof typeof en]: string };
const fr: Strings = {
  title: 'Journée de consultation', today: 'Aujourd’hui', tomorrow: 'Demain', loading: 'Chargement…', retry: 'Réessayer', none: 'Aucun rendez-vous ce jour.',
  noRead: 'Vous n’avez pas l’autorisation de lire la liste des rendez-vous.', patient: 'Patient', patientHidden: 'Patient non affiché (pas d’autorisation)',
  time: 'Heure', resource: 'Consultation / ressource', status: 'Statut', openChart: 'Ouvrir le dossier', total: 'Rendez-vous', more: 'Il existe plus de rendez-vous qu’affichés (100 premiers).',
  arrive: 'Marquer arrivé', fulfil: 'Marquer vu', 'no-show': 'Absent', confirm: 'Confirmer', back: 'Retour', done: 'Fait.',
  noShowReason: 'Code du motif (facultatif, majuscules, par exemple NO_CONTACT)', badCode: 'Utilisez seulement des majuscules, des chiffres et _.',
  REQUESTED: 'Demandé', CONFIRMED: 'Réservé', ARRIVED: 'Arrivé', FULFILLED: 'Vu', CANCELLED: 'Annulé', NO_SHOW: 'Absent',
};
export type ClinicText = Strings & { lang: 'en' | 'fr' };
export function useClinicText(): ClinicText {
  const lang = useA11y().language === 'fr' ? 'fr' : 'en';
  return { ...(lang === 'fr' ? fr : en), lang };
}

const CODES: Record<string, [string, string]> = {
  stale_version: ['Someone else changed this appointment first. The list has been reloaded.', 'Quelqu’un d’autre a modifié ce rendez-vous avant vous. La liste a été rechargée.'],
  invalid_transition: ['This step is not possible in the appointment’s current state.', 'Cette étape n’est pas possible dans l’état actuel du rendez-vous.'],
  invalid_window: ['The day window was refused.', 'La période demandée a été refusée.'],
  invalid_code: ['The reason code is not valid.', 'Le code du motif n’est pas valide.'],
};
export function clinicError(e: unknown, lang: 'en' | 'fr'): string {
  if (e instanceof ApiError) {
    if (e.status === 403 || e.status === 503 || e.status === 0) return e.message;
    const code = serviceCode(e);
    if (code === 'unavailable') return e.message;
    const t = CODES[code];
    if (t) return t[lang === 'fr' ? 1 : 0];
    return lang === 'fr' ? `Refusé par le service (${code}).` : `Refused by the service (${code}).`;
  }
  return e instanceof Error ? e.message : String(e);
}
