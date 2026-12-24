/** The number pad of the lock page. */
import React from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Icon } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';

/** The longest PIN a hospital can ask for, and the shortest. */
export const PIN_MAX = 8, PIN_MIN = 6;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'bio', '0', 'del'] as const;

type Props = { value: string; onChange: (v: string) => void; size: number; disabled: boolean; labels: { typed: string; del: string; bio: string }; /** Fingerprint or face, where the device has it. */ onBio?: () => void };

/** The lock page's number pad with its dots: flat keys, never smaller than the touch target. The digits themselves are never shown or read out. */
export function PinPad({ value, onChange, size, disabled, labels, onBio }: Props) {
  const { palette, highContrast, haptic, textScale } = useA11y();
  const gap = Math.round(size * 0.36);
  return (
    <View style={{ gap: space(2), alignItems: 'center' }}>
      <View accessible accessibilityLiveRegion="polite" accessibilityLabel={labels.typed} style={{ flexDirection: 'row', gap: 10, minHeight: 16, alignItems: 'center' }}>
        {Array.from({ length: Math.max(PIN_MIN, value.length) }, (_, i) => (
          <View key={i} style={{ width: 12, height: 12, borderRadius: 6, borderWidth: 1.5, borderColor: palette.slate, backgroundColor: i < value.length ? palette.clinicalNavy : 'transparent' }} />
        ))}
      </View>
      <View style={{ width: size * 3 + gap * 2, flexDirection: 'row', flexWrap: 'wrap', columnGap: gap, rowGap: 6 }}>
        {KEYS.map((k) => {
          if (k === 'bio' && !onBio) return <View key={k} style={{ width: size, height: size }} />;
          const digit = k !== 'bio' && k !== 'del';
          const press = () => { haptic('tap'); if (k === 'bio') onBio?.(); else if (k === 'del') onChange(value.slice(0, -1)); else onChange((value + k).slice(0, PIN_MAX)); };
          return (
            <Pressable key={k} accessibilityRole="button" accessibilityLabel={k === 'bio' ? labels.bio : k === 'del' ? labels.del : k} accessibilityState={{ disabled }} disabled={disabled} onPress={press}
              style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', borderWidth: digit ? 1 : 0,
                borderColor: highContrast ? palette.ink : palette.slate, backgroundColor: pressed ? palette.silverMist : digit ? palette.white : 'transparent', opacity: disabled ? 0.5 : 1 })}>
              {digit ? <AppText maxFontSizeMultiplier={1.3} color={palette.nightNavy} style={{ fontSize: Math.round(size * 0.4 * Math.min(textScale, 1.2)) }}>{k}</AppText>
                : <Icon name={k === 'bio' ? 'fingerprint' : 'back'} size={24} color={palette.clinicalNavy} />}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
