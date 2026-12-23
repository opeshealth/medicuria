/** What an answer from the hospital means, and its plain words, for the bedside, blood, theatre and nutrition screens. No React here. */
import { ApiError } from '../api/client';
import { NotInMedicuria } from '../medicuria/gateway';
import { afterSend, refusalWords } from '../drawn/wire/util';

/** True when what was sent may have been recorded (no answer, or the service broke off): only the same entry with the same key may go again. */
export const maybeRecorded = (e: unknown): boolean => !(e instanceof ApiError) || afterSend(e.status) === 'unknown';

/** The service's own code: {"error": code} or {"code": code}. */
export function answerCode(e: unknown): string | null {
  if (!(e instanceof ApiError)) return null;
  const d = e.data as { error?: unknown; code?: unknown } | undefined;
  return d && typeof d.error === 'string' ? d.error : d && typeof d.code === 'string' ? d.code : null;
}

/** A known code in the screen's own words; anything else in general plain words, never a status number or a code. 403 and 503 are worded by the gateway. */
export function answerWords(t: { codes: Record<string, string>; notYet: string; loadError: string }, french: boolean, e: unknown): string {
  if (e instanceof NotInMedicuria) return `${t.notYet}: ${e.feature}`;
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : t.loadError;
  const code = answerCode(e);
  if (code && t.codes[code]) return t.codes[code];
  if (e.status === 403 || e.status === 503) return e.message;
  return refusalWords(e.status, e.message, french);
}
