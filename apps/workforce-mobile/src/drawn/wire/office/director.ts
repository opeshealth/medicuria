/** The director: today's figures, money, staff, follow-up, announcements and the director's account (operations governance, statistics, human resources). */
import { ApiError } from '../../../api/client';
import { mx, seg, type Service } from '../../../medicuria/gateway';
import { totals, type StatReport } from '../../../director/api';
import type { Bi } from '../../spec';
import type { Ctx, DocData, HomeMap, Option, ScreenMap, Tone, WireRow } from '../types';
import { hospitalInstant, hospitalToday, join, showDate, showNumber, typedDate, wireZone } from '../util';
import { aboveZero, accountOptions, amount, bi, counts, day, field, gov, iso, items, maybe, missing, money, n, names, opt, path, raw, refuse, sent, several, short, status, t, total, when, word, type Rec, type Words } from './base';
import { confirmRepair } from './incidents';
import { checkRun, decideRow, isDecision, isWaiting, payWaiting, recordFiling, waiting } from './decisions';
import { rosterPaper } from './hr';

/* ------------------------------------------------------------ figures */
type Area = { service: Service; area: string; keys: string[] };
const TODAY: Area[] = [
  { service: 'clinical', area: 'outpatient', keys: ['outpatient.registrations', 'outpatient.consultations_completed'] },
  { service: 'clinical', area: 'triage', keys: ['triage.emergency_registrations', 'triage.waiting_for_clinician_now'] },
  { service: 'clinical', area: 'inpatient', keys: ['inpatient.current_inpatients', 'inpatient.beds_in_service', 'inpatient.bed_occupancy_rate', 'inpatient.admissions'] },
  { service: 'operations', area: 'surgery', keys: ['surgery.cases_completed', 'surgery.cases_cancelled'] },
  { service: 'operations', area: 'finance', keys: ['finance.collected_amount'] },
];
const ACTIVITY: Area[] = [
  ...TODAY.slice(0, 4),
  { service: 'clinical', area: 'laboratory', keys: ['laboratory.tests_ordered', 'laboratory.tests_verified', 'laboratory.results_critical'] },
  { service: 'clinical', area: 'imaging', keys: ['imaging.examinations_requested', 'imaging.examinations_performed', 'imaging.examinations_reported'] },
  { service: 'clinical', area: 'maternity', keys: ['maternity.newborns_registered', 'maternity.maternal_deaths'] },
  { service: 'clinical', area: 'mortality', keys: ['mortality.deaths'] },
];
const MONEY: Area = { service: 'operations', area: 'finance', keys: ['finance.collected_amount', 'finance.invoiced_amount', 'finance.refunded_amount', 'finance.discount_amount', 'finance.exemption_amount', 'finance.outstanding_patient_amount', 'finance.outstanding_payer_amount'] };
const AREAS: Record<string, Bi> = { outpatient: 'Consultations|Consultations', triage: 'Emergency|Urgences', inpatient: 'Beds and admissions|Lits et admissions', surgery: 'Theatre|Bloc opératoire', finance: 'Cash office|Caisse', laboratory: 'Laboratory|Laboratoire', imaging: 'Imaging|Imagerie', maternity: 'Maternity|Maternité', mortality: 'Deaths|Décès' };
/** The statistics service explains how each figure is counted; a phone shows its short name. */
const NAMES: Record<string, Bi> = {
  'outpatient.registrations': 'Patients registered|Patients enregistrés', 'outpatient.consultations_completed': 'Consultations completed|Consultations terminées', 'triage.emergency_registrations': 'Emergency registrations|Inscriptions aux urgences',
  'triage.waiting_for_clinician_now': 'Waiting for the doctor now|En attente du médecin', 'inpatient.current_inpatients': 'Inpatients now|Patients hospitalisés', 'inpatient.beds_in_service': 'Beds in service|Lits en service', 'inpatient.bed_occupancy_rate': 'Beds occupied|Lits occupés',
  'inpatient.admissions': 'Admissions|Admissions', 'surgery.cases_completed': 'Operations done|Opérations réalisées', 'surgery.cases_cancelled': 'Operations cancelled|Opérations annulées', 'laboratory.tests_ordered': 'Tests ordered|Examens demandés',
  'laboratory.tests_verified': 'Results verified|Résultats validés', 'laboratory.results_critical': 'Critical results|Résultats critiques', 'imaging.examinations_requested': 'Imaging requested|Imagerie demandée', 'imaging.examinations_performed': 'Imaging performed|Imagerie réalisée',
  'imaging.examinations_reported': 'Imaging reported|Imagerie interprétée', 'maternity.newborns_registered': 'Babies born|Naissances', 'maternity.maternal_deaths': 'Maternal deaths|Décès maternels', 'mortality.deaths': 'Deaths confirmed|Décès confirmés',
  'finance.collected_amount': 'Money received|Argent encaissé', 'finance.invoiced_amount': 'Invoiced|Facturé', 'finance.refunded_amount': 'Refunded|Remboursé', 'finance.discount_amount': 'Discounts given|Remises accordées',
  'finance.exemption_amount': 'Owed with an exemption|Dû avec une exemption', 'finance.outstanding_patient_amount': 'Owed by patients|Dû par les patients', 'finance.outstanding_payer_amount': 'Owed by insurers|Dû par les assureurs',
};
export const FIGURE_KEYS = [...new Set([...TODAY, ...ACTIVITY, MONEY].flatMap((a) => a.keys))];
export const figureName = (key: string, sent: Bi): Bi => NAMES[key] ?? sent;
type Line = { key: string; label: string; area: string; value: string };

const read = (a: Area, from: string, to: string) => mx.get<StatReport>(a.service, `${a.service}/statistics/${seg(a.area)}`, { from, to, zone: wireZone() });
const NOT_KNOWN: Record<string, Bi> = { NOT_APPLICABLE: 'Not offered here|Non proposé ici' };
/** A figure the service could not work out is said so; it is never shown as zero. */
function lines(r: StatReport, a: Area, ctx: Ctx): Line[] {
  const nf = { format: (n: number) => showNumber(n, ctx.lang, { max: 1 }) };
  return totals(r, a.keys).map(({ ind, row }) => ({
    key: `${ind.key}:${row.breakdown.currency ?? ''}`, label: bi(figureName(ind.key, `${ind.en}|${ind.fr}`), ctx.lang), area: bi(word(AREAS, a.area), ctx.lang),
    value: n(row.value) === null ? bi(NOT_KNOWN[row.status] ?? 'No figure|Pas de chiffre', ctx.lang) : row.breakdown.currency ? money(row.value, ctx.lang, row.breakdown.currency) : `${nf.format(Number(row.value))}${/percent|%/i.test(ind.unit) ? ' %' : ''}`,
  }));
}
const figures = (areas: Area[], ctx: Ctx, from = hospitalToday(), to = from) => several(areas.map(async (a) => lines(await read(a, from, to), a, ctx)));
const figureRow = (l: Line): WireRow => ({ id: l.key, title: l.label, sub: l.area, status: { label: l.value, tone: 'info' }, facts: [['Figure|Chiffre', l.value]], raw: { id: l.key, version: 0 } });
const monthStart = () => `${hospitalToday().slice(0, 7)}-01`;
/** Today beside the month so far; the same figures, asked twice. */
async function report(ctx: Ctx): Promise<DocData> {
  const [now, month] = await Promise.all([figures(TODAY, ctx), figures(TODAY, ctx, monthStart(), hospitalToday())]), m = new Map(month.map((l) => [l.key, l.value]));
  return { number: showDate(hospitalToday(), ctx.lang), lines: now.map((l) => [l.label, l.value, m.get(l.key) ?? '']) };
}
type Sum = { currency: string; minorDigits: number; revenueMinor: number; invoicedMinor: number; owedByInsurersMinor: number };
async function moneyLines(ctx: Ctx): Promise<Line[]> {
  const from = hospitalInstant(typedDate(monthStart()), '00:00'), to = new Date().toISOString();
  const summary = async () => ((await mx.get<{ items?: Sum[] }>('operations', 'operations/governance/money-summary', { from, to })).items ?? []).flatMap((s) => {
    const v = (x: number) => money(Number(x) / 10 ** Number(s.minorDigits ?? 0), ctx.lang, s.currency), area = bi('This month so far|Ce mois', ctx.lang);
    return [{ key: `revenue:${s.currency}`, label: bi('Money received|Argent encaissé', ctx.lang), area, value: v(s.revenueMinor) }, { key: `invoiced:${s.currency}`, label: bi('Invoiced|Facturé', ctx.lang), area, value: v(s.invoicedMinor) },
      { key: `owed:${s.currency}`, label: bi('Owed by insurers|Dû par les assureurs', ctx.lang), area: bi('Today|Aujourd’hui', ctx.lang), value: v(s.owedByInsurersMinor) }];
  });
  const rest = async () => lines(await read(MONEY, monthStart(), hospitalToday()), { ...MONEY, keys: MONEY.keys.filter((k) => !/collected|invoiced|payer/.test(k)) }, ctx);
  return several([summary(), rest()]);
}
type StaffFigures = { byDepartment?: { name: string; active: number }[]; withinDays?: number; expiring?: { kind: string; count: number }[]; absenceThisMonth?: { staff: number; days: number } };
async function staffLines(ctx: Ctx): Promise<Line[]> {
  const [f, on] = await Promise.all([mx.get<StaffFigures>('hr', 'hr/staff-figures'), mx.get<{ onDuty?: number }>('hr', 'hr/on-duty/now')]), by = f.byDepartment ?? [];
  const area = bi('Whole hospital|Tout l’hôpital', ctx.lang), one = (key: string, label: Bi, v: unknown, a = area): Line => ({ key, label: bi(label, ctx.lang), area: a, value: t(v ?? 0) });
  return [
    one('on', 'On duty now|En service maintenant', on.onDuty), one('active', 'Active staff|Agents actifs', by.reduce((s, d) => s + Number(d.active), 0)), one('away', 'Staff on leave this month|Agents en congé ce mois', f.absenceThisMonth?.staff), one('days', 'Days of leave this month|Jours de congé ce mois', f.absenceThisMonth?.days),
    one('certificates', f.withinDays ? `Certificates expiring in ${f.withinDays} days|Certificats expirant dans ${f.withinDays} jours` : 'Certificates expiring soon|Certificats bientôt expirés', (f.expiring ?? []).reduce((s, x) => s + Number(x.count), 0)), ...by.map((d, i) => ({ key: `d${i}`, label: d.name, area: bi('Active staff|Agents actifs', ctx.lang), value: String(d.active) })),
  ];
}
const list = (load: (ctx: Ctx) => Promise<Line[]>, empty: Bi) => ({ load: async (ctx: Ctx) => (await load(ctx)).map(figureRow), empty });
const NONE = 'No figure for today yet.|Pas encore de chiffre aujourd’hui.';

/* ------------------------------------------------------------ register of the director */
const base = 'operations/governance';
const govList = async (what: string) => ((await mx.get<{ items?: Rec[] }>('operations', `${base}/${what}`, { limit: 100 })).items ?? []);
const AUDIENCES: Bi[] = ['All staff|Tout le personnel', 'Outpatients|Consultations externes', 'Emergency|Urgences', 'Wards|Hospitalisation', 'Theatre|Bloc opératoire', 'Maternity|Maternité', 'Laboratory|Laboratoire', 'Imaging|Imagerie', 'Pharmacy|Pharmacie'];
const AUDIENCE_CODE = ['ALL_STAFF', 'OPD', 'ED', 'WRD', 'THR', 'MAT', 'LAB', 'IMG', 'PHA'];
const audienceCode = (v: string) => AUDIENCE_CODE[AUDIENCES.findIndex((a) => a.split('|')[0] === v)];
const audience = (c: unknown): Bi => AUDIENCES[AUDIENCE_CODE.indexOf(t(c))] ?? 'A group of the hospital|Un groupe de l’hôpital';
const DELEGATION: Words = { ACTIVE: ['Named|Désigné', 'ok'], EXPIRED: ['Finished|Terminé'], ENDED: ['Ended early|Arrêté'] };
const ENTRY: Record<string, Bi> = { ADVANCE: 'Advance|Avance', REPAYMENT: 'Repayment|Remboursement d’avance', EXPENSE: 'Expense|Dépense', REIMBURSEMENT: 'Refund to the director|Remboursement au directeur' };
const people = (ctx: Ctx): Promise<Option[]> => accountOptions(ctx);
const minor = (v: string) => Math.round(Number(amount(v)));

/** IT incidents the administrator has repaired: another person confirms, and only the director's job holds that right. */
async function toConfirm(ctx: Ctx): Promise<WireRow[]> {
  const all = await items('reliability', 'reliability/incidents', { status: 'MITIGATED', size: 50 }).catch((e: unknown) => { if (e instanceof ApiError && e.status === 403) return [] as Rec[]; throw e; });
  return all.filter((r) => r.status === 'MITIGATED').map((r) => ({
    id: `incident:${r.id}`, title: t(r.title), sub: join(bi('IT incident|Incident informatique', ctx.lang), when(r.declaredAt, ctx.lang)), status: { label: 'Repaired, to confirm|Réparé, à confirmer', tone: 'info' }, facts: [['Effect|Conséquence', t(r.impact)]], tags: ['Open'], raw: { ...r, what: 'incident' },
  }));
}
export const overviewDoc = { kind: 'doc' as const, load: report };
/** What the director settles: an allowance of the staff register belongs to those who approve staff changes. */
const forDirector = (r: WireRow) => isDecision(r) && !isWaiting('record')(r);
export const DIRECTOR_SCREENS: ScreenMap = {
  overview: { list: list((ctx) => figures(TODAY, ctx), NONE), actions: { 'Print today’s summary': overviewDoc } },
  'w-hospital-today': {
    list: list((ctx) => figures(TODAY, ctx), NONE),
    rowActions: { 'Management report': overviewDoc, 'Add a note': missing('The hospital’s system has no place for a note on a figure yet. Use "New action" under Action follow-up.|Le système n’a pas encore de place pour une note sur un chiffre. Utilisez « Nouvelle action » dans le suivi des actions.') },
  },
  'w-dir-money': { list: list(moneyLines, 'No amount this month.|Aucun montant ce mois.'), actions: { 'Print finance summary': { kind: 'doc', async load(ctx) { return { number: `${showDate(monthStart(), ctx.lang)} – ${showDate(hospitalToday(), ctx.lang)}`, head: ['Item|Rubrique', 'This month so far|Ce mois'], lines: (await moneyLines(ctx)).map((l) => [l.label, l.value]) }; } } } },
  'w-dir-activity': { list: list((ctx) => figures(ACTIVITY, ctx), NONE), actions: { 'Print daily report': { kind: 'doc', async load(ctx) { return { number: showDate(hospitalToday(), ctx.lang), lines: (await figures(ACTIVITY, ctx)).map((l) => [`${l.area} · ${l.label}`, l.value]) }; } } } },
  // Rosters and pay that wait for the director come first, then the figures.
  'w-dir-staff': {
    list: { load: (ctx) => several([waiting.rosters(ctx), ...payWaiting(ctx), staffLines(ctx).then((x) => x.map(figureRow))]), empty: 'No staff figure.|Aucun chiffre du personnel.' },
    rowActions: { 'Approve or refuse|Approuver ou refuser': { ...decideRow(), when: forDirector }, 'Record the filing|Enregistrer le dépôt': { ...recordFiling, when: isWaiting('declaration') }, 'Mark as checked|Marquer comme contrôlée': { ...checkRun, when: isWaiting('run') }, 'Duty roster|Planning de garde': { ...rosterPaper, when: isWaiting('roster') } },
    actions: { 'Print staff summary': { kind: 'doc', async load(ctx) { return { number: showDate(hospitalToday(), ctx.lang), lines: (await staffLines(ctx)).map((l) => [l.key.startsWith('d') && l.key !== 'days' ? `${l.area} · ${l.label}` : l.label, l.value]) }; } } } },
  'w-dir-actions': {
    list: {
      async load(ctx) {
        const [a, who, repaired] = await Promise.all([govList('actions'), names(), toConfirm(ctx)]);
        return [...repaired, ...a.map((r) => { const late = r.late === true, done = r.state === 'DONE'; return {
          id: t(r.actionId), title: t(r.title), sub: join(who(r.ownerId), `${bi('by|avant le', ctx.lang)} ${day(r.dueOn, ctx.lang)}`), status: done ? { label: 'Done|Fait' as Bi, tone: 'ok' as Tone } : late ? { label: 'Late|En retard' as Bi, tone: 'bad' as Tone } : { label: 'Open|En cours' as Bi, tone: 'warn' as Tone },
          facts: [['Given on|Confiée le', when(r.createdAt, ctx.lang)], ['Done on|Faite le', when(r.doneAt, ctx.lang)], ['Note|Note', t(r.doneNote)]] as [Bi, string][], tags: done ? ['Done'] : late ? ['Open', 'Late'] : ['Open'], raw: r,
        }; })];
      },
      empty: 'No action has been given.|Aucune action confiée.',
    },
    actions: {
      'New action': {
        note: 'The person gets no alert from the system yet: tell them too.|La personne ne reçoit pas encore d’alerte du système : prévenez-la aussi.',
        fields: [field('What to do|À faire', 'textarea'), field('Who|Qui', 'select', { options: people }), field('By|Avant le', 'date')], check: (v) => (v[0].trim().length > 200 ? ['Shorten what has to be done (200 letters).|Raccourcissez la tâche (200 lettres).'] : v[0].trim().length < 3 ? ['Write what has to be done.|Indiquez ce qu’il faut faire.'] : []),
        async submit({ values: v, key, ctx }) { await gov(ctx, 'actions', { title: v[0].replace(/\s*\n\s*/g, ' '), ownerId: v[1], dueOn: iso(v[2]) }, key); return sent('The action is recorded. The person gets no alert: tell them.|L’action est enregistrée. La personne ne reçoit pas d’alerte : prévenez-la.'); },
      },
    },
    rowActions: {
      'Confirm repair|Confirmer réparation': confirmRepair,
      'Mark as done|Marquer comme faite': {
        title: 'Mark as done|Marquer comme faite', submitLabel: 'Save|Enregistrer', when: (r) => raw(r).state === 'OPEN', fields: [maybe('Note|Note', 'textarea')],
        async submit({ values: v, row, key, ctx }) { await gov(ctx, path('actions', row?.id ?? '', 'done'), { expectedVersion: raw(row).version, ...(opt(v[0]) ? { note: v[0] } : {}) }, key); return sent(); },
      },
    },
  },
  'w-dir-announce': {
    list: {
      async load(ctx) {
        const [a, d, who] = await Promise.all([govList('announcements'), govList('delegations'), names()]);
        return [
          ...d.map((r): WireRow => ({ id: `delegation:${t(r.delegationId)}`, title: who(r.delegateId) || bi('Acting director|Directeur par intérim', ctx.lang), sub: `${bi('Acting director|Directeur par intérim', ctx.lang)} · ${day(r.startsOn, ctx.lang)} – ${day(r.endsOn, ctx.lang)}`, status: status(DELEGATION, r.state), facts: [['Reason|Motif', t(r.reason)]], raw: r })),
          ...a.map((r): WireRow => ({ id: `announcement:${t(r.announcementId)}`, title: t(r.title), sub: when(r.sentAt, ctx.lang), status: { label: audience(r.audience), tone: 'info' }, facts: [['Message|Message', t(r.body)]], raw: r })),
        ];
      },
      empty: 'No announcement and nobody acting.|Aucune annonce et aucun intérim.',
    },
    actions: {
      'New announcement': {
        note: 'The announcement is kept here for the management. Staff do not receive it on their phones yet: tell them too.|L’annonce est gardée ici pour la direction. Le personnel ne la reçoit pas encore sur son téléphone : prévenez-le aussi.',
        fields: [field('Title|Titre', 'text'), field('Message|Message', 'textarea'), field('To|À', 'select', { o: AUDIENCES })], check: (v) => (v[0].trim().length < 3 || v[1].trim().length < 3 ? ['Write a title and a message.|Écrivez un titre et un message.'] : [...short(v[0], 200), ...short(v[1], 4000)]),
        async submit({ values: v, key, ctx }) { await gov(ctx, 'announcements', { title: v[0], body: v[1], audience: audienceCode(v[2]) }, key); return sent('The announcement is recorded. Staff get no alert: tell them too.|L’annonce est enregistrée. Le personnel ne reçoit pas d’alerte : prévenez-le aussi.'); },
      },
      'Name an acting director': {
        note: 'The hospital’s system does not limit what an acting director may approve yet: name only someone you trust with all of it.|Le système ne limite pas encore ce qu’un intérimaire peut approuver : ne désignez qu’une personne à qui vous confiez tout.',
        fields: [field('Who|Qui', 'select', { options: people }), field('From|Du', 'date'), field('To|Au', 'date'), maybe('Reason|Motif', 'text')], check: (v) => ((iso(v[2]) ?? '') >= (iso(v[1]) ?? '') ? short(v[3], 500) : ['The end is before the start.|La fin précède le début.']),
        async submit({ values: v, key, ctx }) {
          if (v[0] === ctx.userId) refuse(ctx, 'You cannot name yourself.|Vous ne pouvez pas vous désigner vous-même.');
          await gov(ctx, 'delegations', { delegateId: v[0], startsOn: iso(v[1]), endsOn: iso(v[2]), ...(opt(v[3]) ? { reason: v[3] } : {}) }, key); return sent('The acting director is named.|L’intérimaire est désigné.');
        },
      },
    },
    rowActions: {
      'End it now|Mettre fin maintenant': {
        title: 'End it now|Mettre fin maintenant', submitLabel: 'End it now|Mettre fin maintenant', fields: [], when: (r) => raw(r).state === 'ACTIVE',
        async submit({ row, key, ctx }) { await gov(ctx, path('delegations', t(raw(row).delegationId), 'end'), { expectedVersion: raw(row).version }, key); return sent(); },
      },
    },
  },
  'w-dir-account': {
    list: {
      async load(ctx) {
        const [e, who] = await Promise.all([govList('account-entries'), names()]);
        return e.map((r) => ({
          id: t(r.entryId), title: t(r.note), sub: join(money(r.amountMinor, ctx.lang, r.currency), day(r.entryOn, ctx.lang)), status: r.replaced === true ? { label: 'Replaced|Remplacée' as Bi } : status({ WAITING: ['To confirm|À confirmer', 'warn'], CONFIRMED: ['Confirmed|Confirmée', 'ok'], REFUSED: ['Refused|Refusée', 'bad'] }, r.state), tags: r.state === 'WAITING' ? ['Waiting'] : r.state === 'CONFIRMED' ? ['Confirmed'] : [],
          facts: [['Kind|Type', word(ENTRY, r.kind)], ['Recorded by|Enregistrée par', who(r.recordedBy)], ['Confirmed by|Confirmée par', who(r.confirmedBy)]] as [Bi, string][], raw: { ...r, id: t(r.entryId) },
        }));
      },
      empty: 'No entry in the director’s account.|Aucune écriture dans le compte du directeur.',
    },
    actions: {
      'Record an entry': {
        note: 'The receipt is kept on paper or added on the hospital computer.|Le reçu est gardé sur papier ou ajouté sur l’ordinateur de l’hôpital.', fields: [field('What for|Objet', 'text'), field('Kind|Type', 'select', { o: Object.values(ENTRY) }), field('Amount FCFA|Montant FCFA', 'number'), field('Date|Date', 'date')], initial: () => ({ 3: typedDate(hospitalToday()) }),
        check: (v) => [...(v[0].trim().length < 3 ? ['Write what it is for.|Indiquez l’objet.'] : []), ...aboveZero(v[2]), ...short(v[0], 500)],
        async submit({ values: v, key, ctx }) { await gov(ctx, 'account-entries', { kind: Object.keys(ENTRY).find((k) => ENTRY[k].split('|')[0] === v[1]), amountMinor: minor(v[2]), currency: 'XAF', entryOn: iso(v[3]), note: v[0] }, key); return sent(); },
      },
    },
    rowActions: {
      'Confirm|Confirmer': { title: 'Confirm|Confirmer', submitLabel: 'Confirm|Confirmer', fields: [], note: 'The person who recorded the entry cannot confirm it.|La personne qui a enregistré l’écriture ne peut pas la confirmer.', when: (r) => raw(r).state === 'WAITING', async submit({ row, key, ctx }) { await gov(ctx, path('account-entries', raw(row).id, 'confirm'), {}, key); return sent(); } },
    },
  },
};

export const DIRECTOR_HOME: HomeMap = {
  director: (ctx) => counts([
    { label: 'Rosters to publish|Plannings à publier', screen: 'w-dir-staff', tone: 'warn', count: () => total('hr', 'hr/rosters', { status: 'SUBMITTED' }) },
    { label: 'Pay decisions waiting|Décisions de paie en attente', screen: 'w-dir-staff', tone: 'warn', count: async () => (await several(payWaiting(ctx))).filter(forDirector).length },
    { label: 'Repairs to confirm|Réparations à confirmer', screen: 'w-dir-actions', tone: 'info', count: () => total('reliability', 'reliability/incidents', { status: 'MITIGATED' }) },
    { label: 'Actions that are late|Actions en retard', screen: 'w-dir-actions', tone: 'bad', count: async () => (await govList('actions')).filter((r) => r.late === true).length },
    { label: 'Account entries to confirm|Écritures à confirmer', screen: 'w-dir-account', tone: 'warn', count: async () => (await govList('account-entries')).filter((r) => r.state === 'WAITING').length },
  ]),
};
