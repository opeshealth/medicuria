/** Reads a text aloud for people who cannot read it. */
import React from 'react';
import { useA11y } from '../a11y/A11yProvider';
import { Button } from './Button';

export function ReadAloudButton({ text, label }: { text: string; label?: string }) {
  const { speak, language } = useA11y();
  const l = label ?? (language === 'fr' ? 'Lire à voix haute' : 'Read aloud');
  return (
    <Button
      variant="secondary"
      label={l}
      accessibilityLabel={l}
      accessibilityHint={language === 'fr' ? 'Lit ces informations à voix haute' : 'Speaks this information out loud'}
      onPress={() => speak(text)}
    />
  );
}
