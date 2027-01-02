/** EN/FR copy for the order panels and the results inbox, and plain words for service refusal codes. */
import { useA11y } from '../a11y/A11yProvider';
import { ApiError } from '../api/client';
import { NotInMedicuria } from '../medicuria/gateway';
import { refusalWords } from '../drawn/wire/util';
import { codeOf } from './orders';

const en = {
  lab: 'Order laboratory tests', imaging: 'Order imaging', rx: 'Prescribe', orderImaging: 'Order imaging',
  loading: 'Loading…', retry: 'Try again', none: 'Nothing here.',
  labEmpty: 'No approved laboratory test is configured at this hospital yet. The laboratory lead must approve tests before they can be ordered.',
  priority: 'Priority', ROUTINE: 'Routine', URGENT: 'Urgent', ASAP: 'As soon as possible', STAT: 'Immediate (STAT)',
  indication: 'Clinical question / indication', fasting: 'Fasting sample', sendLab: 'Send', labSent: 'Laboratory order sent to the laboratory.',
  examEmpty: 'This hospital has not chosen any imaging examination yet.', exam: 'Examination',
  noProtocol: 'No approved safety-screening questionnaire for this modality. The imaging lead must approve one before it can be requested.',
  contrast: 'Contrast needed', screening: 'Safety screening', outcome: 'Screening outcome',
  CLEARED: 'Cleared', NOT_CLEARED: 'Not cleared', UNKNOWN: 'Unknown', REFERRED_TO_REVIEWER: 'Refer to reviewer',
  clearedWhy: 'Why the examination may go ahead although the patient is or may be pregnant',
  sendImg: 'Send', imgSent: 'Imaging request sent to radiology.', imgSentReview: 'Imaging request sent; the safety screening must be reviewed before it can be scheduled.',
  accession: 'Accession', verified: 'Verified', incomplete: 'Complete every required field first.',
  allergies: 'Allergies', allergyLoading: 'Reading the allergy record…',
  NOT_ASSESSED: 'Allergies have not been assessed for this patient. Ask the patient or family; if nobody can say, tick the line below.',
  NO_KNOWN_ALLERGIES: 'No known allergies (recorded).', UNKNOWN_ALLERGY: 'Allergy status unknown (recorded with a reason).',
  allergyFail: 'The allergy record could not be read, so prescribing is blocked.',
  medicine: 'Medicine from the approved formulary', searchMed: 'Search the formulary', search: 'Search', noMatch: 'No approved formulary entry matched.',
  change: 'Change', dose: 'Dose', doseUnit: 'Dose unit', route: 'Route', frequency: 'Frequency', asNeeded: 'As needed (PRN)',
  duration: 'Duration', durationUnit: 'Duration unit', qty: 'Quantity to dispense', qtyUnit: 'Unit the pharmacy hands over', ruleWhy: 'A safety rule asks for a reason. Why do you go on?', indicationRx: 'Indication',
  list: 'List', value: 'Value', termFail: 'The terminology lists could not be read.', termEmpty: 'No published list of values exists yet.',
  sendRx: 'Prescribe', rxSent: 'Prescription sent to the pharmacy.',
  rxNote: 'On sending, the medication service checks allergies, dose rules and the hospital’s interaction list. If the hospital has no interaction list, you are asked to tick that you checked interactions yourself.',
  tickAllergies: 'I have read these allergies and checked the medicine against them', tickAllergiesUnknown: 'The allergies cannot be known now; I prescribe knowing this',
  recordAllergies: 'This hospital asks for the allergy status first. Record it in Allergies, then return here.',
  tickInteractions: 'I checked the interactions with the patient’s other medicines (the system checked nothing)', allergyNotChecked: 'Written in free words: not checked automatically. Compare it with the medicine yourself.', allergyMatch: 'This medicine matches a recorded allergy: {what}', allergyMatchWhy: 'Why prescribe it anyway', tickUnknown: 'Cannot be known now: {what}. I prescribe knowing this.',
  noEncounter: 'This visit has no encounter yet. Start the consultation first.',
  // results inbox
  noteFail: 'The note of this visit could not be read. Writing is blocked so that nothing already written is erased.', wardsFail: 'The wards could not be loaded.',
  notLoaded: 'Could not be loaded.', high: 'high severity', low: 'low severity', 'unable-to-assess': 'severity cannot be assessed',
  myResults: 'My results', critical: 'Critical results', criticalNone: 'No open critical result.', ack: 'Acknowledge',
  readBack: 'I read the value back to the reporter and confirm it', note: 'Note (optional)', acked: 'Acknowledged.',
  expected: 'Results I am waiting for', expectedNone: 'No result is assigned to you.', due: 'Due', overdue: 'Overdue',
  imagingReports: 'Imaging reports to read', imagingNone: 'No unread imaging report.', criticalFinding: 'Critical finding',
  labReports: 'Laboratory reports', open: 'Open', patient: 'Patient', released: 'Released', ackReport: 'Mark as read',
  order: 'Order', status: 'Status',
} as const;
type Strings = { [K in keyof typeof en]: string };
const fr: Strings = {
  lab: 'Demander des analyses', imaging: 'Demander une imagerie', rx: 'Prescrire', orderImaging: 'Imagerie',
  loading: 'Chargement…', retry: 'Réessayer', none: 'Rien ici.',
  labEmpty: 'Aucune analyse approuvée n’est encore configurée dans cet hôpital. Le responsable du laboratoire doit les approuver.',
  priority: 'Priorité', ROUTINE: 'Normale', URGENT: 'Urgente', ASAP: 'Dès que possible', STAT: 'Immédiate',
  indication: 'Question clinique / indication', fasting: 'Prélèvement à jeun', sendLab: 'Envoyer', labSent: 'Demande d’analyses envoyée au laboratoire.',
  examEmpty: 'Cet hôpital n’a encore choisi aucun examen d’imagerie.', exam: 'Examen',
  noProtocol: 'Aucun questionnaire de sécurité approuvé pour cette modalité. Le responsable d’imagerie doit en approuver un avant toute demande.',
  clearedWhy: 'Pourquoi l’examen est autorisé alors que la patiente est ou pourrait être enceinte',
  contrast: 'Produit de contraste', screening: 'Questionnaire de sécurité', outcome: 'Résultat du dépistage',
  CLEARED: 'Autorisé', NOT_CLEARED: 'Non autorisé', UNKNOWN: 'Inconnu', REFERRED_TO_REVIEWER: 'Soumettre au relecteur',
  sendImg: 'Envoyer', imgSent: 'Demande d’imagerie envoyée à la radiologie.', imgSentReview: 'Demande envoyée ; le dépistage doit être revu avant la programmation.',
  accession: 'N° d’accession', verified: 'Validé', incomplete: 'Complétez d’abord tous les champs obligatoires.',
  allergies: 'Allergies', allergyLoading: 'Lecture du dossier d’allergies…',
  NOT_ASSESSED: 'Les allergies de ce patient n’ont pas été évaluées. Interrogez le patient ou la famille ; si personne ne peut le dire, cochez la ligne ci-dessous.',
  NO_KNOWN_ALLERGIES: 'Aucune allergie connue (enregistré).', UNKNOWN_ALLERGY: 'Statut allergique inconnu (enregistré avec un motif).',
  allergyFail: 'Le dossier d’allergies n’a pas pu être lu ; la prescription est bloquée.',
  medicine: 'Médicament du formulaire approuvé', searchMed: 'Rechercher dans le formulaire', search: 'Rechercher', noMatch: 'Aucune entrée approuvée ne correspond.',
  change: 'Changer', dose: 'Dose', doseUnit: 'Unité de dose', route: 'Voie', frequency: 'Fréquence', asNeeded: 'Si besoin',
  duration: 'Durée', durationUnit: 'Unité de durée', qty: 'Quantité à délivrer', qtyUnit: 'Unité remise par la pharmacie', ruleWhy: 'Une règle de sécurité demande un motif. Pourquoi continuer ?', indicationRx: 'Indication',
  list: 'Liste', value: 'Valeur', termFail: 'Les listes de terminologie n’ont pas pu être lues.', termEmpty: 'Aucune liste de valeurs publiée.',
  sendRx: 'Prescrire', rxSent: 'Prescription envoyée à la pharmacie.',
  rxNote: 'À l’envoi, le service des médicaments vérifie allergies, règles de dose et interactions. Si l’hôpital n’a pas de liste d’interactions, vous devrez cocher que vous les avez vérifiées vous-même.',
  tickAllergies: 'J’ai lu ces allergies et vérifié le médicament au regard de celles-ci', tickAllergiesUnknown: 'Les allergies ne peuvent pas être connues maintenant ; je prescris en le sachant',
  recordAllergies: 'Cet hôpital demande d’abord le statut allergique. Enregistrez-le dans Allergies, puis revenez ici.',
  tickInteractions: 'J’ai vérifié les interactions avec les autres médicaments du patient (le système n’a rien vérifié)', allergyNotChecked: 'Écrite en mots libres : non vérifiée automatiquement. Comparez-la vous-même avec le médicament.', allergyMatch: 'Ce médicament correspond à une allergie enregistrée : {what}', allergyMatchWhy: 'Pourquoi le prescrire quand même', tickUnknown: 'Ne peut pas être connu maintenant : {what}. Je prescris en le sachant.',
  noEncounter: 'Cette visite n’a pas encore de consultation. Démarrez d’abord la consultation.',
  noteFail: 'La note de cette visite n’a pas pu être lue. L’écriture est bloquée pour ne pas effacer ce qui est déjà noté.', wardsFail: 'Les services n’ont pas pu être chargés.',
  notLoaded: 'N’a pas pu être chargé.', high: 'gravité élevée', low: 'gravité faible', 'unable-to-assess': 'gravité non évaluable',
  myResults: 'Mes résultats', critical: 'Résultats critiques', criticalNone: 'Aucun résultat critique ouvert.', ack: 'Accuser réception',
  readBack: 'J’ai relu la valeur à l’émetteur et je la confirme', note: 'Note (facultatif)', acked: 'Réception enregistrée.',
  expected: 'Résultats attendus', expectedNone: 'Aucun résultat ne vous est attribué.', due: 'Échéance', overdue: 'En retard',
  imagingReports: 'Comptes rendus d’imagerie à lire', imagingNone: 'Aucun compte rendu non lu.', criticalFinding: 'Résultat critique',
  labReports: 'Comptes rendus de laboratoire', open: 'Ouvrir', patient: 'Patient', released: 'Publié', ackReport: 'Marquer comme lu',
  order: 'Demande', status: 'Statut',
};

export type ConsultText = Strings & { lang: 'en' | 'fr' };
export function useConsultText(): ConsultText {
  const lang = useA11y().language === 'fr' ? 'fr' : 'en';
  return { ...(lang === 'fr' ? fr : en), lang };
}

/** Plain words for the codes the services return; an unknown code gets the general words for a refusal. */
const CODES: Record<string, [string, string]> = {
  no_encounter: [en.noEncounter, fr.noEncounter],
  not_permitted: ['Saved as a draft. Your account can prescribe but not authorise; someone who can authorise must send it to the pharmacy.', 'Enregistrée comme brouillon. Votre compte peut prescrire mais pas autoriser ; une personne habilitée doit l’envoyer à la pharmacie.'],
  interaction_blocked: ['Saved as a draft, not sent: an interaction on the hospital’s list stops this prescription.', 'Enregistrée comme brouillon, non envoyée : une interaction de la liste de l’hôpital arrête cette prescription.'],
  interaction_contraindicated: ['Not sent: an interaction on the hospital’s list stops this prescription.', 'Non envoyée : une interaction de la liste de l’hôpital arrête cette prescription.'],
  interaction_not_acknowledged: ['Not sent yet: tick that you checked the interactions, then send again.', 'Pas encore envoyée : cochez que vous avez vérifié les interactions, puis envoyez de nouveau.'],
  inputs_unknown: ['Not sent yet: safety information is missing. Tick the line that names it to go on, then send again.', 'Pas encore envoyée : une information de sécurité manque. Cochez la ligne qui la nomme pour poursuivre, puis envoyez de nouveau.'],
  allergy_match_reason_required: ['Not sent yet: this medicine matches a recorded allergy. Write why you go on, then send again.', 'Pas encore envoyée : ce médicament correspond à une allergie enregistrée. Écrivez pourquoi vous poursuivez, puis envoyez de nouveau.'],
  allergies_not_acknowledged: ['Not sent: tick the allergy line above, then send again.', 'Non envoyée : cochez la ligne des allergies ci-dessus, puis envoyez de nouveau.'],
  allergies_changed: ['Not sent: the allergies changed. Read them again, tick, then send.', 'Non envoyée : les allergies ont changé. Relisez-les, cochez, puis envoyez.'],
  interaction_override: ['Saved as a draft, not sent: an interaction needs a reason. Finish it on the web Orders and prescriptions page.', 'Enregistrée comme brouillon, non envoyée : une interaction exige un motif. Terminez sur la page web Ordonnances et prescriptions.'],
  independent_check_required: ['Saved as a draft, not sent: this is a high-alert medicine and a second person must check it first.', 'Enregistrée comme brouillon, non envoyée : médicament à haut risque, une deuxième personne doit d’abord le vérifier.'],
  rule_reason_needed: ['Not sent yet: a safety rule asks for a reason. Choose it, then send again.', 'Pas encore envoyée : une règle de sécurité demande un motif. Choisissez-le, puis renvoyez.'],
  review_required: ['Saved as a draft, not sent: a safety rule (allergy or dose) needs a reason. Finish it on the web Orders and prescriptions page.', 'Enregistrée comme brouillon, non envoyée : une règle de sécurité (allergie ou dose) exige un motif. Terminez sur la page web Ordonnances et prescriptions.'],
  rule_rejected: ['Saved as a draft, not sent: a safety rule refuses this prescription.', 'Enregistrée comme brouillon, non envoyée : une règle de sécurité refuse cette prescription.'],
  safety_inputs_incomplete: ['Not sent: the patient’s safety information (allergies, weight) is incomplete.', 'Non envoyée : les informations de sécurité du patient (allergies, poids) sont incomplètes.'],
  formulary_entry_not_active: ['This formulary entry is no longer active.', 'Cette entrée du formulaire n’est plus active.'],
  test_not_configured: ['A chosen test is not configured at this hospital.', 'Une analyse choisie n’est pas configurée dans cet hôpital.'],
  screening_incomplete: [en.incomplete, fr.incomplete],
  screening_reason_required: ['Not sent yet: the patient is or may be pregnant. Write why the examination may go ahead, or choose another outcome, then send again.', 'Pas encore envoyée : la patiente est ou pourrait être enceinte. Écrivez pourquoi l’examen est autorisé, ou choisissez un autre résultat, puis envoyez de nouveau.'],
  screening_protocol_not_configured: [en.noProtocol, fr.noProtocol],
  patient_deceased: ['This patient’s death is recorded, so nothing new can be ordered.', 'Le décès de ce patient est enregistré : aucune nouvelle demande n’est possible.'],
  read_back_required: ['The read-back must be confirmed.', 'La relecture doit être confirmée.'],
  not_recipient: ['This result is addressed to another clinician.', 'Ce résultat est adressé à un autre clinicien.'],
  stale_version: ['Someone else changed this first. Reload and try again.', 'Quelqu’un d’autre l’a modifié avant vous. Rechargez et réessayez.'],
  invalid_request: ['The service refused the request as incomplete.', 'Le service a refusé la demande comme incomplète.'],
  unavailable: ['No clear answer from the hospital. Send it again: it is not recorded twice.', 'Pas de réponse claire de l’hôpital. Envoyez de nouveau : rien n’est enregistré deux fois.'],
  duplicate_active_entry: ['This allergy is already on the list.', 'Cette allergie est déjà sur la liste.'],
  active_entries_exist: ['The list has active allergies. Correct them first.', 'La liste contient des allergies actives. Corrigez-les d’abord.'],
  declared_state_conflict: ['The status chosen does not match the allergies on the list.', 'Le statut choisi ne correspond pas aux allergies de la liste.'],
  uncoded_substance_not_allowed: ['This hospital only accepts substances from its own list. Record this allergy on the computer.', 'Cet hôpital n’accepte que les substances de sa liste. Enregistrez cette allergie sur l’ordinateur.'],
  no_change: ['Nothing was changed.', 'Rien n’a été modifié.'],
  stale_basis: ['The allergy list changed in the meantime. Close, read it again, then decide.', 'La liste d’allergies a changé entre-temps. Fermez, relisez-la, puis décidez.'],
  entry_closed: ['This entry is closed and can no longer be changed.', 'Cette entrée est close et ne peut plus être modifiée.'],
  separation_of_duties: ['At this hospital another person must do this step.', 'Dans cet hôpital, une autre personne doit faire cette étape.'],
  results_incomplete: ['Some results of this order are not verified yet.', 'Des résultats de cette demande ne sont pas encore validés.'],
  already_decided: ['A colleague has already decided this. Reload the list.', 'Un collègue a déjà pris cette décision. Rechargez la liste.'],
  state_conflict: ['This step is not possible now. Reload the record. Some hospitals want a colleague to read a note before it is signed.', 'Cette étape n’est pas possible maintenant. Rechargez le dossier. Certains hôpitaux demandent qu’un collègue relise une note avant la signature.'],
  primary_exists: ['A colleague has recorded another main diagnosis. Open the consultation again, then choose.', 'Un collègue a enregistré un autre diagnostic principal. Rouvrez la consultation, puis choisissez.'],
  diagnosis_closed: ['A colleague has just changed this diagnosis. Open the consultation again.', 'Un collègue vient de modifier ce diagnostic. Rouvrez la consultation.'],
  invalid_icd10_code: ['This diagnosis code is not a valid ICD-10 code. Choose another one from the list.', 'Ce code de diagnostic n’est pas un code CIM-10 valable. Choisissez-en un autre dans la liste.'],
  order_state: ['This order can no longer be changed at this stage.', 'Cette demande ne peut plus être modifiée à ce stade.'],
};

/** The hospital's reasons for going on past a safety rule, in words. A code the hospital added itself is shown as plain words. */
const RULE_REASONS: Record<string, [string, string]> = {
  BENEFIT_OUTWEIGHS_RISK: ['The benefit is greater than the risk', 'Le bénéfice dépasse le risque'], NO_SUITABLE_ALTERNATIVE: ['No other suitable medicine', 'Aucun autre médicament adapté'],
  TOLERATED_BEFORE: ['Taken before without a problem', 'Déjà pris sans problème'], SYNTHETIC_DEMO_OVERRIDE: ['Demonstration reason', 'Motif de démonstration'],
};
export const ruleReason = (code: string, lang: 'en' | 'fr'): string => {
  const s = code.replace(/_/g, ' ').toLowerCase();
  return RULE_REASONS[code]?.[lang === 'fr' ? 1 : 0] ?? s.charAt(0).toUpperCase() + s.slice(1);
};

export function codeText(code: string, lang: 'en' | 'fr'): string {
  const t = CODES[code];
  if (t) return t[lang === 'fr' ? 1 : 0];
  return lang === 'fr' ? 'L’hôpital a refusé cette demande. Vérifiez la saisie, puis réessayez.' : 'The hospital refused this. Check the entry, then try again.';
}

/** Message for any error: a known service code gets its own words, everything else the general words for its status. Never a raw code or a technical message. */
export function errorText(e: unknown, lang: 'en' | 'fr'): string {
  if (e instanceof ApiError) {
    const code = codeOf(e), own = code === 'unavailable' ? undefined : CODES[code];
    return own && e.status >= 400 && e.status < 500 ? own[lang === 'fr' ? 1 : 0] : refusalWords(e.status, e.message, lang === 'fr');
  }
  if (e instanceof NotInMedicuria) return lang === 'fr' ? 'Ceci n’est pas encore disponible sur le téléphone.' : 'This is not available on the phone yet.';
  return lang === 'fr' ? 'Une erreur est survenue. Réessayez.' : 'Something went wrong. Try again.';
}

/** How the laboratory judged a result against the reference values. Only a value the service found within them is called normal. */
export function flagText(flag: unknown, lang: 'en' | 'fr'): string {
  const s = String(flag ?? '').toLowerCase(), pick = (e: string, f: string) => (lang === 'fr' ? f : e);
  if (s.includes('crit') || s === 'hh' || s === 'll' || s === 'aa') return pick('CRITICAL', 'CRITIQUE');
  if (s.startsWith('outside') || s === 'a') return pick('OUTSIDE NORMAL VALUES', 'HORS DES VALEURS NORMALES');
  if (s === 'h' || s === 'high') return pick('HIGH', 'ÉLEVÉ');
  if (s === 'l' || s === 'low') return pick('LOW', 'BAS');
  if (s.startsWith('within') || s === 'n' || s === 'normal') return 'Normal';
  return pick('Not compared with normal values', 'Non comparé aux valeurs normales');
}
