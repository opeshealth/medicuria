/**
 * One entry, one record. A payment, refund or cash-up whose answer never came may have been taken: sending the same entry again
 * repeats it with its first key and content, so the service recognises it. The key goes only when the service says yes or refuses.
 * It stays with the person who entered it: the next person on this phone never sends it, and never gets its answer.
 * A second tap while the first is on its way gets the same answer and sends nothing.
 */
import { ApiError } from '../api/client';
import { idempotencyKey } from '../medicuria/gateway';
import { getSession } from '../shell/session';

type Held = { key: string; body: unknown; going?: Promise<unknown> };
const held = new Map<string, Held>();
const mine = () => `\n${String(getSession().id ?? '').toLowerCase()}`;
const refused = (e: unknown) => e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 408;

export function once<T, B>(what: string, body: B, send: (body: B, key: string) => Promise<T>): Promise<T> {
  const entry = what + mine();
  const h = held.get(entry) ?? { key: idempotencyKey(), body };
  held.set(entry, h);
  h.going ??= send(h.body as B, h.key).then(
    (ok) => { held.delete(entry); return ok; },
    (e: unknown) => { h.going = undefined; if (refused(e)) held.delete(entry); throw e; },
  );
  return h.going as Promise<T>;
}
/** The record was seen in the hospital's own list, so the next entry of this kind is a new one. */
export function seen(start: string) { for (const [k, h] of held) if (k.startsWith(start) && k.endsWith(mine()) && !h.going) held.delete(k); }
