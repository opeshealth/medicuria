/** Staff attendance of a month for the whole hospital: the clock records of human resources, grouped by person. */
import { mx } from '../../../medicuria/gateway';
import type { Ctx, DocData, WireRow } from '../types';
import { hospitalToday, showDate } from '../util';
import { bi, every, n, path, raw, status, t, when, day, type Rec } from './base';
import { ATTENDANCE } from './hr';

export type Person = { id: string; name: string; number: string; days: number; minutes: number; open: number; disputed: number; waiting: number };
const PAGES = 10;
export const hours = (m: number) => `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')}`;
export const monthOf = (back = 0) => { const [y, m] = hospitalToday().split('-').map(Number), d = new Date(Date.UTC(y, m - 1 - back, 1)); return d.toISOString().slice(0, 7); };
export function monthSpan(month: string) {
  const [y, m] = month.split('-').map(Number), last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10), today = hospitalToday();
  return { from: `${month}-01`, to: last > today ? today : last };
}
/** A record that was corrected is left out: its correction is counted instead. */
export function byPerson(records: Rec[]): Person[] {
  const m = new Map<string, Person & { seen: Set<string> }>();
  for (const r of records) {
    if (r.status === 'CORRECTED') continue;
    const id = t(r.staffId), p = m.get(id) ?? { id, name: t(r.familyName) || t(r.staffNumber), number: t(r.staffNumber), days: 0, minutes: 0, open: 0, disputed: 0, waiting: 0, seen: new Set<string>() };
    p.seen.add(t(r.workDate)); p.days = p.seen.size;
    if (r.clockOut) p.minutes += Math.max(0, (Date.parse(t(r.clockOut)) - Date.parse(t(r.clockIn))) / 60000); else p.open++;
    if (r.status === 'DISPUTED') p.disputed++; else if (r.status === 'CAPTURED' && r.clockOut) p.waiting++;
    m.set(id, p);
  }
  return [...m.values()].map(({ seen: _seen, ...p }) => p).sort((a, b) => a.name.localeCompare(b.name));
}
export async function readMonth(month: string): Promise<{ people: Person[]; all: boolean }> {
  const s = monthSpan(month), records = await every('hr/attendance', { from: s.from, to: s.to }, PAGES);
  return { people: byPerson(records), all: records.length < PAGES * 100 };
}
export type Work = { shifts?: Rec[]; attendance?: Rec[] | null; totals?: Record<string, unknown> };
export const readWork = (staffId: string, month: string) => { const s = monthSpan(month); return mx.get<Work>('hr', path('hr/staff', staffId, 'work'), { from: s.from, to: s.to }); };
export const personRow = (p: Person, month: string): WireRow => ({ id: `attendance:${p.id}:${month}`, title: p.name, sub: p.number, raw: { id: p.id, version: 0, month } });
const monthWords = (month: string, ctx: Ctx) => { const s = monthSpan(month); return `${showDate(s.from, ctx.lang)} – ${showDate(s.to, ctx.lang)}`; };

/** The month as a line, so that the printed sheet knows which month was on the screen. */
export const monthRow = (month: string): WireRow => ({ id: `attendance:month:${month}`, title: month, raw: { id: month, version: 0, month } });
/** Everyone on one sheet: the month chosen on the page, or the current one. */
export async function printAll(ctx: Ctx, row: WireRow | null = null): Promise<DocData> {
  const month = t(raw(row).month) || monthOf(), { people, all } = await readMonth(month);
  return { number: monthWords(month, ctx), head: ['Staff|Agent', 'Days present|Jours présents', 'Hours|Heures', 'To check|À vérifier'], lines: people.map((p) => [p.name, String(p.days), hours(p.minutes), String(p.open + p.disputed)]), text: all ? [] : [bi('Only the latest 1000 clock records are counted.|Seuls les 1000 derniers pointages sont comptés.', ctx.lang)] };
}
/** One person's statement, from the same figures human resources sees. */
export async function printPerson(ctx: Ctx, row: WireRow | null): Promise<DocData> {
  const r = raw(row), month = t(r.month), w = await readWork(r.id, month);
  return {
    number: monthWords(month, ctx), facts: [['Staff member|Agent', row?.title], ['Staff number|Matricule', row?.sub]], head: ['Day|Jour', 'In|Entrée', 'Out|Sortie', 'State|État'],
    lines: (w.attendance ?? []).map((a) => [day(a.workDate, ctx.lang), when(a.clockIn, ctx.lang), when(a.clockOut, ctx.lang), status(ATTENDANCE, a.status)?.label ?? '']),
    totals: [['Hours worked|Heures travaillées', hours(n(w.totals?.minutesWorked) ?? 0)], ['Hours planned|Heures prévues', hours(n(w.totals?.minutesPlanned) ?? 0)], ['Late arrivals|Retards', t(w.totals?.lateArrivals ?? 0)]],
  };
}
