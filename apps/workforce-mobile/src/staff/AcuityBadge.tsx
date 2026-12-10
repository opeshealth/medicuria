import React from 'react';
import { Badge } from '../components';
import type { Acuity } from './types';

export const ACUITY_WORD: Record<Acuity, string> = { red: 'RED', orange: 'ORANGE', yellow: 'YELLOW', green: 'GREEN', blue: 'BLUE' };
const ACUITY_TONE = { red: 'danger', orange: 'warning', yellow: 'warning', green: 'success', blue: 'neutral' } as const;

export const acuityWord = (a: Acuity | null) => (a ? ACUITY_WORD[a] : 'NOT TRIAGED');

/** Acuity word is always shown: never colour alone. */
export function AcuityBadge({ acuity }: { acuity: Acuity | null }) {
  const word = acuityWord(acuity);
  return <Badge tone={acuity ? ACUITY_TONE[acuity] : 'neutral'} label={word} accessibilityLabel={`Acuity ${word}`} />;
}
