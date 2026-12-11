/** EN/FR copy for the phone referral screens, plus plain words for referrals-core refusal codes. */
import { useA11y } from '../a11y/A11yProvider';
import { ApiError } from '../api/client';

const en = {
  title: 'Referrals', detailTitle: 'Referral', loading: 'Loading…', retry: 'Try again', loadFail: 'Referrals could not be read.',
  outgoing: 'With our team (referring side)', incoming: 'With the receiving facility', none: 'No referral here.', more: 'Show more',
  patient: 'Patient', reason: 'Reason', urgency: 'Urgency', deadline: 'Answer by', created: 'Created', status: 'Status', overdue: 'Overdue',
  openChart: 'Open record', open: 'Open', history: 'History', historyNone: 'No step recorded yet.', escalations: 'Open escalations',
  attachments: 'Signed documents', link: 'Linked visit', linked: 'Linked', notLinked: 'Not linked', lastReason: 'Last reason',
  actions: 'Next step', noAction: 'There is no step you can take on this referral now.',
  authorize: 'Authorize', send: 'Send', accept: 'Accept', reject: 'Decline', attend: 'Record attendance', cancel: 'Cancel referral',
  withdraw: 'Withdraw', reopen: 'Reopen for correction', done: 'Done.', confirm: 'Confirm', back: 'Back',
  proof: 'Issued proof', proofNone: 'No issued proof is waiting for this step. It must be recorded and issued under Authority evidence on the web.',
  proofFail: 'The evidence register could not be read. This does not mean there is no proof.', validUntil: 'valid until',
  capacity: 'Capacity code (for example BED_AVAILABLE)', reasonCode: 'Reason code (capital letters, for example NO_CAPACITY)',
  badCode: 'Use capital letters, digits and _ only.',
  independent: 'A different person must take the next step: the one who created or reopened a referral cannot authorize it, and the one who authorized it cannot send it.',
  createWeb: 'New referrals are prepared on the web (Referral preparation): the signed summary note is fingerprinted by the server there, never on a phone.',
  closeWeb: 'Handover and closure are recorded on the web: they need the transport, risk and returned-advice details read by the server.',
  DRAFT: 'Draft', AUTHORIZED: 'Authorized', SENT: 'Sent', ACCEPTED: 'Accepted', REJECTED: 'Declined', TRANSFERRED: 'Handed over',
  ATTENDED: 'Attended', CLOSED: 'Closed', CANCELLED: 'Cancelled', WITHDRAWN: 'Withdrawn',
  ROUTINE: 'Routine', URGENT: 'Urgent', EMERGENCY: 'Emergency', REFERRING: 'Referring side', RECEIVING: 'Receiving side',
  all: 'All', toSend: 'To send', waiting: 'Awaiting answer', followup: 'Follow-up', closedGroup: 'Closed',
} as const;
type Strings = { [K in keyof typeof en]: string };
const fr: Strings = {
  title: 'Références', detailTitle: 'Référence', loading: 'Chargement…', retry: 'Réessayer', loadFail: 'Les références n’ont pas pu être lues.',
  outgoing: 'Chez notre équipe (côté référent)', incoming: 'Chez l’établissement receveur', none: 'Aucune référence ici.', more: 'Afficher plus',
  patient: 'Patient', reason: 'Motif', urgency: 'Urgence', deadline: 'Réponse avant', created: 'Créée', status: 'Statut', overdue: 'En retard',
  openChart: 'Ouvrir le dossier', open: 'Ouvrir', history: 'Historique', historyNone: 'Aucune étape enregistrée.', escalations: 'Escalades ouvertes',
  attachments: 'Documents signés', link: 'Visite liée', linked: 'Liée', notLinked: 'Non liée', lastReason: 'Dernier motif',
  actions: 'Étape suivante', noAction: 'Vous ne pouvez faire aucune étape sur cette référence pour l’instant.',
  authorize: 'Autoriser', send: 'Envoyer', accept: 'Accepter', reject: 'Refuser', attend: 'Enregistrer la venue', cancel: 'Annuler la référence',
  withdraw: 'Retirer', reopen: 'Rouvrir pour correction', done: 'Fait.', confirm: 'Confirmer', back: 'Retour',
  proof: 'Preuve émise', proofNone: 'Aucune preuve émise pour cette étape. Elle doit être enregistrée et émise sous Preuves d’autorité, sur le web.',
  proofFail: 'Le registre des preuves n’a pas pu être lu. Cela ne signifie pas qu’aucune preuve n’existe.', validUntil: 'valide jusqu’au',
  capacity: 'Code de capacité (par exemple BED_AVAILABLE)', reasonCode: 'Code du motif (majuscules, par exemple NO_CAPACITY)',
  badCode: 'Utilisez seulement des majuscules, des chiffres et _.',
  independent: 'Une autre personne doit faire l’étape suivante : qui a créé ou rouvert une référence ne peut pas l’autoriser, et qui l’a autorisée ne peut pas l’envoyer.',
  createWeb: 'Les nouvelles références se préparent sur le web (Préparation d’une référence) : l’empreinte de la note de résumé signée y est calculée par le serveur, jamais sur un téléphone.',
  closeWeb: 'Le transfert et la clôture s’enregistrent sur le web : ils exigent le transport, les risques et l’avis de retour lus par le serveur.',
  DRAFT: 'Brouillon', AUTHORIZED: 'Autorisée', SENT: 'Envoyée', ACCEPTED: 'Acceptée', REJECTED: 'Refusée', TRANSFERRED: 'Transférée',
  ATTENDED: 'Venue enregistrée', CLOSED: 'Clôturée', CANCELLED: 'Annulée', WITHDRAWN: 'Retirée',
  ROUTINE: 'Routine', URGENT: 'Urgente', EMERGENCY: 'Urgence vitale', REFERRING: 'Côté référent', RECEIVING: 'Côté receveur',
  all: 'Toutes', toSend: 'À envoyer', waiting: 'En attente de réponse', followup: 'Suivi', closedGroup: 'Clôturées',
};
export type ReferralText = Strings & { lang: 'en' | 'fr'; word: (code: string | null | undefined) => string };

export function useReferralText(): ReferralText {
  const lang = useA11y().language === 'fr' ? 'fr' : 'en';
  const s = lang === 'fr' ? fr : en;
  const word = (code: string | null | undefined) => (code ? ((s as Record<string, string>)[code] ?? code.replace(/_/g, ' ').toLowerCase()) : '—');
  return { ...s, lang, word };
}

const CODES: Record<string, [string, string]> = {
  independent_checker_required: [en.independent, fr.independent],
  stale_version: ['Someone else changed this referral first. It has been reloaded; check it and try again.', 'Quelqu’un d’autre a modifié cette référence avant vous. Elle a été rechargée ; vérifiez et réessayez.'],
  invalid_transition: ['This step is not possible in the referral’s current state.', 'Cette étape n’est pas possible dans l’état actuel de la référence.'],
  evidence_unavailable: ['The required proof is missing, expired or does not match this patient and referral.', 'La preuve exigée manque, a expiré ou ne correspond pas à ce patient et à cette référence.'],
  reason_required: ['A reason code is required for this step.', 'Un code de motif est exigé pour cette étape.'],
  capacity_required: ['A capacity code is required to accept.', 'Un code de capacité est exigé pour accepter.'],
  grant_denied: ['You do not have permission to do this.', 'Vous n’avez pas l’autorisation de faire ceci.'],
  not_found: ['This referral was not found.', 'Cette référence est introuvable.'],
};
/** referrals-core and scheduling-core answer refusals as {error: code}; some gateways use {code}. */
export function serviceCode(e: unknown): string {
  if (e instanceof ApiError && e.data && typeof e.data === 'object') {
    const d = e.data as { error?: unknown; code?: unknown };
    if (typeof d.error === 'string') return d.error;
    if (typeof d.code === 'string') return d.code;
  }
  return 'unavailable';
}
export function referralError(e: unknown, lang: 'en' | 'fr'): string {
  if (e instanceof ApiError) {
    if (e.status === 403 || e.status === 503 || e.status === 0) return e.message;
    const code = serviceCode(e);
    if (code === 'unavailable') return e.message;
    const t = CODES[code];
    if (t) return t[lang === 'fr' ? 1 : 0];
    return lang === 'fr' ? `Refusé par le service (${code}).` : `Refused by the service (${code}).`;
  }
  return e instanceof Error ? e.message : String(e);
}
