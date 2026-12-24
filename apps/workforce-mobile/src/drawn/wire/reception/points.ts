/** Check-in points: their names, service and door (clinical-core ConsultationHttpHandler and QueueCallHttpHandler). */
import { mx, seg } from '../../../medicuria/gateway';
import type { Bi } from '../../spec';
import type { Ctx, FormWire, ScreenWire, Values, WireField, WireRow } from '../types';
import { join, stepKey } from '../util';
import { missing, once, optional, pick, refuse, RIGHT } from './common';
import { readDay } from './queue';

const P = 'triage/consultation-points', C = 'triage/queue-calls/points';
type Point = { pointId: string; nameEn: string; nameFr: string; department: string | null; active: boolean; revision: number; staff?: { displayName: string; role: string }[] };
type Place = { pointId: string; door: string | null; block: string | null; floor: string | null };
type Raw = { point: Point; place: Place | null; canManage: boolean };
const raw = (r: WireRow | null) => r!.raw as Raw;

/** "3B" is shown as "Door 3B"; a door already written with its word ("Porte 10", "Room 4") stays as it is. */
const doorWords = (door: string, ctx: Ctx) => (/^(door|porte|room|salle|bureau|office)\b/i.test(door.trim()) ? door.trim() : `${pick(ctx, 'Door', 'Porte')} ${door.trim()}`);
async function load(ctx: Ctx): Promise<WireRow[]> {
  const full = await optional(mx.get<{ canManage: boolean; points: Point[] }>('clinical', P), null);
  // A desk that may not manage points still sees the open ones, from its own arrivals list.
  const points = full?.points ?? (await readDay()).points.map((p): Point => ({ ...p, department: p.department ?? null, active: true, revision: 0 }));
  const { points: places } = full?.canManage ? await optional(mx.get<{ points: Place[] }>('clinical', C), { points: [] }) : { points: [] as Place[] };
  return points.map((p) => {
    const place = places.find((x) => x.pointId === p.pointId) ?? null, other = pick(ctx, p.nameFr, p.nameEn), name = pick(ctx, p.nameEn, p.nameFr);
    return {
      id: p.pointId, title: name, sub: join(p.department, place?.door && doorWords(place.door, ctx)), status: p.active ? { label: 'Open|Ouvert', tone: 'ok' } : { label: 'Closed|Fermé', tone: 'plain' },
      facts: [['Name in the other language|Nom dans l’autre langue', other === name ? null : other], ['Service|Service', p.department], ['Door|Porte', place?.door], ['Block|Bloc', place?.block], ['Floor|Étage', place?.floor],
        ['Staff|Personnel', (p.staff ?? []).map((s) => s.displayName).join(', ')]],
      raw: { point: p, place, canManage: !!full?.canManage } satisfies Raw,
    };
  });
}
const names: WireField[] = [
  { l: 'Name in English|Nom en anglais', ty: 'text', req: true }, { l: 'Name in French|Nom en français', ty: 'text', req: true },
  { l: 'Service|Service', ty: 'text' }, { l: 'Place: room or door|Lieu : salle ou porte', ty: 'text', hint: 'Up to 24 characters. People are called to this door.|24 caractères au plus. Les personnes sont appelées à cette porte.' },
];
const check = (v: Values): Bi[] => [
  ...([v[0], v[1], v[2]].some((x) => (x ?? '').trim().length > 80) ? ['A name has 80 characters at most.|Un nom a 80 caractères au plus.' as Bi] : []),
  ...((v[3] ?? '').trim().length > 24 || /[<>]/.test(v[3] ?? '') ? ['The door has 24 characters at most, without < or >.|La porte a 24 caractères au plus, sans < ni >.' as Bi] : []),
];
/** The hospital's own short code for a new point: made from its name, with the end of the key so two points never share one. */
const codeFor = (name: string, key: string) => `P_${name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 28)}_${key.slice(-6).toUpperCase()}`;
const setDoor = (pointId: string, revision: number, door: string, key: string) => mx.command('clinical', 'POST', `${C}/${seg(pointId)}/door`, { expectedRevision: revision, door: door.trim() || null }, key);

const add: FormWire = {
  needs: RIGHT.points,
  fields: names, check,
  async submit({ values: v, key }) {
    const p = await mx.command<{ pointId: string; revision: number }>('clinical', 'POST', P, { commandId: key, code: codeFor(v[0], key), nameEn: v[0].trim(), nameFr: v[1].trim(), department: (v[2] ?? '').trim() }, key);
    if ((v[3] ?? '').trim()) {
      try { await setDoor(p.pointId, p.revision, v[3], stepKey(key, 1)); } catch {
        return { kind: 'sent', message: 'The point is added. The door is not confirmed: open the point and check it.|Le point est ajouté. La porte n’est pas confirmée : ouvrez le point et vérifiez.' };
      }
    }
    return { kind: 'sent', message: 'Check-in point added.|Point d’enregistrement ajouté.' };
  },
};
/** These routes have no command id: after a lost answer the point is read again, and it counts as done when it already says what was sent. */
async function update(ctx: Ctx, p: Point, next: { nameEn: string; nameFr: string; department: string; active: boolean }, key: string): Promise<number> {
  try {
    return (await mx.command<{ revision: number }>('clinical', 'POST', `${P}/${seg(p.pointId)}`, { expectedRevision: p.revision, ...next }, key)).revision;
  } catch (e) {
    const now = ((e as { status?: number }).status === 409 ? (await mx.get<{ points: Point[] }>('clinical', P)).points : []).find((x) => x.pointId === p.pointId);
    if (now && now.nameEn === next.nameEn && now.nameFr === next.nameFr && (now.department ?? '') === next.department && now.active === next.active) return now.revision;
    throw e;
  }
}
const same = (p: Point) => ({ nameEn: p.nameEn, nameFr: p.nameFr, department: p.department ?? '', active: p.active });
const manages = (r: WireRow) => raw(r).canManage;
const edit: FormWire & { when: (r: WireRow) => boolean } = {
  needs: RIGHT.points, title: 'Edit check-in point|Modifier le point', submitLabel: 'Save|Enregistrer', fields: names, check, when: manages,
  initial: (_c, row): Values => { const { point: p, place } = raw(row); return { 0: p.nameEn, 1: p.nameFr, 2: p.department ?? '', 3: place?.door ?? '' }; },
  async submit({ values: v, row, key, ctx }) {
    const { point: p, place } = raw(row), next = { ...same(p), nameEn: v[0].trim(), nameFr: v[1].trim(), department: (v[2] ?? '').trim() };
    const changed = next.nameEn !== p.nameEn || next.nameFr !== p.nameFr || next.department !== (p.department ?? '');
    const revision = changed ? await update(ctx, p, next, key) : p.revision;
    if ((v[3] ?? '').trim() !== (place?.door ?? '')) await setDoor(p.pointId, revision, v[3] ?? '', stepKey(key, 1));
    return { kind: 'sent', message: 'Check-in point saved.|Point d’enregistrement modifié.' };
  },
};
const open = (active: boolean, title: Bi, done: Bi): FormWire & { when: (r: WireRow) => boolean } => ({
  needs: RIGHT.points, title, submitLabel: title, fields: [], when: (r) => manages(r) && raw(r).point.active !== active,
  note: active ? undefined : 'Nobody can get a ticket here until it is opened again.|Personne ne peut y prendre un ticket tant qu’il n’est pas rouvert.',
  async submit({ row, key, ctx }) { const p = raw(row).point; await update(ctx, p, { ...same(p), active }, key); return { kind: 'sent', message: done }; },
});
const inList = missing('Open the point in the list first.|Ouvrez d’abord le point dans la liste.');
const paper = missing('The poster and the door card carry the point’s QR code. They are printed from the hospital computer.|L’affiche et la carte de porte portent le code QR du point. Elles s’impriment depuis l’ordinateur de l’hôpital.');
export const HARM: WireField = { l: 'Was anyone hurt?|Quelqu’un a-t-il été blessé ?', ty: 'select', req: true, o: ['No harm|Aucun dommage', 'Minor|Léger', 'Moderate|Modéré', 'Severe|Grave', 'Death|Décès'] };
export const harmCode = (v: string) => v.toUpperCase().replace(/ /g, '_');

export const checkInPoints: ScreenWire = {
  needs: RIGHT.arrivals,
  list: { load, empty: 'No check-in point yet.|Aucun point d’enregistrement pour l’instant.' },
  actions: { 'New point': add, 'Edit point': inList, 'Close point': inList, 'Print poster': paper, 'Print door card': paper },
  rowActions: {
    'Edit point|Modifier': edit,
    'Close point|Fermer': open(false, 'Close check-in point|Fermer le point', 'Check-in point closed.|Point fermé.'),
    'Open point again|Rouvrir': open(true, 'Open point again|Rouvrir le point', 'Check-in point open again.|Point rouvert.'),
    'Report a fault': {
      needs: RIGHT.reportIncident,
      fields: [{ l: 'Note|Note', ty: 'textarea', req: true }, HARM], note: 'Sent as an equipment incident.|Envoyé comme incident de matériel.',
      async submit({ values: v, row, key, ctx }) {
        const text = v[0].trim();
        if (text.length > 1000) throw refuse(ctx, 'Shorten the note to 1,000 characters.', 'Raccourcissez la note à 1 000 caractères.');
        const occurredAt = await once(`${key}:at`, () => new Date().toISOString());
        const r = await mx.command<{ number?: number }>('clinical', 'POST', 'clinical/incidents', { commandId: key, category: 'EQUIPMENT_FAILURE', severity: harmCode(v[1]), description: text, place: row!.title.slice(0, 120), occurredAt }, key);
        const no = r.number ? ` IN-${r.number}` : '';
        return { kind: 'sent', message: `Fault reported${no}.|Panne signalée${no}.` };
      },
    },
  },
};
