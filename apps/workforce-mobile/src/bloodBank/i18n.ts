/** Words of the blood bank in English and French. */
import { answerCode, answerWords } from '../ward/answers';
import { useA11y } from '../a11y/A11yProvider';

type W = Record<string, string>;

export const en = {
  title: 'Blood bank', labTitle: 'Grouping and crossmatch', loading: 'Loading…', retry: 'Try again', loadError: 'Could not load. Try again.',
  open: 'Open', unit: 'Unit', patient: 'Patient', expires: 'Expires', expired: 'Expired', state: 'Step', none: '—',
  stock: 'Stock by blood group', stockNone: 'No units available.', usable: 'Usable', expiredCount: 'Expired', soonest: 'First to expire',
  toReserve: 'Available to reserve', toIssue: 'Reserved, waiting to be issued', issued: 'Issued, not yet started', toReview: 'Returned, waiting for review',
  noneToIssue: 'No reserved units.', noneIssued: 'No issued units.', noneToReview: 'No returned units.',
  labWork: 'Results to verify', labWorkOpen: 'Open grouping and crossmatch', noLabWork: 'No results waiting for a second check.',
  notConfigured: 'Blood bank rules are not set up', notConfiguredDetail: 'Reservation and issue stay blocked until approved compatibility and storage rules are loaded in the web settings.',
  noRequestList: 'Blood requests from wards are not a separate list on the server: work from the laboratory results and the reserved units.',
  // lab
  record: 'Record a result', kind: 'Result type', grouping: 'Blood group', crossmatch: 'Crossmatch', patientRef: 'Patient (scan wristband or paste reference)',
  scanRefused: 'This does not name one patient here. Scan the full wristband code; a patient number is taken only for a patient already on this page.',
  patientRead: 'Patient read', groupCode: 'Blood group code', unitPick: 'Unit for crossmatch', resultCode: 'Crossmatch result code', acceptedCodes: 'Result codes in the hospital rules',
  sampleRef: 'Sample reference', validHours: 'Valid for (hours)', save: 'Save result', saved: 'Result saved. A different person must verify it.',
  verify: 'Verify', reject: 'Reject', revoke: 'Withdraw', note: 'Note', reason: 'Reason code', verified: 'Verified.', rejected: 'Rejected.', revoked: 'Withdrawn.',
  recordedBy: 'Recorded', status: 'Status',
  statuses: { RECORDED: 'Waiting for second check', VERIFIED: 'Verified', REJECTED: 'Rejected', REVOKED: 'Withdrawn' } as W,
  rejectNote: 'A note of at least 3 characters is needed to reject.',
  // unit
  reservedFor: 'Reserved for', requestRef: 'Request reference', reserve: 'Reserve for patient', reserved: 'Reserved.',
  release: 'Release reservation', releasedOk: 'Reservation released.',
  issue: 'Issue to receiver', receiver: 'Receiver on shift', noReceivers: 'No other staff member on shift can receive blood.', onShiftUntil: 'on shift until',
  transportRef: 'Transport box or carrier reference', issuedOk: 'Issued. The bedside checks are next.',
  ret: 'Return unit', condition: 'Condition code on return', returnedOk: 'Returned. A different person reviews it.',
  review: 'Review returned unit', backToStock: 'Back to stock', discard: 'Discard', storage: 'Approved storage code', reviewedOk: 'Review recorded.',
  checks: 'Bedside checks', serverChecks: 'The service checks the patient’s verified group, the compatibility rule and the crossmatch, and refuses anything that does not match.',
  invalid: 'Check the entries.', cancel: 'Cancel', confirm: 'Confirm', resend: 'Not confirmed: send again (same command, no duplicate).',
  notYet: 'Not yet available in Medicuria',
  states: { RECEIVED: 'Received', QUARANTINED: 'Quarantined', AVAILABLE: 'Available', RESERVED: 'Reserved', ISSUED: 'Issued', ADMINISTERED: 'Transfusing', RETURNED: 'Returned', DISCARDED: 'Discarded' } as W,
  codes: {
    stale_version: 'Someone changed this before you. It has been reloaded: check and try again.',
    second_person_required: 'A different person must do this second check.',
    maker_checker_denied: 'A different person must do this step.',
    lab_result_already_decided: 'This result has already been decided.', lab_result_expired: 'This result has expired.',
    patient_grouping_evidence_required: 'No verified blood group for this patient. Record and verify one first.',
    patient_grouping_conflict: 'The laboratory’s blood group results for this patient disagree. Resolve before reserving.',
    compatibility_policy_not_configured: 'Compatibility rules are not set up.', storage_policy_not_configured: 'Storage locations are not set up.',
    incompatible_unit: 'This unit is not compatible with the patient’s group under the hospital rules.',
    crossmatch_evidence_required: 'A verified crossmatch of this patient with this unit is required.',
    crossmatch_incompatible: 'The crossmatch is not compatible. Do not issue.',
    evidence_revoked_or_expired: 'The laboratory evidence or the rule was withdrawn or has expired.',
    custody_receiver_not_on_shift: 'The receiver is not on shift or cannot receive blood.',
    custody_receiver_must_be_independent: 'You cannot receive a unit you issue.',
    storage_not_approved: 'This storage code is not approved.', unit_expired: 'The unit has expired.',
    invalid_blood_reference: 'A code or value was not accepted.', invalid_blood_action: 'This action was not accepted.', invalid_range: 'The validity period is not accepted.',
    missing_required_identifier: 'A required entry is missing.', invalid_state_transition: 'This unit is no longer in that step. It has been reloaded.',
    payment_required: 'Not paid yet: send the patient to the cashier.', payment_price_missing: 'No price yet: the cashier must price it.',
    emergency_unit_not_allowed: 'This unit may not be given without a crossmatch, even in an emergency.', emergency_units_not_configured: 'The hospital has not chosen its emergency units yet.',
    emergency_release_used: 'The emergency release of this request is already used.', second_check_not_needed: 'This result needs no second check.',
    not_found: 'Not found.', idempotency_collision: 'This command was already used for something else. Try again.',
  } as W,
};
export type BbStrings = typeof en;

export const fr: BbStrings = {
  title: 'Banque de sang', labTitle: 'Groupage et épreuve de compatibilité', loading: 'Chargement…', retry: 'Réessayer', loadError: 'Chargement impossible. Réessayez.',
  open: 'Ouvrir', unit: 'Unité', patient: 'Patient', expires: 'Expire', expired: 'Expirée', state: 'Étape', none: '—',
  stock: 'Stock par groupe sanguin', stockNone: 'Aucune unité disponible.', usable: 'Utilisables', expiredCount: 'Expirées', soonest: 'Première à expirer',
  toReserve: 'Disponibles à réserver', toIssue: 'Réservées, en attente de délivrance', issued: 'Délivrées, pas encore commencées', toReview: 'Retournées, en attente de revue',
  noneToIssue: 'Aucune unité réservée.', noneIssued: 'Aucune unité délivrée.', noneToReview: 'Aucune unité retournée.',
  labWork: 'Résultats à vérifier', labWorkOpen: 'Ouvrir groupage et compatibilité', noLabWork: 'Aucun résultat en attente de second contrôle.',
  notConfigured: 'Les règles de la banque de sang ne sont pas configurées', notConfiguredDetail: 'La réservation et la délivrance restent bloquées tant que les règles de compatibilité et de stockage approuvées ne sont pas chargées dans les paramètres web.',
  noRequestList: 'Les demandes de sang des services ne forment pas une liste distincte sur le serveur : travaillez à partir des résultats et des unités réservées.',
  record: 'Saisir un résultat', kind: 'Type de résultat', grouping: 'Groupe sanguin', crossmatch: 'Épreuve de compatibilité', patientRef: 'Patient (scanner le bracelet ou coller la référence)',
  scanRefused: 'Ceci ne désigne pas un patient ici. Scannez le code complet du bracelet ; un numéro de patient n’est accepté que pour un patient déjà sur cette page.',
  patientRead: 'Patient lu', groupCode: 'Code du groupe sanguin', unitPick: 'Unité pour la compatibilité', resultCode: 'Code du résultat de compatibilité', acceptedCodes: 'Codes de résultat des règles de l’établissement',
  sampleRef: 'Référence de l’échantillon', validHours: 'Valable (heures)', save: 'Enregistrer le résultat', saved: 'Résultat enregistré. Une autre personne doit le vérifier.',
  verify: 'Vérifier', reject: 'Rejeter', revoke: 'Retirer', note: 'Note', reason: 'Code du motif', verified: 'Vérifié.', rejected: 'Rejeté.', revoked: 'Retiré.',
  recordedBy: 'Saisi', status: 'Statut',
  statuses: { RECORDED: 'En attente de second contrôle', VERIFIED: 'Vérifié', REJECTED: 'Rejeté', REVOKED: 'Retiré' },
  rejectNote: 'Une note d’au moins 3 caractères est nécessaire pour rejeter.',
  reservedFor: 'Réservée pour', requestRef: 'Référence de la demande', reserve: 'Réserver pour le patient', reserved: 'Réservée.',
  release: 'Libérer la réservation', releasedOk: 'Réservation libérée.',
  issue: 'Délivrer au destinataire', receiver: 'Destinataire en service', noReceivers: 'Aucun autre membre du personnel en service ne peut recevoir du sang.', onShiftUntil: 'en service jusqu’à',
  transportRef: 'Référence de la glacière ou du porteur', issuedOk: 'Délivrée. Les contrôles au chevet suivent.',
  ret: 'Retourner l’unité', condition: 'Code de l’état au retour', returnedOk: 'Retournée. Une autre personne la revoit.',
  review: 'Revoir l’unité retournée', backToStock: 'Remettre en stock', discard: 'Détruire', storage: 'Code de stockage approuvé', reviewedOk: 'Revue enregistrée.',
  checks: 'Contrôles au chevet', serverChecks: 'Le service vérifie le groupe vérifié du patient, la règle de compatibilité et l’épreuve de compatibilité, et refuse toute discordance.',
  invalid: 'Vérifiez les saisies.', cancel: 'Annuler', confirm: 'Confirmer', resend: 'Non confirmé : renvoyer (même commande, sans doublon).',
  notYet: 'Pas encore disponible dans Medicuria',
  states: { RECEIVED: 'Reçue', QUARANTINED: 'En quarantaine', AVAILABLE: 'Disponible', RESERVED: 'Réservée', ISSUED: 'Délivrée', ADMINISTERED: 'En transfusion', RETURNED: 'Retournée', DISCARDED: 'Détruite' },
  codes: {
    stale_version: 'Quelqu’un a modifié ceci avant vous. Rechargé : vérifiez et réessayez.',
    second_person_required: 'Une autre personne doit faire ce second contrôle.',
    maker_checker_denied: 'Une autre personne doit réaliser cette étape.',
    lab_result_already_decided: 'Ce résultat a déjà été décidé.', lab_result_expired: 'Ce résultat a expiré.',
    patient_grouping_evidence_required: 'Aucun groupe sanguin vérifié pour ce patient. Saisissez-en un et faites-le vérifier.',
    patient_grouping_conflict: 'Les résultats de groupage de ce patient se contredisent. À résoudre avant de réserver.',
    compatibility_policy_not_configured: 'Les règles de compatibilité ne sont pas configurées.', storage_policy_not_configured: 'Les lieux de stockage ne sont pas configurés.',
    incompatible_unit: 'Cette unité n’est pas compatible avec le groupe du patient selon les règles de l’établissement.',
    crossmatch_evidence_required: 'Une épreuve de compatibilité vérifiée de ce patient avec cette unité est requise.',
    crossmatch_incompatible: 'L’épreuve de compatibilité n’est pas compatible. Ne pas délivrer.',
    evidence_revoked_or_expired: 'La preuve du laboratoire ou la règle a été retirée ou a expiré.',
    custody_receiver_not_on_shift: 'Le destinataire n’est pas en service ou ne peut pas recevoir de sang.',
    custody_receiver_must_be_independent: 'Vous ne pouvez pas recevoir une unité que vous délivrez.',
    storage_not_approved: 'Ce code de stockage n’est pas approuvé.', unit_expired: 'L’unité est expirée.',
    invalid_blood_reference: 'Un code ou une valeur n’a pas été accepté.', invalid_blood_action: 'Cette action n’a pas été acceptée.', invalid_range: 'La période de validité n’est pas acceptée.',
    missing_required_identifier: 'Une saisie obligatoire manque.', invalid_state_transition: 'Cette unité n’est plus à cette étape. Elle a été rechargée.',
    payment_required: 'Pas encore payé : envoyez le patient à la caisse.', payment_price_missing: 'Pas encore de prix : la caisse doit le fixer.',
    emergency_unit_not_allowed: 'Cette poche ne peut pas être donnée sans épreuve de compatibilité, même en urgence.', emergency_units_not_configured: 'L’hôpital n’a pas encore choisi ses poches d’urgence.',
    emergency_release_used: 'La délivrance en urgence de cette demande est déjà utilisée.', second_check_not_needed: 'Ce résultat ne demande pas de second contrôle.',
    not_found: 'Introuvable.', idempotency_collision: 'Cette commande a déjà servi pour autre chose. Réessayez.',
  },
};

export function useBbT(): BbStrings {
  return useA11y().language === 'fr' ? fr : en;
}

export const bbErrorCode = answerCode;
export function bbError(t: BbStrings, e: unknown): string { return answerWords(t, t === fr, e); }
