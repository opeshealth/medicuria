/** Keeps the last good answer of a polled read on screen: one failed poll must not close a form in which someone is typing. */
import { useState } from 'react';
import type { Load } from '../admin/ui';

/** What to show, and the words of the failed refresh when an older answer is shown. */
export function useKept<T>(state: Load<T>): [Load<T>, string | null] {
  const [last, setLast] = useState<Load<T> | null>(null);
  if (state.kind === 'ok' && state !== last) setLast(state);
  return state.kind === 'fail' && last ? [last, state.message] : [state, null];
}
