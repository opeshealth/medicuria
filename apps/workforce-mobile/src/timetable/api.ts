import { api } from '../api/client';

export type AttendanceStatus = 'upcoming' | 'present' | 'late' | 'not_in_yet' | 'absent';
export type Attendance = { status: AttendanceStatus; clocked_in_at: string | null; late_minutes: number };
export type TimetableShift = {
  id: number | string;
  role: string | null;
  starts_at: string;
  ends_at: string;
  department: { id: string; name: string } | null;
  consult_point: { id: string; name: string } | null;
  notes: string | null;
  night?: boolean;
  attendance: Attendance | null;
};
export type TimetableRow = { user: { id: number; name: string }; role: string; place: string | null; days: Record<string, TimetableShift[]> };
export type Timetable = {
  week_start: string;
  timezone: string;
  days: string[];
  staff: TimetableRow[];
  totals: { on_duty: number; scheduled_today: number; attendance: number | null; late: number; late_avg_minutes: number; absent: number; not_in_yet: number };
  month: { label: string; people: { user: { id: number; name: string }; planned: number; worked: number; late: number; absent: number; hours: number }[] };
};

const USE_MOCKS = process.env.EXPO_PUBLIC_USE_MOCKS === '1';

function iso(d: Date) {
  return d.toISOString().slice(0, 10);
}

function mondayOf(d: Date) {
  const m = new Date(d);
  m.setHours(12, 0, 0, 0);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}

function mock(week?: string): Timetable {
  const mon = mondayOf(week ? new Date(`${week}T12:00:00`) : new Date());
  const days = Array.from({ length: 7 }, (_, i) => iso(new Date(mon.getTime() + i * 86400000)));
  const at = (day: string, h: number) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00`).toISOString();
  const shift = (day: string, from: number, to: number, status: AttendanceStatus | null, late = 0): TimetableShift => ({
    id: `${day}-${from}`, role: null, starts_at: at(day, from), ends_at: at(day, to), department: null, consult_point: null, notes: null,
    night: from >= 18, attendance: status ? { status, clocked_in_at: null, late_minutes: late } : null,
  });
  const row = (id: number, name: string, role: string, place: string, plan: (TimetableShift | null)[]): TimetableRow => ({
    user: { id, name }, role, place, days: Object.fromEntries(days.map((d, i) => [d, plan[i] ? [plan[i] as TimetableShift] : []])),
  });
  return {
    week_start: days[0], timezone: 'Africa/Douala', days,
    staff: [
      row(1, 'Dr Ada Mbeki', 'doctor', 'Room 3', [shift(days[0], 7, 19, 'present'), shift(days[1], 7, 19, 'late', 18), null, shift(days[3], 7, 19, 'present'), shift(days[4], 7, 19, 'upcoming'), null, null]),
      row(2, 'Grace Etuk', 'nurse', 'Triage', [shift(days[0], 19, 7, 'present'), shift(days[1], 19, 7, 'present'), null, shift(days[3], 7, 19, 'present'), shift(days[4], 7, 19, 'upcoming'), shift(days[5], 7, 19, 'upcoming'), null]),
      row(3, 'Dr Kwame Osei', 'doctor', 'Room 5', [shift(days[0], 7, 19, 'present'), shift(days[1], 7, 19, 'absent'), shift(days[2], 7, 19, 'present'), shift(days[3], 7, 19, 'not_in_yet'), null, shift(days[5], 19, 7, 'upcoming'), shift(days[6], 19, 7, 'upcoming')]),
    ],
    totals: { on_duty: 14, scheduled_today: 22, attendance: 94, late: 3, late_avg_minutes: 14, absent: 1, not_in_yet: 1 },
    month: {
      label: 'October',
      people: [
        { user: { id: 3, name: 'Dr Kwame Osei' }, planned: 18, worked: 16, late: 1, absent: 1, hours: 171 },
        { user: { id: 1, name: 'Dr Ada Mbeki' }, planned: 18, worked: 17, late: 2, absent: 0, hours: 198 },
        { user: { id: 2, name: 'Grace Etuk' }, planned: 18, worked: 18, late: 0, absent: 0, hours: 216 },
      ],
    },
  };
}

/** GET /roster/timetable (admin, scope roster:write). */
export async function getTimetable(week?: string): Promise<Timetable> {
  if (USE_MOCKS) return mock(week);
  const r = await api.get<{ data: Timetable }>(`roster/timetable${week ? `?week=${week}` : ''}`);
  return r.data;
}

export function shiftWeek(weekStart: string, by: number) {
  const d = new Date(`${weekStart}T12:00:00`);
  d.setDate(d.getDate() + by * 7);
  return iso(d);
}
