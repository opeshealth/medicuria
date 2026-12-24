/** Display choices for the whole app: language, text size, contrast, light or dark, reading aloud and vibration. */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, PixelRatio, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as Speech from 'expo-speech';
import * as Haptics from 'expo-haptics';
import { colors, Palette } from '../theme';
import { setRequestLanguage } from '../api/client';

export type TextSize = 'standard' | 'large' | 'xlarge';
/** Screen mood over the palette: midnight keeps the dark-blue consoles, daylight renders the same designs on white. */
export type Mood = 'midnight' | 'daylight';
export type A11yPrefs = {
  textSize: TextSize;
  highContrast: boolean;
  readAloud: boolean;
  vibrate: boolean;
  mood: Mood;
  language?: 'en' | 'fr';
};
export type HapticKind = 'next' | 'called' | 'moved' | 'tap';

export type A11yContextValue = {
  /** App text-size preference multiplier (OS font scale is applied separately via allowFontScaling). */
  textScale: number;
  highContrast: boolean;
  readAloud: boolean;
  vibrate: boolean;
  textSize: TextSize;
  osFontScale: number;
  reduceMotion: boolean;
  screenReader: boolean;
  language: 'en' | 'fr';
  mood: Mood;
  set(p: Partial<A11yPrefs>): void;
  speak(text: string): void;
  haptic(kind: HapticKind): void;
  palette: typeof colors;
};

const STORE_KEY = 'opes.a11y';
const SIZE_SCALE: Record<TextSize, number> = { standard: 1, large: 1.1875, xlarge: 1.375 };
const DEFAULTS: A11yPrefs = { textSize: 'standard', highContrast: false, readAloud: false, vibrate: true, mood: 'daylight' };

/** On the dark-blue pages a dark-blue button would not show, so the brighter blue is kept there. */
const midnightPalette: Palette = { ...colors, techBlue: '#0B5FA5' };

/** High contrast: black on white, no tinted backgrounds. */
const highContrastPalette: Palette = {
  nightNavy: '#000000', clinicalNavy: '#000000', imperial: '#000000', techBlue: '#000000',
  signalBlue: '#000000', cyan: '#FFFFFF', iceCyan: '#FFFFFF', glacier: '#FFFFFF',
  silverMist: '#000000', softSteel: '#000000', steelGrey: '#000000', slate: '#000000',
  white: '#FFFFFF', danger: '#000000', dangerBg: '#FFFFFF', warning: '#000000', warningBg: '#FFFFFF',
  success: '#000000', successBg: '#FFFFFF', primaryBg: '#FFFFFF', ink: '#000000', scrim: 'rgba(0,0,0,0.6)',
};

function deviceLanguage(): 'en' | 'fr' {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale || 'en';
    return loc.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  } catch {
    return 'en';
  }
}

const webStore = (): Storage | undefined => (globalThis as { localStorage?: Storage }).localStorage;

async function readPrefs(): Promise<Partial<A11yPrefs>> {
  try {
    const raw = Platform.OS === 'web' ? webStore()?.getItem(STORE_KEY) : await SecureStore.getItemAsync(STORE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

async function writePrefs(p: A11yPrefs) {
  try {
    const raw = JSON.stringify(p);
    if (Platform.OS === 'web') webStore()?.setItem(STORE_KEY, raw);
    else await SecureStore.setItemAsync(STORE_KEY, raw);
  } catch {
    /* preferences are a convenience; ignore storage failures */
  }
}

const A11yContext = createContext<A11yContextValue | null>(null);

/** Holds the person's display choices and gives them to every page. */
export function A11yProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<A11yPrefs>(DEFAULTS);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [screenReader, setScreenReader] = useState(false);
  const [osFontScale, setOsFontScale] = useState(() => PixelRatio.getFontScale());

  useEffect(() => {
    readPrefs().then((p) => setPrefs((cur) => ({ ...cur, ...p })));
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
    AccessibilityInfo.isScreenReaderEnabled().then(setScreenReader).catch(() => {});
    const a = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    const b = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    const id = setInterval(() => setOsFontScale(PixelRatio.getFontScale()), 5000);
    return () => {
      a?.remove?.();
      b?.remove?.();
      clearInterval(id);
    };
  }, []);

  const set = useCallback((p: Partial<A11yPrefs>) => {
    setPrefs((cur) => {
      const next = { ...cur, ...p };
      writePrefs(next);
      return next;
    });
  }, []);

  const language = prefs.language ?? deviceLanguage();
  useEffect(() => { setRequestLanguage(language); }, [language]);

  const speak = useCallback(
    (text: string) => {
      if (!text) return;
      Speech.stop();
      Speech.speak(text, { language: language === 'fr' ? 'fr-FR' : 'en-GB', rate: 0.95 });
      if (screenReader) AccessibilityInfo.announceForAccessibility(text);
    },
    [language, screenReader],
  );

  const haptic = useCallback(
    (kind: HapticKind) => {
      if (!prefs.vibrate || Platform.OS === 'web') return;
      const pulse = (n: number, gap: number, style: Haptics.ImpactFeedbackStyle) => {
        for (let i = 0; i < n; i++) {
          setTimeout(() => {
            Haptics.impactAsync(style).catch(() => {});
          }, i * gap);
        }
      };
      switch (kind) {
        case 'called':
          pulse(3, 550, Haptics.ImpactFeedbackStyle.Heavy);
          break;
        case 'next':
          pulse(2, 300, Haptics.ImpactFeedbackStyle.Medium);
          break;
        case 'moved':
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          setTimeout(() => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          }, 400);
          break;
        default:
          Haptics.selectionAsync().catch(() => {});
      }
    },
    [prefs.vibrate],
  );

  const value = useMemo<A11yContextValue>(
    () => ({
      textScale: SIZE_SCALE[prefs.textSize] ?? 1,
      highContrast: prefs.highContrast,
      readAloud: prefs.readAloud,
      vibrate: prefs.vibrate,
      textSize: prefs.textSize,
      osFontScale,
      reduceMotion,
      screenReader,
      language,
      mood: prefs.mood ?? 'daylight',
      set,
      speak,
      haptic,
      palette: (prefs.highContrast ? highContrastPalette : prefs.mood === 'midnight' ? midnightPalette : colors) as typeof colors,
    }),
    [prefs, osFontScale, reduceMotion, screenReader, language, set, speak, haptic],
  );

  return <A11yContext.Provider value={value}>{children}</A11yContext.Provider>;
}

export function useA11y(): A11yContextValue {
  const ctx = useContext(A11yContext);
  if (!ctx) throw new Error('useA11y must be used inside <A11yProvider>');
  return ctx;
}
