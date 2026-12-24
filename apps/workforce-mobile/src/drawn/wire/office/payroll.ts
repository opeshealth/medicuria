/** Payroll: runs, checks, changes, approvals, declarations and settlements (services/hr-payroll-core, /api/v1/hr). Nobody approves their own pay. */
import { mx } from '../../../medicuria/gateway';
import type { Bi } from '../../spec';
import type { Ctx, FormWire, HomeMap, Option, ScreenMap, Wire, WireRow } from '../types';
import { hospitalToday, isoMonth, join, num } from '../util';
import { aboveZero, amount, bi, counts, day, field, fullName, iso, items, maybe, missing, money, monthName, n, notNegative, opt, own, path, payRules, post, raw, refuse, ruleParts, sent, several, short, staffField, status, t, total, word, yes, type Rec, type Words } from './base';
import { ADJUSTMENT, ADVANCE, LEAVING, checkRun, decideFrom, decideRow, recordFiling, waiting } from './decisions';
import { decideHours } from './hours';
import { PAYSLIPS, attendanceRow, payslipOfRecord } from './hr';
import { readRecords, recordRow, step } from './records';

const RUN: Words = { CALCULATED: ['Calculated, to check|Calculée, à contrôler', 'info'], SUBMITTED: ['Waiting for approval|En attente d’approbation', 'warn'], APPROVED: ['Approved|Approuvée', 'ok'], REJECTED: ['Refused|Refusée', 'bad'], REVERSED: ['Cancelled|Annulée'], RECONCILED: ['Paid and matched|Payée et rapprochée', 'ok'] };
const period = (r: Rec, ctx: Ctx) => `${day(r.periodStart, ctx.lang)} – ${day(r.periodEnd, ctx.lang)}`;
const runRow = (r: Rec, ctx: Ctx): WireRow => ({
  id: r.id, title: period(r, ctx), sub: join(`${n(r.staffCount) ?? 0} ${bi((n(r.staffCount) ?? 0) < 2 ? 'staff|agent' : 'staff|agents', ctx.lang)}`, `${bi('Net|Net', ctx.lang)} ${money(r.totalNet, ctx.lang, r.currency)}`), status: status(RUN, r.status),
  facts: [['Gross|Brut', money(r.totalGross, ctx.lang, r.currency)], ['Net|Net', money(r.totalNet, ctx.lang, r.currency)], ['Hospital’s part|Part de l’établissement', money(r.totalEmployerCharges, ctx.lang, r.currency)], ['Calculation|Calcul', t(r.runNo)]], raw: r,
});
const runs = (state?: string, size = 24) => items('hr', 'hr/runs', { status: state, size });
const is = (...x: string[]) => (row: WireRow) => x.includes(t(raw(row).status));
/** Only a "Yes" lets it go: the check is the person's own, never sent for them. */
const mustBeYes = (v: Record<string, string>): Bi[] => (yes(v[0]) ? [] : ['Check it first, then answer Yes.|Vérifiez d’abord, puis répondez Oui.']);

const periods = async () => (await items('hr', 'hr/periods')).filter((p) => p.status === 'OPEN');
const periodField = field('Pay month|Mois de paie', 'select', { options: async (ctx): Promise<Option[]> => (await periods()).map((p) => ({ value: p.id, label: period(p, ctx) })) });
const adjust = (ctx: Ctx, periodId: string, staffId: string, kind: string, value: string, reason: string, key: string) => post(ctx, 'hr', 'hr/adjustments', { periodId, staffId, kind, amount: amount(value), reason: reason.slice(0, 300) }, key);
const waits = () => sent('Recorded. Another person approves it before it is paid.|Enregistré. Une autre personne l’approuve avant le paiement.');
const MONEY = field('Amount FCFA|Montant FCFA', 'number');

/** Repaid over whole months: the last month takes what is left. */
export const monthly = (sum: string, months: string) => String(Math.ceil(Number(amount(sum) ?? 0) / Math.max(1, Math.round(Number(amount(months) ?? 1)))));
const nextMonth = () => { const [y, m] = hospitalToday().split('-').map(Number); return m === 12 ? `01/${y + 1}` : `${String(m + 1).padStart(2, '0')}/${y}`; };
/** Advances, loans and court orders. Human resources sees the drawn "Advance or loan"; payroll also has the court order. */
const advance = (kinds: Bi[]): FormWire => ({
  fields: [staffField(), field('Kind|Type', 'select', { o: kinds }), MONEY, field('Repaid over months|Remboursé sur (mois)', 'number'), field('First month|Premier mois', 'month'), field('Court reference|Référence du tribunal', 'text', { when: (v) => v[1] === 'Court order' }), field('Why|Motif', 'textarea')],
  initial: () => ({ 4: nextMonth() }),
  check: (v) => [...aboveZero(v[2]), ...((num(v[3]) ?? 0) >= 1 && Number.isInteger(num(v[3])) ? [] : ['Write a whole number of months.|Indiquez un nombre entier de mois.' as Bi]), ...short(v[6])],
  async submit({ values: v, key, ctx }) {
    await post(ctx, 'hr', 'hr/advances', { staffId: v[0], kind: { Advance: 'ADVANCE', 'Court order': 'COURT_ORDER', Loan: 'LOAN' }[v[1]], totalAmount: amount(v[2]), monthlyAmount: monthly(v[2], v[3]), firstMonth: `${isoMonth(v[4])}-01`, ...(opt(v[5]) ? { reference: v[5] } : {}), reason: v[6] }, key);
    return waits();
  },
});
const ADVANCE_STATE: Words = { REQUESTED: ['Waiting for approval|En attente d’approbation', 'warn'], APPROVED: ['Being repaid|En remboursement', 'ok'], REJECTED: ['Refused|Refusé', 'bad'], STOPPED: ['Stopped|Arrêté'], REPAID: ['Repaid|Remboursé', 'ok'] };
const advanceRow = (r: Rec, ctx: Ctx): WireRow => ({
  id: r.id, title: fullName(r), sub: join(bi(word(ADVANCE, r.kind), ctx.lang), money(r.totalAmount, ctx.lang)), status: status(ADVANCE_STATE, r.status),
  facts: [['Each month|Par mois', money(r.monthlyAmount, ctx.lang)], ['Left to repay|Reste à rembourser', money(r.leftAmount, ctx.lang)], ['First month|Premier mois', monthName(r.firstMonth, ctx.lang)], ['Reason|Motif', t(r.reason)]], raw: { ...r, what: 'advance' },
});
const ADJUST_STATE: Words = { REQUESTED: ['Waiting for approval|En attente d’approbation', 'warn'], APPROVED: ['Approved|Approuvé', 'ok'], REJECTED: ['Refused|Refusé', 'bad'] };
const adjustments = async (ctx: Ctx) => (await Promise.all((await periods()).slice(0, 3).map(async (p) => (await items('hr', path('hr/periods', p.id, 'adjustments'))).map((r): WireRow => ({
  id: r.id, title: t(r.familyName) || t(r.staffNumber), sub: join(bi(word(ADJUSTMENT, r.kind), ctx.lang), money(r.amount, ctx.lang, p.currency)), status: status(ADJUST_STATE, r.status), facts: [['Reason|Motif', t(r.reason)], ['Pay month|Mois de paie', period(p, ctx)]], raw: { ...r, what: 'adjustment' },
}))))).flat();
const partMonths = async (ctx: Ctx) => (await items('hr', 'hr/part-month-pay', { status: 'ENTERED', size: 50 })).map((r): WireRow => ({
  id: r.id, title: fullName(r), sub: join(bi('Part month|Mois partiel', ctx.lang), money(r.payAmount, ctx.lang)), status: { label: 'To check|À contrôler', tone: 'warn' }, facts: [['Days worked|Jours travaillés', `${n(r.daysWorked) ?? ''} / ${n(r.workingDays) ?? ''}`], ['Month|Mois', monthName(r.payMonth, ctx.lang)]], raw: { ...r, what: 'partMonth' },
}));

type RunDetail = Rec & { lines?: Rec[] };
/** The latest approved pay run: what the journal and the declaration are printed from. */
const approvedRun = async (ctx: Ctx): Promise<Rec> => {
  const all = (await Promise.all([runs('APPROVED', 5), runs('RECONCILED', 5)])).flat().sort((a, b) => t(b.periodStart).localeCompare(t(a.periodStart)));
  return all[0] ?? refuse(ctx, 'No approved pay run exists yet.|Aucune paie approuvée n’existe encore.');
};
const journal: Wire = {
  kind: 'doc',
  async load(ctx) {
    const last = await approvedRun(ctx), r = await mx.get<RunDetail>('hr', path('hr/runs', last.id)), m = (v: unknown) => money(v, ctx.lang, last.currency);
    return { facts: [['Pay month|Mois de paie', period(last, ctx)]], lines: (r.lines ?? []).map((l) => [fullName(l), m(l.gross), m(l.totalDeductions), m(l.net)]), totals: [['Gross|Brut', m(last.totalGross)], ['Net|Net', m(last.totalNet)]] };
  },
};
/** CNPS amounts of the approved run, one line per person: the service sends one line per payslip code. */
const cnps: Wire = {
  kind: 'doc',
  async load(ctx) {
    const last = await approvedRun(ctx), r = await mx.get<{ lines?: Rec[] }>('hr', path('hr/runs', last.id, 'declaration-return'), { kind: 'CNPS' }), m = (v: unknown) => money(v, ctx.lang, last.currency);
    const by = new Map<string, { name: string; gross: unknown; staff: number; hospital: number }>();
    for (const l of r.lines ?? []) {
      const x = by.get(t(l.staffNumber)) ?? { name: fullName(l), gross: l.gross, staff: 0, hospital: 0 };
      if (l.itemKind === 'EMPLOYER_CONTRIBUTION') x.hospital += n(l.amount) ?? 0; else x.staff += n(l.amount) ?? 0;
      by.set(t(l.staffNumber), x);
    }
    const all = [...by.values()];
    return {
      facts: [['Pay month|Mois de paie', period(last, ctx)]], head: ['Staff|Agent', 'Gross pay|Salaire brut', 'Employee part|Part salariale', 'Employer part|Part patronale'], lines: all.map((x) => [x.name, m(x.gross), m(x.staff), m(x.hospital)]),
      totals: [['Employee part|Part salariale', m(all.reduce((s, x) => s + x.staff, 0))], ['Employer part|Part patronale', m(all.reduce((s, x) => s + x.hospital, 0))]],
      text: all.length ? [] : [bi('No CNPS amount is in this pay run. Check that the hospital’s CNPS lines are set.|Aucun montant CNPS dans cette paie. Vérifiez que les lignes CNPS de l’établissement sont réglées.', ctx.lang)],
    };
  },
};
/** Accounts are printed with their last digits only, as the service sends them. */
const transfers: Wire = {
  kind: 'doc',
  async load(ctx, row) {
    const [p, r] = await Promise.all([items('hr', path('hr/runs', raw(row).id, 'payments')), mx.get<RunDetail>('hr', path('hr/runs', raw(row).id))]);
    if (!p.length) refuse(ctx, 'The payment file of this month is not prepared yet.|Le fichier de paiement de ce mois n’est pas encore préparé.');
    const who = new Map((r.lines ?? []).map((l) => [t(l.staffId), fullName(l)]));
    return { facts: [['Pay month|Mois de paie', row?.title]], lines: p.map((x) => [who.get(t(x.staffId)) || t(x.staffNumber), t(x.accountMask), money(x.amount, ctx.lang, x.currency)]), totals: [['Total|Total', money(p.reduce((s, x) => s + (n(x.amount) ?? 0), 0), ctx.lang, raw(row).currency)]] };
  },
};

const GRADE: Words = { PROPOSED: ['Waiting for approval|En attente d’approbation', 'warn'], APPROVED: ['In use|En vigueur', 'ok'], REJECTED: ['Refused|Refusé', 'bad'], SUPERSEDED: ['Replaced|Remplacé'] };
const gradeName = (r: Rec, ctx: Ctx) => t(ctx.lang === 'fr' ? r.nameFr : r.nameEn);
const DECLARATION: Record<string, Bi> = { CNPS: 'CNPS declaration|Déclaration CNPS', TAX: 'Tax declaration|Déclaration fiscale' };
const SETTLEMENT: Words = { ENTERED: ['To check|À contrôler', 'warn'], CHECKED: ['To approve|À approuver', 'warn'], APPROVED: ['Approved|Approuvé', 'ok'], SENT_BACK: ['Sent back|Renvoyé', 'bad'], CORRECTED: ['Replaced|Remplacé'] };
const settlementRow = (r: Rec, ctx: Ctx): WireRow => ({
  id: `settlement:${r.id}`, title: fullName(r), sub: join(bi('Final settlement|Solde de tout compte', ctx.lang), money(r.totalBeforeTax, ctx.lang)), status: status(SETTLEMENT, r.status),
  facts: [['Reason|Motif', word(LEAVING, r.endReason)], ['Last day|Dernier jour', day(r.lastDay, ctx.lang)], ['Unpaid days|Jours non payés', money(r.unpaidPay, ctx.lang)], ['Leave owed|Congés dus', money(r.leavePay, ctx.lang)], ['Notice|Préavis', money(r.noticePay, ctx.lang)], ['End of service pay|Indemnité de départ', money(r.endOfServicePay, ctx.lang)], ['Advances to repay|Avances à rembourser', money(r.advancesOwed, ctx.lang)], ['Note|Note', t(r.decisionNote)]], raw: { ...r, what: 'settlement' },
});
const questionRow = (r: Rec, ctx: Ctx): WireRow => ({
  id: `question:${r.id}`, title: fullName(r), sub: t(r.question), status: { label: 'Question to answer|Question à répondre', tone: 'warn' }, facts: [['Question|Question', t(r.question)], ['Pay month|Mois de paie', monthName(r.payMonth, ctx.lang)]], raw: { ...r, what: 'question' },
});
const questions = () => items('hr', 'hr/pay-questions', { status: 'OPEN', size: 50 });
const answer = (ctx: Ctx, id: string, version: number, text: string, key: string) => post(ctx, 'hr', path('hr/pay-questions', id, 'answer'), { expectedVersion: version, answer: text }, key);
/** The service prepares whom it can and names the others: said at once, or somebody goes unpaid without anyone knowing. */
export function prepared(r: { missingAccounts?: string[]; heldPayWaiting?: boolean }): Bi {
  const of = (kind: string) => (r.missingAccounts ?? []).filter((x) => x.startsWith(`${kind}:`)).map((x) => x.slice(kind.length + 1)).join(', '), account = of('NO_ACCOUNT'), hours = of('ATTENDANCE_OVERLAP');
  const say = (l: 'en' | 'fr') => [
    bi('The payment list is prepared.|La liste des paiements est préparée.', l), account && `${bi('Left out, no approved pay account:|Non inclus, sans compte de paie approuvé :', l)} ${account}.`,
    hours && `${bi('Left out, hours counted twice:|Non inclus, heures comptées deux fois :', l)} ${hours}.`, r.heldPayWaiting && bi('The pay of the person who approved the run waits for another approval.|La paie de la personne qui a approuvé attend une autre approbation.', l),
  ].filter(Boolean).join(' ');
  return `${say('en')}|${say('fr')}`;
}
const longAnswer = (v: string | undefined): Bi[] => ((v ?? '').trim().length < 2 ? ['Write an answer.|Écrivez une réponse.'] : short(v, 2000));
const heldBy = (what: string, ...states: string[]) => (row: WireRow) => raw(row).what === what && (!states.length || states.includes(t(raw(row).status)));
/** Yes or no on a pay register that has its own step name. */
const verdict = (title: Bi, base: string, last: string, fit: (row: WireRow) => boolean): FormWire & { when: (row: WireRow) => boolean } => ({
  title, submitLabel: 'Save|Enregistrer', when: fit, fields: [field('Decision|Décision', 'select', { o: ['Correct|Correct', 'Send back|Renvoyer'] }), maybe('Reason|Motif', 'textarea', { hint: 'Needed to send back|Obligatoire pour renvoyer' })],
  check: (v) => (v[0] === 'Correct' || (v[1] ?? '').trim().length >= 5 ? short(v[1]) : ['Write what has to be corrected.|Indiquez ce qui est à corriger.']),
  async submit({ values: v, row, key, ctx }) { await post(ctx, 'hr', path(base, raw(row).id, last), { expectedVersion: raw(row).version, approve: v[0] === 'Correct', ...(opt(v[1]) ? { note: v[1] } : {}) }, key); return sent(); },
});

const approvals = (ctx: Ctx) => several([waiting.adjustments(ctx), waiting.advances(ctx), waiting.allowances(ctx), waiting.overtime(ctx), waiting.accounts(ctx)]);

/** Drawn twice on one line: "Payslip" beside it does the same, so only that one shows. */
const SAME_AS_PAYSLIP = { ...PAYSLIPS, when: () => false };

export const PAYROLL_SCREENS: ScreenMap = {
  'w-monthly-run': {
    list: { load: async (ctx) => (await runs()).map((r) => runRow(r, ctx)), empty: 'No pay run yet. Calculate a month from "Changes this month".|Aucune paie calculée. Calculez un mois depuis « Changements du mois ».' },
    actions: { 'Preview payslip': PAYSLIPS },
    rowActions: {
      Payslip: PAYSLIPS, 'Preview payslip': SAME_AS_PAYSLIP,
      'Add an adjustment': {
        when: is('CALCULATED', 'REJECTED'), note: 'It counts only after this calculation is refused, another person approves the adjustment and the month is calculated again.|Il compte seulement quand ce calcul est refusé, que l’ajustement est approuvé par une autre personne et que le mois est recalculé.',
        fields: [
          field('Staff member|Agent', 'select', { options: async (_c, row) => ((await mx.get<RunDetail>('hr', path('hr/runs', raw(row).id))).lines ?? []).map((l) => ({ value: t(l.staffId), label: join(fullName(l), t(l.staffNumber)) })) }),
          field('Amount (FCFA), minus for a deduction|Montant (FCFA), moins pour une retenue', 'number'), field('Reason|Motif', 'text'),
        ],
        check: (v) => (Number(amount(v[1])) > 0 ? short(v[2]) : ['Write an amount other than zero.|Indiquez un montant différent de zéro.']),
        async submit({ values: v, row, key, ctx }) { await adjust(ctx, t(raw(row).periodId), v[0], v[1].trim().startsWith('-') ? 'DEDUCTION' : 'CORRECTION', v[1], v[2], key); return waits(); },
      },
      'Send for approval': {
        when: is('CALCULATED'), check: mustBeYes,
        async submit({ row, key, ctx }) { await post(ctx, 'hr', path('hr/runs', raw(row).id, 'submit'), { expectedVersion: raw(row).version }, key); return sent('Sent. Another person approves the pay run.|Envoyé. Une autre personne approuve la paie.'); },
      },
      'Mark as checked|Marquer comme contrôlée': { ...checkRun, when: is('SUBMITTED') },
      'Approve or refuse|Approuver ou refuser': { ...decideRow('run'), when: is('SUBMITTED') },
    },
  },
  'w-payroll-exceptions': {
    list: {
      load: async (ctx) => (await Promise.all(['DISPUTED', 'CAPTURED'].map((s) => items('hr', 'hr/attendance', { status: s, size: 100 })))).flat().map((r) => attendanceRow(r, ctx)), empty: 'No hours are waiting to be checked.|Aucune heure n’attend de contrôle.',
    },
    actions: { 'Preview payslip': PAYSLIPS },
    rowActions: {
      'Payslip|Bulletin de paie': payslipOfRecord, 'Preview payslip': SAME_AS_PAYSLIP,
      'Accept or correct': decideHours,
    },
  },
  'w-bank-files': {
    list: { load: async (ctx) => (await Promise.all([runs('APPROVED', 12), runs('RECONCILED', 12)])).flat().sort((a, b) => t(b.periodStart).localeCompare(t(a.periodStart))).map((r) => runRow(r, ctx)), empty: 'No approved pay run yet.|Aucune paie approuvée pour l’instant.' },
    actions: { 'Preview payslip': PAYSLIPS },
    rowActions: {
      'Salary transfer list': transfers, 'Preview payslip': PAYSLIPS,
      'Prepare file': {
        when: is('APPROVED'), check: mustBeYes, note: 'This prepares the payment list. No money leaves the hospital from here.|Ceci prépare la liste des paiements. Aucun argent ne part d’ici.',
        async submit({ row, key, ctx }) {
          const r = await post<{ missingAccounts?: string[]; heldPayWaiting?: boolean }>(ctx, 'hr', path('hr/runs', raw(row).id, 'payments'), { expectedVersion: raw(row).version }, key);
          return sent(prepared(r ?? {}));
        },
      },
      'Release payslips': missing('Nothing to do: each person sees their payslip as soon as the pay run is approved.|Rien à faire : chacun voit son bulletin dès que la paie est approuvée.'),
    },
  },
  'w-pay-approvals': {
    list: { load: approvals, empty: 'Nothing is waiting for approval.|Rien n’attend d’approbation.' }, actions: { 'Approve or refuse': decideFrom(approvals) }, rowActions: { 'Approve or refuse|Approuver ou refuser': decideRow() },
  },
  'w-pay-changes': {
    list: { load: (ctx) => several([adjustments(ctx), items('hr', 'hr/advances', { size: 50 }).then((x) => x.map((r) => advanceRow(r, ctx))), partMonths(ctx)]), empty: 'No change this month.|Aucun changement ce mois.' },
    actions: {
      'Open a month|Ouvrir un mois': {
        title: 'Open a month|Ouvrir un mois', submitLabel: 'Save|Enregistrer', fields: [field('Pay rules|Règles de paie', 'select', { options: payRules }), field('Month|Mois', 'month')],
        async submit({ values: v, key, ctx }) {
          const [y, m] = (isoMonth(v[1]) ?? '').split('-').map(Number), month = `${y}-${String(m).padStart(2, '0')}`;
          await post(ctx, 'hr', 'hr/periods', { ...ruleParts(v[0]), periodStart: `${month}-01`, periodEnd: `${month}-${new Date(Date.UTC(y, m, 0)).getUTCDate()}` }, key);
          return sent('The pay month is open.|Le mois de paie est ouvert.');
        },
      },
      'Calculate a month': {
        note: 'Every approved change of the month is included.|Tous les changements approuvés du mois sont pris en compte.', fields: [periodField],
        async submit({ values: v, key, ctx }) { await post(ctx, 'hr', path('hr/periods', v[0], 'runs'), undefined, key); return sent('The month is calculated. Check it in "Monthly run".|Le mois est calculé. Contrôlez-le dans « Paie du mois ».', '/(staff)/desk/w-monthly-run'); },
      },
      'Give an allowance': {
        fields: [staffField(), field('Allowance|Indemnité', 'select', { o: ['Housing|Logement', 'Transport|Transport', 'Night|Nuit', 'Risk|Risque'] }), MONEY, periodField], check: (v) => aboveZero(v[2]),
        async submit({ values: v, key, ctx }) { await adjust(ctx, v[3], v[0], 'ALLOWANCE', v[2], bi({ Housing: 'Housing|Logement', Transport: 'Transport|Transport', Night: 'Night|Nuit', Risk: 'Risk|Risque' }[v[1]] ?? v[1], ctx.lang), key); return waits(); },
      },
      'Add overtime': missing('Overtime is put on the department’s roster, then allowed here under "Pay approvals".|Les heures supplémentaires se mettent sur le planning du service, puis s’autorisent ici dans « Approbations de paie ».'),
      'Add a change': {
        fields: [
          staffField(), field('What|Quoi', 'select', { o: ['Absence|Absence', 'Bonus|Prime', 'Part month|Mois partiel'] }), field('Amount FCFA|Montant FCFA', 'number', { when: (v) => v[1] !== 'Part month' }), { ...periodField, when: (v) => v[1] !== 'Part month' },
          field('Month|Mois', 'month', { when: (v) => v[1] === 'Part month' }), field('Pay of a full month FCFA|Salaire d’un mois complet FCFA', 'number', { when: (v) => v[1] === 'Part month' }), field('Working days in the month|Jours ouvrables du mois', 'number', { when: (v) => v[1] === 'Part month' }),
          field('Days worked|Jours travaillés', 'number', { when: (v) => v[1] === 'Part month' }), field('Because the person|Parce que la personne', 'select', { o: ['Starts this month|Commence ce mois', 'Leaves this month|Part ce mois'], when: (v) => v[1] === 'Part month' }), field('Why|Motif', 'textarea', { when: (v) => v[1] !== 'Part month' }),
        ],
        // Hidden answers may still hold an older text: only the shown ones are checked.
        check: (v) => (v[1] !== 'Part month' ? [...aboveZero(v[2]), ...short(v[9])]
          : [...aboveZero(v[5], v[6]), ...notNegative(v[7]), ...((num(v[7] ?? '') ?? 0) > (num(v[6] ?? '') ?? 31) ? ['The days worked cannot be more than the working days.|Les jours travaillés ne peuvent pas dépasser les jours ouvrables.' as Bi] : [])]),
        async submit({ values: v, key, ctx }) {
          if (v[1] === 'Part month') await post(ctx, 'hr', 'hr/part-month-pay', { staffId: v[0], month: `${isoMonth(v[4])}-01`, monthlySalary: amount(v[5]), workingDays: Math.round(Number(amount(v[6]))), daysWorked: amount(v[7]), reason: v[8] === 'Starts this month' ? 'STARTER' : 'LEAVER' }, key);
          else await adjust(ctx, v[3], v[0], v[1] === 'Absence' ? 'DEDUCTION' : 'BONUS', v[2], v[9], key);
          return waits();
        },
      },
      'Advance or deduction': advance(['Advance|Avance', 'Court order|Décision de justice', 'Loan|Prêt']),
      'Account change': missing('A pay account is typed only on the hospital computer, where the number is protected. It is approved here under "Pay approvals".|Un compte de paie se saisit seulement sur l’ordinateur de l’hôpital, où le numéro est protégé. Il s’approuve ici dans « Approbations de paie ».'),
    },
    rowActions: {
      'Approve or refuse|Approuver ou refuser': { ...decideRow(), when: (r) => heldBy('adjustment', 'REQUESTED')(r) || heldBy('advance', 'REQUESTED')(r) },
      'Check the part month|Contrôler le mois partiel': verdict('Check the part month|Contrôler le mois partiel', 'hr/part-month-pay', 'check', heldBy('partMonth', 'ENTERED')),
    },
  },
  'w-pay-structures': {
    list: {
      load: async (ctx) => (await items('hr', 'hr/pay-grades', { size: 100 })).map((r) => ({ id: r.id, title: gradeName(r, ctx), sub: money(r.baseAmount, ctx.lang), status: status(GRADE, r.status), facts: [['Grade|Échelon', t(r.code)], ['Base pay|Salaire de base', money(r.baseAmount, ctx.lang)], ['Added each step|Ajout par palier', money(r.stepAmount, ctx.lang)], ['Reason|Motif', t(r.reason)]], raw: r })),
      empty: 'No grade has been recorded.|Aucun échelon enregistré.',
    },
    actions: {
      'Propose a grade': {
        note: 'It applies from the day another person approves it.|Il s’applique dès qu’une autre personne l’approuve.', fields: [field('Grade|Échelon', 'text', { hint: 'Capital letters and numbers, for example A3|Lettres majuscules et chiffres, par exemple A3' }), field('Name in English|Nom en anglais', 'text'), field('Name in French|Nom en français', 'text'), field('Base pay FCFA|Salaire de base FCFA', 'number'), maybe('Added each step FCFA|Ajout par palier FCFA', 'number'), maybe('Reason|Motif', 'textarea')],
        check: (v) => (/^[A-Z0-9_-]{1,16}$/.test(v[0].trim().toUpperCase()) ? [...aboveZero(v[3]), ...notNegative(v[4]), ...short(v[1], 80), ...short(v[2], 80), ...short(v[5])] : ['The grade is up to 16 letters and numbers, without spaces.|L’échelon compte 16 lettres et chiffres au plus, sans espace.']),
        async submit({ values: v, key, ctx }) { await post(ctx, 'hr', 'hr/pay-grades', { code: v[0].toUpperCase(), nameEn: v[1], nameFr: v[2], baseAmount: amount(v[3]), stepAmount: amount(v[4]) ?? '0', ...(opt(v[5]) ? { reason: v[5] } : {}) }, key); return waits(); },
      },
      'Propose new rates': missing('CNPS and tax rates are one full set of rules; they are prepared on the hospital computer and approved by a second person.|Les taux CNPS et impôt forment un ensemble de règles ; ils se préparent sur l’ordinateur de l’hôpital et une seconde personne les approuve.'),
      'Print salary grid': { kind: 'doc', async load(ctx) { return { head: ['Grade|Échelon', 'Name|Intitulé', 'Base pay|Salaire de base'], lines: (await items('hr', 'hr/pay-grades', { status: 'APPROVED', size: 100 })).map((r) => [t(r.code), gradeName(r, ctx), money(r.baseAmount, ctx.lang)]) }; } },
    },
    rowActions: { 'Approve or refuse|Approuver ou refuser': verdict('Approve or refuse|Approuver ou refuser', 'hr/pay-grades', 'decision', is('PROPOSED')) },
  },
  'w-pay-declare': {
    list: {
      load: async (ctx) => (await items('hr', 'hr/declarations', { size: 50 })).map((r) => ({ id: r.id, title: bi(own(DECLARATION, r.kind), ctx.lang), sub: join(monthName(r.payMonth, ctx.lang), money(r.amount, ctx.lang, r.currency)), status: status({ PREPARED: ['To file|À déposer', 'warn'], FILED: ['Filed|Déposée', 'ok'], REJECTED: ['Sent back|Renvoyée', 'bad'] }, r.status), facts: [['Amount|Montant', money(r.amount, ctx.lang, r.currency)], ['Receipt|Récépissé', t(r.receiptRef)], ['Note|Note', t(r.decisionNote) || t(r.note)]], raw: r })),
      empty: 'No declaration is prepared.|Aucune déclaration préparée.',
    },
    actions: {
      'Print payroll journal': journal, 'Print CNPS declaration': cnps,
      'New declaration|Nouvelle déclaration': {
        title: 'New declaration|Nouvelle déclaration', submitLabel: 'Save|Enregistrer', note: 'The amount is added up from the approved pay run.|Le montant est calculé à partir de la paie approuvée.',
        fields: [
          field('Declaration|Déclaration', 'select', { o: ['CNPS|CNPS', 'Taxes|Impôts'] }),
          field('Pay month|Mois de paie', 'select', { options: async (ctx) => (await Promise.all([runs('APPROVED', 12), runs('RECONCILED', 12)])).flat().map((r) => ({ value: [r.id, t(r.periodStart), t(r.currency)].join('|'), label: join(period(r, ctx), money(r.totalNet, ctx.lang, r.currency)) })) }),
        ],
        async submit({ values: v, key, ctx }) { const [runId, month, currency] = v[1].split('|'); await post(ctx, 'hr', 'hr/declarations', { kind: v[0] === 'CNPS' ? 'CNPS' : 'TAX', month, currency, runId }, key); return sent(); },
      },
    },
    rowActions: {
      'Record the filing|Enregistrer le dépôt': { ...recordFiling, when: is('PREPARED') },
    },
  },
  'w-pay-final': {
    list: { load: (ctx) => several([questions().then((x) => x.map((r) => questionRow(r, ctx))), items('hr', 'hr/final-settlements', { size: 50 }).then((x) => x.map((r) => settlementRow(r, ctx)))]), empty: 'No settlement and no question.|Aucun solde et aucune question.' },
    actions: {
      'New final settlement': {
        note: 'Advances still owed are taken off by the system. Another deduction is recorded under "Changes this month".|Les avances restantes sont retirées par le système. Une autre retenue s’enregistre dans « Changements du mois ».',
        fields: [staffField(), field('Reason|Motif', 'select', { o: ['Resignation|Démission', 'End of contract|Fin de contrat', 'Dismissal|Licenciement', 'Serious misconduct|Faute lourde', 'Retirement|Retraite'] }), field('Last day|Dernier jour', 'date'), field('Monthly pay FCFA|Salaire mensuel FCFA', 'number'), field('Days worked and not paid|Jours travaillés non payés', 'number'), field('Leave days owed|Jours de congé dus', 'number'), maybe('Notice to pay (months)|Préavis à payer (mois)', 'number'), field('Years of service|Années de service', 'number')],
        check: (v) => [...aboveZero(v[3]), ...notNegative(v[4], v[5], v[6], v[7])],
        async submit({ values: v, key, ctx }) {
          await post(ctx, 'hr', 'hr/final-settlements', { staffId: v[0], endReason: { Resignation: 'RESIGNATION', 'End of contract': 'END_OF_CONTRACT', Dismissal: 'DISMISSAL', 'Serious misconduct': 'SERIOUS_MISCONDUCT', Retirement: 'RETIREMENT' }[v[1]], lastDay: iso(v[2]), monthlySalary: amount(v[3]), daysUnpaid: amount(v[4]), leaveDaysOwed: amount(v[5]), ...(opt(v[6]) ? { noticeMonths: amount(v[6]) } : {}), serviceYears: amount(v[7]) }, key);
          return sent('Calculated. A second person checks it and a third approves it.|Calculé. Une deuxième personne le contrôle et une troisième l’approuve.');
        },
      },
      'Answer a pay question': {
        fields: [field('Question|Question', 'select', { options: async () => (await questions()).map((q) => ({ value: `${q.id}:${q.version}`, label: join(fullName(q), t(q.question).slice(0, 80)) })) }), field('Answer|Réponse', 'textarea')],
        check: (v) => longAnswer(v[1]),
        async submit({ values: v, key, ctx }) { const [id, ver] = v[0].split(':'); await answer(ctx, id, Number(ver), v[1], key); return sent('The answer is sent.|La réponse est envoyée.'); },
      },
    },
    rowActions: {
      'Answer|Répondre': { title: 'Answer a pay question|Répondre à une question de paie', submitLabel: 'Save|Enregistrer', when: heldBy('question'), fields: [field('Answer|Réponse', 'textarea')], check: (v) => longAnswer(v[0]), async submit({ values: v, row, key, ctx }) { await answer(ctx, raw(row).id, raw(row).version, v[0], key); return sent('The answer is sent.|La réponse est envoyée.'); } },
      'Check|Contrôler': verdict('Check|Contrôler', 'hr/final-settlements', 'check', heldBy('settlement', 'ENTERED')), 'Approve|Approuver': verdict('Approve|Approuver', 'hr/final-settlements', 'decision', heldBy('settlement', 'CHECKED')),
    },
  },
  /* Human resources' pay page: the same registers, with the drawn buttons of that desk. */
  'w-hr-pay': {
    list: { load: (ctx) => several([waiting.allowances(ctx), readRecords('promotions').then((x) => x.map((r) => recordRow(r, ctx, null, ['grade', 'from']))), adjustments(ctx), items('hr', 'hr/advances', { size: 50 }).then((x) => x.map((r) => advanceRow(r, ctx)))]).then((x) => x.map(({ tags: _t, ...r }) => r)), empty: 'No pay change is recorded.|Aucun changement de paie enregistré.' },
    actions: {
      'Pay adjustment': {
        fields: [
          staffField(), field('What|Quoi', 'select', { o: ['Allowance|Indemnité', 'Deduction|Retenue', 'Grade change|Changement d’échelon'] }), MONEY, { ...periodField, when: (v) => v[1] !== 'Grade change' },
          field('New grade|Nouvel échelon', 'select', { when: (v) => v[1] === 'Grade change', options: async (ctx) => (await items('hr', 'hr/pay-grades', { status: 'APPROVED', size: 100 })).map((g) => ({ value: t(g.code), label: join(gradeName(g, ctx), money(g.baseAmount, ctx.lang)) })) }), field('From|À partir du', 'date', { when: (v) => v[1] === 'Grade change' }), field('Why|Motif', 'textarea'),
        ],
        check: (v) => [...aboveZero(v[2]), ...short(v[6])],
        async submit({ values: v, key, ctx }) {
          if (v[1] === 'Grade change') await post(ctx, 'hr', 'hr/staff-records', { kind: 'promotions', staffId: v[0], fields: { grade: v[4], base: amount(v[2]), from: iso(v[5]), why: v[6] } }, key);
          else await adjust(ctx, v[3], v[0], v[1] === 'Deduction' ? 'DEDUCTION' : 'ALLOWANCE', v[2], v[6], key);
          return waits();
        },
      },
      'Advance or loan': advance(['Advance|Avance', 'Loan|Prêt']),
    },
    // A grade change is checked by one person, then approved by another; the service refuses the one who asked and the one it is for.
    rowActions: {
      'Mark as checked|Marquer comme contrôlé': step('Mark as checked|Marquer comme contrôlé', 'check', { promotions: ['SUBMITTED'] }), 'Approve|Approuver': step('Approve|Approuver', 'approve', { promotions: ['CHECKED'] }),
      'Refuse|Refuser': step('Refuse|Refuser', 'reject', { promotions: ['CHECKED'] }, { need: true }),
    },
  },
};

export const PAYROLL_HOME: HomeMap = {
  payroll: (ctx) => counts([
    { label: 'Pay runs waiting for approval|Paies en attente d’approbation', screen: 'w-monthly-run', tone: 'warn', count: () => total('hr', 'hr/runs', { status: 'SUBMITTED' }) },
    { label: 'Hours to check|Heures à contrôler', screen: 'w-payroll-exceptions', tone: 'warn', count: async () => (await Promise.all(['DISPUTED', 'CAPTURED'].map((status) => total('hr', 'hr/attendance', { status })))).reduce((a, b) => a + b, 0) },
    { label: 'Pay changes to approve|Changements de paie à approuver', screen: 'w-pay-approvals', tone: 'warn', count: async () => (await approvals(ctx)).length },
    { label: 'Pay questions to answer|Questions de paie à répondre', screen: 'w-pay-final', tone: 'info', count: () => total('hr', 'hr/pay-questions', { status: 'OPEN' }) },
  ]),
};
