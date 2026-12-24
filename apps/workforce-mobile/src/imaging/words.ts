/** Kinds of machine, steps and safety answers of an examination in plain words. No React Native here, so node can test it. */
import type { Bi } from '../drawn/spec';
import { label, s, say, words } from '../drawn/wire/lab/common';
import type { Lang } from '../drawn/wire/types';

export const MODALITY: Record<string, Bi> = { US: 'Ultrasound|Échographie', CR: 'X-ray|Radiographie', DX: 'X-ray|Radiographie', CT: 'Scanner', MR: 'MRI|IRM', MG: 'Mammography|Mammographie', XA: 'Angiography|Angiographie', RF: 'Fluoroscopy|Radioscopie' };
export const modalityName = (code: unknown, lang: Lang) => say(label(MODALITY, code), lang);

/** Every step the service writes in the history of an examination (imaging_events). */
const EVENT: Record<string, Bi> = {
  REQUESTED: 'Asked by the doctor|Demandé par le médecin', SCREENING_REVIEWED: 'Safety answers decided|Réponses de sécurité examinées', BOOKED: 'Appointment given|Rendez-vous donné', BOOKING_RELEASED: 'Appointment freed|Rendez-vous libéré', ACQUIRED: 'Examination done|Examen fait',
  CANCELLED: 'Cancelled|Annulé', REPORT_DRAFTED: 'Report started|Compte rendu commencé', REPORT_EDITED: 'Report changed|Compte rendu modifié', REPORT_SUBMITTED: 'Report sent for verification|Compte rendu envoyé pour vérification', REPORT_VERIFIED: 'Report verified|Compte rendu vérifié',
  REPORT_RETURNED: 'Report sent back|Compte rendu renvoyé', CRITICAL_FINDING_FLAGGED: 'Marked critical|Signalé critique', PACS_LAUNCHED: 'Images opened|Images ouvertes', PACS_LAUNCH_REFUSED: 'Images could not be opened|Images non ouvertes', REPORT_ACKNOWLEDGED: 'Report read by the doctor|Compte rendu lu par le médecin',
  VIEWER_OPENED: 'Images looked at|Images consultées', WORKLIST_PUBLISHED: 'Sent to the machine|Envoyé à l’appareil', WORKLIST_WITHDRAWN: 'Taken off the machine|Retiré de l’appareil', VET_ACCEPTED: 'Request accepted|Demande acceptée', ORDER_RETURNED: 'Returned to the doctor|Renvoyée au médecin',
  ORDER_RESENT: 'Sent again by the doctor|Renvoyée par le médecin', ARRIVED: 'Patient arrived|Patient arrivé', NO_SHOW: 'Patient did not come|Patient absent', RESULTS_RELEASED: 'Result handed over|Résultat remis', REPEAT_LOGGED: 'Image repeated|Image reprise',
  CRITICAL_FINDING_ESCALATED: 'Critical finding overdue|Résultat critique en retard', CRITICAL_ACKNOWLEDGED: 'Critical finding confirmed|Résultat critique confirmé', CRITICAL_ATTEMPT_LOGGED: 'Call recorded|Appel enregistré', MEASUREMENTS_RECORDED: 'Measurements recorded|Mesures enregistrées',
  ARRIVAL_SCREENED: 'Safety questions asked on arrival|Questions de sécurité posées à l’arrivée', ARRIVAL_SCREENING_REVIEWED: 'Arrival answers decided|Réponses d’arrivée examinées',
};
export const eventName = (code: unknown, lang: Lang) => say(label(EVENT, code), lang);

const QUESTION: Record<string, Bi> = { PREGNANCY: 'Could be pregnant|Grossesse possible', IMPLANT_OR_METAL: 'Implant or metal|Implant ou métal', KIDNEY_FUNCTION_CHECKED: 'Kidney function checked|Fonction rénale vérifiée' };
const ANSWER: Record<string, Bi> = { YES: 'Yes|Oui', NO: 'No|Non', TRUE: 'Yes|Oui', FALSE: 'No|Non', UNKNOWN: 'Not known|Inconnu', NOT_APPLICABLE: 'Not applicable|Sans objet', NOT_NEEDED: 'Not needed|Non requise' };
const OUTCOME: Record<string, Bi> = { CLEARED: 'May go ahead|Peut se faire', REVIEW: 'Waits for the radiologist|Attend le radiologue', DECLINED: 'Held|Suspendu' };
/** A known short answer in words; anything the staff wrote themselves stays as written. */
const answer = (v: unknown, lang: Lang) => { const k = s(v).trim().toUpperCase().replace(/[\s-]+/g, '_'); return ANSWER[k] ? say(ANSWER[k], lang) : s(v); };
type Rec = Record<string, unknown>;
export interface ArrivalScreening { screeningId: string; kind: string; outcome: string; answers?: Rec | null; allergyContrast?: boolean | null; allergyDrugs?: boolean | null; allergyLatex?: boolean | null; allergyNote?: string | null; reasonCode?: string | null; recordedAt: string | null }
export interface Answers { id: string; title: string; at: string | null; lines: [string, string][] }

/** The answers of the request, then what was asked and decided on arrival, oldest first: the last one counts. */
export function answersOf(d: { screeningAnswers?: Rec | null; arrivalScreenings?: ArrivalScreening[] | null }, lang: Lang): Answers[] {
  const t = (b: Bi) => say(b, lang), lines = (a?: Rec | null): [string, string][] => Object.entries(a ?? {}).map(([k, v]) => [say(label(QUESTION, k), lang), answer(v, lang)]);
  const first = lines(d.screeningAnswers);
  return [
    ...(first.length ? [{ id: 'request', title: t('Asked with the request|Posé avec la demande'), at: null, lines: first }] : []),
    ...(d.arrivalScreenings ?? []).map((x): Answers => {
      const allergy = (l: Bi, v: unknown): [string, string][] => (typeof v === 'boolean' ? [[t(l), t(v ? 'Yes|Oui' : 'No|Non')]] : []);
      return {
        id: x.screeningId, title: t(x.kind === 'REVIEW' ? 'Decided|Décision' : 'Asked on arrival|Posé à l’arrivée'), at: x.recordedAt,
        lines: [
          ...lines(x.answers), ...allergy('Allergy to contrast|Allergie au contraste', x.allergyContrast), ...allergy('Allergy to a medicine|Allergie à un médicament', x.allergyDrugs), ...allergy('Allergy to latex|Allergie au latex', x.allergyLatex),
          ...(x.allergyNote ? [['Note', x.allergyNote] as [string, string]] : []), ...(x.reasonCode ? [[t('Reason|Motif'), words(x.reasonCode)] as [string, string]] : []), [t('Next|Suite'), say(label(OUTCOME, x.outcome), lang)],
        ],
      };
    }),
  ];
}
