/** Words of the allergy pages in English and French. */
import { useA11y } from '../a11y/A11yProvider';

const en = {
  reconFail: 'The list checks could not be loaded.', title: 'Allergies', loading: 'Reading the allergy record…', retry: 'Try again', none: 'No allergy entries.',
  NOT_ASSESSED: 'Allergies have not been assessed.', NO_KNOWN_ALLERGIES: 'No known allergies (recorded).', UNKNOWN: 'Allergy status unknown (recorded with a reason).', HAS_ALLERGIES: 'Allergies recorded.',
  record: 'Record allergy', correct: 'Correct', reconcile: 'Reconcile list', noKnown: 'No known allergies', unknown: 'Status unknown', cancel: 'Close', save: 'Save',
  substance: 'Substance (as named by the patient or record)', type: 'Type', category: 'Category', criticality: 'Criticality', verification: 'Verification', clinical: 'Clinical status',
  source: 'Source', reason: 'Reason', reasonNeeded: 'Choose a reason.', substanceNeeded: 'Name the substance.', saved: 'Saved.', replay: 'Already saved.',
  correcting: 'Correcting', coded: 'Coded substance: the code is kept.', disposition: 'Decision for each entry', context: 'When', declared: 'Patient’s allergy status after review',
  submitRecon: 'Submit for checking', openRecon: 'List check waiting for confirmation', confirm: 'Confirm', reject: 'Reject', withdraw: 'Withdraw',
  preparedAt: 'Prepared', status: 'Status', checkerNote: 'The list changes only when the check is confirmed. You may confirm your own, unless your hospital asks for a second person.',
  v: {
    allergy: 'Allergy', intolerance: 'Intolerance', medication: 'Medicine', food: 'Food', environment: 'Environment', biologic: 'Biologic',
    low: 'Low', high: 'High', 'unable-to-assess': 'Unable to assess', unconfirmed: 'Unconfirmed', presumed: 'Presumed', confirmed: 'Confirmed', refuted: 'Refuted', 'entered-in-error': 'Entered in error',
    active: 'Active', inactive: 'Inactive', resolved: 'Resolved',
    PATIENT: 'Patient', CAREGIVER: 'Caregiver', CLINICIAN: 'Clinician', EXTERNAL_RECORD: 'External record', TRANSFER_DOCUMENT: 'Transfer document',
    CLINICAL_REVIEW: 'Clinical review', PATIENT_REPORT: 'Patient report', TEST_RESULT: 'Test result', ENTERED_IN_ERROR: 'Entered in error', DUPLICATE: 'Duplicate',
    CONFIRM_CURRENT: 'Keep', RESOLVE: 'Resolved', REFUTE: 'Refute', ENTER_IN_ERROR: 'Entered in error',
    ADMISSION: 'Admission', TRANSFER: 'Transfer', DISCHARGE: 'Discharge', HAS_ALLERGIES: 'Has allergies', NO_KNOWN_ALLERGIES: 'No known allergies', UNKNOWN: 'Unknown',
    SUBMITTED: 'Waiting for check', CONFIRMED: 'Confirmed', REJECTED: 'Rejected', CANCELLED: 'Withdrawn',
  } as Record<string, string>,
};
type AllergyText = typeof en;
const fr: AllergyText = {
  reconFail: 'Les vérifications de la liste n’ont pas pu être chargées.', title: 'Allergies', loading: 'Lecture du dossier d’allergies…', retry: 'Réessayer', none: 'Aucune allergie enregistrée.',
  NOT_ASSESSED: 'Les allergies n’ont pas été évaluées.', NO_KNOWN_ALLERGIES: 'Aucune allergie connue (enregistré).', UNKNOWN: 'Statut allergique inconnu (enregistré avec un motif).', HAS_ALLERGIES: 'Allergies enregistrées.',
  record: 'Ajouter', correct: 'Corriger', reconcile: 'Rapprocher la liste', noKnown: 'Aucune allergie connue', unknown: 'Statut inconnu', cancel: 'Fermer', save: 'Enregistrer',
  substance: 'Substance (telle que nommée par le patient ou le dossier)', type: 'Type', category: 'Catégorie', criticality: 'Criticité', verification: 'Vérification', clinical: 'Statut clinique',
  source: 'Source', reason: 'Motif', reasonNeeded: 'Choisissez un motif.', substanceNeeded: 'Indiquez la substance.', saved: 'Enregistré.', replay: 'Déjà enregistré.',
  correcting: 'Correction de', coded: 'Substance codée : le code est conservé.', disposition: 'Décision pour chaque entrée', context: 'Moment', declared: 'Statut allergique après revue',
  submitRecon: 'Soumettre pour vérification', openRecon: 'Rapprochement en attente de confirmation', confirm: 'Confirmer', reject: 'Rejeter', withdraw: 'Retirer',
  preparedAt: 'Préparé', status: 'Statut', checkerNote: 'La liste ne change qu’une fois le rapprochement confirmé. Vous pouvez confirmer le vôtre, sauf si votre hôpital demande une deuxième personne.',
  v: {
    allergy: 'Allergie', intolerance: 'Intolérance', medication: 'Médicament', food: 'Aliment', environment: 'Environnement', biologic: 'Biologique',
    low: 'Faible', high: 'Élevée', 'unable-to-assess': 'Impossible à évaluer', unconfirmed: 'Non confirmée', presumed: 'Présumée', confirmed: 'Confirmée', refuted: 'Réfutée', 'entered-in-error': 'Saisie par erreur',
    active: 'Active', inactive: 'Inactive', resolved: 'Résolue',
    PATIENT: 'Patient', CAREGIVER: 'Aidant', CLINICIAN: 'Clinicien', EXTERNAL_RECORD: 'Dossier externe', TRANSFER_DOCUMENT: 'Document de transfert',
    CLINICAL_REVIEW: 'Revue clinique', PATIENT_REPORT: 'Déclaration du patient', TEST_RESULT: 'Résultat de test', ENTERED_IN_ERROR: 'Saisie par erreur', DUPLICATE: 'Doublon',
    CONFIRM_CURRENT: 'Conserver', RESOLVE: 'Résolue', REFUTE: 'Réfuter', ENTER_IN_ERROR: 'Saisie par erreur',
    ADMISSION: 'Admission', TRANSFER: 'Transfert', DISCHARGE: 'Sortie', HAS_ALLERGIES: 'A des allergies', NO_KNOWN_ALLERGIES: 'Aucune allergie connue', UNKNOWN: 'Inconnu',
    SUBMITTED: 'En attente de vérification', CONFIRMED: 'Confirmé', REJECTED: 'Rejeté', CANCELLED: 'Retiré',
  },
};
export function useAllergyText() { const { language } = useA11y(); return language === 'fr' ? fr : en; }
