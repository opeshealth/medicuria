import { mx, seg, notYet } from '../medicuria/gateway';
import { getSession } from '../shell/session';
import { ApiError } from '../api/client';
import { deskFor, SPEC, tr } from '../drawn/spec';
import { hospitalToday } from '../drawn/wire/util';

import { USE_MOCKS } from '../medicuria/flags';
import { jobTitle } from '../medicuria/jobs';
export { USE_MOCKS };

export type StaffAlert = {
  id: string;
  kind: string | null;
  title: string | null;
  body: string | null;
  speech: string | null;
  sound: string | null;
  priority: string | null;
  queue_id: string | null;
  url: string | null;
  read_at: string | null;
  created_at: string | null;
};
export type Shift = {
  id: string;
  role: string;
  starts_at: string;
  ends_at: string;
  department: { id: string; name: string } | null;
  consult_point: { id: string; name: string } | null;
  notes: string | null;
  /** Present / late / absent from clock-ins (null on old servers). */
  attendance?: { status: 'upcoming' | 'present' | 'late' | 'not_in_yet' | 'absent'; clocked_in_at: string | null; late_minutes: number } | null;
};
export type Duty = { on_duty: boolean; clocked_in_at: string | null };
export type Me = { name: string; email: string; role: string };
export type Security = {
  two_factor?: { enabled: boolean; required: boolean; confirmed_at: string | null; recovery_codes_left: number };
} & Record<string, unknown>;

const now = Date.now();
const delay = <T,>(v: T, ms = 300) => new Promise<T>((r) => setTimeout(() => r(v), ms));
let mockAlerts: StaffAlert[] = [
  { id: 'a1', kind: 'called', title: 'Ticket A-014 waiting', body: 'Acuity: urgent. Room 3.', speech: 'Ticket A 14, urgent, room 3', sound: null, priority: 'high', queue_id: null, url: null, read_at: null, created_at: new Date(now - 60000).toISOString() },
  { id: 'a2', kind: 'moved', title: 'Patient moved', body: 'Ticket B-002 moved to room 5.', speech: null, sound: null, priority: 'normal', queue_id: null, url: null, read_at: new Date().toISOString(), created_at: new Date(now - 3600000).toISOString() },
];
let mockDuty: Duty = { on_duty: false, clocked_in_at: null };

/** One row of operations-core GET connectors/M37/inbox. */
type InboxRow = { item_id: string; title: string | null; body: string | null; severity: string | null; reference: string | null; template_ref: string | null; state: string | null; local_escalated_at: string | null; created_at: string | null; read_at: string | null; acknowledged_at: string | null };
const inbox = () => mx.get<InboxRow[]>('operations', 'operations/connectors/M37/inbox', { limit: 50 });
const toAlert = (r: InboxRow): StaffAlert => ({
  id: r.item_id, kind: r.template_ref, title: r.title, body: r.body ?? r.reference, speech: null, sound: null,
  // The service says LOW, MEDIUM, HIGH or CRITICAL; the pages and their words use small letters.
  priority: r.severity?.toLowerCase() ?? (r.state === 'ESCALATED' || r.local_escalated_at ? 'high' : null), queue_id: null, url: null,
  read_at: r.read_at ?? r.acknowledged_at, created_at: r.created_at,
});

/** Shown in red, above the others. */
export const isUrgentAlert = (a: StaffAlert) => ['emergency', 'critical', 'high'].includes(a.priority ?? '');

/** Medicuria notification inbox: GET operations/connectors/M37/inbox. */
export async function getAlerts(): Promise<StaffAlert[]> {
  if (USE_MOCKS) return mockAlerts;
  return (await inbox()).map(toAlert);
}

/** POST /notifications/read; omit ids to mark all. */
export async function markRead(ids?: string[]): Promise<number> {
  if (USE_MOCKS) {
    mockAlerts = mockAlerts.map((a) => (!ids || ids.includes(a.id) ? { ...a, read_at: new Date().toISOString() } : a));
    return ids?.length ?? mockAlerts.length;
  }
  // Reading is not acknowledging: a critical message is acknowledged on its own, on the Messages page, with the note the hospital asks for.
  const targets = ids ?? (await inbox()).filter((r) => !r.read_at).map((r) => r.item_id);
  if (targets.length) await mx.command<void>('operations', 'POST', 'operations/connectors/M37/inbox/read', { itemIds: targets });
  return targets.length;
}

/** GET /roster/my-shifts (scope roster:write). */
export async function getMyShifts(): Promise<{ shifts: Shift[]; recent: Shift[]; duty: Duty; /** false: only today could be read, so nothing may be said about the other days */ weekKnown: boolean }> {
  if (USE_MOCKS) {
    const d = (h: number) => new Date(now + h * 3600000).toISOString();
    return {
      weekKnown: true,
      duty: mockDuty,
      shifts: [
        { id: 's1', role: 'nurse', starts_at: d(2), ends_at: d(10), department: { id: 'd', name: 'Emergency' }, consult_point: null, notes: null },
        { id: 's2', role: 'nurse', starts_at: d(26), ends_at: d(34), department: { id: 'd', name: 'Emergency' }, consult_point: { id: 'c', name: 'Room 3' }, notes: 'Handover 07:30' },
      ],
      recent: [
        { id: 'r1', role: 'nurse', starts_at: d(-22), ends_at: d(-14), department: { id: 'd', name: 'Emergency' }, consult_point: null, notes: null, attendance: { status: 'late', clocked_in_at: d(-21.7), late_minutes: 18 } },
        { id: 'r2', role: 'nurse', starts_at: d(-46), ends_at: d(-38), department: { id: 'd', name: 'Emergency' }, consult_point: null, notes: null, attendance: { status: 'present', clocked_in_at: d(-46), late_minutes: 0 } },
      ],
    };
  }
  // GET hr/me/workday gives today's shifts and attendance; the published roster gives the week before and the week ahead.
  let w: Workday;
  try {
    w = await mx.get<Workday>('hr', 'hr/me/workday');
  } catch (e) {
    // HR finds the staff record from the signed-in account; an account HR has not linked to a staff record is refused.
    if (e instanceof ApiError && e.status === 403) throw new NotLinkedToHr();
    throw e;
  }
  const role = getSession().role ?? '';
  const open = (w.attendance ?? []).find((a) => a.startsAt && !a.endsAt) ?? null;
  const onSite = !!w.lastGate && !w.lastGate.exitedAt;
  const week = await myWeek().catch(() => null);
  const shifts: Shift[] = week
    ? week.map((s) => ({
      id: s.id, role, starts_at: s.startsAt, ends_at: s.endsAt, department: s.departmentName ? { id: s.departmentName, name: s.departmentName } : null, consult_point: null, notes: null,
      // A shift without a clock record is not called an absence: Human Resources decides what it was.
      attendance: s.arrivedAt ? { status: s.minutesLate ? 'late' : 'present', clocked_in_at: s.arrivedAt, late_minutes: s.minutesLate ?? 0 } : null,
    }))
    : (w.shifts ?? []).map((s) => ({
      id: `${s.startsAt}`, role, starts_at: s.startsAt, ends_at: s.endsAt, department: null, consult_point: null, notes: null,
    }));
  const byStart = (a: Shift, b: Shift) => Date.parse(a.starts_at) - Date.parse(b.starts_at);
  return {
    weekKnown: !!week,
    shifts: shifts.filter((s) => Date.parse(s.ends_at) >= Date.now()).sort(byStart),
    recent: shifts.filter((s) => Date.parse(s.ends_at) < Date.now()).sort((a, b) => byStart(b, a)),
    duty: { on_duty: !!open || onSite, clocked_in_at: open?.startsAt ?? (onSite ? w.lastGate!.enteredAt : null) },
  };
}

type WeekShift = { id: string; startsAt: string; endsAt: string; departmentName: string | null; arrivedAt: string | null; minutesLate: number | null };
/** GET hr/staff/{id}/work: my own published shifts, seven days back and six days ahead. */
async function myWeek(): Promise<WeekShift[]> {
  const id = (await hrProfile()).employment?.id;
  if (!id) throw new NotLinkedToHr();
  const day = (n: number) => hospitalToday(new Date(Date.now() + n * 86400000));
  return (await mx.get<{ shifts?: WeekShift[] }>('hr', `hr/staff/${seg(id)}/work`, { from: day(-7), to: day(6) })).shifts ?? [];
}

/** The desk the person works at, in words: never the code of the role. */
export const jobName = (lang: 'en' | 'fr') => { const s = getSession(), id = deskFor(s); return id ? tr(jobTitle(s?.job, id) ?? SPEC.desks[id].name, lang) : ''; };

/** The account is not linked to an HR staff record (HR links it: Staff record -> sign-in account). */
export class NotLinkedToHr extends Error {
  constructor() { super('not_linked_to_hr'); }
}

type Workday = {
  staffNumber: string; date: string; timeZone: string;
  shifts: { startsAt: string; endsAt: string; status: string | null }[];
  attendance: { startsAt: string | null; endsAt: string | null; status: string | null }[];
  lastGate: { enteredAt: string; exitedAt: string | null } | null;
};
/** hr-payroll-core GET hr/me/profile. */
type HrProfile = {
  linked: boolean;
  employment?: { id?: string; givenName?: string | null; familyName?: string | null; staffNumber?: string | null; departmentName?: string | null; positionTitle?: string | null };
  profile?: { preferredName?: string | null; workPhone?: string | null; personalPhone?: string | null; workEmail?: string | null; personalEmail?: string | null; addressLine?: string | null; city?: string | null; region?: string | null; country?: string | null; emergencyName?: string | null; emergencyRelationship?: string | null; emergencyPhone?: string | null; languages?: string[] | null; consultationPoints?: string[] | null; version?: number } | null;
  credentials?: { kind?: string; title?: string | null; number?: string | null; status?: string | null }[];
};
const hrProfile = () => mx.get<HrProfile>('hr', 'hr/me/profile');
function toStaffProfile(p: HrProfile): StaffProfile {
  if (!p.linked) throw new NotLinkedToHr();
  const e = p.employment ?? {}, c = p.profile ?? {};
  const full = [e.givenName, e.familyName].filter(Boolean).join(' ');
  const licence = (p.credentials ?? []).find((x) => x.kind && /licen[cs]e|registration/i.test(x.kind));
  return {
    name: c.preferredName || full, email: c.workEmail ?? c.personalEmail ?? '', role: getSession().role ?? '',
    // Exactly what a save writes back: the work number and the address line. The private number and the town stay as HR holds them.
    phone: c.workPhone ?? null, photo: null,
    address: c.addressLine ?? null,
    professional_field: e.positionTitle ?? null, specialty: e.departmentName ?? null, license_number: licence?.number ?? null,
  };
}

export type StaffProfile = {
  name: string; email: string; role: string; phone: string | null; photo: string | null;
  about?: string | null; address?: string | null; marital_status?: string | null; religion?: string | null;
  professional_field?: string | null; specialty?: string | null; license_number?: string | null; years_experience?: number | null;
};

/** GET /me/profile (scope profile, staff). */
export async function getStaffProfile(): Promise<StaffProfile> {
  if (USE_MOCKS) return delay({ name: 'Nurse Demo', email: 'nurse@example.test', role: 'nurse', phone: '+237670000000', photo: null });
  return toStaffProfile(await hrProfile());
}

/** PUT /me/profile (scope profile, staff). */
export async function updateStaffProfile(r: { name: string; phone?: string; photo?: string | null; about?: string; address?: string; marital_status?: string; religion?: string; professional_field?: string; specialty?: string; license_number?: string; years_experience?: number }): Promise<StaffProfile> {
  if (USE_MOCKS) return delay({ name: r.name, email: 'nurse@example.test', role: 'nurse', phone: r.phone ?? null, photo: r.photo ?? null });
  // Medicuria POST hr/me/profile saves contact details only (preferred name, work phone, address line); the rest stays as HR holds it.
  const cur = await hrProfile();
  if (!cur.linked) throw new NotLinkedToHr();
  // No contact details saved yet: the service starts at version 0.
  const c: NonNullable<HrProfile['profile']> = cur.profile ?? {};
  await mx.command('hr', 'POST', 'hr/me/profile', {
    expectedVersion: c.version ?? 0, preferredName: r.name, workPhone: (r.phone ?? c.workPhone) || null, personalPhone: c.personalPhone ?? null,
    workEmail: c.workEmail ?? null, personalEmail: c.personalEmail ?? null, addressLine: (r.address ?? c.addressLine) || null,
    city: c.city ?? null, region: c.region ?? null, country: c.country ?? null, emergencyName: c.emergencyName ?? null,
    emergencyRelationship: c.emergencyRelationship ?? null, emergencyPhone: c.emergencyPhone ?? null,
    languages: c.languages ?? [], consultationPoints: c.consultationPoints ?? [],
  });
  return toStaffProfile(await hrProfile());
}
export async function setDuty(on: boolean): Promise<Duty> {
  if (USE_MOCKS) return (mockDuty = { on_duty: on, clocked_in_at: on ? new Date().toISOString() : null });
  return notYet('switching yourself on or off duty (Medicuria records attendance at the gate)');
}

/** My performance (Reports & analytics): personal KPIs + a bucketed series. */
export type Period = 'day' | 'week' | 'month' | 'year';
export type PerformanceKpi = { key: string; value: number };
export type Performance = {
  role: string;
  period: Period;
  from: string;
  to: string;
  kpis: PerformanceKpi[];
  series: { from: string; value: number }[];
};

/** GET /me/performance?period=day|week|month|year (scope profile, every staff role). */
export async function getPerformance(period: Period): Promise<Performance> {
  const delay = <T,>(v: T, ms = 300) => new Promise<T>((r) => setTimeout(() => r(v), ms));
  if (USE_MOCKS) {
    const pts = period === 'day' ? 6 : period === 'week' ? 7 : period === 'month' ? 30 : 12;
    return delay({
      role: 'nurse', period,
      from: new Date().toISOString(), to: new Date().toISOString(),
      kpis: [{ key: 'vitals', value: 18 }, { key: 'shifts', value: 2 }],
      series: Array.from({ length: pts }, (_, i) => ({ from: new Date(now - (pts - i) * 3600000).toISOString(), value: (i * 3) % 5 })),
    });
  }
  return notYet('personal performance figures');
}

/** GET /me (scope profile). */
export async function getMe(): Promise<Me> {
  if (USE_MOCKS) return { name: 'Nurse Demo', email: 'nurse@example.test', role: 'nurse' };
  const p = await getStaffProfile();
  return { name: p.name, email: p.email, role: getSession().role ?? '' };
}

/** GET /account/security (scope profile). */
export async function getSecurity(): Promise<Security> {
  if (USE_MOCKS) return { two_factor: { enabled: true, required: true, confirmed_at: new Date().toISOString(), recovery_codes_left: 8 } };
  return notYet('two-step sign-in settings in the app (managed on the Medicuria sign-in page)');
}

export async function logout(): Promise<void> {
  // Medicuria tokens expire on their own; nothing to call on the server.
  return;
}
