import { Platform } from 'react-native';
/* Copied from apps/workforce-mobile/src/theme.ts with the parked patient screens (2026-12-10): same Medicuria colours and sizes. */

/** Medicuria colours (apps/web/app/globals.css), under the app's original token names so every layout stays the same. */
export const colors = {
  nightNavy: '#051F33',
  clinicalNavy: '#073656',
  imperial: '#104766',
  techBlue: '#0B5FA5',
  signalBlue: '#1664D4',
  cyan: '#12A594',
  iceCyan: '#C3D2E0',
  glacier: '#F3F7F9',
  silverMist: '#D9E0E7',
  softSteel: '#CBD2D5',
  steelGrey: '#64748B',
  slate: '#526174',
  white: '#FFFFFF',
  danger: '#B42318',
  dangerBg: '#FDECEC',
  warning: '#854D0E',
  warningBg: '#FFF4D6',
  success: '#166534',
  successBg: '#E8F5EC',
  primaryBg: '#E8F0FE',
};

export type Palette = { [K in keyof typeof colors]: string };

/** Type scale (AccessibilitySpec): size in px. Line heights in `lineHeight`. */
export const type = { display: 32, title: 24, headline: 20, body: 16, button: 16, secondary: 14, caption: 13 };

/** Line heights per style: Display 32/40, Title 24/32, Headline 20/28, Body 16/24, Button 16/24, Secondary 14/20, Caption 13/18. */
export const lineHeight = { display: 40, title: 32, headline: 28, body: 24, button: 24, secondary: 20, caption: 18 };

/** Corner radii used by the designs. */
export const radius = { sm: 8, md: 14, lg: 16, card: 18, hero: 22, sheet: 28, pill: 999 };

/** No shadows or glows anywhere (product rule). Kept as an empty style so old imports still compile. */
export const shadow = {} as const;

/** Light tint borders for badges/pills (from the spec). */
export const tintBorder = { primary: '#759BC6', success: '#72A483', warning: '#B28A48', danger: '#C47B7B' };

export const space = (n: number) => n * 4;

export const minTarget = 48;

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
};

/** Monospace for door and ticket codes (A102). Platform mono; JetBrains Mono is not bundled. */
export const monoFont = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) as string;
