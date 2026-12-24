/** Small shared pieces for the IT administrator screens: load state, refusal text, heading, list row. */
import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, StateView } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { ApiError, currentRequestLanguage } from '../api/client';
import { bi, refusalFor } from '../drawn/wire/office/base';
import { refusalWords, showDateTime } from '../drawn/wire/util';
import { usePoll, type Kit } from '../console/kit';

export type Lang = 'en' | 'fr';
export function useLang(): Lang {
  const { language } = useA11y();
  return language === 'fr' ? 'fr' : 'en';
}

/** Server refusal or failure as one readable line, in the same words as the drawn pages; never a code. */
export const failText = (e: unknown, lang: Lang) => {
  const w = refusalFor(e);
  return w ? bi(w, lang) : e instanceof ApiError ? refusalWords(e.status, e.message, lang === 'fr') : refusalWords(500, undefined, lang === 'fr');
};

export type Load<T> = { kind: 'loading' } | { kind: 'ok'; value: T } | { kind: 'fail'; message: string };

/** Loads on mount (and every `ms`); a failure is kept and shown, never swallowed. */
export function useLoad<T>(fn: () => Promise<T>, lang: Lang, ms?: number): [Load<T>, () => void] {
  const [state, setState] = useState<Load<T>>({ kind: 'loading' });
  const run = useCallback(() => {
    fn().then((value) => setState({ kind: 'ok', value }), (e: unknown) => setState({ kind: 'fail', message: failText(e, lang) }));
  }, [fn, lang]);
  usePoll(run, ms);
  return [state, run];
}

export function Heading({ k, eyebrow, title }: { k: Kit; eyebrow: string; title: string }) {
  return (
    <View>
      <AppText variant="caption" weight="semibold" color={k.accent} style={{ fontSize: 13 }}>{eyebrow}</AppText>
      <AppText variant="title" accessibilityRole="header" color={k.text} style={{ fontSize: 26 }}>{title}</AppText>
    </View>
  );
}

export function LoadView<T>({ state, loading, empty, isEmpty, onRetry, children }: {
  k: Kit; state: Load<T>; loading: string; empty?: string; isEmpty?: (v: T) => boolean; onRetry?: () => void; children: (v: T) => React.ReactNode;
}) {
  if (state.kind === 'loading') return <StateView kind="loading" message={loading} />;
  if (state.kind === 'fail') return <StateView kind="error" message={state.message} onRetry={onRetry} />;
  if (empty && isEmpty?.(state.value)) return <StateView kind="empty" message={empty} />;
  return <>{children(state.value)}</>;
}

/** One list row; pressable only when onPress is given (no dead taps). */
export function Row({ k, title, lines, badge, onPress, hint }: { k: Kit; title: string; lines?: (string | null | undefined)[]; badge?: string; onPress?: () => void; hint?: string }) {
  const body = (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), flexWrap: 'wrap' }}>
        <AppText weight="bold" color={k.text} style={{ flexShrink: 1 }}>{title}</AppText>
        {badge ? <AppText variant="caption" weight="bold" color={k.accent}>{badge}</AppText> : null}
      </View>
      {(lines ?? []).filter(Boolean).map((l, i) => <AppText key={i} variant="secondary" color={k.soft}>{l}</AppText>)}
    </>
  );
  const style = { borderRadius: 14, padding: space(3), gap: 2, backgroundColor: k.panel, borderWidth: k.hc ? 2 : 1, borderColor: k.border, minHeight: 48 } as const;
  if (!onPress) return <View style={style} accessible>{body}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityHint={hint} onPress={onPress} style={({ pressed }) => [style, { opacity: pressed ? 0.85 : 1 }]}>
      {body}
    </Pressable>
  );
}

/** Hospital time, in the language of the app. */
export const when = (iso?: string | null) => showDateTime(iso, currentRequestLanguage()) || '—';
export const shortId = (id?: string | null) => (id ? id.slice(0, 8) : '—');
