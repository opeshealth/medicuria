/** EN/FR copy for the ward manager approvals screen, plus plain words for hr-payroll-core refusal codes. */
import { useA11y } from '../a11y/A11yProvider';
import { ApiError } from '../api/client';
import { serviceCode } from '../referrals/text';
import { refusalWords } from '../drawn/wire/util';

const en = {
  title: 'Approvals', leave: 'Leave requests', rosters: 'Rosters to review', loading: 'Loading…', retry: 'Try again',
  noLeave: 'No leave request is waiting.', noRosters: 'No roster is waiting for review.', noRead: 'You do not have permission to see approvals.',
  staff: 'Staff', type: 'Type', dates: 'Dates', days: 'Days', department: 'Department', period: 'Period', revision: 'Revision',
  approve: 'Approve', refuse: 'Refuse', publish: 'Publish', confirm: 'Confirm', back: 'Back', done: 'Done.', cancel: 'Close',
  note: 'Reason for refusing (required)', noteNeeded: 'Write a reason before refusing.', more: 'More exist than are shown (first 25).',
  paid: 'paid', unpaid: 'unpaid',
} as const;
type Strings = { [K in keyof typeof en]: string };
const fr: Strings = {
  title: 'Approbations', leave: 'Demandes de congé', rosters: 'Plannings à valider', loading: 'Chargement…', retry: 'Réessayer',
  noLeave: 'Aucune demande de congé en attente.', noRosters: 'Aucun planning en attente de validation.', noRead: 'Vous n’avez pas l’autorisation de voir les approbations.',
  staff: 'Agent', type: 'Type', dates: 'Dates', days: 'Jours', department: 'Service', period: 'Période', revision: 'Version',
  approve: 'Approuver', refuse: 'Refuser', publish: 'Publier', confirm: 'Confirmer', back: 'Retour', done: 'Fait.', cancel: 'Fermer',
  note: 'Motif du refus (obligatoire)', noteNeeded: 'Indiquez un motif avant de refuser.', more: 'Il en existe plus qu’affichés (25 premiers).',
  paid: 'payé', unpaid: 'non payé',
};
export type ManagerText = Strings & { lang: 'en' | 'fr' };
export function useManagerText(): ManagerText {
  const lang = useA11y().language === 'fr' ? 'fr' : 'en';
  return { ...(lang === 'fr' ? fr : en), lang };
}

const CODES: Record<string, [string, string]> = {
  stale_version: ['Someone else changed this first. The list has been reloaded.', 'Quelqu’un d’autre l’a modifié avant vous. La liste a été rechargée.'],
  invalid_transition: ['This is no longer waiting for a decision.', 'Ceci n’attend plus de décision.'],
  decider_must_be_independent: ['You cannot decide your own leave request. Another manager must decide it.', 'Vous ne pouvez pas décider de votre propre demande de congé. Un autre responsable doit le faire.'],
  reviewer_must_be_independent: ['You prepared this roster. Another person must review it.', 'Vous avez préparé ce planning. Une autre personne doit le valider.'],
  reason_required: ['A reason is required to refuse.', 'Un motif est obligatoire pour refuser.'],
  roster_conflict: ['A person of this roster already has a shift at that time.', 'Une personne de ce planning a déjà une garde à cette heure.'],
  coverage_gap: ['Some shifts of this roster do not have enough staff yet.', 'Certaines gardes de ce planning n’ont pas encore assez de personnel.'],
  rest_violation: ['There is not enough rest between two shifts of this roster.', 'Le repos entre deux gardes de ce planning est insuffisant.'],
  insufficient_leave: ['Not enough leave days are left for this request.', 'Il ne reste pas assez de jours de congé pour cette demande.'],
  not_found: ['This request no longer exists.', 'Cette demande n’existe plus.'],
};
export function managerError(e: unknown, lang: 'en' | 'fr'): string {
  if (e instanceof ApiError) {
    const code = serviceCode(e);
    const t = CODES[code];
    return t ? t[lang === 'fr' ? 1 : 0] : refusalWords(e.status, e.message, lang === 'fr');
  }
  return refusalWords(500, undefined, lang === 'fr');
}
