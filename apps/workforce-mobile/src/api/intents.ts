/**
 * One command id per intent. When the answer to a command is lost (no network, a time-out, a server that fails), the person presses again: the same
 * command must go out with the SAME id and the same body, so the server recognises it and never records it twice. A definite answer, a success or a
 * refusal, ends the intent; the next press is a new command.
 *
 * A command belongs to the person, at the hospital, who made it: nobody else's press repeats it, and the gateway refuses it with another person's
 * sign-in (403 entry_author_mismatch). At sign-out memory is emptied; a command still without an answer goes to that person's waiting entries
 * (api/offline.ts), same id and body. A restarted app reads the record again first.
 */
import { onCommand, type SentCommand } from './client';
import type { Author } from './offline';

type Command = {
  id: string; body: unknown; intent: string; author: Author | null; at: number;
  /** What went out, once it did. */
  sent?: SentCommand;
  /** Tries on their way now. */
  flying: number;
  /** A try got no answer: it may have been recorded. */
  lost: boolean;
  /** Handed to the waiting entries at sign-out. */
  kept?: boolean;
  /** The hospital answered yes or no. */
  settled?: boolean;
};
const waiting = new Map<string, Command>();
/** Commands on their way, by id; also those whose person has just signed out. */
const live = new Map<string, Command>();

/** Read on demand: that file starts its own resend timer. */
const store = () => import('./offline');

onCommand((key, sent) => {
  const c = live.get(key);
  if (!c) return {};
  c.sent = sent;
  return c.author ? { 'X-Medicuria-Entry-Author': c.author.by, ...(c.author.scope ? { 'X-Medicuria-Entry-Scope': c.author.scope } : {}) } : {};
});

/** No answer that settles the command: the network (0), a time-out (408), too many requests (429) or a failing server (5xx). */
export const unanswered = (e: unknown): boolean => {
  const status = (e as { status?: unknown } | null)?.status;
  return typeof status === 'number' && (status === 0 || status === 408 || status === 429 || status >= 500);
};
/** The sign-in was refused, not the command: an earlier try without an answer may still have been recorded. */
const signInRefused = (e: unknown): boolean => {
  const { status, data } = (e ?? {}) as { status?: unknown; data?: { error?: unknown } | null };
  return status === 401 || (status === 403 && (data?.error === 'entry_author_mismatch' || data?.error === 'entry_scope_mismatch'));
};

/** Runs one command. `intent` names what the person asked, `make` gives the id and body of a first try; a retry gets the first ones again. */
export async function withIntent<B, T>(intent: string, make: () => { id: string; body: B }, run: (id: string, body: B) => Promise<T>): Promise<T> {
  const offline = await store();
  const author = await offline.currentAuthor();
  const key = `${author?.by ?? ''}|${author?.scope ?? ''}|${intent}`;
  // Kept at an earlier sign-out of this same person, and still without an answer.
  const before = author && !waiting.has(key) ? await offline.keptCommand(intent, author) : undefined;
  let c = waiting.get(key);
  if (!c) {
    const first = before ? { id: before.cid, body: before.made } : make();
    c = { ...first, intent, author, at: before?.born_at ?? Date.now(), flying: 0, lost: !!before, kept: !!before };
    waiting.set(key, c);
  }
  const command = c;
  const settle = async () => {
    command.settled = true;
    if (waiting.get(key) === command) waiting.delete(key);
    if (command.kept) await offline.settleKept(command.id).catch(() => undefined);
  };
  command.flying += 1;
  live.set(command.id, command);
  try {
    const answer = await run(command.id, command.body as B);
    await settle();
    return answer;
  } catch (e) {
    if (unanswered(e)) command.lost = true;
    else if (!(command.lost && signInRefused(e))) await settle();
    throw e;
  } finally {
    command.flying -= 1;
    if (!command.flying) live.delete(command.id);
  }
}

/**
 * At sign-out: memory is emptied at once, and each command that went out without an answer is kept on the phone for its own author.
 * Answers how many could not be kept.
 */
export async function keepUnanswered(): Promise<number> {
  const all = [...waiting.values()];
  waiting.clear();
  let notKept = 0;
  for (const c of all) {
    if (c.kept || !c.author || !c.sent || !(c.lost || c.flying)) continue;
    const { enqueue, settleKept } = await store();
    c.kept = true;
    try {
      await enqueue({ cid: c.id, ...c.sent, headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'Idempotency-Key': c.id }, born_at: c.at, ...c.author, intent: c.intent, made: c.body });
      // The answer came while it was being kept.
      if (c.settled) await settleKept(c.id);
    } catch { notKept += 1; }
  }
  return notKept;
}
