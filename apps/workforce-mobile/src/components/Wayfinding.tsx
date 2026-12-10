import React from 'react';
import { View } from 'react-native';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { AppText } from './AppText';

export type WayfindingProps = {
  door?: string | null;
  /** Optional room name, shown first (e.g. "Consultation 2"). */
  room?: string | null;
  block?: string | null;
  floor?: string | number | null;
  /** 'large' for the patient's primary "go here" display. */
  size?: 'normal' | 'large';
  inverse?: boolean;
};

function floorText(floor: string | number | null | undefined, fr: boolean): string | null {
  if (floor === null || floor === undefined || floor === '') return null;
  const n = typeof floor === 'number' ? floor : /^-?\d+$/.test(String(floor)) ? Number(floor) : null;
  if (n === null) return String(floor);
  if (n === 0) return fr ? 'Rez-de-chaussée' : 'Ground floor';
  if (fr) return n === 1 ? '1er étage' : `${n}e étage`;
  const sfx = n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th';
  return `${n}${sfx} floor`;
}

/** Spell a door code out for screen readers: "A102" -> "A 1 0 2". */
const spell = (s: string) => s.split('').join(' ');

/** "Door A102 · Block A · Ground floor" with a spelled-out accessibility label. */
export function Wayfinding({ door, room, block, floor, size = 'normal', inverse }: WayfindingProps) {
  const { language } = useA11y();
  const fr = language === 'fr';
  const doorWord = fr ? 'Porte' : 'Door';
  const blockWord = fr ? 'Bloc' : 'Block';
  const f = floorText(floor, fr);
  const parts = [room || null, door ? `${doorWord} ${door}` : null, block ? `${blockWord} ${block}` : null, f].filter(Boolean) as string[];
  const spoken = [room || null, door ? `${doorWord} ${spell(door)}` : null, block ? `${blockWord} ${spell(block)}` : null, f].filter(Boolean).join(', ');
  if (!parts.length) return null;
  return (
    <View accessible accessibilityRole="text" accessibilityLabel={spoken} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1) }}>
      <AppText variant={size === 'large' ? 'headline' : 'body'} weight="semibold" inverse={inverse}>
        {parts.join(' · ')}
      </AppText>
    </View>
  );
}

export const wayfindingText = (door?: string | null, block?: string | null, floor?: string | number | null, fr = false) =>
  [door ? `${fr ? 'Porte' : 'Door'} ${door}` : null, block ? `${fr ? 'Bloc' : 'Block'} ${block}` : null, floorText(floor, fr)]
    .filter(Boolean)
    .join(' · ');
