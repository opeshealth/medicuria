/** The person's own profile, alerts and shifts. */
import { mx, seg, notYet } from '../medicuria/gateway';
import { getSession } from '../shell/session';
import { ApiError } from '../api/client';
import { deskFor, SPEC, tr } from '../drawn/spec';
import { hospitalToday } from '../drawn/wire/util';

import { jobTitle } from '../medicuria/jobs';
import { moduleIsOff } from '../medicuria/modulesOff';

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
  return (await inbox()).map(toAlert);
}

/** POST /notifications/read; omit ids to mark all. */
export async function markRead(ids?: string[]): Promise<number> {
  // Reading is not acknowledging: a critical message is acknowledged on its own, on the Messages page, with the note the hospital asks for.
  const targets = ids ?? (await inbox()).filter((r) => !r.read_at).map((r) => r.item_id);
  if (targets.length) await mx.command<void>('operations', 'POST', 'operations/connectors/M37/inbox/read', { itemIds: targets });
  return targets.length;
}

/** GET /roster/my-shifts (scope roster:write). */
export async function getMyShifts(): Promise<{ shifts: Shift[]; recent: Shift[]; duty: Duty; /** false: only today could be read, so nothing may be said about the other days */ weekKnown: boolean }> {
  // GET hr/me/workday gives today's shifts and attendance; the published roster gives the week before and the week ahead.
  let w: Workday;
  try {
    w = await mx.get<Workday>('hr', 'hr/me/workday');
  } catch (e) {
    // HR finds the staff record from the signed-in account; an account HR has not linked to a staff record is refused.
    if (e instanceof ApiError && e.status === 403 && !moduleIsOff('M24')) throw new NotLinkedToHr();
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
  return toStaffProfile(await hrProfile());
}

/** PUT /me/profile (scope profile, staff). */
export async function updateStaffProfile(r: { name: string; phone?: string; photo?: string | null; about?: string; address?: string; marital_status?: string; religion?: string; professional_field?: string; specialty?: string; license_number?: string; years_experience?: number }): Promise<StaffProfile> {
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

  return notYet('personal performance figures');
}

/** GET /me (scope profile). */
export async function getMe(): Promise<Me> {
  const p = await getStaffProfile();
  return { name: p.name, email: p.email, role: getSession().role ?? '' };
}

