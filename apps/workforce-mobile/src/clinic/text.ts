/** EN/FR copy for the phone clinic day, plus plain words for scheduling-core refusal codes. */
import { useA11y } from '../a11y/A11yProvider';
import { ApiError } from '../api/client';
import { refusalWords, wireZone } from '../drawn/wire/util';
import { serviceCode } from '../referrals/text';

const en = {
  title: 'Clinic day', today: 'Today', tomorrow: 'Tomorrow', loading: 'Loading…', retry: 'Try again', none: 'No appointment in this day.',
  noRead: 'You do not have permission to read the appointment list.', patient: 'Patient', patientHidden: 'Patient not shown (no grant)',
  time: 'Time', resource: 'Clinic / resource', status: 'Status', openChart: 'Open record', total: 'Appointments', more: 'More appointments exist than are shown (first 100).',
  arrive: 'Mark arrived', fulfil: 'Mark seen', 'no-show': 'Did not attend', confirm: 'Confirm', back: 'Back', done: 'Done.',
  noShowReason: 'Reason code (optional, capital letters, for example NO_CONTACT)', badCode: 'Use capital letters, digits and _ only.',
  reschedule: 'Move', pickSlot: 'Choose a new time (next 7 days)', noSlots: 'No free time for this clinic in the next 7 days.', loadingSlots: 'Looking for free times…', moveTo: 'Move to', cancelMove: 'Close',
  REQUESTED: 'Requested', CONFIRMED: 'Booked', ARRIVED: 'Arrived', FULFILLED: 'Seen', CANCELLED: 'Cancelled', NO_SHOW: 'Did not attend',
} as const;
type Strings = { [K in keyof typeof en]: string };
const fr: Strings = {
  title: 'Journée de consultation', today: 'Aujourd’hui', tomorrow: 'Demain', loading: 'Chargement…', retry: 'Réessayer', none: 'Aucun rendez-vous ce jour.',
  noRead: 'Vous n’avez pas l’autorisation de lire la liste des rendez-vous.', patient: 'Patient', patientHidden: 'Patient non affiché (pas d’autorisation)',
  time: 'Heure', resource: 'Consultation / ressource', status: 'Statut', openChart: 'Ouvrir le dossier', total: 'Rendez-vous', more: 'Il existe plus de rendez-vous qu’affichés (100 premiers).',
  arrive: 'Marquer arrivé', fulfil: 'Marquer vu', 'no-show': 'Absent', confirm: 'Confirmer', back: 'Retour', done: 'Fait.',
  noShowReason: 'Code du motif (facultatif, majuscules, par exemple NO_CONTACT)', badCode: 'Utilisez seulement des majuscules, des chiffres et _.',
  reschedule: 'Déplacer', pickSlot: 'Choisissez une nouvelle heure (7 prochains jours)', noSlots: 'Aucune heure libre pour cette consultation dans les 7 prochains jours.', loadingSlots: 'Recherche des heures libres…', moveTo: 'Déplacer à', cancelMove: 'Fermer',
  REQUESTED: 'Demandé', CONFIRMED: 'Réservé', ARRIVED: 'Arrivé', FULFILLED: 'Vu', CANCELLED: 'Annulé', NO_SHOW: 'Absent',
};
export type ClinicText = Strings & { lang: 'en' | 'fr' };
export function useClinicText(): ClinicText {
  const lang = useA11y().language === 'fr' ? 'fr' : 'en';
  return { ...(lang === 'fr' ? fr : en), lang };
}

/** "Thu 24 Dec, 09:30" on the hospital's clock. */
export const dayTime = (iso: string, lang: string) => new Date(iso).toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-GB', { timeZone: wireZone(), weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const CODES: Record<string, [string, string]> = {
  stale_version: ['Someone else changed this appointment first. The list has been reloaded.', 'Quelqu’un d’autre a modifié ce rendez-vous avant vous. La liste a été rechargée.'],
  invalid_transition: ['This step is not possible in the appointment’s current state.', 'Cette étape n’est pas possible dans l’état actuel du rendez-vous.'],
  invalid_window: ['The day window was refused.', 'La période demandée a été refusée.'],
  invalid_slot: ['That time is no longer free. Choose another.', 'Cette heure n’est plus libre. Choisissez-en une autre.'],
  slot_not_open: ['That time is no longer free. Choose another.', 'Cette heure n’est plus libre. Choisissez-en une autre.'],
  companion_slot_unavailable: ['A linked room or staff member is not free at that time.', 'Une salle ou un membre du personnel lié n’est pas libre à cette heure.'],
  booking_conflict: ['That time was just taken. Choose another.', 'Cette heure vient d’être prise. Choisissez-en une autre.'],
  resource_not_active: ['This clinic is not taking bookings.', 'Cette consultation ne prend pas de rendez-vous.'],
  doctor_appointments_off: ['This hospital leaves changes to appointments to reception. Ask the front desk.', 'Dans cet hôpital, c’est l’accueil qui modifie les rendez-vous. Adressez-vous à l’accueil.'],
  invalid_code: ['The reason code is not valid.', 'Le code du motif n’est pas valide.'],
};
export function clinicError(e: unknown, lang: 'en' | 'fr'): string {
  if (e instanceof ApiError) {
    const t = CODES[serviceCode(e)];
    if (t) return t[lang === 'fr' ? 1 : 0];
    return refusalWords(e.status, e.message, lang === 'fr');
  }
  return lang === 'fr' ? 'Une erreur est survenue sur l’appareil. Réessayez.' : 'Something went wrong on this device. Try again.';
}
