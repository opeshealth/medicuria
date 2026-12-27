/** The gate: visitors and the staff roll call (hr-payroll-core VisitorService, TimeService), and incidents. */
import { ApiError } from '../../../api/client';
import { mx, seg } from '../../../medicuria/gateway';
import type { Bi } from '../../spec';
import type { Ctx, DocWire, FormWire, ScreenWire, Tone, WireField, WireRow } from '../types';
import { afterSend, hospitalInstant, hospitalToday, join, showDate, showDateTime, showTime, stepKey, typedDate } from '../util';
import { addDays, missing, once, optional, pick, refuse, RIGHT, statusOf, words } from './common';
import { HARM, harmCode } from './points';
import { unreadIn, withUnread } from '../unread';

const V = 'hr/visitors';
export type Pass = { id: string; code: string; visitorName: string; phone: string | null; patientRef: string | null; wardLabel: string | null; validUntil: string; status: string; gateStatus?: string; checkedInAt: string | null; checkedOutAt: string | null };
const GATE: Record<string, Bi> = {
  VALID: 'Valid, not in yet|Valable, pas encore entré', ISSUED: 'Expected|Attendu', CHECKED_IN: 'Inside|À l’intérieur', CHECKED_OUT: 'Has left|Reparti', NOT_YET_VALID: 'Not valid yet|Pas encore valable', EXPIRED: 'Out of date|Périmé',
  BLOCKED: 'Not allowed in|Entrée interdite', REVOKED: 'Pass cancelled|Laissez-passer annulé',
};
const isId = (s: string | null) => !!s && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(s);
/** The pass keeps who is visited as words or as a reference; a reference is never shown. */
const visiting = (p: Pass) => join(isId(p.patientRef) ? null : p.patientRef, p.wardLabel);
const pass = (r: WireRow | null) => r!.raw as Pass;
const late = (p: Pass) => p.status === 'CHECKED_IN' && Date.parse(p.validUntil) < Date.now();
/** Passes still valid, and everyone inside: the passes list leaves out a visitor whose time is over, who must still be seen and signed out. */
export const openPasses = async () => {
  const [open, inside] = await Promise.all([mx.get<{ items: Pass[] }>('hr', `${V}/passes`), mx.get<{ items: Pass[] }>('hr', `${V}/on-site`).catch((e: unknown) => ({ items: [] as Pass[], failed: e }))]), failed = 'failed' in inside ? [inside.failed] : [];
  if (failed.length && ![403, 404, 503].includes(statusOf(failed[0]) ?? 0)) throw failed[0];
  return withUnread([...new Map([...open.items, ...inside.items].map((p) => [p.id, p])).values()], failed, 2);
};
/** Why the gate refused a pass (blocked, out of date, already inside); undefined for any other failure. */
export function passRefusal(e: unknown): Bi | undefined {
  const d = e instanceof ApiError && e.status === 409 ? e.data as { error?: string; details?: string[] } | undefined : undefined;
  return GATE[d?.error === 'visitor_blocked' ? 'BLOCKED' : d?.error === 'invalid_transition' ? d.details?.[0] ?? '' : ''];
}
/** That reason instead of the general "someone changed this record". */
const told = (ctx: Ctx) => (e: unknown): never => {
  const why = passRefusal(e);
  if (!why) throw e;
  const [en, fr] = why.split('|');
  throw refuse(ctx, `Not recorded. This pass: ${en}.`, `Non enregistré. Ce laissez-passer : ${fr}.`);
};
const unknownCode = (ctx: Ctx) => (e: unknown): never => { throw statusOf(e) === 404 ? refuse(ctx, 'No pass has this code. Read the badge again.', 'Aucun laissez-passer ne porte ce code. Relisez le badge.') : e; };
const step = (ctx: Ctx, p: Pass, way: 'check-in' | 'check-out', key: string) => mx.command<Pass>('hr', 'POST', `${V}/passes/${seg(p.code)}/${way}`, undefined, key).catch(unknownCode(ctx)).catch(told(ctx));
const visitorRow = (p: Pass, ctx: Ctx): WireRow => ({
  id: p.id, title: p.visitorName, sub: join(visiting(p), p.checkedInAt ? `${pick(ctx, 'in at', 'entré à')} ${showTime(p.checkedInAt, ctx.lang)}` : null),
  status: late(p) ? { label: 'Inside past the time|Heure dépassée', tone: 'bad' } : { label: GATE[p.status] ?? words(p.status), tone: p.status === 'CHECKED_IN' ? 'ok' : 'info' },
  facts: [['Visiting|Visite à', visiting(p)], ['Telephone|Téléphone', p.phone], ['Badge code|Code du badge', p.code], ['Came in|Entrée', showDateTime(p.checkedInAt, ctx.lang)], ['Valid until|Valable jusqu’à', showDateTime(p.validUntil, ctx.lang)]], raw: p,
});
/** The time typed is today, or tomorrow when it has already passed; without one the pass lasts four hours, or less where the hospital allows less. */
const until = (time: string, maxHours: number) => {
  if (!time) return new Date(Date.now() + Math.min(4, maxHours) * 3_600_000).toISOString();
  const today = hospitalInstant(typedDate(hospitalToday()), time)!;
  return Date.parse(today) > Date.now() ? today : hospitalInstant(typedDate(addDays(hospitalToday(), 1)), time)!;
};
const signIn: FormWire = {
  needs: RIGHT.givePass,
  fields: [
    { l: 'Name|Nom', ty: 'text', req: true }, { l: 'Visiting: patient or person|Visite à : patient ou personne', ty: 'text', req: true }, { l: 'Ward or place|Service ou lieu', ty: 'text' }, { l: 'Telephone|Téléphone', ty: 'tel' },
    { l: 'Leaves before|Repart avant', ty: 'time', hint: 'Left empty: four hours from now, or less if your hospital allows less.|Laissé vide : quatre heures à partir de maintenant, ou moins si votre hôpital permet moins.' },
  ],
  async submit({ values: v, key, ctx }) {
    if (v[1].trim().length > 64) throw refuse(ctx, 'Shorten the name of the person visited.', 'Raccourcissez le nom de la personne visitée.');
    // The longest validity is the hospital's setting (visitor_pass_max_hours), sent with the passes. Who may not read the passes is still checked by the service.
    const validUntil = await once(`${key}:${v[4] ?? ''}`, async () => {
      const max = (await mx.get<{ maxHours?: number }>('hr', `${V}/passes`).catch((e: unknown) => { if ([403, 404].includes(statusOf(e) ?? 0)) return { maxHours: undefined }; throw e; })).maxHours ?? 24, at = until(v[4] ?? '', max);
      if (Date.parse(at) > Date.now() + max * 3_600_000) throw refuse(ctx, `A pass lasts at most ${max} hours in this hospital. Choose an earlier time.`, `Un laissez-passer dure au plus ${max} heures dans cet hôpital. Choisissez une heure plus proche.`);
      return at;
    });
    const r = await mx.command<Pass | { pass: Pass }>('hr', 'POST', `${V}/passes`, { visitorName: v[0].trim(), phone: (v[3] ?? '').trim() || null, patientRef: v[1].trim(), wardLabel: (v[2] ?? '').trim() || null, validFrom: null, validUntil }, key).catch(told(ctx));
    const p = 'pass' in r ? r.pass : r;
    try { await step(ctx, p, 'check-in', stepKey(key, 1)); } catch (e) {
      // Reception may give passes without holding the gate: then the pass waits for the guard, and the answer says so.
      // The pass exists, so no refusal is thrown here: sending again under a new key would make a second one.
      const s = statusOf(e);
      if (s === null || afterSend(s) !== 'refused') throw e;
      return { kind: 'sent', message: `Pass made. Badge code ${p.code}. The guard lets the visitor in.|Laissez-passer créé. Code ${p.code}. L’agent de sécurité fait entrer le visiteur.` };
    }
    return { kind: 'sent', message: `Signed in. Badge code ${p.code}.|Visiteur entré. Code du badge ${p.code}.` };
  },
};
const passDoc: DocWire = {
  needs: RIGHT.visitors,
  kind: 'doc',
  load: async (ctx, row) => { const p = pass(row); return { number: p.code, facts: [['Name|Nom', p.visitorName], ['Visiting|Visite à', visiting(p)], ['Date|Date', showDate(p.checkedInAt ?? new Date().toISOString(), ctx.lang)], ['Valid until|Valable jusqu’à', showDateTime(p.validUntil, ctx.lang)]] }; },
};
const visitorsPage = (signInForm: FormWire): ScreenWire => ({
  needs: RIGHT.visitors,
  list: { load: async (ctx) => (await openPasses()).sort((a, b) => Number(late(b)) - Number(late(a)) || Number(b.status === 'CHECKED_IN') - Number(a.status === 'CHECKED_IN')).map((p) => visitorRow(p, ctx)), empty: 'No visitor inside or expected.|Aucun visiteur présent ou attendu.' },
  actions: { 'Sign a visitor in': signInForm },
  rowActions: {
    'Visitor pass': passDoc,
    'Let in|Faire entrer': { needs: RIGHT.gate, title: 'Let in|Faire entrer', submitLabel: 'Let in|Faire entrer', fields: [], when: (r) => pass(r).status === 'ISSUED', async submit({ row, key, ctx }) { await step(ctx, pass(row), 'check-in', key); return { kind: 'sent', message: 'Visitor is in.|Visiteur entré.' }; } },
    'Sign visitor out': {
      needs: RIGHT.gate,
      when: (r) => pass(r).status === 'CHECKED_IN',
      fields: [{ l: 'Badge|Badge', ty: 'select', req: true, o: ['Returned|Rendu', 'Lost|Perdu'], hint: 'The hospital’s system does not keep a lost badge: tell your manager.|Le système de l’hôpital ne garde pas un badge perdu : prévenez votre responsable.' }],
      async submit({ row, key, ctx }) { await step(ctx, pass(row), 'check-out', key); return { kind: 'sent', message: 'Visitor signed out.|Sortie du visiteur enregistrée.' }; },
    },
  },
});
export const visitors = visitorsPage(signIn);
/** At the gate the drawing also asks whether the identity card was seen. */
export const gateVisitors = visitorsPage({ ...signIn, fields: [...signIn.fields!, {
  l: 'Identity card seen|Pièce d’identité vue', ty: 'select', req: true, o: ['Yes|Oui', 'No|Non'], hint: 'Look before you answer. The hospital’s system does not keep the answer.|Regardez avant de répondre. Le système de l’hôpital ne garde pas la réponse.',
}] });
export const visitorCheck: ScreenWire = {
  needs: RIGHT.gate,
  noList: 'Visitors inside and expected are in Visitors.|Les visiteurs présents et attendus sont dans Visiteurs.',
  actions: {
    'Check visitor': {
      needs: RIGHT.gate,
      fields: [{ l: 'Badge code|Code du badge', ty: 'text', req: true }, { l: 'What to do|Que faire', ty: 'select', req: true, o: ['Only check|Vérifier seulement', 'Let in|Faire entrer', 'Sign out|Faire sortir'] }],
      async submit({ values: v, key, ctx }) {
        const code = v[0].replace(/[\s-]/g, '').toUpperCase();
        if (!/^[A-Z0-9]{8}$/.test(code)) throw refuse(ctx, 'A badge code has 8 letters and numbers.', 'Un code de badge compte 8 lettres et chiffres.');
        if (v[1] === 'Only check') {
          const p = await mx.get<Pass>('hr', `${V}/passes/${seg(code)}`).catch(unknownCode(ctx)), [en, fr] = (GATE[p.gateStatus ?? p.status] ?? '|').split('|');
          return { kind: 'sent', message: `${en}: ${join(p.visitorName, visiting(p))}.|${fr} : ${join(p.visitorName, visiting(p))}.` };
        }
        const out = v[1] === 'Sign out', p = await step(ctx, { code } as Pass, out ? 'check-out' : 'check-in', key);
        return { kind: 'sent', message: out ? `${p.visitorName} has left.|${p.visitorName} est reparti.` : `${p.visitorName} is in.|${p.visitorName} est entré.` };
      },
    },
  },
};

/* ---- staff ---- */
type Shift = { staffId: string; staffNumber: string; displayName: string; role: string | null; shiftId: string; startsAt: string; endsAt: string; state: string };
const DUTY: Record<string, { label: Bi; tone: Tone; tag?: string }> = {
  CLOCKED_IN: { label: 'In|Présent', tone: 'ok', tag: 'In' }, UPCOMING: { label: 'Expected|Attendu', tone: 'info', tag: 'Expected' }, DUE: { label: 'Absent, shift has started|Absent, le service a commencé', tone: 'bad', tag: 'Absent' },
  ON_LEAVE: { label: 'On leave|En congé', tone: 'plain' }, FINISHED: { label: 'Shift ended|Service terminé', tone: 'plain' },
};
/** The departments with a published timetable for today; null when this job may not read every timetable. The guard may, but not the staff figures. */
async function rosterUnits(date: string): Promise<string[] | null> {
  const got = await optional(mx.get<{ items?: { departmentCode: string; periodStart: string; periodEnd: string }[] }>('hr', 'hr/rosters', { status: 'PUBLISHED', size: 100 }), null);
  return got && [...new Set((got.items ?? []).filter((r) => r.periodStart <= date && r.periodEnd >= date).map((r) => r.departmentCode))];
}
/** Today's published timetable against the clock-ins: every department for those who may read them (at most 20), else the person's own. */
async function rollCall(ctx: Ctx): Promise<WireRow[]> {
  const date = hospitalToday(), unit = (code?: string) => mx.get<{ unit: { name: string }; items: Shift[] }>('hr', 'hr/rosters/shifts', { date, unit: code });
  const figures = await optional(mx.get<{ byDepartment?: { code: string; active: number }[] }>('hr', 'hr/staff-figures'), {}), staffed = (figures.byDepartment ?? []).filter((d) => d.active > 0).map((d) => d.code);
  const planned = staffed.length ? null : await rosterUnits(date), codes = planned ?? staffed;
  if (planned && !planned.length) return [];
  const some = await Promise.all(codes.slice(0, 20).map((c) => optional(unit(c), null))), units = some.filter((x): x is NonNullable<typeof x> => x !== null);
  const all = units.length ? units : [await unit()], list = all.flatMap((u) => u.items.map((s): WireRow => ({
    id: s.shiftId + s.staffId, title: s.displayName, sub: join(u.unit.name, s.role, `${showTime(s.startsAt, ctx.lang)} – ${showTime(s.endsAt, ctx.lang)}`), status: DUTY[s.state] && { label: DUTY[s.state].label, tone: DUTY[s.state].tone }, tags: DUTY[s.state]?.tag ? [DUTY[s.state].tag!] : [],
    facts: [['Staff ID|Identifiant', s.staffNumber], ['Department|Service', u.unit.name], ['Job|Fonction', s.role], ['Shift|Horaire', `${showTime(s.startsAt, ctx.lang)} – ${showTime(s.endsAt, ctx.lang)}`]], raw: s,
  })));
  // A department that could not be read is said, so that nobody takes the names below for the whole hospital.
  const [title, sub] = !units.length ? [pick(ctx, 'Only your own department is shown', 'Seul votre service est visible ici'), pick(ctx, 'Your job may not read the timetable of the others.', 'Votre fonction ne permet pas de lire le planning des autres.')]
    : [pick(ctx, 'Not every department is shown', 'Tous les services ne sont pas affichés'), pick(ctx, `${units.length} of ${codes.length} departments could be read.`, `${units.length} services sur ${codes.length} ont pu être lus.`)];
  return units.length && units.length === codes.length ? list : [{ id: 'not-all-departments', title, sub, notice: true }, ...list];
}
export const roll: ScreenWire = { needs: ['m24:roster_read', 'staff:self_profile'], list: { load: rollCall, empty: 'No shift on today’s published timetable in the departments you may see.|Aucun service au planning publié du jour dans les services que vous pouvez voir.' } };
/** At the gate the notice above may be the first line: no number beside the page's name, which would count it as a person. */
export const gateRoll: ScreenWire = { ...roll, list: { ...roll.list!, uncounted: true } };
/** Someone without a badge: the times go to human resources as a hand-written entry (source MANUAL), which they review like any other. */
const byHand: FormWire = {
  needs: ['m24:attendance_capture+staff:self_profile'],
  fields: [
    { l: 'Staff member|Agent', ty: 'select', req: true, options: async () => ((await mx.get<{ items?: { id: string; displayName: string; role?: string | null; department?: string | null }[] }>('hr', 'hr/staff-directory')).items ?? []).map((s) => ({ value: s.id, label: join(s.displayName, s.role, s.department) })) },
    { l: 'Came in at|Arrivé à', ty: 'time', req: true }, { l: 'Left at|Parti à', ty: 'time', hint: 'Leave empty if the person is still here.|Laissez vide si la personne est encore là.' },
  ],
  note: 'For someone without a badge. Look at their face and their staff card first. Human resources review the entry.|Pour un agent sans badge. Vérifiez d’abord son visage et sa carte. Les ressources humaines contrôlent la saisie.',
  async submit({ values: v, key, ctx }) {
    const body = await once(`${key}:${v[0]}:${v[1]}:${v[2] ?? ''}`, async () => {
      const today = hospitalToday(), at = (time: string) => hospitalInstant(typedDate(today), time)!, clockIn = at(v[1]), clockOut = v[2] ? at(v[2]) : null;
      if (Date.parse(clockIn) > Date.now() || (clockOut && Date.parse(clockOut) > Date.now())) throw refuse(ctx, 'This time has not come yet.', 'Cette heure n’est pas encore passée.');
      if (clockOut && Date.parse(clockOut) <= Date.parse(clockIn)) throw refuse(ctx, 'The person leaves after coming in.', 'L’heure de départ suit l’heure d’arrivée.');
      return { staffId: v[0], workDate: today, clockIn, clockOut, source: 'MANUAL' };
    });
    await mx.command('hr', 'POST', 'hr/attendance', body, key);
    return { kind: 'sent', message: 'Recorded. Human resources review it.|Enregistré. Les ressources humaines le contrôlent.' };
  },
};
export const badges: ScreenWire = {
  needs: ['m24:gate_record', 'm24:attendance_capture'],
  noList: 'Badges are read with the camera in the attendance screen. Passages already recorded are in Roll call.|Les badges se lisent avec l’appareil photo dans l’écran de présence. Les passages déjà enregistrés sont dans l’appel du personnel.',
  actions: {
    'Check badge': { needs: RIGHT.gate, kind: 'open', href: () => '/(staff)/gate-attendance?mode=badge' },
    'Enter the staff ID by hand': byHand,
  },
};

/* ---- the guard's registers ---- */
const paper = 'The hospital’s system does not keep this register yet. Use the paper register.|Le système de l’hôpital ne tient pas encore ce registre. Utilisez le registre papier.' as const;
export const gatePasses: ScreenWire = { noList: paper, actions: { 'Check a gate pass': missing(paper), 'Vehicle at the gate': missing(paper), 'Print gate register': missing(paper) } };

type Incident = { incidentId: string; number: number; category: string; severity: string; description: string; place: string | null; occurredAt: string; reportedAt: string; status: string; whoWasTold?: string | null };
const KIND: Record<string, Bi> = {
  MEDICATION_ERROR: 'Medication error|Erreur de médicament', PATIENT_FALL: 'Patient fall|Chute de patient', WRONG_PATIENT_OR_RECORD: 'Wrong patient or record|Mauvais patient ou dossier', NEEDLESTICK_INJURY: 'Needlestick injury|Piqûre accidentelle',
  EQUIPMENT_FAILURE: 'Equipment failure|Panne de matériel', MISSED_OR_DELAYED_CARE: 'Missed or delayed care|Soin oublié ou retardé', VIOLENCE_OR_ABUSE: 'Violence or abuse|Violence ou agression', NEAR_MISS: 'Near miss|Presque accident', PRIVACY_BREACH: 'Privacy breach|Atteinte à la confidentialité', OTHER: 'Other|Autre',
};
const STATE = (s: string): { label: Bi; tone: Tone } => (/CLOSED/.test(s) ? { label: 'Closed|Clos', tone: 'plain' } : /ASSIGNED|REVIEW/.test(s) ? { label: 'Being followed up|En cours de suivi', tone: 'info' } : { label: 'Reported|Signalé', tone: 'warn' });
const myIncidents = async () => (await mx.get<{ incidents: Incident[] }>('clinical', 'clinical/incidents', { scope: 'mine', limit: 50 })).incidents;
const KINDS: Bi[] = ['Theft|Vol', 'Aggression|Agression', 'Trespass|Intrusion', 'Fire or hazard|Feu ou danger', 'Lost child or patient|Enfant ou patient égaré'];
const report: FormWire = {
  needs: RIGHT.reportIncident,
  fields: [
    { l: 'Kind|Type', ty: 'select', req: true, o: KINDS }, { l: 'Where|Lieu', ty: 'text', req: true }, { l: 'What happened|Les faits', ty: 'textarea', req: true }, HARM,
    { l: 'Police called|Police appelée', ty: 'select', req: true, o: ['Yes|Oui', 'No|Non'] },
  ] satisfies WireField[],
  async submit({ values: v, key, ctx }) {
    const kind = KINDS.find((k) => k.startsWith(`${v[0]}|`))!.split('|'), description = `${pick(ctx, kind[0], kind[1])} : ${v[2].trim()}`;
    if (description.length > 1000 || v[1].trim().length > 120) throw refuse(ctx, 'Shorten what happened to 950 characters, and the place to 120.', 'Raccourcissez les faits à 950 caractères et le lieu à 120.');
    const occurredAt = await once(`${key}:at`, () => new Date().toISOString());
    const r = await mx.command<{ number?: number }>('clinical', 'POST', 'clinical/incidents', {
      commandId: key, category: v[0] === 'Aggression' ? 'VIOLENCE_OR_ABUSE' : 'OTHER', severity: harmCode(v[3]), description, place: v[1].trim(), occurredAt, whoWasTold: v[4] === 'Yes' ? pick(ctx, 'Police called', 'Police appelée') : pick(ctx, 'Police not called', 'Police non appelée'),
    }, key);
    const no = r.number ? ` IN-${r.number}` : '';
    return { kind: 'sent', message: `Incident reported${no}.|Incident signalé${no}.` };
  },
};
export const rounds: ScreenWire = {
  needs: RIGHT.incident,
  list: {
    empty: 'You have not reported an incident yet.|Vous n’avez pas encore signalé d’incident.',
    load: async (ctx) => (await myIncidents()).map((i) => ({
      id: i.incidentId, title: pick(ctx, ...((KIND[i.category] ?? `${words(i.category)}|${words(i.category)}`).split('|') as [string, string])), sub: join(`IN-${i.number}`, i.place, showDateTime(i.occurredAt, ctx.lang)), status: STATE(i.status),
      facts: [['What happened|Les faits', i.description], ['Where|Lieu', i.place], ['Date|Date', showDateTime(i.occurredAt, ctx.lang)], ['Who was told|Personnes prévenues', i.whoWasTold]], raw: i,
    })),
  },
  actions: {
    'Report an incident': report, 'Record a patrol round': missing(paper), 'Keys out or back': missing(paper), 'Lost and found': missing(paper), 'Print patrol log': missing(paper),
    'Print incident register': { needs: RIGHT.incident, kind: 'doc', load: async (ctx) => { const x = await myIncidents(); return { number: showDate(new Date().toISOString(), ctx.lang), lines: x.map((i) => [showDate(i.occurredAt, ctx.lang), KIND[i.category] ?? words(i.category), i.place ?? '', STATE(i.status).label]), totals: [['Your reports|Vos déclarations', String(x.length)]] }; } },
  },
};
export const gateHome = async () => {
  const open = await openPasses();
  return [...[{ label: 'Visitors inside past their time|Visiteurs dont l’heure est dépassée' as Bi, count: open.filter(late).length, screen: 'w-visitors', tone: 'bad' as Tone },
    { label: 'Visitors inside|Visiteurs à l’intérieur' as Bi, count: open.filter((p) => p.status === 'CHECKED_IN' && !late(p)).length, screen: 'w-visitors', tone: 'info' as Tone },
    { label: 'Visitors expected|Visiteurs attendus' as Bi, count: open.filter((p) => p.status === 'ISSUED').length, screen: 'w-visitors', tone: 'plain' as Tone }].filter((x) => x.count > 0), ...unreadIn(open)];
};
