/** Words of the ward round in English and French. */
import { useA11y } from '../a11y/A11yProvider';

const en = {
  title: 'Ward round', loading: 'Loading…', retry: 'Try again', empty: 'No admitted patients in your care.',
  more: 'More patients than shown: open the full list on the web.', patient: 'Patient record', since: 'Since', stage: 'Stage',
  role: 'Your role', responsible: 'Responsible doctor', team: 'Care team', openChart: 'Open record',
  awaitingAdmission: 'Admission awaiting approval', awaitingTransfer: 'Transfer awaiting acceptance',
  stage_ACTIVE: 'Admitted', stage_DISCHARGE_PLANNED: 'Discharge planned',
  note: 'Latest vitals and pending results are on each patient record.',
};
type Strings = typeof en;
const fr: Strings = {
  title: 'Visite en service', loading: 'Chargement…', retry: 'Réessayer', empty: 'Aucun patient hospitalisé à votre charge.',
  more: 'Plus de patients que ceux affichés : ouvrez la liste complète sur le web.', patient: 'Dossier patient', since: 'Depuis', stage: 'Étape',
  role: 'Votre rôle', responsible: 'Médecin responsable', team: 'Équipe de soins', openChart: 'Ouvrir le dossier',
  awaitingAdmission: 'Admission en attente d’approbation', awaitingTransfer: 'Transfert en attente d’acceptation',
  stage_ACTIVE: 'Hospitalisé', stage_DISCHARGE_PLANNED: 'Sortie prévue',
  note: 'Les dernières constantes et les résultats en attente sont dans chaque dossier.',
};
export function useRoundT(): Strings { return useA11y().language === 'fr' ? fr : en; }
