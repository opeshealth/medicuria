import React from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';

/** Stroke icon paths from the shared-staff designs (24x24). */
export const G9_ICONS = {
  pulse: 'M22 12h-4l-3 9L9 3l-3 9H2',
  heart: 'M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 12 5a5.5 5.5 0 0 0-10 3.5c0 2.3 1.5 4 3 5.5l7 7z',
  flask: 'M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3M7 15h10',
  clock: 'M12 6v6l4 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
  calendar: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  message: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  speaker: 'M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14',
  speakerSmall: 'M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7',
  mute: 'M11 5L6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4',
  lock: 'M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z',
  language: 'M5 8l6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6',
  book: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z',
  text: 'M4 7V4h16v3M9 20h6M12 4v16',
  contrast: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 2v20',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  vibrate: 'M8 4h8v16H8zM3 8v8M21 8v8',
  plus: 'M12 5v14M5 12h14',
  fingerprint: 'M12 11v3a8 8 0 0 1-1.5 4.7M8 12a4 4 0 0 1 8 0v1.5M5 10a7 7 0 0 1 14 0v3M17.5 17.5c.3-1 .5-2 .5-3.5M8 16c-.4 1.3-1 2.4-1.8 3.3',
  award: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 15v7M9 19h6',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
} as const;

export function StrokeIcon({ d, size = 24, color, strokeWidth = 1.8 }: { d: string; size?: number; color: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" accessibilityElementsHidden importantForAccessibility="no">
      <Path d={d} />
    </Svg>
  );
}

/** Console colours (navy), flattened to black/white in high contrast; daylight mood swaps to the light branch. */
export function useConsole() {
  const { palette, highContrast, mood } = useA11y();
  if (highContrast) {
    return {
      night: '#000000', clinical: '#000000', imperial: '#FFFFFF', card: '#000000', text: '#FFFFFF',
      muted: '#FFFFFF', body: '#FFFFFF', accent: '#FFFFFF', cyan: '#FFFFFF', highContrast,
    };
  }
  return mood === 'daylight'
    ? {
        night: '#F3F7F9', clinical: '#FFFFFF', imperial: '#FFFFFF', card: '#FFFFFF', text: palette.nightNavy,
        muted: palette.slate, body: palette.slate, accent: palette.techBlue, cyan: palette.techBlue, highContrast,
      }
    : {
        night: palette.nightNavy, clinical: palette.clinicalNavy, imperial: palette.imperial, card: palette.clinicalNavy, text: palette.glacier,
        muted: palette.softSteel, body: palette.silverMist, accent: palette.iceCyan, cyan: palette.cyan, highContrast,
      };
}

/** PIN progress dots (filled = entered). */
export function PinDots({ n, of, label }: { n: number; of: number; label: string }) {
  const c = useConsole();
  return (
    <View accessible accessibilityLabel={label} style={{ flexDirection: 'row', gap: 14, justifyContent: 'center' }}>
      {Array.from({ length: of }, (_, i) => (
        <View key={i} style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: i < n ? c.text : 'transparent', borderWidth: i < n ? 0 : 1.5, borderColor: c.muted }} />
      ))}
    </View>
  );
}

/** Round number pad from the phone screen saver. `bio` shows the fingerprint key bottom-left. `size` lets a short screen shrink it. */
export function Keypad({ onDigit, onDelete, onBio, deleteLabel, bioLabel, size = 72 }: {
  onDigit: (d: string) => void; onDelete: () => void; onBio?: () => void; deleteLabel: string; bioLabel: string; size?: number;
}) {
  const c = useConsole();
  const { haptic, textScale } = useA11y();
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'bio', '0', 'del'];
  const colGap = Math.round(size * 0.36);
  const rowGap = Math.round(size * 0.19);
  const digitSize = Math.round(size * 0.39 * textScale);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: size * 3 + colGap * 2, columnGap: colGap, rowGap, alignSelf: 'center' }}>
      {keys.map((k) => {
        if (k === 'bio' && !onBio) return <View key={k} style={{ width: size, height: size }} />;
        const label = k === 'bio' ? bioLabel : k === 'del' ? deleteLabel : k;
        const press = () => { haptic('tap'); if (k === 'bio') onBio?.(); else if (k === 'del') onDelete(); else onDigit(k); };
        const filled = k !== 'bio' && k !== 'del';
        return (
          <Pressable
            key={k}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={press}
            style={({ pressed }) => ({
              width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
              backgroundColor: pressed ? c.imperial : filled ? (c.highContrast ? '#000000' : 'rgba(4,45,104,0.6)') : 'transparent',
              borderWidth: 1, borderColor: filled ? c.imperial : 'transparent',
            })}
          >
            {k === 'bio' ? <StrokeIcon d={G9_ICONS.fingerprint} size={Math.round(size * 0.42)} color={c.text} />
              : <AppText color={c.text} style={{ fontSize: digitSize, fontWeight: '400' }}>{k === 'del' ? '⌫' : k}</AppText>}
          </Pressable>
        );
      })}
    </View>
  );
}
