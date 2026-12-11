import { ApiError } from '../api/client';
import { NotInMedicuria } from '../medicuria/gateway';
import { useA11y } from '../a11y/A11yProvider';

const en = {
  wardPatients: 'Ward patients', loading: 'Loading…', loadError: 'Could not load. Try again.', retry: 'Try again', noPatients: 'No patients on the ward.',
  bed: 'Bed', patientRef: 'Patient record', noObs: 'No observations yet', dosesDue: 'doses due', overdue: 'overdue', open: 'Open', admitted: 'In bed since',
  doseCountsUnavailable: 'Dose counts could not be read:',
  allergies: 'Allergies', allergiesNone: 'No known allergies', allergiesNotAssessed: 'Allergies not assessed yet', allergiesUnknown: 'Allergy status unknown',
  observations: 'Record observations', rr: 'Resp. rate /min', hr: 'Heart rate /min', sbp: 'Systolic BP mmHg',
  temp: 'Temperature °C', spo2: 'SpO2 %', onOxygen: 'On oxygen', onAir: 'Room air', avpu: 'Consciousness (AVPU)', save: 'Save observations',
  saved: 'Observations saved and sent for verification.', resume: 'The last save was not confirmed. Send again (same records, no duplicates).',
  ewsPreview: 'NEWS2 preview', ewsPreviewNote: 'Preview calculated on this phone from the values shown. Medicuria does not calculate it; follow the ward escalation protocol.',
  ewsIncomplete: 'enter all readings for a full score', latestVitals: 'Latest observations',
  bands: { low: 'Low', 'low-medium': 'Single extreme value', medium: 'Medium', high: 'High' },
  avpuWords: { A: 'Alert', C: 'New confusion', V: 'Voice', P: 'Pain', U: 'Unresponsive' },
  mar: 'Medication administration record', noDoses: 'No doses on the record.', safetyIncomplete: 'Safety information incomplete: the service will refuse doses until it is completed.',
  give: 'Check and give', notGiven: 'Not given', hold: 'Held', refuse: 'Refused', omit: 'Omitted', reason: 'Reason', chooseReason: 'Choose a reason',
  escalationRef: 'Escalation reference (who was told)', recordNotGiven: 'Record not given', charted: 'Dose recorded.',
  identity: 'Identity check', scanRef: 'Scanned code (wristband / product)', scanWhy: 'Why no scan', confirmCheck: 'Confirm bedside check',
  checkDone: 'Bedside check accepted.', checkValid: 'valid until', witnessNeeded: 'A second nurse must witness this dose on their own phone (Awaiting my witness).',
  checkWitness: 'Has it been witnessed?', notWitnessedYet: 'Not witnessed yet.', witnessed: 'Witnessed.', lateReason: 'Reason for late entry',
  recordGiven: 'Record dose given', cancel: 'Cancel', noPolicy: 'No active medication policy: identity methods and reasons are not configured.',
  scanWords: { SCANNER_UNAVAILABLE: 'Scanner unavailable', WRISTBAND_UNREADABLE: 'Wristband unreadable', PRODUCT_CODE_UNREADABLE: 'Product code unreadable', VERIFICATION_SERVICE_UNAVAILABLE: 'Verification service unavailable' },
  status: { DUE: 'Due', CHECKED: 'Checked', GIVEN: 'Given', ADMINISTERED: 'Given', HELD: 'Held', REFUSED: 'Refused', OMITTED: 'Omitted' } as Record<string, string>,
  late: 'Late',
  worklist: 'Doses due', worklistEmpty: 'No doses due in your care.', worklistMore: 'More doses than shown: narrow the list on the web.',
  witnessInbox: 'Awaiting my witness', witnessEmpty: 'No doses are waiting for your witness.', witness: 'Witness this dose', witnessDone: 'Witness recorded.',
  checkedAt: 'Checked', validUntil: 'Valid until', notDescribed: 'The order could not be described: check it on the chart before witnessing.',
  carePlans: 'Care plans', noCarePlans: 'No care plan for this stay.', revision: 'revision',
  handover: 'Handover', handoverEmpty: 'No handovers waiting for you.', acknowledge: 'Accept handover', acknowledged: 'Handover accepted.',
  reject: 'Reject handover', rejected: 'Handover rejected.', handoverPatient: 'Hand over this patient', receiver: 'Receiving nurse', chooseReceiver: 'Choose the receiving nurse',
  situation: 'Situation', background: 'Background', assessment: 'Assessment', recommendation: 'Recommendation', send: 'Send handover', sent: 'Handover sent.',
  carryDoses: 'Include doses due', sbarNeeded: 'Fill in all four SBAR parts and choose the receiving nurse.', staffUnavailable: 'The staff list could not be read:',
  myTasks: 'My tasks', tasksEmpty: 'No open tasks assigned to you.', due: 'Due', perform: 'Done', notDone: 'Not done', note: 'Note (optional)',
  taskDone: 'Task recorded as done.', taskNotDone: 'Task recorded as not done.',
  codes: {
    permission_denied: 'You do not have permission to do this.', witness_same_as_actor: 'The witness must be a different person from the nurse giving the dose.',
    check_not_own: 'Only the nurse who made the check can use it.', check_expired: 'The bedside check has expired. Check again.', check_required: 'A bedside check is needed first.',
    witness_required: 'This dose needs a second nurse to witness it.', witness_invalid: 'The witness is not valid for this check.',
    dose_already_recorded: 'This dose has already been recorded.', wrong_patient: 'Wrong patient: the service refused the dose.', wrong_medication: 'Wrong medication: the service refused the dose.',
    wrong_dose: 'Wrong dose: the service refused.', wrong_route: 'Wrong route: the service refused.', outside_time_window: 'Outside the time window for this dose.',
    order_not_active: 'The order is no longer active.', order_review_required: 'The order needs review before giving.', safety_inputs_incomplete: 'Safety information (e.g. allergies) is incomplete.',
    scan_reason_required: 'Give the reason no scan was possible.', late_entry_required: 'This dose is late: give the late-entry reason.', reason_not_allowed: 'That reason is not allowed by the policy.',
    escalation_required: 'This outcome must be escalated: give the escalation reference.', policy_unconfigured: 'No active medication policy is configured.',
    bedside_verification_unavailable: 'Bedside verification is unavailable.', invalid_check: 'The check details were not accepted.',
    not_on_shift: 'You are not on shift on this ward.', assignee_not_on_shift: 'The receiving nurse is not on shift.', not_designated_receiver: 'Only the receiving nurse can do this.',
    handover_open_exists: 'An open handover already exists for this patient.', version_conflict: 'Someone changed this first. Reload and try again.', task_state: 'The task can no longer be changed.',
    stale_version: 'Someone changed this first. Reload and try again.', module_not_authorized: 'This module is not enabled yet at this hospital.', not_found: 'Not found or not in your care.',
  } as Record<string, string>,
  refused: 'Refused by the service', notYet: 'Not available in Medicuria yet',
};

type WardStrings = typeof en;

const fr: WardStrings = {
  wardPatients: 'Patients hospitalisés', loading: 'Chargement…', loadError: 'Chargement impossible. Réessayez.', retry: 'Réessayer', noPatients: 'Aucun patient hospitalisé.',
  bed: 'Lit', patientRef: 'Dossier patient', noObs: 'Aucune constante', dosesDue: 'doses prévues', overdue: 'en retard', open: 'Ouvrir', admitted: 'Au lit depuis',
  doseCountsUnavailable: 'Nombre de doses illisible :',
  allergies: 'Allergies', allergiesNone: 'Aucune allergie connue', allergiesNotAssessed: 'Allergies pas encore évaluées', allergiesUnknown: 'Statut allergique inconnu',
  observations: 'Saisir les constantes', rr: 'Fréq. respiratoire /min', hr: 'Fréq. cardiaque /min', sbp: 'TA systolique mmHg',
  temp: 'Température °C', spo2: 'SpO2 %', onOxygen: 'Sous oxygène', onAir: 'Air ambiant', avpu: 'Conscience (AVPU)', save: 'Enregistrer les constantes',
  saved: 'Constantes enregistrées et soumises à vérification.', resume: 'Le dernier envoi n’a pas été confirmé. Renvoyez (mêmes données, sans doublon).',
  ewsPreview: 'Aperçu NEWS2', ewsPreviewNote: 'Aperçu calculé sur ce téléphone à partir des valeurs affichées. Medicuria ne le calcule pas ; suivez le protocole d’escalade du service.',
  ewsIncomplete: 'saisissez toutes les valeurs pour un score complet', latestVitals: 'Dernières constantes',
  bands: { low: 'Faible', 'low-medium': 'Valeur extrême isolée', medium: 'Moyen', high: 'Élevé' },
  avpuWords: { A: 'Éveillé', C: 'Confusion récente', V: 'Voix', P: 'Douleur', U: 'Aréactif' },
  mar: 'Feuille d’administration des médicaments', noDoses: 'Aucune dose sur la feuille.', safetyIncomplete: 'Informations de sécurité incomplètes : le service refusera les doses tant qu’elles ne sont pas complétées.',
  give: 'Vérifier et donner', notGiven: 'Non donnée', hold: 'Suspendue', refuse: 'Refusée', omit: 'Omise', reason: 'Motif', chooseReason: 'Choisissez un motif',
  escalationRef: 'Référence d’escalade (qui a été prévenu)', recordNotGiven: 'Enregistrer comme non donnée', charted: 'Dose enregistrée.',
  identity: 'Contrôle d’identité', scanRef: 'Code scanné (bracelet / produit)', scanWhy: 'Pourquoi pas de scan', confirmCheck: 'Confirmer le contrôle au chevet',
  checkDone: 'Contrôle au chevet accepté.', checkValid: 'valable jusqu’à', witnessNeeded: 'Un second infirmier doit témoigner cette dose sur son propre téléphone (En attente de mon témoignage).',
  checkWitness: 'Le témoin a-t-il validé ?', notWitnessedYet: 'Pas encore témoigné.', witnessed: 'Témoigné.', lateReason: 'Motif de saisie tardive',
  recordGiven: 'Enregistrer la dose donnée', cancel: 'Annuler', noPolicy: 'Aucune politique médicamenteuse active : méthodes d’identité et motifs non configurés.',
  scanWords: { SCANNER_UNAVAILABLE: 'Lecteur indisponible', WRISTBAND_UNREADABLE: 'Bracelet illisible', PRODUCT_CODE_UNREADABLE: 'Code produit illisible', VERIFICATION_SERVICE_UNAVAILABLE: 'Service de vérification indisponible' },
  status: { DUE: 'Prévue', CHECKED: 'Contrôlée', GIVEN: 'Donnée', ADMINISTERED: 'Donnée', HELD: 'Suspendue', REFUSED: 'Refusée', OMITTED: 'Omise' },
  late: 'En retard',
  worklist: 'Doses prévues', worklistEmpty: 'Aucune dose prévue pour vos patients.', worklistMore: 'Plus de doses que celles affichées : affinez sur le web.',
  witnessInbox: 'En attente de mon témoignage', witnessEmpty: 'Aucune dose n’attend votre témoignage.', witness: 'Témoigner cette dose', witnessDone: 'Témoignage enregistré.',
  checkedAt: 'Contrôlée', validUntil: 'Valable jusqu’à', notDescribed: 'La prescription n’a pas pu être décrite : vérifiez-la au dossier avant de témoigner.',
  carePlans: 'Plans de soins', noCarePlans: 'Aucun plan de soins pour ce séjour.', revision: 'révision',
  handover: 'Transmissions', handoverEmpty: 'Aucune transmission ne vous attend.', acknowledge: 'Accepter la transmission', acknowledged: 'Transmission acceptée.',
  reject: 'Refuser la transmission', rejected: 'Transmission refusée.', handoverPatient: 'Transmettre ce patient', receiver: 'Infirmier destinataire', chooseReceiver: 'Choisissez l’infirmier destinataire',
  situation: 'Situation', background: 'Contexte', assessment: 'Évaluation', recommendation: 'Recommandation', send: 'Envoyer la transmission', sent: 'Transmission envoyée.',
  carryDoses: 'Inclure les doses prévues', sbarNeeded: 'Remplissez les quatre parties SBAR et choisissez l’infirmier destinataire.', staffUnavailable: 'La liste du personnel est illisible :',
  myTasks: 'Mes tâches', tasksEmpty: 'Aucune tâche ouverte qui vous est assignée.', due: 'Échéance', perform: 'Faite', notDone: 'Non faite', note: 'Note (facultative)',
  taskDone: 'Tâche enregistrée comme faite.', taskNotDone: 'Tâche enregistrée comme non faite.',
  codes: {
    permission_denied: 'Vous n’avez pas l’autorisation de faire ceci.', witness_same_as_actor: 'Le témoin doit être une autre personne que l’infirmier qui donne la dose.',
    check_not_own: 'Seul l’infirmier qui a fait le contrôle peut l’utiliser.', check_expired: 'Le contrôle au chevet a expiré. Refaites-le.', check_required: 'Un contrôle au chevet est d’abord nécessaire.',
    witness_required: 'Cette dose exige le témoignage d’un second infirmier.', witness_invalid: 'Le témoignage n’est pas valable pour ce contrôle.',
    dose_already_recorded: 'Cette dose est déjà enregistrée.', wrong_patient: 'Mauvais patient : le service a refusé la dose.', wrong_medication: 'Mauvais médicament : le service a refusé la dose.',
    wrong_dose: 'Mauvaise dose : le service a refusé.', wrong_route: 'Mauvaise voie : le service a refusé.', outside_time_window: 'Hors de la fenêtre horaire de cette dose.',
    order_not_active: 'La prescription n’est plus active.', order_review_required: 'La prescription doit être revue avant administration.', safety_inputs_incomplete: 'Les informations de sécurité (ex. allergies) sont incomplètes.',
    scan_reason_required: 'Indiquez pourquoi le scan était impossible.', late_entry_required: 'Cette dose est en retard : indiquez le motif de saisie tardive.', reason_not_allowed: 'Ce motif n’est pas autorisé par la politique.',
    escalation_required: 'Ce résultat doit être escaladé : indiquez la référence d’escalade.', policy_unconfigured: 'Aucune politique médicamenteuse active n’est configurée.',
    bedside_verification_unavailable: 'La vérification au chevet est indisponible.', invalid_check: 'Les données du contrôle n’ont pas été acceptées.',
    not_on_shift: 'Vous n’êtes pas en service dans ce service.', assignee_not_on_shift: 'L’infirmier destinataire n’est pas en service.', not_designated_receiver: 'Seul l’infirmier destinataire peut faire ceci.',
    handover_open_exists: 'Une transmission ouverte existe déjà pour ce patient.', version_conflict: 'Quelqu’un a modifié ceci avant vous. Rechargez et réessayez.', task_state: 'La tâche ne peut plus être modifiée.',
    stale_version: 'Quelqu’un a modifié ceci avant vous. Rechargez et réessayez.', module_not_authorized: 'Ce module n’est pas encore activé dans cet établissement.', not_found: 'Introuvable ou hors de vos patients.',
  },
  refused: 'Refusé par le service', notYet: 'Pas encore disponible dans Medicuria',
};

export function useWardT(): WardStrings {
  return useA11y().language === 'fr' ? fr : en;
}

/** The server's refusal in words: a known code is translated, an unknown one is shown with its code. Never hidden. */
export function wardError(t: WardStrings, e: unknown): string {
  if (e instanceof NotInMedicuria) return `${t.notYet}: ${e.feature}`;
  if (e instanceof ApiError) {
    const data = e.data as { code?: unknown; detail?: unknown } | undefined;
    const code = data && typeof data.code === 'string' ? data.code : null;
    if (code && t.codes[code]) return t.codes[code];
    return `${t.refused} (${e.status}${code ? ` ${code}` : ''}): ${e.message}`;
  }
  return e instanceof Error ? e.message : t.loadError;
}
