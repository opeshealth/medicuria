/** From recovery to the ward: the handover is sent to a colleague on duty, who accepts it. The service checks the recovery score and the duty timetable. */
import { mx, seg } from '../../../medicuria/gateway';
import { activeOf, getCase, getConfig, type CaseRow } from '../../../theatre/api';
import { getStaffDirectory } from '../../../ward/api';
import type { Bi } from '../../spec';
import { by, rawOf, refuse, sent, str, type Raw } from '../doctor/common';
import type { Ctx, FormWire, Option, Values, WireRow } from '../types';
import { join, showTime } from '../util';
import { asked } from './common';

const M = 'operations/M14';
const NOBODY: Bi = 'Nobody who may receive this patient is on duty now, according to the timetable. Call the ward and the person in charge of the timetable.|D’après le planning, personne pouvant recevoir ce patient n’est de garde. Appelez le service et le responsable du planning.';
const NO_WARD: Bi = 'No ward is set up for patients leaving theatre. A theatre nurse or the head of surgery adds it on the hospital computer, in Theatre settings.|Aucun service n’est réglé pour les patients qui quittent le bloc. Un infirmier de bloc ou le chef de chirurgie l’ajoute sur l’ordinateur de l’hôpital, dans Paramètres du bloc.';
/** Value "person~name": the service keeps the name beside the person. */
async function receivers(ctx: Ctx): Promise<Option[]> {
  const [free, staff] = await Promise.all([mx.get<Raw[]>('operations', `${M}/handovers/receivers`), getStaffDirectory()]);
  const list = free.flatMap((r) => { const s = staff.find((x) => x.userRef?.toLowerCase() === str(r.receiverId).toLowerCase()); return s ? [{ value: `${str(r.receiverId)}~${s.displayName}`, label: join(s.displayName, s.role, s.department, showTime(str(r.shiftUntil), ctx.lang) && `→ ${showTime(str(r.shiftUntil), ctx.lang)}`) }] : []; });
  return list.length ? list : refuse(ctx, NOBODY);
}
const wards = async (ctx: Ctx): Promise<Option[]> => {
  const list = activeOf(await getConfig(), 'DESTINATION').map((c) => ({ value: c.code, label: by(ctx, c.labelEn, c.labelFr) }));
  return list.length ? list : refuse(ctx, NO_WARD);
};
type Now = { version: number; request: Raw | null };
const readCase = async (row: WireRow | null): Promise<Now> => {
  const d = await getCase((row!.raw as CaseRow).caseId) as Awaited<ReturnType<typeof getCase>> & { handoverRequest?: Raw | null };
  return { version: d.case.version, request: d.handoverRequest ?? null };
};
/** What the operation said when an entry was first sent: the same entry sent again after a lost answer must say exactly the same thing. */
const first = new Map<string, Now>();
const PARTS = ['situation', 'background', 'assessment', 'recommendation'];
export const sendToWard: FormWire & { when: (row: WireRow) => boolean } = {
  title: 'Send to the ward|Transférer en salle', submitLabel: 'Send to the ward|Transférer en salle', when: (row) => str(rawOf(row).state) === 'RECOVERY',
  note: 'The colleague you choose gets a message and must accept the patient. Until then the patient stays in your care.|Le collègue choisi reçoit un message et doit accepter le patient. Jusque-là, le patient reste sous votre responsabilité.',
  fields: [
    { l: 'Ward|Service', ty: 'select', req: true, options: wards }, { l: 'Handed over to|Transmis à', ty: 'select', req: true, options: receivers },
    { l: 'What was done and how the patient is now|Ce qui a été fait et état actuel', ty: 'textarea', req: true }, { l: 'History and allergies|Antécédents et allergies', ty: 'textarea', req: true },
    { l: 'What to watch|Ce qu’il faut surveiller', ty: 'textarea', req: true }, { l: 'What the ward must do|Ce que le service doit faire', ty: 'textarea', req: true },
    { l: 'Why another colleague?|Pourquoi un autre collègue ?', ty: 'text', req: true, hint: 'This patient was already sent to someone who has not accepted yet.|Ce patient a déjà été transmis à quelqu’un qui n’a pas encore accepté.', when: (v) => !!v.before },
  ],
  initial: async (_ctx, row): Promise<Values> => ((await readCase(row)).request ? { before: 'yes' } : {}),
  check: (v) => [...([2, 3, 4, 5].some((i) => (v[i] ?? '').trim().length > 1000) ? ['Each answer: 1000 letters at most.|Chaque réponse : 1000 lettres au plus.' as Bi] : []),
    ...(v.before && (v[6] ?? '').trim().length < 8 ? ['Say why in a few words (8 letters or more).|Dites pourquoi en quelques mots (8 lettres ou plus).' as Bi] : [])],
  submit: async ({ values: v, row, key, ctx }) => {
    const [receiverId, ...name] = v[1].split('~'), said = [v[2], v[3], v[4], v[5]].map((x) => x.trim()), DONE: Bi = 'Sent. The patient leaves when your colleague has accepted.|Envoyé. Le patient part quand votre collègue a accepté.';
    const now = first.get(key) ?? await readCase(row), r = now.request;
    // The phone was restarted after a lost answer: the hospital already holds this very handover.
    if (r && str(r.receiverId).toLowerCase() === receiverId.toLowerCase() && PARTS.every((p, i) => str(r[p]) === said[i])) return sent(DONE);
    if (r && v[6].trim().length < 8) refuse(ctx, 'This patient was already sent to a colleague who has not accepted yet. Go back, open this form again and say why you choose another one.|Ce patient a déjà été transmis à un collègue qui n’a pas encore accepté. Revenez, rouvrez ce formulaire et dites pourquoi vous en choisissez un autre.');
    first.set(key, now);
    await asked(ctx, () => mx.command('operations', 'POST', `${M}/cases/${seg((row!.raw as CaseRow).caseId)}/handover`, {
      commandId: key, expectedVersion: now.version, receiverId, receiverName: name.join('~').slice(0, 200), destinationCode: v[0], ...Object.fromEntries(PARTS.map((p, i) => [p, said[i]])),
      ...(r ? { previousRequestId: str(r.requestId), reassignReason: v[6].trim().slice(0, 500) } : {}),
    }, key));
    return sent(DONE);
  },
};
