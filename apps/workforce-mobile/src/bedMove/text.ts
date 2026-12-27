/** Words of moving a patient to another bed in English and French. */
import { useA11y } from '../a11y/A11yProvider';
const en = {
  board: 'Bed board', moveTitle: 'Move to another bed', move: 'Move', loading: 'Reading beds…', retry: 'Try again', noWards: 'No wards.', noBeds: 'No beds in this ward.', noFree: 'No free bed in this ward.',
  ward: 'Ward', bed: 'Bed', free: 'Free', occupied: 'Occupied', outOfService: 'Out of service', current: 'Current bed', notPlaced: 'Not in a bed.', reason: 'Reason',
  chooseWard: 'Choose a ward', chooseBed: 'Choose a free bed', confirm: (b: string) => `Move the patient to ${b}`, close: 'Close', moved: 'Patient moved.', replay: 'Already moved.',
  freeOf: (f: number, n: number) => `${f} free of ${n}`, since: 'Since', choose: 'Choose', again: 'Press the button again to go on.',
  v: { BED_CHANGE: 'Bed change, same stay', TRANSFERRED: 'Ward transfer' } as Record<string, string>,
};
const fr: typeof en = {
  board: 'Tableau des lits', moveTitle: 'Changer de lit', move: 'Changer de lit', loading: 'Lecture des lits…', retry: 'Réessayer', noWards: 'Aucun service.', noBeds: 'Aucun lit dans ce service.', noFree: 'Aucun lit libre dans ce service.',
  ward: 'Service', bed: 'Lit', free: 'Libre', occupied: 'Occupé', outOfService: 'Hors service', current: 'Lit actuel', notPlaced: 'Pas dans un lit.', reason: 'Motif',
  chooseWard: 'Choisissez un service', chooseBed: 'Choisissez un lit libre', confirm: (b) => `Déplacer le patient vers ${b}`, close: 'Fermer', moved: 'Patient déplacé.', replay: 'Déjà déplacé.',
  freeOf: (f, n) => `${f} libres sur ${n}`, since: 'Depuis', choose: 'Choisir', again: 'Appuyez encore sur le bouton pour continuer.',
  v: { BED_CHANGE: 'Changement de lit, même séjour', TRANSFERRED: 'Transfert de service' },
};
export function useBedMoveText() { const { language } = useA11y(); return language === 'fr' ? fr : en; }
