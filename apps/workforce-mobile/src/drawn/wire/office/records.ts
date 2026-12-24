/** The staff register of human resources (hr/staff-records): one list of many kinds, moved on by steps. */
import type { Bi } from '../../spec';
import type { Ctx, FormWire, Lang, Tone, WireField, WireRow } from '../types';
import { join } from '../util';
import { bi, day, every, field, fullName, maybe, money, opt, path, post, raw, sent, short, status, t, type Rec, type Words } from './base';

export const RECORD_STATES: Words = {
  SUBMITTED: ['Waiting for approval|En attente d’approbation', 'warn'], PROPOSED: ['Waiting for approval|En attente d’approbation', 'warn'], PENDING: ['Waiting for the committee|En attente du comité', 'warn'],
  COMMITTEE: ['Waiting for approval|En attente d’approbation', 'warn'], OPEN: ['Open|Ouvert', 'info'], CLOSED: ['Closed|Clos'], REJECTED: ['Refused|Refusé', 'bad'], APPROVED: ['Approved|Approuvé', 'ok'],
  CHECKED: ['Checked|Contrôlé', 'info'], RECEIVED: ['Received|Reçue', 'info'], SHORTLIST: ['Shortlisted|Présélectionné', 'info'], INTERVIEW: ['Interview|Entretien', 'info'], OFFER: ['Offer made|Offre faite', 'info'], HIRED: ['Hired|Recruté', 'ok'],
  ONGOING: ['Probation under way|Essai en cours', 'info'], EVALUATED: ['Evaluated, to decide|Évalué, à décider', 'warn'], DECIDED: ['Decided|Décidé', 'ok'], PLANNED: ['Planned|Prévu', 'info'], CONFIRMED: ['Confirmed|Confirmé', 'ok'],
  DONE: ['Done|Fait', 'ok'], CANCELLED: ['Cancelled|Annulé'], MISSED: ['Missed|Manqué', 'bad'], ACTIVE: ['Active|Actif', 'ok'], SUSPENDED: ['Suspended|Suspendu', 'bad'], EXPIRED: ['Expired|Expiré', 'bad'], DUE: ['Due|À faire', 'warn'],
  QUERY: ['Explanation asked|Explication demandée', 'warn'], REPLIED: ['Answered|Répondu', 'info'], HEARING: ['Hearing|Audition', 'warn'], APPEAL: ['Appeal|Recours', 'warn'], NEW: ['New|Nouveau', 'warn'], REVIEW: ['Being looked at|En examen', 'info'],
  ANSWERED: ['Answered|Répondu', 'ok'], ESCALATED: ['Passed on to management|Transmis à la direction', 'warn'], REPORTED: ['To declare|À déclarer', 'warn'], DECLARED: ['Declared|Déclaré', 'info'], TREATED: ['Treated|Soigné', 'ok'],
  TODO: ['Access to remove|Accès à retirer', 'warn'], DISABLED: ['Access stopped|Accès arrêté', 'info'],
};
const KINDS: Record<string, Bi> = {
  vacancies: 'Vacancy|Poste à pourvoir', applications: 'Application|Candidature', probation: 'Probation|Période d’essai', oncall: 'On-call|Astreinte', training: 'Training|Formation', mandatory: 'Mandatory course|Formation obligatoire',
  discipline: 'Disciplinary step|Mesure disciplinaire', grievances: 'Grievance|Réclamation', accidents: 'Work accident|Accident du travail', medical: 'Occupational health|Médecine du travail', privileges: 'Clinical privilege|Privilège clinique',
  premiums: 'Allowance|Prime', promotions: 'Grade change|Changement d’échelon', revocations: 'Access to remove|Accès à retirer',
};
/** Choices the register keeps as short codes: field by field. */
const VALUES: Record<string, Record<string, Bi>> = {
  contract: { CDI: 'Permanent|Durée indéterminée', CDD: 'Fixed term|Durée déterminée', LOC: 'Locum|Vacataire' },
  sex: { F: 'Female|Féminin', M: 'Male|Masculin' },
  outcome: { CONFIRM: 'Confirmed|Confirmé', EXTEND: 'Extended|Prolongé', END: 'Ended|Terminé' },
  'training.kind': { MAND: 'Mandatory|Obligatoire', CPD: 'Professional development|Formation continue' },
  course: { FIRE: 'Fire safety|Sécurité incendie', IPC: 'Infection prevention|Prévention des infections', CPR: 'Resuscitation|Réanimation' },
  nature: { LATE: 'Lateness|Retards', ABS: 'Absence|Absence', CONDUCT: 'Conduct|Conduite', PROC: 'Procedure not followed|Procédure non suivie' },
  sanction: { NONE: 'None|Aucune', WARN: 'Warning|Avertissement', BLAME: 'Reprimand|Blâme', SUSP: 'Suspension|Mise à pied', DISM: 'Dismissal|Licenciement' },
  category: { PAY: 'Pay|Paie', ROSTER: 'Roster|Planning', CONDITIONS: 'Working conditions|Conditions de travail', RELATIONS: 'Relations at work|Relations au travail' },
  'medical.kind': { HIRE: 'Fitness visit on hiring|Visite d’embauche', PERIOD: 'Periodic fitness visit|Visite périodique', RETURN: 'Fitness visit on return|Visite de reprise', HBV: 'Hepatitis B vaccination|Vaccination hépatite B' },
  fitness: { FIT: 'Fit|Apte', RESTRICT: 'Fit with limits|Apte avec réserves', UNFIT: 'Unfit|Inapte' },
  'premiums.kind': { NIGHT: 'Night|Nuit', WEEKEND: 'Weekend|Week-end', HOLIDAY: 'Holiday|Jour férié' },
  why: { EXIT: 'Leaving the hospital|Départ', SUSPEND: 'Suspended|Suspension', REVIEW: 'Access review|Revue des accès' },
};
const LABELS: Record<string, Bi> = {
  job: 'Job|Fonction', dept: 'Department|Service', count: 'Posts|Postes', closes: 'Closing date|Date limite', contract: 'Contract|Contrat', reason: 'Description|Description', name: 'Name|Nom', sex: 'Sex|Sexe', phone: 'Telephone|Téléphone', received: 'Received|Reçue le',
  due: 'Due|Échéance', evaluation: 'Comment|Commentaire', outcome: 'Outcome|Résultat', date: 'Date|Date', hours: 'Hours|Heures', course: 'Course|Formation', kind: 'Kind|Type', provider: 'Given by|Organisme', valid: 'Valid until|Valable jusqu’au',
  nature: 'About|Objet', facts: 'Facts|Faits', sanction: 'Step|Mesure', subject: 'Subject|Objet', category: 'About|Domaine', details: 'What happened|Ce qui s’est passé', answer: 'Answer|Réponse', place: 'Where|Lieu', what: 'What happened|Ce qui s’est passé',
  fitness: 'Fitness|Aptitude', privilege: 'Privilege|Privilège', limit: 'Limits|Limites', until: 'Until|Jusqu’au', amount: 'Amount|Montant', from: 'From|À partir du', grade: 'Grade|Échelon', base: 'Base pay|Salaire de base', why: 'Why|Motif', access: 'Access|Accès',
};
const DATES = new Set(['closes', 'received', 'due', 'date', 'valid', 'until', 'from']);
const MONEY = new Set(['amount', 'base']);

/** The values in force: a later step may have replaced one ("valid@3"). */
export function valuesOf(r: Rec): Record<string, string> {
  const out: Record<string, string> = {}, at: Record<string, number> = {};
  for (const [k, v] of Object.entries((r.fields ?? {}) as Record<string, unknown>)) {
    const [name, ver] = k.split('@'), rank = Number(ver ?? 0);
    if (at[name] === undefined || rank >= at[name]) { at[name] = rank; out[name] = t(v); }
  }
  return out;
}
export const valueWord = (kind: string, f: string, v: string, lang: Lang): string => {
  const list = VALUES[`${kind}.${f}`] ?? VALUES[f];
  return DATES.has(f) ? day(v, lang) : MONEY.has(f) ? money(v, lang) : list?.[v] ? bi(list[v], lang) : v;
};
/** One line of the register. `sub` names the fields shown under the title. */
export function recordRow(r: Rec, ctx: Ctx, title: string | null, sub: string[], tags?: string[]): WireRow {
  const kind = t(r.kind), v = valuesOf(r), show = (f: string) => (v[f] ? valueWord(kind, f, v[f], ctx.lang) : '');
  return {
    id: r.id, title: (title ? v[title] : '') || fullName(r) || bi(KINDS[kind] ?? 'Record|Dossier', ctx.lang),
    sub: join(bi(KINDS[kind] ?? '', ctx.lang), ...sub.map(show)), status: status(RECORD_STATES, r.status),
    // Occupational health notes never leave the clinic: only the fitness is shown.
    facts: [['Staff number|Matricule', t(r.staffNumber)], ...Object.keys(v).filter((f) => f !== 'clinical' && LABELS[f]).map((f): [Bi, string] => [LABELS[f], show(f)]), ['Note|Note', t(r.lastNote)]],
    ...(tags ? { tags } : {}), raw: r,
  };
}
export const readRecords = (kind: string, more: { status?: string } = {}) => every('hr/staff-records', { kind, ...more }, 1);

/** Adds a line to the register. Numbers travel as text; empty answers are left out. */
export function addRecord(ctx: Ctx, kind: string, staffId: string | null, fields: Record<string, string | undefined>, key: string) {
  const clean = Object.fromEntries(Object.entries(fields).filter((x): x is [string, string] => !!x[1]));
  return post(ctx, 'hr', 'hr/staff-records', { kind, staffId, fields: clean }, key);
}
export const moveRecord = (ctx: Ctx, r: Rec, action: string, key: string, note?: string, fields: Record<string, string> = {}) =>
  post(ctx, 'hr', path('hr/staff-records', r.id, 'steps'), { expectedVersion: r.version, action, note: note ?? null, fields }, key);

/** A button on a record that moves it one step. It shows only where the step exists for that kind and state. */
export function step(title: Bi, action: string, from: Record<string, string[]>, o: { need?: boolean; tone?: Tone; extra?: WireField; name?: string; read?: (v: string) => string } = {}): FormWire & { when: (row: WireRow) => boolean } {
  const fields = [...(o.extra ? [o.extra] : []), o.need ? field('Reason|Motif', 'textarea') : maybe('Note|Note', 'textarea')];
  return {
    title, submitLabel: title, fields, check: (v) => short(v[o.extra ? 1 : 0]),
    when: (row) => !!from[t(raw(row).kind)]?.includes(t(raw(row).status)),
    async submit({ values, row, key, ctx }) {
      const at = o.extra ? 1 : 0;
      await moveRecord(ctx, raw(row), action, key, opt(values[at])?.slice(0, 300), o.extra && o.name ? { [o.name]: o.read ? o.read(values[0]) : values[0] } : {});
      return sent();
    },
  };
}
