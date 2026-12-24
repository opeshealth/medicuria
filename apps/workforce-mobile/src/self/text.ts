/** Words of the pages about the person's own work, in English and French. */
import { useA11y } from '../a11y/A11yProvider';
import { ApiError } from '../api/client';
import { codeOf } from './api';

const en = {
  leaveTitle: 'My leave', balances: 'Balances', days: 'days', unpaid: 'Unpaid', hireDateToConfirm: 'Hire date to confirm', requestTitle: 'Request leave', type: 'Leave type',
  from: 'First day (DD/MM/YYYY)', to: 'Last day (DD/MM/YYYY)', send: 'Request leave', sent: 'Leave request sent for approval.',
  history: 'My requests', none: 'You have no leave requests.', loading: 'Loading your leave…', loadError: 'Your leave could not be loaded.',
  unlinked: 'Your account is not linked to a staff record yet. Ask HR to link it from your profile.',
  needs: 'Choose a leave type and both dates (last day not before the first).', failed: 'The leave request was not sent. Try again.',
  note: 'Note', status: { SUBMITTED: 'Waiting', APPROVED: 'Approved', REJECTED: 'Refused', CANCELLED: 'Cancelled' } as Record<string, string>,
  noCancel: 'To withdraw a waiting request, go to your desk’s menu, open My leave, choose the request, then Withdraw the request.',
  dirTitle: 'Staff directory', search: 'Search by name, job or department', dirLoading: 'Loading the directory…',
  dirError: 'The directory could not be loaded.', dirEmpty: 'No staff match.', job: 'Job', department: 'Department',
  noPhone: 'Phone numbers are not shared in the directory.', retry: 'Try again',
  codes: {
    hire_date_to_confirm: 'Your hire date is not known yet. Ask Human Resources to enter it.',
    insufficient_leave: 'Your balance is too low for these days.', duplicate_record: 'You already have a leave request covering these dates.',
    invalid_leave: 'These dates cannot be requested. Check the dates and that they include a working day.',
    staff_record_not_linked: 'Your account is not linked to a staff record yet.',
    invalid_transition: 'Your staff record is not active, so leave cannot be requested.', not_found: 'That leave type no longer exists.',
  } as Record<string, string>,
};
const fr: typeof en = {
  leaveTitle: 'Mes congés', balances: 'Soldes', days: 'jours', unpaid: 'Non payé', hireDateToConfirm: 'Date d’embauche à confirmer', requestTitle: 'Demander un congé', type: 'Type de congé',
  from: 'Premier jour (JJ/MM/AAAA)', to: 'Dernier jour (JJ/MM/AAAA)', send: 'Demander un congé', sent: 'Demande de congé envoyée pour approbation.',
  history: 'Mes demandes', none: 'Vous n’avez aucune demande de congé.', loading: 'Chargement de vos congés…', loadError: 'Vos congés n’ont pas pu être chargés.',
  unlinked: 'Votre compte n’est pas encore associé à un dossier du personnel. Demandez aux RH de l’associer depuis votre profil.',
  needs: 'Choisissez un type de congé et les deux dates (le dernier jour pas avant le premier).', failed: 'La demande de congé n’a pas été envoyée. Réessayez.',
  note: 'Note', status: { SUBMITTED: 'En attente', APPROVED: 'Approuvé', REJECTED: 'Refusé', CANCELLED: 'Annulé' },
  noCancel: 'Pour retirer une demande en attente, ouvrez Mes congés dans le menu de votre poste, choisissez la demande, puis Retirer la demande.',
  dirTitle: 'Annuaire du personnel', search: 'Rechercher par nom, poste ou service', dirLoading: 'Chargement de l’annuaire…',
  dirError: 'L’annuaire n’a pas pu être chargé.', dirEmpty: 'Aucun membre du personnel ne correspond.', job: 'Poste', department: 'Service',
  noPhone: 'Les numéros de téléphone ne figurent pas dans l’annuaire.', retry: 'Réessayer',
  codes: {
    hire_date_to_confirm: 'Votre date d’embauche n’est pas encore connue. Demandez aux Ressources humaines de la saisir.',
    insufficient_leave: 'Votre solde est insuffisant pour ces jours.', duplicate_record: 'Une demande de congé couvre déjà ces dates.',
    invalid_leave: 'Ces dates ne peuvent pas être demandées. Vérifiez-les et qu’elles incluent un jour ouvré.',
    staff_record_not_linked: 'Votre compte n’est pas encore associé à un dossier du personnel.',
    invalid_transition: 'Votre dossier du personnel n’est pas actif : un congé ne peut pas être demandé.', not_found: 'Ce type de congé n’existe plus.',
  },
};
export type SelfText = typeof en;
export function useSelfText(): SelfText { return useA11y().language === 'fr' ? fr : en; }

/** 403/503/network keep the gateway's message; service codes get the worded text; anything else the fallback. */
export function selfError(e: unknown, t: SelfText, fallback: string): string {
  if (e instanceof ApiError && (e.status === 403 || e.status === 503 || e.status === 0)) return e.message;
  return t.codes[codeOf(e)] ?? fallback;
}
