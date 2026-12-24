/** What a page shows while it loads, when it is empty and when it could not be read. */
import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useA11y } from '../a11y/A11yProvider';
import { radius, space } from '../theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { Icon } from './Icon';

export type StateViewProps =
  | { kind: 'loading'; message?: string }
  | { kind: 'empty'; message: string; detail?: string | null }
  | { kind: 'error'; message: string; detail?: string | null; onRetry?: () => void; retryLabel?: string };

/** Shared loading / empty / error state for list screens. Error uses the danger colour and offers Retry. */
export function StateView(props: StateViewProps) {
  const { palette, language, highContrast } = useA11y();
  const frame = {
    borderRadius: radius.md, borderWidth: highContrast ? 2 : 1, padding: space(4), gap: space(2), alignItems: 'center' as const,
  };
  if (props.kind === 'loading') {
    return (
      <View accessibilityRole="progressbar" accessibilityLabel={props.message ?? (language === 'fr' ? 'Chargement' : 'Loading')} style={{ padding: space(4), alignItems: 'center', gap: space(2) }}>
        <ActivityIndicator color={palette.techBlue} />
        {props.message ? <AppText variant="secondary">{props.message}</AppText> : null}
      </View>
    );
  }
  if (props.kind === 'empty') {
    return (
      <View style={{ ...frame, borderColor: highContrast ? palette.ink : palette.silverMist, backgroundColor: palette.white }}>
        <Icon name="list" size={24} color={palette.slate} />
        <AppText center weight="semibold">{props.message}</AppText>
        {props.detail ? <AppText variant="secondary" center>{props.detail}</AppText> : null}
      </View>
    );
  }
  return (
    <View accessibilityRole="alert" style={{ ...frame, borderColor: highContrast ? palette.ink : palette.danger, backgroundColor: palette.dangerBg }}>
      <Icon name="alert" size={24} color={palette.danger} />
      <AppText center weight="semibold" color={palette.danger}>{props.message}</AppText>
      {props.detail ? <AppText variant="secondary" center color={palette.nightNavy}>{props.detail}</AppText> : null}
      {props.onRetry ? (
        <Button label={props.retryLabel ?? (language === 'fr' ? 'Réessayer' : 'Retry')} variant="secondary" icon={<Icon name="refresh" size={18} color={palette.clinicalNavy} />} onPress={props.onRetry} />
      ) : null}
    </View>
  );
}
