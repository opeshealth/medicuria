import { ApiError } from '../api/client';
import { NotInMedicuria } from '../medicuria/gateway';
import { useA11y } from '../a11y/A11yProvider';

type W = Record<string, string>;
/** ISBT haemovigilance vocabulary, the exact codes the server accepts (BloodStore REACTION_*, IMPUTABILITY) with the web's words. */
const CATEGORIES = {
  en: { FEBRILE_NON_HAEMOLYTIC: 'Febrile non-haemolytic reaction', ALLERGIC: 'Allergic reaction', ANAPHYLACTIC: 'Anaphylactic reaction', ACUTE_HAEMOLYTIC: 'Acute haemolytic reaction',
    DELAYED_HAEMOLYTIC: 'Delayed haemolytic reaction', TACO: 'Transfusion-associated circulatory overload (TACO)', TRALI: 'Transfusion-related acute lung injury (TRALI)',
    TAD: 'Transfusion-associated dyspnoea (TAD)', HYPOTENSIVE: 'Hypotensive reaction', BACTERIAL_CONTAMINATION: 'Suspected bacterial contamination', OTHER: 'Other', NOT_YET_KNOWN: 'Not yet known' },
  fr: { FEBRILE_NON_HAEMOLYTIC: 'Réaction fébrile non hémolytique', ALLERGIC: 'Réaction allergique', ANAPHYLACTIC: 'Réaction anaphylactique', ACUTE_HAEMOLYTIC: 'Réaction hémolytique aiguë',
    DELAYED_HAEMOLYTIC: 'Réaction hémolytique retardée', TACO: 'Surcharge circulatoire post-transfusionnelle (TACO)', TRALI: 'Œdème pulmonaire lésionnel post-transfusionnel (TRALI)',
    TAD: 'Dyspnée associée à la transfusion (TAD)', HYPOTENSIVE: 'Réaction hypotensive', BACTERIAL_CONTAMINATION: 'Contamination bactérienne suspectée', OTHER: 'Autre', NOT_YET_KNOWN: 'Pas encore connue' },
};
const SEVERITIES = {
  en: { NON_SEVERE: 'Non-severe', SEVERE: 'Severe', LIFE_THREATENING: 'Life-threatening', DEATH: 'Death' },
  fr: { NON_SEVERE: 'Non grave', SEVERE: 'Grave', LIFE_THREATENING: 'Pronostic vital engagé', DEATH: 'Décès' },
};
const SIGNS = {
  en: { FEVER: 'Fever', CHILLS_RIGORS: 'Chills or rigors', URTICARIA: 'Hives', ITCHING: 'Itching', FLUSHING: 'Flushing', ANGIOEDEMA: 'Swelling of lips, face or throat',
    DYSPNOEA: 'Shortness of breath', WHEEZE: 'Wheeze', HYPOXIA: 'Low oxygen saturation', HYPOTENSION: 'Low blood pressure', HYPERTENSION: 'High blood pressure',
    TACHYCARDIA: 'Fast heart rate', CHEST_PAIN: 'Chest pain', BACK_LOIN_PAIN: 'Back or loin pain', HAEMOGLOBINURIA: 'Dark or red urine', NAUSEA_VOMITING: 'Nausea or vomiting',
    ANXIETY: 'Anxiety or sense of doom', OTHER: 'Other' },
  fr: { FEVER: 'Fièvre', CHILLS_RIGORS: 'Frissons', URTICARIA: 'Urticaire', ITCHING: 'Prurit', FLUSHING: 'Bouffées vasomotrices', ANGIOEDEMA: 'Gonflement des lèvres, du visage ou de la gorge',
    DYSPNOEA: 'Essoufflement', WHEEZE: 'Sifflements respiratoires', HYPOXIA: 'Saturation en oxygène basse', HYPOTENSION: 'Tension artérielle basse', HYPERTENSION: 'Tension artérielle élevée',
    TACHYCARDIA: 'Fréquence cardiaque rapide', CHEST_PAIN: 'Douleur thoracique', BACK_LOIN_PAIN: 'Douleur lombaire', HAEMOGLOBINURIA: 'Urines foncées ou rouges', NAUSEA_VOMITING: 'Nausées ou vomissements',
    ANXIETY: 'Angoisse, sensation de mort imminente', OTHER: 'Autre' },
};
const IMPUTABILITY = {
  en: { DEFINITE: 'Certain', PROBABLE: 'Probable', POSSIBLE: 'Possible', UNLIKELY: 'Unlikely', EXCLUDED: 'Excluded', NOT_ASSESSABLE: 'Cannot be assessed' },
  fr: { DEFINITE: 'Certaine', PROBABLE: 'Probable', POSSIBLE: 'Possible', UNLIKELY: 'Peu probable', EXCLUDED: 'Exclue', NOT_ASSESSABLE: 'Non évaluable' },
};
/** Suggested observation checkpoints. The server stores any code; these only save typing. Local policy decides the timing. */
const CHECKPOINTS = {
  en: { BASELINE: 'Before start', T15MIN: '15 minutes', HOURLY: 'Hourly', END: 'End of unit', POST_1H: '1 hour after' },
  fr: { BASELINE: 'Avant le début', T15MIN: '15 minutes', HOURLY: 'Horaire', END: 'Fin de l’unité', POST_1H: '1 heure après' },
};

const en = {
  title: 'Blood transfusion', loading: 'Loading…', retry: 'Try again', loadError: 'Could not load. Try again.',
  toVerify: 'Waiting for bedside checks', running: 'Transfusing now', openReactions: 'Reactions waiting for a doctor',
  noneToVerify: 'No issued unit is waiting at the bedside.', noneRunning: 'No transfusion is running.', noneReactions: 'No open reaction.',
  unit: 'Unit', patient: 'Patient', bed: 'Bed', checks: 'Bedside checks passed', expires: 'Expires', expired: 'EXPIRED: do not transfuse',
  patientUnknown: 'Patient not on a ward bed you can see', open: 'Open', back: 'Back',
  reactionOpen: 'Reaction reported: waiting for a doctor’s review. Do not complete.', reactionOpenShort: 'Open reaction',
  bedside: 'Bedside check', bedsideWhy: 'Two different staff members must each check the patient and the bag. You cannot do both checks.',
  scanUnit: 'Unit number from the bag', scanWristband: 'Patient wristband', scan: 'Scan', stopScan: 'Stop scanning', cameraDenied: 'Camera not allowed: type the code instead.',
  cannotScan: 'Wristband cannot be scanned: choose the patient', useScan: 'Scan the wristband instead', choosePatient: 'Choose the patient',
  recordOnly: 'This scan gives only the short record number. Scan the full wristband code, or choose the patient.',
  unreadable: 'The wristband could not be read. Scan again, or choose the patient from the list.',
  reservedFor: 'Reserved for', identifiedAs: 'Identified at the bedside', same: 'Same patient', different: 'DIFFERENT PATIENT: do not transfuse',
  unitSame: 'Same unit', unitDifferent: 'DIFFERENT UNIT: do not transfuse',
  recordCheck: 'Record bedside check', checkSaved: 'Bedside check recorded.', checksDone: 'Both bedside checks are done.',
  start: 'Start transfusion', confirmStart: 'Start this transfusion now?', started: 'Transfusion started.', needTwo: 'Start is possible after two checks by two different people.',
  stop: 'STOP: identity does not match', stopDetail: 'The check was recorded as a mismatch and the blood bank was alerted. Do not transfuse. Return the unit to the blood bank.',
  observe: 'Record observation', checkpoint: 'Checkpoint', obsCode: 'Observation code', obsRef: 'Vital signs record reference (optional)', obsSaved: 'Observation recorded.',
  sinceStart: 'Minutes since start', lastObs: 'Last observation', none: 'None yet',
  due15: 'The 15-minute check after start is due.', intervalNote: 'Follow your hospital’s observation schedule; the service records what you enter.',
  complete: 'Complete transfusion', volume: 'Volume given (mL)', volumeHint: '1 to 2000 mL', confirmComplete: 'Complete this transfusion?', completed: 'Transfusion completed.',
  reaction: 'Report a reaction', reactionHint: 'Stop the transfusion first if the patient is unwell, then report.', category: 'Reaction category', severity: 'Severity',
  signs: 'Signs observed', onset: 'Onset (minutes ago)', onsetHint: '0 = now', stopped: 'Was the transfusion stopped?', yes: 'Yes', no: 'No', note: 'Note (optional)',
  confirmReaction: 'Report this reaction? A doctor will be alerted.', reactionSaved: 'Reaction reported. The doctor has been alerted.',
  review: 'Review the reaction', imputability: 'Imputability', finalCategory: 'Final category (optional)', finalSeverity: 'Final severity (optional)',
  reviewSaved: 'Reaction reviewed.', notOwnReview: 'The person who reported the reaction cannot review it.',
  timeline: 'Transfusion record', kinds: { START: 'Started', OBSERVATION: 'Observation', REACTION: 'Reaction', REACTION_REVIEW: 'Reaction review', COMPLETE: 'Completed' } as W,
  invalid: 'Check the highlighted entries.', cancel: 'Cancel', confirm: 'Confirm', resend: 'Not confirmed: send again (same command, no duplicate).',
  refused: 'Refused by the service', notYet: 'Not yet available in Medicuria',
  codes: {
    stale_version: 'Someone changed this unit before you. It has been reloaded: check and try again.',
    bedside_identity_mismatch: 'Identity mismatch recorded: do not transfuse.',
    bedside_mismatch_unresolved: 'A bedside mismatch on this unit is unresolved. Do not transfuse; contact the blood bank.',
    bedside_checker_must_be_independent: 'A different staff member must do the second check.',
    bedside_checks_complete: 'Both bedside checks are already done.',
    bedside_checks_incomplete: 'Two passed checks by two different people are required.',
    evidence_revoked_or_expired: 'The laboratory evidence or the rule was withdrawn or has expired. Do not transfuse.',
    crossmatch_incompatible: 'The crossmatch result is not compatible. Do not transfuse.',
    patient_grouping_conflict: 'The laboratory’s blood group results for this patient disagree. Do not transfuse.',
    reaction_already_open: 'A reaction is already open on this transfusion.',
    reaction_review_pending: 'The open reaction must be reviewed first.',
    no_open_reaction: 'There is no open reaction to review.',
    maker_checker_denied: 'A different person must do this step.',
    invalid_reaction_detail: 'The reaction details were not accepted.',
    invalid_blood_reference: 'A code or value was not accepted.',
    invalid_state_transition: 'This unit is no longer in that step. It has been reloaded.',
    unit_expired: 'The unit has expired.', not_found: 'Not found.', idempotency_collision: 'This command was already used for something else. Try again.',
  } as W,
  categories: CATEGORIES.en as W, severities: SEVERITIES.en as W, signWords: SIGNS.en as W, imputabilities: IMPUTABILITY.en as W, checkpoints: CHECKPOINTS.en as W,
};
export type TxStrings = typeof en;

const fr: TxStrings = {
  title: 'Transfusion sanguine', loading: 'Chargement…', retry: 'Réessayer', loadError: 'Chargement impossible. Réessayez.',
  toVerify: 'En attente des contrôles au chevet', running: 'Transfusions en cours', openReactions: 'Réactions en attente d’un médecin',
  noneToVerify: 'Aucune unité délivrée n’attend au chevet.', noneRunning: 'Aucune transfusion en cours.', noneReactions: 'Aucune réaction ouverte.',
  unit: 'Unité', patient: 'Patient', bed: 'Lit', checks: 'Contrôles au chevet réussis', expires: 'Expire', expired: 'EXPIRÉE : ne pas transfuser',
  patientUnknown: 'Patient absent des lits que vous voyez', open: 'Ouvrir', back: 'Retour',
  reactionOpen: 'Réaction signalée : en attente de la revue d’un médecin. Ne pas terminer.', reactionOpenShort: 'Réaction ouverte',
  bedside: 'Contrôle au chevet', bedsideWhy: 'Deux membres du personnel différents doivent chacun contrôler le patient et la poche. Vous ne pouvez pas faire les deux contrôles.',
  scanUnit: 'Numéro de l’unité sur la poche', scanWristband: 'Bracelet du patient', scan: 'Scanner', stopScan: 'Arrêter le scan', cameraDenied: 'Caméra non autorisée : saisissez le code.',
  cannotScan: 'Bracelet illisible : choisir le patient', useScan: 'Scanner le bracelet', choosePatient: 'Choisissez le patient',
  recordOnly: 'Ce scan ne donne que le numéro de dossier court. Scannez le code complet du bracelet, ou choisissez le patient.',
  unreadable: 'Le bracelet n’a pas pu être lu. Scannez à nouveau, ou choisissez le patient dans la liste.',
  reservedFor: 'Réservée pour', identifiedAs: 'Identifié au chevet', same: 'Même patient', different: 'PATIENT DIFFÉRENT : ne pas transfuser',
  unitSame: 'Même unité', unitDifferent: 'UNITÉ DIFFÉRENTE : ne pas transfuser',
  recordCheck: 'Enregistrer le contrôle au chevet', checkSaved: 'Contrôle au chevet enregistré.', checksDone: 'Les deux contrôles au chevet sont faits.',
  start: 'Débuter la transfusion', confirmStart: 'Débuter cette transfusion maintenant ?', started: 'Transfusion débutée.', needTwo: 'Le début est possible après deux contrôles par deux personnes différentes.',
  stop: 'ARRÊT : l’identité ne correspond pas', stopDetail: 'Le contrôle a été enregistré comme discordant et la banque de sang a été alertée. Ne pas transfuser. Renvoyez l’unité à la banque de sang.',
  observe: 'Enregistrer une surveillance', checkpoint: 'Étape', obsCode: 'Code de surveillance', obsRef: 'Référence du relevé des constantes (facultatif)', obsSaved: 'Surveillance enregistrée.',
  sinceStart: 'Minutes depuis le début', lastObs: 'Dernière surveillance', none: 'Aucune',
  due15: 'Le contrôle des 15 minutes après le début est dû.', intervalNote: 'Suivez le calendrier de surveillance de l’établissement ; le service enregistre ce que vous saisissez.',
  complete: 'Terminer la transfusion', volume: 'Volume transfusé (mL)', volumeHint: '1 à 2000 mL', confirmComplete: 'Terminer cette transfusion ?', completed: 'Transfusion terminée.',
  reaction: 'Signaler une réaction', reactionHint: 'Arrêtez d’abord la transfusion si le patient va mal, puis signalez.', category: 'Catégorie de réaction', severity: 'Gravité',
  signs: 'Signes observés', onset: 'Début (il y a … minutes)', onsetHint: '0 = maintenant', stopped: 'La transfusion a-t-elle été arrêtée ?', yes: 'Oui', no: 'Non', note: 'Note (facultatif)',
  confirmReaction: 'Signaler cette réaction ? Un médecin sera alerté.', reactionSaved: 'Réaction signalée. Le médecin a été alerté.',
  review: 'Revoir la réaction', imputability: 'Imputabilité', finalCategory: 'Catégorie finale (facultatif)', finalSeverity: 'Gravité finale (facultatif)',
  reviewSaved: 'Réaction revue.', notOwnReview: 'La personne qui a signalé la réaction ne peut pas la revoir.',
  timeline: 'Dossier transfusionnel', kinds: { START: 'Début', OBSERVATION: 'Surveillance', REACTION: 'Réaction', REACTION_REVIEW: 'Revue de la réaction', COMPLETE: 'Terminée' },
  invalid: 'Vérifiez les champs signalés.', cancel: 'Annuler', confirm: 'Confirmer', resend: 'Non confirmé : renvoyer (même commande, sans doublon).',
  refused: 'Refusé par le service', notYet: 'Pas encore disponible dans Medicuria',
  codes: {
    stale_version: 'Quelqu’un a modifié cette unité avant vous. Elle a été rechargée : vérifiez et réessayez.',
    bedside_identity_mismatch: 'Discordance d’identité enregistrée : ne pas transfuser.',
    bedside_mismatch_unresolved: 'Une discordance au chevet n’est pas résolue sur cette unité. Ne pas transfuser ; contactez la banque de sang.',
    bedside_checker_must_be_independent: 'Un autre membre du personnel doit faire le second contrôle.',
    bedside_checks_complete: 'Les deux contrôles au chevet sont déjà faits.',
    bedside_checks_incomplete: 'Deux contrôles réussis par deux personnes différentes sont requis.',
    evidence_revoked_or_expired: 'La preuve du laboratoire ou la règle a été retirée ou a expiré. Ne pas transfuser.',
    crossmatch_incompatible: 'Le résultat de l’épreuve de compatibilité n’est pas compatible. Ne pas transfuser.',
    patient_grouping_conflict: 'Les résultats de groupage de ce patient se contredisent. Ne pas transfuser.',
    reaction_already_open: 'Une réaction est déjà ouverte sur cette transfusion.',
    reaction_review_pending: 'La réaction ouverte doit d’abord être revue.',
    no_open_reaction: 'Aucune réaction ouverte à revoir.',
    maker_checker_denied: 'Une autre personne doit réaliser cette étape.',
    invalid_reaction_detail: 'Les détails de la réaction n’ont pas été acceptés.',
    invalid_blood_reference: 'Un code ou une valeur n’a pas été accepté.',
    invalid_state_transition: 'Cette unité n’est plus à cette étape. Elle a été rechargée.',
    unit_expired: 'L’unité est expirée.', not_found: 'Introuvable.', idempotency_collision: 'Cette commande a déjà servi pour autre chose. Réessayez.',
  },
  categories: CATEGORIES.fr, severities: SEVERITIES.fr, signWords: SIGNS.fr, imputabilities: IMPUTABILITY.fr, checkpoints: CHECKPOINTS.fr,
};

export function useTxT(): TxStrings {
  return useA11y().language === 'fr' ? fr : en;
}

/** The server's code ({"error": code}) in words; an unknown code is shown with it. 403/503 wording comes from the gateway. */
export function txErrorCode(e: unknown): string | null {
  if (!(e instanceof ApiError)) return null;
  const d = e.data as { error?: unknown; code?: unknown } | undefined;
  return d && typeof d.error === 'string' ? d.error : d && typeof d.code === 'string' ? d.code : null;
}
export function txError(t: TxStrings, e: unknown): string {
  if (e instanceof NotInMedicuria) return `${t.notYet}: ${e.feature}`;
  if (e instanceof ApiError) {
    const code = txErrorCode(e);
    if (code && t.codes[code]) return t.codes[code];
    if (e.status === 403 || e.status === 503) return e.message;
    return `${t.refused} (${e.status}${code ? ` ${code}` : ''}): ${e.message}`;
  }
  return e instanceof Error ? e.message : t.loadError;
}
