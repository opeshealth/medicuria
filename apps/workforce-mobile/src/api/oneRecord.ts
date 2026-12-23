/**
 * Payments, laboratory and imaging commands are never made twice, even when the form or the whole app was closed before the answer came.
 * Each is kept in the phone's secure storage, for its own author only, from before it is sent until the hospital answers. Before another one
 * for the same bill, or the same patient and the same examination, goes out, the kept one is repeated with its own id: the service answers a
 * repeated id without a second record. The person is told what became of it first, and nothing new is made in that press.
 * On the web build (demonstration) nothing is written to the browser: an entry is kept until the page closes.
 */
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { showDateTime } from '../drawn/wire/util';
import { ApiError, currentRequestLanguage } from './client';
import type { Author } from './offline';

type Body = Record<string, unknown>;
type Kept = { id: string; path: string; body: Body; at: number; by: string; scope: string | null };
type Send = (body: Body, key: string, headers: Record<string, string>) => Promise<unknown>;

const INDEX = 'opes.unanswered.v1.';
const ITEM = 'opes.unanswered.item.';
/** What the phone could not write, and everything on the web: until the app closes. */
const memory = new Map<string, Kept>();
const phone = Platform.OS !== 'web';
const list = (by: string) => INDEX + by.replace(/[^A-Za-z0-9._-]/g, '_');
const ids = async (by: string): Promise<string[]> => (phone ? (JSON.parse((await SecureStore.getItemAsync(list(by))) ?? '[]') as string[]) : []);
/** The index is read and written in one step at a time. */
let turn: Promise<unknown> = Promise.resolve();
const inTurn = <T>(work: () => Promise<T>): Promise<T> => { const mine = turn.then(work, work); turn = mine.catch(() => undefined); return mine; };

const all = (a: Author): Promise<Kept[]> => inTurn(async () => {
  const found = new Map<string, Kept>();
  for (const id of await ids(a.by)) { const one = await SecureStore.getItemAsync(ITEM + id); if (one) found.set(id, JSON.parse(one) as Kept); }
  for (const [id, k] of memory) if (k.by === a.by) found.set(id, k);
  return [...found.values()].filter((k) => k.by === a.by && k.scope === a.scope).sort((x, y) => x.at - y.at);
});
const keep = (k: Kept): Promise<void> => inTurn(async () => {
  memory.set(k.id, k);
  if (!phone) return;
  try {
    await SecureStore.setItemAsync(ITEM + k.id, JSON.stringify(k));
    const now = await ids(k.by);
    if (!now.includes(k.id)) await SecureStore.setItemAsync(list(k.by), JSON.stringify([...now, k.id]));
    memory.delete(k.id);
  } catch { /* kept in memory */ }
});
const drop = (k: Kept): Promise<void> => inTurn(async () => {
  memory.delete(k.id);
  if (!phone) return;
  await SecureStore.setItemAsync(list(k.by), JSON.stringify((await ids(k.by)).filter((id) => id !== k.id)));
  await SecureStore.deleteItemAsync(ITEM + k.id);
}).catch(() => undefined);

const text = (v: unknown) => (typeof v === 'string' ? v : '');
/** What the command is about: two commands with the same `of` and an item in common would record the same thing twice. */
function about(path: string, body: Body): { of: string; items: string[] } {
  if (path.endsWith('/payments')) return { of: `bill|${text(body.invoiceId).toLowerCase()}`, items: [''] };
  if (path.endsWith('/lab/orders')) return { of: `lab|${text(body.patientId).toLowerCase()}`, items: (body.tests as string[] | undefined) ?? [] };
  if (path.endsWith('/imaging/requests')) return { of: `imaging|${text(body.patientId).toLowerCase()}`, items: [text(body.procedureCode)] };
  return { of: path, items: [text(body.analyteCode)] };
}
const sameThing = (a: { path: string; body: Body }, b: { path: string; body: Body }) => {
  const [x, y] = [about(a.path, a.body), about(b.path, b.body)];
  return x.of === y.of && x.items.some((i) => y.items.includes(i));
};
/** The same entry typed again: everything but its own id. */
const content = (b: Body) => JSON.stringify(Object.entries(b).filter(([k, v]) => k !== 'commandId' && k !== 'businessKey' && v !== undefined).sort(([x], [y]) => (x < y ? -1 : 1)));

const NAMES: [RegExp, string, string][] = [
  [/\/payments$/, 'The payment', 'Le paiement'],
  [/\/lab\/orders$/, 'The laboratory order', 'La demande de laboratoire'],
  [/\/imaging\/requests$/, 'The imaging request', 'La demande d’imagerie'],
  [/\/lab\//, 'The laboratory entry', 'La saisie du laboratoire'],
  [/./, 'The imaging entry', 'La saisie d’imagerie'],
];
type End = 'recorded' | 'refused' | 'unknown';
function words(k: Kept, end: End, fr: boolean): string {
  const [is, en, french] = NAMES.find(([one]) => one.test(k.path))!;
  const e = is === NAMES[0][0] ? '' : 'e'; // le paiement, la demande
  const what = k.path.endsWith('/lab/orders') ? ((k.body.tests as string[] | undefined) ?? []).join(', ') : text(k.body.procedureDisplay);
  const sent = `${fr ? french : en}${what ? ` (${what})` : ''} ${fr ? `envoyé${e} le` : 'sent on'} ${showDateTime(new Date(k.at).toISOString(), fr ? 'fr' : 'en')}`;
  if (end === 'recorded') return fr ? `${sent} est bien enregistré${e}.` : `${sent} is recorded.`;
  if (end === 'refused') return fr ? `${sent} n’a pas été enregistré${e} : l’hôpital l’a refusé${e}.` : `${sent} was not recorded: the hospital refused it.`;
  return fr ? `${sent} n’a pas encore de réponse et est peut-être déjà enregistré${e}. Ne recommencez pas.` : `${sent} has no answer yet: it may already be recorded. Do not make it again.`;
}

const status = (e: unknown) => (e instanceof ApiError ? e.status : -1);
const code = (e: unknown) => { const d = (e instanceof ApiError ? e.data : null) as { code?: unknown; error?: unknown } | null; return text(d?.code) || text(d?.error); };
/**
 * What an error says about the command. The services look for the id before anything else, so a refusal of what was entered means it was
 * never recorded; a refused sign-in, right or address was given before that look and proves nothing about an earlier try.
 */
function endOf(e: unknown, earlierTry: boolean): End {
  const s = status(e);
  if (code(e) === 'idempotency_collision' || code(e) === 'command_id_reused') return 'recorded';
  if (code(e).startsWith('entry_')) return 'unknown';
  if ([400, 409, 412, 413, 422].includes(s)) return 'refused';
  return !earlierTry && ((s >= 400 && s < 500 && s !== 408 && s !== 429) || s === 501 || s === 503) ? 'refused' : 'unknown';
}

/** Tries on their way: a second question about the same command waits for the first answer. */
const going = new Map<string, Promise<unknown>>();
function go(k: Kept, send: Send, earlierTry: boolean): Promise<unknown> {
  const now = going.get(k.id) ?? send(k.body, k.id, { 'X-Medicuria-Entry-Author': k.by, ...(k.scope ? { 'X-Medicuria-Entry-Scope': k.scope } : {}) }).then(
    async (answer) => { await drop(k); return answer; },
    async (e: unknown) => { if (endOf(e, earlierTry) !== 'unknown') await drop(k); throw e; },
  ).finally(() => { going.delete(k.id); });
  going.set(k.id, now);
  return now;
}
const ask = (k: Kept, send: Send): Promise<{ end: End; answer?: unknown; error?: unknown }> =>
  go(k, send, true).then((answer) => ({ end: 'recorded' as const, answer }), (error: unknown) => ({ end: endOf(error, true), error }));

const UNREAD = {
  en: 'Nothing was sent: this phone could not read what it still waits for. Close the app, open it again and retry.',
  fr: 'Rien n’a été envoyé : ce téléphone n’a pas pu lire ce qu’il attend encore. Fermez l’application, rouvrez-la et réessayez.',
} as const;

/** Read on demand: that file starts its own resend timer. */
const author = async () => (await import('./offline')).currentAuthor();

/** Sends one command through the rule at the top of this file. `client.ts` calls it for every path in ONE_RECORD. */
export async function sendOnce(path: string, body: Body, key: string, send: Send): Promise<unknown> {
  const me = await author();
  if (!me) return send(body, key, {});
  const fr = currentRequestLanguage() === 'fr';
  let kept: Kept[];
  try { kept = await all(me); } catch { throw new ApiError(422, UNREAD[fr ? 'fr' : 'en']); }
  const again = kept.find((k) => k.id === key);
  if (again) return go(again, send, true);
  const wanted = content(body);
  const said: string[] = [];
  for (const k of kept.filter((x) => sameThing(x, { path, body }))) {
    const { end, answer, error } = await ask(k, send);
    // The very same entry: its answer is the answer.
    if (k.path === path && content(k.body) === wanted) { if (end === 'recorded' && !error) return answer; if (end !== 'recorded') throw error; }
    said.push(words(k, end, fr));
  }
  if (said.length) throw new ApiError(422, `${said.join(' ')} ${fr ? 'Rien de nouveau n’a été envoyé. Vérifiez la liste, puis envoyez de nouveau seulement si c’est encore nécessaire.' : 'Nothing new was sent. Check the list, then send again only if it is still needed.'}`);
  const mine: Kept = { id: key, path, body, at: Date.now(), by: me.by, scope: me.scope };
  await keep(mine);
  return go(mine, send, false);
}

/** How many commands of the signed-in person still wait for an answer. */
export async function countUnanswered(): Promise<number> {
  const me = await author();
  return me ? (await all(me)).length : 0;
}

/** On return to the app: asks what became of each command without an answer. The words to show, or null when there was none. */
export async function askUnanswered(send: (path: string) => Send): Promise<string | null> {
  const me = await author();
  if (!me) return null;
  const fr = currentRequestLanguage() === 'fr', said: string[] = [];
  for (const k of await all(me)) if (!going.has(k.id)) said.push(words(k, (await ask(k, send(k.path))).end, fr));
  return said.length ? said.join('\n\n') : null;
}
