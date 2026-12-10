import { api } from '../api/client';

export const USE_MOCKS = process.env.EXPO_PUBLIC_USE_MOCKS === '1';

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

/** GET /notifications (scope notifications). */
export async function getAlerts(): Promise<StaffAlert[]> {
  if (USE_MOCKS) return mockAlerts;
  return (await api.get<{ data: StaffAlert[] }>('notifications')).data;
}

/** POST /notifications/read; omit ids to mark all. */
export async function markRead(ids?: string[]): Promise<number> {
  if (USE_MOCKS) {
    mockAlerts = mockAlerts.map((a) => (!ids || ids.includes(a.id) ? { ...a, read_at: new Date().toISOString() } : a));
    return ids?.length ?? mockAlerts.length;
  }
  return (await api.post<{ data: { marked: number } }>('notifications/read', ids ? { ids } : {})).data.marked;
}

/** GET /roster/my-shifts (scope roster:write). */
export async function getMyShifts(): Promise<{ shifts: Shift[]; recent: Shift[]; duty: Duty }> {
  if (USE_MOCKS) {
    const d = (h: number) => new Date(now + h * 3600000).toISOString();
    return {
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
  const r = await api.get<{ data: Shift[]; recent?: Shift[]; meta: Duty }>('roster/my-shifts');
  return { shifts: r.data, recent: r.recent ?? [], duty: r.meta };
}

export type StaffProfile = {
  name: string; email: string; role: string; phone: string | null; photo: string | null;
  about?: string | null; address?: string | null; marital_status?: string | null; religion?: string | null;
  professional_field?: string | null; specialty?: string | null; license_number?: string | null; years_experience?: number | null;
};

/** GET /me/profile (scope profile, staff). */
export async function getStaffProfile(): Promise<StaffProfile> {
  if (USE_MOCKS) return delay({ name: 'Nurse Demo', email: 'nurse@example.test', role: 'nurse', phone: '+237670000000', photo: null });
  return (await api.get<{ data: StaffProfile }>('me/profile')).data;
}

/** PUT /me/profile (scope profile, staff). */
export async function updateStaffProfile(r: { name: string; phone?: string; photo?: string | null; about?: string; address?: string; marital_status?: string; religion?: string; professional_field?: string; specialty?: string; license_number?: string; years_experience?: number }): Promise<StaffProfile> {
  if (USE_MOCKS) return delay({ name: r.name, email: 'nurse@example.test', role: 'nurse', phone: r.phone ?? null, photo: r.photo ?? null });
  return (await api.put<{ data: StaffProfile }>('me/profile', r)).data;
}
export async function setDuty(on: boolean): Promise<Duty> {
  if (USE_MOCKS) return (mockDuty = { on_duty: on, clocked_in_at: on ? new Date().toISOString() : null });
  return (await api.post<{ data: Duty }>('roster/duty', { on_duty: on })).data;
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
  return (await api.get<{ data: Performance }>(`me/performance?period=${period}`)).data;
}

/** GET /me (scope profile). */
export async function getMe(): Promise<Me> {
  if (USE_MOCKS) return { name: 'Nurse Demo', email: 'nurse@example.test', role: 'nurse' };
  return (await api.get<{ data: Me }>('me')).data;
}

/** GET /account/security (scope profile). */
export async function getSecurity(): Promise<Security> {
  if (USE_MOCKS) return { two_factor: { enabled: true, required: true, confirmed_at: new Date().toISOString(), recovery_codes_left: 8 } };
  return (await api.get<{ data: Security }>('account/security')).data;
}

export async function logout(): Promise<void> {
  if (USE_MOCKS) return;
  await api.post('auth/logout');
}
