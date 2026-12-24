/**
 * What a home page could not read. "Nothing urgent" may only be said when every list this person may see was read: a list that failed is said,
 * and so is a home where the job may read none of them. A single list the job may not see is simply left out.
 */
import type { HomeWire, Lang, WireRow } from './types';

type Line = Awaited<ReturnType<HomeWire>>[number];
/** Lines without a page: the home shows them as a notice, not as something to open. */
export const FAILED: Line = { label: 'Some of these lists could not be read. Open them from the menu, or try again.|Certaines de ces listes n’ont pas pu être lues. Ouvrez-les depuis le menu, ou réessayez.', count: 1, screen: '', tone: 'warn' };
export const NONE_ALLOWED: Line = { label: 'Your job may not read the lists shown here. Ask your manager.|Votre fonction ne permet pas de lire les listes affichées ici. Demandez à votre responsable.', count: 1, screen: '', tone: 'info' };

const code = (e: unknown) => (e as { status?: number } | null)?.status;
/** Not allowed for this job, or not offered by this hospital's version of the service: neither is a breakdown. */
const leftOut = (e: unknown) => code(e) === 403 || code(e) === 404;
export function unread(reasons: unknown[], asked: number): Line[] {
  if (reasons.some((e) => !leftOut(e))) return [FAILED];
  return asked > 0 && reasons.length === asked && reasons.some((e) => code(e) === 403) ? [NONE_ALLOWED] : [];
}
export const unreadOf = (done: PromiseSettledResult<unknown>[]) => unread(done.flatMap((x) => (x.status === 'rejected' ? [x.reason as unknown] : [])), done.length);

/** The same on a page with a list made of several: a notice above the list, never one of its lines. */
export const unreadRows = (answer: object, lang: Lang): WireRow[] => (unreadIn(answer).includes(FAILED)
  ? [{ id: 'unread', notice: true, title: lang === 'fr' ? 'Une partie de cette liste n’a pas pu être lue. Actualisez dans un instant.' : 'Part of this list could not be read. Refresh in a moment.' }] : []);

/** For the helpers that hand back only what was read: the notice travels beside the answer. */
const beside = new WeakMap<object, Line[]>();
export const withUnread = <T extends object>(answer: T, reasons: unknown[], asked: number): T => { beside.set(answer, unread(reasons, asked)); return answer; };
/** The notice of one answer, carried on to what was made of it. */
export const carry = <T extends object>(answer: T, from: object): T => { beside.set(answer, unreadIn(from)); return answer; };
export const unreadIn = (answer: object): Line[] => beside.get(answer) ?? [];
