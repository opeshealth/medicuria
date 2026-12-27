/** Words of the imaging pages, in English and French, with the reason of each refusal. */
import { errorWords } from '../drawn/useLoad';
import { ApiError } from '../api/client';
import { NotInMedicuria } from '../medicuria/gateway';
import { useA11y } from '../a11y/A11yProvider';
import { refusalWords } from '../drawn/wire/util';

const en = {
  alerts: 'Alerts', me: 'Profile', yes: 'Yes', no: 'No',
  title: 'Imaging board', titleEcho: 'Echography board', worklist: 'Worklist', loadError: 'Could not load. Try again.', retry: 'Try again', none: 'Nothing here.', noMatch: 'No match.',
  searchPh: 'Search patient, number or exam',
  tabs: { requests: 'Requests', screening: 'Screening review', schedule: 'To book', acquisition: 'To scan', verification: 'To verify', results: 'Results' } as Record<string, string>,
  life: { REQUESTED: 'Requested', SCHEDULED: 'Booked', ACQUIRED: 'Examined', REPORTED: 'Reported', VERIFIED: 'Verified' } as Record<string, string>,
  screen: { CLEARED: 'Screening cleared', PENDING_REVIEW: 'Screening review needed', REVIEW_APPROVED: 'Screening approved', REVIEW_DECLINED: 'Screening declined' } as Record<string, string>,
  cancelled: 'Cancelled', critical: 'Critical finding', contrast: 'Contrast', version: 'Version', amendment: 'Amendment', submitted: 'Submitted', verifiedAt: 'Verified',
  accession: 'Accession', modality: 'Modality', requested: 'Requested', payment: 'Payment', indication: 'Indication', state: 'State',
  bookings: 'Booking', book: 'Book appointment', appointmentRef: 'Appointment of this patient', needAppointment: 'Choose the appointment first.', noAppointment: 'This patient has no imaging appointment in the next 7 days. Reception books it first.', booked: 'Appointment linked.',
  acquire: 'Record the scan', outcome: 'Outcome', outcomes: { COMPLETED: 'Completed', PARTIAL: 'Partial' } as Record<string, string>,
  series: 'Number of series', instances: 'Number of images', studyUid: 'Study number from the machine (leave empty when it came from the worklist)',
  identity: 'Patient identity confirmed at the scanner', contrastGiven: 'Contrast given', contrastAgent: 'Contrast agent', contrastVolume: 'Contrast volume (ml)',
  needCounts: 'Enter whole numbers for series and images.', needIdentity: 'Confirm the patient identity first.', acquired: 'Scan recorded.',
  viewer: 'Open images', viewerRefused: 'Viewer not available', viewerBadUrl: 'The viewer address is not a safe https address; it was not opened.',
  report: 'Report', reports: 'Reports', newDraft: 'New report draft', amend: 'Amend', amendReason: 'Amendment reason', findings: 'Findings', impression: 'Impression', comparison: 'Comparison',
  criticalFlag: 'Critical finding', criticalDef: 'Critical finding type', noCriticalDefs: 'No critical-finding types are configured at this hospital: the flag is recorded without a type.',
  saveDraft: 'Save draft', saved: 'Draft saved.', submit: 'Send for check', submittedOk: 'Report submitted. Another person verifies it.',
  verify: 'Verify', verifiedOk: 'Report verified.', returnIt: 'Return to author', returnReason: 'Return reason', returnedOk: 'Report returned to the author.',
  selfVerifyNote: 'You wrote this report. Where the hospital asks for a second reader, another person must verify or return it.',
  reportStatus: { DRAFT: 'Draft', SUBMITTED: 'Submitted', VERIFIED: 'Verified', RETURNED: 'Returned', SUPERSEDED: 'Superseded' } as Record<string, string>,
  reviewTitle: 'Screening review', review: 'Safety questions', decision: 'Decision', decisions: { APPROVED: 'Approve the exam', DECLINED: 'Decline the exam' } as Record<string, string>, reason: 'Reason', reviewed: 'Screening decision recorded.',
  needChoice: 'Choose a decision and a reason.',
  reasons: {
    CLARIFICATION_NEEDED: 'Clarification needed', INCOMPLETE_REPORT: 'Incomplete report', WRONG_STUDY_OR_PATIENT: 'Wrong study or patient', OTHER: 'Other',
    RISK_ACCEPTABLE: 'Risk acceptable', PRECAUTIONS_IN_PLACE: 'Precautions in place', CONTRAINDICATED: 'Contraindicated', ALTERNATIVE_EXAM_ADVISED: 'Alternative exam advised',
    ADDENDUM: 'Addendum', CORRECTION: 'Correction',
  } as Record<string, string>,
  history: 'History', answers: 'Safety answers', patient: 'Patient', sendAgain: 'Send again', resume: 'The last send was not confirmed. Send again (same command, no duplicate).',
  priorities: { URGENT: 'Urgent', ASAP: 'As soon as possible', STAT: 'Emergency' } as Record<string, string>,
  codes: {
    payment_required: 'Not paid yet: send the patient to the cashier.',
    payment_price_missing: 'No price yet: the cashier must price it.',
    command_id_reused: 'The first sending had already arrived with other values. Open the record again and check what is written.',
    patient_deceased: 'This patient is recorded as deceased.',
    patient_merged: 'This patient record was merged with another one. Open the other record.',
    vetting_required: 'The radiologist must accept this request first.',
    walk_in_not_allowed: 'This hospital scans by appointment only. Book this examination first.',
    sonographer_reports_off: 'In this hospital only the radiologist writes ultrasound reports.',
    arrival_screening_required: 'Ask the safety questions first, then record the scan.',
    arrival_screening_not_cleared: 'A safety answer still waits for the radiologist. Do not scan yet.',
    screening_protocol_not_configured: 'The hospital has no approved safety questions for this examination yet.',
    contrast_answer_required: 'Say whether contrast was given.',
    machine_out_of_service: 'This machine is out of service. Choose another one.',
    already_arrived: 'This patient is already recorded as arrived.',
    already_released: 'This result was already handed over.',
    critical_unacknowledged: 'The doctor must confirm the critical finding before the result is handed over.',
    alert_closed: 'This critical finding is already confirmed.',
    receiver_required: 'Name the person who was told.',
    read_back_required: 'The finding must be read back first.',
    invalid_attempt: 'Check how the person was called and the answer.',
    invalid_vetting: 'Check the protocol or the reason.',
    invalid_check_in: 'Check the identity, the examination, the preparation and the receipt number.',
    invalid_screening: 'Check the safety answers. With an allergy, write why the examination is safe.',
    invalid_release: 'Check who collects the result and the identity check.',
    invalid_repeat_reject: 'Check the reason and the number of images.',
    invalid_maintenance: 'Check the texts and the result of this record.',
    machine_required: 'Choose the room or machine used. Record the scan from the arrivals and scanning page.',
    invalid_badge: 'Check the badge number, the month and the doses.',
    invalid_stock: 'Check the quantity.',
    insufficient_stock: 'There is not enough in stock for this quantity.',
    separation_of_duties: 'The service refused: the same person cannot author and verify (or request and review) this. Another person must do it.',
    stale_version: 'Someone changed this before you. Reload and try again.', conflict: 'Someone changed this before you. Reload and try again.',
    illegal_state: 'This exam is not in a state that allows this.', not_found: 'Not found or outside your scope.', permission_denied: 'You do not have permission to do this.',
    forbidden: 'You do not have permission to do this.', invalid_request: 'The request was not accepted.', request_cancelled: 'This request was cancelled.',
    screening_pending: 'Screening review is still pending.', screening_declined: 'Screening was declined.', study_not_acquired: 'The examination has not been done yet.',
    report_already_open: 'A report draft is already open for this exam.', report_already_decided: 'This report has already been verified or returned.',
    report_incomplete: 'The report is incomplete.', invalid_report: 'The report was not accepted (check the text and critical-finding type).',
    report_template_not_configured: 'No report template is configured for this modality at this hospital.', invalid_review: 'Choose a decision and a valid reason.',
    invalid_reason: 'The reason is not valid.', invalid_booking: 'The booking was not accepted.', invalid_acquisition: 'The details of the scan were not accepted.',
    appointment_not_found: 'Appointment not found.', appointment_not_active: 'The appointment is not active.', appointment_patient_mismatch: 'The appointment is for another patient.',
    appointment_not_usable: 'The appointment cannot be used.', appointment_procedure_mismatch: 'The appointment is for another procedure.', appointment_already_linked: 'An appointment is already linked.',
    study_already_recorded: 'The scan is already recorded.', viewer_launch_already_used: 'This viewer launch was already used.', configuration_not_active: 'The selected configuration is not active.',
    scheduling_unavailable: 'Scheduling is not connected at this hospital yet.', imaging_resource_not_configured: 'No imaging room or device is configured.',
  } as Record<string, string>,
  failed: 'Something went wrong on this device. Try again.', notYet: 'Not available in Medicuria yet',
};
export type ImagingStrings = typeof en;

const fr: ImagingStrings = {
  alerts: 'Alertes', me: 'Profil', yes: 'Oui', no: 'Non',
  title: 'Tableau imagerie', titleEcho: 'Tableau échographie', worklist: 'Liste de travail', loadError: 'Chargement impossible. Réessayez.', retry: 'Réessayer', none: 'Rien ici.', noMatch: 'Aucun résultat.',
  searchPh: 'Rechercher patient, numéro ou examen',
  tabs: { requests: 'Demandes', screening: 'Questionnaires de sécurité', schedule: 'À programmer', acquisition: 'À examiner', verification: 'À valider', results: 'Résultats' },
  life: { REQUESTED: 'Demandé', SCHEDULED: 'Programmé', ACQUIRED: 'Examiné', REPORTED: 'Compte rendu', VERIFIED: 'Validé' },
  screen: { CLEARED: 'Questionnaire de sécurité validé', PENDING_REVIEW: 'Questionnaire de sécurité à examiner', REVIEW_APPROVED: 'Questionnaire de sécurité approuvé', REVIEW_DECLINED: 'Examen refusé pour raison de sécurité' },
  cancelled: 'Annulé', critical: 'Résultat critique', contrast: 'Contraste', version: 'Version', amendment: 'Rectificatif', submitted: 'Soumis', verifiedAt: 'Validé',
  accession: 'Accession', modality: 'Modalité', requested: 'Demandé', payment: 'Paiement', indication: 'Indication', state: 'État',
  bookings: 'Rendez-vous', book: 'Lier un rendez-vous', appointmentRef: 'Rendez-vous de ce patient', needAppointment: 'Choisissez d’abord le rendez-vous.', noAppointment: 'Ce patient n’a pas de rendez-vous d’imagerie dans les 7 prochains jours. L’accueil le prend d’abord.', booked: 'Rendez-vous lié.',
  acquire: 'Enregistrer l’examen', outcome: 'Issue', outcomes: { COMPLETED: 'Terminé', PARTIAL: 'Partiel' },
  series: 'Nombre de séries', instances: 'Nombre d’images', studyUid: 'Numéro de l’étude sur l’appareil (laisser vide s’il vient de la liste de travail)',
  identity: 'Identité du patient confirmée à l’appareil', contrastGiven: 'Contraste administré', contrastAgent: 'Produit de contraste', contrastVolume: 'Volume de contraste (ml)',
  needCounts: 'Saisissez des nombres entiers pour les séries et les images.', needIdentity: 'Confirmez d’abord l’identité du patient.', acquired: 'Examen enregistré.',
  viewer: 'Ouvrir les images', viewerRefused: 'Visionneuse indisponible', viewerBadUrl: 'L’adresse de la visionneuse n’est pas une adresse https sûre ; elle n’a pas été ouverte.',
  report: 'Compte rendu', reports: 'Comptes rendus', newDraft: 'Nouveau brouillon', amend: 'Rectifier', amendReason: 'Motif du rectificatif', findings: 'Constatations', impression: 'Conclusion', comparison: 'Comparaison',
  criticalFlag: 'Résultat critique', criticalDef: 'Type de résultat critique', noCriticalDefs: 'Aucun type de résultat critique n’est configuré : le signalement est enregistré sans type.',
  saveDraft: 'Garder le brouillon', saved: 'Brouillon enregistré.', submit: 'Faire valider', submittedOk: 'Compte rendu soumis. Une autre personne le valide.',
  verify: 'Valider', verifiedOk: 'Compte rendu validé.', returnIt: 'Renvoyer à l’auteur', returnReason: 'Motif du renvoi', returnedOk: 'Compte rendu renvoyé à l’auteur.',
  selfVerifyNote: 'Vous avez rédigé ce compte rendu. Si l’hôpital demande un second lecteur, une autre personne doit le valider ou le renvoyer.',
  reportStatus: { DRAFT: 'Brouillon', SUBMITTED: 'Soumis', VERIFIED: 'Validé', RETURNED: 'Renvoyé', SUPERSEDED: 'Remplacé' },
  reviewTitle: 'Questionnaire de sécurité', review: 'Sécurité', decision: 'Décision', decisions: { APPROVED: 'Approuver l’examen', DECLINED: 'Refuser l’examen' }, reason: 'Motif', reviewed: 'Décision enregistrée.',
  needChoice: 'Choisissez une décision et un motif.',
  reasons: {
    CLARIFICATION_NEEDED: 'Précision nécessaire', INCOMPLETE_REPORT: 'Compte rendu incomplet', WRONG_STUDY_OR_PATIENT: 'Mauvaise étude ou mauvais patient', OTHER: 'Autre',
    RISK_ACCEPTABLE: 'Risque acceptable', PRECAUTIONS_IN_PLACE: 'Précautions en place', CONTRAINDICATED: 'Contre-indiqué', ALTERNATIVE_EXAM_ADVISED: 'Autre examen conseillé',
    ADDENDUM: 'Addendum', CORRECTION: 'Correction',
  },
  history: 'Historique', answers: 'Réponses de sécurité', patient: 'Patient', sendAgain: 'Renvoyer', resume: 'Le dernier envoi n’a pas été confirmé. Renvoyer (même commande, sans doublon).',
  priorities: { URGENT: 'Urgent', ASAP: 'Dès que possible', STAT: 'Urgence vitale' },
  codes: {
    payment_required: 'Pas encore payé : envoyez le patient à la caisse.',
    payment_price_missing: 'Pas encore de prix : la caisse doit fixer le prix.',
    command_id_reused: 'Le premier envoi était déjà arrivé avec d’autres valeurs. Rouvrez le dossier et vérifiez ce qui est écrit.',
    patient_deceased: 'Ce patient est enregistré comme décédé.',
    patient_merged: 'Ce dossier a été fusionné avec un autre. Ouvrez l’autre dossier.',
    vetting_required: 'Le radiologue doit d’abord accepter cette demande.',
    walk_in_not_allowed: 'Cet hôpital fait les examens sur rendez-vous seulement. Programmez d’abord cet examen.',
    sonographer_reports_off: 'Dans cet hôpital, seul le radiologue rédige les comptes rendus d’échographie.',
    arrival_screening_required: 'Posez d’abord les questions de sécurité, puis enregistrez l’examen.',
    arrival_screening_not_cleared: 'Une réponse de sécurité attend le radiologue. Ne faites pas encore l’examen.',
    screening_protocol_not_configured: 'L’hôpital n’a pas encore de questions de sécurité approuvées pour cet examen.',
    contrast_answer_required: 'Indiquez si un produit de contraste a été injecté.',
    machine_out_of_service: 'Cet appareil est hors service. Choisissez-en un autre.',
    already_arrived: 'L’arrivée de ce patient est déjà enregistrée.',
    already_released: 'Ce résultat a déjà été remis.',
    critical_unacknowledged: 'Le médecin doit confirmer le résultat critique avant la remise.',
    alert_closed: 'Ce résultat critique est déjà confirmé.',
    receiver_required: 'Indiquez la personne informée.',
    read_back_required: 'Le résultat doit d’abord être relu.',
    invalid_attempt: 'Vérifiez le moyen d’appel et la réponse.',
    invalid_vetting: 'Vérifiez le protocole ou le motif.',
    invalid_check_in: 'Vérifiez l’identité, l’examen, la préparation et le numéro de reçu.',
    invalid_screening: 'Vérifiez les réponses de sécurité. En cas d’allergie, écrivez pourquoi l’examen est sans danger.',
    invalid_release: 'Vérifiez la personne qui retire le résultat et son identité.',
    invalid_repeat_reject: 'Vérifiez le motif et le nombre d’images.',
    invalid_maintenance: 'Vérifiez les textes et le résultat de cette fiche.',
    invalid_badge: 'Vérifiez le numéro du dosimètre, le mois et les doses.',
    invalid_stock: 'Vérifiez la quantité.',
    insufficient_stock: 'Le stock ne suffit pas pour cette quantité.',
    machine_required: 'Choisissez la salle ou l’appareil utilisé. Enregistrez l’examen depuis la page des arrivées et examens.',
    separation_of_duties: 'Refusé par le service : la même personne ne peut pas rédiger et valider (ou demander et revoir) ceci. Une autre personne doit le faire.',
    stale_version: 'Quelqu’un a modifié ceci avant vous. Rechargez et réessayez.', conflict: 'Quelqu’un a modifié ceci avant vous. Rechargez et réessayez.',
    illegal_state: 'L’examen n’est pas dans un état qui permet ceci.', not_found: 'Introuvable ou hors de votre périmètre.', permission_denied: 'Vous n’avez pas l’autorisation de faire ceci.',
    forbidden: 'Vous n’avez pas l’autorisation de faire ceci.', invalid_request: 'La demande n’a pas été acceptée.', request_cancelled: 'Cette demande a été annulée.',
    screening_pending: 'Le questionnaire de sécurité attend le radiologue.', screening_declined: 'L’examen a été refusé pour raison de sécurité.', study_not_acquired: 'L’examen n’a pas encore été fait.',
    report_already_open: 'Un brouillon est déjà ouvert pour cet examen.', report_already_decided: 'Ce compte rendu a déjà été validé ou renvoyé.',
    report_incomplete: 'Le compte rendu est incomplet.', invalid_report: 'Le compte rendu n’a pas été accepté (vérifiez le texte et le type de résultat critique).',
    report_template_not_configured: 'Aucun modèle de compte rendu n’est configuré pour cette modalité.', invalid_review: 'Choisissez une décision et un motif valide.',
    invalid_reason: 'Le motif n’est pas valide.', invalid_booking: 'Le rendez-vous n’a pas été accepté.', invalid_acquisition: 'Les données de l’examen n’ont pas été acceptées.',
    appointment_not_found: 'Rendez-vous introuvable.', appointment_not_active: 'Le rendez-vous n’est pas actif.', appointment_patient_mismatch: 'Le rendez-vous concerne un autre patient.',
    appointment_not_usable: 'Le rendez-vous ne peut pas être utilisé.', appointment_procedure_mismatch: 'Le rendez-vous concerne un autre examen.', appointment_already_linked: 'Un rendez-vous est déjà lié.',
    study_already_recorded: 'L’examen est déjà enregistré.', viewer_launch_already_used: 'Ce lancement de visionneuse a déjà été utilisé.', configuration_not_active: 'La configuration choisie n’est pas active.',
    scheduling_unavailable: 'L’agenda n’est pas encore connecté dans cet établissement.', imaging_resource_not_configured: 'Aucune salle ou appareil d’imagerie n’est configuré.',
  },
  failed: 'Un problème est survenu sur cet appareil. Réessayez.', notYet: 'Pas encore disponible dans Medicuria',
};

export const imagingStrings = { en, fr };
/** The words of each refusal code, shared with the drawn pages. */
export const imagingCodes = { en: en.codes, fr: fr.codes };

export function useImagingT(): ImagingStrings {
  return useA11y().language === 'fr' ? fr : en;
}

/** The server's refusal in words: a known code by its own sentence, any other by what its status means. Never hidden, never a raw code. */
export function imagingError(t: ImagingStrings, e: unknown): string {
  if (e instanceof NotInMedicuria) return `${t.notYet}: ${e.feature}`;
  if (e instanceof ApiError) {
    const data = e.data as { code?: unknown; title?: unknown } | undefined;
    const code = data && typeof data.code === 'string' ? data.code : data && typeof data.title === 'string' ? data.title : null;
    if (code && t.codes[code]) return t.codes[code];
    return refusalWords(e.status, e.message, t === fr);
  }
  return errorWords(e, t === fr);
}
