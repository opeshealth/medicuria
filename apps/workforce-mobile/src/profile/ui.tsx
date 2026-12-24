/** Icons and colours of the profile pages. */
import React from 'react';
import Svg, { Path } from 'react-native-svg';
import { ICONS } from '../components';
import { useA11y } from '../a11y/A11yProvider';

/** Stroke icon paths from the shared-staff designs (24x24). */
export const PROFILE_ICONS = {
  pulse: ICONS.activity,
  heart: ICONS.heart,
  flask: ICONS.flask,
  clock: ICONS.clock,
  calendar: ICONS.cal,
  message: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  speaker: 'M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14',
  speakerSmall: 'M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7',
  mute: 'M11 5L6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6',
  shield: ICONS.check2,
  lock: ICONS.lock,
  language: 'M5 8l6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6',
  book: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z',
  text: 'M4 7V4h16v3M9 20h6M12 4v16',
  contrast: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 2v20',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  vibrate: 'M8 4h8v16H8zM3 8v8M21 8v8',
  plus: ICONS.plus,
  fingerprint: 'M12 11v3a8 8 0 0 1-1.5 4.7M8 12a4 4 0 0 1 8 0v1.5M5 10a7 7 0 0 1 14 0v3M17.5 17.5c.3-1 .5-2 .5-3.5M8 16c-.4 1.3-1 2.4-1.8 3.3',
  award: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 15v7M9 19h6',
  user: ICONS.user,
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

