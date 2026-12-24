/** EN/FR copy for reception booking, plus plain words for the M01 proof and M02 booking refusal codes. */
import { useA11y } from '../a11y/A11yProvider';
import { ApiError } from '../api/client';
import { clinicError } from '../clinic/text';
import { serviceCode } from '../referrals/text';
import { CODES } from './codes';

const en = {
  title: 'Book an appointment', find: 'Find the patient', name: 'Full legal name, exactly as registered', dob: 'Date of birth (YYYY-MM-DD)',
  search: 'Search', searching: 'Searching…', noMatch: 'No registered patient matches exactly. Check the spelling and date. New patients are registered at the registration desk.',
  pick: 'Choose this patient', patient: 'Patient', identity: 'Identity', status_VERIFIED: 'verified', status_PROVISIONAL: 'provisional',
  checkNote: 'Ask the patient to say their full name and date of birth, and compare with what you typed. Medicuria issues a proof for this booking only.',
  confirmId: 'Name and date of birth confirmed', proving: 'Checking identity…', proved: 'Identity confirmed. Level: ',
  VERIFIED: 'verified', PROVISIONAL: 'provisional',
  clinic: 'Clinic or resource', loadingClinics: 'Loading clinics…', noClinics: 'No clinic is taking bookings.', slots: 'Free times (next 7 days)',
  loadingSlots: 'Looking for free times…', noSlots: 'No free time for this clinic in the next 7 days.', book: 'Book', back: 'Back', confirm: 'Confirm',
  booked: 'Appointment booked. It appears on the clinic day list.', again: 'Book another', retry: 'Try again', clinicDay: 'Open clinic day',
  noGrant: 'You do not have permission to book appointments.', badInput: 'Enter the full name and a date as YYYY-MM-DD.', change: 'Change',
} as const;
type Strings = { [K in keyof typeof en]: string };
const fr: Strings = {
  title: 'Prendre un rendez-vous', find: 'Trouver le patient', name: 'Nom légal complet, exactement comme enregistré', dob: 'Date de naissance (AAAA-MM-JJ)',
  search: 'Rechercher', searching: 'Recherche…', noMatch: 'Aucun patient enregistré ne correspond exactement. Vérifiez l’orthographe et la date. Les nouveaux patients sont enregistrés au bureau des entrées.',
  pick: 'Choisir ce patient', patient: 'Patient', identity: 'Identité', status_VERIFIED: 'vérifiée', status_PROVISIONAL: 'provisoire',
  checkNote: 'Demandez au patient d’énoncer son nom complet et sa date de naissance, et comparez avec ce que vous avez saisi. Medicuria délivre une preuve pour ce rendez-vous seulement.',
  confirmId: 'Nom et date de naissance confirmés', proving: 'Contrôle de l’identité…', proved: 'Identité confirmée. Niveau : ',
  VERIFIED: 'vérifiée', PROVISIONAL: 'provisoire',
  clinic: 'Consultation ou ressource', loadingClinics: 'Chargement des consultations…', noClinics: 'Aucune consultation ne prend de rendez-vous.', slots: 'Heures libres (7 prochains jours)',
  loadingSlots: 'Recherche des heures libres…', noSlots: 'Aucune heure libre pour cette consultation dans les 7 prochains jours.', book: 'Réserver', back: 'Retour', confirm: 'Confirmer',
  booked: 'Rendez-vous réservé. Il apparaît dans la journée de consultation.', again: 'Autre rendez-vous', retry: 'Réessayer', clinicDay: 'Ouvrir la journée de consultation',
  noGrant: 'Vous n’avez pas l’autorisation de prendre des rendez-vous.', badInput: 'Saisissez le nom complet et une date AAAA-MM-JJ.', change: 'Modifier',
};
export type ReceptionText = Strings & { lang: 'en' | 'fr' };
export function useReceptionText(): ReceptionText {
  const lang = useA11y().language === 'fr' ? 'fr' : 'en';
  return { ...(lang === 'fr' ? fr : en), lang };
}

export function receptionError(e: unknown, lang: 'en' | 'fr'): string {
  if (e instanceof ApiError && e.status !== 403 && e.status !== 503 && e.status !== 0) {
    const t = CODES[serviceCode(e)];
    if (t) return t[lang === 'fr' ? 1 : 0];
  }
  return clinicError(e, lang);
}
