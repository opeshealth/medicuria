/** Clock records: accepted, corrected or refused by human resources or payroll, and typed in for someone whose badge was not read (hr/attendance). */
import type { Ctx, FormWire } from '../types';
import { hospitalInstant, hospitalToday, showTime, typedDate } from '../util';
import { field, iso, path, post, raw, sent, short, staffField, t } from './base';

const clock = (v: unknown, ctx: Ctx) => showTime(t(v) || null, ctx.lang === 'fr' ? 'fr' : 'en');
const nextDay = (d: string) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
/** In and out of one working day. A night shift ends the next morning. */
function span(day: string, from: string, to: string) {
  const clockIn = hospitalInstant(typedDate(day), from);
  let clockOut = hospitalInstant(typedDate(day), to);
  if (clockIn && clockOut && clockOut <= clockIn) clockOut = hospitalInstant(typedDate(nextDay(day)), to);
  return { clockIn, clockOut };
}
export const decideHours: FormWire & { when: (row: Parameters<typeof raw>[0]) => boolean } = {
  title: 'Accept or correct|Accepter ou corriger', submitLabel: 'Save|Enregistrer', when: (row) => ['CAPTURED', 'DISPUTED'].includes(t(raw(row).status)),
  fields: [
    field('Decision|Décision', 'select', { o: ['Accept as recorded|Accepter tel quel', 'Correct the hours|Corriger les heures', 'Do not pay|Ne pas payer'] }), field('Time in|Heure d’entrée', 'time', { when: (v) => v[0] === 'Correct the hours' }),
    field('Time out|Heure de sortie', 'time', { when: (v) => v[0] === 'Correct the hours' }), field('Evidence or reason|Preuve ou motif', 'text'),
  ],
  initial: (ctx, row) => ({ 1: clock(raw(row).clockIn, ctx), 2: clock(raw(row).clockOut, ctx) }),
  check: (v, _c, row) => (v[0] !== 'Correct the hours' && raw(row).status === 'DISPUTED' ? ['These hours are disputed: correct them first.|Ces heures sont contestées : corrigez-les d’abord.'] : short(v[3])),
  async submit({ values: v, row, key, ctx }) {
    const r = raw(row), url = (x: string) => path('hr/attendance', r.id, x);
    if (v[0] === 'Correct the hours') {
      await post(ctx, 'hr', url('correction'), { expectedVersion: r.version, ...span(t(r.workDate), v[1], v[2]), note: v[3] }, key);
      return sent('Corrected. Another person approves the new hours.|Corrigé. Une autre personne valide les nouvelles heures.');
    }
    await post(ctx, 'hr', url('decision'), { expectedVersion: r.version, approve: v[0] === 'Accept as recorded', note: v[3] }, key);
    return sent();
  },
};
export const recordHours: FormWire = {
  title: 'Record attendance|Saisir un pointage', submitLabel: 'Save|Enregistrer', note: 'Another person approves these hours before they are paid.|Une autre personne valide ces heures avant le paiement.',
  fields: [staffField(), field('Date|Date', 'date'), field('Time in|Heure d’entrée', 'time'), field('Time out|Heure de sortie', 'time')], initial: () => ({ 1: typedDate(hospitalToday()) }),
  check: (v) => {
    const day = iso(v[1]); if (!day) return [];
    const { clockIn, clockOut } = span(day, v[2], v[3]), now = new Date().toISOString();
    return (clockIn && clockIn > now) || (clockOut && clockOut > now) ? ['These hours are not over yet.|Ces heures ne sont pas encore terminées.'] : [];
  },
  async submit({ values: v, key, ctx }) {
    const day = iso(v[1]) ?? '';
    await post(ctx, 'hr', 'hr/attendance', { staffId: v[0], workDate: day, ...span(day, v[2], v[3]), source: 'MANUAL' }, key);
    return sent();
  },
};
