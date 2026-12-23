/**
 * One command id per intent. When the answer to a command is lost (no network, a time-out, a server that fails), the person presses again: the same
 * command must go out with the SAME id and the same body, so the server recognises it and never records it twice. A definite answer, a success or a
 * refusal, ends the intent; the next press is a new command. Kept in memory only: a restarted app reads the record again first.
 */
const waiting = new Map<string, { id: string; body: unknown }>();

/** No answer that settles the command: the network (0), a time-out (408), too many requests (429) or a failing server (5xx). */
export const unanswered = (e: unknown): boolean => {
  const status = (e as { status?: unknown } | null)?.status;
  return typeof status === 'number' && (status === 0 || status === 408 || status === 429 || status >= 500);
};

/** Runs one command. `intent` names what the person asked, `make` gives the id and body of a first try; a retry gets the first ones again. */
export async function withIntent<B, T>(intent: string, make: () => { id: string; body: B }, run: (id: string, body: B) => Promise<T>): Promise<T> {
  const command = (waiting.get(intent) as { id: string; body: B } | undefined) ?? make();
  waiting.set(intent, command);
  try {
    const answer = await run(command.id, command.body);
    waiting.delete(intent);
    return answer;
  } catch (e) {
    if (!unanswered(e)) waiting.delete(intent);
    throw e;
  }
}
