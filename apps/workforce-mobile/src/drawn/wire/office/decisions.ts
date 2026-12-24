/**
 * Things waiting for a yes or a no, from several registers of human resources and pay, in one list.
 * The service refuses anyone deciding for themselves or for what they prepared; that refusal is shown in words (base.ts ask).
 */
import { ApiError } from '../../../api/client';
import { mx } from '../../../medicuria/gateway';
import type { Bi } from '../../spec';
import type { Ctx, FormWire, Option, Tone, WireRow } from '../types';
import { join } from '../util';
import { ask, day, every, field, fullName, items, maybe, money, monthName, n, once, opt, own, path, post, raw, refuse, sent, short, t, when, word, type Rec } from './base';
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

export type What = 'leave' | 'change' | 'contract' | 'leaving' | 'roster' | 'record' | 'adjustment' | 'advance' | 'account' | 'overtime' | 'run' | 'credential' | 'link' | 'settlement' | 'grade' | 'partMonth' | 'declaration';
type Waiting = Rec & { what: What };
const row = (what: What, r: Rec, title: string, sub: string, tag: string, facts: WireRow['facts'] = []): WireRow => ({ id: `${what}:${r.id}`, title, sub, status: WAITS, facts, tags: tag ? [tag] : [], raw: { ...r, what } });

const span = (r: Rec, ctx: Ctx) => `${day(r.periodStart, ctx.lang)} – ${day(r.periodEnd, ctx.lang)}`;
export const waiting: Record<'leave' | 'changes' | 'contracts' | 'leavings' | 'adjustments' | 'advances' | 'accounts' | 'overtime' | 'allowances' | 'rosters' | 'runs' | 'profiles' | 'settlements' | 'grades' | 'partMonths' | 'declarations', (ctx: Ctx) => Promise<WireRow[]>> = {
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
    [['Each month|Par mois', money(r.monthlyAmount, ctx.lang)], ['First month|Premier mois', monthName(r.firstMonth, ctx.lang)], ['Reason|Motif', t(r.reason)]])),
  accounts: async (ctx) => (await items('hr', 'hr/payment-account-changes', { status: 'REQUESTED', size: 100 })).map((r) => row('account', r, fullName(r), join(b2('New account for pay|Nouveau compte de paie', ctx), t(r.accountMask)), 'Accounts')),
  overtime: async (ctx) => (await items('hr', 'hr/overtime', { status: 'REQUESTED', size: 100 })).filter((r) => !r.rosterStatus || ['DRAFT', 'SUBMITTED'].includes(t(r.rosterStatus))).map((r) => row('overtime', r, fullName(r), join(b2('Overtime|Heures supplémentaires', ctx), when(r.startsAt, ctx.lang)), 'Overtime',
    [['Until|Jusqu’à', when(r.endsAt, ctx.lang)], ['Shift|Garde', own(SHIFT, r.templateCode)]])),
  /** What staff added to their own file: a certificate to check, or the link of a sign-in to its staff record. */
  profiles: async (ctx) => {
    const r = await mx.get<{ credentials?: Rec[]; links?: Rec[] }>('hr', 'hr/profile-reviews'), others = (x?: Rec[]) => (x ?? []).filter((y) => y.own !== true);
    return [
      ...others(r.credentials).map((c) => row('credential', c, fullName(c), join(b2('Certificate to check|Certificat à vérifier', ctx), t(c.title)), '', [['Number|Numéro', t(c.number)], ['Issued by|Délivré par', t(c.issuer)], ['Issued on|Délivré le', day(c.issuedOn, ctx.lang)], ['Expiry date|Date d’expiration', day(c.expiresOn, ctx.lang)]])),
      ...others(r.links).map((l) => row('link', l, fullName(l), join(b2('Sign-in to link to this record|Compte à relier à ce dossier', ctx), t(l.staffNumber)), '', [['Asked on|Demandé le', when(l.requestedAt, ctx.lang)]])),
    ];
  },
  settlements: async (ctx) => (await items('hr', 'hr/final-settlements', { size: 50 })).filter((r) => r.status === 'CHECKED').map((r) => row('settlement', r, fullName(r), join(b2('Final settlement|Solde de tout compte', ctx), money(r.totalBeforeTax, ctx.lang)), '',
    [['Last day|Dernier jour', day(r.lastDay, ctx.lang)], ['Leave owed|Congés dus', money(r.leavePay, ctx.lang)], ['Notice|Préavis', money(r.noticePay, ctx.lang)], ['Advances to repay|Avances à rembourser', money(r.advancesOwed, ctx.lang)]])),
  grades: async (ctx) => (await items('hr', 'hr/pay-grades', { size: 100 })).filter((r) => r.status === 'PROPOSED').map((r) => row('grade', r, t(ctx.lang === 'fr' ? r.nameFr : r.nameEn) || t(r.code), join(b2('Pay grade|Échelon de paie', ctx), t(r.code), money(r.baseAmount, ctx.lang)), '', [['Reason|Motif', t(r.reason)]])),
  partMonths: async (ctx) => (await items('hr', 'hr/part-month-pay', { status: 'ENTERED', size: 50 })).map((r) => row('partMonth', r, fullName(r), join(b2('Part month|Mois partiel', ctx), money(r.payAmount, ctx.lang)), '', [['Days worked|Jours travaillés', `${n(r.daysWorked) ?? ''} / ${n(r.workingDays) ?? ''}`], ['Month|Mois', monthName(r.payMonth, ctx.lang)]])),
  declarations: async (ctx) => (await items('hr', 'hr/declarations', { size: 50 })).filter((r) => r.status === 'PREPARED').map((r) => ({ ...row('declaration', r, r.kind === 'CNPS' ? b2('CNPS declaration|Déclaration CNPS', ctx) : b2('Tax declaration|Déclaration fiscale', ctx), join(monthName(r.payMonth, ctx.lang), money(r.amount, ctx.lang, r.currency)), ''), status: { label: 'To file|À déposer', tone: 'warn' } })),
  rosters: async (ctx) => (await items('hr', 'hr/rosters', { status: 'SUBMITTED', size: 50 })).map((r) => row('roster', r, t(r.departmentName) || b2('Roster|Planning', ctx), join(b2('Roster to publish|Planning à publier', ctx), span(r, ctx)), '')),
  runs: async (ctx) => (await items('hr', 'hr/runs', { status: 'SUBMITTED', size: 24 })).map((r) => row('run', r, `${b2('Pay|Paie', ctx)} ${span(r, ctx)}`, join(`${n(r.staffCount) ?? 0} ${b2((n(r.staffCount) ?? 0) < 2 ? 'staff|agent' : 'staff|agents', ctx)}`, `${b2('Net|Net', ctx)} ${money(r.totalNet, ctx.lang, r.currency)}`), '',
    [['Gross|Brut', money(r.totalGross, ctx.lang, r.currency)], ['Net|Net', money(r.totalNet, ctx.lang, r.currency)], ['Hospital’s part|Part de l’établissement', money(r.totalEmployerCharges, ctx.lang, r.currency)]])),
  allowances: async (ctx) => (await every('hr/staff-records', { kind: 'premiums', status: 'PROPOSED' }, 1)).map((r) => ({ ...recordRow(r, ctx, null, ['kind', 'amount'], ['Allowances']), id: `record:${r.id}`, raw: { ...r, what: 'record' } })),
};

/** Everything in the pay registers that waits for a second person. The payroll office prepares; those who approve work at another desk. */
export const payWaiting = (ctx: Ctx): Promise<WireRow[]>[] => (['runs', 'adjustments', 'advances', 'allowances', 'accounts', 'partMonths', 'settlements', 'grades', 'declarations'] as const).map((k) => waiting[k](ctx));
/** What the yes-or-no form can settle: a declaration is filed with its receipt instead. */
export const isDecision = (r: WireRow) => !!raw(r).what && !isWaiting('declaration')(r);
export const recordFiling: FormWire = {
  title: 'Record the filing|Enregistrer le dépôt', submitLabel: 'Save|Enregistrer', fields: [field('Receipt number|Numéro du récépissé', 'text'), maybe('Note|Note', 'textarea')],
  check: (v) => [...(v[0].trim().length < 2 ? ['Write the whole receipt number.|Indiquez le numéro complet du récépissé.' as Bi] : []), ...short(v[0], 120), ...short(v[1])],
  async submit({ values: v, row: r, key, ctx }) { await post(ctx, 'hr', path('hr/declarations', raw(r).id, 'filing'), { expectedVersion: raw(r).version, filed: true, receiptRef: v[0], ...(opt(v[1]) ? { note: v[1] } : {}) }, key); return sent(); },
};
/** Publishes a roster or sends it back. The hospital chooses who may: a refusal of the rights is explained, not only stated. */
export async function reviewRoster(ctx: Ctx, r: Rec, approve: boolean, note: string | undefined, key: string): Promise<void> {
  try { await ask(ctx, () => mx.command('hr', 'POST', path('hr/rosters', r.id, 'review'), { expectedVersion: r.version, approve, ...(note ? { note } : {}) }, key)); } catch (e) {
    if (e instanceof ApiError && e.status === 403) refuse(ctx, 'This hospital’s settings name who publishes rosters: usually the director, never the person who prepared it.|Les réglages de l’établissement désignent qui publie les plannings : en général le directeur, jamais la personne qui l’a préparé.');
    throw e;
  }
}
/** The separate check of a pay run, between its preparation and its approval. */
export const checkRun: FormWire = {
  title: 'Mark as checked|Marquer comme contrôlée', submitLabel: 'Save|Enregistrer', fields: [field('I checked the lines of this pay run|J’ai contrôlé les lignes de cette paie', 'select', { o: ['Yes|Oui', 'No|Non'] })],
  check: (v) => (v[0] === 'Yes' || v[0] === 'yes' ? [] : ['Check it first, then answer Yes.|Vérifiez d’abord, puis répondez Oui.']),
  async submit({ row: r, key, ctx }) {
    const run = await once(key, () => mx.get<Rec>('hr', path('hr/runs', raw(r).id)));
    if (n(run.approvalSteps) !== null && n(run.approvalSteps) !== 3) refuse(ctx, 'This hospital does not use a separate check: the pay run only needs its approval.|Cet établissement n’utilise pas de contrôle séparé : la paie attend seulement son approbation.');
    await post(ctx, 'hr', path('hr/runs', raw(r).id, 'check'), { expectedVersion: raw(r).version }, key);
    return sent();
  },
};
export const isWaiting = (...what: What[]) => (r: WireRow) => what.includes(raw(r).what as What);
/** Sends one decision to the register that holds it. */
export async function decide(ctx: Ctx, what: What, r: Rec, approve: boolean, note: string | undefined, key: string, notPaidHere = false): Promise<void> {
  const body = { expectedVersion: r.version, approve, ...(note ? { note } : {}), ...(notPaidHere ? { notPaidHere } : {}) };
  const send = (p: string) => post(ctx, 'hr', p, body, key);
  if (what === 'leaving') await post(ctx, 'hr', path('hr/leavings', r.id, 'decision'), { approve, note: note ?? null }, key);
  else if (what === 'roster') await reviewRoster(ctx, r, approve, note, key);
  else if (what === 'partMonth') await send(path('hr/part-month-pay', r.id, 'check'));
  else if (what === 'record') await moveRecord(ctx, r, approve ? 'approve' : 'reject', key, note?.slice(0, 300));
  else if (what === 'overtime') {
    if (!approve) refuse(ctx, 'To refuse overtime, take the shift off the roster. Only an approval is recorded here.|Pour refuser des heures supplémentaires, retirez la garde du planning. Seule une approbation s’enregistre ici.');
    await post(ctx, 'hr', path('hr/shifts', r.id, 'overtime-authorization'), undefined, key);
  } else await send(path({ leave: 'hr/leave-requests', change: 'hr/changes', contract: 'hr/contracts', adjustment: 'hr/adjustments', advance: 'hr/advances', account: 'hr/payment-account-changes', run: 'hr/runs', credential: 'hr/credentials', link: 'hr/account-links', settlement: 'hr/final-settlements', grade: 'hr/pay-grades', declaration: 'hr/declarations' }[what], r.id, 'decision'));
}

const DECISION = field('Decision|Décision', 'select', { o: ['Approve|Approuver', 'Refuse|Refuser'] });
const REASON = maybe('Reason|Motif', 'textarea', { hint: 'Needed for a refusal|Obligatoire pour un refus' });
const OWN_PAY = field('Is your own pay in this run?|Votre propre salaire est-il dans cette paie ?', 'select', { o: ['No|Non', 'Yes|Oui'], when: (v) => v[3] === 'ask' && v[0] === 'Approve', hint: 'Your sign-in is not linked to a staff record. Your answer is kept with the approval.|Votre compte n’est pas relié à un dossier du personnel. Votre réponse est gardée avec l’approbation.' });
/** Never shown: `initial` marks here that the question above must be asked. */
const ASK_OWN_PAY = maybe('Own pay|Propre salaire', 'text', { when: () => false });
const needsReason = (approve: boolean, reason: string): Bi[] => (approve || reason.trim().length >= 5 ? short(reason) : ['Write why it is refused (at least five letters).|Indiquez le motif du refus (cinq lettres au moins).']);
const done = (approve: boolean) => sent(approve ? 'Approved and recorded.|Approuvé et enregistré.' : 'Refused and recorded.|Refusé et enregistré.');

/** Decide the opened record. `what` is fixed for pages that hold one kind only. */
export const decideRow = (what?: What): FormWire => ({
  title: 'Approve or refuse|Approuver ou refuser', submitLabel: 'Save|Enregistrer', fields: [DECISION, REASON, OWN_PAY, ASK_OWN_PAY],
  // Only for a pay run, and only when the service cannot tell by itself whether it pays the person who approves.
  async initial(_ctx, r) {
    const rec = (r?.raw ?? {}) as Waiting;
    if ((what ?? rec.what) !== 'run') return {};
    return (await mx.get<Rec>('hr', path('hr/runs', rec.id))).ownPayUnknown === true ? { 3: 'ask' } : {};
  },
  check: (v) => (v[3] === 'ask' && v[0] === 'Approve' && v[2] === 'Yes' ? ['Nobody approves their own pay. Another authorised person must approve this pay run.|Personne n’approuve sa propre paie. Une autre personne autorisée doit approuver cette paie.'] : needsReason(v[0] === 'Approve', v[1] ?? '')),
  async submit({ values, row: r, key, ctx }) {
    const rec = (r?.raw ?? {}) as Waiting, approve = values[0] === 'Approve';
    await decide(ctx, what ?? rec.what, rec, approve, opt(values[1]), key, approve && values[2] === 'No');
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
