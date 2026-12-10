import React from 'react';
import { ScrollView, StyleProp, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';

export type ScreenProps = {
  children: React.ReactNode;
  /** Navy background (sign-in / landing / staff console). */
  dark?: boolean;
  /** Darkest Night Navy background (patient live ticket, staff console). */
  night?: boolean;
  /** Wrap content in a ScrollView so text scaling reflows instead of clipping (default true). */
  scroll?: boolean;
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

export function Screen({ children, dark, night, scroll = true, padded = true, style, accessibilityLabel }: ScreenProps) {
  const { palette, highContrast, mood } = useA11y();
  const isDark = (dark || night) && !highContrast && mood !== 'daylight';
  const bg = isDark
    ? (night ? palette.nightNavy : palette.clinicalNavy)
    : highContrast ? palette.white : mood === 'daylight' ? (night ? '#F3F7F9' : palette.white) : palette.glacier;
  const inner: ViewStyle = { paddingHorizontal: padded ? space(5) : 0, paddingVertical: padded ? space(4) : 0, gap: space(4), width: '100%', ...(padded ? { maxWidth: 1100, alignSelf: 'center' as const } : null) };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: bg }} accessibilityLabel={accessibilityLabel}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {scroll ? (
        <ScrollView contentContainerStyle={[inner, { flexGrow: 1 }, style]} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[inner, { flex: 1 }, style]}>{children}</View>
      )}
    </SafeAreaView>
  );
}
