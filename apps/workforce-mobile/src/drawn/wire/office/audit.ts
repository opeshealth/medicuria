/** The search of the audit trail (audit-core GET /audit/activity): by person, days and result. Each reading is itself recorded by the service. */
import { ApiError } from '../../../api/client';
import { mx } from '../../../medicuria/gateway';
import type { Bi } from '../../spec';
import type { Ctx, FormWire, Option, ScreenWire, WireRow } from '../types';
import { daysAfter, hospitalInstant, hospitalToday, isoDate, join, showDate, typedDate } from '../util';
import { ask, bi, directory, field, maybe, names, own, refuse, sent, status, t, when, type Rec, type Words } from './base';

const MOST = 100;
const PAGE = '/(staff)/desk/w-audit-search';
const RESULT: Words = { SUCCESS: ['Done|Fait', 'ok'], DENIED: ['Refused|Refusé', 'bad'], ERROR: ['Failed|Échec', 'bad'] };
const codeOf = (label: string) => Object.keys(RESULT).find((k) => RESULT[k][0].split('|')[0] === label);
const action = (v: unknown) => own({}, t(v).replace(/[.:]/g, ' '));

/** The last search, kept in memory only and shown only to the person who made it: phones are shared. */
type Asked = { userId: string; staff: string; from: string; to: string; result: string };
let last: Asked | null = null;
/** The answer read when the search was sent: the page shows it once, so one search is one reading in the trail. */
let ready: Found | null = null;

type Found = { items?: { eventId: string; occurredAt: string; actorRef: string; action: string; outcome: string }[]; nextCursor?: string | null };
const read = (q: Asked) => mx.get<Found>('audit', 'audit/activity', {
  staff: q.staff, from: hospitalInstant(typedDate(q.from), '00:00') ?? undefined, to: q.to ? hospitalInstant(typedDate(daysAfter(q.to, 1)), '00:00') ?? undefined : undefined, outcome: q.result, limit: MOST,
});
async function found(ctx: Ctx, q: Asked): Promise<WireRow[]> {
  const had = ready; ready = null;
  const [r, who] = await Promise.all([had ?? ask(ctx, () => read(q)), names()]);
  const days = `${showDate(q.from, ctx.lang)} – ${showDate(q.to || hospitalToday(), ctx.lang)}`;
  const about: WireRow = {
    id: 'search', notice: true, title: join(q.staff ? who(q.staff) || bi('One member of staff|Un agent', ctx.lang) : bi('All staff|Tout le personnel', ctx.lang), days, q.result && bi(RESULT[q.result][0], ctx.lang)),
    sub: r.nextCursor ? bi(`Only the latest ${MOST} are listed: choose fewer days|Seuls les ${MOST} plus récents sont listés : choisissez moins de jours`, ctx.lang) : undefined,
  };
  return [about, ...(r.items ?? []).map((e): WireRow => ({
    id: e.eventId, title: action(e.action), sub: join(who(e.actorRef), when(e.occurredAt, ctx.lang)), status: status(RESULT, e.outcome), facts: [['By|Par', who(e.actorRef)], ['When|Quand', when(e.occurredAt, ctx.lang)]], raw: e,
  }))];
}
const latest = async (ctx: Ctx): Promise<WireRow[]> => (await mx.get<Rec[]>('audit', 'audit/events', { limit: 50, offset: 0 })).map((r) => ({
  id: r.id, title: action(r.action), sub: when(r.occurred_at, ctx.lang), status: status(RESULT, r.outcome),
  facts: [['Order in the trail|Rang dans le journal', t(r.sequence)], ['Recorded|Enregistré', when(r.recorded_at, ctx.lang)]], raw: r,
}));

const people = async (): Promise<Option[]> => (await directory()).filter((p) => p.userRef).map((p) => ({ value: t(p.userRef), label: join(p.displayName, p.role, p.department) }));
const search: FormWire = {
  note: 'The search itself is written in the audit trail. A patient is searched on the hospital computer.|La recherche est elle-même inscrite au journal. La recherche par patient se fait sur l’ordinateur de l’hôpital.',
  fields: [maybe('Staff member|Agent', 'select', { options: people, hint: 'Leave empty for all staff|Laissez vide pour tout le personnel' }), field('From date|Depuis', 'date'), maybe('To date|Jusqu’au', 'date'), maybe('Result|Résultat', 'select', { o: Object.values(RESULT).map((x) => x[0]) })],
  initial: () => ({ 1: typedDate(hospitalToday()) }),
  check: (v) => (v[2] && (isoDate(v[2]) ?? '') < (isoDate(v[1]) ?? '') ? ['The last day is before the first day.|Le dernier jour est avant le premier.' as Bi] : []),
  async submit({ values: v, ctx }) {
    const q: Asked = { userId: ctx.userId, staff: v[0], from: isoDate(v[1])!, to: isoDate(v[2] ?? '') ?? '', result: codeOf(v[3] ?? '') ?? '' };
    // The service searches for those it lets read all activity, or that of their department (m34:activity_all, m34:activity_department).
    const r = await ask(ctx, () => read(q)).catch((e: unknown) => { if (e instanceof ApiError && e.status === 403) return refuse(ctx, 'Your job may read the latest events but not search them. Ask the administrator for this right.|Votre poste permet de lire les derniers événements, pas d’y chercher. Demandez ce droit à l’administrateur.'); throw e; });
    last = q; ready = r;
    return sent('The search is ready. Continue to see the list.|La recherche est prête. Continuez pour voir la liste.', PAGE);
  },
};
export const AUDIT: ScreenWire = {
  list: { load: (ctx) => (last && last.userId === ctx.userId ? found(ctx, last) : latest(ctx)), empty: 'No event found.|Aucun événement trouvé.' },
  actions: {
    'Search the audit trail': search,
    'Show the latest|Voir les derniers': { title: 'Show the latest|Voir les derniers', submitLabel: 'Show|Afficher', fields: [], async submit() { last = null; ready = null; return sent('The page lists the latest events again.|La page liste de nouveau les derniers événements.', PAGE); } },
  },
};
