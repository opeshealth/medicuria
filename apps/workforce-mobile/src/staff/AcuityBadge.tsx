/** How urgent a patient is, as a word and a colour. */
import React from 'react';
import { currentRequestLanguage } from '../api/client';
import { Badge } from '../components';
import type { Acuity } from './types';

export const ACUITY_WORD: Record<Acuity, string> = { red: 'RED', orange: 'ORANGE', yellow: 'YELLOW', green: 'GREEN', blue: 'BLUE' };
const ACUITY_WORD_FR: Record<Acuity, string> = { red: 'ROUGE', orange: 'ORANGE', yellow: 'JAUNE', green: 'VERT', blue: 'BLEU' };
const ACUITY_TONE = { red: 'danger', orange: 'warning', yellow: 'warning', green: 'success', blue: 'neutral' } as const;

export const acuityWord = (a: Acuity | null) => {
  const fr = currentRequestLanguage() === 'fr';
  return a ? (fr ? ACUITY_WORD_FR : ACUITY_WORD)[a] : fr ? 'NON TRIÉ' : 'NOT TRIAGED';
};

/** Acuity word is always shown: never colour alone. */
export function AcuityBadge({ acuity }: { acuity: Acuity | null }) {
  const word = acuityWord(acuity);
  return <Badge tone={acuity ? ACUITY_TONE[acuity] : 'neutral'} label={word} accessibilityLabel={`${currentRequestLanguage() === 'fr' ? 'Priorité' : 'Acuity'} ${word}`} />;
}
