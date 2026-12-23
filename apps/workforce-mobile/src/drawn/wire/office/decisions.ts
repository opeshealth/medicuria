/**
 * Things waiting for a yes or a no, from several registers of human resources and pay, in one list.
 * The service refuses anyone deciding for themselves or for what they prepared; that refusal is shown in words (base.ts ask).
 */
import type { Bi } from '../../spec';
import type { Ctx, FormWire, Option, Tone, WireRow } from '../types';
import { join } from '../util';
import { day, every, field, fullName, items, maybe, money, n, opt, own, path, post, refuse, sent, short, t, when, word, type Rec } from './base';
import { moveRecord, recordRow } from './records';

export const LEAVE: Record<string, Bi> = {
  ANNUAL: 'Annual leave|Congé annuel', SICK: 'Sick leave|Congé maladie', MATERNITY: 'Maternity leave|Congé de maternité', PATERNITY: 'Paternity leave|Congé de paternité', UNPAID: 'Unpaid leave|Congé sans solde',
  COMPASSIONATE: 'Compassionate leave|Congé pour événement familial', STUDY: 'Study leave|Congé de formation',
};
const CHANGES: Record<string, Bi> = {
  ACTIVATE: 'Start work|Prise de service', SUSPEND: 'Suspension|Suspension', REINSTATE: 'Return to work|Réintégration', TRANSFER: 'Move to another department|Mutation', TERMINATE: 'End of employment|Fin d’emploi', REHIRE: 'Hired again|Réembauche',
};
export const LEAVING: Record<string, Bi> = {
  RESIGNATION: 'Resignation|Démission', END_OF_CONTRACT: 'End of contract|Fin de contrat', DISMISSAL: 'Dismissal|Licenciement', RETIREMENT: 'Retirement|Retraite', DEATH: 'Death|Décès', TRANSFER_OUT: 'Transfer to another hospital|Mutation externe', OTHER: 'Other|Autre',
  SERIOUS_MISCONDUCT: 'Serious misconduct|Faute lourde',
};
export const ADJUSTMENT: Record<string, Bi> = { ARREARS: 'Arrears|Rappel', BONUS: 'Bonus|Prime', CORRECTION: 'Correction|Correction', ALLOWANCE: 'Allowance|Indemnité', BENEFIT: 'Benefit in kind|Avantage en nature', DEDUCTION: 'Deduction|Retenue' };
export const ADVANCE: Record<string, Bi> = { ADVANCE: 'Pay advance|Avance sur salaire', COURT_ORDER: 'Court order|Décision de justice', UNION_DUES: 'Union dues|Cotisation syndicale', LOAN: 'Loan|Prêt' };
export const SHIFT: Record<string, Bi> = { DAY: 'Day|Jour', EVENING: 'Evening|Soir', NIGHT: 'Night|Nuit', MORNING: 'Morning|Matin', AFTERNOON: 'Afternoon|Après-midi' };
const WAITS: { label: Bi; tone: Tone } = { label: 'Waiting for a decision|En attente de décision', tone: 'warn' };
const b2 = (s: Bi, ctx: Ctx) => { const [a, f] = s.split('|'); return ctx.lang === 'fr' ? f ?? a : a; };

export type What = 'leave' | 'change' | 'contract' | 'leaving' | 'roster' | 'record' | 'adjustment' | 'advance' | 'account' | 'overtime' | 'run';
type Waiting = Rec & { what: What };
const row = (what: What, r: Rec, title: string, sub: string, tag: string, facts: WireRow['facts'] = []): WireRow => ({ id: `${what}:${r.id}`, title, sub, status: WAITS, facts, tags: [tag], raw: { ...r, what } });

export const waiting: Record<'leave' | 'changes' | 'contracts' | 'leavings' | 'adjustments' | 'advances' | 'accounts' | 'overtime' | 'allowances', (ctx: Ctx) => Promise<WireRow[]>> = {
  leave: async (ctx) => (await items('hr', 'hr/leave-requests', { status: 'SUBMITTED', size: 100 })).map((r) => row('leave', r, fullName(r), join(b2(own(LEAVE, r.leaveType), ctx), `${day(r.fromDate, ctx.lang)} – ${day(r.toDate, ctx.lang)}`), 'Leave',
    [['Days|Jours', t(r.days)], ['Staff number|Matricule', t(r.staffNumber)]])),
  changes: async (ctx) => (await items('hr', 'hr/changes', { status: 'REQUESTED', size: 100 })).map((r) => row('change', r, fullName(r), join(b2(word(CHANGES, r.kind), ctx), day(r.effectiveDate, ctx.lang)), 'Changes',
    [['Reason|Motif', t(r.reason)], ['Job|Fonction', t(r.positionTitle)]])),
  contracts: async (ctx) => (await items('hr', 'hr/contracts', { status: 'DRAFT', size: 100 })).map((r) => row('contract', r, fullName(r), join(b2('Contract|Contrat', ctx), `${day(r.effectiveFrom, ctx.lang)} – ${day(r.effectiveTo, ctx.lang) || b2('no end date|sans terme', ctx)}`), 'Contracts',
    [['Base pay|Salaire de base', money(r.baseAmount, ctx.lang, r.currency)]])),
  leavings: async (ctx) => (await items('hr', 'hr/leavings', { status: 'OPEN', size: 100 })).filter((r) => r.status === 'REQUESTED').map((r) => row('leaving', r, fullName(r), join(b2('Exit|Départ', ctx), b2(word(LEAVING, r.reasonKind), ctx), day(r.lastDay, ctx.lang)), 'Changes',
    [['Department|Service', t(r.department)]])),
  adjustments: async (ctx) => {
    const open = (await items('hr', 'hr/periods')).filter((p) => p.status === 'OPEN').slice(0, 3);
    const lists = await Promise.all(open.map(async (p) => (await items('hr', path('hr/periods', p.id, 'adjustments'))).filter((r) => r.status === 'REQUESTED').map((r) => ({ r, p }))));
    return lists.flat().map(({ r, p }) => row('adjustment', r, t(r.familyName) || t(r.staffNumber), join(b2(word(ADJUSTMENT, r.kind), ctx), money(r.amount, ctx.lang, p.currency)), 'Allowances',
      [['Reason|Motif', t(r.reason)], ['Pay month|Mois de paie', `${day(p.periodStart, ctx.lang)} – ${day(p.periodEnd, ctx.lang)}`]]));
  },
  advances: async (ctx) => (await items('hr', 'hr/advances', { status: 'REQUESTED', size: 100 })).map((r) => row('advance', r, fullName(r), join(b2(word(ADVANCE, r.kind), ctx), money(r.totalAmount, ctx.lang)), 'Allowances',
    [['Each month|Par mois', money(r.monthlyAmount, ctx.lang)], ['First month|Premier mois', day(r.firstMonth, ctx.lang)], ['Reason|Motif', t(r.reason)]])),
  accounts: async (ctx) => (await items('hr', 'hr/payment-account-changes', { status: 'REQUESTED', size: 100 })).map((r) => row('account', r, fullName(r), join(b2('New account for pay|Nouveau compte de paie', ctx), t(r.accountMask)), 'Accounts')),
  overtime: async (ctx) => (await items('hr', 'hr/overtime', { status: 'REQUESTED', size: 100 })).filter((r) => !r.rosterStatus || ['DRAFT', 'SUBMITTED'].includes(t(r.rosterStatus))).map((r) => row('overtime', r, fullName(r), join(b2('Overtime|Heures supplémentaires', ctx), when(r.startsAt, ctx.lang)), 'Overtime',
    [['Until|Jusqu’à', when(r.endsAt, ctx.lang)], ['Shift|Garde', own(SHIFT, r.templateCode)]])),
  allowances: async (ctx) => (await every('hr/staff-records', { kind: 'premiums', status: 'PROPOSED' }, 1)).map((r) => ({ ...recordRow(r, ctx, null, ['kind', 'amount'], ['Allowances']), id: `record:${r.id}`, raw: { ...r, what: 'record' } })),
};

/** Sends one decision to the register that holds it. */
export async function decide(ctx: Ctx, what: What, r: Rec, approve: boolean, note: string | undefined, key: string): Promise<void> {
  const body = { expectedVersion: r.version, approve, ...(note ? { note } : {}) };
  const send = (p: string) => post(ctx, 'hr', p, body, key);
  if (what === 'leaving') await post(ctx, 'hr', path('hr/leavings', r.id, 'decision'), { approve, note: note ?? null }, key);
  else if (what === 'roster') await send(path('hr/rosters', r.id, 'review'));
  else if (what === 'record') await moveRecord(ctx, r, approve ? 'approve' : 'reject', key, note?.slice(0, 300));
  else if (what === 'overtime') {
    if (!approve) refuse(ctx, 'To refuse overtime, take the shift off the roster. Only an approval is recorded here.|Pour refuser des heures supplémentaires, retirez la garde du planning. Seule une approbation s’enregistre ici.');
    await post(ctx, 'hr', path('hr/shifts', r.id, 'overtime-authorization'), undefined, key);
  } else await send(path({ leave: 'hr/leave-requests', change: 'hr/changes', contract: 'hr/contracts', adjustment: 'hr/adjustments', advance: 'hr/advances', account: 'hr/payment-account-changes', run: 'hr/runs' }[what], r.id, 'decision'));
}

const DECISION = field('Decision|Décision', 'select', { o: ['Approve|Approuver', 'Refuse|Refuser'] });
const REASON = maybe('Reason|Motif', 'textarea', { hint: 'Needed for a refusal|Obligatoire pour un refus' });
const needsReason = (approve: boolean, reason: string): Bi[] => (approve || reason.trim().length >= 5 ? short(reason) : ['Write why it is refused (at least five letters).|Indiquez le motif du refus (cinq lettres au moins).']);
const done = (approve: boolean) => sent(approve ? 'Approved and recorded.|Approuvé et enregistré.' : 'Refused and recorded.|Refusé et enregistré.');

/** Decide the opened record. `what` is fixed for pages that hold one kind only. */
export const decideRow = (what?: What): FormWire => ({
  title: 'Approve or refuse|Approuver ou refuser', submitLabel: 'Save|Enregistrer', fields: [DECISION, REASON],
  check: (v) => needsReason(v[0] === 'Approve', v[1] ?? ''),
  async submit({ values, row: r, key, ctx }) {
    const rec = (r?.raw ?? {}) as Waiting, approve = values[0] === 'Approve';
    await decide(ctx, what ?? rec.what, rec, approve, opt(values[1]), key);
    return done(approve);
  },
});
/** The drawn page button: choose from what waits, instead of typing a reference. */
export const decideFrom = (load: (ctx: Ctx) => Promise<WireRow[]>): FormWire => ({
  fields: [field('Reference|Référence', 'select', {
    options: async (ctx): Promise<Option[]> => (await load(ctx)).map((r) => { const w = r.raw as Waiting; return { value: [w.what, w.id, w.version ?? 0].join(':'), label: join(r.title, r.sub) }; }),
  }), DECISION, REASON],
  check: (v) => needsReason(v[1] === 'Approve', v[2] ?? ''),
  async submit({ values, key, ctx }) {
    const [what, id, version] = values[0].split(':'), approve = values[1] === 'Approve';
    await decide(ctx, what as What, { id, version: n(version) ?? 0 }, approve, opt(values[2]), key);
    return done(approve);
  },
});
