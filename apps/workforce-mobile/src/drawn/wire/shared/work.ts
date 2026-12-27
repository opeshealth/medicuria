/** My working time: workday, attendance, shifts, team roster, leave, payslips (hr-payroll-core, the signed-in person's own records). */
import { mx, seg } from '../../../medicuria/gateway';
import { myLeave, type LeaveRequestRow } from '../../../self/api';
import type { Bi } from '../../spec';
import type { Ctx, DocData, FormWire, Lang, ScreenWire, Tone, WireRow } from '../types';
import { fcfa, hospitalToday, isoDate, isoTime, join, showDate, showDateTime, showTime } from '../util';
import { addDays, hrRead, myStaff, noRoute, NOT_LINKED, oneLine, page, rawOf, refuse, route, say, SELF, staffColleagues, todayTyped, told, tooLong, tooShort, words } from './common';

const GATE = route('/(staff)/gate-attendance', ['m24:self_gate_scan']);
const WORKDAY = ['m24:self_workday_read'];

type Span = { startsAt: string | null; endsAt: string | null; status?: string | null };
export type Workday = {
  staffNumber: string; date: string; shifts: Span[]; attendance: Span[];
  onCall?: { givenName: string | null; familyName: string | null; department: string | null; hours: string | null }[];
  lastGate?: { enteredAt: string; exitedAt: string | null } | null;
};
/** The service answers permission_denied when the sign-in has no staff record. */
export const workday = (lang: Lang = 'en') => hrRead(mx.get<Workday>('hr', 'hr/me/workday'), lang, { permission_denied: NOT_LINKED });
const span = (a: string | null | undefined, b: string | null | undefined, lang: Lang) => `${showTime(a, lang) || '—'} – ${showTime(b, lang) || '—'}`;

const myWorkday: ScreenWire = {
  needs: WORKDAY,
  list: {
    async load(ctx) {
      const l = ctx.lang, d = await workday(l);
      return [
        ...d.shifts.map((s, i): WireRow => ({ id: `shift-${i}`, title: `${say('Shift|Garde', l)} ${span(s.startsAt, s.endsAt, l)}`, sub: showDate(s.startsAt, l), status: { label: 'On the roster|Au planning', tone: 'info' }, facts: [['Start|Début', showDateTime(s.startsAt, l)], ['End|Fin', showDateTime(s.endsAt, l)]], raw: s })),
        ...d.attendance.map((a, i): WireRow => ({ id: `clock-${i}`, title: `${say('Checked in|Pointage', l)} ${span(a.startsAt, a.endsAt, l)}`, sub: showDate(d.date, l), status: a.endsAt ? { label: 'Finished|Terminé', tone: 'plain' } : { label: 'At work|Au travail', tone: 'ok' }, facts: [['Came in|Entrée', showDateTime(a.startsAt, l)], ['Went out|Sortie', showDateTime(a.endsAt, l)]], raw: a })),
        ...(d.onCall ?? []).map((o, i): WireRow => ({ id: `call-${i}`, title: join(o.givenName, o.familyName).replace(' · ', ' ') || say('On call|D’astreinte', l), sub: join(o.department, o.hours), status: { label: 'On call|D’astreinte', tone: 'plain' }, raw: o })),
      ];
    },
    empty: 'No shift and no check-in for you today.|Aucune garde ni aucun pointage pour vous aujourd’hui.',
  },
  actions: {
    'Check in or out': GATE,
    'My shifts|Mes gardes': page('w-my-shifts'),
    'My leave|Mes congés': page('w-my-leave'),
    'My attendance|Ma présence': page('w-attendance'),
  },
};

export type Work = {
  shifts: { id: string; startsAt: string; endsAt: string; overtime: boolean; shiftCode: string | null; departmentName: string | null; arrivedAt: string | null; minutesLate: number | null; withoutClockRecord: boolean }[];
  attendance: { id: string; workDate: string; clockIn: string | null; clockOut: string | null; status: string }[];
  absences: { id: string; date: string; kind: string; status: string }[];
  totals: Partial<Record<'shiftsPlanned' | 'minutesPlanned' | 'leaveDays' | 'minutesWorked' | 'clockRecordsOpen' | 'lateArrivals' | 'shiftsWithoutClockRecord' | 'absencesRecorded', number>>;
};
/** At most 45 days in one read. */
const myWork = async (lang: Lang, from: string, to: string) => hrRead(mx.get<Work>('hr', `hr/staff/${seg((await myStaff(lang)).id)}/work`, { from, to }), lang);
type Shift = Work['shifts'][number];
/** My own shifts on the department's published roster, day by day: what an older service can still give. */
async function rosterShifts(lang: Lang, days: string[]): Promise<Shift[]> {
  const me = await myStaff(lang), read = await Promise.all(days.map((date) => roster(date, lang)));
  const seen = new Set<string>();
  return read.flatMap((d) => d.items.filter((s) => s.staffId === me.id && !seen.has(s.shiftId) && !!seen.add(s.shiftId)).map((s): Shift => ({ id: s.shiftId, startsAt: s.startsAt, endsAt: s.endsAt, overtime: false, shiftCode: null, departmentName: d.unit?.name ?? null, arrivedAt: null, minutesLate: null, withoutClockRecord: false })));
}
/** Days that can still be read one by one. */
const ROSTER_DAYS = 7;
const ONLY_ROSTER: WireRow = { id: 'only-roster', title: '', raw: {} };
/** The hospital's day of an instant, to compare with a typed day. */
const dayOf = (iso: string) => hospitalToday(new Date(iso));

type SwapBody = { staffId: string; shiftId: string; colleagueStaffId: string; reason: string };
const SWAP_REFUSED: Record<string, Bi> = {
  roster_conflict: 'Your colleague cannot take this shift: they are on leave or no longer working here. Choose someone else.|Votre collègue ne peut pas prendre cette garde : il est en congé ou ne travaille plus ici. Choisissez quelqu’un d’autre.',
  duplicate_record: 'You have already asked to swap this shift. Wait for the answer.|Vous avez déjà demandé l’échange de cette garde. Attendez la réponse.',
  staff_record_not_linked: NOT_LINKED,
};
const LEAVE_REFUSED: Record<string, Bi> = {
  insufficient_leave: 'You do not have enough days left for this leave. Choose fewer days or another kind of leave.|Il ne vous reste pas assez de jours pour ce congé. Choisissez moins de jours ou un autre type de congé.',
  hire_date_to_confirm: 'Your hiring date is not confirmed yet, so your leave days cannot be counted. Ask human resources to confirm it.|Votre date d’embauche n’est pas encore confirmée : vos jours de congé ne peuvent pas être comptés. Demandez aux ressources humaines de la confirmer.',
  duplicate_record: 'You already have a leave request for these days.|Vous avez déjà une demande de congé pour ces jours.',
  invalid_transition: 'Your staff record is not active. Ask human resources.|Votre fiche du personnel n’est pas active. Demandez aux ressources humaines.',
  staff_record_not_linked: NOT_LINKED,
};
const askSwap = async (b: SwapBody, key: string, lang: Lang) => {
  await told(mx.command('hr', 'POST', 'hr/roster-swaps', b, key), SWAP_REFUSED, lang);
  return { kind: 'sent' as const, message: 'Your request was sent. Your colleague accepts it, then the roster manager decides.|Votre demande est envoyée. Votre collègue l’accepte, puis le responsable du planning décide.' };
};

const myShifts: ScreenWire = {
  needs: SELF,
  list: {
    async load(ctx) {
      const today = hospitalToday(), l = ctx.lang;
      let older = false;
      const shifts = await myWork(l, addDays(today, -7), addDays(today, 35)).then((w) => w.shifts, (e: unknown) => {
        if (!noRoute(e)) throw e;
        older = true;
        return rosterShifts(l, Array.from({ length: ROSTER_DAYS }, (_, n) => addDays(today, n)));
      });
      const rows = [...shifts].sort((a, b) => { const past = (s: string) => (dayOf(s) < today ? 1 : 0); return past(a.startsAt) - past(b.startsAt) || a.startsAt.localeCompare(b.startsAt); }).map((s): WireRow => {
        const day = dayOf(s.startsAt);
        return {
          id: s.id, title: `${showDate(day, l)} · ${span(s.startsAt, s.endsAt, l)}`, sub: join(s.departmentName, s.overtime && say('Overtime|Heures supplémentaires', l)),
          status: s.arrivedAt ? (s.minutesLate ? { label: 'Late|En retard', tone: 'warn' } : { label: 'Worked|Effectuée', tone: 'ok' }) : day < today ? { label: 'No check-in|Sans pointage', tone: 'warn' } : day === today ? { label: 'Today|Aujourd’hui', tone: 'info' } : { label: 'Planned|Prévue', tone: 'plain' },
          facts: [['Start|Début', showDateTime(s.startsAt, l)], ['End|Fin', showDateTime(s.endsAt, l)], ['Department|Service', s.departmentName], ['Came in|Entrée', showDateTime(s.arrivedAt, l)], ['Minutes late|Minutes de retard', s.minutesLate || null]],
          raw: s,
        };
      });
      return older ? [...rows, { ...ONLY_ROSTER, title: say(rows.length ? 'Only today and the next 6 days are shown|Seuls aujourd’hui et les 6 prochains jours sont affichés' : 'No shift for you today or in the next 6 days|Aucune garde pour vous aujourd’hui ni les 6 prochains jours', l), sub: say('The other days need an update of the hospital’s staff service.|Les autres jours demandent une mise à jour du service du personnel de l’hôpital.', l) }] : rows;
    },
    empty: 'No shift is published for you from last week to the next five weeks.|Aucune garde n’est publiée pour vous, de la semaine dernière aux cinq prochaines semaines.',
  },
  rowActions: {
    'Ask to swap': {
      needs: SELF,
      when: (r) => (r.raw as Partial<Shift>).startsAt! > new Date().toISOString(),
      fields: [{ l: 'With whom|Avec qui', ty: 'select', req: true, options: staffColleagues }, { l: 'Reason|Motif', ty: 'textarea', req: true }],
      check: (v) => [...tooShort(v[1], 5, 'Reason|Motif'), ...tooLong(v[1], 300, 'Reason|Motif')],
      submit: async ({ values, row, key, ctx }) => askSwap({ staffId: (await myStaff(ctx.lang)).id, shiftId: rawOf<{ id: string }>(row).id, colleagueStaffId: values[0], reason: oneLine(values[1]) }, key, ctx.lang),
    },
  },
};

type RosterItem = { staffId: string; displayName: string; role: string | null; shiftId: string; startsAt: string; endsAt: string; state: string };
type Roster = { date: string; unit: { code: string; name: string } | null; items: RosterItem[] };
const roster = (date: string, lang: Lang) => hrRead(mx.get<Roster>('hr', 'hr/rosters/shifts', { date }), lang);
const ROSTER: Record<string, { label: Bi; tone: Tone }> = {
  ON_LEAVE: { label: 'On leave|En congé', tone: 'plain' }, CLOCKED_IN: { label: 'At work|Au travail', tone: 'ok' }, FINISHED: { label: 'Finished|Terminé', tone: 'plain' },
  UPCOMING: { label: 'Later|À venir', tone: 'info' }, DUE: { label: 'Not checked in|Pas encore pointé', tone: 'warn' },
};
const teamRoster: ScreenWire = {
  needs: [...SELF, 'm24:roster_read'],
  list: {
    async load(ctx) {
      const today = hospitalToday(), l = ctx.lang;
      const [me, ...days] = await Promise.all([myStaff(l), ...[0, 1, 2].map((n) => roster(addDays(today, n), l))]);
      return days.flatMap((d) => d.items.map((s): WireRow => ({
        id: `${s.shiftId}:${s.staffId}:${d.date}`, title: s.displayName, sub: join(showDate(d.date, l), span(s.startsAt, s.endsAt, l), s.role && words(s.role)),
        status: ROSTER[s.state] ?? { label: words(s.state), tone: 'plain' },
        facts: [['Start|Début', showDateTime(s.startsAt, l)], ['End|Fin', showDateTime(s.endsAt, l)], ['Department|Service', d.unit?.name]],
        raw: { ...s, mine: s.staffId === me.id },
      })));
    },
    empty: 'No shift is published for your department for the next three days.|Aucune garde n’est publiée pour votre service pour les trois prochains jours.',
  },
  rowActions: {
    'Ask to swap a shift': {
      needs: SELF,
      when: (r) => !(r.raw as { mine?: boolean }).mine,
      note: 'The date is the day of your own shift that you want to give to this colleague.|La date est le jour de votre propre garde que vous voulez céder à ce collègue.',
      check: (v) => [...tooShort(v[1], 5, 'Reason|Motif'), ...tooLong(v[1], 300, 'Reason|Motif')],
      async submit({ values, row, key, ctx }) {
        const day = isoDate(values[0])!, me = await myStaff(ctx.lang);
        const shifts = await myWork(ctx.lang, day, day).then((w) => w.shifts, (e: unknown) => { if (!noRoute(e)) throw e; return rosterShifts(ctx.lang, [day]); });
        const mine = shifts.filter((s) => dayOf(s.startsAt) === day);
        if (!mine.length) return refuse('You have no published shift on that day.|Vous n’avez pas de garde publiée ce jour-là.', ctx.lang);
        if (mine.length > 1) return refuse('You have several shifts on that day. Choose the shift on the page My shifts.|Vous avez plusieurs gardes ce jour-là. Choisissez la garde dans la page Mes gardes.', ctx.lang);
        return askSwap({ staffId: me.id, shiftId: mine[0].id, colleagueStaffId: rawOf<RosterItem>(row).staffId, reason: oneLine(values[1]) }, key, ctx.lang);
      },
    },
  },
};

export const LEAVE_TYPES: Record<string, Bi> = {
  ANNUAL: 'Annual leave|Congé annuel', SICK: 'Sick leave|Congé de maladie', MATERNITY: 'Maternity leave|Congé de maternité', PATERNITY: 'Paternity leave|Congé de paternité',
  UNPAID: 'Unpaid leave|Congé sans solde', COMPASSIONATE: 'Compassionate leave|Congé pour événement familial', STUDY: 'Study leave|Congé de formation',
};
export const leaveName = (code: string, lang: Lang) => say(LEAVE_TYPES[code.toUpperCase()] ?? words(code), lang);
export const DECISION: Record<string, { label: Bi; tone: Tone }> = {
  SUBMITTED: { label: 'Waiting for an answer|En attente de réponse', tone: 'warn' }, APPROVED: { label: 'Approved|Approuvé', tone: 'ok' },
  REJECTED: { label: 'Refused|Refusé', tone: 'bad' }, CANCELLED: { label: 'Cancelled|Annulé', tone: 'plain' },
};
const decision = (s: string) => DECISION[s] ?? { label: words(s), tone: 'plain' as Tone };
type LeaveRow = LeaveRequestRow & { version: number };
const leaveData = async (lang: Lang) => { const l = await myLeave(); return l.linked ? l : refuse(NOT_LINKED, lang); };

const leave: ScreenWire = {
  needs: SELF,
  figures: async (ctx) => ((await leaveData(ctx.lang)).balances ?? []).filter((b) => b.balance !== null).map((b) => ({ label: `${say(LEAVE_TYPES[b.leaveType.toUpperCase()] ?? words(b.leaveType), 'en')} (days)|${say(LEAVE_TYPES[b.leaveType.toUpperCase()] ?? words(b.leaveType), 'fr')} (jours)`, value: String(Number(b.balance)) })),
  list: {
    load: async (ctx) => ((await leaveData(ctx.lang)).requests ?? []).map((r): WireRow => ({
      id: r.id, title: leaveName(r.leaveType, ctx.lang), sub: `${showDate(r.fromDate, ctx.lang)} – ${showDate(r.toDate, ctx.lang)}`, status: decision(r.status),
      facts: [['From|Du', showDate(r.fromDate, ctx.lang)], ['To|Au', showDate(r.toDate, ctx.lang)], ['Days|Jours', Number(r.days)], ['Answer|Réponse', r.decisionNote]], raw: r,
    })),
    empty: 'You have not asked for leave yet.|Vous n’avez pas encore demandé de congé.',
  },
  actions: {
    'Request leave': {
      note: 'The hospital’s system has no place for a reason yet. Tell your manager the reason yourself.|Le système de l’hôpital n’a pas encore de place pour le motif. Dites le motif vous-même à votre responsable.',
      noteRead: async () => { const n = (await myLeave()).noticeDays; return n ? `Your hospital asks for ${n} days of notice before leave. You can still ask later than that: the person who decides sees it.|Votre hôpital demande un préavis de ${n} jours avant un congé. Une demande plus tardive reste possible : la personne qui décide le voit.` : null; },
      fields: [
        { l: 'From|Du', ty: 'date', req: true }, { l: 'To|Au', ty: 'date', req: true },
        { l: 'Kind of leave|Type de congé', ty: 'select', req: true, options: async (ctx) => {
          const kinds = (await leaveData(ctx.lang)).leaveTypes ?? [];
          return kinds.length ? kinds.map((t) => ({ value: t.id, label: leaveName(t.code, ctx.lang) })) : refuse('Human resources has not set up any kind of leave yet, so leave cannot be asked for here. Ask human resources to add them.|Les ressources humaines n’ont encore créé aucun type de congé : la demande est impossible ici. Demandez-leur de les ajouter.', ctx.lang);
        } },
      ],
      check: (v) => (isoDate(v[0])! > isoDate(v[1])! ? ['The last day is before the first day.|Le dernier jour est avant le premier.'] : []),
      async submit({ values, key, ctx }) {
        await told(mx.command('hr', 'POST', 'hr/me/leave-requests', { leaveTypeId: values[2], fromDate: isoDate(values[0]), toDate: isoDate(values[1]) }, key), LEAVE_REFUSED, ctx.lang);
        return { kind: 'sent' };
      },
    },
  },
  rowActions: {
    'Withdraw the request|Retirer la demande': {
      when: (r) => (r.raw as LeaveRow).status === 'SUBMITTED',
      fields: [{ l: 'Reason|Motif', ty: 'textarea', req: true }],
      check: (v) => tooLong(v[0], 300, 'Reason|Motif'),
      async submit({ values, row, key }) {
        const r = rawOf<LeaveRow>(row);
        await mx.command('hr', 'POST', `hr/me/leave-requests/${seg(r.id)}/withdraw`, { expectedVersion: r.version, reason: oneLine(values[0]) }, key);
        return { kind: 'sent' };
      },
    },
  },
};

type PayLine = { code?: string; name?: string; kind?: string; amount?: number | string };
type Payslip = { id: string; periodStart: string; periodEnd: string; currency: string; gross: number | string; totalDeductions: number | string; net: number | string; breakdown: PayLine[] | string | null };
type Payslips = { linked: boolean; staff?: { staffNumber: string; givenName: string; familyName: string }; items: Payslip[] };
const money = (v: number | string | undefined, currency: string, lang: Lang) => (/^(XAF|FCFA)$/.test(currency) ? fcfa(v, lang) : join(v).concat(` ${currency}`));
const breakdown = (b: Payslip['breakdown']): PayLine[] => { if (Array.isArray(b)) return b; try { const v: unknown = JSON.parse(b ?? '[]'); return Array.isArray(v) ? (v as PayLine[]) : []; } catch { return []; } };
type PayQuestion = { staffNumber: string; payMonth: string; question: string; answer?: string | null };
/** My own questions with their answers. The payroll office reads everybody's here, so only mine are kept; without an answer the payslips still show. */
const myPayQuestions = async (staffNumber?: string) => ((await mx.get<{ items?: PayQuestion[] }>('hr', 'hr/pay-questions', { size: 100 }).catch(() => null))?.items ?? []).filter((q) => q.staffNumber === staffNumber);
const payslips: ScreenWire = {
  needs: SELF,
  list: {
    async load(ctx) {
      const r = await mx.get<Payslips>('hr', 'hr/me/payslips'), l = ctx.lang;
      if (!r.linked) refuse(NOT_LINKED, l);
      const asked = r.items.length ? await myPayQuestions(r.staff?.staffNumber) : [];
      return r.items.map((p): WireRow => ({
        id: p.id, title: `${showDate(p.periodStart, l)} – ${showDate(p.periodEnd, l)}`, sub: `${say('Net|Net', l)} ${money(p.net, p.currency, l)}`, status: { label: 'Approved|Approuvé', tone: 'ok' },
        facts: [['Gross|Brut', money(p.gross, p.currency, l)], ['Deductions|Retenues', money(p.totalDeductions, p.currency, l)], ['Net pay|Net à payer', money(p.net, p.currency, l)],
          ...asked.filter((q) => q.payMonth.slice(0, 7) === p.periodStart.slice(0, 7)).flatMap((q): [Bi, string][] => [['Your question|Votre question', q.question], ['Answer|Réponse', q.answer || say('Waiting for the payroll office|En attente du service de la paie', l)]])], raw: { ...p, staff: r.staff },
      }));
    },
    empty: 'No approved payslip yet.|Aucun bulletin de paie approuvé pour l’instant.',
  },
  rowActions: {
    'Preview and print payslip': {
      kind: 'doc',
      async load(ctx, row): Promise<DocData> {
        const p = rawOf<Payslip & { staff?: Payslips['staff'] }>(row), l = ctx.lang;
        return {
          facts: [['Name|Nom', p.staff && `${p.staff.givenName} ${p.staff.familyName}`], ['Staff number|Matricule', p.staff?.staffNumber], ['Period|Période', row!.title]],
          head: ['Item|Rubrique', 'Amount|Montant'],
          lines: breakdown(p.breakdown).map((x) => [x.name || words(x.code), money(x.amount, p.currency, l)]),
          totals: [['Gross|Brut', money(p.gross, p.currency, l)], ['Deductions|Retenues', money(p.totalDeductions, p.currency, l)], ['Net pay|Net à payer', money(p.net, p.currency, l)]],
        };
      },
    },
    // The drawn "My payslips" button leads to this same page.
    'My payslips': { kind: 'missing', why: 'This is the page you are on.|C’est la page où vous êtes.', when: () => false },
    'Ask about this payslip|Poser une question sur ce bulletin': {
      fields: [{ l: 'Your question|Votre question', ty: 'textarea', req: true }],
      check: (v) => [...tooShort(v[0], 3, 'Your question|Votre question'), ...tooLong(v[0], 1000, 'Your question|Votre question')],
      // The register the payroll office answers from ("Answer a pay question"). A PAY_QUERY in hr/me/requests is shown on no page of theirs.
      async submit({ values, row, key }) {
        await mx.command('hr', 'POST', 'hr/pay-questions', { month: `${rawOf<Payslip>(row).periodStart.slice(0, 7)}-01`, question: oneLine(values[0]) }, key);
        return { kind: 'sent', message: 'Sent to the payroll office. The answer will show on this payslip.|Envoyé au service de la paie. La réponse s’affichera sur ce bulletin.' };
      },
    },
  },
};

// ---------------------------------------------------------------- my attendance (own page: pages/shared/Attendance.tsx)

const hours = (minutes: number | undefined) => (minutes === undefined ? '—' : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`);
export type Day = { date: string; clock: string; state: Bi; tone: Tone; late: number };
export type AttendanceView = { from: string; to: string; days: Day[]; figures: { label: Bi; value: string; tone?: Tone }[] };
/** The month so far, day by day: planned shifts, what the gate recorded, absences. */
export async function attendance(ctx: Ctx): Promise<AttendanceView> {
  const to = hospitalToday(), from = `${to.slice(0, 7)}-01`, l = ctx.lang;
  const w = await myWork(l, from, to).catch((e: unknown) => {
    if (!noRoute(e)) throw e;
    return refuse('The month cannot be shown yet: the hospital’s staff service must be updated first. Checking in and explaining a day work.|Le mois ne peut pas encore être affiché : le service du personnel de l’hôpital doit d’abord être mis à jour. Le pointage et l’explication d’un jour fonctionnent.', l);
  });
  const dates = [...new Set([...w.shifts.map((s) => dayOf(s.startsAt)), ...w.attendance.map((a) => a.workDate.slice(0, 10)), ...w.absences.map((a) => a.date.slice(0, 10))])].sort().reverse();
  const days = dates.map((date): Day => {
    const shifts = w.shifts.filter((s) => dayOf(s.startsAt) === date), clocks = w.attendance.filter((a) => a.workDate.slice(0, 10) === date), away = w.absences.find((a) => a.date.slice(0, 10) === date);
    const late = Math.max(0, ...shifts.map((s) => s.minutesLate ?? 0));
    const clock = clocks.map((a) => span(a.clockIn, a.clockOut, l)).join(', ');
    const [state, tone]: [Bi, Tone] = away ? ['Absent|Absent', 'bad'] : shifts.some((s) => s.withoutClockRecord) && !clocks.length ? ['No check-in|Sans pointage', 'warn']
      : clocks.some((a) => !a.clockOut) && date < to ? ['No check-out|Sans pointage de sortie', 'warn'] : late ? ['Late|En retard', 'warn'] : clocks.length ? ['Present|Présent', 'ok'] : ['Planned|Prévu', 'info'];
    return { date, clock, state, tone, late };
  });
  const t = w.totals;
  return {
    from, to, days, figures: [
      { label: 'Hours worked|Heures travaillées', value: hours(t.minutesWorked) }, { label: 'Hours planned|Heures prévues', value: hours(t.minutesPlanned) },
      { label: 'Late arrivals|Retards', value: String(t.lateArrivals ?? 0), tone: t.lateArrivals ? 'warn' : 'plain' },
      { label: 'Shifts without check-in|Gardes sans pointage', value: String(t.shiftsWithoutClockRecord ?? 0), tone: t.shiftsWithoutClockRecord ? 'warn' : 'plain' },
    ],
  };
}
export type SelfRequest = { id: string; kind: string; workDate: string | null; reason: string; status: string; decisionNote: string | null };
export const attendanceRequests = async (ctx: Ctx) => {
  const r = await mx.get<{ linked: boolean; items?: SelfRequest[] }>('hr', 'hr/me/requests');
  if (!r.linked) refuse(NOT_LINKED, ctx.lang);
  return (r.items ?? []).filter((x) => x.kind === 'ATTENDANCE_CORRECTION').map((x) => ({ ...x, ...decision(x.status) }));
};
const explainDay: FormWire = {
  note: 'Human resources receives this and answers. A proof file cannot be sent from the phone yet: show the paper to human resources.|Les ressources humaines reçoivent ceci et répondent. Un justificatif ne peut pas encore être envoyé du téléphone : présentez le papier aux ressources humaines.',
  fields: [
    { l: 'Date|Date', ty: 'date', req: true },
    { l: 'What happened|Que s’est-il passé', ty: 'select', req: true, o: ['Sick|Malade', 'Sent elsewhere by the hospital|Envoyé ailleurs par l’hôpital', 'Forgot to badge|Oubli de badge', 'Family matter|Affaire familiale'] },
    { l: 'Explanation|Explication', ty: 'textarea', req: true },
    { l: 'Time you came in|Heure d’entrée', ty: 'time', when: (v) => v[1] === 'Forgot to badge' },
    { l: 'Time you went out|Heure de sortie', ty: 'time', when: (v) => v[1] === 'Forgot to badge' },
  ],
  initial: () => ({ 0: todayTyped() }),
  check: (v) => [...(isoDate(v[0])! > hospitalToday() ? ['This day has not come yet.|Ce jour n’est pas encore arrivé.'] : []), ...tooLong(v[2], 250, 'Explanation|Explication')],
  async submit({ values, key }) {
    const [clockIn, clockOut] = [isoTime(values[3]), isoTime(values[4])];
    await mx.command('hr', 'POST', 'hr/me/requests', { kind: 'ATTENDANCE_CORRECTION', reason: `${values[1]}: ${oneLine(values[2])}`, workDate: isoDate(values[0]), ...(clockIn ? { clockIn } : {}), ...(clockOut ? { clockOut } : {}) }, key);
    return { kind: 'sent', message: 'Sent to human resources.|Envoyé aux ressources humaines.' };
  },
};
export const attendanceActions: ScreenWire['actions'] = {
  'Explain a day or a missed badge': explainDay,
  'Offer to make up hours': { kind: 'missing', why: 'The hospital’s system cannot take this from a phone yet. Agree it with your manager.|Le système de l’hôpital ne peut pas encore recevoir ceci d’un téléphone. Voyez-le avec votre responsable.' },
  'Preview and print statement': {
    kind: 'doc',
    async load(ctx) {
      const [me, a] = await Promise.all([myStaff(ctx.lang), attendance(ctx)]);
      return {
        facts: [['Name|Nom', join(me.givenName, me.familyName).replace(' · ', ' ')], ['Staff number|Matricule', me.staffNumber], ['Period|Période', `${showDate(a.from, ctx.lang)} – ${showDate(a.to, ctx.lang)}`]],
        head: ['Day|Jour', 'In and out|Entrée et sortie', 'State|État', 'Minutes late|Minutes de retard'],
        lines: a.days.map((d) => [showDate(d.date, ctx.lang), d.clock || '—', say(d.state, ctx.lang), d.late ? String(d.late) : '']),
        totals: a.figures.map((f): [Bi, string] => [f.label, f.value]),
      };
    },
  },
  'Check in or out|Pointer': GATE,
  'My shifts|Mes gardes': page('w-my-shifts'),
};

export const WORK_SCREENS = { 'w-my-workday': myWorkday, 'w-my-shifts': myShifts, 'w-team-roster': teamRoster, 'w-my-leave': leave, 'px-slips': payslips };
