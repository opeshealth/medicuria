/** EN/FR copy for the order panels and the results inbox, and plain words for service refusal codes. */
import { useA11y } from '../a11y/A11yProvider';
import { ApiError } from '../api/client';
import { codeOf } from './orders';

const en = {
  lab: 'Order laboratory tests', imaging: 'Order imaging', rx: 'Prescribe', orderImaging: 'Order imaging',
  loading: 'Loading…', retry: 'Try again', none: 'Nothing here.',
  labEmpty: 'No approved laboratory test is configured at this hospital yet. The laboratory lead must approve tests before they can be ordered.',
  priority: 'Priority', ROUTINE: 'Routine', URGENT: 'Urgent', ASAP: 'As soon as possible', STAT: 'Immediate (STAT)',
  indication: 'Clinical question / indication', fasting: 'Fasting sample', sendLab: 'Send to laboratory', labSent: 'Laboratory order sent to the laboratory.',
  examEmpty: 'This hospital has not chosen any imaging examination yet.', exam: 'Examination',
  noProtocol: 'No approved safety-screening questionnaire for this modality. The imaging lead must approve one before it can be requested.',
  contrast: 'Contrast needed', screening: 'Safety screening', outcome: 'Screening outcome',
  CLEARED: 'Cleared', NOT_CLEARED: 'Not cleared', UNKNOWN: 'Unknown', REFERRED_TO_REVIEWER: 'Refer to reviewer',
  sendImg: 'Send to radiology', imgSent: 'Imaging request sent to radiology.', imgSentReview: 'Imaging request sent; the safety screening must be reviewed before it can be scheduled.',
  accession: 'Accession', verified: 'Verified', incomplete: 'Complete every required field first.',
  allergies: 'Allergies', allergyLoading: 'Reading the allergy record…',
  NOT_ASSESSED: 'Allergies have not been assessed for this patient. Ask the patient or family; if nobody can say, tick the line below.',
  NO_KNOWN_ALLERGIES: 'No known allergies (recorded).', UNKNOWN_ALLERGY: 'Allergy status unknown (recorded with a reason).',
  allergyFail: 'The allergy record could not be read, so prescribing is blocked.',
  medicine: 'Medicine from the approved formulary', searchMed: 'Search the formulary', search: 'Search', noMatch: 'No approved formulary entry matched.',
  change: 'Change', dose: 'Dose', doseUnit: 'Dose unit', route: 'Route', frequency: 'Frequency', asNeeded: 'As needed (PRN)',
  duration: 'Duration', durationUnit: 'Duration unit', qty: 'Quantity to dispense', indicationRx: 'Indication',
  list: 'List', value: 'Value', termFail: 'The terminology lists could not be read.', termEmpty: 'No published list of values exists yet.',
  sendRx: 'Prescribe and send to pharmacy', rxSent: 'Prescription sent to the pharmacy.',
  rxNote: 'On sending, the medication service checks allergies, dose rules and the hospital’s interaction list. If the hospital has no interaction list, you are asked to tick that you checked interactions yourself.',
  tickAllergies: 'I have read these allergies and checked the medicine against them', tickAllergiesUnknown: 'The allergies cannot be known now; I prescribe knowing this',
  recordAllergies: 'This hospital asks for the allergy status first. Record it in Allergies, then return here.',
  tickInteractions: 'I checked the interactions with the patient’s other medicines (the system checked nothing)', tickUnknown: 'Cannot be known now: {what}. I prescribe knowing this.',
  noEncounter: 'This visit has no encounter yet. Start the consultation first.',
  // results inbox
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
  indication: 'Question clinique / indication', fasting: 'Prélèvement à jeun', sendLab: 'Envoyer au laboratoire', labSent: 'Demande d’analyses envoyée au laboratoire.',
  examEmpty: 'Cet hôpital n’a encore choisi aucun examen d’imagerie.', exam: 'Examen',
  noProtocol: 'Aucun questionnaire de sécurité approuvé pour cette modalité. Le responsable d’imagerie doit en approuver un avant toute demande.',
  contrast: 'Produit de contraste', screening: 'Questionnaire de sécurité', outcome: 'Résultat du dépistage',
  CLEARED: 'Autorisé', NOT_CLEARED: 'Non autorisé', UNKNOWN: 'Inconnu', REFERRED_TO_REVIEWER: 'Soumettre au relecteur',
  sendImg: 'Envoyer à la radiologie', imgSent: 'Demande d’imagerie envoyée à la radiologie.', imgSentReview: 'Demande envoyée ; le dépistage doit être revu avant la programmation.',
  accession: 'N° d’accession', verified: 'Validé', incomplete: 'Complétez d’abord tous les champs obligatoires.',
  allergies: 'Allergies', allergyLoading: 'Lecture du dossier d’allergies…',
  NOT_ASSESSED: 'Les allergies de ce patient n’ont pas été évaluées. Interrogez le patient ou la famille ; si personne ne peut le dire, cochez la ligne ci-dessous.',
  NO_KNOWN_ALLERGIES: 'Aucune allergie connue (enregistré).', UNKNOWN_ALLERGY: 'Statut allergique inconnu (enregistré avec un motif).',
  allergyFail: 'Le dossier d’allergies n’a pas pu être lu ; la prescription est bloquée.',
  medicine: 'Médicament du formulaire approuvé', searchMed: 'Rechercher dans le formulaire', search: 'Rechercher', noMatch: 'Aucune entrée approuvée ne correspond.',
  change: 'Changer', dose: 'Dose', doseUnit: 'Unité de dose', route: 'Voie', frequency: 'Fréquence', asNeeded: 'Si besoin',
  duration: 'Durée', durationUnit: 'Unité de durée', qty: 'Quantité à délivrer', indicationRx: 'Indication',
  list: 'Liste', value: 'Valeur', termFail: 'Les listes de terminologie n’ont pas pu être lues.', termEmpty: 'Aucune liste de valeurs publiée.',
  sendRx: 'Prescrire et envoyer à la pharmacie', rxSent: 'Prescription envoyée à la pharmacie.',
  rxNote: 'À l’envoi, le service des médicaments vérifie allergies, règles de dose et interactions. Si l’hôpital n’a pas de liste d’interactions, vous devrez cocher que vous les avez vérifiées vous-même.',
  tickAllergies: 'J’ai lu ces allergies et vérifié le médicament au regard de celles-ci', tickAllergiesUnknown: 'Les allergies ne peuvent pas être connues maintenant ; je prescris en le sachant',
  recordAllergies: 'Cet hôpital demande d’abord le statut allergique. Enregistrez-le dans Allergies, puis revenez ici.',
  tickInteractions: 'J’ai vérifié les interactions avec les autres médicaments du patient (le système n’a rien vérifié)', tickUnknown: 'Ne peut pas être connu maintenant : {what}. Je prescris en le sachant.',
  noEncounter: 'Cette visite n’a pas encore de consultation. Démarrez d’abord la consultation.',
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

/** Plain words for the codes the services return; an unknown code is shown as itself next to the generic message. */
const CODES: Record<string, [string, string]> = {
  no_encounter: [en.noEncounter, fr.noEncounter],
  not_permitted: ['Saved as a draft. Your account can prescribe but not authorise; someone who can authorise must send it to the pharmacy.', 'Enregistrée comme brouillon. Votre compte peut prescrire mais pas autoriser ; une personne habilitée doit l’envoyer à la pharmacie.'],
  interaction_blocked: ['Saved as a draft, not sent: an interaction on the hospital’s list stops this prescription.', 'Enregistrée comme brouillon, non envoyée : une interaction de la liste de l’hôpital arrête cette prescription.'],
  interaction_contraindicated: ['Not sent: an interaction on the hospital’s list stops this prescription.', 'Non envoyée : une interaction de la liste de l’hôpital arrête cette prescription.'],
  interaction_not_acknowledged: ['Not sent yet: tick that you checked the interactions, then send again.', 'Pas encore envoyée : cochez que vous avez vérifié les interactions, puis envoyez de nouveau.'],
  inputs_unknown: ['Not sent yet: safety information is missing. Tick the line that names it to go on, then send again.', 'Pas encore envoyée : une information de sécurité manque. Cochez la ligne qui la nomme pour poursuivre, puis envoyez de nouveau.'],
  allergies_not_acknowledged: ['Not sent: tick the allergy line above, then send again.', 'Non envoyée : cochez la ligne des allergies ci-dessus, puis envoyez de nouveau.'],
  allergies_changed: ['Not sent: the allergies changed. Read them again, tick, then send.', 'Non envoyée : les allergies ont changé. Relisez-les, cochez, puis envoyez.'],
  interaction_override: ['Saved as a draft, not sent: an interaction needs a reason. Finish it on the web Orders and prescriptions page.', 'Enregistrée comme brouillon, non envoyée : une interaction exige un motif. Terminez sur la page web Ordonnances et prescriptions.'],
  independent_check_required: ['Saved as a draft, not sent: this is a high-alert medicine and a second person must check it first.', 'Enregistrée comme brouillon, non envoyée : médicament à haut risque, une deuxième personne doit d’abord le vérifier.'],
  review_required: ['Saved as a draft, not sent: a safety rule (allergy or dose) needs a reason. Finish it on the web Orders and prescriptions page.', 'Enregistrée comme brouillon, non envoyée : une règle de sécurité (allergie ou dose) exige un motif. Terminez sur la page web Ordonnances et prescriptions.'],
  rule_rejected: ['Saved as a draft, not sent: a safety rule refuses this prescription.', 'Enregistrée comme brouillon, non envoyée : une règle de sécurité refuse cette prescription.'],
  safety_inputs_incomplete: ['Not sent: the patient’s safety information (allergies, weight) is incomplete.', 'Non envoyée : les informations de sécurité du patient (allergies, poids) sont incomplètes.'],
  formulary_entry_not_active: ['This formulary entry is no longer active.', 'Cette entrée du formulaire n’est plus active.'],
  test_not_configured: ['A chosen test is not configured at this hospital.', 'Une analyse choisie n’est pas configurée dans cet hôpital.'],
  screening_incomplete: [en.incomplete, fr.incomplete],
  read_back_required: ['The read-back must be confirmed.', 'La relecture doit être confirmée.'],
  not_recipient: ['This result is addressed to another clinician.', 'Ce résultat est adressé à un autre clinicien.'],
  stale_version: ['Someone else changed this first. Reload and try again.', 'Quelqu’un d’autre l’a modifié avant vous. Rechargez et réessayez.'],
  invalid_request: ['The service refused the request as incomplete.', 'Le service a refusé la demande comme incomplète.'],
};

export function codeText(code: string, lang: 'en' | 'fr'): string {
  const t = CODES[code];
  if (t) return t[lang === 'fr' ? 1 : 0];
  return lang === 'fr' ? `Refusé par le service (${code}).` : `Refused by the service (${code}).`;
}

/** Message for any error: 403/503 keep the gateway's clear wording (permission / module not enabled); service codes get plain words. */
export function errorText(e: unknown, lang: 'en' | 'fr'): string {
  if (e instanceof ApiError) {
    if (e.status === 403 || e.status === 503 || e.status === 0) return e.message;
    const code = codeOf(e);
    return code === 'unavailable' ? e.message : codeText(code, lang);
  }
  return e instanceof Error ? e.message : String(e);
}
