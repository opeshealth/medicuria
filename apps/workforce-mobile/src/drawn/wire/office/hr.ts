/** Human resources: staff records, leave, rosters, and the staff register pages (services/hr-payroll-core, /api/v1/hr). */
import { ApiError } from '../../../api/client';
import { mx } from '../../../medicuria/gateway';
import type { Bi } from '../../spec';
import type { Ctx, DocData, DocWire, FormWire, HomeMap, Option, OpenWire, ScreenMap, ScreenWire, Wire, WireRow } from '../types';
import { FAILED, carry, unreadIn, unreadRows, withUnread } from '../unread';
import { hospitalToday, isoTime, join, stepKey, typedDate } from '../util';
import {
  aboveZero, amount, bi, counts, day, departmentNames, departmentOptions, every, field, fullName, iso, items, maybe, missing, money, n, once, opt, own, path, payRules, positionOptions, post, raw, refuse, ruleParts, sent, several, short, staffField, status, t, total, when, word, type Rec, type Words,
} from './base';
import { ADJUSTMENT, LEAVE, LEAVING, SHIFT, checkRun, decideFrom, decideRow, isDecision, isWaiting, payWaiting, recordFiling, reviewRoster, waiting } from './decisions';
import { decideHours, recordHours } from './hours';
import { addRecord, moveRecord, readRecords, recordRow, step, valuesOf } from './records';

const STAFF: Words = { ONBOARDING: ['Not started yet|Pas encore en service', 'info'], ACTIVE: ['Active|Actif', 'ok'], SUSPENDED: ['Suspended|Suspendu', 'bad'], TERMINATED: ['Left|Parti'] };
/** Days ahead that count as "soon": the hospital's setting hr_expiry_warning_days. Its installation value stands in while it cannot be read, and the page then says that something may be missing. */
let daysAhead = 90;
const readDaysAhead = async () => {
  const failed: unknown[] = [];
  const v = Number((await mx.get<{ settings?: Rec[] }>('hr', 'hr/facility-settings').catch((e: unknown) => { failed.push(e); return null; }))?.settings?.find((s) => s.key === 'hr_expiry_warning_days')?.value);
  if (Number.isInteger(v) && v > 0) daysAhead = v;
  // Counted beside the list itself (2), so a job that may not read the setting gets no notice.
  return withUnread({ days: daysAhead }, failed, 2);
};

/** A start date the hospital has not confirmed is only a placeholder: it is never shown nor printed. */
const hired = (r: Rec) => (r.hireDateKnown === false ? null : r.hireDate);

/* ------------------------------------------------------------ staff records (administration, human resources, payroll) */
const staffRow = (r: Rec, ctx: Ctx): WireRow => ({
  id: r.id, title: fullName(r), sub: join(t(r.staffNumber), t(r.positionTitle)), status: status(STAFF, r.status),
  facts: [['Staff number|Matricule', t(r.staffNumber)], ['Job|Fonction', t(r.positionTitle)], ['Start date|Date de début', day(hired(r), ctx.lang)]], tags: r.status === 'ACTIVE' ? ['Active'] : [], raw: r,
});
const staffList = {
  load: async (ctx: Ctx) => (await every('hr/staff')).map((r) => staffRow(r, ctx)),
  search: { label: 'Name or staff number|Nom ou matricule' as Bi, min: 2, load: async (ctx: Ctx, q: string) => (await items('hr', 'hr/staff', { q, page: 0, size: 50 })).map((r) => staffRow(r, ctx)) },
  empty: 'No staff record found.|Aucun dossier du personnel.' as Bi,
};
/** A certificate built from the staff record. The director signs the paper; nothing is signed by the phone. */
const certificate: Wire = {
  kind: 'doc',
  async load(ctx, row): Promise<DocData> {
    const r = await mx.get<Rec>('hr', path('hr/staff', raw(row).id)), name = fullName(r), from = day(hired(r), ctx.lang), left = r.status === 'TERMINATED';
    if (!hired(r)) refuse(ctx, 'The start date is not on the staff record, so no certificate can be written.|La date de début manque au dossier : aucune attestation ne peut être établie.');
    const job = t(r.positionTitle) || t((row?.raw as Rec | undefined)?.positionTitle);
    return {
      number: t(r.staffNumber), facts: [['Name|Nom', name], ['Staff number|Matricule', t(r.staffNumber)], ['Job|Fonction', job], ['Start date|Date de début', from], ...(left ? [['Last day|Dernier jour', day(r.terminationDate, ctx.lang)] as [Bi, string]] : [])],
      text: [left ? bi('The hospital certifies that the person named above was employed for the period shown.|L’établissement certifie que la personne nommée ci-dessus a été employée pendant la période indiquée.', ctx.lang)
        : bi('The hospital certifies that the person named above is employed since the date shown.|L’établissement certifie que la personne nommée ci-dessus est employée depuis la date indiquée.', ctx.lang)],
    };
  },
};
/** Earnings and deductions as calculated by payroll. */
const PAY: Record<string, Bi> = { ...Object.fromEntries(Object.entries(ADJUSTMENT).map(([k, v]) => [`ADJ_${k}`, v])), BASIC: 'Base pay|Salaire de base', CNPS: 'CNPS|CNPS', PVID: 'CNPS pension|CNPS pension', IRPP: 'Income tax|Impôt sur le revenu', CAC: 'Council tax|Centimes additionnels', CFC: 'Housing fund|Crédit foncier', RAV: 'Broadcast levy|Redevance audiovisuelle', TDL: 'Local development tax|Taxe de développement local', DEDUCTION: 'Deduction|Retenue' };
/** The newest approved pay runs hold the same figures; they are read when the service has no pay file for this person. */
async function slipFromRuns(staffId: string): Promise<Rec | undefined> {
  const done = (await Promise.all(['APPROVED', 'RECONCILED'].map((state) => items('hr', 'hr/runs', { status: state, size: 6 })))).flat().sort((a, b) => t(b.periodStart).localeCompare(t(a.periodStart)));
  for (const run of done) {
    const line = ((await mx.get<Rec & { lines?: Rec[] }>('hr', path('hr/runs', run.id))).lines ?? []).find((l) => t(l.staffId) === staffId);
    if (line) return { ...line, periodStart: run.periodStart, periodEnd: run.periodEnd, currency: line.currency ?? run.currency };
  }
  return undefined;
}
const payslip: DocWire = {
  kind: 'doc',
  async load(ctx, row): Promise<DocData> {
    const id = raw(row).id;
    const file = await mx.get<{ payslipsShown?: boolean; payslips?: Rec[] | null }>('hr', path('hr/staff', id, 'pay-file')).catch(async (e: unknown) => {
      if (!(e instanceof ApiError && e.status === 404)) throw e;
      const found = await slipFromRuns(id); return { payslipsShown: true, payslips: found ? [found] : [] };
    }), slips = file.payslips;
    if (!slips || file.payslipsShown === false) return refuse(ctx, 'Your job does not include reading payslips.|Votre poste ne permet pas de lire les bulletins de paie.');
    const s = [...slips].sort((a, b) => t(b.periodStart).localeCompare(t(a.periodStart)))[0];
    if (!s) return refuse(ctx, 'No approved payslip exists for this person yet.|Aucun bulletin approuvé n’existe encore pour cette personne.');
    const lines = ((s.breakdown ?? []) as Rec[]).filter((x) => x.kind !== 'EMPLOYER_CONTRIBUTION');
    return {
      facts: [['Name|Nom', row?.title], ['Staff number|Matricule', t(raw(row).staffNumber)], ['Pay month|Mois de paie', `${day(s.periodStart, ctx.lang)} – ${day(s.periodEnd, ctx.lang)}`]],
      lines: lines.map((x) => [own(PAY, x.code), x.kind === 'DEDUCTION' ? '' : money(x.amount, ctx.lang, s.currency), x.kind === 'DEDUCTION' ? money(x.amount, ctx.lang, s.currency) : '']),
      totals: [['Gross|Brut', money(s.gross, ctx.lang, s.currency)], ['Deductions|Retenues', money(s.totalDeductions, ctx.lang, s.currency)], ['Net pay|Net à payer', money(s.net, ctx.lang, s.currency)]],
    };
  },
};

/** The payslip of the person a clock record belongs to. */
export const payslipOfRecord: Wire = {
  kind: 'doc',
  load: (ctx, row) => payslip.load(ctx, row && { ...row, raw: { ...raw(row), id: t(raw(row).staffId) } }),
};
const newStaff: FormWire = {
  note: 'Another authorised person confirms the start of work.|Une autre personne autorisée confirme la prise de service.',
  fields: [
    field('Family name|Nom', 'text'), field('Given names|Prénoms', 'text'), field('Sex|Sexe', 'select', { o: ['Male|Masculin', 'Female|Féminin'] }), field('Job|Fonction', 'select', { options: positionOptions }),
    field('Department|Service', 'select', { options: departmentOptions }), field('Start date|Date de début', 'date'), field('Telephone|Téléphone', 'tel'),
  ],
  async submit({ values: v, key, ctx }) {
    const made = await post(ctx, 'hr', 'hr/staff', { givenName: v[1], familyName: v[0], departmentId: v[4], positionId: v[3], hireDate: iso(v[5]) }, key);
    // The record exists now. A refusal of what follows is said, and the person is not asked to type everything again (it would be recorded twice).
    const left: Bi[] = [];
    const also = async (what: Bi, work: () => Promise<unknown>) => { try { await work(); } catch (e) { if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401) left.push(what); else throw e; } };
    await also('sex|sexe', () => post(ctx, 'hr', path('hr/staff', made.id, 'details'), { expectedVersion: made.version, sex: v[2] === 'Female' ? 'FEMALE' : 'MALE' }, stepKey(key, 1)));
    await also('telephone|téléphone', () => post(ctx, 'hr', path('hr/staff', made.id, 'profile'), contactBody(null, { personalPhone: v[6] }), stepKey(key, 2)));
    if (!left.length) return sent('The staff record is created.|Le dossier du personnel est créé.');
    const say = (l: 'en' | 'fr') => left.map((x) => bi(x, l)).join(', ');
    return sent(`The staff record is created, but this was refused and is not recorded: ${say('en')}. Complete it from the record.|Le dossier est créé, mais ceci a été refusé et n’est pas enregistré : ${say('fr')}. Complétez-le depuis le dossier.`);
  },
};
const CONTACTS = ['preferredName', 'workPhone', 'personalPhone', 'workEmail', 'personalEmail', 'addressLine', 'city', 'region', 'country', 'emergencyName', 'emergencyRelationship', 'emergencyPhone'] as const;
/** The service replaces the whole contact sheet, so everything already there is sent back with the change. */
function contactBody(p: Rec | null, change: Partial<Record<(typeof CONTACTS)[number], string>>) {
  const same = Object.fromEntries(CONTACTS.map((k) => [k, p?.[k] ?? null]));
  return { expectedVersion: p?.version ?? 0, ...same, ...change, languages: p?.languages ?? [], consultationPoints: p?.consultationPoints ?? [] };
}
const contactSheet = async (id: string) => (await mx.get<{ profile?: Rec | null }>('hr', path('hr/staff', id, 'profile'))).profile ?? null;
const updateContacts: FormWire = {
  fields: [maybe('Telephone|Téléphone', 'tel'), field('Address|Adresse', 'text')],
  async initial(_ctx, row) { const p = await contactSheet(raw(row).id); return { 0: t(p?.personalPhone), 1: t(p?.addressLine) }; },
  async submit({ values: v, row, key, ctx }) {
    const id = raw(row).id, p = await once(key, () => contactSheet(id));
    await post(ctx, 'hr', path('hr/staff', id, 'profile'), contactBody(p, { ...(v[0] ? { personalPhone: v[0] } : {}), addressLine: v[1] }), key);
    return sent();
  },
};
const CREDENTIAL: Record<string, Bi> = { LICENCE: 'Licence to practise|Autorisation d’exercer', REGISTRATION: 'Registration|Inscription à l’ordre', CERTIFICATE: 'Certificate|Certificat', QUALIFICATION: 'Qualification|Diplôme', SPECIALITY: 'Speciality|Spécialité' };
const renewCertificate: FormWire = {
  note: 'This renews a certificate already on the record. A new one is added by the staff member, then checked by human resources.|Ceci renouvelle un certificat déjà au dossier. Un nouveau certificat est ajouté par l’agent, puis vérifié par les ressources humaines.',
  fields: [
    field('Name|Nom', 'select', { options: async (ctx, row): Promise<Option[]> => (await items('hr', 'hr/credentials', { staffId: raw(row).id, status: 'VERIFIED', size: 100 })).map((c) => ({ value: c.id, label: join(t(c.title), day(c.expiresOn, ctx.lang)) })) }),
    field('Number on the certificate|Numéro du certificat', 'text'), field('Issued on|Délivré le', 'date'), field('Expiry date|Date d’expiration', 'date'),
  ],
  check: (v) => ((iso(v[3]) ?? '') > (iso(v[2]) ?? '') ? short(v[1], 80) : ['The expiry date must be after the issue date.|La date d’expiration doit suivre la date de délivrance.']),
  async submit({ values: v, key, ctx }) {
    await post(ctx, 'hr', path('hr/credentials', v[0], 'renew'), { number: v[1], issuedOn: iso(v[2]), expiresOn: iso(v[3]) }, key);
    return sent('Recorded. Another person checks it before it counts.|Enregistré. Une autre personne le vérifie avant qu’il compte.');
  },
};
/** Certificates about to expire. The service keeps a renewed one as history, so it is left out once its renewal is verified. */
async function expiring(): Promise<Rec[]> {
  const ahead = await readDaysAhead(), soonest = await every('hr/credentials', { expiringWithinDays: ahead.days }, 2);
  if (!soonest.length) return carry(soonest, ahead);
  const all = await every('hr/credentials', { status: 'VERIFIED' }), same = (r: Rec) => [r.staffId, r.kind, t(r.title).trim().toLowerCase()].map(t).join('|'), last = new Map<string, string>();
  for (const r of all) if (t(r.expiresOn) > (last.get(same(r)) ?? '')) last.set(same(r), t(r.expiresOn));
  return carry(soonest.filter((r) => (last.get(same(r)) ?? '') <= t(r.expiresOn)), ahead);
}
const LEAVING_CODE: Record<string, string> = { Resignation: 'RESIGNATION', 'End of contract': 'END_OF_CONTRACT', Dismissal: 'DISMISSAL', Retirement: 'RETIREMENT', Death: 'DEATH' };
const startLeaving = (ctx: Ctx, id: string, kind: string, reason: string, last: string, key: string) =>
  post(ctx, 'hr', path('hr/staff', id, 'leaving'), { kind: LEAVING_CODE[kind], reason, lastDay: iso(last), urgent: false }, key);
const EXPLAIN = field('Explanation|Précisions', 'textarea', { hint: 'At least five letters|Cinq lettres au moins' });
const longEnough = (v: string): Bi[] => (v.trim().length >= 5 ? short(v) : ['Write a few words of explanation (at least five letters).|Donnez quelques mots de précision (cinq lettres au moins).']);
const endEmployment: FormWire = {
  note: 'Another authorised person approves it before the employment ends.|Une autre personne autorisée l’approuve avant la fin de l’emploi.',
  fields: [field('Last working day|Dernier jour de travail', 'date'), field('Reason|Motif', 'select', { o: ['Resignation|Démission', 'End of contract|Fin de contrat', 'Dismissal|Licenciement', 'Retirement|Retraite', 'Death|Décès'] }), EXPLAIN],
  check: (v) => longEnough(v[2]),
  async submit({ values: v, row, key, ctx }) { await startLeaving(ctx, raw(row).id, v[1], v[2], v[0], key); return sent('The exit is recorded and waits for approval.|Le départ est enregistré et attend l’approbation.'); },
};
/** A new person counts in the rosters and in the pay only from the day this change is approved. */
const startWork: FormWire & { when: (row: WireRow) => boolean } = {
  title: 'Start work|Prise de service', submitLabel: 'Save|Enregistrer', note: 'Another authorised person approves it.|Une autre personne autorisée l’approuve.', when: (row) => raw(row).status === 'ONBOARDING',
  fields: [field('Start date|Date de début', 'date'), field('Reason|Motif', 'text')], initial: () => ({ 0: typedDate(hospitalToday()) }), check: (v) => short(v[1]),
  async submit({ values: v, row, key, ctx }) {
    await post(ctx, 'hr', path('hr/staff', raw(row).id, 'changes'), { expectedVersion: raw(row).version, kind: 'ACTIVATE', effectiveDate: iso(v[0]), reason: v[1] }, key);
    return sent('Recorded. Another person approves it.|Enregistré. Une autre personne l’approuve.');
  },
};
const register: Wire = {
  kind: 'doc',
  async load(ctx) {
    const [staff, dep] = await Promise.all([every('hr/staff'), departmentsByCode()]);
    return { facts: [['Staff listed|Agents listés', staff.length]], lines: staff.map((r) => [t(r.staffNumber), fullName(r), t(r.positionTitle), dep.get(t(r.departmentCode)) ?? '']), text: staff.length >= 500 ? [bi('Only the first 500 are listed.|Seuls les 500 premiers sont listés.', ctx.lang)] : [] };
  },
};
const departmentsByCode = async () => new Map(((await mx.get<{ departments?: Rec[] }>('hr', 'hr/organisation')).departments ?? []).map((d) => [t(d.code), t(d.name)]));
const licences: Wire = {
  kind: 'doc',
  async load(ctx) { const c = await every('hr/credentials', { kind: 'LICENCE' }); return { lines: c.map((r) => [fullName(r), join(t(r.title), t(r.number)), day(r.expiresOn, ctx.lang)]) }; },
};
const staffPage = (rowActions: ScreenWire['rowActions'], actions?: ScreenWire['actions']): ScreenWire => ({ list: staffList, rowActions: { 'Print work certificate': certificate, ...rowActions }, ...(actions ? { actions } : {}) });
const employed = (row: WireRow) => raw(row).status !== 'TERMINATED';

/* ------------------------------------------------------------ leave */
const LEAVE_STATE: Words = { SUBMITTED: ['Waiting for a decision|En attente de décision', 'warn'], APPROVED: ['Approved|Approuvé', 'ok'], REJECTED: ['Refused|Refusé', 'bad'], CANCELLED: ['Cancelled|Annulé'] };
const leaveRow = (r: Rec, ctx: Ctx): WireRow => ({
  id: r.id, title: fullName(r), sub: join(bi(own(LEAVE, r.leaveType), ctx.lang), `${day(r.fromDate, ctx.lang)} – ${day(r.toDate, ctx.lang)}`), status: status(LEAVE_STATE, r.status),
  facts: [['Days|Jours', t(r.days)], ['Pay|Paie', r.paid ? 'Paid|Payé' : 'Unpaid|Non payé'], ['Staff number|Matricule', t(r.staffNumber)], ['Note|Note', t(r.decisionNote)]], raw: r,
});
const submitted = (row: WireRow) => raw(row).status === 'SUBMITTED';
const decideLeave = (approve: boolean) => async ({ values, row, key, ctx }: Parameters<FormWire['submit']>[0]) => {
  const r = raw(row), note = approve ? `${bi('Covered by|Remplacé par', ctx.lang)}: ${values[0]}` : values[0];
  await post(ctx, 'hr', path('hr/leave-requests', r.id, 'decision'), { expectedVersion: r.version, approve, note }, key);
  return sent(approve ? 'Leave approved.|Congé approuvé.' : 'Leave refused.|Congé refusé.');
};
const leavePaper: Wire = {
  kind: 'doc',
  load: async (ctx, row) => { const r = raw(row); return { facts: [['Name|Nom', row?.title], ['Staff number|Matricule', t(r.staffNumber)], ['Leave|Congé', own(LEAVE, r.leaveType)], ['From|Du', day(r.fromDate, ctx.lang)], ['To|Au', day(r.toDate, ctx.lang)], ['Days|Jours', t(r.days)], ['Decision|Décision', row?.status?.label], ['Note|Note', t(r.decisionNote)]] }; },
};

/* ------------------------------------------------------------ rosters */
const ROSTER: Words = { DRAFT: ['Being prepared|En préparation', 'info'], SUBMITTED: ['Waiting for review|En attente de validation', 'warn'], PUBLISHED: ['Published|Publié', 'ok'], SUPERSEDED: ['Replaced|Remplacé'], REJECTED: ['Sent back|Renvoyé', 'bad'] };
const rosterRow = (r: Rec, ctx: Ctx): WireRow => ({
  id: r.id, title: t(r.departmentName) || bi('Roster|Planning', ctx.lang), sub: `${day(r.periodStart, ctx.lang)} – ${day(r.periodEnd, ctx.lang)}`, status: status(ROSTER, r.status), facts: [['Revision|Version', t(r.revision)], ['Note|Note', t(r.reviewNote)]], raw: r,
});
const shiftOptions = async (ctx: Ctx): Promise<Option[]> => (await mx.get<Rec[]>('hr', 'hr/shift-templates')).filter((s) => !s.status || s.status === 'ACTIVE').map((s) => ({ value: s.id, label: join(bi(own(SHIFT, s.code), ctx.lang), t(s.startTime).slice(0, 5)) }));
/** A roster covers at most 62 days after its first one (the service's own limit). */
const newRoster: FormWire = {
  title: 'New timetable|Nouveau planning', submitLabel: 'Save|Enregistrer', note: 'Fill the shifts next, then send it for review.|Remplissez ensuite les gardes, puis envoyez-le pour validation.',
  fields: [field('Department|Service', 'select', { options: departmentOptions }), field('From|Du', 'date'), field('To|Au', 'date')],
  check: (v) => { const a = iso(v[1]), b = iso(v[2]), days = a && b ? (Date.parse(b) - Date.parse(a)) / 86400000 : 0; return days < 0 ? ['The end is before the start.|La fin précède le début.'] : days > 62 ? ['A timetable covers two months at most.|Un planning couvre deux mois au plus.'] : []; },
  async submit({ values: v, key, ctx }) { await post(ctx, 'hr', 'hr/rosters', { departmentId: v[0], periodStart: iso(v[1]), periodEnd: iso(v[2]) }, key); return sent('The timetable is open. Fill its shifts.|Le planning est ouvert. Remplissez ses gardes.'); },
};
const newShift: FormWire = {
  title: 'New shift|Nouvelle garde', submitLabel: 'Save|Enregistrer', note: 'A kind of shift is recorded once, then used in every timetable.|Un type de garde s’enregistre une fois, puis sert dans tous les plannings.',
  fields: [field('Shift|Garde', 'select', { o: Object.values(SHIFT) }), field('Starts at|Commence à', 'time'), field('Hours|Heures', 'number')],
  check: (v) => { const h = Number(amount(v[2]) ?? 0); return h >= 0.5 && h <= 16 ? [] : ['A shift lasts from half an hour to 16 hours.|Une garde dure d’une demi-heure à 16 heures.']; },
  async submit({ values: v, key, ctx }) { await post(ctx, 'hr', 'hr/shift-templates', { code: codeOf(SHIFT, v[0]), startTime: isoTime(v[1]), durationMinutes: Math.round(Number(amount(v[2])) * 60) }, key); return sent(); },
};
const codeOf = (words: Record<string, Bi>, chosen: string) => Object.keys(words).find((k) => words[k].split('|')[0] === chosen);
const inState = (...x: string[]) => (row: WireRow) => x.includes(t(raw(row).status));
export const rosterPaper: Wire = {
  kind: 'doc',
  async load(ctx, row) {
    const r = await mx.get<Rec & { shifts?: Rec[] }>('hr', path('hr/rosters', raw(row).id));
    return {
      facts: [['Department|Service', row?.title], ['Period|Période', `${day(r.periodStart, ctx.lang)} – ${day(r.periodEnd, ctx.lang)}`], ['State|État', row?.status?.label]], head: ['Staff|Agent', 'Shift|Garde', 'From|De', 'To|À'],
      lines: (r.shifts ?? []).map((s) => [t(s.familyName) || t(s.staffNumber), own(SHIFT, s.templateCode), when(s.startsAt, ctx.lang), when(s.endsAt, ctx.lang)]),
    };
  },
};

/* ------------------------------------------------------------ registers: recruitment, training, conduct, safety */
const ends = (r: Rec) => t(r.effectiveTo);
const soon = () => { const d = new Date(`${hospitalToday()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + daysAhead); return d.toISOString().slice(0, 10); };
const CONTRACT: Words = { DRAFT: ['Waiting for approval|En attente d’approbation', 'warn'], ACTIVE: ['Active|Actif', 'ok'], SUPERSEDED: ['Replaced|Remplacé'], ENDED: ['Ended|Terminé'], REJECTED: ['Refused|Refusé', 'bad'] };
const contractRow = (r: Rec, ctx: Ctx): WireRow => ({
  id: `contract:${r.id}`, title: fullName(r), sub: join(bi('Contract|Contrat', ctx.lang), `${day(r.effectiveFrom, ctx.lang)} – ${day(r.effectiveTo, ctx.lang) || bi('no end date|sans terme', ctx.lang)}`), status: status(CONTRACT, r.status),
  facts: [['Paid|Payé', word({ MONTHLY: 'By the month|Au mois', HOURLY: 'By the hour|À l’heure' }, r.payBasis)], ['Base pay|Salaire de base', money(r.baseAmount, ctx.lang, r.currency)]],
  tags: r.status === 'ACTIVE' && ends(r) && ends(r) <= soon() ? ['Ending soon'] : [], raw: { ...r, what: 'contract' },
});
const isContract = (state: string) => (row: WireRow) => raw(row).what === 'contract' && raw(row).status === state;
/** The clearance steps of a leaving, as the service names them (LeavingSettings.STEPS). */
const CLEARANCE: Record<string, Bi> = {
  TASKS: 'Tasks handed over|Tâches transmises', ROSTER: 'Taken off the rosters|Retiré des plannings', HEAD_ROLE: 'Head of department replaced|Chef de service remplacé', CLINICAL_WORK: 'Clinical work handed over|Soins en cours transmis',
  FINAL_PAY: 'Final pay settled|Solde payé', EQUIPMENT: 'Equipment returned|Matériel rendu', DOCUMENTS: 'Documents given|Documents remis',
};
const OUTCOME: Record<string, string> = { Confirm: 'CONFIRM', Extend: 'EXTEND', End: 'END' };
const probations = async () => (await readRecords('probation')).filter((r) => ['ONGOING', 'EVALUATED'].includes(t(r.status)));

/** `title` names the field that names the line; a page with two kinds of lines chooses it by line. */
const page = (kinds: string, title: string | null | ((r: Rec) => string), sub: string[], empty: Bi, more: Omit<ScreenWire, 'list'> & { tag?: (r: Rec) => string[] }): ScreenWire => {
  const { tag, ...rest } = more;
  return { list: { load: async (ctx) => (await readRecords(kinds)).map((r) => { const name = typeof title === 'function' ? title(r) : title; return recordRow(r, ctx, name, sub.filter((f) => f !== name), tag?.(r)); }), empty }, ...rest };
};
const today = () => typedDate(hospitalToday());

export const PAYSLIPS: OpenWire = { kind: 'open', href: () => '/(staff)/desk/w-staff-records' };

export const HR_SCREENS: ScreenMap = {
  'admin:w-staff-records': staffPage({}),
  'payroll:w-staff-records': staffPage({ Payslip: payslip }),
  'hr:w-staff-records': staffPage({
    'Start work|Prise de service': startWork,
    'Employment certificate': certificate, 'Update contact details': { ...updateContacts, when: employed }, 'Record a certificate': { ...renewCertificate, when: employed },
    'End employment': { ...endEmployment, when: (r) => ['ACTIVE', 'SUSPENDED'].includes(t(raw(r).status)) },
  }, { 'New staff member': newStaff, 'Print staff register': register, 'Print licence register': licences }),

  'w-leave-requests': {
    list: {
      load: async (ctx) => (await Promise.all([items('hr', 'hr/leave-requests', { status: 'SUBMITTED', size: 100 }), items('hr', 'hr/leave-requests', { status: 'APPROVED', size: 25 })])).flat().map((r) => leaveRow(r, ctx)),
      empty: 'No leave request is waiting.|Aucune demande de congé en attente.',
    },
    rowActions: {
      'Leave approval': { ...leavePaper, when: (r) => raw(r).status === 'APPROVED' },
      Approve: { fields: [field('Who covers|Qui remplace', 'text')], check: (v) => short(v[0], 280), submit: decideLeave(true), when: submitted }, Refuse: { fields: [field('Why|Pourquoi', 'textarea')], check: (v) => short(v[0]), submit: decideLeave(false), when: submitted },
    },
  },
  'w-rosters': {
    list: { load: async (ctx) => (await items('hr', 'hr/rosters', { size: 50 })).map((r) => rosterRow(r, ctx)), empty: 'No roster has been prepared.|Aucun planning n’a été préparé.' },
    actions: { 'New timetable|Nouveau planning': newRoster, 'New shift|Nouvelle garde': newShift },
    rowActions: {
      'Duty roster': rosterPaper,
      'Fill a shift': {
        when: inState('DRAFT'), fields: [staffField(), field('Date|Date', 'date'), field('Shift|Garde', 'select', { options: shiftOptions }), maybe('This is overtime|Ce sont des heures supplémentaires', 'checkbox')],
        async submit({ values: v, row, key, ctx }) { await post(ctx, 'hr', path('hr/rosters', raw(row).id, 'shifts'), { templateId: v[2], staffId: v[0], date: iso(v[1]), overtime: v[3] === 'yes' }, key); return sent('The shift is filled.|La garde est pourvue.'); },
      },
      'Remove a shift|Retirer une garde': {
        when: inState('DRAFT'), title: 'Remove a shift|Retirer une garde', submitLabel: 'Save|Enregistrer',
        fields: [field('Shift|Garde', 'select', { options: async (ctx, row) => ((await mx.get<Rec & { shifts?: Rec[] }>('hr', path('hr/rosters', raw(row).id))).shifts ?? []).map((s) => ({ value: s.id, label: join(t(s.familyName) || t(s.staffNumber) || bi('Nobody yet|Personne encore', ctx.lang), bi(own(SHIFT, s.templateCode), ctx.lang), when(s.startsAt, ctx.lang)) })) })],
        async submit({ values: v, key, ctx }) { await post(ctx, 'hr', path('hr/shifts', v[0], 'remove'), undefined, key); return sent('The shift is removed.|La garde est retirée.'); },
      },
      'Correct roster|Corriger le planning': {
        when: inState('REJECTED', 'PUBLISHED'), title: 'Correct roster|Corriger le planning', submitLabel: 'Open a copy|Ouvrir une copie', fields: [], note: 'A copy opens with the same shifts. The published roster stays in force until the copy is published.|Une copie s’ouvre avec les mêmes gardes. Le planning publié reste valable jusqu’à la publication de la copie.',
        async submit({ row, key, ctx }) { await post(ctx, 'hr', path('hr/rosters', raw(row).id, 'revise'), { expectedVersion: raw(row).version }, key); return sent(); },
      },
      'Send for review|Envoyer pour validation': {
        when: inState('DRAFT'), title: 'Send for review|Envoyer pour validation', submitLabel: 'Send for review|Envoyer pour validation', fields: [], note: 'Another person reviews the roster, then publishes it.|Une autre personne valide le planning, puis le publie.',
        async submit({ row, key, ctx }) { await post(ctx, 'hr', path('hr/rosters', raw(row).id, 'submit'), { expectedVersion: raw(row).version }, key); return sent(); },
      },
      'Publish roster': {
        when: inState('SUBMITTED'), fields: [field('Note|Note', 'textarea')], check: (v) => short(v[0]),
        async submit({ values: v, row, key, ctx }) { await reviewRoster(ctx, raw(row), true, v[0], key); return sent('The roster is published.|Le planning est publié.'); },
      },
      'Send back|Renvoyer': {
        when: inState('SUBMITTED'), title: 'Send back|Renvoyer', submitLabel: 'Send back|Renvoyer', fields: [field('What to change|À modifier', 'textarea')], check: (v) => short(v[0]),
        async submit({ values: v, row, key, ctx }) { await reviewRoster(ctx, raw(row), false, v[0], key); return sent('Sent back to be corrected.|Renvoyé pour correction.'); },
      },
    },
  },
  'w-expiring-certificates': {
    list: {
      load: async (ctx) => { const soonest = await expiring(); return [...unreadRows(soonest, ctx.lang), ...soonest.map((r): WireRow => ({
        id: r.id, title: fullName(r), sub: join(t(r.title), bi(word(CREDENTIAL, r.kind), ctx.lang)), status: { label: `${bi('Expires|Expire le', ctx.lang)} ${day(r.expiresOn, ctx.lang)}`, tone: t(r.expiresOn) < hospitalToday() ? 'bad' as const : 'warn' as const },
        facts: [['Number|Numéro', t(r.number)], ['Issued by|Délivré par', t(r.issuer)], ['Staff number|Matricule', t(r.staffNumber)]], raw: r,
      }))]; },
      empty: 'No certificate expires soon.|Aucun certificat n’expire bientôt.',
    },
    rowActions: { 'Send reminder': missing('The hospital’s system cannot send this reminder to the person from a phone yet.|Le système de l’hôpital ne peut pas encore envoyer ce rappel depuis un téléphone.') },
  },
  'w-hr-inbox': {
    list: { load: (ctx) => inbox(ctx), empty: 'Nothing is waiting for a decision.|Rien n’attend de décision.' },
    actions: { 'Approve or refuse': decideFrom(async (ctx) => (await inbox(ctx)).filter(isDecision)) }, rowActions: { 'Approve or refuse|Approuver ou refuser': { ...decideRow(), when: isDecision }, 'Record the filing|Enregistrer le dépôt': { ...recordFiling, when: isWaiting('declaration') }, 'Mark as checked|Marquer comme contrôlée': { ...checkRun, when: isWaiting('run') }, 'Duty roster|Planning de garde': { ...rosterPaper, when: isWaiting('roster') } },
  },
  'w-hr-recruit': page('vacancies,applications', (r) => (r.kind === 'vacancies' ? 'job' : 'name'), ['job', 'dept', 'name'], 'No vacancy and no application.|Aucun poste à pourvoir et aucune candidature.', {
    tag: (r) => (r.kind === 'vacancies' && r.status === 'OPEN' ? ['Open'] : r.status === 'INTERVIEW' ? ['Interview'] : []),
    actions: {
      'New vacancy': {
        fields: [field('Job|Fonction', 'text'), field('Department|Service', 'select', { options: departmentNames }), field('Posts|Postes', 'number'), field('Closing date|Date limite', 'date'), field('Contract|Contrat', 'select', { o: ['Permanent|Durée indéterminée', 'Fixed term|Durée déterminée', 'Locum|Vacataire'] }), field('Description|Description', 'textarea')],
        check: (v) => aboveZero(v[2]),
        async submit({ values: v, key, ctx }) {
          await addRecord(ctx, 'vacancies', null, { job: v[0], dept: v[1], count: amount(v[2]), closes: iso(v[3]), contract: { Permanent: 'CDI', 'Fixed term': 'CDD', Locum: 'LOC' }[v[4]], reason: v[5] }, key);
          return sent('Recorded. Another person approves it before it opens.|Enregistré. Une autre personne l’approuve avant l’ouverture.');
        },
      },
      'Record an application': {
        note: 'The CV is kept on paper or added on the hospital computer.|Le CV est gardé sur papier ou ajouté sur l’ordinateur de l’hôpital.',
        fields: [field('Name|Nom', 'text'), field('Sex|Sexe', 'select', { o: ['Female|Féminin', 'Male|Masculin'] }), field('Job|Fonction', 'text'), field('Telephone|Téléphone', 'tel'), field('Received on|Reçue le', 'date')], initial: () => ({ 4: today() }),
        async submit({ values: v, key, ctx }) { await addRecord(ctx, 'applications', null, { name: v[0], sex: v[1] === 'Female' ? 'F' : 'M', job: v[2], phone: v[3], received: iso(v[4]) }, key); return sent(); },
      },
    },
    rowActions: {
      'Approve|Approuver': step('Approve|Approuver', 'approve', { vacancies: ['SUBMITTED'] }), 'Shortlist|Présélectionner': step('Shortlist|Présélectionner', 'short', { applications: ['RECEIVED'] }),
      'Call for interview|Convoquer en entretien': step('Call for interview|Convoquer en entretien', 'interview', { applications: ['SHORTLIST'] }), 'Make an offer|Faire une offre': step('Make an offer|Faire une offre', 'offer', { applications: ['INTERVIEW'] }),
      'Hired|Recruté': step('Hired|Recruté', 'hire', { applications: ['OFFER'] }), 'Close the vacancy|Clore le poste': step('Close the vacancy|Clore le poste', 'close', { vacancies: ['OPEN'] }),
      'Refuse|Refuser': step('Refuse|Refuser', 'reject', { vacancies: ['SUBMITTED'], applications: ['RECEIVED', 'SHORTLIST', 'INTERVIEW', 'OFFER'] }, { need: true }),
    },
  }),
  'w-hr-contracts': {
    list: {
      load: async (ctx) => { const ahead = await readDaysAhead(); return [...unreadRows(ahead, ctx.lang), ...await several([
        items('hr', 'hr/contracts', { status: 'DRAFT', size: 50 }).then((x) => x.map((r) => contractRow(r, ctx))), items('hr', 'hr/contracts', { status: 'ACTIVE', size: 100 }).then((x) => x.map((r) => contractRow(r, ctx))),
        probations().then((x) => x.map((r) => recordRow(r, ctx, null, ['due'], ['Probation']))),
      ])]; },
      empty: 'No contract is recorded.|Aucun contrat enregistré.',
    },
    actions: {
      'New contract': {
        note: 'Another person approves it before it counts.|Une autre personne l’approuve avant qu’il compte.',
        fields: [
          field('Staff member|Agent', 'select', { options: async () => (await every('hr/staff')).filter((r) => r.status !== 'TERMINATED').map((r) => ({ value: r.id, label: join(fullName(r), t(r.staffNumber), t(r.positionTitle)) })) }), field('Job|Fonction', 'select', { options: positionOptions }),
          field('Pay rules|Règles de paie', 'select', { options: payRules }), field('Paid|Payé', 'select', { o: ['By the month|Au mois', 'By the hour|À l’heure'] }), field('Base pay FCFA|Salaire de base FCFA', 'number'), field('From|Du', 'date'), maybe('Until|Jusqu’au', 'date', { hint: 'Leave empty for a permanent contract|Laissez vide pour une durée indéterminée' }),
        ],
        check: (v) => [...aboveZero(v[4]), ...(v[6] && (iso(v[6]) ?? '') < (iso(v[5]) ?? '') ? ['The end is before the start.|La fin précède le début.' as Bi] : [])],
        async submit({ values: v, key, ctx }) {
          await post(ctx, 'hr', path('hr/staff', v[0], 'contracts'), { ...ruleParts(v[2]), payBasis: v[3] === 'By the hour' ? 'HOURLY' : 'MONTHLY', baseAmount: amount(v[4]), positionId: v[1], effectiveFrom: iso(v[5]), ...(v[6] ? { effectiveTo: iso(v[6]) } : {}) }, key);
          return sent('Recorded. Another person approves the contract.|Enregistré. Une autre personne approuve le contrat.');
        },
      },
      'Probation review': {
        fields: [field('Staff member|Agent', 'select', { options: async (ctx) => (await probations()).map((r) => ({ value: [r.id, r.version, r.status].join(':'), label: join(fullName(r), day(valuesOf(r).due, ctx.lang)) })) }), field('Outcome|Résultat', 'select', { o: ['Confirm|Confirmer', 'Extend|Prolonger', 'End|Mettre fin'] }), field('Comment|Commentaire', 'textarea')],
        async submit({ values: v, key, ctx }) {
          const [id, ver, state] = v[0].split(':'); let version = Number(ver);
          // The register asks for the evaluation first, then the decision.
          if (state === 'ONGOING') version = (await moveRecord(ctx, { id, version }, 'evaluate', key, undefined, { evaluation: v[2] })).version ?? version + 1;
          await moveRecord(ctx, { id, version }, 'decide', stepKey(key, 1), v[2].slice(0, 300), { outcome: OUTCOME[v[1]] });
          return sent('The review is recorded.|La décision est enregistrée.');
        },
      },
    },
    rowActions: {
      'Approve or refuse|Approuver ou refuser': { ...decideRow('contract'), when: isContract('DRAFT') },
      'Renew the contract|Renouveler le contrat': {
        title: 'Renew the contract|Renouveler le contrat', submitLabel: 'Save|Enregistrer', note: 'Another person approves it, on the day the new dates start: approved earlier, the person is left out of the pay until then.|Une autre personne l’approuve, le jour où les nouvelles dates commencent : approuvé plus tôt, l’agent est absent de la paie jusque-là.', when: (r) => isContract('ACTIVE')(r) && !!raw(r).effectiveTo,
        fields: [field('New end date|Nouvelle date de fin', 'date'), field('Base pay FCFA|Salaire de base FCFA', 'number')], initial: (_c, r) => ({ 1: t(n(raw(r).baseAmount) ?? '') }), check: (v) => aboveZero(v[1]),
        async submit({ values: v, row, key, ctx }) { await post(ctx, 'hr', path('hr/contracts', raw(row).id, 'renew'), { effectiveTo: iso(v[0]), baseAmount: amount(v[1]) }, key); return sent(); },
      },
    },
  },
  'w-hr-time': {
    list: {
      load: (ctx) => several([
        readRecords('oncall').then((x) => x.map((r) => recordRow(r, ctx, null, ['date', 'hours', 'dept']))),
        clockRecords(ctx).catch((e: unknown) => { if (e instanceof ApiError && e.status === 403) return [hoursNotShown(ctx)]; throw e; }),
      ]),
      empty: 'No on-call and no attendance today.|Ni astreinte ni pointage aujourd’hui.',
    },
    actions: {
      'Record attendance|Saisir un pointage': recordHours,
      'Plan on-call': {
        fields: [staffField(), field('Date|Date', 'date'), field('From|De', 'time'), field('To|À', 'time'), field('Department|Service', 'select', { options: departmentNames }), field('Telephone to call|Téléphone à appeler', 'tel')],
        async submit({ values: v, key, ctx }) { await addRecord(ctx, 'oncall', v[0], { date: iso(v[1]), hours: `${isoTime(v[2])} – ${isoTime(v[3])}`, dept: v[4], phone: v[5] }, key); return sent('The on-call duty is planned.|L’astreinte est planifiée.'); },
      },
    },
    rowActions: {
      'Accept or correct|Accepter ou corriger': decideHours,
      'Confirm|Confirmer': step('Confirm|Confirmer', 'confirm', { oncall: ['PLANNED'] }), 'Mark as done|Marquer comme fait': step('Mark as done|Marquer comme fait', 'done', { oncall: ['CONFIRMED'] }), 'Cancel|Annuler': step('Cancel|Annuler', 'cancel', { oncall: ['PLANNED', 'CONFIRMED'] }, { need: true }),
    },
  },
  'w-hr-leave': {
    list: {
      load: (ctx) => items('hr', 'hr/staff', { status: 'ACTIVE', size: 12 }).then((x) => balances(x, ctx)), empty: 'No staff record found.|Aucun dossier du personnel.',
      search: { label: 'Name or staff number|Nom ou matricule', min: 2, load: (ctx, q) => items('hr', 'hr/staff', { q, status: 'ACTIVE', size: 12 }).then((x) => balances(x, ctx)) },
    },
    actions: {
      'Adjust a balance': missing('The hospital’s system counts leave days from the leave taken; a balance cannot be changed by hand yet.|Le système calcule les jours à partir des congés pris ; un solde ne peut pas encore être modifié à la main.'),
      'New leave type|Type de congé': {
        title: 'New leave type|Type de congé', submitLabel: 'Save|Enregistrer', note: 'Staff can ask only for the types recorded here. A paid type earns the days a year set by the hospital.|Le personnel ne peut demander que les types enregistrés ici. Un type payé acquiert les jours par an fixés par l’établissement.',
        fields: [field('Leave|Congé', 'select', { o: Object.values(LEAVE) }), field('Paid|Payé', 'select', { o: ['Yes|Oui', 'No|Non'] }), field('Most days a person can hold|Nombre maximal de jours cumulés', 'number')], check: (v) => aboveZero(v[2]),
        async submit({ values: v, key, ctx }) { await post(ctx, 'hr', 'hr/leave-types', { code: codeOf(LEAVE, v[0]), paid: v[1] === 'Yes', ...(v[1] === 'Yes' ? {} : { accrualPerMonth: '0' }), maxBalance: amount(v[2]) }, key); return sent(); },
      },
      'Print leave register': { kind: 'doc', async load(ctx) { return { lines: (await every('hr/leave-requests', { status: 'APPROVED' })).map((r) => [fullName(r), day(r.fromDate, ctx.lang), day(r.toDate, ctx.lang), t(r.days)]) }; } },
    },
  },
  'w-hr-training': page('training,mandatory', null, ['course', 'date', 'due'], 'No training is recorded.|Aucune formation enregistrée.', {
    actions: {
      'Record training': {
        note: 'The certificate itself is added on the hospital computer.|Le certificat lui-même s’ajoute sur l’ordinateur de l’hôpital.',
        fields: [staffField(), field('Course|Formation', 'text'), field('Kind|Type', 'select', { o: ['Mandatory|Obligatoire', 'Professional development|Formation continue'] }), field('Date|Date', 'date'), maybe('Valid until|Valable jusqu’au', 'date')],
        async submit({ values: v, key, ctx }) { await addRecord(ctx, 'training', v[0], { course: v[1], kind: v[2] === 'Mandatory' ? 'MAND' : 'CPD', date: iso(v[3]), valid: iso(v[4]) }, key); return sent(); },
      },
    },
    rowActions: {
      'Approve|Approuver': step('Approve|Approuver', 'approve', { training: ['SUBMITTED'] }), 'Refuse|Refuser': step('Refuse|Refuser', 'reject', { training: ['SUBMITTED'] }, { need: true }),
      'Mark as done|Marquer comme faite': step('Mark as done|Marquer comme faite', 'done', { training: ['PLANNED'] }), 'Did not attend|Absent': step('Did not attend|Absent', 'missed', { training: ['PLANNED'] }),
      'Course passed|Formation validée': step('Course passed|Formation validée', 'done', { mandatory: ['DUE', 'EXPIRED'] }, { extra: field('Valid until|Valable jusqu’au', 'date'), name: 'valid', read: (v) => iso(v) ?? '' }),
    },
  }),
  'w-hr-conduct': page('discipline,grievances', null, ['nature', 'subject', 'date'], 'Nothing is recorded.|Rien n’est enregistré.', {
    actions: {
      'Disciplinary step': {
        fields: [staffField(), field('Step|Mesure', 'select', { o: ['Request for explanation|Demande d’explication', 'Warning|Avertissement', 'Suspension|Mise à pied'] }), field('About|Objet', 'select', { o: ['Lateness|Retards', 'Absence|Absence', 'Conduct|Conduite', 'Procedure not followed|Procédure non suivie'] }), field('Date of the facts|Date des faits', 'date'), field('Facts|Faits', 'textarea'), maybe('Answer by|Répondre avant le', 'date')],
        async submit({ values: v, key, ctx }) {
          const facts = v[5] ? `${v[4]}\n${bi('Answer by|Répondre avant le', ctx.lang)}: ${v[5]}` : v[4];
          await addRecord(ctx, 'discipline', v[0], { date: iso(v[3]), nature: { Lateness: 'LATE', Absence: 'ABS', Conduct: 'CONDUCT', 'Procedure not followed': 'PROC' }[v[2]], facts, sanction: { Warning: 'WARN', Suspension: 'SUSP' }[v[1]] }, key);
          return sent('Recorded. Another person takes the decision.|Enregistré. Une autre personne prend la décision.');
        },
      },
      'Record a grievance': {
        fields: [staffField(), field('Subject|Objet', 'text'), field('About|Domaine', 'select', { o: ['Pay|Paie', 'Roster|Planning', 'Working conditions|Conditions de travail', 'Relations at work|Relations au travail'] }), field('What happened|Ce qui s’est passé', 'textarea')],
        async submit({ values: v, key, ctx }) { await addRecord(ctx, 'grievances', v[0], { subject: v[1], category: { Pay: 'PAY', Roster: 'ROSTER', 'Working conditions': 'CONDITIONS', 'Relations at work': 'RELATIONS' }[v[2]], details: v[3] }, key); return sent(); },
      },
    },
    rowActions: {
      'Explanation received|Explication reçue': step('Explanation received|Explication reçue', 'reply', { discipline: ['QUERY'] }, { need: true }), 'Call a hearing|Convoquer une audition': step('Call a hearing|Convoquer une audition', 'hearing', { discipline: ['QUERY', 'REPLIED'] }),
      'Decide|Décider': step('Decide|Décider', 'decide', { discipline: ['REPLIED', 'HEARING'] }, { need: true }), 'Take in charge|Prendre en charge': step('Take in charge|Prendre en charge', 'take', { grievances: ['NEW'] }),
      'Answer|Répondre': step('Answer|Répondre', 'answer', { grievances: ['REVIEW', 'ESCALATED'] }, { need: true }), 'Pass on to management|Transmettre à la direction': step('Pass on to management|Transmettre à la direction', 'escalate', { grievances: ['REVIEW', 'ANSWERED'] }, { need: true }),
      'Close|Clore': step('Close|Clore', 'close', { discipline: ['DECIDED', 'APPEAL'], grievances: ['ANSWERED'] }),
    },
  }),
  'w-hr-safety': {
    list: { load: (ctx) => several([readRecords('accidents').then((x) => x.map((r) => recordRow(r, ctx, null, ['date', 'place']))), readRecords('medical').then((x) => x.map((r) => recordRow(r, ctx, null, ['kind', 'due'])))]), empty: 'No accident and no visit is recorded.|Aucun accident et aucune visite enregistrés.' },
    actions: {
      'Record a work accident': {
        note: 'The declaration to CNPS is marked by another person, from the record.|La déclaration à la CNPS est marquée par une autre personne, depuis le dossier.',
        fields: [staffField(), field('When|Quand', 'date'), field('Where|Où', 'text'), field('What happened|Ce qui s’est passé', 'textarea')],
        async submit({ values: v, key, ctx }) { await addRecord(ctx, 'accidents', v[0], { date: iso(v[1]), place: v[2], what: v[3] }, key); return sent('The accident is recorded. It still has to be declared to CNPS.|L’accident est enregistré. Il reste à le déclarer à la CNPS.'); },
      },
      'Fitness or vaccination': {
        fields: [staffField(), field('Kind|Type', 'select', { o: ['Fitness visit on hiring|Visite d’embauche', 'Periodic fitness visit|Visite périodique', 'Fitness visit on return|Visite de reprise', 'Hepatitis B vaccination|Vaccination hépatite B'] }), field('Due on|Prévue le', 'date')],
        async submit({ values: v, key, ctx }) { await addRecord(ctx, 'medical', v[0], { kind: { 'Fitness visit on hiring': 'HIRE', 'Periodic fitness visit': 'PERIOD', 'Fitness visit on return': 'RETURN', 'Hepatitis B vaccination': 'HBV' }[v[1]], due: iso(v[2]) }, key); return sent(); },
      },
    },
    rowActions: {
      'Declared to CNPS|Déclaré à la CNPS': step('Declared to CNPS|Déclaré à la CNPS', 'declare', { accidents: ['REPORTED'] }), 'Care given|Soins donnés': step('Care given|Soins donnés', 'treat', { accidents: ['DECLARED'] }), 'Close|Clore': step('Close|Clore', 'close', { accidents: ['TREATED'] }),
      'Record the result|Enregistrer le résultat': step('Record the result|Enregistrer le résultat', 'record', { medical: ['DUE'] }, { extra: field('Fitness|Aptitude', 'select', { o: ['Fit|Apte', 'Fit with limits|Apte avec réserves', 'Unfit|Inapte'] }), name: 'fitness', read: (v) => ({ Fit: 'FIT', 'Fit with limits': 'RESTRICT', Unfit: 'UNFIT' }[v] ?? '') }),
    },
  },
  'w-hr-exit': {
    list: {
      load: async (ctx) => (await items('hr', 'hr/leavings', { status: 'OPEN', size: 100 })).map((r) => ({
        id: r.id, title: fullName(r), sub: join(bi(word(LEAVING, r.reasonKind), ctx.lang), day(r.lastDay, ctx.lang)), status: status({ REQUESTED: ['Waiting for approval|En attente d’approbation', 'warn'], APPROVED: ['Clearance under way|Quitus en cours', 'info'], COMPLETED: ['Finished|Terminé', 'ok'], CANCELLED: ['Cancelled|Annulé'], REFUSED: ['Refused|Refusé', 'bad'] }, r.status),
        facts: [['Department|Service', t(r.department)], ['Job|Fonction', t(r.positionTitle)], ['Steps done|Étapes faites', `${n(r.stepsDone) ?? 0} / ${n(r.stepsRequired) ?? 0}`]], raw: r,
      })),
      empty: 'Nobody is leaving at the moment.|Aucun départ en cours.',
    },
    actions: {
      'Start an exit': {
        fields: [staffField(), field('Reason|Motif', 'select', { o: ['Resignation|Démission', 'End of contract|Fin de contrat', 'Retirement|Retraite', 'Dismissal|Licenciement'] }), EXPLAIN, field('Last day|Dernier jour', 'date'), maybe('Items to return|Objets à rendre', 'textarea')],
        check: (v) => [...longEnough(v[2]), ...(v[2].length + (v[4] ?? '').length > 270 ? ['Shorten the explanation and the list of items (270 letters together).|Raccourcissez les précisions et la liste des objets (270 lettres au total).'] : [])],
        async submit({ values: v, key, ctx }) {
          await startLeaving(ctx, v[0], v[1], v[4] ? `${v[2]}. ${bi('Items to return|Objets à rendre', ctx.lang)}: ${v[4]}` : v[2], v[3], key);
          return sent('The exit is recorded and waits for approval.|Le départ est enregistré et attend l’approbation.');
        },
      },
    },
    rowActions: {
      'Approve or refuse|Approuver ou refuser': { ...decideRow('leaving'), when: inState('REQUESTED') },
      'Clearance step|Étape du quitus': {
        title: 'Clearance step|Étape du quitus', submitLabel: 'Save|Enregistrer', when: inState('REQUESTED', 'APPROVED'),
        fields: [field('Step|Étape', 'select', { o: Object.values(CLEARANCE) }), field('State|État', 'select', { o: ['Done|Fait', 'Not needed|Sans objet', 'Still open|À faire'] }), maybe('Note|Note', 'textarea', { hint: 'Needed for clinical work, and when a step is not done|Obligatoire pour les soins en cours, et si l’étape n’est pas faite' })],
        check: (v) => ((v[1] !== 'Done' || v[0] === CLEARANCE.CLINICAL_WORK.split('|')[0]) && (v[2] ?? '').trim().length < 5 ? ['Write who took it over, or why (at least five letters).|Indiquez qui a repris, ou pourquoi (cinq lettres au moins).'] : short(v[2], 500)),
        async submit({ values: v, row, key, ctx }) { await post(ctx, 'hr', path('hr/leavings', raw(row).id, 'steps', codeOf(CLEARANCE, v[0]) ?? ''), { state: { Done: 'DONE', 'Not needed': 'NOT_NEEDED', 'Still open': 'OPEN' }[v[1]], ...(opt(v[2]) ? { note: v[2] } : {}) }, key); return sent(); },
      },
      'Finish the exit|Terminer le départ': {
        title: 'Finish the exit|Terminer le départ', submitLabel: 'Finish the exit|Terminer le départ', fields: [], note: 'Every step of the clearance must be done.|Toutes les étapes du quitus doivent être faites.', when: inState('APPROVED'),
        async submit({ row, key, ctx }) { await post(ctx, 'hr', path('hr/leavings', raw(row).id, 'complete'), undefined, key); return sent(); },
      },
      'The person stays|La personne reste': {
        title: 'The person stays|La personne reste', submitLabel: 'Save|Enregistrer', fields: [EXPLAIN], when: inState('APPROVED'), check: (v) => longEnough(v[0]),
        async submit({ values: v, row, key, ctx }) { await post(ctx, 'hr', path('hr/leavings', raw(row).id, 'cancel'), { reason: v[0] }, key); return sent('The exit is cancelled.|Le départ est annulé.'); },
      },
    },
  },
  'w-hr-access': page('revocations', null, ['why', 'access'], 'No access is waiting to be removed.|Aucun accès n’attend d’être retiré.', {
    actions: { 'Ask for access': missing('Accounts and access are kept by the sign-in service, which phones cannot reach yet. Ask on the hospital computer.|Les comptes et les accès sont tenus par le service de connexion, que les téléphones ne peuvent pas encore joindre. Faites la demande sur l’ordinateur de l’hôpital.') },
    rowActions: { 'Access stopped|Accès arrêté': step('Access stopped|Accès arrêté', 'disable', { revocations: ['TODO'] }), 'Confirm|Confirmer': step('Confirm|Confirmer', 'confirm', { revocations: ['DISABLED'] }) },
  }),
};

export const ATTENDANCE: Words = { CAPTURED: ['To approve|À valider', 'warn'], APPROVED: ['Approved|Validé', 'ok'], DISPUTED: ['Disputed|Contesté', 'bad'], CORRECTED: ['Corrected|Corrigé'], REJECTED: ['Refused|Refusé', 'bad'], ON_SITE: ['On site now|Sur place', 'info'] };
export const attendanceRow = (r: Rec, ctx: Ctx): WireRow => ({
  id: r.id, title: t(r.familyName) || t(r.staffNumber), sub: join(day(r.workDate, ctx.lang), t(r.staffNumber)), status: r.clockOut || r.status === 'DISPUTED' ? status(ATTENDANCE, r.status) : { label: 'No time out|Sans sortie', tone: 'warn' },
  facts: [['In|Entrée', when(r.clockIn, ctx.lang)], ['Out|Sortie', when(r.clockOut, ctx.lang)], ['Note|Note', t(r.note)]], raw: r,
});
/** Said in the list: someone who may not read the clock records must not take an empty list for "nobody came". */
const hoursNotShown = ({ lang }: Ctx): WireRow => ({ id: 'hours-not-shown', title: lang === 'fr' ? 'Pointages non visibles pour votre fonction' : 'Attendance is not shown to your job', sub: lang === 'fr' ? 'Le service de la paie les contrôle.' : 'The payroll office checks it.', raw: {} });
/** Today's clock records, and older ones that still wait for a decision. */
async function clockRecords(ctx: Ctx): Promise<WireRow[]> {
  const today = hospitalToday(), all = (await Promise.all([{ from: today, to: today }, { status: 'CAPTURED' }, { status: 'DISPUTED' }].map((q) => items('hr', 'hr/attendance', { ...q, size: 100 })))).flat();
  return [...new Map(all.map((r) => [r.id, r])).values()].map((r) => attendanceRow(r, ctx));
}
const inbox = (ctx: Ctx) => several([waiting.leave(ctx), waiting.changes(ctx), waiting.contracts(ctx), waiting.leavings(ctx), waiting.profiles(ctx), waiting.rosters(ctx), ...payWaiting(ctx)]);
/** Leave left, person by person: the service answers for one person at a time, so only a few are read at once. */
async function balances(staff: Rec[], ctx: Ctx): Promise<WireRow[]> {
  return Promise.all(staff.map(async (s) => {
    const b = (await mx.get<Rec[]>('hr', path('hr/leave-balances', s.id))).filter((x) => x.paid), first = b.find((x) => x.leaveType === 'ANNUAL') ?? b[0], left = n(first?.balance);
    return {
      id: s.id, title: fullName(s), sub: join(t(s.staffNumber), t(s.positionTitle)), status: left === null ? { label: 'Not counted yet|Pas encore calculé' as Bi } : { label: `${left} ${bi('days left|jours restants', ctx.lang)}`, tone: left < 0 ? 'bad' as const : 'ok' as const },
      facts: b.map((x): [Bi, string] => [own(LEAVE, x.leaveType), join(`${n(x.balance) ?? '—'} ${bi('left|restants', ctx.lang)}`, n(x.waiting) ? `${n(x.waiting)} ${bi('waiting|en attente', ctx.lang)}` : '')]), raw: s,
    };
  }));
}

export const HR_HOME: HomeMap = {
  hr: async () => {
    let certificates: Rec[] = [];
    const lines = await counts([
      { label: 'Leave requests to decide|Demandes de congé à décider', screen: 'w-leave-requests', tone: 'warn', count: () => total('hr', 'hr/leave-requests', { status: 'SUBMITTED' }) },
      { label: 'Rosters to publish|Plannings à publier', screen: 'w-rosters', tone: 'warn', count: () => total('hr', 'hr/rosters', { status: 'SUBMITTED' }) },
      { label: 'Certificates expiring soon|Certificats bientôt expirés', screen: 'w-expiring-certificates', tone: 'warn', count: async () => (certificates = await expiring()).length },
      { label: 'Contracts to approve|Contrats à approuver', screen: 'w-hr-contracts', tone: 'info', count: () => total('hr', 'hr/contracts', { status: 'DRAFT' }) },
    ]);
    // The number of days could not be read: a certificate may be missing, so the home does not say "nothing urgent".
    return lines.includes(FAILED) ? lines : [...lines, ...unreadIn(certificates)];
  },
};
