import { mx, seg } from '../medicuria/gateway';
import { USE_MOCKS } from '../medicuria/flags';
import { currentRequestLanguage } from '../api/client';
import { hospitalInstant, hospitalToday, showTime, typedDate, wireZone } from '../drawn/wire/util';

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
export type TimetableRow = { user: { id: string | number; name: string }; role: string; place: string | null; days: Record<string, TimetableShift[]> };
export type Timetable = {
  week_start: string;
  timezone: string;
  days: string[];
  staff: TimetableRow[];
  /** null = not known (Medicuria rosters carry no attendance). */
  totals: { on_duty: number | null; scheduled_today: number; attendance: number | null; late: number | null; late_avg_minutes: number; absent: number | null; not_in_yet: number | null };
  month: { label: string; people: { user: { id: string | number; name: string }; planned: number; worked: number; late: number; absent: number; hours: number }[] };
};

function iso(d: Date) {
  return d.toISOString().slice(0, 10);
}

/** Days are counted at noon UTC, so no phone setting can move one. */
const noon = (day: string) => new Date(`${day}T12:00:00Z`);
function mondayOf(day: string) {
  const m = noon(day);
  m.setUTCDate(m.getUTCDate() - ((m.getUTCDay() + 6) % 7));
  return m;
}

function mock(week?: string): Timetable {
  const mon = mondayOf(week ?? hospitalToday());
  const days = Array.from({ length: 7 }, (_, i) => iso(new Date(mon.getTime() + i * 86400000)));
  const at = (day: string, h: number) => hospitalInstant(typedDate(day), `${h}:00`)!;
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

type RosterRow = { id: string; departmentCode: string | null; periodStart: string; periodEnd: string; status: string };
type RosterShift = { id: string; templateCode: string | null; staffId: string | null; staffNumber: string | null; familyName: string | null; startsAt: string; endsAt: string };

/**
 * Medicuria: GET hr/rosters?status=PUBLISHED (a draft, a refused or a replaced roster is nobody's duty; newest first) then GET hr/rosters/{id} for each roster overlapping the week.
 * Rosters carry no attendance, role or monthly totals, so those stay empty.
 */
async function fromRosters(week?: string): Promise<Timetable> {
  const mon = mondayOf(week ?? hospitalToday());
  const days = Array.from({ length: 7 }, (_, i) => iso(new Date(mon.getTime() + i * 86400000)));
  const first = days[0], last = days[6];
  const list = await mx.get<{ items: RosterRow[] }>('hr', 'hr/rosters', { status: 'PUBLISHED', size: 100 });
  const hit = list.items.filter((r) => r.periodStart <= last && r.periodEnd >= first);
  const rosters = await Promise.all(hit.map((r) => mx.get<RosterRow & { shifts: RosterShift[] }>('hr', `hr/rosters/${seg(r.id)}`)));
  const rows = new Map<string, TimetableRow>();
  for (const r of rosters) for (const s of r.shifts) {
    const day = hospitalToday(new Date(s.startsAt));
    if (!days.includes(day)) continue;
    const key = s.staffId ?? `open:${s.templateCode ?? ''}`;
    let row = rows.get(key);
    if (!row) {
      const name = s.familyName ? `${s.familyName}${s.staffNumber ? ` (${s.staffNumber})` : ''}` : currentRequestLanguage() === 'fr' ? 'Garde non pourvue' : 'Unfilled shift';
      row = { user: { id: key, name }, role: s.templateCode ?? '', place: r.departmentCode, days: Object.fromEntries(days.map((d) => [d, []])) };
      rows.set(key, row);
    }
    row.days[day].push({ id: s.id, role: null, starts_at: s.startsAt, ends_at: s.endsAt, department: null, consult_point: null, notes: null,
      night: Number(showTime(s.startsAt, 'en').slice(0, 2)) >= 18, attendance: null });
  }
  const today = hospitalToday();
  const scheduled = [...rows.values()].filter((r) => r.days[today]?.length).length;
  return {
    week_start: first, timezone: wireZone(), days, staff: [...rows.values()],
    totals: { on_duty: null, scheduled_today: scheduled, attendance: null, late: null, late_avg_minutes: 0, absent: null, not_in_yet: null },
    month: { label: '', people: [] },
  };
}

/** Week timetable built from Medicuria rosters. */
export async function getTimetable(week?: string): Promise<Timetable> {
  if (USE_MOCKS) return mock(week);
  return fromRosters(week);
}

export function shiftWeek(weekStart: string, by: number) {
  const d = noon(weekStart);
  d.setUTCDate(d.getUTCDate() + by * 7);
  return iso(d);
}
