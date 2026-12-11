import { ApiError } from '../api/client';
import { NotInMedicuria } from '../medicuria/gateway';
import { useA11y } from '../a11y/A11yProvider';

const en = {
  loading: 'Loading…', loadError: 'Could not load. Try again.', retry: 'Try again', none: 'Nothing here.',
  bench: 'Bench: received specimens', benchEmpty: 'No received specimen waiting for results.', toAccept: 'Orders to accept', acceptEmpty: 'No order waiting.',
  accept: 'Accept order', accepted: 'Order accepted. Specimens are ready to collect.', priority: 'Priority', tests: 'Tests', results: 'results',
  entered: 'entered', verified: 'verified', open: 'Open',
  specimens: 'Specimens', specimen: 'Specimen', label: 'Label', container: 'Container', status: 'Status',
  st: { AWAITING_COLLECTION: 'To collect', COLLECTED: 'Collected, to receive', RECEIVED: 'Received', REJECTED: 'Rejected' } as Record<string, string>,
  replaces: 'Recollection of a rejected specimen',
  collect: 'Collect specimen', idCheck: 'Patient identity check (at least two)', ids: { NAME: 'Full name', BIRTH_DATE: 'Date of birth', HOSPITAL_NUMBER: 'Hospital number', NATIONAL_ID: 'National ID' } as Record<string, string>,
  readback: 'Read the label back (accession number)', readbackHint: 'Type the number printed on the tube label', containerCode: 'Container code (tube type)',
  needTwo: 'Check at least two different identifiers.', readbackWrong: 'The label number does not have the right form (LAB + 10 characters).', needContainer: 'Enter the container code.',
  collected: 'Specimen collected. A second person must receive it in the lab.',
  receive: 'Receive specimen', conditionOk: 'Specimen condition acceptable', conditionNo: 'Not acceptable: reject instead', received: 'Specimen received.',
  youCollected: 'You collected this specimen: another person must receive it (the service refuses your own receipt).',
  reject: 'Reject specimen', reason: 'Rejection reason', note: 'Note (optional)', rejected: 'Specimen rejected. A recollection specimen was created.', noReasons: 'No rejection reasons are configured at this hospital.',
  enter: 'Enter results', analyte: 'Analyte', value: 'Value', unit: 'Unit', kind: 'Kind', kinds: { QUANTITY: 'Number', TEXT: 'Text', NOT_PERFORMED: 'Not performed' } as Record<string, string>,
  save: 'Save result', saved: 'Result saved. A second person verifies it.', correct: 'Correct (supersede)', superseded: 'Result corrected.', current: 'Current',
  needValue: 'Enter a value.', needUnit: 'A number needs its unit.', notNumber: 'Enter a number.', noPanel: 'This test has no analyte list in the hospital configuration.',
  resume: 'The last send was not confirmed. Send again (same command, no duplicate).',
  critical: 'Critical results', criticalEmpty: 'No open critical result.', due: 'Call by', attempts: 'contact attempts', escalated: 'Escalated',
  attempt: 'Record contact attempt', method: 'How', outcome: 'Outcome', reachedId: 'Staff id of the clinician reached', attemptSaved: 'Contact attempt recorded.',
  methods: { PHONE: 'Telephone', PAGER: 'Pager', IN_PERSON: 'In person', SECURE_MESSAGE: 'Secure message' } as Record<string, string>,
  outcomes: { REACHED: 'Reached the clinician', NO_ANSWER: 'No answer', LEFT_MESSAGE: 'Left a message', WRONG_CONTACT: 'Wrong contact' } as Record<string, string>,
  ackIsClinician: 'The clinician who receives the call acknowledges it on their own phone with read-back.',
  needAttempt: 'Choose how and the outcome.', needReceiver: 'Enter the staff id of the clinician reached.',
  verify: 'Verify', release: 'Release report',
  codes: {
    self_receipt_refused: 'You collected this specimen: another person must receive it.', label_mismatch: 'The label read back does not match this specimen.',
    invalid_collection: 'Collection details not accepted: check identifiers, label and container.', invalid_collection_time: 'The collection time is not valid.',
    specimen_state: 'This specimen has already moved on. Reload.', order_state: 'The order is not in a state that allows this.', condition_not_acceptable: 'Condition not acceptable: reject the specimen.',
    invalid_receipt: 'The label number is not valid.', invalid_reason: 'The reason or note is not valid.', reason_not_configured: 'This reason is not configured at this hospital.',
    specimen_not_received: 'The specimen must be received first.', test_not_ordered: 'This test was not ordered.', invalid_result: 'The value was not accepted (check kind, value and unit).',
    analyte_not_in_panel: 'This analyte is not part of the test.', result_state: 'This result can no longer be changed.', invalid_observed_time: 'The observation time is not valid.',
    separation_of_duties: 'The person who entered the result cannot verify it.', results_incomplete: 'Every result must be verified before release.',
    invalid_attempt: 'Choose a contact method and outcome.', receiver_required: 'A reached clinician needs a staff id (and only then).', notification_closed: 'This critical result is already closed.',
    stale_version: 'Someone changed this before you. Reload and try again.', conflict: 'Someone changed this before you. Reload and try again.',
    not_found: 'Not found or outside your patients.', permission_denied: 'You do not have permission to do this.', invalid_request: 'The request was not accepted.',
  } as Record<string, string>,
  refused: 'Refused by the service', notYet: 'Not available in Medicuria yet',
};
export type LabStrings = typeof en;

const fr: LabStrings = {
  loading: 'Chargement…', loadError: 'Chargement impossible. Réessayez.', retry: 'Réessayer', none: 'Rien ici.',
  bench: 'Paillasse : échantillons reçus', benchEmpty: 'Aucun échantillon reçu en attente de résultats.', toAccept: 'Demandes à accepter', acceptEmpty: 'Aucune demande en attente.',
  accept: 'Accepter la demande', accepted: 'Demande acceptée. Les échantillons sont prêts à prélever.', priority: 'Priorité', tests: 'Examens', results: 'résultats',
  entered: 'saisis', verified: 'validés', open: 'Ouvrir',
  specimens: 'Échantillons', specimen: 'Échantillon', label: 'Étiquette', container: 'Contenant', status: 'Statut',
  st: { AWAITING_COLLECTION: 'À prélever', COLLECTED: 'Prélevé, à réceptionner', RECEIVED: 'Reçu', REJECTED: 'Rejeté' },
  replaces: 'Nouveau prélèvement d’un échantillon rejeté',
  collect: 'Prélever l’échantillon', idCheck: 'Contrôle d’identité du patient (au moins deux)', ids: { NAME: 'Nom complet', BIRTH_DATE: 'Date de naissance', HOSPITAL_NUMBER: 'Numéro hospitalier', NATIONAL_ID: 'Pièce d’identité nationale' },
  readback: 'Relire l’étiquette (numéro d’accession)', readbackHint: 'Saisissez le numéro imprimé sur l’étiquette du tube', containerCode: 'Code du contenant (type de tube)',
  needTwo: 'Cochez au moins deux identifiants différents.', readbackWrong: 'Le numéro d’étiquette n’a pas la bonne forme (LAB + 10 caractères).', needContainer: 'Saisissez le code du contenant.',
  collected: 'Échantillon prélevé. Une autre personne doit le réceptionner au laboratoire.',
  receive: 'Réceptionner', conditionOk: 'État de l’échantillon acceptable', conditionNo: 'Non acceptable : rejeter plutôt', received: 'Échantillon réceptionné.',
  youCollected: 'Vous avez prélevé cet échantillon : une autre personne doit le réceptionner (le service refuse votre propre réception).',
  reject: 'Rejeter l’échantillon', reason: 'Motif de rejet', note: 'Note (facultatif)', rejected: 'Échantillon rejeté. Un nouveau prélèvement a été créé.', noReasons: 'Aucun motif de rejet n’est configuré dans cet établissement.',
  enter: 'Saisir les résultats', analyte: 'Paramètre', value: 'Valeur', unit: 'Unité', kind: 'Type', kinds: { QUANTITY: 'Nombre', TEXT: 'Texte', NOT_PERFORMED: 'Non réalisé' },
  save: 'Enregistrer le résultat', saved: 'Résultat enregistré. Une autre personne le valide.', correct: 'Corriger (remplacer)', superseded: 'Résultat corrigé.', current: 'Actuel',
  needValue: 'Saisissez une valeur.', needUnit: 'Un nombre exige son unité.', notNumber: 'Saisissez un nombre.', noPanel: 'Cet examen n’a pas de liste de paramètres dans la configuration.',
  resume: 'Le dernier envoi n’a pas été confirmé. Renvoyer (même commande, sans doublon).',
  critical: 'Résultats critiques', criticalEmpty: 'Aucun résultat critique ouvert.', due: 'Appeler avant', attempts: 'tentatives de contact', escalated: 'Escaladé',
  attempt: 'Enregistrer une tentative de contact', method: 'Moyen', outcome: 'Issue', reachedId: 'Identifiant du clinicien joint', attemptSaved: 'Tentative de contact enregistrée.',
  methods: { PHONE: 'Téléphone', PAGER: 'Bipeur', IN_PERSON: 'En personne', SECURE_MESSAGE: 'Message sécurisé' },
  outcomes: { REACHED: 'Clinicien joint', NO_ANSWER: 'Pas de réponse', LEFT_MESSAGE: 'Message laissé', WRONG_CONTACT: 'Mauvais contact' },
  ackIsClinician: 'Le clinicien appelé accuse réception sur son propre téléphone avec relecture.',
  needAttempt: 'Choisissez le moyen et l’issue.', needReceiver: 'Saisissez l’identifiant du clinicien joint.',
  verify: 'Valider', release: 'Publier le compte rendu',
  codes: {
    self_receipt_refused: 'Vous avez prélevé cet échantillon : une autre personne doit le réceptionner.', label_mismatch: 'L’étiquette relue ne correspond pas à cet échantillon.',
    invalid_collection: 'Prélèvement refusé : vérifiez identifiants, étiquette et contenant.', invalid_collection_time: 'L’heure de prélèvement n’est pas valable.',
    specimen_state: 'Cet échantillon a déjà changé d’état. Rechargez.', order_state: 'La demande ne permet pas cette action.', condition_not_acceptable: 'État non acceptable : rejetez l’échantillon.',
    invalid_receipt: 'Le numéro d’étiquette n’est pas valable.', invalid_reason: 'Le motif ou la note n’est pas valable.', reason_not_configured: 'Ce motif n’est pas configuré dans cet établissement.',
    specimen_not_received: 'L’échantillon doit d’abord être réceptionné.', test_not_ordered: 'Cet examen n’a pas été demandé.', invalid_result: 'Valeur refusée (vérifiez type, valeur et unité).',
    analyte_not_in_panel: 'Ce paramètre ne fait pas partie de l’examen.', result_state: 'Ce résultat ne peut plus être modifié.', invalid_observed_time: 'L’heure d’observation n’est pas valable.',
    separation_of_duties: 'La personne qui a saisi le résultat ne peut pas le valider.', results_incomplete: 'Tous les résultats doivent être validés avant publication.',
    invalid_attempt: 'Choisissez un moyen et une issue.', receiver_required: 'Un clinicien joint exige un identifiant (et seulement dans ce cas).', notification_closed: 'Ce résultat critique est déjà clos.',
    stale_version: 'Quelqu’un a modifié ceci avant vous. Rechargez et réessayez.', conflict: 'Quelqu’un a modifié ceci avant vous. Rechargez et réessayez.',
    not_found: 'Introuvable ou hors de vos patients.', permission_denied: 'Vous n’avez pas l’autorisation de faire ceci.', invalid_request: 'La demande n’a pas été acceptée.',
  },
  refused: 'Refusé par le service', notYet: 'Pas encore disponible dans Medicuria',
};

export function useLabT(): LabStrings {
  return useA11y().language === 'fr' ? fr : en;
}

/** The server's refusal in words: a known code is translated, an unknown one is shown with its code. Never hidden. */
export function labError(t: LabStrings, e: unknown): string {
  if (e instanceof NotInMedicuria) return `${t.notYet}: ${e.feature}`;
  if (e instanceof ApiError) {
    const data = e.data as { code?: unknown; title?: unknown; detail?: unknown } | undefined;
    const code = data && typeof data.code === 'string' ? data.code : data && typeof data.title === 'string' ? data.title : null;
    if (code && t.codes[code]) return t.codes[code];
    return `${t.refused} (${e.status}${code ? ` ${code}` : ''}): ${e.message}`;
  }
  return e instanceof Error ? e.message : t.loadError;
}
