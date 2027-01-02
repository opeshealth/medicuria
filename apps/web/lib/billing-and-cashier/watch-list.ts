/**
 * Watches a long list through its short mark: the mark is asked often, the list is read again only when the mark is another one.
 * Nothing is missed: the mark is always asked before the list it stands for, so the first look reads the list once, and a mark that
 * could not be read, or a list that failed, makes the next look read the list.
 */
type Answer = { ok: true; data: { mark?: string } } | { ok: false };
export function watchList(ask: () => Promise<Answer>, reading: () => boolean) {
 let seen: string | null = null;
 return {
  /** One look. While the list is being read nothing starts, and the mark is not taken as seen: the next look compares again. */
  async look(reload: () => void): Promise<void> {
   if (reading()) return;
   const answer = await ask();
   const mark = answer.ok && answer.data?.mark ? answer.data.mark : null;
   if ((mark !== null && mark === seen) || reading()) return;
   seen = mark;
   reload();
  },
  /** The list failed: what was seen no longer counts. */
  forget() { seen = null; },
 };
}
