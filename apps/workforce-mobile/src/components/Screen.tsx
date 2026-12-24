/** The background, margins and scrolling of a page. */
import React, { createContext, useContext } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleProp, useWindowDimensions, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { SealShown, Watermark } from './Watermark';

/** True under the staff app's dark-blue top bar: the clock and battery are then white. */
export const DarkTopBar = createContext(false);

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
  /** Lift the content above the on-screen keyboard (forms): padding on iOS, height on Android. */
  avoidKeyboard?: boolean;
  /** Told how far the page is scrolled (the drawing shows the title in the top bar once the page title has gone under it). */
  onScrollY?: (y: number) => void;
};

export function Screen({ children, dark, night, scroll = true, padded = true, style, accessibilityLabel, avoidKeyboard, onScrollY }: ScreenProps) {
  const { palette, highContrast, mood } = useA11y();
  const darkBar = useContext(DarkTopBar);
  const wide = useWindowDimensions().width >= 760;
  const isDark = (dark || night) && !highContrast && mood !== 'daylight';
  const bg = isDark
    ? (night ? palette.nightNavy : palette.clinicalNavy)
    : palette.glacier;
  const inner: ViewStyle = { paddingHorizontal: padded ? (wide ? space(5) : 14) : 0, paddingTop: padded ? space(3) : 0, paddingBottom: padded ? space(5) : 0, gap: wide ? space(4) : 10, width: '100%', ...(padded ? { maxWidth: 1100, alignSelf: 'center' as const } : null) };
  const body = scroll ? (
    <ScrollView contentContainerStyle={[inner, { flexGrow: 1 }, style]} keyboardShouldPersistTaps="handled"
      onScroll={onScrollY ? (e) => onScrollY(e.nativeEvent.contentOffset.y) : undefined} scrollEventThrottle={64}>
      {children}
    </ScrollView>
  ) : (
    <View style={[inner, { flex: 1 }, style]}>{children}</View>
  );
  return (
    <SealShown.Provider value={!isDark}>
    <SafeAreaView style={{ flex: 1, backgroundColor: bg }} accessibilityLabel={accessibilityLabel}>
      <StatusBar style={isDark || darkBar ? 'light' : 'dark'} />
      {isDark ? null : <SealShown.Provider value={false}><Watermark opacity={0.05} /></SealShown.Provider>}
      {avoidKeyboard ? (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>{body}</KeyboardAvoidingView>
      ) : body}
    </SafeAreaView>
    </SealShown.Provider>
  );
}
