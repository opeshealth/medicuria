/** The drawing shows the same pages twice, as an iPhone and as an Android phone: round buttons and an underlined tab on Android, centred titles and rounder cards on iPhone and iPad. */
import { Platform } from 'react-native';

const browser = () => (globalThis as { navigator?: { userAgent?: string } }).navigator?.userAgent ?? '';
export const IOS = Platform.OS === 'ios' || (Platform.OS === 'web' && /iPhone|iPad/.test(browser()));

/** Backgrounds of the lines that need action (.flag-bad and .flag-warn). */
export const FLAG = { bad: '#FDECEA', warn: '#FEF6DC' } as const;

/** Text sizes that differ between the two phones: page title, and Back and Home. The drawing's 500 title is shown in the regular face, as it carries no medium one. */
export const TEXT = {
  title: IOS ? { fontSize: 30, lineHeight: 36, letterSpacing: -0.3 } : { fontSize: 24, lineHeight: 32 },
  titleWeight: IOS ? 'bold' : 'regular',
  bar: IOS ? { fontSize: 11, lineHeight: 16 } : { fontSize: 16, lineHeight: 24 },
  barHeight: IOS ? 52 : 72,
} as const;

/** Corners: cards, buttons and inputs, rows and page controls. */
export const R = { card: IOS ? 12 : 9, field: 8, button: IOS ? 8 : 999, bar: 10 };
