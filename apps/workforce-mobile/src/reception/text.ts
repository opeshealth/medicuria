/** EN/FR copy for reception booking, plus plain words for the M01 proof and M02 booking refusal codes. */
import { useA11y } from '../a11y/A11yProvider';
import { ApiError } from '../api/client';
import { clinicError } from '../clinic/text';
import { serviceCode } from '../referrals/text';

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

const CODES: Record<string, [string, string]> = {
  patient_mismatch: ['The proof is for another record. Search for the patient again.', 'La preuve concerne un autre dossier. Recherchez de nouveau le patient.'],
  evidence_mismatch: ['The name or date of birth does not match the record. Check them again.', 'Le nom ou la date de naissance ne correspond pas au dossier. Vérifiez-les.'],
  evidence_kind_not_accepted: ['This hospital does not accept a name and date of birth check. Use the desk computer.', 'Cet hôpital n’accepte pas le contrôle nom et date de naissance. Utilisez le poste du bureau.'],
  verified_identity_required: ['Booking needs a verified identity. Ask a colleague to verify it first.', 'La réservation exige une identité vérifiée. Demandez d’abord à un collègue de la vérifier.'],
  second_person_required: ['You registered this patient and the identity is not yet verified. A colleague must book.', 'Vous avez enregistré ce patient et l’identité n’est pas encore vérifiée. Un collègue doit réserver.'],
  patient_merged: ['This record was merged. Search again.', 'Ce dossier a été fusionné. Recherchez de nouveau.'],
  proof_issuer_not_configured: ['This hospital has not set up identity proofs.', 'Cet hôpital n’a pas configuré les preuves d’identité.'],
  identity_proof_not_configured: ['Scheduling cannot check identity proofs here.', 'La planification ne peut pas contrôler les preuves ici.'],
  identity_proof_replayed: ['This proof was already used. Confirm the identity again.', 'Cette preuve a déjà été utilisée. Confirmez de nouveau l’identité.'],
  identity_proof_expired: ['The proof is out of date. Confirm the identity again.', 'La preuve n’est plus valable. Confirmez de nouveau l’identité.'],
};
export function receptionError(e: unknown, lang: 'en' | 'fr'): string {
  if (e instanceof ApiError && e.status !== 403 && e.status !== 503 && e.status !== 0) {
    const t = CODES[serviceCode(e)];
    if (t) return t[lang === 'fr' ? 1 : 0];
  }
  return clinicError(e, lang);
}
