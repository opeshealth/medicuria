import React, { useCallback } from 'react';
import { AccessibilityInfo, Pressable, TextInput, TextInputProps, View } from 'react-native';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { fonts, minTarget, space, type } from '../theme';

/** Announce to screen readers, speak when read-aloud is on, and vibrate. */
export function useAnnounce() {
  const a11y = useA11y();
  return useCallback((text: string) => {
    AccessibilityInfo.announceForAccessibility(text);
    if (a11y.readAloud) a11y.speak(text);
    a11y.haptic('tap');
  }, [a11y]);
}

/** Selectable chip: selection is shown by a border, a tick word and accessibilityState (never colour alone). */
export function Chip({ label, selected, disabled, onPress, hint, sub }: { label: string; selected?: boolean; disabled?: boolean; onPress: () => void; hint?: string; sub?: string }) {
  const { palette, highContrast } = useA11y();
  const border = highContrast ? '#000' : selected ? palette.techBlue : palette.silverMist;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={sub ? `${label}, ${sub}` : label}
      accessibilityHint={hint}
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      style={{
        minHeight: minTarget, minWidth: minTarget, paddingHorizontal: space(3), paddingVertical: space(2), borderRadius: 12,
        borderWidth: selected ? 3 : 1, borderColor: border, justifyContent: 'center', alignItems: 'center',
        backgroundColor: disabled ? (highContrast ? '#FFF' : palette.glacier) : selected && !highContrast ? palette.primaryBg : palette.white,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      <AppText weight={selected ? 'bold' : 'medium'} style={disabled ? { textDecorationLine: 'line-through' } : undefined}>{selected ? `✓ ${label}` : label}</AppText>
      {!!sub && <AppText variant="caption">{sub}</AppText>}
    </Pressable>
  );
}

export function Field({ label, ...rest }: TextInputProps & { label: string }) {
  const { palette, highContrast, textScale } = useA11y();
  return (
    <View style={{ gap: space(1) }}>
      <AppText weight="semibold">{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={palette.steelGrey}
        {...rest}
        style={{
          minHeight: minTarget, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? '#000' : palette.softSteel, borderRadius: 12,
          paddingHorizontal: space(3), fontSize: type.body * textScale, fontFamily: fonts.regular, color: highContrast ? '#000' : palette.nightNavy, backgroundColor: '#FFF',
        }}
      />
    </View>
  );
}

/** Checkbox-style toggle row with the state in words. */
export function Toggle({ label, value, onChange, disabled, onWord, offWord, dark }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean; onWord: string; offWord: string; dark?: boolean }) {
  const { palette, highContrast } = useA11y();
  // On dark panels the default ink (navy) disappears: dark=1 switches to light text.
  const labelColor = dark ? (highContrast ? '#000' : palette.glacier) : undefined;
  const stateColor = dark ? palette.iceCyan : undefined;
  return (
    <Pressable
      onPress={() => onChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      style={{ minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: space(3), opacity: disabled ? 0.7 : 1 }}
    >
      <View style={{ width: 28, height: 28, borderRadius: 6, borderWidth: 2, borderColor: dark && !highContrast ? palette.iceCyan : palette.techBlue, backgroundColor: value ? (dark ? palette.iceCyan : palette.techBlue) : '#FFF', alignItems: 'center', justifyContent: 'center' }}>
        {value && <AppText weight="bold" color={dark ? palette.nightNavy : '#FFF'}>✓</AppText>}
      </View>
      <AppText style={{ flex: 1 }} color={labelColor}>{label}</AppText>
      <AppText variant="secondary" weight="semibold" color={stateColor}>{value ? onWord : offWord}</AppText>
    </Pressable>
  );
}

export function ErrorCard({ text, onRetry, retry }: { text: string; onRetry?: () => void; retry: string }) {
  const { palette } = useA11y();
  return (
    <View style={{ gap: space(2) }}>
      <AppText color={palette.danger} accessibilityRole="alert">{`! ${text}`}</AppText>
      {onRetry && <Pressable accessibilityRole="button" accessibilityLabel={retry} onPress={onRetry} style={{ minHeight: minTarget, justifyContent: 'center' }}><AppText weight="semibold" color={palette.techBlue}>{retry}</AppText></Pressable>}
    </View>
  );
}

export function fmtTime(iso: string, lang: 'en' | 'fr') {
  return new Date(iso).toLocaleTimeString(lang === 'fr' ? 'fr-FR' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
}
export function fmtDay(d: Date, lang: 'en' | 'fr') {
  return d.toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}
export function isoDate(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function errMsg(e: unknown, fallback: string) {
  const m = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : '';
  return m && !m.startsWith('Request failed') && m !== 'Network error' ? m : fallback;
}
