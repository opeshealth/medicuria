/** Words of the laboratory bench in English and French. */
import { errorWords } from '../drawn/useLoad';
import { ApiError } from '../api/client';
import { NotInMedicuria } from '../medicuria/gateway';
import { useA11y } from '../a11y/A11yProvider';
import { TUBE, label, say } from '../drawn/wire/lab/common';
import { refusalWords } from '../drawn/wire/util';

const en = {
  loading: 'Loading…', loadError: 'Could not load. Try again.', retry: 'Try again', none: 'Nothing here.',
  bench: 'Bench: received specimens', benchEmpty: 'No received specimen waiting for results.', toAccept: 'Orders to accept', acceptEmpty: 'No order waiting.',
  accept: 'Accept order', accepted: 'Order accepted. Specimens are ready to collect.', tests: 'Tests', results: 'results',
  entered: 'entered', verified: 'verified', open: 'Open',
  specimens: 'Specimens', container: 'Container', status: 'Status',
  st: { AWAITING_COLLECTION: 'To collect', COLLECTED: 'Collected, to receive', RECEIVED: 'Received', REJECTED: 'Rejected' } as Record<string, string>,
  replaces: 'Recollection of a rejected specimen',
  collectTitle: 'Collect specimen', collect: 'Collect', idCheck: 'Patient identity check (at least two)', ids: { NAME: 'Full name', BIRTH_DATE: 'Date of birth', HOSPITAL_NUMBER: 'Hospital number', NATIONAL_ID: 'National ID' } as Record<string, string>,
  readback: 'Read the label back (accession number)', readbackHint: 'Type the number printed on the tube label', containerCode: 'Container code (tube type)',
  needTwo: 'Check at least two different identifiers.', readbackWrong: 'The label number does not have the right form (LAB + 10 characters).', needContainer: 'Enter the container code.',
  collected: 'Specimen collected. A second person must receive it in the lab.',
  receive: 'Receive specimen', conditionOk: 'Specimen condition acceptable', conditionNo: 'Not acceptable: reject instead', received: 'Specimen received.',
  youCollected: 'You collected this specimen: another person must receive it (the service refuses your own receipt).',
  rejectTitle: 'Reject specimen', reject: 'Reject', reason: 'Rejection reason', note: 'Note (optional)', rejected: 'Specimen rejected. A recollection specimen was created.', noReasons: 'No rejection reasons are configured at this hospital.',
  enter: 'Enter results', value: 'Value', unit: 'Unit', kind: 'Kind', kinds: { QUANTITY: 'Number', TEXT: 'Text', NOT_PERFORMED: 'Not performed' } as Record<string, string>,
  save: 'Save result', saved: 'Result saved. A second person verifies it.', correct: 'Correct (supersede)', superseded: 'Result corrected.', current: 'Current',
  needValue: 'Enter a value.', needUnit: 'A number needs its unit.', notNumber: 'Enter a number.', needNotDone: 'Write in a few words why it was not done.', tooLong: 'Keep it under 400 letters.', noPanel: 'This test has no analyte list in the hospital configuration.',
  sendAgain: 'Send again', resume: 'The last send was not confirmed. Send again (same command, no duplicate).',
  critical: 'Critical results', criticalEmpty: 'No open critical result.', due: 'Call by', attempts: 'contact attempts', escalated: 'Escalated',
  attemptTitle: 'Record contact attempt', attempt: 'Record call', method: 'How', outcome: 'Outcome', reachedId: 'Clinician reached', attemptSaved: 'Contact attempt recorded.',
  methods: { PHONE: 'Telephone', PAGER: 'Pager', IN_PERSON: 'In person', SECURE_MESSAGE: 'Secure message' } as Record<string, string>,
  outcomes: { REACHED: 'Reached the clinician', NO_ANSWER: 'No answer', LEFT_MESSAGE: 'Left a message', WRONG_CONTACT: 'Wrong contact' } as Record<string, string>,
  ackIsClinician: 'The clinician who receives the call acknowledges it on their own phone with read-back.',
  needAttempt: 'Choose how and the outcome.', needReceiver: 'Choose the clinician reached.',
  priorities: { URGENT: 'Urgent', ASAP: 'As soon as possible', STAT: 'Emergency' } as Record<string, string>,
  flags: { CRITICAL_MARKED: 'Critical', CRITICAL_LOW: 'Critically low', CRITICAL_HIGH: 'Critically high' } as Record<string, string>,
  codes: {
    payment_required: 'Not paid yet: send the patient to the cashier.',
    payment_price_missing: 'No price yet: the cashier must price it.',
    command_id_reused: 'The first sending had already arrived with other values. Open the record again and check what is written.',
    patient_deceased: 'This patient is recorded as deceased.',
    patient_merged: 'This patient record was merged with another one. Open the other record.',
    acceptance_required: 'This analyser result must be accepted first. Then another person validates it.',
    phone_ack_off: 'This hospital does not let the laboratory close a result by telephone. The doctor must confirm it.',
    manager_validation_off: 'This hospital does not let the laboratory manager validate or release results. Another qualified person must do it.',
    verifier_not_qualified: 'You are not recorded as qualified to validate this result. Ask a qualified colleague.',
    supervisor_required: 'A laboratory supervisor must do this step.',
    self_review_refused: 'You made this proposal: another person must approve it.',
    qc_failed: 'A quality control of this analyser failed. Run it again at the same level and pass it before entering patient results.',
    analyzer_or_method_required: 'A machine of the laboratory failed its quality control. Write the method if this was done by hand. If it was done on an analyser, enter it on the computer.',
    analyzer_out_of_service: 'This analyser is out of service. Do not use it for patient results.',
    analyzer_not_registered: 'This analyser is not registered in the laboratory.',
    result_already_entered: 'A result is already entered for this line. Open the request to see or correct it.',
    result_already_verified: 'This result is already validated.',
    already_decided: 'Somebody already decided this.',
    amendment_pending: 'A correction of this result already waits to be validated.',
    no_verified_amendment: 'Validate the corrected result before releasing the corrected report.',
    report_already_exists: 'This report is already released. Check the list.',
    report_superseded: 'A newer report exists. Open the list again.',
    specimen_has_results: 'A value of this sample is already validated, so the sample cannot be refused. Correct the result instead.',
    critical_notification_missing: 'The critical alert of this result is missing. Tell the laboratory manager.',
    panel_definition_required: 'The hospital has not listed what this test measures. Tell the laboratory manager.',
    read_back_required: 'The value must be read back first.',
    not_recipient: 'This critical result is for another doctor.',
    sendout_state: 'This send-out has already moved to another step. Check the list.',
    outside_lab_not_active: 'This outside laboratory is not approved or no longer used. Choose another one.',
    report_mismatch: 'A report that does not match the patient and the request cannot be kept. Call the outside laboratory.',
    invalid_sendout: 'Check the test, the reason, the date and the texts of this send-out.',
    message_state: 'Somebody already dealt with this analyser message.',
    task_state: 'This task has already moved on. Check the list.',
    not_assignee: 'This task was given to somebody else.',
    invalid_note: 'The note is too long or empty.',
    invalid_qc: 'Check the control: the value, the lot, the time and the outcome.',
    invalid_equipment: 'Check the texts and the date for this analyser.',
    invalid_task: 'Check the task: its text, its kind and its date.',
    self_receipt_refused: 'You collected this specimen: another person must receive it.', label_mismatch: 'The label read back does not match this specimen.',
    invalid_collection: 'Collection details not accepted: check identifiers, label and container.', invalid_collection_time: 'The collection time is not valid.',
    specimen_state: 'This specimen has already moved on. Reload.', order_state: 'The order is not in a state that allows this.', condition_not_acceptable: 'Condition not acceptable: reject the specimen.',
    invalid_receipt: 'The label number is not valid.', invalid_reason: 'The reason or note is not valid.', reason_not_configured: 'This reason is not configured at this hospital.',
    specimen_not_received: 'The specimen must be received first.', test_not_ordered: 'This test was not ordered.', invalid_result: 'The value was not accepted (check kind, value and unit).',
    analyte_not_in_panel: 'This analyte is not part of the test.', result_state: 'This result can no longer be changed.', invalid_observed_time: 'The observation time is not valid.',
    separation_of_duties: 'You did an earlier step of this result. Another person must do this one.', results_incomplete: 'Every result must be verified before release.',
    invalid_attempt: 'Choose a contact method and outcome.', receiver_required: 'Name the person who was told.', notification_closed: 'This critical result is already closed.',
    stale_version: 'Someone changed this before you. Reload and try again.', conflict: 'Someone changed this before you. Reload and try again.',
    not_found: 'Not found or outside your patients.', permission_denied: 'You do not have permission to do this.', invalid_request: 'The request was not accepted.',
  } as Record<string, string>,
  failed: 'Something went wrong on this device. Try again.', notYet: 'Not available in Medicuria yet',
};
export type LabStrings = typeof en;

const fr: LabStrings = {
  loading: 'Chargement…', loadError: 'Chargement impossible. Réessayez.', retry: 'Réessayer', none: 'Rien ici.',
  bench: 'Paillasse : échantillons reçus', benchEmpty: 'Aucun échantillon reçu en attente de résultats.', toAccept: 'Demandes à accepter', acceptEmpty: 'Aucune demande en attente.',
  accept: 'Accepter la demande', accepted: 'Demande acceptée. Les échantillons sont prêts à prélever.', tests: 'Examens', results: 'résultats',
  entered: 'saisis', verified: 'validés', open: 'Ouvrir',
  specimens: 'Échantillons', container: 'Contenant', status: 'Statut',
  st: { AWAITING_COLLECTION: 'À prélever', COLLECTED: 'Prélevé, à réceptionner', RECEIVED: 'Reçu', REJECTED: 'Rejeté' },
  replaces: 'Nouveau prélèvement d’un échantillon rejeté',
  collectTitle: 'Prélever l’échantillon', collect: 'Prélever', idCheck: 'Contrôle d’identité du patient (au moins deux)', ids: { NAME: 'Nom complet', BIRTH_DATE: 'Date de naissance', HOSPITAL_NUMBER: 'Numéro hospitalier', NATIONAL_ID: 'Pièce d’identité nationale' },
  readback: 'Relire l’étiquette (numéro d’accession)', readbackHint: 'Saisissez le numéro imprimé sur l’étiquette du tube', containerCode: 'Code du contenant (type de tube)',
  needTwo: 'Cochez au moins deux identifiants différents.', readbackWrong: 'Le numéro d’étiquette n’a pas la bonne forme (LAB + 10 caractères).', needContainer: 'Saisissez le code du contenant.',
  collected: 'Échantillon prélevé. Une autre personne doit le réceptionner au laboratoire.',
  receive: 'Réceptionner', conditionOk: 'État de l’échantillon acceptable', conditionNo: 'Non acceptable : rejeter plutôt', received: 'Échantillon réceptionné.',
  youCollected: 'Vous avez prélevé cet échantillon : une autre personne doit le réceptionner (le service refuse votre propre réception).',
  rejectTitle: 'Rejeter l’échantillon', reject: 'Rejeter', reason: 'Motif de rejet', note: 'Note (facultatif)', rejected: 'Échantillon rejeté. Un nouveau prélèvement a été créé.', noReasons: 'Aucun motif de rejet n’est configuré dans cet établissement.',
  enter: 'Saisir les résultats', value: 'Valeur', unit: 'Unité', kind: 'Type', kinds: { QUANTITY: 'Nombre', TEXT: 'Texte', NOT_PERFORMED: 'Non réalisé' },
  save: 'Enregistrer', saved: 'Résultat enregistré. Une autre personne le valide.', correct: 'Corriger (remplacer)', superseded: 'Résultat corrigé.', current: 'Actuel',
  needValue: 'Saisissez une valeur.', needUnit: 'Un nombre exige son unité.', notNumber: 'Saisissez un nombre.', needNotDone: 'Écrivez en quelques mots pourquoi il n’a pas été fait.', tooLong: 'Restez sous 400 lettres.', noPanel: 'Cet examen n’a pas de liste de paramètres dans la configuration.',
  sendAgain: 'Renvoyer', resume: 'Le dernier envoi n’a pas été confirmé. Renvoyer (même commande, sans doublon).',
  critical: 'Résultats critiques', criticalEmpty: 'Aucun résultat critique ouvert.', due: 'Appeler avant', attempts: 'tentatives de contact', escalated: 'Escaladé',
  attemptTitle: 'Enregistrer une tentative de contact', attempt: 'Noter l’appel', method: 'Moyen', outcome: 'Issue', reachedId: 'Clinicien joint', attemptSaved: 'Tentative de contact enregistrée.',
  methods: { PHONE: 'Téléphone', PAGER: 'Bipeur', IN_PERSON: 'En personne', SECURE_MESSAGE: 'Message sécurisé' },
  outcomes: { REACHED: 'Clinicien joint', NO_ANSWER: 'Pas de réponse', LEFT_MESSAGE: 'Message laissé', WRONG_CONTACT: 'Mauvais contact' },
  ackIsClinician: 'Le clinicien appelé accuse réception sur son propre téléphone avec relecture.',
  needAttempt: 'Choisissez le moyen et l’issue.', needReceiver: 'Choisissez le clinicien joint.',
  priorities: { URGENT: 'Urgent', ASAP: 'Dès que possible', STAT: 'Urgence vitale' },
  flags: { CRITICAL_MARKED: 'Critique', CRITICAL_LOW: 'Bas critique', CRITICAL_HIGH: 'Élevé critique' },
  codes: {
    payment_required: 'Pas encore payé : envoyez le patient à la caisse.',
    payment_price_missing: 'Pas encore de prix : la caisse doit fixer le prix.',
    command_id_reused: 'Le premier envoi était déjà arrivé avec d’autres valeurs. Rouvrez le dossier et vérifiez ce qui est écrit.',
    patient_deceased: 'Ce patient est enregistré comme décédé.',
    patient_merged: 'Ce dossier a été fusionné avec un autre. Ouvrez l’autre dossier.',
    acceptance_required: 'Ce résultat d’automate doit d’abord être accepté. Une autre personne le valide ensuite.',
    phone_ack_off: 'Cet hôpital n’autorise pas le laboratoire à clore un résultat par téléphone. Le médecin doit le confirmer.',
    manager_validation_off: 'Cet hôpital n’autorise pas le responsable du laboratoire à valider ou publier. Une autre personne habilitée doit le faire.',
    verifier_not_qualified: 'Vous n’êtes pas enregistré comme habilité à valider ce résultat. Demandez à un collègue habilité.',
    supervisor_required: 'Un superviseur du laboratoire doit faire cette étape.',
    self_review_refused: 'Cette proposition est la vôtre : une autre personne doit l’approuver.',
    qc_failed: 'Un contrôle qualité de cet automate a échoué. Refaites-le au même niveau, avec un résultat conforme, avant de saisir des résultats.',
    analyzer_or_method_required: 'Un automate du laboratoire a échoué au contrôle qualité. Écrivez la méthode si l’analyse a été faite à la main. Si elle a été faite sur un automate, saisissez-la sur l’ordinateur.',
    analyzer_out_of_service: 'Cet automate est hors service. Ne l’utilisez pas pour les résultats des patients.',
    analyzer_not_registered: 'Cet automate n’est pas enregistré au laboratoire.',
    result_already_entered: 'Un résultat est déjà saisi pour cette ligne. Ouvrez la demande pour le voir ou le corriger.',
    result_already_verified: 'Ce résultat est déjà validé.',
    already_decided: 'Quelqu’un a déjà décidé.',
    amendment_pending: 'Une correction de ce résultat attend déjà la validation.',
    no_verified_amendment: 'Validez le résultat corrigé avant de publier le compte rendu corrigé.',
    report_already_exists: 'Ce compte rendu est déjà publié. Vérifiez la liste.',
    report_superseded: 'Un compte rendu plus récent existe. Rouvrez la liste.',
    specimen_has_results: 'Une valeur de cet échantillon est déjà validée : il ne peut plus être refusé. Corrigez plutôt le résultat.',
    critical_notification_missing: 'L’alerte critique de ce résultat manque. Prévenez le responsable du laboratoire.',
    panel_definition_required: 'L’hôpital n’a pas indiqué ce que mesure cet examen. Prévenez le responsable du laboratoire.',
    read_back_required: 'La valeur doit d’abord être relue.',
    not_recipient: 'Ce résultat critique est destiné à un autre médecin.',
    sendout_state: 'Cet envoi est déjà passé à une autre étape. Vérifiez la liste.',
    outside_lab_not_active: 'Ce laboratoire extérieur n’est pas approuvé ou n’est plus utilisé. Choisissez-en un autre.',
    report_mismatch: 'Un compte rendu qui ne correspond pas au patient et à la demande ne peut pas être gardé. Appelez le laboratoire extérieur.',
    invalid_sendout: 'Vérifiez l’examen, le motif, la date et les textes de cet envoi.',
    message_state: 'Quelqu’un a déjà traité ce message d’automate.',
    task_state: 'Cette tâche a déjà avancé. Vérifiez la liste.',
    not_assignee: 'Cette tâche a été attribuée à une autre personne.',
    invalid_note: 'La note est trop longue ou vide.',
    invalid_qc: 'Vérifiez le contrôle : la valeur, le lot, l’heure et le résultat.',
    invalid_equipment: 'Vérifiez les textes et la date pour cet automate.',
    invalid_task: 'Vérifiez la tâche : son texte, son type et sa date.',
    self_receipt_refused: 'Vous avez prélevé cet échantillon : une autre personne doit le réceptionner.', label_mismatch: 'L’étiquette relue ne correspond pas à cet échantillon.',
    invalid_collection: 'Prélèvement refusé : vérifiez identifiants, étiquette et contenant.', invalid_collection_time: 'L’heure de prélèvement n’est pas valable.',
    specimen_state: 'Cet échantillon a déjà changé d’état. Rechargez.', order_state: 'La demande ne permet pas cette action.', condition_not_acceptable: 'État non acceptable : rejetez l’échantillon.',
    invalid_receipt: 'Le numéro d’étiquette n’est pas valable.', invalid_reason: 'Le motif ou la note n’est pas valable.', reason_not_configured: 'Ce motif n’est pas configuré dans cet établissement.',
    specimen_not_received: 'L’échantillon doit d’abord être réceptionné.', test_not_ordered: 'Cet examen n’a pas été demandé.', invalid_result: 'Valeur refusée (vérifiez type, valeur et unité).',
    analyte_not_in_panel: 'Ce paramètre ne fait pas partie de l’examen.', result_state: 'Ce résultat ne peut plus être modifié.', invalid_observed_time: 'L’heure d’observation n’est pas valable.',
    separation_of_duties: 'Vous avez fait une étape précédente de ce résultat. Une autre personne doit faire celle-ci.', results_incomplete: 'Tous les résultats doivent être validés avant publication.',
    invalid_attempt: 'Choisissez un moyen et une issue.', receiver_required: 'Indiquez la personne informée.', notification_closed: 'Ce résultat critique est déjà clos.',
    stale_version: 'Quelqu’un a modifié ceci avant vous. Rechargez et réessayez.', conflict: 'Quelqu’un a modifié ceci avant vous. Rechargez et réessayez.',
    not_found: 'Introuvable ou hors de vos patients.', permission_denied: 'Vous n’avez pas l’autorisation de faire ceci.', invalid_request: 'La demande n’a pas été acceptée.',
  },
  failed: 'Un problème est survenu sur cet appareil. Réessayez.', notYet: 'Pas encore disponible dans Medicuria',
};

export const labStrings = { en, fr };
/** What a sample is, in words: "BLOOD" is Blood or Sang. */
export const sampleWord = (t: LabStrings, code: string | null) => say(label(TUBE, code), t === fr ? 'fr' : 'en');
/** The words of each refusal code, shared with the drawn pages. */
export const labCodes = { en: en.codes, fr: fr.codes };

export function useLabT(): LabStrings {
  return useA11y().language === 'fr' ? fr : en;
}

/** The server's refusal in words: a known code by its own sentence, any other by what its status means. Never hidden, never a raw code. */
export function labError(t: LabStrings, e: unknown): string {
  if (e instanceof NotInMedicuria) return `${t.notYet}: ${e.feature}`;
  if (e instanceof ApiError) {
    const data = e.data as { code?: unknown; title?: unknown; detail?: unknown } | undefined;
    const code = data && typeof data.code === 'string' ? data.code : data && typeof data.title === 'string' ? data.title : null;
    if (code && t.codes[code]) return t.codes[code];
    return refusalWords(e.status, e.message, t === fr);
  }
  return errorWords(e, t === fr);
}
