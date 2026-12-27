/** Words of the operating theatre pages, in English and French, with the reason of each refusal. */
import { answerCode, answerWords } from '../ward/answers';
import { useA11y } from '../a11y/A11yProvider';

/** Theatre (M14) words. Error codes are the server's (M14Service / database) with the web's wording (apps/web/lib/surgery-and-theatre/theatre-workflow.ts). */
export const en = {
  title: 'Theatre today', loading: 'Loading…', retry: 'Retry', loadError: 'Could not load.', notYet: 'Not available yet',
  today: 'Scheduled today', noneToday: 'No theatre case is scheduled today.', unbooked: 'Waiting for a room and time', noneUnbooked: 'No case is waiting to be booked.', needsNewTime: 'Needs a new time',
  open: 'Open', patient: 'Patient', room: 'Room', time: 'Time', state: 'State', priority: 'Priority', laterality: 'Side', signIn: 'Sign in',
  readyShort: 'Ready', emergencyCase: 'Emergency case', caseTitle: 'Theatre case', procedure: 'Procedure',
  states: { PROPOSED: 'Proposed', BOOKED: 'Booked', PRE_OP_VERIFIED: 'Pre-op verified', IN_PROCEDURE: 'In procedure', RECOVERY: 'Recovery', COMPLETED: 'Completed', CANCELLED: 'Cancelled' } as Record<string, string>,
  priorities: { ELECTIVE: 'Elective', URGENT: 'Urgent', EMERGENCY: 'Emergency' } as Record<string, string>,
  lateralities: { LEFT: 'Left', RIGHT: 'Right', BILATERAL: 'Both sides', MIDLINE: 'Midline', NOT_APPLICABLE: 'Not applicable' } as Record<string, string>,
  phases: { SIGN_IN: 'Sign in', TIME_OUT: 'Time out', SIGN_OUT: 'Sign out' } as Record<string, string>,
  phaseStatuses: { OK: 'Complete', COMPLETE: 'Complete', INCOMPLETE: 'Incomplete', NOT_CONFIGURED: 'Not configured' } as Record<string, string>,
  checklist: 'Surgical safety checklist', notConfigured: 'This phase is not configured. An administrator must set it up and a second person approve it.',
  confirmed: 'Confirmed', notApplicable: 'Not applicable', note: 'Note', naNote: 'Not applicable needs a note.', pickOne: 'Answer at least one item.',
  recordPhase: 'Record answers', answered: 'Answered', partial: (n: number, of: number) => `${n} of ${of} answers recorded.`,
  readiness: 'Pre-op readiness', readinessDone: 'Readiness confirmed', readinessOnlyBooked: 'Readiness can be confirmed once the case is booked.',
  identity: 'I have confirmed the patient identity', confirmedSite: 'Confirmed side', consent: 'Consent basis',
  proof: 'Consent proof', noProof: 'No valid consent proof is on file. The surgeon records the signed form on the hospital computer, in the theatre case.',
  useException: 'Approved emergency consent exception', useWaitingException: 'Emergency consent exception, still to be confirmed', investigations: 'Investigations note', equipment: 'Equipment note', confirmReadiness: 'Confirm readiness',
  readinessTitle: 'Confirm readiness?', readinessBody: 'This records that identity, site and consent were checked. The case becomes pre-op verified.',
  noCheck: 'This hospital does not ask for the readiness check. The theatre nurse or the surgeon marks the case ready; their name and the time are recorded.',
  markReady: 'Mark ready', markReadyTitle: 'Mark ready for theatre?', markReadyBody: 'The case becomes ready without a readiness check, in your name.',
  exceptions: 'Emergency exceptions', recordException: 'Record exception', scope: 'Waives', scopes: { CONSENT: 'Consent', CHECKLIST: 'Checklist phase' } as Record<string, string>,
  reason: 'Reason', rationale: 'Rationale', pending: 'Pending independent approval', approved: 'Approved', approve: 'Approve',
  exceptionOnlyEmergency: 'Only an open emergency-priority case can have an exception.', noReasons: 'No emergency reason is configured.',
  exceptionTitle: 'Record this emergency exception?', exceptionBody: 'A different person must approve it before it can be used.',
  exceptionBodyAfter: 'You can go on now. A different person confirms it afterwards.',
  approvalNote: 'Your confirmation, in a few words', approveTitle: 'Approve this exception?', approveBody: 'You confirm, as a second person, that this emergency exception is justified.',
  signOff: 'Operative summary sign-off', notPrepared: 'No operative summary has been prepared yet.', summaryVersion: 'Version', signed: 'Signatures',
  signOnWeb: 'Signing needs the hospital signing key, so the responsible surgeon signs on a workstation.',
  outcome: 'Operative outcome', cancel: 'Cancel', confirm: 'Confirm', done: 'Recorded.', fillAll: 'Complete every required field.',
  codes: {
    not_found: 'Not found.', stale_version: 'The case changed since you opened it. It was reloaded.', invalid_case_state: 'The case is not in a state that allows this.',
    maker_checker_denied: 'A different person must do this.', capability_denied: 'You do not have permission for this.', note_required: 'Not applicable needs a note.',
    m14_site_mismatch: 'The confirmed side does not match the booked side.', m14_sign_in_not_complete: 'The sign-in checklist is not complete (or not configured).',
    m14_gate_time_out_not_complete: 'The time-out checklist is not complete (or not configured).', m14_gate_sign_out_not_complete: 'The sign-out checklist is not complete (or not configured).',
    m14_consent_proof_invalid: 'There is no valid, unrevoked consent proof for this case.', m14_consent_exception_not_approved: 'The emergency exception has not been independently approved.',
    consent_basis_required: 'Choose either a consent proof or an approved exception.', identity_confirmation_required: 'Identity confirmation is required.',
    m14_checklist_item_not_configured: 'This checklist item is not configured for this phase.', m14_checklist_wrong_case_state: 'This phase cannot be recorded in the current case state.',
    m14_exception_requires_open_emergency_case: 'Only an open emergency-priority case can have an exception.', m14_emergency_reason_not_configured: 'This emergency reason is not configured or not approved.',
    m14_consent_confirmation_note_required: 'Write a few words to confirm this consent exception.',
    decision_already_made: 'This exception has already been approved.', idempotency_collision: 'This request id was already used for different content. Try again.',
    invalid_rationale: 'Enter a rationale (up to 1000 characters).', invalid_reason: 'Choose a reason.', invalid_phase: 'Choose the checklist phase.',
    payment_required: 'Not paid yet: send the patient to the cashier. Nothing was recorded.', payment_price_missing: 'No price yet: the cashier must price it. Nothing was recorded.',
    m14_readiness_check_required: 'Confirm first that the patient is ready.',
  } as Record<string, string>,
};
export type TheatreStrings = typeof en;

export const fr: TheatreStrings = {
  title: 'Bloc opératoire aujourd’hui', loading: 'Chargement…', retry: 'Réessayer', loadError: 'Chargement impossible.', notYet: 'Pas encore disponible',
  today: 'Programmé aujourd’hui', noneToday: 'Aucune intervention programmée aujourd’hui.', unbooked: 'En attente de salle et d’horaire', noneUnbooked: 'Aucun dossier en attente de programmation.', needsNewTime: 'À reprogrammer',
  open: 'Ouvrir', patient: 'Patient', room: 'Salle', time: 'Heure', state: 'État', priority: 'Priorité', laterality: 'Côté', signIn: 'Accueil',
  readyShort: 'Prêt', emergencyCase: 'Cas urgent', caseTitle: 'Dossier opératoire', procedure: 'Intervention',
  states: { PROPOSED: 'Proposé', BOOKED: 'Programmé', PRE_OP_VERIFIED: 'Vérifié en préopératoire', IN_PROCEDURE: 'En cours', RECOVERY: 'Salle de réveil', COMPLETED: 'Terminé', CANCELLED: 'Annulé' },
  priorities: { ELECTIVE: 'Programmée', URGENT: 'Urgente', EMERGENCY: 'Urgence vitale' },
  lateralities: { LEFT: 'Gauche', RIGHT: 'Droit', BILATERAL: 'Bilatéral', MIDLINE: 'Ligne médiane', NOT_APPLICABLE: 'Sans objet' },
  phases: { SIGN_IN: 'Accueil (avant induction)', TIME_OUT: 'Pause avant incision', SIGN_OUT: 'Sortie de salle' },
  phaseStatuses: { OK: 'Terminée', COMPLETE: 'Terminée', INCOMPLETE: 'Incomplète', NOT_CONFIGURED: 'Non configurée' },
  checklist: 'Check-list de sécurité chirurgicale', notConfigured: 'Cette phase n’est pas configurée. Un administrateur doit la définir et une seconde personne l’approuver.',
  confirmed: 'Confirmé', notApplicable: 'Sans objet', note: 'Note', naNote: '« Sans objet » exige une note.', pickOne: 'Répondez à au moins un élément.',
  recordPhase: 'Enregistrer', answered: 'Répondu', partial: (n: number, of: number) => `${n} sur ${of} réponses enregistrées.`,
  readiness: 'Préparation préopératoire', readinessDone: 'Préparation confirmée', readinessOnlyBooked: 'La préparation se confirme une fois le dossier programmé.',
  identity: 'J’ai confirmé l’identité du patient', confirmedSite: 'Côté confirmé', consent: 'Base du consentement',
  proof: 'Preuve de consentement', noProof: 'Aucune preuve de consentement valide. Le chirurgien enregistre le formulaire signé sur l’ordinateur de l’hôpital, dans le dossier opératoire.',
  useException: 'Exception de consentement d’urgence approuvée', useWaitingException: 'Exception de consentement d’urgence, encore à confirmer', investigations: 'Note sur les examens', equipment: 'Note sur le matériel', confirmReadiness: 'Confirmer',
  readinessTitle: 'Confirmer la préparation ?', readinessBody: 'Ceci atteste que l’identité, le site et le consentement ont été vérifiés. Le dossier passe en vérifié préopératoire.',
  noCheck: 'Cet hôpital ne demande pas le contrôle de préparation. L’infirmier du bloc ou le chirurgien marque le dossier prêt ; son nom et l’heure sont enregistrés.',
  markReady: 'Marquer prêt', markReadyTitle: 'Marquer prêt pour le bloc ?', markReadyBody: 'Le dossier passe à « prêt » sans contrôle de préparation, à votre nom.',
  exceptions: 'Exceptions d’urgence', recordException: 'Noter l’exception', scope: 'Lève', scopes: { CONSENT: 'Consentement', CHECKLIST: 'Phase de la check-list' },
  reason: 'Motif', rationale: 'Justification', pending: 'En attente d’approbation indépendante', approved: 'Approuvée', approve: 'Approuver',
  exceptionOnlyEmergency: 'Seul un dossier ouvert de priorité urgence vitale peut avoir une exception.', noReasons: 'Aucun motif d’urgence n’est configuré.',
  exceptionTitle: 'Enregistrer cette exception d’urgence ?', exceptionBody: 'Une autre personne doit l’approuver avant qu’elle puisse servir.',
  exceptionBodyAfter: 'Vous pouvez continuer maintenant. Une autre personne la confirme ensuite.',
  approvalNote: 'Votre confirmation, en quelques mots', approveTitle: 'Approuver cette exception ?', approveBody: 'Vous confirmez, en tant que seconde personne, que cette exception d’urgence est justifiée.',
  signOff: 'Signature du compte rendu opératoire', notPrepared: 'Aucun compte rendu opératoire n’a encore été préparé.', summaryVersion: 'Version', signed: 'Signatures',
  signOnWeb: 'La signature exige la clé de signature de l’établissement : le chirurgien responsable signe sur un poste de travail.',
  outcome: 'Résultat opératoire', cancel: 'Annuler', confirm: 'Confirmer', done: 'Enregistré.', fillAll: 'Remplissez tous les champs obligatoires.',
  codes: {
    not_found: 'Introuvable.', stale_version: 'Le dossier a changé depuis son ouverture. Il a été rechargé.', invalid_case_state: 'L’état du dossier ne permet pas cette action.',
    maker_checker_denied: 'Une autre personne doit réaliser cette étape.', capability_denied: 'Vous n’avez pas l’autorisation de faire ceci.', note_required: '« Sans objet » exige une note.',
    m14_site_mismatch: 'Le côté confirmé ne correspond pas au côté programmé.', m14_sign_in_not_complete: 'L’accueil de la check-list n’est pas terminé (ou pas configuré).',
    m14_gate_time_out_not_complete: 'La pause avant incision n’est pas terminée (ou pas configurée).', m14_gate_sign_out_not_complete: 'La sortie de salle n’est pas terminée (ou pas configurée).',
    m14_consent_proof_invalid: 'Aucune preuve de consentement valide et non révoquée pour ce dossier.', m14_consent_exception_not_approved: 'L’exception d’urgence n’a pas été approuvée de façon indépendante.',
    consent_basis_required: 'Choisissez une preuve de consentement ou une exception approuvée.', identity_confirmation_required: 'La confirmation d’identité est obligatoire.',
    m14_checklist_item_not_configured: 'Cet élément n’est pas configuré pour cette phase.', m14_checklist_wrong_case_state: 'Cette phase ne peut pas être enregistrée dans l’état actuel du dossier.',
    m14_exception_requires_open_emergency_case: 'Seul un dossier ouvert de priorité urgence vitale peut avoir une exception.', m14_emergency_reason_not_configured: 'Ce motif d’urgence n’est pas configuré ou pas approuvé.',
    m14_consent_confirmation_note_required: 'Écrivez quelques mots pour confirmer cette exception de consentement.',
    decision_already_made: 'Cette exception est déjà approuvée.', idempotency_collision: 'Cet identifiant de requête a déjà servi pour un autre contenu. Réessayez.',
    invalid_rationale: 'Saisissez une justification (1000 caractères au plus).', invalid_reason: 'Choisissez un motif.', invalid_phase: 'Choisissez la phase de la check-list.',
    payment_required: 'Pas encore payé : envoyez le patient à la caisse. Rien n’a été enregistré.', payment_price_missing: 'Pas encore de prix : la caisse doit le fixer. Rien n’a été enregistré.',
    m14_readiness_check_required: 'Confirmez d’abord que le patient est prêt.',
  },
};

export function useTheatreT(): TheatreStrings {
  return useA11y().language === 'fr' ? fr : en;
}

export const theatreErrorCode = answerCode;
export function theatreError(t: TheatreStrings, e: unknown): string { return answerWords(t, t === fr, e); }
