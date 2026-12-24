/** Words of diets and meals in English and French. */
import { answerWords } from '../ward/answers';
import { useA11y } from '../a11y/A11yProvider';
import { codeWords } from './api';

export const en = {
  dietTitle: 'Diet orders', kitchenTitle: 'Meal delivery', loading: 'Loading…', retry: 'Retry', loadError: 'Could not load.',
  notYet: 'Not available in Medicuria yet', allWards: 'All wards', ward: 'Ward', bed: 'Bed', noPatients: 'No admitted patients on this list.',
  noTrays: 'No trays on the way for this ward.', diet: 'Diet', texture: 'Texture', meal: 'Meal', mealStatus: 'Meal status', order: 'Order',
  noOrder: 'No diet order', allergies: 'Allergies', nka: 'No known allergies', allergyUnknown: 'Allergies not recorded', fasting: 'Fasting',
  open: 'Open', back: 'Back', patient: 'Patient', orders: 'Diet orders', meals: 'Recent meals', change: 'Change diet order',
  reason: 'Reason for the change', timing: 'Meals', instructions: 'Special instructions', submit: 'Submit change', cancel: 'Cancel',
  submitted: 'Change submitted. Another authorised person must approve it before the kitchen uses it.',
  assessmentNone: 'Nutrition assessments are not recorded in Medicuria yet.',
  allergyAlert: 'Allergy', allergyDetail: 'Check the tray against these allergies before giving it.', exceptions: 'Needs attention',
  deliver: 'Mark delivered', scanLabel: 'Patient wristband (scan or type)', method: 'Identity check',
  delivered: 'Delivered.', scanRequired: 'Scan or type the wristband first.',
  tray: 'Tray', inTransit: 'On the way', allergyUnavailable: 'Allergy list could not be loaded. Check the tray label and the patient before serving.', allergyFor: 'Allergies for',
  codes: {
    stale_version: 'Someone else changed this. It has been reloaded.', invalid_transition: 'This is no longer at that step. It has been reloaded.',
    reason_required: 'Give a reason (up to 300 characters).', diet_contradictory: 'The diet and texture do not go together.',
    meal_timing_required: 'Choose at least one meal.', invalid_order: 'The order was not accepted.', pending_order_exists: 'A change is already waiting for approval.',
    patient_not_admitted: 'The patient is not admitted.', identity_confirmation_required: 'Scan or type the wristband first.',
    identity_mismatch: 'Wrong patient. The meal is held. Tell the nurse in charge now.', diet_safety_block: 'Blocked for safety. The meal is held.',
    setting_not_approved: 'A hospital nutrition setting is not approved yet.', consent_denied: 'The patient’s consent does not allow this.',
    invalid_effective_window: 'The order dates are not valid.', not_found: 'Not found.', idempotency_collision: 'Try again.',
  } as Record<string, string>,
  words: {
    REGULAR: 'Regular', DIABETIC: 'Diabetic', RENAL: 'Renal', CARDIAC: 'Cardiac', LOW_SODIUM: 'Low salt', HIGH_PROTEIN: 'High protein',
    CLEAR_LIQUID: 'Clear liquid', FULL_LIQUID: 'Full liquid', PUREED: 'Puréed', NIL_BY_MOUTH: 'Nil by mouth', NORMAL: 'Normal',
    SOFT_BITE_SIZED: 'Soft, bite-sized', MINCED_MOIST: 'Minced and moist', LIQUIDISED: 'Liquidised', NONE: 'None',
    BREAKFAST: 'Breakfast', LUNCH: 'Lunch', DINNER: 'Dinner', SNACK: 'Snack', PRESCRIBED: 'Waiting approval', APPROVED: 'Approved',
    CANCELLED: 'Cancelled', REVOKED: 'Revoked', EXPIRED: 'Expired', SUPERSEDED: 'Replaced', PLANNED: 'Planned', PREPARED: 'Prepared',
    DISPATCHED: 'Dispatched', DELIVERED: 'Delivered', ACKNOWLEDGED: 'Acknowledged', HELD: 'Held', IN_TRANSIT: 'On the way', LOADED: 'Loaded',
    WRISTBAND_SCAN: 'Wristband scan', DUAL_VERBAL: 'Two-person verbal check', DIET_UNKNOWN: 'No diet order', FASTING_ACTIVE: 'Fasting',
    OPEN_INCIDENT: 'Open incident', ALLERGY_UNKNOWN: 'Allergies unknown', ALLERGY_OUTDATED: 'Allergy record out of date',
    ALLERGY_CHANGED: 'Allergy changed after approval', ALLERGEN_CONFLICT: 'Allergy conflict', DIET_REVOKED: 'Diet stopped', DIET_OUTDATED: 'Diet replaced', DIET_EXPIRED: 'Diet expired or not started',
    DIET_NIL_BY_MOUTH: 'Nil by mouth', DIET_CONTRADICTORY: 'Contradictory diet', MEAL_NOT_ORDERED: 'Meal not in the order', PATIENT_MOVED: 'Patient moved or gone home', WRONG_PATIENT_SCAN: 'Wrong patient',
    DIET_MISMATCH: 'Wrong diet', ALLERGEN_RISK: 'Allergy risk', REFUSED: 'Not eaten', LATE: 'Late or cold', MISSING_TRAY: 'Tray missing', OTHER: 'Other problem', RETURNED: 'Returned', EXCEPTION: 'Problem',
  } as Record<string, string>,
};
type NutStrings = typeof en;

export const fr: NutStrings = {
  dietTitle: 'Régimes', kitchenTitle: 'Distribution des repas', loading: 'Chargement…', retry: 'Réessayer', loadError: 'Chargement impossible.',
  notYet: 'Pas encore disponible dans Medicuria', allWards: 'Tous les services', ward: 'Service', bed: 'Lit', noPatients: 'Aucun patient hospitalisé dans cette liste.',
  noTrays: 'Aucun plateau en route pour ce service.', diet: 'Régime', texture: 'Texture', meal: 'Repas', mealStatus: 'État du repas', order: 'Prescription',
  noOrder: 'Aucune prescription de régime', allergies: 'Allergies', nka: 'Aucune allergie connue', allergyUnknown: 'Allergies non renseignées', fasting: 'À jeun',
  open: 'Ouvrir', back: 'Retour', patient: 'Patient', orders: 'Prescriptions de régime', meals: 'Repas récents', change: 'Modifier le régime',
  reason: 'Motif de la modification', timing: 'Repas', instructions: 'Consignes particulières', submit: 'Envoyer la modification', cancel: 'Annuler',
  submitted: 'Modification envoyée. Une autre personne habilitée doit l’approuver avant que la cuisine l’utilise.',
  assessmentNone: 'Les évaluations nutritionnelles ne sont pas encore enregistrées dans Medicuria.',
  allergyAlert: 'Allergie', allergyDetail: 'Vérifiez le plateau au regard de ces allergies avant de le servir.', exceptions: 'À vérifier',
  deliver: 'Marquer livré', scanLabel: 'Bracelet du patient (scanner ou saisir)', method: 'Vérification d’identité',
  delivered: 'Livré.', scanRequired: 'Scannez ou saisissez d’abord le bracelet.',
  tray: 'Plateau', inTransit: 'En route', allergyUnavailable: 'Liste des allergies indisponible. Vérifiez l’étiquette du plateau et le patient avant de servir.', allergyFor: 'Allergies de',
  codes: {
    stale_version: 'Quelqu’un d’autre a modifié ceci. Rechargé.', invalid_transition: 'Cette étape est dépassée. Rechargé.',
    reason_required: 'Indiquez un motif (300 caractères au plus).', diet_contradictory: 'Le régime et la texture ne sont pas compatibles.',
    meal_timing_required: 'Choisissez au moins un repas.', invalid_order: 'La prescription n’a pas été acceptée.', pending_order_exists: 'Une modification attend déjà son approbation.',
    patient_not_admitted: 'Le patient n’est pas hospitalisé.', identity_confirmation_required: 'Scannez ou saisissez d’abord le bracelet.',
    identity_mismatch: 'Mauvais patient. Le repas est bloqué. Prévenez l’infirmier responsable maintenant.', diet_safety_block: 'Bloqué par sécurité. Le repas est retenu.',
    setting_not_approved: 'Un paramètre nutrition de l’hôpital n’est pas encore approuvé.', consent_denied: 'Le consentement du patient ne le permet pas.',
    invalid_effective_window: 'Les dates de la prescription ne sont pas valides.', not_found: 'Introuvable.', idempotency_collision: 'Réessayez.',
  },
  words: {
    REGULAR: 'Normal', DIABETIC: 'Diabétique', RENAL: 'Rénal', CARDIAC: 'Cardiaque', LOW_SODIUM: 'Pauvre en sel', HIGH_PROTEIN: 'Hyperprotéiné',
    CLEAR_LIQUID: 'Liquide clair', FULL_LIQUID: 'Liquide complet', PUREED: 'Mixé', NIL_BY_MOUTH: 'À jeun strict', NORMAL: 'Normale',
    SOFT_BITE_SIZED: 'Tendre, petits morceaux', MINCED_MOIST: 'Haché humide', LIQUIDISED: 'Liquéfiée', NONE: 'Aucune',
    BREAKFAST: 'Petit-déjeuner', LUNCH: 'Déjeuner', DINNER: 'Dîner', SNACK: 'Collation', PRESCRIBED: 'En attente d’approbation', APPROVED: 'Approuvée',
    CANCELLED: 'Annulée', REVOKED: 'Révoquée', EXPIRED: 'Expirée', SUPERSEDED: 'Remplacée', PLANNED: 'Prévu', PREPARED: 'Préparé',
    DISPATCHED: 'Expédié', DELIVERED: 'Livré', ACKNOWLEDGED: 'Confirmé', HELD: 'Retenu', IN_TRANSIT: 'En route', LOADED: 'Chargé',
    WRISTBAND_SCAN: 'Scan du bracelet', DUAL_VERBAL: 'Vérification verbale à deux', DIET_UNKNOWN: 'Aucun régime', FASTING_ACTIVE: 'À jeun',
    OPEN_INCIDENT: 'Incident ouvert', ALLERGY_UNKNOWN: 'Allergies inconnues', ALLERGY_OUTDATED: 'Dossier allergies périmé',
    ALLERGY_CHANGED: 'Allergie modifiée après approbation', ALLERGEN_CONFLICT: 'Conflit d’allergie', DIET_REVOKED: 'Régime arrêté', DIET_OUTDATED: 'Régime remplacé', DIET_EXPIRED: 'Régime expiré ou pas commencé',
    DIET_NIL_BY_MOUTH: 'À jeun strict', DIET_CONTRADICTORY: 'Régime contradictoire', MEAL_NOT_ORDERED: 'Repas non prescrit', PATIENT_MOVED: 'Patient déplacé ou sorti', WRONG_PATIENT_SCAN: 'Mauvais patient',
    DIET_MISMATCH: 'Mauvais régime', ALLERGEN_RISK: 'Risque d’allergie', REFUSED: 'Non mangé', LATE: 'En retard ou froid', MISSING_TRAY: 'Plateau manquant', OTHER: 'Autre problème', RETURNED: 'Retourné', EXCEPTION: 'Problème',
  },
};

export function useNutT(): NutStrings { return useA11y().language === 'fr' ? fr : en; }
export const word = (t: NutStrings, code?: string | null) => (code ? (t.words[code] ?? codeWords(code, t === fr ? 'fr' : 'en')) : '—');
/** Allergies, restrictions and fasting reasons, in the reader's words. */
export const codeList = (t: NutStrings, codes: string[]) => codes.map((c) => codeWords(c, t === fr ? 'fr' : 'en')).join(', ');

export function nutError(t: NutStrings, e: unknown): string { return answerWords(t, t === fr, e); }
