/** Words of the ward pages, in English and French, with the reason of each refusal. */
import { answerWords } from './answers';
import { useA11y } from '../a11y/A11yProvider';
import { unnamed, type People } from '../drawn/wire/doctor/common';
import type { Ctx } from '../drawn/wire/types';
import { join } from '../drawn/wire/util';

export const en = {
  wardPatients: 'Ward patients', loading: 'Loading…', loadError: 'Could not load. Try again.', retry: 'Try again', noPatients: 'No patients on the ward.',
  bed: 'Bed', noObs: 'No observations yet', dosesDue: 'doses due', overdue: 'overdue', open: 'Open', admitted: 'In bed since',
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
  escalationRef: 'Who was told (at least 6 letters)', reviewAt: 'Look again at (HH:MM)', recordNotGiven: 'Not given', charted: 'Dose recorded.',
  identity: 'Identity check', scanRef: 'Scanned code (wristband / product)', scanWhy: 'Why no scan', confirmCheck: 'Confirm check',
  checkDone: 'Bedside check accepted.', checkValid: 'valid until', witnessNeeded: 'A second nurse must witness this dose on their own phone (Awaiting my witness).',
  checkWitness: 'Check witness', notWitnessedYet: 'Not witnessed yet.', witnessed: 'Witnessed.', lateReason: 'Reason for late entry',
  batch: 'Batch number', expiry: 'Expiry (month/year, for example 06/2027)', site: 'Where on the body', optional: '(optional)',
  detailProblem: { batch: 'Enter the batch number, and the expiry as month/year.', expired: 'This pack has expired. Do not give it.', site: 'Choose where on the body.', reason: 'Write why it is not known.' },
  unknown: 'Not known', unknownAsk: 'Batch, expiry or place missing?', unknownWhy: 'Why (label torn, brought by the family…)',
  recordGiven: 'Dose given', cancel: 'Cancel', noPolicy: 'No active medication policy: identity methods and reasons are not configured.',
  scanWords: { SCANNER_UNAVAILABLE: 'Scanner unavailable', WRISTBAND_UNREADABLE: 'Wristband unreadable', PRODUCT_CODE_UNREADABLE: 'Product code unreadable', VERIFICATION_SERVICE_UNAVAILABLE: 'Verification service unavailable' },
  givenLate: 'Given late',
  status: { DUE: 'Due', CHECKED: 'Checked', GIVEN: 'Given', ADMINISTERED: 'Given', HELD: 'Held', REFUSED: 'Refused', OMITTED: 'Omitted', REPLACED: 'New time given', STOPPED: 'Stopped' } as Record<string, string>,
  late: 'Late',
  worklist: 'Doses due', worklistEmpty: 'No doses due in your care.', worklistMore: 'More doses than shown: narrow the list on the web.',
  witnessInbox: 'Awaiting my witness', witnessEmpty: 'No doses are waiting for your witness.', witness: 'Witness this dose', witnessDone: 'Witness recorded.', witnessSaw: 'Did you see this dose prepared and given?',
  checkedAt: 'Checked', validUntil: 'Valid until', notDescribed: 'The order could not be described: check it on the chart before witnessing.',
  carePlans: 'Care plans', noCarePlans: 'No care plan for this stay.', revision: 'revision',
  handover: 'Handover', handoverEmpty: 'No handovers waiting for you.', acknowledge: 'Accept', acknowledged: 'Handover accepted.',
  reject: 'Refuse', rejected: 'Handover rejected.', handoverPatientTitle: 'Hand over this patient', handoverPatient: 'Hand over', receiver: 'Receiving nurse', chooseReceiver: 'Choose the receiving nurse',
  situation: 'Situation', background: 'Background', assessment: 'Assessment', recommendation: 'Recommendation', send: 'Send', sent: 'Handover sent.',
  carryDoses: 'Include doses due', sbarNeeded: 'Fill in all four SBAR parts and choose the receiving nurse.', staffUnavailable: 'The staff list could not be read:',
  myTasks: 'My tasks', tasksEmpty: 'No open tasks assigned to you.', due: 'Due', perform: 'Done', notDone: 'Not done', note: 'Note (optional)',
  taskDone: 'Task recorded as done.', taskNotDone: 'Task recorded as not done.',
  codes: {
    permission_denied: 'You do not have permission to do this.', witness_same_as_actor: 'The witness must be a different person from the nurse giving the dose.',
    check_not_own: 'Only the nurse who made the check can use it.', check_expired: 'The bedside check has expired. Check again.', check_required: 'A bedside check is needed first.',
    batch_and_expiry_required: 'Enter the batch number, and the expiry as month/year.', site_required: 'Choose where on the body.',
    witness_required: 'This dose needs a second nurse to witness it.', witness_invalid: 'The witness is not valid for this check.',
    dose_already_recorded: 'This dose has already been recorded.', wrong_patient: 'Wrong patient: the service refused the dose.', wrong_medication: 'Wrong medication: the service refused the dose.',
    wrong_dose: 'Wrong dose: the service refused.', wrong_route: 'Wrong route: the service refused.', outside_time_window: 'Outside the time window for this dose.',
    order_not_active: 'The order is no longer active.', order_review_required: 'The order needs review before giving.', safety_inputs_incomplete: 'Safety information (e.g. allergies) is incomplete.',
    scan_reason_required: 'Give the reason no scan was possible.', late_entry_required: 'This dose is late: give the late-entry reason.', reason_not_allowed: 'That reason is not allowed by the policy.',
    escalation_required: 'This must be reported: write who was told and when to look again.', policy_unconfigured: 'No active medication policy is configured.',
    bedside_verification_unavailable: 'Bedside verification is unavailable.', invalid_check: 'The check details were not accepted.',
    not_on_shift: 'You are not on shift on this ward.', assignee_not_on_shift: 'The receiving nurse is not on shift.', not_designated_receiver: 'Only the receiving nurse can do this.',
    handover_open_exists: 'An open handover already exists for this patient.', version_conflict: 'Someone changed this first. Reload and try again.', task_state: 'The task can no longer be changed.',
    stale_version: 'Someone changed this first. Reload and try again.', module_not_authorized: 'This module is not enabled yet at this hospital.', not_found: 'Not found or not in your care.',
    stale_revision: 'The patient’s safety information changed after the check. Check again at the bedside.', command_id_reused: 'An earlier entry may already be recorded. Close this dose and look at the list before you record again.',
    dose_too_late: 'The time allowed for this dose has passed. If it was already given, record it on the computer with the real time. If it was not given, ask the doctor for a new time.', dose_replaced: 'The doctor gave this dose a new time. If it was already given, do not give it again; tell the doctor. If not, go back to the list and use the new one.',
    medication_withdrawn: 'This medicine has been withdrawn. Do not give it; tell the doctor.', no_active_privilege: 'Your registration for this act is not recorded, or is no longer valid. Ask Human Resources to record it on the page “Professional registrations and privileges”, or the hospital director to turn on “Work by approved job” on the page “Hospital HR rules”.',
    handover_needs_shift: 'The timetable gives you no shift now, so you cannot hand over. Ask the person in charge of the timetable.', withheld_by_hr: 'Your work is on hold in the staff file. See human resources.',
    invalid_administration: 'The dose details were not accepted. Check the date and time of this phone.', invalid_outcome: 'The entry was not accepted. Check the date and time of this phone, and who was told.',
  } as Record<string, string>,
  bedsUnread: 'The beds could not be read, so a dose may not open from here.',
  allergiesNoActive: 'No active allergy on the record',
  states: {
    CAPTURED: 'Recorded', PENDING: 'Waiting to be checked', VERIFIED: 'Checked', CORRECTED: 'Corrected', INVALIDATED: 'Cancelled', REJECTED: 'Rejected',
    DRAFT: 'Draft', ACTIVE: 'Active', REVISED: 'Revised', COMPLETED: 'Completed', CANCELLED: 'Cancelled', SUBMITTED: 'Waiting for your answer', ACKNOWLEDGED: 'Accepted', WITHDRAWN: 'Withdrawn',
  } as Record<string, string>,
  notYet: 'Not available in Medicuria yet',
};

type WardStrings = typeof en;

export const fr: WardStrings = {
  wardPatients: 'Patients hospitalisés', loading: 'Chargement…', loadError: 'Chargement impossible. Réessayez.', retry: 'Réessayer', noPatients: 'Aucun patient hospitalisé.',
  bed: 'Lit', noObs: 'Aucune constante', dosesDue: 'doses prévues', overdue: 'en retard', open: 'Ouvrir', admitted: 'Au lit depuis',
  doseCountsUnavailable: 'Nombre de doses illisible :',
  allergies: 'Allergies', allergiesNone: 'Aucune allergie connue', allergiesNotAssessed: 'Allergies pas encore évaluées', allergiesUnknown: 'Statut allergique inconnu',
  observations: 'Saisir les constantes', rr: 'Fréq. respiratoire /min', hr: 'Fréq. cardiaque /min', sbp: 'TA systolique mmHg',
  temp: 'Température °C', spo2: 'SpO2 %', onOxygen: 'Sous oxygène', onAir: 'Air ambiant', avpu: 'Conscience (AVPU)', save: 'Enregistrer',
  saved: 'Constantes enregistrées et soumises à vérification.', resume: 'Le dernier envoi n’a pas été confirmé. Renvoyez (mêmes données, sans doublon).',
  ewsPreview: 'Aperçu NEWS2', ewsPreviewNote: 'Aperçu calculé sur ce téléphone à partir des valeurs affichées. Medicuria ne le calcule pas ; suivez le protocole d’escalade du service.',
  ewsIncomplete: 'saisissez toutes les valeurs pour un score complet', latestVitals: 'Dernières constantes',
  bands: { low: 'Faible', 'low-medium': 'Valeur extrême isolée', medium: 'Moyen', high: 'Élevé' },
  avpuWords: { A: 'Éveillé', C: 'Confusion récente', V: 'Voix', P: 'Douleur', U: 'Aréactif' },
  mar: 'Feuille d’administration des médicaments', noDoses: 'Aucune dose sur la feuille.', safetyIncomplete: 'Informations de sécurité incomplètes : le service refusera les doses tant qu’elles ne sont pas complétées.',
  give: 'Vérifier et donner', notGiven: 'Non donnée', hold: 'Suspendue', refuse: 'Refusée', omit: 'Omise', reason: 'Motif', chooseReason: 'Choisissez un motif',
  escalationRef: 'Qui a été prévenu (au moins 6 lettres)', reviewAt: 'Revoir à (HH:MM)', recordNotGiven: 'Non donnée', charted: 'Dose enregistrée.',
  identity: 'Contrôle d’identité', scanRef: 'Code scanné (bracelet / produit)', scanWhy: 'Pourquoi pas de scan', confirmCheck: 'Confirmer contrôle',
  checkDone: 'Contrôle au chevet accepté.', checkValid: 'valable jusqu’à', witnessNeeded: 'Un second infirmier doit témoigner cette dose sur son propre téléphone (En attente de mon témoignage).',
  checkWitness: 'Vérifier le témoin', notWitnessedYet: 'Pas encore témoigné.', witnessed: 'Témoigné.', lateReason: 'Motif de saisie tardive',
  batch: 'Numéro de lot', expiry: 'Péremption (mois/année, par exemple 06/2027)', site: 'Endroit du corps', optional: '(facultatif)',
  detailProblem: { batch: 'Saisissez le numéro de lot et la péremption (mois/année).', expired: 'Cette boîte est périmée. Ne la donnez pas.', site: 'Choisissez l’endroit du corps.', reason: 'Écrivez pourquoi ce n’est pas connu.' },
  unknown: 'Non connu', unknownAsk: 'Lot, péremption ou endroit manquant ?', unknownWhy: 'Pourquoi (étiquette déchirée, apporté par la famille…)',
  recordGiven: 'Dose donnée', cancel: 'Annuler', noPolicy: 'Aucune politique médicamenteuse active : méthodes d’identité et motifs non configurés.',
  scanWords: { SCANNER_UNAVAILABLE: 'Lecteur indisponible', WRISTBAND_UNREADABLE: 'Bracelet illisible', PRODUCT_CODE_UNREADABLE: 'Code produit illisible', VERIFICATION_SERVICE_UNAVAILABLE: 'Service de vérification indisponible' },
  givenLate: 'Donnée en retard',
  status: { DUE: 'Prévue', CHECKED: 'Contrôlée', GIVEN: 'Donnée', ADMINISTERED: 'Donnée', HELD: 'Suspendue', REFUSED: 'Refusée', OMITTED: 'Omise', REPLACED: 'Nouvelle heure donnée', STOPPED: 'Arrêtée' },
  late: 'En retard',
  worklist: 'Doses prévues', worklistEmpty: 'Aucune dose prévue pour vos patients.', worklistMore: 'Plus de doses que celles affichées : affinez sur le web.',
  witnessInbox: 'En attente de mon témoignage', witnessEmpty: 'Aucune dose n’attend votre témoignage.', witness: 'Témoigner cette dose', witnessDone: 'Témoignage enregistré.', witnessSaw: 'Avez-vous vu préparer et donner cette dose ?',
  checkedAt: 'Contrôlée', validUntil: 'Valable jusqu’à', notDescribed: 'La prescription n’a pas pu être décrite : vérifiez-la au dossier avant de témoigner.',
  carePlans: 'Plans de soins', noCarePlans: 'Aucun plan de soins pour ce séjour.', revision: 'révision',
  handover: 'Transmissions', handoverEmpty: 'Aucune transmission ne vous attend.', acknowledge: 'Accepter', acknowledged: 'Transmission acceptée.',
  reject: 'Refuser', rejected: 'Transmission refusée.', handoverPatientTitle: 'Transmettre ce patient', handoverPatient: 'Transmettre', receiver: 'Infirmier destinataire', chooseReceiver: 'Choisissez l’infirmier destinataire',
  situation: 'Situation', background: 'Contexte', assessment: 'Évaluation', recommendation: 'Recommandation', send: 'Envoyer', sent: 'Transmission envoyée.',
  carryDoses: 'Inclure les doses prévues', sbarNeeded: 'Remplissez les quatre parties SBAR et choisissez l’infirmier destinataire.', staffUnavailable: 'La liste du personnel est illisible :',
  myTasks: 'Mes tâches', tasksEmpty: 'Aucune tâche ouverte qui vous est assignée.', due: 'Échéance', perform: 'Faite', notDone: 'Non faite', note: 'Note (facultative)',
  taskDone: 'Tâche enregistrée comme faite.', taskNotDone: 'Tâche enregistrée comme non faite.',
  codes: {
    permission_denied: 'Vous n’avez pas l’autorisation de faire ceci.', witness_same_as_actor: 'Le témoin doit être une autre personne que l’infirmier qui donne la dose.',
    check_not_own: 'Seul l’infirmier qui a fait le contrôle peut l’utiliser.', check_expired: 'Le contrôle au chevet a expiré. Refaites-le.', check_required: 'Un contrôle au chevet est d’abord nécessaire.',
    batch_and_expiry_required: 'Saisissez le numéro de lot et la péremption (mois/année).', site_required: 'Choisissez l’endroit du corps.',
    witness_required: 'Cette dose exige le témoignage d’un second infirmier.', witness_invalid: 'Le témoignage n’est pas valable pour ce contrôle.',
    dose_already_recorded: 'Cette dose est déjà enregistrée.', wrong_patient: 'Mauvais patient : le service a refusé la dose.', wrong_medication: 'Mauvais médicament : le service a refusé la dose.',
    wrong_dose: 'Mauvaise dose : le service a refusé.', wrong_route: 'Mauvaise voie : le service a refusé.', outside_time_window: 'Hors de la fenêtre horaire de cette dose.',
    order_not_active: 'La prescription n’est plus active.', order_review_required: 'La prescription doit être revue avant administration.', safety_inputs_incomplete: 'Les informations de sécurité (ex. allergies) sont incomplètes.',
    scan_reason_required: 'Indiquez pourquoi le scan était impossible.', late_entry_required: 'Cette dose est en retard : indiquez le motif de saisie tardive.', reason_not_allowed: 'Ce motif n’est pas autorisé par la politique.',
    escalation_required: 'Ceci doit être signalé : indiquez qui a été prévenu et quand revoir le patient.', policy_unconfigured: 'Aucune politique médicamenteuse active n’est configurée.',
    bedside_verification_unavailable: 'La vérification au chevet est indisponible.', invalid_check: 'Les données du contrôle n’ont pas été acceptées.',
    not_on_shift: 'Vous n’êtes pas en service dans ce service.', assignee_not_on_shift: 'L’infirmier destinataire n’est pas en service.', not_designated_receiver: 'Seul l’infirmier destinataire peut faire ceci.',
    handover_open_exists: 'Une transmission ouverte existe déjà pour ce patient.', version_conflict: 'Quelqu’un a modifié ceci avant vous. Rechargez et réessayez.', task_state: 'La tâche ne peut plus être modifiée.',
    stale_version: 'Quelqu’un a modifié ceci avant vous. Rechargez et réessayez.', module_not_authorized: 'Ce module n’est pas encore activé dans cet établissement.', not_found: 'Introuvable ou hors de vos patients.',
    stale_revision: 'Les informations de sécurité du patient ont changé après le contrôle. Refaites le contrôle au chevet.', command_id_reused: 'Une saisie précédente est peut-être déjà enregistrée. Fermez cette dose et regardez la liste avant d’enregistrer à nouveau.',
    dose_too_late: 'Le délai permis pour cette dose est dépassé. Si elle a déjà été donnée, enregistrez-la sur l’ordinateur avec l’heure réelle. Si elle n’a pas été donnée, demandez une nouvelle heure au médecin.', dose_replaced: 'Le médecin a donné une nouvelle heure à cette dose. Si elle a déjà été donnée, ne la donnez pas une nouvelle fois ; prévenez le médecin. Sinon, revenez à la liste et prenez la nouvelle.',
    medication_withdrawn: 'Ce médicament a été retiré. Ne le donnez pas ; prévenez le médecin.', no_active_privilege: 'Votre inscription pour cet acte n’est pas enregistrée, ou n’est plus valable. Demandez aux ressources humaines de l’enregistrer dans la page « Inscriptions professionnelles et privilèges », ou à la direction d’activer « Exercice selon le poste approuvé » dans la page « Règles RH de l’hôpital ».',
    handover_needs_shift: 'Le planning ne vous donne aucune garde maintenant : vous ne pouvez pas transmettre. Voyez le responsable du planning.', withheld_by_hr: 'Votre activité est suspendue dans le dossier du personnel. Voyez les ressources humaines.',
    invalid_administration: 'Les détails de la dose n’ont pas été acceptés. Vérifiez la date et l’heure de ce téléphone.', invalid_outcome: 'La saisie n’a pas été acceptée. Vérifiez la date et l’heure de ce téléphone, et la personne prévenue.',
  },
  bedsUnread: 'Les lits n’ont pas pu être lus : une dose peut ne pas s’ouvrir d’ici.',
  allergiesNoActive: 'Aucune allergie active au dossier',
  states: {
    CAPTURED: 'Enregistrée', PENDING: 'À vérifier', VERIFIED: 'Vérifiée', CORRECTED: 'Corrigée', INVALIDATED: 'Annulée', REJECTED: 'Refusée',
    DRAFT: 'Brouillon', ACTIVE: 'Actif', REVISED: 'Révisé', COMPLETED: 'Terminé', CANCELLED: 'Annulé', SUBMITTED: 'En attente de votre réponse', ACKNOWLEDGED: 'Acceptée', WITHDRAWN: 'Retirée',
  },
  notYet: 'Pas encore disponible dans Medicuria',
};

export function useWardT(): WardStrings {
  return useA11y().language === 'fr' ? fr : en;
}

/** Name, age and sex of a patient on a bedside or theatre page. A name that could not be read is said: a reference is no proof of who this is. */
export function patientLine(who: People | null, patientId: string, ctx: Ctx): string {
  const p = who?.(patientId);
  return p && p.name !== unnamed(patientId, ctx) ? join(p.name, p.line) : ctx.lang === 'fr' ? 'Nom non lu' : 'Name not read';
}

/** The server's refusal in words: a known code in this screen's words, anything else in general plain words. Never hidden. */
export function wardError(t: WardStrings, e: unknown): string { return answerWords(t, t === fr, e); }
