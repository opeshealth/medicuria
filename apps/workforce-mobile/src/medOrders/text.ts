/** Words of medicine orders in English and French. */
import { useA11y } from '../a11y/A11yProvider';
const en = {
  title: 'Medicine orders', loading: 'Reading medicine orders…', retry: 'Try again', none: 'No active medicine orders.', reason: 'Reason', reasonNeeded: 'Choose a reason.',
  close: 'Close', saved: 'Order updated.', confirm: (a: string, m: string) => `${a}: ${m}?`, noResume: 'A held order is not resumed here: discontinue it and prescribe again.',
  review: 'Needs review', status: 'Status', stop: 'Dispensing stopped',
  v: {
    HOLD: 'Hold', CANCEL: 'Cancel', DISCONTINUE: 'Stop', DRAFT: 'Draft', AUTHORIZED: 'Active', HELD: 'On hold',
    CLINICAL_DECISION: 'Clinical decision', ADVERSE_REACTION: 'Adverse reaction', PATIENT_REFUSED: 'Patient refused', PROCEDURE_PLANNED: 'Procedure planned', PRESCRIBING_ERROR: 'Prescribing error', DUPLICATE_ORDER: 'Duplicate order',
  } as Record<string, string>,
};
const fr: typeof en = {
  title: 'Prescriptions de médicaments', loading: 'Lecture des prescriptions…', retry: 'Réessayer', none: 'Aucune prescription active.', reason: 'Motif', reasonNeeded: 'Choisissez un motif.',
  close: 'Fermer', saved: 'Prescription mise à jour.', confirm: (a, m) => `${a} : ${m} ?`, noResume: 'Une prescription suspendue ne se reprend pas ici : arrêtez-la et prescrivez à nouveau.',
  review: 'À réévaluer', status: 'Statut', stop: 'Délivrance arrêtée',
  v: {
    HOLD: 'Suspendre', CANCEL: 'Annuler', DISCONTINUE: 'Arrêter', DRAFT: 'Brouillon', AUTHORIZED: 'Active', HELD: 'Suspendue',
    CLINICAL_DECISION: 'Décision clinique', ADVERSE_REACTION: 'Réaction indésirable', PATIENT_REFUSED: 'Refus du patient', PROCEDURE_PLANNED: 'Intervention prévue', PRESCRIBING_ERROR: 'Erreur de prescription', DUPLICATE_ORDER: 'Prescription en double',
  },
};
export function useMedOrdersText() { const { language } = useA11y(); return language === 'fr' ? fr : en; }
