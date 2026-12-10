import { useA11y } from '../a11y/A11yProvider';

const en = {
  wardPatients: 'Ward patients', loading: 'Loading…', loadError: 'Could not load. Try again.', retry: 'Try again', noPatients: 'No patients on the ward.',
  bed: 'Bed', tews: 'TEWS', noObs: 'No observations yet', dosesDue: 'doses due', overdue: 'overdue', pregnant: 'Pregnant', open: 'Open',
  allergies: 'Allergies', observations: 'Record observations', rr: 'Resp. rate /min', hr: 'Heart rate /min', sbp: 'Systolic BP', dbp: 'Diastolic BP',
  temp: 'Temperature °C', spo2: 'SpO2 %', avpu: 'AVPU', mobility: 'Mobility', pain: 'Pain 0-10', comment: 'Comment', save: 'Save observations',
  saved: 'Observations saved. TEWS', mar: 'Medication administration record', noDoses: 'No scheduled doses.', give: 'Given', hold: 'Held',
  refuse: 'Refused', omit: 'Omitted', reasonNeeded: 'Give the reason the dose was not given.', reason: 'Reason if not given', charted: 'Dose charted.',
  prn: 'PRN', givePrn: 'Give PRN dose', history: 'Recent observations',
  avpuWords: { alert: 'Alert', confused: 'Confused', voice: 'Voice', pain: 'Pain', unresponsive: 'Unresponsive' },
  mobilityWords: { walking: 'Walking', with_help: 'With help', stretcher: 'Stretcher' },
  status: { due: 'Due', given: 'Given', held: 'Held', refused: 'Refused', omitted: 'Omitted' },
  handover: 'Handover', handoverEmpty: 'No handover notes to read.', acknowledge: 'Acknowledge', acknowledged: 'Read', newNote: 'New handover note',
  priority: 'Priority', priorities: { normal: 'Routine', high: 'Important', urgent: 'Urgent' }, send: 'Save handover', unreadOnly: 'Unread only', all: 'All',
};

type WardStrings = typeof en;

const fr: WardStrings = {
  wardPatients: 'Patients hospitalisés', loading: 'Chargement…', loadError: 'Chargement impossible. Réessayez.', retry: 'Réessayer', noPatients: 'Aucun patient hospitalisé.',
  bed: 'Lit', tews: 'TEWS', noObs: 'Aucune constante', dosesDue: 'doses prévues', overdue: 'en retard', pregnant: 'Enceinte', open: 'Ouvrir',
  allergies: 'Allergies', observations: 'Saisir les constantes', rr: 'Fréq. respiratoire /min', hr: 'Fréq. cardiaque /min', sbp: 'TA systolique', dbp: 'TA diastolique',
  temp: 'Température °C', spo2: 'SpO2 %', avpu: 'AVPU', mobility: 'Mobilité', pain: 'Douleur 0-10', comment: 'Commentaire', save: 'Enregistrer les constantes',
  saved: 'Constantes enregistrées. TEWS', mar: 'Feuille d’administration des médicaments', noDoses: 'Aucune dose prévue.', give: 'Administrée', hold: 'Suspendue',
  refuse: 'Refusée', omit: 'Non donnée', reasonNeeded: 'Indiquez pourquoi la dose n’a pas été donnée.', reason: 'Motif si non donnée', charted: 'Dose enregistrée.',
  prn: 'Si besoin', givePrn: 'Donner la dose si besoin', history: 'Constantes récentes',
  avpuWords: { alert: 'Éveillé', confused: 'Confus', voice: 'Voix', pain: 'Douleur', unresponsive: 'Aréactif' },
  mobilityWords: { walking: 'Marche', with_help: 'Avec aide', stretcher: 'Brancard' },
  status: { due: 'Prévue', given: 'Administrée', held: 'Suspendue', refused: 'Refusée', omitted: 'Non donnée' },
  handover: 'Transmissions', handoverEmpty: 'Aucune transmission à lire.', acknowledge: 'Accuser lecture', acknowledged: 'Lue', newNote: 'Nouvelle transmission',
  priority: 'Priorité', priorities: { normal: 'Routine', high: 'Important', urgent: 'Urgent' }, send: 'Enregistrer la transmission', unreadOnly: 'Non lues', all: 'Toutes',
};

export function useWardT(): WardStrings {
  return useA11y().language === 'fr' ? fr : en;
}
