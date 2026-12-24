/**
 * One send of a form, for the laboratory and imaging pages. The key AND the moment of the entry are kept until the hospital answers, so
 * sending again after a lost answer repeats exactly the same command: the service replays it instead of recording it twice.
 */
import { useState } from 'react';
import { ApiError } from '../api/client';
import { idempotencyKey } from '../medicuria/gateway';

export type CommandState = { busy: boolean; pending: boolean };
export type Send<T> = (key: string, at: Date) => Promise<T>;

/** Keeps the key of an entry until it is answered, so pressing again never records it twice. */
export function keptCommand(changed: (s: CommandState) => void) {
  let kept: { key: string; at: Date } | null = null, flying = false;
  return {
    async run<T>(fn: Send<T>): Promise<T> {
      // A second tap before the first answer sends nothing: the first tap reports the outcome.
      if (flying) return new Promise<T>(() => undefined);
      flying = true;
      kept ??= { key: idempotencyKey(), at: new Date() };
      changed({ busy: true, pending: false });
      try {
        const r = await fn(kept.key, kept.at);
        kept = null;
        return r;
      } catch (e) {
        // A definite refusal ends the command (a corrected entry is a new command); a lost answer keeps it for a safe resend.
        if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429) kept = null;
        throw e;
      } finally { flying = false; changed({ busy: false, pending: kept !== null }); }
    },
  };
}

export function useCommand() {
  const [state, setState] = useState<CommandState>({ busy: false, pending: false });
  const [cmd] = useState(() => keptCommand(setState));
  return { ...state, run: cmd.run };
}
