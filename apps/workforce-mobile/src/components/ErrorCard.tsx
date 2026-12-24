/** A failed load or save, said in words, with a button to try again. */
import React from 'react';
import { Pressable, View } from 'react-native';
import { AppText } from './AppText';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space } from '../theme';

export function ErrorCard({ text, onRetry, retry }: { text: string; onRetry?: () => void; retry: string }) {
  const { palette } = useA11y();
  return (
    <View style={{ gap: space(2) }}>
      <AppText color={palette.danger} accessibilityRole="alert">{`! ${text}`}</AppText>
      {onRetry && <Pressable accessibilityRole="button" accessibilityLabel={retry} onPress={onRetry} style={{ minHeight: minTarget, justifyContent: 'center' }}><AppText weight="semibold" color={palette.techBlue}>{retry}</AppText></Pressable>}
    </View>
  );
}

/** The hospital's own words for a failure, or the page's general sentence when it gave none. */
export function errMsg(e: unknown, fallback: string) {
  const m = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : '';
  return m && !m.startsWith('Request failed') && m !== 'Network error' ? m : fallback;
}
